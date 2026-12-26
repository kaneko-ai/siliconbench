#!/usr/bin/env python3
"""
Deterministic 0-diff lock utility for SiliconBench.

Locks across all 161 built HTML pages (excluding google*.html):
  1. All active A8 slots ([data-a8-slot] / .a8-slot-code exact byte-for-byte HTML, expecting 38)
  2. All affiliate anchors (exact href, rel, data-sb-slug) & 1x1 tracking pixels (exact img src)
  3. SHA-256 digests of public/dist data JSON/CSV assets
  4. Per-page benchmark numeric/unit tokens in <table> cells and .kpi-value / .sb-kpi-value elements
  5. Route URLs, canonicals, og:url, and sitemap-0.xml <loc> entries
  6. (--strict-semantic) Per-page <title>, <meta name="description">, h1-h3 outline, and <main> links
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DIST = REPO_ROOT / "dist"

DATA_FILES = (
    "data/siliconbench-measured-v1.json",
    "data/siliconbench-measured-v1.csv",
    "data/siliconbench-model-specs-dec2026.json",
    "data/entity-knowledge-graph.json",
    "data/correction-and-benchmark-request.json",
)

BENCH_NUM_RE = re.compile(
    r"\d[\d,]*(?:\.\d+)?\s*(?:GiB|GB/s|GB|MB|tok/s|t/s|W|kWh|%|円|ms)"
)
A8_SLOT_CHUNK_RE = re.compile(
    r'data-a8-slot="([^"]+)"[^>]*data-a8-status="([^"]+)"[^>]*data-a8-material="(\w+)"[^>]*>.*?<span class="a8-slot-code">(.*?)</span></(?:span|aside)>',
    re.S,
)
AFF_HOST_RE = re.compile(r"(?:px\.a8\.net|af\.moshimo\.com|hb\.afl\.rakuten\.co\.jp)", re.I)
CANONICAL_RE = re.compile(r'<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"', re.I)
OG_URL_A_RE = re.compile(r'<meta\b[^>]*property="og:url"[^>]*content="([^"]*)"', re.I)
OG_URL_B_RE = re.compile(r'<meta\b[^>]*content="([^"]*)"[^>]*property="og:url"', re.I)


def _norm_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


class PageLockParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_head = False
        self.svg_depth = 0
        self.in_title = False
        self.title_parts: list[str] = []
        self.titles: list[str] = []
        self.descriptions: list[str] = []

        self.in_main = False
        self.main_links: list[str] = []

        self.in_table = 0
        self.in_cell = False
        self.cell_parts: list[str] = []
        self.table_tokens: list[str] = []

        self.kpi_stack: list[str] = []
        self.kpi_parts: list[str] = []
        self.kpi_values: list[str] = []

        self.heading_tag: str | None = None
        self.heading_parts: list[str] = []
        self.headings: list[str] = []

        self.affiliate_anchors: list[dict[str, str]] = []
        self.tracking_pixels: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        amap = {k.lower(): (v or "") for k, v in attrs}
        cls_tokens = set(amap.get("class", "").split())

        if t == "head":
            self.in_head = True
        elif t == "svg":
            self.svg_depth += 1
        elif t == "main":
            self.in_main = True
        elif t == "title" and self.in_head and self.svg_depth == 0:
            self.in_title = True
            self.title_parts = []
        elif t == "meta" and self.in_head and amap.get("name", "").lower() == "description":
            self.descriptions.append(amap.get("content", "").strip())

        if t == "table":
            self.in_table += 1
        elif t in ("th", "td") and self.in_table > 0:
            self.in_cell = True
            self.cell_parts = []

        if self.kpi_stack:
            if t == self.kpi_stack[-1]:
                self.kpi_stack.append(t)
        elif "kpi-value" in cls_tokens or "sb-kpi-value" in cls_tokens:
            self.kpi_stack.append(t)
            self.kpi_parts = []

        if t in ("h1", "h2", "h3") and self.svg_depth == 0:
            self.heading_tag = t
            self.heading_parts = []

        if t == "a":
            href = amap.get("href", "").strip()
            rel = amap.get("rel", "").strip()
            slug = amap.get("data-sb-slug", "").strip()
            if self.in_main and href:
                self.main_links.append(href)
            rel_tokens = set(rel.lower().split())
            if AFF_HOST_RE.search(href) or slug or "sponsored" in rel_tokens:
                self.affiliate_anchors.append({"href": href, "rel": rel, "slug": slug})

        if t == "img":
            w = amap.get("width", "").strip()
            h = amap.get("height", "").strip()
            src = amap.get("src", "").strip()
            if w == "1" and h == "1" and src:
                self.tracking_pixels.append(src)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "head":
            self.in_head = False
        elif t == "svg" and self.svg_depth > 0:
            self.svg_depth -= 1
        elif t == "main":
            self.in_main = False
        elif t == "title" and self.in_title:
            self.titles.append("".join(self.title_parts).strip())
            self.in_title = False

        if t in ("th", "td") and self.in_cell:
            txt = _norm_ws("".join(self.cell_parts))
            self.table_tokens.extend(BENCH_NUM_RE.findall(txt))
            self.in_cell = False
        elif t == "table" and self.in_table > 0:
            self.in_table -= 1

        if self.kpi_stack and t == self.kpi_stack[-1]:
            self.kpi_stack.pop()
            if not self.kpi_stack:
                val = _norm_ws("".join(self.kpi_parts))
                if val:
                    self.kpi_values.append(val)

        if self.heading_tag == t:
            txt = _norm_ws("".join(self.heading_parts))
            self.headings.append(f"{t}:{txt}")
            self.heading_tag = None

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)
        if self.in_cell:
            self.cell_parts.append(data)
        if self.kpi_stack:
            self.kpi_parts.append(data)
        if self.heading_tag:
            self.heading_parts.append(data)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def capture_snapshot(dist_dir: Path) -> dict[str, Any]:
    if not dist_dir.is_dir():
        raise FileNotFoundError(f"dist directory not found: {dist_dir}")

    data_hashes: dict[str, str] = {}
    for rel in DATA_FILES:
        fp = dist_dir / rel
        if not fp.is_file():
            raise FileNotFoundError(f"required data asset missing: {rel}")
        data_hashes[rel] = sha256_file(fp)

    sm_path = dist_dir / "sitemap-0.xml"
    if not sm_path.is_file():
        raise FileNotFoundError("dist/sitemap-0.xml missing")
    tree = ET.parse(sm_path)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    sitemap_locs = sorted(el.text.strip() for el in tree.findall("sm:url/sm:loc", ns) if el.text)

    pages: dict[str, Any] = {}
    total_a8_slots = 0
    total_aff_anchors = 0
    total_pixels = 0

    for hp in sorted(dist_dir.rglob("index.html")):
        if hp.name.startswith("google"):
            continue
        rel = hp.relative_to(dist_dir).as_posix()
        raw = hp.read_text(encoding="utf-8")

        m_can = CANONICAL_RE.search(raw)
        m_og = OG_URL_A_RE.search(raw) or OG_URL_B_RE.search(raw)

        a8_slots = [
            {
                "slot": m.group(1),
                "status": m.group(2),
                "material": m.group(3),
                "html": m.group(4),
            }
            for m in A8_SLOT_CHUNK_RE.finditer(raw)
        ]
        active_marker_count = raw.count('data-a8-status="active"')
        if len(a8_slots) != active_marker_count:
            raise ValueError(f"A8 slot parse mismatch in {rel}: parsed={len(a8_slots)} active={active_marker_count}")
        total_a8_slots += len(a8_slots)

        parser = PageLockParser()
        parser.feed(raw)
        parser.close()

        total_aff_anchors += len(parser.affiliate_anchors)
        total_pixels += len(parser.tracking_pixels)

        pages[rel] = {
            "canonical": html.unescape(m_can.group(1)).strip() if m_can else "",
            "og_url": html.unescape(m_og.group(1)).strip() if m_og else "",
            "a8_slots": a8_slots,
            "affiliate_anchors": parser.affiliate_anchors,
            "tracking_pixels": parser.tracking_pixels,
            "table_bench_tokens": parser.table_tokens,
            "kpi_values": parser.kpi_values,
            "title": parser.titles[0] if parser.titles else "",
            "description": parser.descriptions[0] if parser.descriptions else "",
            "headings": parser.headings,
            "main_links": parser.main_links,
        }

    return {
        "schema_version": 1,
        "page_count": len(pages),
        "sitemap_loc_count": len(sitemap_locs),
        "total_a8_slots": total_a8_slots,
        "total_affiliate_anchors": total_aff_anchors,
        "total_tracking_pixels": total_pixels,
        "data_hashes": data_hashes,
        "sitemap_locs": sitemap_locs,
        "pages": pages,
    }


def compare_snapshots(baseline: dict[str, Any], actual: dict[str, Any], strict_semantic: bool) -> list[str]:
    errs: list[str] = []

    if actual["data_hashes"] != baseline["data_hashes"]:
        for k in sorted(set(baseline["data_hashes"]) | set(actual["data_hashes"])):
            if baseline["data_hashes"].get(k) != actual["data_hashes"].get(k):
                errs.append(f"DATA_HASH_DRIFT: {k}")

    if actual["sitemap_locs"] != baseline["sitemap_locs"]:
        errs.append(
            f"SITEMAP_DRIFT: baseline={len(baseline['sitemap_locs'])} actual={len(actual['sitemap_locs'])}"
        )

    if actual["total_a8_slots"] != baseline["total_a8_slots"]:
        errs.append(
            f"A8_SLOT_COUNT_DRIFT: baseline={baseline['total_a8_slots']} actual={actual['total_a8_slots']}"
        )

    b_pages = baseline["pages"]
    a_pages = actual["pages"]
    if set(b_pages) != set(a_pages):
        missing = sorted(set(b_pages) - set(a_pages))
        added = sorted(set(a_pages) - set(b_pages))
        errs.append(f"ROUTE_SET_DRIFT: missing={missing[:10]} added={added[:10]}")

    for rel in sorted(set(b_pages) & set(a_pages)):
        bp = b_pages[rel]
        ap = a_pages[rel]
        if bp["canonical"] != ap["canonical"]:
            errs.append(f"CANONICAL_DRIFT: {rel}")
        if bp["og_url"] != ap["og_url"]:
            errs.append(f"OG_URL_DRIFT: {rel}")
        if bp["a8_slots"] != ap["a8_slots"]:
            errs.append(f"A8_SLOT_HTML_DRIFT: {rel}")
        if bp["affiliate_anchors"] != ap["affiliate_anchors"]:
            errs.append(f"AFFILIATE_ANCHOR_DRIFT: {rel}")
        if bp["tracking_pixels"] != ap["tracking_pixels"]:
            errs.append(f"TRACKING_PIXEL_DRIFT: {rel}")
        if bp["table_bench_tokens"] != ap["table_bench_tokens"]:
            errs.append(f"TABLE_BENCH_TOKEN_DRIFT: {rel}")
        if bp["kpi_values"] != ap["kpi_values"]:
            errs.append(f"KPI_VALUE_DRIFT: {rel}")
        if strict_semantic:
            if bp["title"] != ap["title"]:
                errs.append(f"TITLE_DRIFT: {rel}")
            if bp["description"] != ap["description"]:
                errs.append(f"DESCRIPTION_DRIFT: {rel}")
            if bp["headings"] != ap["headings"]:
                errs.append(f"HEADINGS_DRIFT: {rel}")
            if bp["main_links"] != ap["main_links"]:
                errs.append(f"MAIN_LINKS_DRIFT: {rel}")

    return errs


def main() -> int:
    ap = argparse.ArgumentParser(description="Capture/verify 0-diff ASP/A8, data, benchmark & URL locks.")
    ap.add_argument("--dist", type=Path, default=DEFAULT_DIST)
    ap.add_argument("--capture", type=Path, default=None, help="Write baseline lock JSON to path")
    ap.add_argument("--verify", type=Path, default=None, help="Verify dist against baseline lock JSON")
    ap.add_argument("--strict-semantic", action="store_true", help="Also require 0-diff title/desc/headings/main_links")
    args = ap.parse_args()

    if bool(args.capture) == bool(args.verify):
        ap.error("Specify exactly one of --capture or --verify")

    actual = capture_snapshot(args.dist.resolve())
    if args.capture:
        args.capture.parent.mkdir(parents=True, exist_ok=True)
        args.capture.write_text(json.dumps(actual, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(
            f"ZERO_DIFF_CAPTURE: OK pages={actual['page_count']} a8_slots={actual['total_a8_slots']} "
            f"aff_anchors={actual['total_affiliate_anchors']} pixels={actual['total_tracking_pixels']} "
            f"data_files={len(actual['data_hashes'])}"
        )
        return 0

    baseline = json.loads(args.verify.read_text(encoding="utf-8"))
    errs = compare_snapshots(baseline, actual, args.strict_semantic)
    if errs:
        print(f"ZERO_DIFF_VERIFY: FAIL ({len(errs)} violation(s))", file=sys.stderr)
        for e in errs[:40]:
            print(f"  - {e}", file=sys.stderr)
        return 1

    print(
        f"ZERO_DIFF_VERIFY: PASS pages={actual['page_count']} a8_slots={actual['total_a8_slots']} "
        f"aff_anchors={actual['total_affiliate_anchors']} pixels={actual['total_tracking_pixels']} "
        f"data_files={len(actual['data_hashes'])} strict_semantic={args.strict_semantic} diff=0"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
