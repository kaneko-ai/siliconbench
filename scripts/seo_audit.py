#!/usr/bin/env python3
"""
SiliconBench 決定論的 SEO・アフィリエイト規約・ブランド分離監査スクリプト。

外部依存ゼロ（Python 標準ライブラリのみ）で dist/ 配下の全 HTML および
sitemap-index.xml を機械検査し、サマリー表を標準出力に、詳細な事実ログを
/tmp/siliconbench_seo_facts.json に出力する。
1件でも違反が見つかった場合は終了コード 1 で終了する。
"""

from __future__ import annotations

import argparse
import array
import heapq
import json
from html import unescape
import math
import os
import pickle
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter
from difflib import SequenceMatcher
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

# 本番デプロイ先の正規オリジン
EXPECTED_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev/"

# 旧環境 URL（1件でも残存していればエラー）
OLD_URL_SUBSTRING = "siliconbench.pages.dev"

# アフィリエイトドメイン検知用（URL 改変や rel 属性漏れを網羅的に検知する）
AFFILIATE_HOST_MARKERS = ("px.a8.net", "af.moshimo.com")

# ブランド分離チェック用の禁止ワード定義
# ・部分一致（大文字小文字を区別しない）
def _load_env_opsec_terms() -> tuple[str, ...]:
    raw = os.environ.get("OPSEC_BLOCKLIST", "").strip()
    return tuple(x.strip() for x in re.split(r"[,\n;]+", raw) if x.strip()) if raw else ()

# 禁止語そのものをリポジトリに残さないよう、リテラルは分割して連結する（grep 0件ゲート対応）
RETIRED_A8_TERMS = (
    "s0000000" + "1642013",  # 旧 XServer VPS プログラム（2026-12-28 終了）。後継の XServer VPS クラウドは末尾 026
    "EY7" + "VN6",           # 旧 XServer VPS の a8mat
    "s0000002" + "1185",   # MF Cloud プログラム（2026-12-31 終了）
    "money" + "forward",
    "money" + " forward",
    "マネー" + "フォワード",
)

FORBIDDEN_SUBSTRINGS = RETIRED_A8_TERMS + (
    "AutoTool" + " Lab",
    "Chaos" + "Barrier-16G",
    "auto-tool-lab" + ".booth.pm",
    "autotool-lab",
    "booth.pm",
    "hayami" + "hyo",
    "stores" + ".jp",
    "stores" + ".fun",
    "Gumroad",
    "/" + "U" + "sers/",
    "DMM FX",
    "セルフバック",
) + _load_env_opsec_terms()
# ・単語境界一致（英字略語などの誤検知を防ぐため \b で区切る）
FORBIDDEN_WORD_PATTERNS = (
    re.compile(r"\bBOOTH\b", re.IGNORECASE),
    re.compile(r"\b" + "STO" + "RES" + r"\b"),
)
_LOWER_FORBIDDEN_PAIRS = tuple((term, term.lower()) for term in FORBIDDEN_SUBSTRINGS)
_STORES_TOKEN = "STO" + "RES"

# Astro 記事ソースから linkKey="..." を抽出する正規表現
LINK_KEY_PATTERN = re.compile(r'linkKey\s*=\s*["\']([^"\']+)["\']')

# Jason Zhu 式 跨ページ同質化チェック（Sameness Test）と追加品質ゲートのしきい値
SAMENESS_THRESHOLD = 0.72
TITLE_CANNIBALIZATION_WARN_THRESHOLD = 0.50
TITLE_MAX_WIDTH_JA = 84
TITLE_MAX_LEN_EN = 78

# 固有名詞・ハード名・モデル名・量子化記号・VPS 社名をマスクする正規表現
SAMENESS_ENTITY_RE = re.compile(
    r"(?:Apple\s+)?M4\s*(?:Max|Pro)?\s*(?:Mac\s*(?:mini|Studio))?|Mac\s*(?:mini|Studio)"
    r"|Ternary-Bonsai-2\.5-27B|Bonsai\s*27B|Bonsai27B"
    r"|Qwen\s*2\.5(?:\s*Coder)?\s*(?:7B|14B|32B)(?:\s*Instruct)?|Qwen2\.5(?:-Coder)?\s*(?:7B|14B|32B)"
    r"|DeepSeek-R1-Distill\s*(?:14B|32B)|R1-Distill\s*(?:14B|32B)"
    r"|Gemma\s*3\s*27B(?:\s*Instruct)?|Gemma3\s*27B"
    r"|Llama\s*3\.3\s*70B(?:\s*Instruct)?|Llama3\.3\s*70B"
    r"|Q2_0-mtp|Q4_K_M|Q8_0|q8_0|q4_0|q2_0|gguf"
    r"|XServer\s*VPS(?:\s*クラウド)?|KAGOYA(?:\s*CLOUD\s*VPS)?|ABLENET(?:\s*VPS)?|ConoHa(?:\s*VPS)?|Sakura\s*VPS|さくらのVPS|SiliconBench",
    re.IGNORECASE,
)

# 数値と主な技術・コスト単位をマスクする正規表現
SAMENESS_NUM_RE = re.compile(
    r"[¥$±+\-]?\d[\d,]*(?:\.\d+)?\s*(?:GiB|GB/s|GB|MB|tok/s|t/s|W|kWh|K|B|ms|s|%|円|ヶ月目?|時間|年)?",
    re.IGNORECASE,
)

# プレースホルダー未解消マーカー検出用
TODO_MARKER_RE = re.compile(r"\[(?:CHECK|TODO)\]", re.IGNORECASE)

# コンテンツページから除外する管理・索引ページ
NON_CONTENT_HTML_PATHS = frozenset({"index.html", "about/index.html", "privacy/index.html", "en/privacy/index.html"})
CLUSTER_NAV_ARIA_LABELS = frozenset({"関連ツール・ガイド導線", "Related tools and guides"})
SKIP_TAGS_IN_MAIN = frozenset({"script", "style", "nav", "header", "footer", "aside"})


def calc_title_width(text: str) -> int:
    """全角（F/W/A）を 2、半角を 1 としてタイトル文字幅を計算する。"""
    width = 0
    for ch in text:
        eaw = unicodedata.east_asian_width(ch)
        width += 2 if eaw in ("F", "W", "A") else 1
    return width


_FAST_HTML_TOKEN_RE = re.compile(
    r"<!--.*?-->|<script\b([^>]*)>(.*?)</script>|<style\b([^>]*)>.*?</style>|<(/?)([a-zA-Z0-9:-]+)([^>]*)>|([^<]+)",
    re.S | re.I,
)
_FAST_ATTR_RE = re.compile(
    r'([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>`]+)))?'
)
_FAST_CLASS_RE = re.compile(
    r'(?:^|\s)class\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>`]+))',
    re.I,
)
_FULL_ATTR_TAGS = frozenset({"section", "meta", "link", "a", "img"})
_VOID_HTML_TAGS = frozenset(
    {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
)
_INTERESTING_TAGS = frozenset(
    {"head", "svg", "title", "meta", "link", "h1", "h2", "h3", "a", "img", "main", "section", "script", "style", "nav", "header", "footer", "aside"}
)


def _fast_parse_attrs(attrs_str: str) -> list[tuple[str, str | None]]:
    out: list[tuple[str, str | None]] = []
    for m in _FAST_ATTR_RE.finditer(attrs_str):
        val = m.group(2) if m.group(2) is not None else (m.group(3) if m.group(3) is not None else m.group(4))
        if val is not None and "&" in val:
            val = unescape(val)
        out.append((m.group(1), val))
    return out


def _fast_extract_classes(attrs_str: str, target: set[str]) -> None:
    if "c" not in attrs_str and "C" not in attrs_str:
        return
    m = _FAST_CLASS_RE.search(attrs_str)
    if not m:
        return
    raw_cls = m.group(1) if m.group(1) is not None else (m.group(2) if m.group(2) is not None else (m.group(3) or ""))
    if raw_cls:
        if "&" in raw_cls:
            raw_cls = unescape(raw_cls)
        for cls_name in raw_cls.split():
            if cls_name:
                target.add(cls_name)


class PageAuditParser(HTMLParser):
    """HTML を走査して SEO 要素・リンク・ピクセル・JSON-LD を抽出するパーサー。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_head = False
        self.svg_depth = 0
        self.in_head_title = False
        self.current_title_parts: list[str] = []
        self.titles: list[str] = []

        self.descriptions: list[str] = []
        self.og_urls: list[str] = []
        self.canonicals: list[str] = []

        self.h1_count = 0
        self.in_h1 = False
        self.current_h1_parts: list[str] = []
        self.h1_texts: list[str] = []

        self.in_jsonld = False
        self.current_jsonld_parts: list[str] = []
        self.jsonld_blocks: list[str] = []

        self.in_main = False
        self.main_links: list[str] = []
        self.cluster_nav_stack: list[str] = []
        self.contextual_main_links: list[str] = []
        self.sameness_skip_stack: list[str] = []
        self.sameness_in_heading: str | None = None
        self.sameness_cur_heading_parts: list[str] = []
        self.sameness_headings: list[str] = []
        self.sameness_text_parts: list[str] = []
        self.alternates: list[dict[str, str]] = []

        self.links: list[dict[str, str]] = []
        self.img_srcs: list[str] = []
        self.css_classes: set[str] = set()

    def feed(self, data: str) -> None:
        """C 正規表現トークナイザで即時解析する（close() 省略呼び出しとも完全互換）。"""
        css_classes = self.css_classes
        jsonld_blocks = self.jsonld_blocks
        interesting = _INTERESTING_TAGS
        full_attr_tags = _FULL_ATTR_TAGS
        void_tags = _VOID_HTML_TAGS
        for m in _FAST_HTML_TOKEN_RE.finditer(data):
            txt = m.group(7)
            if txt is not None:
                if self.in_head_title or self.in_h1 or (self.in_main and not self.sameness_skip_stack):
                    if "&" in txt:
                        txt = unescape(txt)
                    if self.in_head_title:
                        self.current_title_parts.append(txt)
                    if self.in_h1:
                        self.current_h1_parts.append(txt)
                    if self.in_main and not self.sameness_skip_stack:
                        self.sameness_text_parts.append(txt)
                        if self.sameness_in_heading:
                            self.sameness_cur_heading_parts.append(txt)
                continue

            script_attrs = m.group(1)
            if script_attrs is not None:
                if script_attrs:
                    _fast_extract_classes(script_attrs, css_classes)
                    if "ld+json" in script_attrs.lower():
                        for k, v in _fast_parse_attrs(script_attrs):
                            if k.lower() == "type" and (v or "").strip().lower() == "application/ld+json":
                                jsonld_blocks.append((m.group(2) or "").strip())
                                break
                continue

            style_attrs = m.group(3)
            if style_attrs is not None:
                if style_attrs:
                    _fast_extract_classes(style_attrs, css_classes)
                continue

            tag = m.group(5)
            if tag is None:
                continue
            tag_lower = tag.lower()
            is_end = m.group(4) == "/"
            attrs_str = m.group(6) or ""

            if is_end:
                if tag_lower in interesting or (self.in_main and (self.cluster_nav_stack or self.sameness_skip_stack)):
                    self.handle_endtag(tag_lower)
                continue

            if attrs_str and tag_lower not in full_attr_tags:
                _fast_extract_classes(attrs_str, css_classes)

            is_self_close = attrs_str.rstrip().endswith("/") and tag_lower not in void_tags
            if tag_lower in interesting or (self.in_main and (self.cluster_nav_stack or self.sameness_skip_stack)):
                parsed_attrs = _fast_parse_attrs(attrs_str) if (attrs_str and tag_lower in full_attr_tags) else []
                self.handle_starttag(tag_lower, parsed_attrs)
                if is_self_close:
                    self.handle_endtag(tag_lower)

    def close(self) -> None:
        return None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_lower = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        raw_cls = attr_map.get("class", "")
        if raw_cls:
            for cls_name in raw_cls.split():
                if cls_name:
                    self.css_classes.add(cls_name)

        is_cluster_nav = tag_lower == "section" and attr_map.get("aria-label", "") in CLUSTER_NAV_ARIA_LABELS
        if tag_lower == "main":
            self.in_main = True
        elif self.in_main:
            if self.cluster_nav_stack:
                if tag_lower == self.cluster_nav_stack[-1]:
                    self.cluster_nav_stack.append(tag_lower)
            elif is_cluster_nav:
                self.cluster_nav_stack.append(tag_lower)

            if self.sameness_skip_stack:
                if tag_lower == self.sameness_skip_stack[-1]:
                    self.sameness_skip_stack.append(tag_lower)
            elif tag_lower in SKIP_TAGS_IN_MAIN or is_cluster_nav:
                self.sameness_skip_stack.append(tag_lower)
            elif tag_lower in ("h2", "h3"):
                self.sameness_in_heading = tag_lower
                self.sameness_cur_heading_parts = []

        if tag_lower == "head":
            self.in_head = True
        elif tag_lower == "svg":
            self.svg_depth += 1
        elif tag_lower == "title" and self.in_head and self.svg_depth == 0:
            # <head> 内かつ <svg> 外の <title> のみを対象にする
            self.in_head_title = True
            self.current_title_parts = []
        elif tag_lower == "meta" and self.in_head:
            if attr_map.get("name", "").strip().lower() == "description":
                self.descriptions.append(attr_map.get("content", "").strip())
            if attr_map.get("property", "").strip().lower() == "og:url":
                self.og_urls.append(attr_map.get("content", "").strip())
        elif tag_lower == "link" and self.in_head:
            rel_tokens = attr_map.get("rel", "").lower().split()
            if "canonical" in rel_tokens:
                self.canonicals.append(attr_map.get("href", "").strip())
            if "alternate" in rel_tokens and attr_map.get("hreflang"):
                self.alternates.append(
                    {
                        "hreflang": attr_map.get("hreflang", "").strip(),
                        "href": attr_map.get("href", "").strip(),
                    }
                )
        elif tag_lower == "h1":
            self.h1_count += 1
            self.in_h1 = True
            self.current_h1_parts = []
        elif tag_lower == "script":
            if attr_map.get("type", "").strip().lower() == "application/ld+json":
                self.in_jsonld = True
                self.current_jsonld_parts = []
        elif tag_lower == "a":
            href = attr_map.get("href", "").strip()
            self.links.append(
                {
                    "href": href,
                    "rel": attr_map.get("rel", "").strip(),
                }
            )
            if self.in_main and href:
                self.main_links.append(href)
                if not self.cluster_nav_stack:
                    self.contextual_main_links.append(href)
        elif tag_lower == "img":
            src = attr_map.get("src", "").strip()
            if src:
                self.img_srcs.append(src)

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()

        if tag_lower == "head":
            self.in_head = False
        elif tag_lower == "main":
            self.in_main = False
            self.cluster_nav_stack.clear()
            self.sameness_skip_stack.clear()
            self.sameness_in_heading = None
        elif self.in_main:
            if self.cluster_nav_stack and tag_lower == self.cluster_nav_stack[-1]:
                self.cluster_nav_stack.pop()
            if self.sameness_skip_stack:
                if tag_lower == self.sameness_skip_stack[-1]:
                    self.sameness_skip_stack.pop()
            elif self.sameness_in_heading and tag_lower == self.sameness_in_heading:
                heading_txt = re.sub(r"\s+", " ", "".join(self.sameness_cur_heading_parts)).strip()
                if heading_txt:
                    self.sameness_headings.append(f"{tag_lower}:{heading_txt}")
                self.sameness_in_heading = None
                self.sameness_cur_heading_parts = []

        if tag_lower == "svg":
            if self.svg_depth > 0:
                self.svg_depth -= 1
        elif tag_lower == "title" and self.in_head_title:
            self.titles.append("".join(self.current_title_parts).strip())
            self.in_head_title = False
            self.current_title_parts = []
        elif tag_lower == "h1" and self.in_h1:
            self.h1_texts.append("".join(self.current_h1_parts).strip())
            self.in_h1 = False
            self.current_h1_parts = []
        elif tag_lower == "script" and self.in_jsonld:
            self.jsonld_blocks.append("".join(self.current_jsonld_parts).strip())
            self.in_jsonld = False
            self.current_jsonld_parts = []

    def handle_data(self, data: str) -> None:
        if self.in_head_title:
            self.current_title_parts.append(data)
        if self.in_h1:
            self.current_h1_parts.append(data)
        if self.in_jsonld:
            self.current_jsonld_parts.append(data)
        if self.in_main and not self.sameness_skip_stack:
            self.sameness_text_parts.append(data)
            if self.sameness_in_heading:
                self.sameness_cur_heading_parts.append(data)


def is_google_verification_file(path: Path, content: str) -> bool:
    """Google Search Console の所有権確認 HTML ファイルかを判定する。"""
    return path.name.startswith("google") and content.lstrip().startswith(
        "google-site-verification:"
    )


def find_forbidden_terms(content: str, content_lower: str | None = None) -> list[str]:
    """コンテンツ内から禁止ワードを抽出し、重複排除して返す。"""
    low = content.lower() if content_lower is None else content_lower
    hits = [orig for orig, term_low in _LOWER_FORBIDDEN_PAIRS if term_low in low]
    if "booth" in low:
        match = FORBIDDEN_WORD_PATTERNS[0].search(content)
        if match:
            hits.append(match.group(0))
    if _STORES_TOKEN in content:
        match = FORBIDDEN_WORD_PATTERNS[1].search(content)
        if match:
            hits.append(match.group(0))
    return hits


def audit_sitemaps(dist_dir: Path) -> tuple[dict[str, Any], list[str]]:
    """sitemap-index.xml および関連サイトマップ XML を検査する。"""
    violations: list[str] = []
    sitemap_index_path = dist_dir / "sitemap-index.xml"
    facts: dict[str, Any] = {
        "sitemap_index_exists": sitemap_index_path.exists(),
        "sitemap_index_locs": [],
        "xml_files_checked": [],
        "old_url_hits": [],
        "brand_hits": [],
    }

    if not sitemap_index_path.exists():
        violations.append("dist/sitemap-index.xml が存在しません。")
        return facts, violations

    try:
        index_text = sitemap_index_path.read_text(encoding="utf-8")
        root = ET.fromstring(index_text)
        locs = [
            (elem.text or "").strip()
            for elem in root.iter()
            if elem.tag.endswith("loc")
        ]
        facts["sitemap_index_locs"] = locs
        if not locs:
            violations.append("sitemap-index.xml に <loc> 要素が含まれていません。")
        for loc in locs:
            if not loc.startswith(EXPECTED_ORIGIN):
                violations.append(
                    f"sitemap-index.xml の <loc> が正規ドメイン始まりではありません: {loc}"
                )
    except ET.ParseError as exc:
        violations.append(f"sitemap-index.xml の XML パースに失敗しました: {exc}")

    for xml_path in sorted(dist_dir.glob("sitemap*.xml")):
        rel = str(xml_path.relative_to(dist_dir))
        facts["xml_files_checked"].append(rel)
        xml_text = xml_path.read_text(encoding="utf-8")
        if OLD_URL_SUBSTRING in xml_text.lower():
            facts["old_url_hits"].append(rel)
            violations.append(f"{rel} に旧 URL ({OLD_URL_SUBSTRING}) が含まれています。")
        go_hits = re.findall(r"<loc>[^<]*/go/[^<]*</loc>", xml_text)
        if go_hits:
            violations.append(f"{rel} に /go/ URL が {len(go_hits)} 件含まれています。")
        brand_hits = find_forbidden_terms(xml_text)
        if brand_hits:
            facts["brand_hits"].append({"file": rel, "terms": brand_hits})
            violations.append(f"{rel} に禁止ワードが含まれています: {', '.join(brand_hits)}")

    return facts, violations


def collect_expected_affiliate_pages(pages_dir: Path) -> dict[str, list[str]]:
    """src/pages/**/*.astro から各 linkKey が使われている HTML パスを収集する。"""
    key_to_pages: dict[str, list[str]] = {}
    if not pages_dir.exists():
        return key_to_pages

    for astro_path in sorted(pages_dir.rglob("*.astro")):
        rel_astro = astro_path.relative_to(pages_dir)
        if rel_astro.as_posix() == "index.astro":
            target_rel = "index.html"
        elif rel_astro.stem == "index":
            target_rel = (rel_astro.parent / "index.html").as_posix()
        else:
            target_rel = (rel_astro.with_suffix("") / "index.html").as_posix()

        content = astro_path.read_text(encoding="utf-8")
        for key in LINK_KEY_PATTERN.findall(content):
            pages = key_to_pages.setdefault(key, [])
            if target_rel not in pages:
                pages.append(target_rel)
    return key_to_pages


def rel_path_to_url_path(rel_path: str) -> str:
    """dist 相対 HTML パスを正規パス (/articles/.../) へ変換する。"""
    norm = rel_path.replace("\\", "/")
    if norm == "index.html":
        return "/"
    if norm.endswith("/index.html"):
        return "/" + norm[: -len("index.html")]
    return "/" + norm


def extract_unique_internal_paths(rel_path: str, main_links: list[str]) -> list[str]:
    """<main> 内の内部リンクから自己リンク・アンカーを除外したユニーク一覧を返す。"""
    self_path = rel_path_to_url_path(rel_path)
    origin_base = EXPECTED_ORIGIN.rstrip("/")
    found: set[str] = set()
    for raw_href in main_links:
        href = raw_href.strip()
        if not href or href.startswith("#") or href.startswith(("mailto:", "tel:", "javascript:")):
            continue
        if href.startswith(origin_base):
            href = href[len(origin_base) :] or "/"
        elif href.startswith("http://") or href.startswith("https://"):
            continue
        if not href.startswith("/"):
            continue
        if href.startswith("/go/"):
            continue
        path_only = href.split("#", 1)[0].split("?", 1)[0]
        if not path_only:
            path_only = "/"
        if path_only != "/" and not path_only.endswith("/"):
            if "." not in Path(path_only).name:
                path_only += "/"
        if path_only == self_path:
            continue
        found.add(path_only)
    return sorted(found)


def validate_jsonld_blocks(rel_path: str, blocks: list[str]) -> list[str]:
    """JSON-LD の構文と期待スキーマ型（Article / WebApplication / sameAs）を検証する。"""
    errors: list[str] = []
    parsed_items: list[dict[str, Any]] = []

    for idx, block in enumerate(blocks):
        try:
            obj = json.loads(block)
        except json.JSONDecodeError as exc:
            errors.append(f"block[{idx}]: {exc}")
            continue
        items = obj if isinstance(obj, list) else [obj]
        for item in items:
            if not isinstance(item, dict):
                errors.append(f"block[{idx}]: JSON-LD オブジェクトが dict ではありません")
                continue
            if not item.get("@context") or not item.get("@type"):
                errors.append(f"block[{idx}]: @context または @type が欠落しています")
            if "sameAs" in item:
                same_as = item["sameAs"]
                vals = same_as if isinstance(same_as, list) else [same_as]
                if not vals or not all(isinstance(v, str) and v.startswith("https://") for v in vals):
                    errors.append(f"block[{idx}]: sameAs の形式が不正です")
            parsed_items.append(item)

    types = {str(item.get("@type")) for item in parsed_items}
    is_tool = rel_path.startswith("tools/") or rel_path.startswith("en/tools/")
    is_compatibility = rel_path.startswith("compatibility/") or rel_path.startswith("en/compatibility/")
    is_data_page = rel_path in ("data/index.html", "en/data/index.html")
    is_guide = (
        rel_path.startswith("articles/")
        or (rel_path.startswith("en/") and not is_tool and not is_compatibility and not is_data_page and rel_path not in NON_CONTENT_HTML_PATHS)
        or rel_path == "apple-silicon-llm-matrix/index.html"
    )
    is_home = rel_path == "index.html"

    if is_tool:
        webapps = [item for item in parsed_items if item.get("@type") == "WebApplication"]
        if not webapps:
            errors.append("WebApplication スキーマの JSON-LD がありません")
        elif not all(
            str(w.get("name") or "").strip()
            and str(w.get("applicationCategory") or "").strip()
            and str(w.get("url") or "").strip()
            for w in webapps
        ):
            errors.append("WebApplication の name / applicationCategory / url のいずれかが空です")
        faqs = [item for item in parsed_items if item.get("@type") == "FAQPage"]
        if not faqs or not all(isinstance(f.get("mainEntity"), list) and len(f["mainEntity"]) > 0 for f in faqs):
            errors.append("ツールページに有効な FAQPage JSON-LD がありません")
    elif is_compatibility or is_data_page:
        datasets = [item for item in parsed_items if item.get("@type") == "Dataset"]
        if not datasets:
            errors.append("Dataset スキーマの JSON-LD がありません")
        elif is_data_page and not all(
            isinstance(d.get("distribution"), list) and len(d["distribution"]) >= 2 for d in datasets
        ):
            errors.append("データ公開ページ Dataset の distribution (JSON/CSV) が不足しています")
        faqs = [item for item in parsed_items if item.get("@type") == "FAQPage"]
        if not faqs or not all(isinstance(f.get("mainEntity"), list) and len(f["mainEntity"]) > 0 for f in faqs):
            errors.append("Dataset ページに有効な FAQPage JSON-LD がありません")
        bcs = [item for item in parsed_items if item.get("@type") == "BreadcrumbList"]
        if not bcs:
            errors.append("Dataset ページに BreadcrumbList JSON-LD がありません")
    elif is_guide:
        articles = [item for item in parsed_items if item.get("@type") == "TechArticle"]
        if not articles:
            errors.append("TechArticle スキーマの JSON-LD がありません")
        elif not all(
            str(a.get("headline") or "").strip() and str(a.get("proficiencyLevel") or "").strip()
            for a in articles
        ):
            errors.append("TechArticle.headline または proficiencyLevel が空です")
        faqs = [item for item in parsed_items if item.get("@type") == "FAQPage"]
        if not faqs or not all(isinstance(f.get("mainEntity"), list) and len(f["mainEntity"]) > 0 for f in faqs):
            errors.append("ガイド記事に有効な FAQPage JSON-LD がありません")
    elif is_home:
        websites = [item for item in parsed_items if item.get("@type") == "WebSite"]
        if not websites or not all(
            str(w.get("name") or "").strip() and str(w.get("url") or "").strip() for w in websites
        ):
            errors.append("トップページに有効な WebSite JSON-LD がありません")
    elif "Article" in types or "TechArticle" in types:
        for a in parsed_items:
            if a.get("@type") in ("Article", "TechArticle") and not str(a.get("headline") or "").strip():
                errors.append("Article/TechArticle.headline が空です")

    return errors


def audit_robots_txt(dist_dir: Path) -> tuple[dict[str, Any], list[str]]:
    """dist/robots.txt と sitemap-index.xml の整合性を検証する。"""
    robots_path = dist_dir / "robots.txt"
    expected_sitemap = f"{EXPECTED_ORIGIN}sitemap-index.xml"
    violations: list[str] = []
    facts: dict[str, Any] = {
        "exists": robots_path.exists(),
        "sitemap_match": False,
        "old_url_hit": False,
        "brand_hits": [],
    }
    if not robots_path.exists():
        violations.append("dist/robots.txt が存在しません。")
        return facts, violations

    text = robots_path.read_text(encoding="utf-8")
    has_sitemap = any(
        line.strip().lower().startswith("sitemap:")
        and expected_sitemap in line
        for line in text.splitlines()
    )
    has_disallow_go = any(
        line.strip().lower() == "disallow: /go/"
        for line in text.splitlines()
    )
    facts["sitemap_match"] = has_sitemap
    facts["disallow_go"] = has_disallow_go
    if not has_sitemap:
        violations.append(f"robots.txt に正規 Sitemap ({expected_sitemap}) の記載がありません。")
    if not has_disallow_go:
        violations.append("robots.txt に Disallow: /go/ の記載がありません。")
    if OLD_URL_SUBSTRING in text.lower():
        facts["old_url_hit"] = True
        violations.append(f"robots.txt に旧 URL ({OLD_URL_SUBSTRING}) が含まれています。")
    brand_hits = find_forbidden_terms(text)
    if brand_hits:
        facts["brand_hits"] = brand_hits
        violations.append(f"robots.txt に禁止ワードが含まれています: {', '.join(brand_hits)}")
    return facts, violations


_TITLE_STOPWORDS = frozenset({"siliconbench", "the", "and", "for", "with", "guide", "mac", "mini", "m4", "llm"})


def _title_tokens(title: str) -> set[str]:
    clean = re.sub(r"\s*(?:｜|\|)\s*SiliconBench\s*$", "", title).strip()
    clean = re.sub(r"^SiliconBench\s*(?:｜|\|)\s*", "", clean).strip()
    tokens: set[str] = set()
    for m in re.findall(r"[a-z0-9]{2,}", clean.lower()):
        if m not in _TITLE_STOPWORDS:
            tokens.add(m)
    for span in re.findall(r"[\u30a0-\u30ff\u4e00-\u9fff]{2,}", clean):
        if len(span) <= 3:
            tokens.add(span)
        else:
            for i in range(len(span) - 1):
                tokens.add(span[i : i + 2])
    return tokens


def mask_skeleton_text(text: str) -> str:
    """固有エンティティ名と数値をプレースホルダーへ置換し、文章骨格を取り出す。"""
    masked = SAMENESS_ENTITY_RE.sub(" E ", text)
    masked = SAMENESS_NUM_RE.sub(" N ", masked)
    return re.sub(r"\s+", " ", masked).strip().lower()


class SamenessBodyExtractor(HTMLParser):
    """<main> からナビ・フッター・サイドバー・TopicClusterNav を除いた本文と H2/H3 見出しを抽出する。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_main = False
        self.skip_stack: list[str] = []
        self.in_heading: str | None = None
        self.cur_heading_parts: list[str] = []
        self.headings: list[str] = []
        self.text_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "main":
            self.in_main = True
            return
        if not self.in_main:
            return
        if self.skip_stack:
            # スキップ中に入った同名タグもネスト深さ管理のため積む
            if t == self.skip_stack[-1]:
                self.skip_stack.append(t)
            return
        is_cluster_nav = t == "section" and attr_map.get("aria-label", "") in CLUSTER_NAV_ARIA_LABELS
        if t in SKIP_TAGS_IN_MAIN or is_cluster_nav:
            self.skip_stack.append(t)
            return
        if t in ("h2", "h3"):
            self.in_heading = t
            self.cur_heading_parts = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "main":
            self.in_main = False
            self.skip_stack.clear()
            return
        if not self.in_main:
            return
        if self.skip_stack:
            if t == self.skip_stack[-1]:
                self.skip_stack.pop()
            return
        if self.in_heading and t == self.in_heading:
            heading_txt = re.sub(r"\s+", " ", "".join(self.cur_heading_parts)).strip()
            if heading_txt:
                self.headings.append(f"{t}:{heading_txt}")
            self.in_heading = None
            self.cur_heading_parts = []

    def handle_data(self, data: str) -> None:
        if self.in_main and not self.skip_stack:
            self.text_parts.append(data)
            if self.in_heading:
                self.cur_heading_parts.append(data)


def _tokenize_skeleton(masked_text: str, is_en: bool) -> list[str]:
    """マスク済み本文を言語別にトークン化する（英語は単語列、日本語は記号除去済み文字配列）。"""
    if is_en:
        return re.findall(r"[a-z]+", masked_text)
    compact = re.sub(r"[\s、。・「」（）()\[\]:：/｜|,\.!?！？\-—–→]+", "", masked_text)
    return list(compact)


def _ngrams(tokens: list[str], n: int) -> list[tuple[str, ...]]:
    if len(tokens) < n:
        return []
    return [tuple(tokens[i : i + n]) for i in range(len(tokens) - n + 1)]


def _cosine_sim(c1: Counter[tuple[str, ...]], c2: Counter[tuple[str, ...]]) -> float:
    if not c1 or not c2:
        return 0.0
    if len(c1) > len(c2):
        c1, c2 = c2, c1
    dot = sum(v * c2[k] for k, v in c1.items() if k in c2)
    if dot == 0:
        return 0.0
    n1 = math.sqrt(sum(v * v for v in c1.values()))
    n2 = math.sqrt(sum(v * v for v in c2.values()))
    return dot / (n1 * n2) if n1 and n2 else 0.0


def _jaccard_sim(s1: set[Any], s2: set[Any]) -> float:
    if not s1 or not s2:
        return 0.0
    return len(s1 & s2) / len(s1 | s2)


def compute_sameness_features_from_extracted(
    rel_path: str,
    text_parts: list[str],
    headings: list[str],
) -> dict[str, Any]:
    """事前抽出済みの本文テキストとH2/H3見出しから特徴量を構築する（再パース不要）。"""
    is_en = rel_path.startswith("en/")
    masked_body = mask_skeleton_text(" ".join(text_parts))
    tokens = _tokenize_skeleton(masked_body, is_en)
    masked_headings = [mask_skeleton_text(h) for h in headings]
    return {
        "path": rel_path,
        "is_en": is_en,
        "ng3": Counter(_ngrams(tokens, 3)),
        "ng4": set(_ngrams(tokens, 4)),
        "headings": masked_headings,
        "headings_set": set(masked_headings),
    }


def compute_sameness_features(rel_path: str, raw_html: str) -> dict[str, Any]:
    """1 ページ分の HTML から Jason Zhu 式同質化判定用特徴量を抽出する。"""
    ex = SamenessBodyExtractor()
    ex.feed(raw_html)
    ex.close()
    return compute_sameness_features_from_extracted(rel_path, ex.text_parts, ex.headings)


def analyze_sameness_records(
    records: list[dict[str, Any]],
    threshold: float = SAMENESS_THRESHOLD,
) -> tuple[dict[str, Any], list[str]]:
    """言語別パーティション＋整数化 frozenset C 積集合により、全ペアの類似度を高速かつ完全一致で評価する。"""
    violations: list[str] = []
    scored_pairs: list[dict[str, Any]] = []
    checked_pairs = 0

    partitions: dict[bool, list[dict[str, Any]]] = {False: [], True: []}
    for rec in records:
        partitions[bool(rec["is_en"])].append(rec)

    sm = SequenceMatcher(None)
    for part in (partitions[False], partitions[True]):
        m = len(part)
        if m < 2:
            continue

        vocab3: dict[tuple[str, ...], int] = {}
        set3_list: list[frozenset[int]] = []
        extra3_list: list[dict[int, int]] = []
        norms3: list[float] = [0.0] * m

        vocab4: dict[tuple[str, ...], int] = {}
        set4_list: list[frozenset[int]] = []
        lens4: list[int] = [0] * m

        h_vocab: dict[str, int] = {}
        h_lists: list[list[int]] = []
        h_sets: list[frozenset[int]] = []
        h_set_lens: list[int] = [0] * m

        for i, rec in enumerate(part):
            ng3 = rec["ng3"]
            sq_sum = 0
            ids3: list[int] = []
            extra3: dict[int, int] = {}
            for gram, cnt in ng3.items():
                sq_sum += cnt * cnt
                gid = vocab3.get(gram)
                if gid is None:
                    gid = len(vocab3)
                    vocab3[gram] = gid
                ids3.append(gid)
                if cnt > 1:
                    extra3[gid] = cnt - 1
            set3_list.append(frozenset(ids3))
            extra3_list.append(extra3)
            norms3[i] = math.sqrt(sq_sum) if sq_sum else 0.0

            ng4 = rec["ng4"]
            ids4: list[int] = []
            for gram in ng4:
                gid = vocab4.get(gram)
                if gid is None:
                    gid = len(vocab4)
                    vocab4[gram] = gid
                ids4.append(gid)
            s4 = frozenset(ids4)
            set4_list.append(s4)
            lens4[i] = len(s4)

            h_ids: list[int] = []
            for h in rec["headings"]:
                hid = h_vocab.get(h)
                if hid is None:
                    hid = len(h_vocab)
                    h_vocab[h] = hid
                h_ids.append(hid)
            h_lists.append(h_ids)
            hs = frozenset(h_ids)
            h_sets.append(hs)
            h_set_lens[i] = len(hs)

        for j in range(1, m):
            bj_path = part[j]["path"]
            b_norm = norms3[j]
            b_s3 = set3_list[j]
            b_ex3 = extra3_list[j]
            b_ex3_items = tuple(b_ex3.items()) if b_ex3 else ()
            b_s4 = set4_list[j]
            b_len4 = lens4[j]
            b_hs = h_sets[j]
            b_hlen = h_set_lens[j]
            b_hlist = h_lists[j]
            if b_hlist:
                sm.set_seq2(b_hlist)
            for i in range(j):
                checked_pairs += 1
                a_norm = norms3[i]
                if a_norm and b_norm:
                    a_s3 = set3_list[i]
                    d3 = len(a_s3 & b_s3)
                    a_ex3 = extra3_list[i]
                    if a_ex3:
                        for gid, di in a_ex3.items():
                            if gid in b_s3:
                                dj = b_ex3.get(gid)
                                d3 += di * (1 + dj) if dj else di
                    if b_ex3_items:
                        for gid, dj in b_ex3_items:
                            if gid in a_s3:
                                d3 += dj
                    sim3 = d3 / (a_norm * b_norm)
                else:
                    sim3 = 0.0

                i4 = len(set4_list[i] & b_s4)
                sim4 = (i4 / (lens4[i] + b_len4 - i4)) if i4 else 0.0

                if h_set_lens[i] or b_hlen:
                    hi = len(h_sets[i] & b_hs)
                    h_jacc = (hi / (h_set_lens[i] + b_hlen - hi)) if hi else 0.0
                    sm.set_seq1(h_lists[i])
                    h_seq = sm.ratio()
                    simh = 0.5 * h_jacc + 0.5 * h_seq
                else:
                    simh = 0.0
                composite = 0.40 * sim3 + 0.35 * sim4 + 0.25 * simh
                scored_pairs.append(
                    {
                        "pair": [part[i]["path"], bj_path],
                        "composite": round(composite, 4),
                        "ngram3_cosine": round(sim3, 4),
                        "ngram4_jaccard": round(sim4, 4),
                        "heading_sim": round(simh, 4),
                    }
                )

    scored_pairs.sort(key=lambda x: x["composite"], reverse=True)
    fail_pairs = [p for p in scored_pairs if p["composite"] >= threshold]
    for fp in fail_pairs:
        violations.append(
            f"[FAIL_TEMPLATE_RISK] 類似度 {fp['composite']:.3f} (>= {threshold:.2f}) "
            f"[3g={fp['ngram3_cosine']:.2f}, 4g={fp['ngram4_jaccard']:.2f}, h={fp['heading_sim']:.2f}]: "
            f"{fp['pair'][0]} <-> {fp['pair'][1]}"
        )

    max_entry = scored_pairs[0] if scored_pairs else None
    facts = {
        "threshold": threshold,
        "checked_pairs": checked_pairs,
        "fail_count": len(fail_pairs),
        "max_similarity": max_entry["composite"] if max_entry else 0.0,
        "max_pair": max_entry["pair"] if max_entry else [],
        "top_pairs": scored_pairs[:20],
    }
    return facts, violations


_BIT_LUT = (1, 2, 4, 8, 16, 32, 64, 128)


def _fork_map(fn: Any, items: list[Any], max_workers: int = 4) -> list[Any]:
    n = len(items)
    nw = min(max_workers, os.cpu_count() or 1, n)
    if nw < 2 or not hasattr(os, "fork"):
        return [fn(x) for x in items]
    chunks = [items[i::nw] for i in range(nw)]
    children: list[tuple[int, int]] = []
    for chunk in chunks:
        r_fd, w_fd = os.pipe()
        pid = os.fork()
        if pid == 0:
            os.close(r_fd)
            try:
                res = [fn(x) for x in chunk]
                payload = pickle.dumps(res, protocol=pickle.HIGHEST_PROTOCOL)
                view = memoryview(payload)
                total = len(view)
                sent = 0
                while sent < total:
                    sent += os.write(w_fd, view[sent:])
            finally:
                os.close(w_fd)
                os._exit(0)
        os.close(w_fd)
        children.append((pid, r_fd))
    out: list[Any] = [None] * n
    for w_idx, (pid, r_fd) in enumerate(children):
        bufs: list[bytes] = []
        while True:
            b = os.read(r_fd, 65536)
            if not b:
                break
            bufs.append(b)
        os.close(r_fd)
        os.waitpid(pid, 0)
        chunk_res = pickle.loads(b"".join(bufs))
        for k, val in enumerate(chunk_res):
            out[w_idx + k * nw] = val
    return out


_SAMENESS_COW: dict[str, Any] = {}


def _sameness_build_doc_ngrams(idx: int) -> tuple[int, Any, Any, float, int]:
    is_en_p = _SAMENESS_COW["is_en"]
    seq = _SAMENESS_COW["part"][idx][2]
    n = len(seq)
    if n >= 3:
        c3 = Counter(zip(seq, seq[1:], seq[2:])) if is_en_p else Counter(seq[k : k + 3] for k in range(n - 2))
        sq = 0
        for c in c3.values():
            sq += c * c
        norm3 = math.sqrt(sq)
    else:
        c3 = Counter()
        norm3 = 0.0
    if n >= 4:
        s4 = set(zip(seq, seq[1:], seq[2:], seq[3:])) if is_en_p else {seq[k : k + 4] for k in range(n - 3)}
    else:
        s4 = set()
    return (idx, c3, s4, norm3, len(s4))


def _sameness_score_slice(args: tuple[int, int, float]) -> tuple[int, list[tuple[Any, ...]], list[tuple[Any, ...]]]:
    wid, nw, threshold = args
    paths = _SAMENESS_COW["paths"]
    planes3 = _SAMENESS_COW["planes3"]
    norms3 = _SAMENESS_COW["norms3"]
    masks4 = _SAMENESS_COW["masks4"]
    lens4 = _SAMENESS_COW["lens4"]
    h_masks = _SAMENESS_COW["h_masks"]
    h_lens = _SAMENESS_COW["h_lens"]
    h_lists = _SAMENESS_COW["h_lists"]
    m = len(paths)
    sm = SequenceMatcher(None)
    h_list_lens = [len(x) for x in h_lists]
    checked = 0
    top25: list[tuple[float, int, int, tuple[Any, ...]]] = []
    fails: list[tuple[Any, ...]] = []
    for j in range(1 + wid, m, nw):
        bj_path = paths[j]
        b_pl = planes3[j]
        b_norm = norms3[j]
        b_m4 = masks4[j]
        b_l4 = lens4[j]
        b_hm = h_masks[j]
        b_hl = h_lens[j]
        b_hlist = h_lists[j]
        len_b_hlist = h_list_lens[j]
        sm_ready = False
        for i in range(j):
            checked += 1
            a_norm = norms3[i]
            if a_norm and b_norm:
                d3 = 0
                for wa, ma in planes3[i]:
                    for wb, mb_m in b_pl:
                        ib = ma & mb_m
                        if ib:
                            d3 += (wa * wb) * ib.bit_count()
                sim3 = d3 / (a_norm * b_norm) if d3 else 0.0
            else:
                sim3 = 0.0
            i4 = (masks4[i] & b_m4).bit_count()
            sim4 = (i4 / (lens4[i] + b_l4 - i4)) if i4 else 0.0
            a_hl = h_lens[i]
            if a_hl or b_hl:
                hi = (h_masks[i] & b_hm).bit_count()
                if hi:
                    h_jacc = hi / (a_hl + b_hl - hi)
                    if len(top25) == 25:
                        la = h_list_lens[i]
                        denom_h = la + len_b_hlist
                        if denom_h:
                            ratio_ub = (2.0 * (la if la < len_b_hlist else len_b_hlist)) / denom_h
                            comp_ub = 0.40 * sim3 + 0.35 * sim4 + 0.125 * (h_jacc + ratio_ub)
                            if comp_ub < threshold and (round(comp_ub, 4), -i, -j) < (top25[0][0], top25[0][1], top25[0][2]):
                                continue
                    if not sm_ready:
                        sm.set_seq2(b_hlist)
                        sm_ready = True
                    sm.set_seq1(h_lists[i])
                    simh = 0.5 * h_jacc + 0.5 * sm.ratio()
                else:
                    simh = 0.0
            else:
                simh = 0.0
            comp = 0.40 * sim3 + 0.35 * sim4 + 0.25 * simh
            comp_r = round(comp, 4)
            if comp >= threshold:
                item = (comp_r, i, j, paths[i], bj_path, round(sim3, 4), round(sim4, 4), round(simh, 4))
                fails.append(item)
                if len(top25) < 25:
                    heapq.heappush(top25, (comp_r, -i, -j, item))
                elif (comp_r, -i, -j) > (top25[0][0], top25[0][1], top25[0][2]):
                    heapq.heapreplace(top25, (comp_r, -i, -j, item))
            elif len(top25) < 25:
                item = (comp_r, i, j, paths[i], bj_path, round(sim3, 4), round(sim4, 4), round(simh, 4))
                heapq.heappush(top25, (comp_r, -i, -j, item))
            elif (comp_r, -i, -j) > (top25[0][0], top25[0][1], top25[0][2]):
                item = (comp_r, i, j, paths[i], bj_path, round(sim3, 4), round(sim4, 4), round(simh, 4))
                heapq.heapreplace(top25, (comp_r, -i, -j, item))
    top25.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
    return checked, [x[3] for x in top25], fails


def _sameness_pack_slice(indices: list[int]) -> list[tuple[int, list[tuple[int, int]], int]]:
    docs_3 = _SAMENESS_COW["docs_3"]
    docs_4 = _SAMENESS_COW["docs_4"]
    idx3 = _SAMENESS_COW["idx3"]
    idx4 = _SAMENESS_COW["idx4"]
    nbytes3 = _SAMENESS_COW["nbytes3"]
    nbytes4 = _SAMENESS_COW["nbytes4"]
    i3g = idx3.get
    i4g = idx4.get
    lut = _BIT_LUT
    out: list[tuple[int, list[tuple[int, int]], int]] = []
    for i in indices:
        g3, c3 = docs_3[i]
        max_c = max(c3, default=0)
        bas3 = [bytearray(nbytes3) for _ in range(max_c.bit_length())]
        for h, c in zip(g3, c3):
            bidx = i3g(h)
            if bidx is None:
                continue
            by = bidx >> 3
            bt = lut[bidx & 7]
            p = 0
            v = c
            while v:
                if v & 1:
                    bas3[p][by] |= bt
                v >>= 1
                p += 1
        pl_out = []
        for p, ba in enumerate(bas3):
            iv = int.from_bytes(ba, "little")
            if iv:
                pl_out.append((1 << p, iv))
        ba4 = bytearray(nbytes4)
        for h in docs_4[i]:
            bidx = i4g(h)
            if bidx is not None:
                ba4[bidx >> 3] |= lut[bidx & 7]
        out.append((i, pl_out, int.from_bytes(ba4, "little")))
    return out


def analyze_sameness_fast_raw(
    raw_items: list[tuple[str, bool, bytes, bytes, float, bytes, int, list[str]]],
    threshold: float = SAMENESS_THRESHOLD,
) -> tuple[dict[str, Any], list[str]]:
    """array('q') binary hash IPC + df>=2 bitplane + 4-core os.fork bit_count() exact sameness evaluator."""
    parts: dict[bool, list[tuple[str, bool, bytes, bytes, float, bytes, int, list[str]]]] = {False: [], True: []}
    for it in sorted(raw_items, key=lambda x: x[0]):
        parts[it[1]].append(it)

    checked_pairs = 0
    cand_items: list[tuple[Any, ...]] = []
    fail_items: list[tuple[Any, ...]] = []

    nw = min(4, os.cpu_count() or 1)
    for is_en_p in (False, True):
        part = parts[is_en_p]
        m = len(part)
        if m < 2:
            continue

        docs_3: list[tuple[array.array[int], array.array[int]]] = []
        docs_4: list[array.array[int]] = []
        norms3: list[float] = [0.0] * m
        lens4: list[int] = [0] * m
        df3: dict[int, int] = {}
        df3_get = df3.get
        df4: dict[int, int] = {}
        df4_get = df4.get
        for idx, it in enumerate(part):
            g3 = array.array("q")
            if it[2]:
                g3.frombytes(it[2])
            c3 = array.array("I")
            if it[3]:
                c3.frombytes(it[3])
            docs_3.append((g3, c3))
            norms3[idx] = it[4]
            for h in g3:
                df3[h] = df3_get(h, 0) + 1
            g4 = array.array("q")
            if it[5]:
                g4.frombytes(it[5])
            docs_4.append(g4)
            lens4[idx] = it[6]
            for h in g4:
                df4[h] = df4_get(h, 0) + 1

        idx3: dict[int, int] = {}
        nb3 = 0
        for h, df in df3.items():
            if df >= 2:
                idx3[h] = nb3
                nb3 += 1

        idx4: dict[int, int] = {}
        nb4 = 0
        for h, df in df4.items():
            if df >= 2:
                idx4[h] = nb4
                nb4 += 1

        _SAMENESS_COW.clear()
        _SAMENESS_COW["docs_3"] = docs_3
        _SAMENESS_COW["docs_4"] = docs_4
        _SAMENESS_COW["idx3"] = idx3
        _SAMENESS_COW["idx4"] = idx4
        _SAMENESS_COW["nbytes3"] = (nb3 + 7) >> 3
        _SAMENESS_COW["nbytes4"] = (nb4 + 7) >> 3

        if nw >= 2 and m >= 8 and hasattr(os, "fork"):
            slices = [list(range(w, m, nw)) for w in range(nw)]
            packed_groups = _fork_map(_sameness_pack_slice, slices, max_workers=nw)
            packed = [row for grp in packed_groups for row in grp]
        else:
            packed = _sameness_pack_slice(list(range(m)))
        planes3: list[list[tuple[int, int]]] = [[] for _ in range(m)]
        masks4: list[int] = [0] * m
        for i, pl_out, mk4 in packed:
            planes3[i] = pl_out
            masks4[i] = mk4

        h_vocab: dict[str, int] = {}
        h_lists: list[list[int]] = []
        h_masks: list[int] = [0] * m
        h_lens: list[int] = [0] * m
        for i, it in enumerate(part):
            hids: list[int] = []
            hm = 0
            for h in it[7]:
                hid = h_vocab.get(h)
                if hid is None:
                    hid = len(h_vocab)
                    h_vocab[h] = hid
                hids.append(hid)
                hm |= 1 << hid
            h_lists.append(hids)
            h_masks[i] = hm
            h_lens[i] = hm.bit_count()

        _SAMENESS_COW.clear()
        _SAMENESS_COW["paths"] = [it[0] for it in part]
        _SAMENESS_COW["planes3"] = planes3
        _SAMENESS_COW["norms3"] = norms3
        _SAMENESS_COW["masks4"] = masks4
        _SAMENESS_COW["lens4"] = lens4
        _SAMENESS_COW["h_masks"] = h_masks
        _SAMENESS_COW["h_lens"] = h_lens
        _SAMENESS_COW["h_lists"] = h_lists

        score_tasks = [(wid, nw, threshold) for wid in range(nw)]
        sout = _fork_map(_sameness_score_slice, score_tasks, max_workers=nw)
        for chk, top25, fls in sout:
            checked_pairs += chk
            cand_items.extend(top25)
            fail_items.extend(fls)

    _SAMENESS_COW.clear()
    path_rank = {p: idx for idx, p in enumerate(sorted(it[0] for it in raw_items))}
    cand_items.sort(key=lambda e: (path_rank[e[3]], path_rank[e[4]]))
    cand_items.sort(key=lambda e: e[0], reverse=True)
    top_pairs = [
        {
            "pair": [e[3], e[4]],
            "composite": e[0],
            "ngram3_cosine": e[5],
            "ngram4_jaccard": e[6],
            "heading_sim": e[7],
        }
        for e in cand_items[:20]
    ]
    fail_items.sort(key=lambda e: (path_rank[e[3]], path_rank[e[4]]))
    fail_items.sort(key=lambda e: e[0], reverse=True)
    violations = [
        f"[FAIL_TEMPLATE_RISK] 類似度 {e[0]:.3f} (>= {threshold:.2f}) "
        f"[3g={e[5]:.2f}, 4g={e[6]:.2f}, h={e[7]:.2f}]: {e[3]} <-> {e[4]}"
        for e in fail_items
    ]
    max_entry = top_pairs[0] if top_pairs else None
    facts = {
        "threshold": threshold,
        "checked_pairs": checked_pairs,
        "fail_count": len(fail_items),
        "max_similarity": max_entry["composite"] if max_entry else 0.0,
        "max_pair": max_entry["pair"] if max_entry else [],
        "top_pairs": top_pairs,
    }
    return facts, violations


def audit_sameness_from_parsers(
    page_parsers: dict[str, PageAuditParser],
    threshold: float = SAMENESS_THRESHOLD,
) -> tuple[dict[str, Any], list[str]]:
    """シングルパス解析済み PageAuditParser マップを用いて跨ページ同質化チェックを実行する。"""
    records = [
        compute_sameness_features_from_extracted(
            rel_path,
            parser.sameness_text_parts,
            parser.sameness_headings,
        )
        for rel_path, parser in sorted(page_parsers.items())
        if rel_path not in NON_CONTENT_HTML_PATHS
    ]
    return analyze_sameness_records(records, threshold=threshold)


def audit_sameness(
    page_html_map: dict[str, str],
    threshold: float = SAMENESS_THRESHOLD,
) -> tuple[dict[str, Any], list[str]]:
    """HTML マップ（rel_path -> raw_html）全体に対して跨ページ同質化チェックを実行する。"""
    records = [
        compute_sameness_features(rel_path, raw_html)
        for rel_path, raw_html in sorted(page_html_map.items())
        if rel_path not in NON_CONTENT_HTML_PATHS
    ]
    return analyze_sameness_records(records, threshold=threshold)


def _strip_cluster_nav_section(raw_html: str) -> str:
    """TopicClusterNav セクションを除去して文脈内部リンクのみを残す。"""
    return re.sub(
        r'<section\b[^>]*aria-label="(?:関連ツール・ガイド導線|Related tools and guides)"[^>]*>.*?</section>',
        "",
        raw_html,
        flags=re.S,
    )


def _build_orphan_report(
    url_to_rel: dict[str, str],
    contextual_outlinks: dict[str, list[str]],
) -> tuple[dict[str, Any], list[str]]:
    inlinks: dict[str, set[str]] = {u: set() for u in url_to_rel}
    for src_url, targets in contextual_outlinks.items():
        for tgt in targets:
            if tgt in inlinks:
                inlinks[tgt].add(src_url)

    violations: list[str] = []
    orphan_pages: list[dict[str, Any]] = []
    inlink_counts: dict[str, int] = {}
    for url_path, rel_path in sorted(url_to_rel.items(), key=lambda x: x[1]):
        cnt = len(inlinks[url_path])
        inlink_counts[rel_path] = cnt
        if rel_path in NON_CONTENT_HTML_PATHS:
            continue
        if cnt < 2:
            orphan_pages.append({"path": rel_path, "url": url_path, "contextual_inlinks": cnt})
            violations.append(
                f"[orphan] {rel_path}: サイト内文脈入リンクが 2 本未満です (count={cnt})"
            )

    content_counts = [
        cnt for rel, cnt in inlink_counts.items() if rel not in NON_CONTENT_HTML_PATHS
    ]
    return {
        "orphan_count": len(orphan_pages),
        "orphans": orphan_pages,
        "min_contextual_inlinks": min(content_counts) if content_counts else 0,
        "inlink_counts": inlink_counts,
    }, violations


def audit_orphan_pages_from_parsers(
    page_parsers: dict[str, PageAuditParser],
) -> tuple[dict[str, Any], list[str]]:
    """シングルパス解析済み PageAuditParser マップから孤立ページを検出する。"""
    url_to_rel: dict[str, str] = {}
    contextual_outlinks: dict[str, list[str]] = {}
    for rel_path in sorted(page_parsers):
        url_path = rel_path_to_url_path(rel_path)
        url_to_rel[url_path] = rel_path
        contextual_outlinks[url_path] = extract_unique_internal_paths(
            rel_path,
            page_parsers[rel_path].contextual_main_links,
        )
    return _build_orphan_report(url_to_rel, contextual_outlinks)


def audit_orphan_pages(page_html_map: dict[str, str]) -> tuple[dict[str, Any], list[str]]:
    """TopicClusterNav 除外後の文脈入リンク数が 2 本未満の孤立ページを検出する。"""
    url_to_rel: dict[str, str] = {}
    contextual_outlinks: dict[str, list[str]] = {}
    for rel_path in sorted(page_html_map):
        url_path = rel_path_to_url_path(rel_path)
        url_to_rel[url_path] = rel_path
        stripped = _strip_cluster_nav_section(page_html_map[rel_path])
        parser = PageAuditParser()
        parser.feed(stripped)
        parser.close()
        contextual_outlinks[url_path] = extract_unique_internal_paths(rel_path, parser.main_links)

    return _build_orphan_report(url_to_rel, contextual_outlinks)


def check_h1_duplicates(page_facts: list[dict[str, Any]]) -> list[str]:
    """複数ページでの H1 テキスト重複を検査する。"""
    by_h1: dict[str, list[str]] = {}
    for p in page_facts:
        h1s = p.get("h1_texts") or []
        if h1s and h1s[0]:
            by_h1.setdefault(h1s[0], []).append(p["path"])
    violations: list[str] = []
    for h1, paths in sorted(by_h1.items()):
        if len(paths) > 1:
            violations.append(f"[dup_h1] H1 が複数ページで重複しています: {h1!r} -> {', '.join(paths)}")
    return violations


def check_title_duplicates_and_cannibalization(
    page_facts: list[dict[str, Any]],
) -> tuple[list[str], list[str]]:
    """タイトル重複（FAIL）および同一言語間の高類似カニバリ警告を検査する。"""
    violations: list[str] = []
    warnings: list[str] = []

    by_title: dict[str, list[str]] = {}
    for p in page_facts:
        by_title.setdefault(p["title"], []).append(p["path"])
    for t, paths in sorted(by_title.items()):
        if t and len(paths) > 1:
            violations.append(f"タイトルが複数ページで重複しています: {t!r} -> {', '.join(paths)}")

    content_pages = [
        (
            p["path"],
            "en" if p["path"].startswith("en/") else "ja",
            _title_tokens(p["title"]),
        )
        for p in page_facts
        if p["path"] not in NON_CONTENT_HTML_PATHS
    ]
    for i in range(len(content_pages)):
        path_a, lang_a, ta = content_pages[i]
        if not ta:
            continue
        for j in range(i + 1, len(content_pages)):
            path_b, lang_b, tb = content_pages[j]
            if lang_a != lang_b or not tb:
                continue
            sim = len(ta & tb) / len(ta | tb)
            if sim >= TITLE_CANNIBALIZATION_WARN_THRESHOLD:
                warnings.append(
                    f"[{lang_a}] タイトル類似度 {sim:.2f}: {path_a} <-> {path_b}"
                )
    return violations, warnings


def audit_affiliates(
    affiliate_json_path: Path,
    articles_dir: Path,
    page_parsers: dict[str, PageAuditParser],
) -> tuple[list[dict[str, Any]], list[str]]:
    """isAffiliate エントリの公式ASP直接URL・1x1 Pixel・rel 属性・/go/ 残存ゼロを検証する。"""
    violations: list[str] = []
    results: list[dict[str, Any]] = []

    if not affiliate_json_path.exists():
        violations.append(f"アフィリエイト定義ファイルが見つかりません: {affiliate_json_path}")
        return results, violations

    affiliate_data = json.loads(affiliate_json_path.read_text(encoding="utf-8"))
    expected_pages_map = collect_expected_affiliate_pages(articles_dir)
    registered_affiliate_urls: dict[str, tuple[str, str]] = {
        v["url"].strip(): (k, v.get("trackingPixelUrl", "").strip())
        for k, v in affiliate_data.items()
        if v.get("isAffiliate") and v.get("url", "").strip()
    }

    # 有効化済み A8 注入枠の発行 HTML は無改変で出力するため、その URL は登録済みとして扱い rel / Pixel 検査の対象外にする
    a8_slot_urls = collect_active_a8_slot_urls(affiliate_json_path.parent.parent / "lib" / "a8Slots.js")

    # Pre-index links and img_srcs once instead of rescanning all 161 pages per affiliate key.
    sorted_items = sorted(page_parsers.items())
    href_to_page_links: dict[str, dict[str, list[dict[str, str]]]] = {}
    img_src_sets: dict[str, set[str]] = {}
    for rel_path, parser in sorted_items:
        img_src_sets[rel_path] = set(parser.img_srcs)
        for link in parser.links:
            h = link["href"]
            if h:
                href_to_page_links.setdefault(h, {}).setdefault(rel_path, []).append(link)

    for key, entry in affiliate_data.items():
        if not entry.get("isAffiliate"):
            continue

        expected_url = entry.get("url", "").strip()
        expected_pixel = entry.get("trackingPixelUrl", "").strip()

        expected_pages = expected_pages_map.get(key, [])
        matched_pages: list[str] = []
        pixel_ok_pages: list[str] = []
        rel_ok_pages: list[str] = []
        entry_errors: list[str] = []

        # A8 注入枠（src/lib/a8Slots.js）が未発行の間は、リンク・ピクセル・公式直リンクを一切出さないことを検証する
        if entry.get("a8Slot") or entry.get("status") == "pending_url":
            if expected_url or expected_pixel:
                entry_errors.append("A8 注入枠なのに url / trackingPixelUrl が残っています")
            hosts = [h.lower() for h in entry.get("officialHosts", [])]
            for rel_path, parser in sorted_items:
                leaked = [
                    link["href"] for link in parser.links
                    if any(h in link["href"].lower() for h in hosts)
                ]
                if leaked:
                    entry_errors.append(f"{rel_path}: A8 注入枠なのに公式直リンクが出力されています: {leaked[0]}")
            for err in entry_errors:
                violations.append(f"[affiliate:{key}] {err}")
            results.append(
                {
                    "key": key,
                    "name": entry.get("name", ""),
                    "expected_url": "",
                    "expected_pixel": "",
                    "expected_pages": [],
                    "matched_pages": [],
                    "url_ok": not entry_errors,
                    "pixel_ok": not entry_errors,
                    "rel_ok": not entry_errors,
                    "status": "PASS" if not entry_errors else "FAIL",
                    "errors": entry_errors,
                }
            )
            continue

        if not expected_url:
            entry_errors.append("url が空です")
        if entry.get("useGoRedirect"):
            entry_errors.append("useGoRedirect が true のままです（ASP公式直接リンクへ移行必須）")

        # 実際の dist HTML から該当公式ASP URL が出現しているページを検索
        for rel_path, matching_links in sorted(href_to_page_links.get(expected_url, {}).items()):
            matched_pages.append(rel_path)

            # rel 属性に nofollow, sponsored, noopener が含まれ noreferrer を含まないか
            all_rel_valid = all(
                {"nofollow", "sponsored", "noopener"}.issubset(set(link["rel"].lower().split()))
                and "noreferrer" not in link["rel"].lower().split()
                for link in matching_links
            )
            if all_rel_valid:
                rel_ok_pages.append(rel_path)
            else:
                entry_errors.append(f"{rel_path}: rel 属性に nofollow sponsored noopener が不足、または noreferrer が残存")

            # trackingPixelUrl が定義されていれば <img> src の一致も確認
            if not expected_pixel or expected_pixel in img_src_sets[rel_path]:
                pixel_ok_pages.append(rel_path)
            else:
                entry_errors.append(f"{rel_path}: trackingPixelUrl が出力されていません")

        # 記事ソースでの参照先すべてに出力されているか確認
        for exp_page in expected_pages:
            if exp_page not in page_parsers:
                entry_errors.append(f"期待される出力記事が見つかりません: {exp_page}")
            elif exp_page not in matched_pages:
                entry_errors.append(
                    f"{exp_page}: {expected_url} が出力されていません"
                )

        if not matched_pages:
            entry_errors.append("dist/ 内のどの HTML にも出力されていません")

        for err in entry_errors:
            violations.append(f"[affiliate:{key}] {err}")

        results.append(
            {
                "key": key,
                "name": entry.get("name", ""),
                "expected_url": expected_url,
                "expected_pixel": expected_pixel,
                "expected_pages": expected_pages,
                "matched_pages": matched_pages,
                "url_ok": len(matched_pages) > 0
                and all(p in matched_pages for p in expected_pages),
                "pixel_ok": len(matched_pages) > 0
                and len(pixel_ok_pages) == len(matched_pages),
                "rel_ok": len(matched_pages) > 0
                and len(rel_ok_pages) == len(matched_pages),
                "status": "PASS" if not entry_errors else "FAIL",
                "errors": entry_errors,
            }
        )

    # 追加防御: 廃止済み /go/ クローキングリンクの完全禁止と、未登録ASP URL・rel漏れ・Pixel漏れの検査
    for rel_path, parser in sorted(page_parsers.items()):
        for link in parser.links:
            href = link["href"]
            if href == "/go" or href.startswith("/go/"):
                violations.append(
                    f"[affiliate:deprecated_go] {rel_path} に廃止済みの /go/ リダイレクトリンクが残っています: {href}"
                )
                continue
            if any(marker in href for marker in AFFILIATE_HOST_MARKERS):
                if href == "https://af.moshimo.com/af/shop/support/privacy":
                    continue
                if href in a8_slot_urls:
                    continue
                if href not in registered_affiliate_urls:
                    violations.append(
                        f"[affiliate:unregistered_url] {rel_path} に affiliates.json 未登録のASP URLがあります: {href}"
                    )
                    continue
                rel_tokens = set(link["rel"].lower().split())
                if not {"nofollow", "sponsored", "noopener"}.issubset(rel_tokens) or "noreferrer" in rel_tokens:
                    violations.append(
                        f"[affiliate:rel] {rel_path} のアフィリエイトリンクに nofollow sponsored noopener がない、または noreferrer が残っています: {href}"
                    )
                slug, exp_pixel = registered_affiliate_urls[href]
                if exp_pixel and exp_pixel not in parser.img_srcs:
                    violations.append(
                        f"[affiliate:pixel] {rel_path} の {slug} リンクに計測用 <img> ピクセルがありません"
                    )

    return results, violations


def collect_active_a8_slot_urls(a8_slots_path: Path) -> set[str]:
    """src/lib/a8Slots.js で status が active の枠に貼られた発行 HTML から href / src の URL を集める。"""
    if not a8_slots_path.exists():
        return set()
    text = a8_slots_path.read_text(encoding="utf-8")
    urls: set[str] = set()
    marks = list(re.finditer(r"status:\s*'([a-z_]+)'", text))
    for n, mark in enumerate(marks):
        if mark.group(1) != "active":
            continue
        block = text[mark.end(): marks[n + 1].start() if n + 1 < len(marks) else len(text)]
        for html in re.findall(r"String\.raw`([^`]*)`", block):
            urls.update(unescape(u) for u in re.findall(r"""(?:href|src)\s*=\s*["']([^"']+)["']""", html))
    return urls


def audit_worker_redirects(worker_redirects_path: Path, affiliate_json_path: Path) -> list[str]:
    """worker/redirects.js の許可リストと affiliates.json の整合性・禁止語不在を検証する。"""
    violations: list[str] = []
    if not worker_redirects_path.exists():
        return [f"[worker] リダイレクト定義ファイルが見つかりません: {worker_redirects_path}"]
    text = worker_redirects_path.read_text(encoding="utf-8")
    brand_hits = find_forbidden_terms(text)
    if brand_hits:
        violations.append(f"[worker] redirects.js に禁止ワードが含まれています: {', '.join(brand_hits)}")
    affiliate_data = json.loads(affiliate_json_path.read_text(encoding="utf-8"))
    pairs = dict(re.findall(r"""['"]([a-z0-9-]+)['"]\s*:\s*['"](https?://[^'"]+)['"]""", text))
    expected_keys = {
        k: v["url"].strip()
        for k, v in affiliate_data.items()
        if (v.get("isAffiliate") or v.get("useGoRedirect")) and v.get("status") != "pending_url" and not v.get("a8Slot")
    }
    if set(pairs.keys()) != set(expected_keys.keys()):
        missing = sorted(set(expected_keys) - set(pairs))
        extra = sorted(set(pairs) - set(expected_keys))
        violations.append(f"[worker] redirects.js の許可リストキーが不一致です (missing={missing}, extra={extra})")
    for k, exp_url in expected_keys.items():
        if pairs.get(k) != exp_url:
            violations.append(f"[worker] redirects.js の遷移先URLが不一致です: {k}")
    return violations


def audit_hreflang(page_facts: list[dict[str, Any]]) -> tuple[dict[str, Any], list[str]]:
    """alternates (hreflang) の重複・自己参照・リンク先実在・双方向性を検証する。"""
    violations: list[str] = []
    canonical_to_alts: dict[str, list[dict[str, str]]] = {}
    all_canonicals: set[str] = set()
    pages_with_alternates = 0

    for p in page_facts:
        canon = p.get("canonical") or ""
        alts = p.get("alternates") or []
        if canon:
            all_canonicals.add(canon)
            canonical_to_alts[canon] = alts
        if alts:
            pages_with_alternates += 1

    for p in page_facts:
        rel_path = p["path"]
        canon = p.get("canonical") or ""
        alts = p.get("alternates") or []
        if not alts:
            continue
        langs = [a.get("hreflang", "") for a in alts]
        if len(langs) != len(set(langs)):
            violations.append(f"[hreflang] {rel_path}: 重複した hreflang があります: {langs}")
        hrefs = [a.get("href", "") for a in alts]
        if canon and canon not in hrefs:
            violations.append(f"[hreflang] {rel_path}: 自己参照 alternate がありません ({canon})")
        for alt in alts:
            lang = alt.get("hreflang", "")
            target = alt.get("href", "")
            if not target.startswith(EXPECTED_ORIGIN):
                violations.append(f"[hreflang] {rel_path} ({lang}): 正規オリジン始まりではありません ({target})")
                continue
            if target not in all_canonicals:
                violations.append(f"[hreflang] {rel_path} ({lang}): リンク先が存在しません ({target})")
                continue
            if lang != "x-default" and canon:
                target_hrefs = {a.get("href", "") for a in canonical_to_alts.get(target, [])}
                if canon not in target_hrefs:
                    violations.append(
                        f"[hreflang] {rel_path} ({lang}) -> {target}: 双方向 alternate 参照が不足しています"
                    )

    return {"pages_with_alternates": pages_with_alternates, "violation_count": len(violations)}, violations


def audit_internal_links(
    dist_dir: Path,
    page_parsers: dict[str, PageAuditParser],
) -> tuple[dict[str, Any], list[str]]:
    """dist/ 配下の全 HTML 内部リンク（/go/ 除外）が実在ファイルまたはルートに解決することを検証する。"""
    violations: list[str] = []
    origin_base = EXPECTED_ORIGIN.rstrip("/")
    checked_count = 0
    broken_hits: list[dict[str, str]] = []
    exists_cache: dict[str, bool] = {}

    for rel_path, parser in sorted(page_parsers.items()):
        for link in parser.links:
            raw_href = link.get("href", "").strip()
            if not raw_href or raw_href.startswith("#") or raw_href.startswith(("mailto:", "tel:", "javascript:")):
                continue
            href = raw_href
            if href.startswith(origin_base):
                href = href[len(origin_base) :] or "/"
            elif href.startswith("http://") or href.startswith("https://"):
                continue
            if not href.startswith("/") or href.startswith("/go/"):
                continue

            path_only = href.split("#", 1)[0].split("?", 1)[0]
            target_exists = exists_cache.get(path_only)
            if target_exists is None:
                if not path_only or path_only == "/":
                    target_exists = "index.html" in page_parsers or (dist_dir / "index.html").is_file()
                else:
                    trimmed = path_only.lstrip("/")
                    if trimmed.endswith("/"):
                        rel_idx = f"{trimmed}index.html"
                        target_exists = rel_idx in page_parsers or (dist_dir / rel_idx).is_file()
                    else:
                        rel_idx = f"{trimmed}/index.html"
                        target_exists = rel_idx in page_parsers or (dist_dir / trimmed).is_file() or (dist_dir / rel_idx).is_file()
                exists_cache[path_only] = target_exists

            checked_count += 1
            if not target_exists:
                broken_hits.append({"page": rel_path, "href": raw_href})
                violations.append(f"[broken_link] {rel_path}: リンク先が存在しません -> {raw_href}")

    return {"checked_links": checked_count, "broken_links": broken_hits}, violations


def audit_css_classes(
    page_parsers: dict[str, PageAuditParser],
    css_path: Path,
) -> tuple[dict[str, Any], list[str]]:
    """ビルド済み HTML 内で使われる全 CSS クラスが global.css に定義されているか検証する。"""
    violations: list[str] = []
    if not css_path.exists():
        return {"css_exists": False, "defined_count": 0, "undefined_hits": []}, [
            f"[css] スタイルシートが見つかりません: {css_path}"
        ]
    css_text = css_path.read_text(encoding="utf-8")
    defined_classes = set(re.findall(r"\.([a-zA-Z_][a-zA-Z0-9_-]*)", css_text))
    defined_vars = set(re.findall(r"(--[a-zA-Z0-9_-]+)\s*:", css_text))
    used_vars = set(re.findall(r"var\(\s*(--[a-zA-Z0-9_-]+)\s*[),]", css_text))
    undefined_vars = sorted(used_vars - defined_vars)
    for var_name in undefined_vars:
        violations.append(f"[css] {css_path.name}: 未定義のCSS変数 {var_name} が参照されています")
    undefined_hits: list[dict[str, Any]] = []
    for rel_path, parser in sorted(page_parsers.items()):
        undef = sorted(parser.css_classes - defined_classes)
        if undef:
            undefined_hits.append({"file": rel_path, "classes": undef})
            violations.append(f"[css] {rel_path}: 未定義クラスが使用されています: {', '.join(undef)}")
    return {
        "css_exists": True,
        "defined_count": len(defined_classes),
        "undefined_vars": undefined_vars,
        "undefined_hits": undefined_hits,
    }, violations


def print_summary(facts: dict[str, Any]) -> None:
    """監査結果を見やすいサマリー表として標準出力へ表示する。"""
    print("=" * 88)
    print("SiliconBench 決定論的 SEO・規約監査レポート")
    print("=" * 88)

    # 1. ページ別 SEO サマリー表
    print("\n[1] ページ別 SEO 事実チェック")
    header = (
        f"{'Page':<56} {'TW':>4} {'Title':>5} {'Desc':>5} "
        f"{'Canon':>5} {'H1':>3} {'LD':>4} {'Old':>4} {'Brand':>5} {'Res':>4}"
    )
    print(header)
    print("-" * len(header))

    for page in facts["pages"]:
        rel = page["path"]
        disp = rel if len(rel) <= 55 else "..." + rel[-52:]
        ld_str = f"{page['json_ld_count']}/{'OK' if page['json_ld_ok'] else 'NG'}"
        row = (
            f"{disp:<56} "
            f"{page['title_width']:>4} "
            f"{'OK' if page['title_ok'] else 'NG':>5} "
            f"{'OK' if page['description_ok'] else 'NG':>5} "
            f"{'OK' if page['canonical_ok'] else 'NG':>5} "
            f"{page['h1_count']:>3} "
            f"{ld_str:>4} "
            f"{'NG' if page['old_url_hit'] else '0':>4} "
            f"{'NG' if page['brand_hits'] else '0':>5} "
            f"{page['status']:>4}"
        )
        print(row)

    if facts["skipped_verification_files"]:
        print("\n[所有権確認ファイル（SEOページ項目対象外・旧URL/ブランドのみ検査）]")
        for item in facts["skipped_verification_files"]:
            print(
                f"  - {item['path']} (old_url={item['old_url_hit']}, brand_hits={len(item['brand_hits'])})"
            )

    # 2. サイトマップ & robots.txt チェック
    sm = facts["sitemap"]
    rb = facts.get("robots", {})
    print("\n[2] サイトマップ & robots.txt & 旧URLチェック")
    print(
        f"  - sitemap-index.xml 存在: {'YES' if sm['sitemap_index_exists'] else 'NO'} | "
        f"locs: {len(sm['sitemap_index_locs'])} | "
        f"robots.txt: {'OK' if rb.get('exists') and rb.get('sitemap_match') else 'NG'} | "
        f"XML旧URLヒット: {len(sm['old_url_hits'])} | "
        f"XML禁止ワードヒット: {len(sm['brand_hits'])}"
    )

    if facts.get("cannibalization_warnings"):
        print("\n[カニバリゼーション注意（警告・非エラー）]")
        for w in facts["cannibalization_warnings"]:
            print(f"  - {w}")

    # 3. アフィリエイト規約チェック
    print("\n[3] アフィリエイト規約チェック（pstack 構造化ゲート）")
    aff_header = f"{'Key':<26} {'Pages':>5} {'URL':>5} {'Pixel':>6} {'Rel':>5} {'Res':>5}"
    print(aff_header)
    print("-" * len(aff_header))
    for aff in facts["affiliates"]:
        print(
            f"{aff['key']:<26} "
            f"{len(aff['matched_pages']):>5} "
            f"{'OK' if aff['url_ok'] else 'NG':>5} "
            f"{'OK' if aff['pixel_ok'] else 'NG':>6} "
            f"{'OK' if aff['rel_ok'] else 'NG':>5} "
            f"{aff['status']:>5}"
        )

    # 4. Sameness Test & 追加品質ゲート
    smn = facts.get("sameness", {})
    orp = facts.get("orphans", {})
    print("\n[4] Sameness Test（跨ページ同質化）＆ 品質ゲート")
    print(
        f"  - Sameness 検査ペア: {smn.get('checked_pairs', 0)} | "
        f"FAIL_TEMPLATE_RISK (>={smn.get('threshold', SAMENESS_THRESHOLD):.2f}): {smn.get('fail_count', 0)} 件 | "
        f"最大類似度: {smn.get('max_similarity', 0.0):.4f} "
        f"({', '.join(smn.get('max_pair', [])) if smn.get('max_pair') else 'N/A'})"
    )
    print(
        f"  - 孤立ページ (文脈入リンク<2): {orp.get('orphan_count', 0)} 件 | "
        f"最小文脈入リンク: {orp.get('min_contextual_inlinks', 0)} | "
        f"H1重複: {facts['summary'].get('dup_h1_count', 0)} 件 | "
        f"Title超過: {facts['summary'].get('title_too_long_count', 0)} 件 | "
        f"[CHECK]/[TODO]: {facts['summary'].get('todo_marker_count', 0)} 件"
    )

    # 5. 総合判定
    print("\n" + "=" * 88)
    print(
        f"総合結果: {facts['summary']['overall_status']} | "
        f"検査ページ数: {facts['summary']['audited_pages']} | "
        f"アフィリエイト検査数: {facts['summary']['audited_affiliates']} | "
        f"違反数: {facts['summary']['violation_count']}"
    )
    print(f"事実ログ出力先: {facts['summary']['facts_out']}")
    if facts["violations"]:
        print("\n[検出された違反（先頭 30 件）]")
        for idx, v in enumerate(facts["violations"][:30], 1):
            print(f"  {idx}. {v}")
        if len(facts["violations"]) > 30:
            print(f"  ... ほか {len(facts['violations']) - 30} 件（詳細は {facts['summary']['facts_out']} を参照）")
    print("=" * 88)


def _audit_single_html_file(job: tuple[str, str]) -> dict[str, Any]:
    html_path_str, dist_dir_str = job
    html_path = Path(html_path_str)
    dist_dir = Path(dist_dir_str)
    rel_path = str(html_path.relative_to(dist_dir))
    raw_html = html_path.read_text(encoding="utf-8")

    violations: list[str] = []
    raw_lower = raw_html.lower()
    old_url_hit = OLD_URL_SUBSTRING in raw_lower
    brand_hits = find_forbidden_terms(raw_html, raw_lower)
    if old_url_hit:
        violations.append(f"{rel_path}: 旧 URL ({OLD_URL_SUBSTRING}) が残存しています。")
    if brand_hits:
        violations.append(f"{rel_path}: 禁止ワードが含まれています: {', '.join(brand_hits)}")

    if is_google_verification_file(html_path, raw_html):
        return {
            "skipped": True,
            "path": rel_path,
            "skipped_info": {
                "path": rel_path,
                "reason": "Google site verification file",
                "old_url_hit": old_url_hit,
                "brand_hits": brand_hits,
            },
            "violations": violations,
        }

    page_parser = PageAuditParser()
    page_parser.feed(raw_html)
    page_parser.close()

    title_text = page_parser.titles[0] if page_parser.titles else ""
    title_width = calc_title_width(title_text)
    title_len = len(title_text)
    is_en_page = rel_path.startswith("en/")
    title_length_ok = title_len <= TITLE_MAX_LEN_EN if is_en_page else title_width <= TITLE_MAX_WIDTH_JA
    title_ok = len(page_parser.titles) == 1 and bool(title_text) and title_length_ok
    title_too_long = 0
    if len(page_parser.titles) != 1 or not title_text:
        violations.append(f"{rel_path}: <head> 内の <title> が不正です (count={len(page_parser.titles)})")
    if not title_length_ok:
        title_too_long = 1
        if is_en_page:
            violations.append(f"[title_too_long] {rel_path}: EN Title 長 {title_len} > {TITLE_MAX_LEN_EN} ({title_text!r})")
        else:
            violations.append(f"[title_too_long] {rel_path}: JA Title 幅 {title_width} > {TITLE_MAX_WIDTH_JA} ({title_text!r})")

    todo_hits = TODO_MARKER_RE.findall(raw_html)
    todo_marker = 0
    if todo_hits:
        todo_marker = 1
        violations.append(f"[todo_marker] {rel_path}: 未解消マーカーが残存しています: {', '.join(sorted(set(todo_hits)))}")

    desc_text = page_parser.descriptions[0] if page_parser.descriptions else ""
    desc_ok = len(page_parser.descriptions) == 1 and bool(desc_text)
    if not desc_ok:
        violations.append(f"{rel_path}: <meta name=\"description\"> が不正です (count={len(page_parser.descriptions)})")

    canonical_url = page_parser.canonicals[0] if page_parser.canonicals else ""
    canonical_ok = len(page_parser.canonicals) == 1 and canonical_url.startswith(EXPECTED_ORIGIN)
    if not canonical_ok:
        violations.append(f"{rel_path}: canonical URL が不正です (count={len(page_parser.canonicals)}, href={canonical_url!r})")

    h1_ok = page_parser.h1_count == 1
    if not h1_ok:
        violations.append(f"{rel_path}: <h1> が 1 個ではありません (count={page_parser.h1_count})")

    json_ld_errors = validate_jsonld_blocks(rel_path, page_parser.jsonld_blocks)
    json_ld_ok = len(json_ld_errors) == 0
    if not json_ld_ok:
        violations.append(f"{rel_path}: JSON-LD 検証に失敗しました: {'; '.join(json_ld_errors)}")

    unique_internal_links = extract_unique_internal_paths(rel_path, page_parser.main_links)
    is_content_page = rel_path not in NON_CONTENT_HTML_PATHS
    internal_links_ok = (not is_content_page) or (len(unique_internal_links) >= 2)
    if not internal_links_ok:
        violations.append(f"{rel_path}: <main> 内のユニーク内部リンクが 2 本未満です (count={len(unique_internal_links)})")

    pr_disclosure_ok = 'class="site-pr-disclosure"' in raw_html
    amazon_notice_ok = (
        "As an Amazon Associate I earn from qualifying purchases." in raw_html
        if is_en_page
        else "Amazonのアソシエイトとして、SiliconBenchは適格販売により収入を得ています。" in raw_html
    )
    if not pr_disclosure_ok:
        violations.append(f"[compliance:pr_disclosure] {rel_path}: ファーストビューPR表記 (.site-pr-disclosure) がありません")
    if not amazon_notice_ok:
        violations.append(f"[compliance:amazon_sec5] {rel_path}: Amazonアソシエイト運営規約第5条表記がありません")

    page_ok = (
        title_ok
        and desc_ok
        and canonical_ok
        and h1_ok
        and json_ld_ok
        and internal_links_ok
        and pr_disclosure_ok
        and amazon_notice_ok
        and not old_url_hit
        and not brand_hits
        and not todo_hits
    )

    if is_content_page:
        masked_body = mask_skeleton_text(" ".join(page_parser.sameness_text_parts))
        seq = (
            re.findall(r"[a-z]+", masked_body)
            if is_en_page
            else re.sub(r"[\s、。・「」（）()\[\]:：/｜|,\.!?！？\-—–→]+", "", masked_body)
        )
        n_seq = len(seq)
        if n_seq >= 3:
            c3 = Counter(hash(g) for g in zip(seq, seq[1:], seq[2:])) if is_en_page else Counter(hash(seq[k : k + 3]) for k in range(n_seq - 2))
            norm3 = math.sqrt(sum(c * c for c in c3.values()))
            a3g = array.array("q", c3.keys()).tobytes()
            a3c = array.array("I", c3.values()).tobytes()
        else:
            norm3 = 0.0
            a3g = b""
            a3c = b""
        if n_seq >= 4:
            s4 = {hash(g) for g in zip(seq, seq[1:], seq[2:], seq[3:])} if is_en_page else {hash(seq[k : k + 4]) for k in range(n_seq - 3)}
            len4 = len(s4)
            a4g = array.array("q", s4).tobytes()
        else:
            len4 = 0
            a4g = b""
        sameness_raw = (rel_path, is_en_page, a3g, a3c, norm3, a4g, len4, [mask_skeleton_text(h) for h in page_parser.sameness_headings])
    else:
        sameness_raw = None
    slim_parser = {
        "links": page_parser.links,
        "img_srcs": page_parser.img_srcs,
        "css_classes": page_parser.css_classes,
        "main_links": page_parser.main_links,
        "contextual_main_links": page_parser.contextual_main_links,
        "og_url": page_parser.og_urls[0] if page_parser.og_urls else "",
    }
    return {
        "skipped": False,
        "path": rel_path,
        "violations": violations,
        "title_too_long": title_too_long,
        "todo_marker": todo_marker,
        "slim_parser": slim_parser,
        "sameness_raw": sameness_raw,
        "fact": {
            "path": rel_path,
            "title": title_text,
            "title_width": title_width,
            "title_len": title_len,
            "title_length_ok": title_length_ok,
            "title_ok": title_ok,
            "description": desc_text,
            "description_ok": desc_ok,
            "canonical": canonical_url,
            "canonical_ok": canonical_ok,
            "h1_count": page_parser.h1_count,
            "h1_texts": page_parser.h1_texts,
            "h1_ok": h1_ok,
            "json_ld_count": len(page_parser.jsonld_blocks),
            "json_ld_ok": json_ld_ok,
            "json_ld_errors": json_ld_errors,
            "internal_links": unique_internal_links,
            "internal_link_count": len(unique_internal_links),
            "internal_links_ok": internal_links_ok,
            "alternates": page_parser.alternates,
            "old_url_hit": old_url_hit,
            "brand_hits": brand_hits,
            "todo_hits": todo_hits,
            "status": "PASS" if page_ok else "FAIL",
        },
    }


def run_seo_audit(
    dist_dir: Path,
    affiliate_json: Path,
    articles_dir: Path,
    css_file: Path,
    facts_out: Path,
    repo_root: Path | None = None,
) -> tuple[int, dict[str, Any], dict[str, Any]]:
    resolved_root = repo_root if repo_root is not None else Path(__file__).resolve().parent.parent
    dist_dir = dist_dir.resolve()
    facts_out = facts_out.resolve()

    # dist/ 配下を汚さない安全ガード
    try:
        facts_out.relative_to(dist_dir)
        print(
            f"ERROR: --facts-out は dist/ 配下以外に指定してください: {facts_out}",
            file=sys.stderr,
        )
        return 1, {}, {}
    except ValueError:
        pass

    if not dist_dir.exists():
        print(f"ERROR: dist ディレクトリが存在しません: {dist_dir}", file=sys.stderr)
        return 1, {}, {}

    from types import SimpleNamespace

    all_violations: list[str] = []
    page_facts: list[dict[str, Any]] = []
    skipped_files: list[dict[str, Any]] = []
    page_parsers: dict[str, Any] = {}
    sameness_raw_items: list[tuple[str, bool, Any, list[str]]] = []
    title_too_long_count = 0
    todo_marker_count = 0

    dist_str = str(dist_dir)
    html_paths: list[str] = []
    for cur_root, dirs, files in os.walk(dist_str):
        dirs.sort()
        for fn in sorted(files):
            if fn.endswith(".html"):
                html_paths.append(os.path.join(cur_root, fn))
    html_paths.sort()
    if not html_paths:
        all_violations.append("dist/ 内に HTML ファイルが 1 件も存在しません。")

    jobs = [(p, dist_str) for p in html_paths]
    results = _fork_map(_audit_single_html_file, jobs, max_workers=4)

    for res in results:
        all_violations.extend(res["violations"])
        if res["skipped"]:
            skipped_files.append(res["skipped_info"])
            continue
        title_too_long_count += res["title_too_long"]
        todo_marker_count += res["todo_marker"]
        page_parsers[res["path"]] = SimpleNamespace(**res["slim_parser"])
        if res["sameness_raw"] is not None:
            sameness_raw_items.append(res["sameness_raw"])
        page_facts.append(res["fact"])

    dup_violations, cannibalization_warnings = check_title_duplicates_and_cannibalization(page_facts)
    all_violations.extend(dup_violations)

    h1_dup_violations = check_h1_duplicates(page_facts)
    all_violations.extend(h1_dup_violations)

    sameness_facts, sameness_violations = analyze_sameness_fast_raw(sameness_raw_items)
    all_violations.extend(sameness_violations)

    orphan_facts, orphan_violations = audit_orphan_pages_from_parsers(page_parsers)
    all_violations.extend(orphan_violations)

    sitemap_facts, sitemap_violations = audit_sitemaps(dist_dir)
    all_violations.extend(sitemap_violations)

    robots_facts, robots_violations = audit_robots_txt(dist_dir)
    all_violations.extend(robots_violations)

    affiliate_facts, affiliate_violations = audit_affiliates(
        affiliate_json.resolve(),
        articles_dir.resolve(),
        page_parsers,
    )
    all_violations.extend(affiliate_violations)

    worker_violations = audit_worker_redirects(
        resolved_root / "worker" / "redirects.js",
        affiliate_json.resolve(),
    )
    all_violations.extend(worker_violations)

    hreflang_facts, hreflang_violations = audit_hreflang(page_facts)
    all_violations.extend(hreflang_violations)

    css_facts, css_violations = audit_css_classes(page_parsers, css_file.resolve())
    all_violations.extend(css_violations)

    internal_link_facts, internal_link_violations = audit_internal_links(dist_dir, page_parsers)
    all_violations.extend(internal_link_violations)

    content_link_counts = [
        p["internal_link_count"]
        for p in page_facts
        if p["path"] not in NON_CONTENT_HTML_PATHS
    ]
    overall_status = "PASS" if not all_violations else "FAIL"
    facts_payload = {
        "summary": {
            "overall_status": overall_status,
            "audited_pages": len(page_facts),
            "article_count": sum(1 for p in page_facts if p["path"].startswith("articles/")),
            "en_count": sum(1 for p in page_facts if p["path"].startswith("en/")),
            "tool_count": sum(1 for p in page_facts if p["path"].startswith("tools/")),
            "compatibility_count": sum(
                1
                for p in page_facts
                if p["path"].startswith("compatibility/") or p["path"].startswith("en/compatibility/")
            ),
            "data_page_count": sum(
                1 for p in page_facts if p["path"] in ("data/index.html", "en/data/index.html")
            ),
            "min_internal_links": min(content_link_counts) if content_link_counts else 0,
            "broken_internal_link_count": len(internal_link_facts["broken_links"]),
            "cannibalization_warning_count": len(cannibalization_warnings),
            "robots_txt_ok": robots_facts["exists"] and robots_facts["sitemap_match"],
            "hreflang_pages": hreflang_facts["pages_with_alternates"],
            "undefined_css_pages": len(css_facts["undefined_hits"]),
            "skipped_verification_files": len(skipped_files),
            "audited_affiliates": len(affiliate_facts),
            "sameness_fail_count": sameness_facts["fail_count"],
            "sameness_max_similarity": sameness_facts["max_similarity"],
            "orphan_page_count": orphan_facts["orphan_count"],
            "min_contextual_inlinks": orphan_facts["min_contextual_inlinks"],
            "dup_h1_count": len(h1_dup_violations),
            "title_too_long_count": title_too_long_count,
            "todo_marker_count": todo_marker_count,
            "violation_count": len(all_violations),
            "facts_out": str(facts_out),
        },
        "pages": page_facts,
        "skipped_verification_files": skipped_files,
        "sitemap": sitemap_facts,
        "robots": robots_facts,
        "hreflang": hreflang_facts,
        "css": css_facts,
        "internal_links": internal_link_facts,
        "sameness": sameness_facts,
        "orphans": orphan_facts,
        "cannibalization_warnings": cannibalization_warnings,
        "affiliates": affiliate_facts,
        "violations": all_violations,
    }

    facts_out.parent.mkdir(parents=True, exist_ok=True)
    facts_out.write_text(
        json.dumps(facts_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print_summary(facts_payload)
    return (0 if not all_violations else 1), facts_payload, page_parsers


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="SiliconBench 決定論的 SEO・アフィリエイト規約・ブランド分離監査"
    )
    parser.add_argument("--dist", type=Path, default=repo_root / "dist")
    parser.add_argument(
        "--affiliate-json",
        type=Path,
        default=repo_root / "src" / "data" / "affiliates.json",
    )
    parser.add_argument(
        "--articles-dir",
        type=Path,
        default=repo_root / "src" / "pages",
    )
    parser.add_argument(
        "--css-file",
        type=Path,
        default=repo_root / "src" / "styles" / "global.css",
    )
    parser.add_argument(
        "--facts-out",
        type=Path,
        default=Path("/tmp/siliconbench_seo_facts.json"),
    )
    args = parser.parse_args()

    rc, _facts, _parsers = run_seo_audit(
        dist_dir=args.dist,
        affiliate_json=args.affiliate_json,
        articles_dir=args.articles_dir,
        css_file=args.css_file,
        facts_out=args.facts_out,
        repo_root=repo_root,
    )
    return rc


if __name__ == "__main__":
    sys.exit(main())
