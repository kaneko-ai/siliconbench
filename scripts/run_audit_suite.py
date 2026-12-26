#!/usr/bin/env python3
"""
Single-process unified audit runner for `npm run audit`.

Executes all 4 deterministic checks in one Python process (eliminating 3 extra
interpreter boots / pyenv shim taxes and 2 redundant `dist/` HTML tree parses):
  1. seo_audit.py
  2. analyze_internal_link_graph.py (reuses parsed link lists)
  3. validate_model_specs.py --check
  4. verify_url_canonical_lock.py (reuses parsed canonical/og:url metadata)
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.dont_write_bytecode = True

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import analyze_internal_link_graph  # noqa: E402
import seo_audit  # noqa: E402
import validate_model_specs  # noqa: E402
import verify_url_canonical_lock  # noqa: E402


def main() -> int:
    dist_dir = (REPO_ROOT / "dist").resolve()
    affiliate_json = (REPO_ROOT / "src" / "data" / "affiliates.json").resolve()
    articles_dir = (REPO_ROOT / "src" / "pages").resolve()
    css_file = (REPO_ROOT / "src" / "styles" / "global.css").resolve()
    facts_out = Path("/tmp/siliconbench_seo_facts.json").resolve()

    # 1. SEO audit (single 4-core fork parse of dist/)
    rc1, facts_payload, page_parsers = seo_audit.run_seo_audit(
        dist_dir=dist_dir,
        affiliate_json=affiliate_json,
        articles_dir=articles_dir,
        css_file=css_file,
        facts_out=facts_out,
    )
    if rc1 != 0:
        return rc1

    # 2. Internal link graph (reuses extracted links)
    preextracted = []
    for rel_path, parser in page_parsers.items():
        if os.path.basename(rel_path).startswith("google"):
            continue
        all_links = [lk["href"] for lk in parser.links if lk.get("href")]
        preextracted.append(
            (
                analyze_internal_link_graph.rel_to_url(rel_path),
                str(dist_dir / rel_path),
                all_links,
                parser.main_links,
                parser.contextual_main_links,
            )
        )
    preextracted.sort(key=lambda x: x[0])

    graph_report, graph_violations = analyze_internal_link_graph.analyze_graph(
        dist_dir,
        preextracted=preextracted,
    )
    graph_out = Path("/tmp/ag-artifacts/internal_link_graph.json")
    graph_out.parent.mkdir(parents=True, exist_ok=True)
    graph_out.write_text(json.dumps(graph_report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    gs = graph_report["summary"]
    print(
        f"LINK_GRAPH: status={gs['status']} pages={gs['total_pages']} edges={gs['total_edges']} "
        f"orphans={gs['orphan_count']} unreachable={gs['unreachable_count']} "
        f"max_depth={gs['max_click_depth']} (limit={gs['max_depth_limit']}) "
        f"broken={gs['broken_link_count']} hist={graph_report['depth_histogram']}"
    )
    if graph_violations:
        for v in graph_violations:
            print(f"  [FAIL] {v}", file=sys.stderr)
        return 1

    # 3. Dec 2026 model spec DB parity & fail-closed validation
    orig_argv = sys.argv
    try:
        sys.argv = ["validate_model_specs.py", "--check"]
        rc3 = validate_model_specs.main()
    finally:
        sys.argv = orig_argv
    if rc3 != 0:
        return rc3

    # 4. URL / canonical / og:url / sitemap-0.xml 0-diff lock (reuses parsed metadata)
    lock_path = REPO_ROOT / "tests" / "fixtures" / "url_canonical_lock.json"
    if not lock_path.is_file():
        print(f"FAIL: URL canonical lock fixture missing: {lock_path}", file=sys.stderr)
        return 1
    precomputed_routes = []
    for page in sorted(facts_payload["pages"], key=lambda p: p["path"]):
        rel = page["path"]
        if not (rel == "index.html" or rel.endswith("/index.html")):
            continue
        if os.path.basename(rel).startswith("google"):
            continue
        url_path = "/" if rel == "index.html" else f"/{rel.removesuffix('index.html')}"
        og_url = getattr(page_parsers[rel], "og_url", "")
        precomputed_routes.append(
            {
                "rel_path": rel,
                "url_path": url_path,
                "canonical": page["canonical"],
                "og_url": og_url,
            }
        )
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    actual = verify_url_canonical_lock.snapshot_dist(dist_dir, precomputed_routes=precomputed_routes)
    lock_errors = verify_url_canonical_lock.compare_against_lock(actual, lock)
    if lock_errors:
        print(f"URL_CANONICAL_LOCK: FAIL ({len(lock_errors)} violation(s))", file=sys.stderr)
        for err in lock_errors[:40]:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(
        f"URL_CANONICAL_LOCK: PASS pages={actual['page_count']} "
        f"sitemap_locs={actual['sitemap_loc_count']} diff=0"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
