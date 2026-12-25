"""英語Bingゼロクリック強化記事6本の <title>・<meta description>・導入文回帰テスト。"""

from __future__ import annotations

import html
import re
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
import seo_audit  # noqa: E402

DIST_DIR = REPO_ROOT / "dist"
REQUIRED_SUFFIX = " | SiliconBench"
MAX_TITLE_CHARS = 60
MIN_DESC_CHARS = 110
MAX_DESC_CHARS = 160

TARGET_EN_PAGES: tuple[str, ...] = (
    "en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/index.html",
    "en/m4-mac-mini-24x7-always-on-power-launchd-guide/index.html",
    "en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/index.html",
    "en/mac-mini-local-llm-accessories-ssd-ups-power-guide/index.html",
    "en/tools/apple-silicon-llm-speed-kv-calculator/index.html",
    "en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/index.html",
)

# Bing ゼロクリック上位5クエリに対する必須意図フック（小文字部分一致）
QUERY_INTENT_HOOKS: dict[str, tuple[str, ...]] = {
    "en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/index.html": (
        "what size nvme",
        "thunderbolt 4",
        "smb network share",
        "0% steady-state",
    ),
    "en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/index.html": (
        "external ssd speed",
        "thunderbolt 4",
        "internal ssd",
        "network share",
    ),
    "en/mac-mini-local-llm-accessories-ssd-ups-power-guide/index.html": (
        "thunderbolt 4",
        "pure sine-wave ups",
    ),
    "en/tools/apple-silicon-llm-speed-kv-calculator/index.html": (
        "kv cache calculation",
        "context length",
        "unified memory",
        "2026",
    ),
}


def _extract_meta_content(doc: str, attr_name: str, attr_value: str) -> str:
    pattern = re.compile(
        rf'<meta\b[^>]*\b{attr_name}=["\']{re.escape(attr_value)}["\'][^>]*\bcontent=["\']([^"\']*)["\']',
        re.IGNORECASE,
    )
    match = pattern.search(doc)
    if match:
        return html.unescape(match.group(1)).strip()
    pattern_rev = re.compile(
        rf'<meta\b[^>]*\bcontent=["\']([^"\']*)["\'][^>]*\b{attr_name}=["\']{re.escape(attr_value)}["\']',
        re.IGNORECASE,
    )
    match_rev = pattern_rev.search(doc)
    return html.unescape(match_rev.group(1)).strip() if match_rev else ""


class TestEnBingTitleLength(unittest.TestCase):
    """対象6ページすべてのビルド済みHTMLタイトル・メタ説明文・クエリ応答導入を検証する。"""

    def test_six_en_titles_include_suffix_and_fit_60_chars(self) -> None:
        seen_titles: set[str] = set()

        for rel_path in TARGET_EN_PAGES:
            page_path = DIST_DIR / rel_path
            self.assertTrue(page_path.is_file(), f"ビルド済みHTMLが存在しません: {rel_path}")
            doc = page_path.read_text(encoding="utf-8")

            parser = seo_audit.PageAuditParser()
            parser.feed(doc)
            self.assertEqual(len(parser.titles), 1, f"<head><title> の個数が1ではありません: {rel_path}")

            title = parser.titles[0]
            self.assertTrue(
                title.endswith(REQUIRED_SUFFIX),
                f"<title> に必須サフィックス {REQUIRED_SUFFIX!r} がありません: {rel_path} -> {title!r}",
            )
            self.assertLessEqual(
                len(title),
                MAX_TITLE_CHARS,
                f"<title> が{MAX_TITLE_CHARS}文字を超過しています ({len(title)}文字): {rel_path} -> {title!r}",
            )
            width = seo_audit.calc_title_width(title)
            self.assertLessEqual(
                width,
                MAX_TITLE_CHARS,
                f"<title> の表示幅が{MAX_TITLE_CHARS}を超過しています (幅={width}): {rel_path} -> {title!r}",
            )

            og_title = _extract_meta_content(doc, "property", "og:title")
            tw_title = _extract_meta_content(doc, "name", "twitter:title")
            self.assertEqual(og_title, title, f"og:title が <title> と一致しません: {rel_path}")
            self.assertEqual(tw_title, title, f"twitter:title が <title> と一致しません: {rel_path}")

            desc = _extract_meta_content(doc, "name", "description")
            og_desc = _extract_meta_content(doc, "property", "og:description")
            self.assertGreaterEqual(
                len(desc),
                MIN_DESC_CHARS,
                f"<meta description> が短すぎます ({len(desc)}文字): {rel_path}",
            )
            self.assertLessEqual(
                len(desc),
                MAX_DESC_CHARS,
                f"<meta description> が長すぎます ({len(desc)}文字): {rel_path}",
            )
            self.assertEqual(og_desc, desc, f"og:description が description と一致しません: {rel_path}")

            seen_titles.add(title)

        self.assertEqual(len(seen_titles), len(TARGET_EN_PAGES), "6ページの <title> に重複があります")

    def test_bing_zero_click_query_intent_hooks_present(self) -> None:
        for rel_path, expected_terms in QUERY_INTENT_HOOKS.items():
            page_path = DIST_DIR / rel_path
            self.assertTrue(page_path.is_file(), f"ビルド済みHTMLが存在しません: {rel_path}")
            doc_lower = html.unescape(page_path.read_text(encoding="utf-8")).lower()
            for term in expected_terms:
                self.assertIn(
                    term,
                    doc_lower,
                    f"クエリ応答フック {term!r} がビルド済みHTMLに見つかりません: {rel_path}",
                )

    def test_three_bing_zero_click_ctr_revisions_meet_55_60_and_130_155_and_hooks(self) -> None:
        target_pages = (
            "en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/index.html",
            "en/tools/apple-silicon-llm-speed-kv-calculator/index.html",
            "en/m4-mac-mini-24x7-always-on-power-launchd-guide/index.html",
        )
        for rel_path in target_pages:
            page_path = DIST_DIR / rel_path
            self.assertTrue(page_path.is_file(), f"ビルド済みHTMLが存在しません: {rel_path}")
            doc = page_path.read_text(encoding="utf-8")

            parser = seo_audit.PageAuditParser()
            parser.feed(doc)
            self.assertEqual(len(parser.titles), 1, f"<head><title> の個数が1ではありません: {rel_path}")

            title = parser.titles[0]
            self.assertGreaterEqual(len(title), 55, f"<title> が55文字未満です ({len(title)}文字): {rel_path} -> {title!r}")
            self.assertLessEqual(len(title), 60, f"<title> が60文字を超過しています ({len(title)}文字): {rel_path} -> {title!r}")
            width = seo_audit.calc_title_width(title)
            self.assertLessEqual(width, 60, f"<title> の表示幅が60を超過しています (幅={width}): {rel_path} -> {title!r}")
            self.assertIn("calc", title.lower(), f"<title> に calc 表記がありません: {rel_path} -> {title!r}")

            desc = _extract_meta_content(doc, "name", "description")
            self.assertGreaterEqual(len(desc), 130, f"<meta description> が130文字未満です ({len(desc)}文字): {rel_path}")
            self.assertLessEqual(len(desc), 155, f"<meta description> が155文字を超過しています ({len(desc)}文字): {rel_path}")
            self.assertIn("calculator", desc.lower(), f"<meta description> に calculator 表記がありません: {rel_path}")

    def test_five_bing_zeroclick_landing_pages_strict_ctr_and_fv_deslop(self) -> None:
        cases = (
            (
                "en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/index.html",
                ("1tb (~740gb", "16.21 tok/s", "0%"),
            ),
            (
                "en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/index.html",
                ("0%", "16.21 tok/s", "53s"),
            ),
            (
                "en/tools/apple-silicon-llm-speed-kv-calculator/index.html",
                ("12.42 gib", "16.21 tok/s", "2026"),
            ),
        )
        for rel_path, expected_desc_tokens in cases:
            page_path = DIST_DIR / rel_path
            self.assertTrue(page_path.is_file(), f"ビルド済みHTMLが存在しません: {rel_path}")
            doc = page_path.read_text(encoding="utf-8")

            parser = seo_audit.PageAuditParser()
            parser.feed(doc)
            title = parser.titles[0]
            self.assertGreaterEqual(len(title), 55, f"<title> < 55 chars ({len(title)}): {rel_path}")
            self.assertLessEqual(len(title), 60, f"<title> > 60 chars ({len(title)}): {rel_path}")
            self.assertLessEqual(seo_audit.calc_title_width(title), 60, f"<title> width > 60: {rel_path}")

            desc = _extract_meta_content(doc, "name", "description")
            self.assertGreaterEqual(len(desc), 110, f"<meta description> < 110 chars ({len(desc)}): {rel_path}")
            self.assertLessEqual(len(desc), 140, f"<meta description> > 140 chars ({len(desc)}): {rel_path}")
            desc_lower = desc.lower()
            for tok in expected_desc_tokens:
                self.assertIn(tok, desc_lower, f"description missing {tok!r}: {rel_path} -> {desc!r}")

            main_match = re.search(r"<main\b[^>]*>(.*?)</main>", doc, flags=re.S | re.I)
            self.assertIsNotNone(main_match, f"<main> not found: {rel_path}")
            main_html = main_match.group(1)
            self.assertNotIn("fv-verdict-card", main_html, f"fv-verdict-card remains in <main>: {rel_path}")
            self.assertNotIn('class="pill"', main_html, f"decorative pill remains in <main>: {rel_path}")


if __name__ == "__main__":
    unittest.main()
