"""Tests for Phase 3 editorial SVG/2x PNG diagrams, WCAG contrast, metadata stripping, and fail-closed HTML rendering."""

from __future__ import annotations

import json
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUB_DIAGRAMS = ROOT / "public" / "assets" / "diagrams"
DIST = ROOT / "dist"
DIST_DIAGRAMS = DIST / "assets" / "diagrams"
SPECS_JSON = ROOT / "src" / "data" / "modelSpecsDec2026.json"

EXPECTED_DIAGRAMS = (
    ("dec2026-quant-size-vs-metal-cap-ja", 360, 308),
    ("dec2026-quant-size-vs-metal-cap-en", 360, 308),
    ("dec2026-moe-active-vs-total-params-ja", 360, 290),
    ("dec2026-moe-active-vs-total-params-en", 360, 290),
)

EMBEDDED_PAGES = (
    "data/index.html",
    "en/data/index.html",
    "apple-silicon-llm-matrix/index.html",
    "articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/index.html",
)


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _rel_lum(hex_color: str) -> float:
    def lin(c: int) -> float:
        s = c / 255.0
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    r, g, b = _hex_to_rgb(hex_color)
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def _contrast_ratio(fg: str, bg: str) -> float:
    l1, l2 = _rel_lum(fg), _rel_lum(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def _is_purple_neon(hex_color: str) -> bool:
    r, g, b = _hex_to_rgb(hex_color)
    # Reject high-chroma purple/violet/magenta accents
    return (b > 130 and r > 90 and g < min(r, b) - 40)


def test_svg_diagrams_editorial_quality_wcag_and_json_parity() -> None:
    specs = json.loads(SPECS_JSON.read_text(encoding="utf-8"))
    assert specs["unmeasured_display_label"] == "Unmeasured (scheduled post-1/19)"

    for base, exp_w, exp_h in EXPECTED_DIAGRAMS:
        svg_path = PUB_DIAGRAMS / f"{base}.svg"
        assert svg_path.is_file(), f"Missing SVG diagram: {svg_path}"
        svg = svg_path.read_text(encoding="utf-8")

        # Explicit width/height & viewBox
        assert f'width="{exp_w}"' in svg, base
        assert f'height="{exp_h}"' in svg, base
        assert f'viewBox="0 0 {exp_w} {exp_h}"' in svg, base

        # Stripped metadata, zero XML comments, zero gradients, zero scripts
        assert "<metadata" not in svg.lower(), base
        assert "<!--" not in svg, base
        assert "linearGradient" not in svg and "radialGradient" not in svg, base
        assert "<script" not in svg.lower(), base

        # Zero purple neon hex colors anywhere
        for hx in re.findall(r"#[0-9a-fA-F]{6}\b", svg):
            assert not _is_purple_neon(hx), f"{base}: forbidden purple neon color {hx}"

        # Every <text fill="#..."> must meet WCAG AA >= 4.5:1 against #ffffff paper background
        for fill_hex in re.findall(r'<text\b[^>]*\bfill="(#[0-9a-fA-F]{6})"', svg):
            ratio = _contrast_ratio(fill_hex, "#ffffff")
            assert ratio >= 4.5, f"{base}: text fill {fill_hex} contrast {ratio:.2f} < 4.5"

        # Every <text> uses font-size >= 12 for 375px legibility
        for fs_str in re.findall(r'<text\b[^>]*\bfont-size="([0-9.]+)"', svg):
            assert float(fs_str) >= 12.0, f"{base}: font-size {fs_str} < 12"

        # Exact verified JSON values & unmeasured notice present
        assert "Unmeasured (scheduled post-1/19)" in svg, base
        if "quant-size" in base:
            for tok in ("5.68", "7.37", "9.12", "18.30", "12.42"):
                assert tok in svg, f"{base}: missing verified quant value {tok}"
        else:
            for tok in ("9.0B", "2.5B", "15.0B", "3.0B", "30.0B", "0.32B"):
                assert tok in svg, f"{base}: missing verified param value {tok}"

        # Dist parity check
        dist_svg = DIST_DIAGRAMS / f"{base}.svg"
        if dist_svg.is_file():
            assert dist_svg.read_text(encoding="utf-8") == svg


def test_2x_png_twins_have_exact_dimensions_and_stripped_metadata_chunks() -> None:
    png_sig = b"\x89PNG\r\n\x1a\n"
    for base, exp_w, exp_h in EXPECTED_DIAGRAMS:
        png_path = PUB_DIAGRAMS / f"{base}@2x.png"
        assert png_path.is_file(), f"Missing 2x PNG diagram: {png_path}"
        data = png_path.read_bytes()
        assert data[:8] == png_sig, f"{base}@2x.png invalid PNG signature"

        chunks: list[str] = []
        offset = 8
        ihdr_w = ihdr_h = 0
        while offset + 12 <= len(data):
            length = struct.unpack(">I", data[offset : offset + 4])[0]
            ctype = data[offset + 4 : offset + 8].decode("ascii")
            chunks.append(ctype)
            if ctype == "IHDR":
                ihdr_w, ihdr_h = struct.unpack(">II", data[offset + 8 : offset + 16])
            offset += 12 + length
            if ctype == "IEND":
                break

        assert ihdr_w == exp_w * 2, f"{base}@2x.png width {ihdr_w} != {exp_w * 2}"
        assert ihdr_h == exp_h * 2, f"{base}@2x.png height {ihdr_h} != {exp_h * 2}"
        assert set(chunks) == {"IHDR", "IDAT", "IEND"}, f"{base}@2x.png unstripped chunks: {chunks}"


def test_dec2026_spec_section_renders_fail_closed_unmeasured_on_built_pages() -> None:
    for rel in EMBEDDED_PAGES:
        page = DIST / rel
        assert page.is_file(), f"Missing built HTML: {rel}"
        html = page.read_text(encoding="utf-8")
        assert 'data-section="dec2026-model-specs"' in html, rel
        assert "MiniCPM5-15B-A2.5B" in html, rel
        assert "Qwen3.5-9B" in html, rel
        assert "GLM-4.7-Flash" in html, rel
        assert "dflash-mlx" in html, rel
        assert "Unmeasured (scheduled post-1/19)" in html, rel
        assert "/data/siliconbench-model-specs-dec2026.json" in html, rel
        assert "@2x.png" in html, rel
