"""Regression tests for Goals 4, 5, and 6: unslop CSS/DOM, 6 demolab inline SVGs, and FAQPage-free SEO/LLMO CLI."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
CSS_FILE = ROOT / "src" / "styles" / "global.css"

COMPARISON_PAGES = (
    "articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/index.html",
    "en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/index.html",
    "articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/index.html",
    "en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/index.html",
    "articles/japan-vps-5-providers-comparison-bot-llm/index.html",
    "articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/index.html",
)

ALLOWED_DEMOLAB_COLORS = {"#FFFFFF", "#111111", "#575B5F", "#D8DCE0", "#0369A1"}
VOID_TAGS = frozenset(
    {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
)


class _DomUnslopScanner(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, str, bool]] = []
        self.nested_interactive: list[str] = []
        self.nested_modals: list[str] = []
        self.unwrapped_tables: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        amap = {k.lower(): (v or "") for k, v in attrs}
        cls = amap.get("class", "")
        role = amap.get("role", "").lower()
        is_modal = t == "dialog" or role == "dialog" or amap.get("aria-modal", "").lower() == "true"

        if t in ("a", "button"):
            for pt, _pc, _pm in self.stack:
                if pt in ("a", "button"):
                    self.nested_interactive.append(f"{pt} > {t}")

        if is_modal:
            for pt, _pc, pm in self.stack:
                if pm:
                    self.nested_modals.append(f"{pt} > {t}")

        if t == "table":
            has_scroll_wrapper = any(
                ("table-wrap" in pc or "sb-matrix-wrap" in pc or "footer-transmission-scroll" in pc)
                for _pt, pc, _pm in self.stack
            )
            if not has_scroll_wrapper:
                self.unwrapped_tables.append(cls or "table")

        if t not in VOID_TAGS:
            self.stack.append((t, cls, is_modal))

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == t:
                del self.stack[i:]
                break


def _public_html_pages(dist_dir: Path) -> list[Path]:
    return [
        p for p in sorted(dist_dir.rglob("index.html"))
        if not p.name.startswith("google")
    ]


def test_goal4_unslop_css_and_dom_invariants() -> None:
    css = CSS_FILE.read_text(encoding="utf-8")
    # Strip CSS comments before checking property declarations
    css_no_comments = re.sub(r"/\*[\s\S]*?\*/", "", css)
    assert re.search(r"border-left(?:-color|-width|-style)?\s*:", css_no_comments) is None
    assert "font-variant-numeric: tabular-nums" in css_no_comments
    assert ".sb-stretched-link::after" in css_no_comments
    assert re.search(r"\.table-wrap\s*\{[^}]*overflow-x\s*:\s*auto", css_no_comments, re.S)
    assert re.search(r"\.sb-home-2d\s+\.sb-matrix-wrap\s*\{[^}]*overflow-x\s*:\s*auto", css_no_comments, re.S)
    assert re.search(r"\.footer-transmission-scroll\s*\{[^}]*overflow-x\s*:\s*auto", css_no_comments, re.S)

    pages = _public_html_pages(DIST)
    assert len(pages) == 161
    for p in pages:
        scanner = _DomUnslopScanner()
        scanner.feed(p.read_text(encoding="utf-8"))
        rel = p.relative_to(DIST).as_posix()
        assert scanner.nested_interactive == [], f"{rel}: {scanner.nested_interactive}"
        assert scanner.nested_modals == [], f"{rel}: {scanner.nested_modals}"
        assert scanner.unwrapped_tables == [], f"{rel}: {scanner.unwrapped_tables}"


def test_goal5_six_demolab_subtractive_inline_svgs() -> None:
    svg_re = re.compile(r'<svg\b[^>]*data-demolab-svg="true"[^>]*>[\s\S]*?</svg>', re.I)
    for rel in COMPARISON_PAGES:
        html = (DIST / rel).read_text(encoding="utf-8")
        matches = svg_re.findall(html)
        assert len(matches) == 1, f"{rel}: expected 1 demolab SVG, found {len(matches)}"
        svg = matches[0]
        assert len(svg.encode("utf-8")) <= 12288, f"{rel}: SVG > 12KB"

        # Verify well-formed XML and <= 40 total elements
        elem = ET.fromstring(svg)
        all_nodes = list(elem.iter())
        assert len(all_nodes) <= 40, f"{rel}: SVG element count {len(all_nodes)} > 40"

        # Explicit viewBox (width <= 480) + width + height
        vb = elem.attrib.get("viewBox", "")
        parts = vb.split()
        assert len(parts) == 4, f"{rel}: invalid viewBox {vb!r}"
        vb_w = float(parts[2])
        assert 0 < vb_w <= 480, f"{rel}: viewBox width {vb_w} > 480"
        assert elem.attrib.get("width") and elem.attrib.get("height"), f"{rel}: missing width/height"

        # Zero shadows, gradients, or filters
        low = svg.lower()
        for banned in ("lineargradient", "radialgradient", "<filter", "drop-shadow", "box-shadow"):
            assert banned not in low, f"{rel}: forbidden SVG feature {banned}"

        # Palette restricted to monochrome + at most 1 accent (#0369A1)
        hex_colors = {c.upper() for c in re.findall(r"#[0-9a-fA-F]{6}\b", svg)}
        assert hex_colors.issubset(ALLOWED_DEMOLAB_COLORS), f"{rel}: unexpected colors {hex_colors - ALLOWED_DEMOLAB_COLORS}"

        # Font sizes >= 12.5 SVG units => >= 11.4px even at 360px/390px viewport scaling
        for fs_str in re.findall(r'font-size="([0-9.]+)"', svg):
            assert float(fs_str) >= 12.5, f"{rel}: font-size {fs_str} < 12.5"


def test_goal6_audit_seo_llmo_cli_faq_free_and_negative_cases(tmp_path: Path) -> None:
    report_path = tmp_path / "seo_llmo.json"
    proc = subprocess.run(
        ["node", str(ROOT / "scripts" / "audit-seo-llmo.mjs"), "--dist", str(DIST), "--json-out", str(report_path)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    report = json.loads(report_path.read_text(encoding="utf-8"))
    assert report["status"] == "PASS"
    assert report["pagesChecked"] == 161
    assert report["faqDependency"] is False
    assert report["llmoConclusionCount"] == 26
    assert report["maxTitle2gramJaccard"] < 0.65
    assert report["maxTitle3gramJaccard"] < 0.65
    assert report["maxLlmo2gramJaccard"] < 0.65
    assert report["maxLlmo3gramJaccard"] < 0.65

    # Build a temp dist copy with ALL FAQPage JSON-LD script blocks physically deleted
    faq_free_dist = tmp_path / "dist_no_faq"
    ld_re = re.compile(r'<script\b[^>]*type=["\']application/ld\+json["\'][^>]*>([\s\S]*?)</script>', re.I)
    for src_html in _public_html_pages(DIST):
        rel = src_html.relative_to(DIST)
        dst_html = faq_free_dist / rel
        dst_html.parent.mkdir(parents=True, exist_ok=True)
        raw = src_html.read_text(encoding="utf-8")

        def _strip_faq(m: re.Match[str]) -> str:
            parsed = json.loads(m.group(1))
            if isinstance(parsed, dict) and parsed.get("@type") == "FAQPage":
                return ""
            return m.group(0)

        dst_html.write_text(ld_re.sub(_strip_faq, raw), encoding="utf-8")

    # Test 1: FAQPage-stripped dist MUST still pass 100%
    p_no_faq = subprocess.run(
        ["node", str(ROOT / "scripts" / "audit-seo-llmo.mjs"), "--dist", str(faq_free_dist)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert p_no_faq.returncode == 0, p_no_faq.stdout + "\n" + p_no_faq.stderr
    assert "faq_ignored=0" in p_no_faq.stdout

    # Test 2: Duplicate title (Jaccard=1.0) MUST fail
    dup_dist = tmp_path / "dist_dup_title"
    shutil.copytree(faq_free_dist, dup_dist)
    p1 = dup_dist / "data" / "index.html"
    p2 = dup_dist / "about" / "index.html"
    t1 = re.search(r"<title>([\s\S]*?)</title>", p1.read_text(encoding="utf-8"), re.I).group(1)
    p2.write_text(re.sub(r"<title>[\s\S]*?</title>", f"<title>{t1}</title>", p2.read_text(encoding="utf-8"), count=1, flags=re.I), encoding="utf-8")
    p_dup = subprocess.run(
        ["node", str(ROOT / "scripts" / "audit-seo-llmo.mjs"), "--dist", str(dup_dist)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert p_dup.returncode != 0
    assert "TITLE_2GRAM_JACCARD" in p_dup.stderr and "TITLE_3GRAM_JACCARD" in p_dup.stderr

    # Test 3: 1-sentence LLMO conclusion block MUST fail
    one_sent_dist = tmp_path / "dist_one_sent"
    shutil.copytree(faq_free_dist, one_sent_dist)
    target = one_sent_dist / "data" / "index.html"
    target.write_text(
        re.sub(
            r'(<p\b[^>]*data-llmo-conclusion="true"[^>]*>)[\s\S]*?(</p>)',
            r"\1M4 16GB実測12.42 GiBのみ。\2",
            target.read_text(encoding="utf-8"),
            count=1,
            flags=re.I,
        ),
        encoding="utf-8",
    )
    p_one = subprocess.run(
        ["node", str(ROOT / "scripts" / "audit-seo-llmo.mjs"), "--dist", str(one_sent_dist)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert p_one.returncode != 0
    assert "exact 2 sentences" in p_one.stderr


def test_zero_diff_counts_preserved_post_kasumigaseki_changes() -> None:
    sys.path.insert(0, str(ROOT / "scripts"))
    import verify_zero_diff_locks  # noqa: E402

    snap = verify_zero_diff_locks.capture_snapshot(DIST)
    assert snap["page_count"] == 161
    assert snap["total_a8_slots"] == 38
    assert snap["total_affiliate_anchors"] == 951
    assert snap["total_tracking_pixels"] == 948
    assert len(snap["data_hashes"]) == 5
