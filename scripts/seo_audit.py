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

        self.links: list[dict[str, str]] = []
        self.img_srcs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_lower = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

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
        elif tag_lower == "link" and self.in_head:
            rel_tokens = attr_map.get("rel", "").lower().split()
            if "canonical" in rel_tokens:
                self.canonicals.append(attr_map.get("href", "").strip())
        elif tag_lower == "h1":
            self.h1_count += 1
            self.in_h1 = True
            self.current_h1_parts = []
        elif tag_lower == "script":
            if attr_map.get("type", "").strip().lower() == "application/ld+json":
                self.in_jsonld = True
                self.current_jsonld_parts = []
        elif tag_lower == "a":
            self.links.append(
                {
                    "href": attr_map.get("href", "").strip(),
                    "rel": attr_map.get("rel", "").strip(),
                }
            )
        elif tag_lower == "img":
            src = attr_map.get("src", "").strip()
            if src:
                self.img_srcs.append(src)

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()

        if tag_lower == "head":
            self.in_head = False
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


def collect_expected_affiliate_pages(articles_dir: Path) -> dict[str, list[str]]:
    """src/pages/articles/*.astro から各 linkKey が使われている記事 HTML パスを収集する。"""
    key_to_pages: dict[str, list[str]] = {}
    if not articles_dir.exists():
        return key_to_pages

    for astro_path in sorted(articles_dir.glob("*.astro")):
        content = astro_path.read_text(encoding="utf-8")
        target_rel = f"articles/{astro_path.stem}/index.html"
        for key in LINK_KEY_PATTERN.findall(content):
            pages = key_to_pages.setdefault(key, [])
            if target_rel not in pages:
                pages.append(target_rel)
    return key_to_pages


def audit_affiliates(
    affiliate_json_path: Path,
    articles_dir: Path,
    page_parsers: dict[str, PageAuditParser],
) -> tuple[list[dict[str, Any]], list[str]]:
    """isAffiliate: true の全エントリについて URL・Pixel・rel 属性を検証する。"""
    violations: list[str] = []
    results: list[dict[str, Any]] = []

    if not affiliate_json_path.exists():
        violations.append(f"アフィリエイト定義ファイルが見つかりません: {affiliate_json_path}")
        return results, violations

    affiliate_data = json.loads(affiliate_json_path.read_text(encoding="utf-8"))
    expected_pages_map = collect_expected_affiliate_pages(articles_dir)
    allowed_affiliate_urls: set[str] = set()

    for key, entry in affiliate_data.items():
        if not entry.get("isAffiliate"):
            continue

        expected_url = entry.get("url", "").strip()
        expected_pixel = entry.get("trackingPixelUrl", "").strip()
        allowed_affiliate_urls.add(expected_url)

        expected_pages = expected_pages_map.get(key, [])
        matched_pages: list[str] = []
        pixel_ok_pages: list[str] = []
        rel_ok_pages: list[str] = []
        entry_errors: list[str] = []

        if not expected_url:
            entry_errors.append("url が空です")

        # 実際の dist HTML から該当 URL が出現しているページを検索
        for rel_path, parser in sorted(page_parsers.items()):
            matching_links = [
                link for link in parser.links if link["href"] == expected_url
            ]
            if not matching_links:
                continue

            matched_pages.append(rel_path)

            # rel 属性に nofollow と sponsored が両方含まれるか
            all_rel_valid = all(
                {"nofollow", "sponsored"}.issubset(set(link["rel"].lower().split()))
                for link in matching_links
            )
            if all_rel_valid:
                rel_ok_pages.append(rel_path)
            else:
                entry_errors.append(f"{rel_path}: rel 属性に nofollow/sponsored が不足")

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
                    f"{exp_page}: url が改変されたか出力されていません"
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

    # 追加防御: dist 内に存在するアフィリエイトドメインのリンクが未登録・改変URLでないか確認
    for rel_path, parser in sorted(page_parsers.items()):
        for link in parser.links:
            href = link["href"]
            if any(marker in href for marker in AFFILIATE_HOST_MARKERS):
                if href not in allowed_affiliate_urls:
                    violations.append(
                        f"[affiliate:unregistered] {rel_path} に定義と一致しないアフィリエイトURLがあります: {href}"
                    )
                rel_tokens = set(link["rel"].lower().split())
                if not {"nofollow", "sponsored"}.issubset(rel_tokens):
                    violations.append(
                        f"[affiliate:rel] {rel_path} のアフィリエイトリンクに nofollow/sponsored がありません: {href}"
                    )

    return results, violations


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

    # 2. サイトマップチェック
    sm = facts["sitemap"]
    print("\n[2] サイトマップ & 旧URLチェック")
    print(
        f"  - sitemap-index.xml 存在: {'YES' if sm['sitemap_index_exists'] else 'NO'} | "
        f"locs: {len(sm['sitemap_index_locs'])} | "
        f"XML旧URLヒット: {len(sm['old_url_hits'])} | "
        f"XML禁止ワードヒット: {len(sm['brand_hits'])}"
    )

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
        default=repo_root / "src" / "pages" / "articles",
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

        # JSON-LD パース検査
        json_ld_errors: list[str] = []
        for idx, block in enumerate(page_parser.jsonld_blocks):
            try:
                json.loads(block)
            except json.JSONDecodeError as exc:
                json_ld_errors.append(f"block[{idx}]: {exc}")
        json_ld_ok = len(json_ld_errors) == 0
        if not json_ld_ok:
            all_violations.append(
                f"{rel_path}: JSON-LD の JSON パースに失敗しました: {'; '.join(json_ld_errors)}"
            )

        page_ok = (
            title_ok
            and desc_ok
            and canonical_ok
            and h1_ok
            and json_ld_ok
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
                "old_url_hit": old_url_hit,
                "brand_hits": brand_hits,
                "status": "PASS" if page_ok else "FAIL",
            }
        )

    sitemap_facts, sitemap_violations = audit_sitemaps(dist_dir)
    all_violations.extend(sitemap_violations)

    affiliate_facts, affiliate_violations = audit_affiliates(
        args.affiliate_json.resolve(),
        args.articles_dir.resolve(),
        page_parsers,
    )
    all_violations.extend(affiliate_violations)

    overall_status = "PASS" if not all_violations else "FAIL"
    facts_payload = {
        "summary": {
            "overall_status": overall_status,
            "audited_pages": len(page_facts),
            "skipped_verification_files": len(skipped_files),
            "audited_affiliates": len(affiliate_facts),
            "violation_count": len(all_violations),
            "facts_out": str(facts_out),
        },
        "pages": page_facts,
        "skipped_verification_files": skipped_files,
        "sitemap": sitemap_facts,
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
