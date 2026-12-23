"""SSOT, character-limit, UTM, and legacy-exclusion tests for ChaosBarrier-16G Pro Suite v2 Top-15 CTAs."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
sys.path.insert(0, str(ROOT / "scripts"))

import seo_audit  # noqa: E402

BANNED_LEGACY_AND_LEGAL = (
    "¥2,480",
    "2480",
    "5500 MB",
    "5,500 MB",
    "qwen2.5-3b",
    "確実に防ぐ",
    "絶対フリーズしない",
    "完全保証",
    "確実",
    "絶対",
    "革新的",
    "圧倒的",
    "画期的",
)


class Cb16gCtaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_aside = False
        self.aside_count = 0
        self.current_role: str | None = None
        self.buf: list[str] = []
        self.headings: list[str] = []
        self.lines: list[str] = []
        self.links: list[tuple[str, str]] = []
        self._current_href = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        amap = {k.lower(): (v or "") for k, v in attrs}
        classes = set(amap.get("class", "").split())
        if tag.lower() == "aside" and "cb16g-cta" in classes:
            self.in_aside = True
            self.aside_count += 1
            return
        if not self.in_aside:
            return
        if "cb16g-cta-heading" in classes:
            self.current_role = "heading"
            self.buf = []
        elif "cb16g-cta-line" in classes:
            self.current_role = "line"
            self.buf = []
        elif tag.lower() == "a" and "cb16g-cta-link" in classes:
            self.current_role = "link"
            self._current_href = amap.get("href", "")
            self.buf = []

    def handle_endtag(self, tag: str) -> None:
        if not self.in_aside:
            return
        t = tag.lower()
        if t == "aside":
            self.in_aside = False
            self.current_role = None
            return
        if self.current_role == "heading" and t == "p":
            self.headings.append("".join(self.buf).strip())
            self.current_role = None
        elif self.current_role == "line" and t == "p":
            self.lines.append("".join(self.buf).strip())
            self.current_role = None
        elif self.current_role == "link" and t == "a":
            self.links.append((self._current_href, "".join(self.buf).strip()))
            self.current_role = None

    def handle_data(self, data: str) -> None:
        if self.in_aside and self.current_role:
            self.buf.append(data)


def _load_ssot() -> dict:
    probe = (
        "import * as m from './src/lib/chaosBarrierCta.js';"
        "console.log(JSON.stringify({"
        "url: m.CB16G_BOOTH_URL, name: m.CB16G_PRODUCT_NAME, "
        "variants: m.CB16G_COPY_VARIANTS, pages: m.CB16G_TOP15_PAGES"
        "}));"
    )
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", probe],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


def test_booth_domain_unblocked_without_weakening_opsec() -> None:
    assert seo_audit.find_forbidden_terms('<a href="https://booth.pm/ja/items/999999">BOOTH</a>') == []
    for must_block in ("AutoTool Lab", "autotool-lab", "Gumroad", "/" + "U" + "sers/alice", "DMM FX", "セルフバック"):
        assert seo_audit.find_forbidden_terms(must_block), f"OPSEC/brand guard weakened for: {must_block}"


def test_ssot_constant_and_zero_legacy_or_illegal_terms() -> None:
    ssot = _load_ssot()
    booth_url = ssot["url"]
    assert booth_url == "TODO_BOOTH_URL" or re.match(
        r"^https://(?:[a-z0-9-]+\.)?booth\.pm/\S+$", booth_url
    ), f"Unexpected CB16G_BOOTH_URL: {booth_url}"
    assert ssot["name"] == "ChaosBarrier-16G Pro Suite v2"
    assert len(ssot["pages"]) == 15

    src_text = (ROOT / "src/lib/chaosBarrierCta.js").read_text(encoding="utf-8") + "\n" + (
        ROOT / "src/components/ChaosBarrierCta.astro"
    ).read_text(encoding="utf-8")
    for banned in BANNED_LEGACY_AND_LEGAL:
        assert banned.lower() not in src_text.lower(), f"Forbidden term in CTA source: {banned}"


def test_built_dist_has_exact_15_ctas_within_150_chars_and_valid_utm() -> None:
    if not (DIST / "index.html").is_file():
        subprocess.run(["npm", "run", "build"], cwd=str(ROOT), check=True, capture_output=True)

    ssot = _load_ssot()
    expected_pages: dict[str, dict] = ssot["pages"]
    booth_url: str = ssot["url"]

    all_html = sorted(DIST.rglob("index.html"))
    assert len(all_html) == 161

    found_paths: set[str] = set()
    for html_path in all_html:
        rel = html_path.relative_to(DIST).as_posix()
        canonical_path = "/" if rel == "index.html" else "/" + rel[: -len("index.html")]
        raw = html_path.read_text(encoding="utf-8")

        parser = Cb16gCtaParser()
        parser.feed(raw)
        parser.close()

        if canonical_path not in expected_pages:
            assert parser.aside_count == 0, f"Unexpected CTA on non-Top-15 page: {canonical_path}"
            continue

        found_paths.add(canonical_path)
        cfg = expected_pages[canonical_path]
        assert parser.aside_count == 1, f"{canonical_path}: expected 1 CTA, got {parser.aside_count}"
        assert len(parser.headings) == 1, f"{canonical_path}: expected 1 heading line"
        assert len(parser.lines) == 2, f"{canonical_path}: expected 2 body lines"
        assert len(parser.links) == 1, f"{canonical_path}: expected 1 link"

        heading = parser.headings[0]
        line1, line2 = parser.lines
        href, link_text = parser.links[0]

        full_text = f"{heading}\n{line1}\n{line2}\n{link_text}"
        assert len(full_text) <= 150, f"{canonical_path}: CTA exceeds 150 chars ({len(full_text)}): {full_text!r}"
        assert heading == "ChaosBarrier-16G Pro Suite v2"
        assert "無料診断版 ¥0" in line2
        assert "¥1,480（税込・買い切り）" in line2
        assert "6,144 MB" in line1

        for banned in BANNED_LEGACY_AND_LEGAL:
            assert banned.lower() not in full_text.lower(), f"{canonical_path}: banned term {banned}"

        assert href.startswith(booth_url + "?"), f"{canonical_path}: href {href} does not start with {booth_url}?"
        qs = dict(parse_qsl(urlsplit(href).query))
        assert qs == {
            "utm_source": "siliconbench",
            "utm_medium": "cta",
            "utm_campaign": "cb16g_v2_launch",
            "utm_content": cfg["pageSlug"],
        }, f"{canonical_path}: invalid UTM params {qs}"

    assert found_paths == set(expected_pages), f"Missing Top-15 pages: {set(expected_pages) - found_paths}"
