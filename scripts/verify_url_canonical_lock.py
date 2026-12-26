#!/usr/bin/env python3
"""
Automated URL, slug, canonical, og:url, and sitemap-0.xml 0-diff CI lock.

Compares the built `dist/` HTML pages (excluding `google*.html`) and `dist/sitemap-0.xml`
against the committed baseline snapshot in `tests/fixtures/url_canonical_lock.json`.
Fails non-zero on ANY added, removed, renamed, or altered route/canonical/og:url/sitemap loc.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DIST = REPO_ROOT / "dist"
DEFAULT_LOCK = REPO_ROOT / "tests" / "fixtures" / "url_canonical_lock.json"

CANONICAL_RE = re.compile(r'<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"', re.IGNORECASE)
OG_URL_RE_A = re.compile(r'<meta\b[^>]*property="og:url"[^>]*content="([^"]*)"', re.IGNORECASE)
OG_URL_RE_B = re.compile(r'<meta\b[^>]*content="([^"]*)"[^>]*property="og:url"', re.IGNORECASE)
LOC_RE = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>")


def snapshot_dist(
    dist_dir: Path,
    precomputed_routes: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Extract sorted route metadata and sitemap locs from a built dist/ directory."""
    if not dist_dir.is_dir():
        raise FileNotFoundError(f"dist directory not found: {dist_dir}")

    if precomputed_routes is not None:
        routes = precomputed_routes
    else:
        index_paths: list[str] = []
        dist_str = str(dist_dir)
        for cur_root, dirs, files in os.walk(dist_str):
            dirs.sort()
            if "index.html" in files:
                index_paths.append(os.path.join(cur_root, "index.html"))
        index_paths.sort()

        routes = []
        prefix_len = len(dist_str.rstrip(os.sep)) + 1
        for full in index_paths:
            rel = full[prefix_len:].replace(os.sep, "/")
            if os.path.basename(rel).startswith("google"):
                continue
            url_path = "/" if rel == "index.html" else f"/{rel.removesuffix('index.html')}"
            with open(full, "rb") as fh:
                raw = fh.read(16384).decode("utf-8", errors="ignore")
            m_can = CANONICAL_RE.search(raw)
            m_og = OG_URL_RE_A.search(raw) or OG_URL_RE_B.search(raw)
            if "</head>" not in raw.lower() or m_can is None or m_og is None:
                raw = Path(full).read_text(encoding="utf-8")
                m_can = CANONICAL_RE.search(raw)
                m_og = OG_URL_RE_A.search(raw) or OG_URL_RE_B.search(raw)
            routes.append(
                {
                    "rel_path": rel,
                    "url_path": url_path,
                    "canonical": html.unescape(m_can.group(1)).strip() if m_can else "",
                    "og_url": html.unescape(m_og.group(1)).strip() if m_og else "",
                }
            )

    sm_path = dist_dir / "sitemap-0.xml"
    if not sm_path.is_file():
        raise FileNotFoundError(f"sitemap-0.xml not found in {dist_dir}")
    sm_text = sm_path.read_text(encoding="utf-8")
    sitemap_locs = sorted(html.unescape(m).strip() for m in LOC_RE.findall(sm_text) if m.strip())

    return {
        "page_count": len(routes),
        "sitemap_loc_count": len(sitemap_locs),
        "routes": routes,
        "sitemap_locs": sitemap_locs,
    }


def compare_against_lock(actual: dict[str, Any], lock: dict[str, Any]) -> list[str]:
    """Return a list of 0-diff violations between actual dist snapshot and lock fixture."""
    errors: list[str] = []

    exp_routes = lock.get("routes", [])
    act_routes = actual.get("routes", [])
    if len(act_routes) != len(exp_routes):
        errors.append(f"route count changed: actual={len(act_routes)} expected={len(exp_routes)}")

    exp_map = {r["rel_path"]: r for r in exp_routes}
    act_map = {r["rel_path"]: r for r in act_routes}

    missing = sorted(set(exp_map) - set(act_map))
    added = sorted(set(act_map) - set(exp_map))
    for rel in missing:
        errors.append(f"REMOVED route: {rel} ({exp_map[rel]['canonical']})")
    for rel in added:
        errors.append(f"ADDED route: {rel} ({act_map[rel]['canonical']})")

    for rel in sorted(set(exp_map) & set(act_map)):
        e = exp_map[rel]
        a = act_map[rel]
        if a["url_path"] != e["url_path"]:
            errors.append(f"SLUG DRIFT on {rel}: actual={a['url_path']!r} expected={e['url_path']!r}")
        if a["canonical"] != e["canonical"]:
            errors.append(f"CANONICAL DRIFT on {rel}: actual={a['canonical']!r} expected={e['canonical']!r}")
        if a["og_url"] != e["og_url"]:
            errors.append(f"OG_URL DRIFT on {rel}: actual={a['og_url']!r} expected={e['og_url']!r}")
        if a["canonical"] != a["og_url"]:
            errors.append(f"CANONICAL!=OG_URL on {rel}: canonical={a['canonical']!r} og:url={a['og_url']!r}")

    exp_locs = sorted(lock.get("sitemap_locs", []))
    act_locs = sorted(actual.get("sitemap_locs", []))
    if act_locs != exp_locs:
        missing_locs = sorted(set(exp_locs) - set(act_locs))
        added_locs = sorted(set(act_locs) - set(exp_locs))
        for loc in missing_locs:
            errors.append(f"SITEMAP REMOVED loc: {loc}")
        for loc in added_locs:
            errors.append(f"SITEMAP ADDED loc: {loc}")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify 0-diff URL/slug/canonical/sitemap lock.")
    parser.add_argument("--dist", type=Path, default=DEFAULT_DIST, help="Path to built dist directory")
    parser.add_argument("--lock", type=Path, default=DEFAULT_LOCK, help="Path to url_canonical_lock.json")
    args = parser.parse_args()

    if not args.lock.is_file():
        print(f"FAIL: URL canonical lock fixture missing: {args.lock}", file=sys.stderr)
        return 1

    lock = json.loads(args.lock.read_text(encoding="utf-8"))
    actual = snapshot_dist(args.dist)
    errors = compare_against_lock(actual, lock)
    if errors:
        print(f"URL_CANONICAL_LOCK: FAIL ({len(errors)} violation(s))", file=sys.stderr)
        for err in errors[:40]:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"URL_CANONICAL_LOCK: PASS pages={actual['page_count']} "
        f"sitemap_locs={actual['sitemap_loc_count']} diff=0"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
