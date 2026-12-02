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
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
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
FORBIDDEN_SUBSTRINGS = (
    "京大",
    "京都大学",
    "Kyoto University",
    "AutoTool Lab",
    "autotool-lab",
    "booth.pm",
    "Gumroad",
    "/Users/",
    "DMM FX",
    "セルフバック",
)
# ・単語境界一致（英字略語などの誤検知を防ぐため \b で区切る）
FORBIDDEN_WORD_PATTERNS = (
    re.compile(r"\bCCII\b", re.IGNORECASE),
    re.compile(r"\bBOOTH\b", re.IGNORECASE),
)

# Astro 記事ソースから linkKey="..." を抽出する正規表現
LINK_KEY_PATTERN = re.compile(r'linkKey\s*=\s*["\']([^"\']+)["\']')


def calc_title_width(text: str) -> int:
    """全角（F/W/A）を 2、半角を 1 としてタイトル文字幅を計算する。"""
    width = 0
    for ch in text:
        eaw = unicodedata.east_asian_width(ch)
        width += 2 if eaw in ("F", "W", "A") else 1
    return width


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
        self.alternates: list[dict[str, str]] = []

        self.links: list[dict[str, str]] = []
        self.img_srcs: list[str] = []
        self.css_classes: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_lower = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        raw_cls = attr_map.get("class", "")
        if raw_cls:
            for cls_name in raw_cls.split():
                if cls_name:
                    self.css_classes.add(cls_name)

        if tag_lower == "head":
            self.in_head = True
        elif tag_lower == "main":
            self.in_main = True
        elif tag_lower == "svg":
            self.svg_depth += 1
        elif tag_lower == "title" and self.in_head and self.svg_depth == 0:
            # <head> 内かつ <svg> 外の <title> のみを対象にする
            self.in_head_title = True
            self.current_title_parts = []
        elif tag_lower == "meta" and self.in_head:
            if attr_map.get("name", "").strip().lower() == "description":
                self.descriptions.append(attr_map.get("content", "").strip())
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
        elif tag_lower == "svg":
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


def is_google_verification_file(path: Path, content: str) -> bool:
    """Google Search Console の所有権確認 HTML ファイルかを判定する。"""
    return path.name.startswith("google") and content.lstrip().startswith(
        "google-site-verification:"
    )


def find_forbidden_terms(content: str) -> list[str]:
    """コンテンツ内から禁止ワードを抽出し、重複排除して返す。"""
    hits: list[str] = []
    content_lower = content.lower()
    for term in FORBIDDEN_SUBSTRINGS:
        if term.lower() in content_lower:
            hits.append(term)
    for pattern in FORBIDDEN_WORD_PATTERNS:
        match = pattern.search(content)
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
        or (rel_path.startswith("en/") and not is_tool and not is_compatibility and not is_data_page)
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
    clean = title.split("｜", 1)[0].split("|", 1)[0]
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
        p
        for p in page_facts
        if p["path"] not in ("index.html", "about/index.html", "privacy/index.html")
    ]
    for i in range(len(content_pages)):
        for j in range(i + 1, len(content_pages)):
            a, b = content_pages[i], content_pages[j]
            lang_a = "en" if a["path"].startswith("en/") else "ja"
            lang_b = "en" if b["path"].startswith("en/") else "ja"
            if lang_a != lang_b:
                continue
            ta = _title_tokens(a["title"])
            tb = _title_tokens(b["title"])
            if not ta or not tb:
                continue
            sim = len(ta & tb) / len(ta | tb)
            if sim >= 0.70:
                warnings.append(
                    f"[{lang_a}] タイトル類似度 {sim:.2f}: {a['path']} <-> {b['path']}"
                )
    return violations, warnings


def audit_affiliates(
    affiliate_json_path: Path,
    articles_dir: Path,
    page_parsers: dict[str, PageAuditParser],
) -> tuple[list[dict[str, Any]], list[str]]:
    """isAffiliate / useGoRedirect エントリの /go/<slug> 経由URL・Pixel・rel 属性・生URL非露出を検証する。"""
    violations: list[str] = []
    results: list[dict[str, Any]] = []

    if not affiliate_json_path.exists():
        violations.append(f"アフィリエイト定義ファイルが見つかりません: {affiliate_json_path}")
        return results, violations

    affiliate_data = json.loads(affiliate_json_path.read_text(encoding="utf-8"))
    expected_pages_map = collect_expected_affiliate_pages(articles_dir)
    allowed_go_hrefs: set[str] = {
        f"/go/{k}"
        for k, v in affiliate_data.items()
        if v.get("isAffiliate") or v.get("useGoRedirect")
    }

    for key, entry in affiliate_data.items():
        if not entry.get("isAffiliate"):
            continue

        expected_url = entry.get("url", "").strip()
        expected_go_href = f"/go/{key}" if entry.get("useGoRedirect", True) else expected_url
        expected_pixel = entry.get("trackingPixelUrl", "").strip()

        expected_pages = expected_pages_map.get(key, [])
        matched_pages: list[str] = []
        pixel_ok_pages: list[str] = []
        rel_ok_pages: list[str] = []
        entry_errors: list[str] = []

        if not expected_url:
            entry_errors.append("url が空です")

        # 実際の dist HTML から該当 /go/<slug> リンクが出現しているページを検索
        for rel_path, parser in sorted(page_parsers.items()):
            matching_links = [
                link for link in parser.links if link["href"] == expected_go_href
            ]
            if not matching_links:
                continue

            matched_pages.append(rel_path)

            # rel 属性に sponsored, noopener, noreferrer が含まれるか
            all_rel_valid = all(
                {"sponsored", "noopener", "noreferrer"}.issubset(set(link["rel"].lower().split()))
                for link in matching_links
            )
            if all_rel_valid:
                rel_ok_pages.append(rel_path)
            else:
                entry_errors.append(f"{rel_path}: rel 属性に sponsored noopener noreferrer が不足")

            # trackingPixelUrl が定義されていれば <img> src の一致も確認
            if not expected_pixel or expected_pixel in parser.img_srcs:
                pixel_ok_pages.append(rel_path)
            else:
                entry_errors.append(f"{rel_path}: trackingPixelUrl が出力されていません")

        # 記事ソースでの参照先すべてに出力されているか確認
        for exp_page in expected_pages:
            if exp_page not in page_parsers:
                entry_errors.append(f"期待される出力記事が見つかりません: {exp_page}")
            elif exp_page not in matched_pages:
                entry_errors.append(
                    f"{exp_page}: {expected_go_href} が出力されていません"
                )

        if not matched_pages:
            entry_errors.append("dist/ 内のどの HTML にも出力されていません")

        for err in entry_errors:
            violations.append(f"[affiliate:{key}] {err}")

        results.append(
            {
                "key": key,
                "name": entry.get("name", ""),
                "expected_url": expected_go_href,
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

    # 追加防御: dist HTML に生のアフィリエイトドメイン (px.a8.net / af.moshimo.com) が直接リンクとして露出していないか、
    # および /go/<slug> が許可リスト外の未登録スラッグや rel 漏れになっていないか検査する
    for rel_path, parser in sorted(page_parsers.items()):
        for link in parser.links:
            href = link["href"]
            if any(marker in href for marker in AFFILIATE_HOST_MARKERS):
                violations.append(
                    f"[affiliate:raw_leak] {rel_path} に /go/ 未経由の直接アフィリエイトURLが残っています: {href}"
                )
            if href.startswith("/go/"):
                norm_go = href.rstrip("/")
                if norm_go not in allowed_go_hrefs:
                    violations.append(
                        f"[affiliate:unknown_go] {rel_path} に未登録の /go/ リンクがあります: {href}"
                    )
                rel_tokens = set(link["rel"].lower().split())
                if not {"sponsored", "noopener", "noreferrer"}.issubset(rel_tokens):
                    violations.append(
                        f"[affiliate:rel] {rel_path} の /go/ リンクに sponsored noopener noreferrer がありません: {href}"
                    )

    return results, violations


def audit_worker_redirects(worker_redirects_path: Path, affiliate_json_path: Path) -> list[str]:
    """worker/redirects.js の許可リストと affiliateLinks.json の整合性・禁止語不在を検証する。"""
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
        if v.get("isAffiliate") or v.get("useGoRedirect")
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
            if not path_only or path_only == "/":
                target_exists = (dist_dir / "index.html").is_file()
            else:
                trimmed = path_only.lstrip("/")
                if trimmed.endswith("/"):
                    target_exists = (dist_dir / trimmed / "index.html").is_file()
                else:
                    target_exists = (dist_dir / trimmed).is_file() or (
                        dist_dir / trimmed / "index.html"
                    ).is_file()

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
    undefined_hits: list[dict[str, Any]] = []
    for rel_path, parser in sorted(page_parsers.items()):
        undef = sorted(parser.css_classes - defined_classes)
        if undef:
            undefined_hits.append({"file": rel_path, "classes": undef})
            violations.append(f"[css] {rel_path}: 未定義クラスが使用されています: {', '.join(undef)}")
    return {
        "css_exists": True,
        "defined_count": len(defined_classes),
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

    # 4. 総合判定
    print("\n" + "=" * 88)
    print(
        f"総合結果: {facts['summary']['overall_status']} | "
        f"検査ページ数: {facts['summary']['audited_pages']} | "
        f"アフィリエイト検査数: {facts['summary']['audited_affiliates']} | "
        f"違反数: {facts['summary']['violation_count']}"
    )
    print(f"事実ログ出力先: {facts['summary']['facts_out']}")
    if facts["violations"]:
        print("\n[検出された違反]")
        for idx, v in enumerate(facts["violations"], 1):
            print(f"  {idx}. {v}")
    print("=" * 88)


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="SiliconBench 決定論的 SEO・アフィリエイト規約・ブランド分離監査"
    )
    parser.add_argument("--dist", type=Path, default=repo_root / "dist")
    parser.add_argument(
        "--affiliate-json",
        type=Path,
        default=repo_root / "src" / "data" / "affiliateLinks.json",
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

    dist_dir: Path = args.dist.resolve()
    facts_out: Path = args.facts_out.resolve()

    # dist/ 配下を汚さない安全ガード
    try:
        facts_out.relative_to(dist_dir)
        print(
            f"ERROR: --facts-out は dist/ 配下以外に指定してください: {facts_out}",
            file=sys.stderr,
        )
        return 1
    except ValueError:
        pass

    if not dist_dir.exists():
        print(f"ERROR: dist ディレクトリが存在しません: {dist_dir}", file=sys.stderr)
        return 1

    all_violations: list[str] = []
    page_facts: list[dict[str, Any]] = []
    skipped_files: list[dict[str, Any]] = []
    page_parsers: dict[str, PageAuditParser] = {}

    html_files = sorted(dist_dir.rglob("*.html"))
    if not html_files:
        all_violations.append("dist/ 内に HTML ファイルが 1 件も存在しません。")

    for html_path in html_files:
        rel_path = str(html_path.relative_to(dist_dir))
        raw_html = html_path.read_text(encoding="utf-8")

        old_url_hit = OLD_URL_SUBSTRING in raw_html.lower()
        brand_hits = find_forbidden_terms(raw_html)

        if old_url_hit:
            all_violations.append(
                f"{rel_path}: 旧 URL ({OLD_URL_SUBSTRING}) が残存しています。"
            )
        if brand_hits:
            all_violations.append(
                f"{rel_path}: 禁止ワードが含まれています: {', '.join(brand_hits)}"
            )

        # Google 所有権確認ファイルは通常の HTML ページと分けて扱う
        if is_google_verification_file(html_path, raw_html):
            skipped_files.append(
                {
                    "path": rel_path,
                    "reason": "Google site verification file",
                    "old_url_hit": old_url_hit,
                    "brand_hits": brand_hits,
                }
            )
            continue

        page_parser = PageAuditParser()
        page_parser.feed(raw_html)
        page_parser.close()
        page_parsers[rel_path] = page_parser

        # タイトル検査（<head> 内かつ <svg> 外）
        title_text = page_parser.titles[0] if page_parser.titles else ""
        title_width = calc_title_width(title_text)
        title_ok = len(page_parser.titles) == 1 and bool(title_text)
        if not title_ok:
            all_violations.append(
                f"{rel_path}: <head> 内の <title> が不正です (count={len(page_parser.titles)})"
            )

        # description 検査
        desc_text = page_parser.descriptions[0] if page_parser.descriptions else ""
        desc_ok = len(page_parser.descriptions) == 1 and bool(desc_text)
        if not desc_ok:
            all_violations.append(
                f"{rel_path}: <meta name=\"description\"> が不正です (count={len(page_parser.descriptions)})"
            )

        # canonical 検査
        canonical_url = page_parser.canonicals[0] if page_parser.canonicals else ""
        canonical_ok = len(page_parser.canonicals) == 1 and canonical_url.startswith(
            EXPECTED_ORIGIN
        )
        if not canonical_ok:
            all_violations.append(
                f"{rel_path}: canonical URL が不正です (count={len(page_parser.canonicals)}, href={canonical_url!r})"
            )

        # h1 個数検査
        h1_ok = page_parser.h1_count == 1
        if not h1_ok:
            all_violations.append(
                f"{rel_path}: <h1> が 1 個ではありません (count={page_parser.h1_count})"
            )

        # JSON-LD パース＆型検証
        json_ld_errors = validate_jsonld_blocks(rel_path, page_parser.jsonld_blocks)
        json_ld_ok = len(json_ld_errors) == 0
        if not json_ld_ok:
            all_violations.append(
                f"{rel_path}: JSON-LD 検証に失敗しました: {'; '.join(json_ld_errors)}"
            )

        # コンテンツページの内部リンク検査（<main> 内にユニーク内部リンク 2 本以上）
        unique_internal_links = extract_unique_internal_paths(rel_path, page_parser.main_links)
        is_content_page = rel_path not in ("index.html", "about/index.html", "privacy/index.html")
        internal_links_ok = (not is_content_page) or (len(unique_internal_links) >= 2)
        if not internal_links_ok:
            all_violations.append(
                f"{rel_path}: <main> 内のユニーク内部リンクが 2 本未満です (count={len(unique_internal_links)})"
            )

        page_ok = (
            title_ok
            and desc_ok
            and canonical_ok
            and h1_ok
            and json_ld_ok
            and internal_links_ok
            and not old_url_hit
            and not brand_hits
        )

        page_facts.append(
            {
                "path": rel_path,
                "title": title_text,
                "title_width": title_width,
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
                "status": "PASS" if page_ok else "FAIL",
            }
        )

    dup_violations, cannibalization_warnings = check_title_duplicates_and_cannibalization(page_facts)
    all_violations.extend(dup_violations)

    sitemap_facts, sitemap_violations = audit_sitemaps(dist_dir)
    all_violations.extend(sitemap_violations)

    robots_facts, robots_violations = audit_robots_txt(dist_dir)
    all_violations.extend(robots_violations)

    affiliate_facts, affiliate_violations = audit_affiliates(
        args.affiliate_json.resolve(),
        args.articles_dir.resolve(),
        page_parsers,
    )
    all_violations.extend(affiliate_violations)

    worker_violations = audit_worker_redirects(
        repo_root / "worker" / "redirects.js",
        args.affiliate_json.resolve(),
    )
    all_violations.extend(worker_violations)

    hreflang_facts, hreflang_violations = audit_hreflang(page_facts)
    all_violations.extend(hreflang_violations)

    css_facts, css_violations = audit_css_classes(page_parsers, args.css_file.resolve())
    all_violations.extend(css_violations)

    internal_link_facts, internal_link_violations = audit_internal_links(dist_dir, page_parsers)
    all_violations.extend(internal_link_violations)

    content_link_counts = [
        p["internal_link_count"]
        for p in page_facts
        if p["path"] not in ("index.html", "about/index.html", "privacy/index.html")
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
    return 0 if not all_violations else 1


if __name__ == "__main__":
    sys.exit(main())
