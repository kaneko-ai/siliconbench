#!/usr/bin/env python3
"""
Deterministic 2-layer 0-diff lock verifier for SiliconBench Wave 3.

Layer 1 (25 protected repository files: 8 SSOT + 17 core/primary data files):
  - Verifies `git diff <base_ref>` is 0 lines and working-tree bytes match `<base_ref>` SHA-256.

Layer 2 (`dist/` semantic & monetization lock):
  - 161 URLs (and 161 sitemap locs)
  - 161 H1s (exact non-SVG <h1> text per route)
  - 161 canonicals (and 161 og:url)
  - 161 <title>s
  - 161 <meta name="description">s
  - 38 active A8 slots (exact .a8-slot-code HTML)
  - 951 affiliate anchors (exact href, rel, data-sb-slug)
  - 948 1x1 tracking pixels (exact img src)
  - 5 public data asset SHA-256 digests + table/KPI benchmark tokens (--strict-semantic)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "scripts"))
import verify_zero_diff_locks  # noqa: E402

SSOT_8_FILES = (
    "src/lib/a8Slots.js",
    "src/components/A8Slot.astro",
    "src/data/affiliates.json",
    "src/data/croPages.json",
    "src/data/compactCta.json",
    "src/data/externalTransmission.json",
    "tests/fixtures/url_canonical_lock.json",
    "public/llms.txt",
)

CORE_17_FILES = (
    "public/data/siliconbench-measured-v1.json",
    "public/data/siliconbench-measured-v1.csv",
    "public/data/siliconbench-model-specs-dec2026.json",
    "public/data/entity-knowledge-graph.json",
    "public/data/correction-and-benchmark-request.json",
    "src/data/compatibilityMatrix.json",
    "src/data/evidence.json",
    "src/data/heroArenaSnapshot.json",
    "src/data/m4-16gb-swap-cliff-v1.json",
    "src/data/modelSpecsDec2026.json",
    "src/data/radarSnapshot.json",
    "worker/index.js",
    "worker/redirects.js",
    "worker/feedbackGuide.js",
    "mcp-server/server.mjs",
    "mcp-server/tools.mjs",
    "wrangler.jsonc",
)

PROTECTED_25_FILES = SSOT_8_FILES + CORE_17_FILES

EXPECTED_COUNTS = {
    "page_count": 161,
    "sitemap_loc_count": 161,
    "h1_count": 161,
    "canonical_count": 161,
    "title_count": 161,
    "description_count": 161,
    "total_a8_slots": 38,
    "total_affiliate_anchors": 951,
    "total_tracking_pixels": 948,
    "data_file_count": 5,
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def verify_layer1(repo_root: Path, base_ref: str) -> tuple[dict[str, Any], list[str]]:
    errs: list[str] = []
    file_hashes: dict[str, str] = {}

    diff_proc = subprocess.run(
        ["git", "--no-optional-locks", "diff", "--name-only", base_ref, "--", *PROTECTED_25_FILES],
        cwd=str(repo_root),
        capture_output=True,
        text=True,
        check=False,
    )
    if diff_proc.returncode != 0:
        errs.append(f"LAYER1_GIT_DIFF_FAILED: {diff_proc.stderr.strip()}")
        diff_files: list[str] = []
    else:
        diff_files = [ln.strip() for ln in diff_proc.stdout.splitlines() if ln.strip()]
        for rel in diff_files:
            errs.append(f"LAYER1_FILE_CHANGED: {rel}")

    status_proc = subprocess.run(
        ["git", "--no-optional-locks", "status", "--porcelain", "--", *PROTECTED_25_FILES],
        cwd=str(repo_root),
        capture_output=True,
        text=True,
        check=False,
    )
    if status_proc.returncode == 0:
        for ln in status_proc.stdout.splitlines():
            if ln.strip():
                errs.append(f"LAYER1_DIRTY_STATUS: {ln.strip()}")

    for rel in PROTECTED_25_FILES:
        fp = repo_root / rel
        if not fp.is_file():
            errs.append(f"LAYER1_MISSING_FILE: {rel}")
            continue
        actual_sha = sha256_bytes(fp.read_bytes())
        file_hashes[rel] = actual_sha
        show_proc = subprocess.run(
            ["git", "--no-optional-locks", "show", f"{base_ref}:{rel}"],
            cwd=str(repo_root),
            capture_output=True,
            check=False,
        )
        if show_proc.returncode != 0:
            errs.append(f"LAYER1_BASE_REF_MISSING: {base_ref}:{rel}")
        elif sha256_bytes(show_proc.stdout) != actual_sha:
            errs.append(f"LAYER1_SHA256_DRIFT: {rel}")

    summary = {
        "base_ref": base_ref,
        "ssot_count": len(SSOT_8_FILES),
        "core_count": len(CORE_17_FILES),
        "protected_total": len(PROTECTED_25_FILES),
        "diff_files": diff_files,
        "diff_count": len(diff_files),
        "status": "PASS" if not errs else "FAIL",
    }
    return summary, errs


def _extract_h1_map(snapshot: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for rel, page in sorted(snapshot["pages"].items()):
        h1s = [h[3:] for h in page.get("headings", []) if h.startswith("h1:")]
        out[rel] = h1s[0] if len(h1s) == 1 else ""
    return out


def verify_layer2(dist_dir: Path, baseline_path: Path) -> tuple[dict[str, Any], list[str]]:
    baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
    actual = verify_zero_diff_locks.capture_snapshot(dist_dir.resolve())
    errs = verify_zero_diff_locks.compare_snapshots(baseline, actual, strict_semantic=True)

    b_h1s = _extract_h1_map(baseline)
    a_h1s = _extract_h1_map(actual)
    for rel in sorted(set(b_h1s) | set(a_h1s)):
        if b_h1s.get(rel) != a_h1s.get(rel):
            errs.append(f"H1_TEXT_DRIFT: {rel}")

    h1_valid = sum(1 for v in a_h1s.values() if v.strip())
    canonical_valid = sum(1 for p in actual["pages"].values() if p.get("canonical", "").strip())
    title_valid = sum(1 for p in actual["pages"].values() if p.get("title", "").strip())
    desc_valid = sum(1 for p in actual["pages"].values() if p.get("description", "").strip())

    counts = {
        "page_count": actual["page_count"],
        "sitemap_loc_count": actual["sitemap_loc_count"],
        "h1_count": h1_valid,
        "canonical_count": canonical_valid,
        "title_count": title_valid,
        "description_count": desc_valid,
        "total_a8_slots": actual["total_a8_slots"],
        "total_affiliate_anchors": actual["total_affiliate_anchors"],
        "total_tracking_pixels": actual["total_tracking_pixels"],
        "data_file_count": len(actual["data_hashes"]),
    }

    for k, exp in EXPECTED_COUNTS.items():
        if counts[k] != exp:
            errs.append(f"COUNT_MISMATCH: {k} actual={counts[k]} expected={exp}")

    summary = {
        "counts": counts,
        "expected": EXPECTED_COUNTS,
        "diff_count": len(errs),
        "strict_semantic": True,
        "status": "PASS" if not errs else "FAIL",
    }
    return summary, errs


def main() -> int:
    ap = argparse.ArgumentParser(description="Verify SiliconBench Wave 3 two-layer 0-diff locks.")
    ap.add_argument("--repo", type=Path, default=REPO_ROOT)
    ap.add_argument("--dist", type=Path, default=REPO_ROOT / "dist")
    ap.add_argument("--base-ref", default="origin/main")
    ap.add_argument("--baseline", type=Path, required=True, help="Baseline snapshot JSON from verify_zero_diff_locks.py --capture")
    ap.add_argument("--json-out", type=Path, default=None)
    args = ap.parse_args()

    l1_summary, l1_errs = verify_layer1(args.repo.resolve(), args.base_ref)
    l2_summary, l2_errs = verify_layer2(args.dist.resolve(), args.baseline.resolve())
    all_errs = l1_errs + l2_errs

    report = {
        "schema_version": 1,
        "status": "PASS" if not all_errs else "FAIL",
        "layer1": l1_summary,
        "layer2": l2_summary,
        "violation_count": len(all_errs),
        "violations": all_errs[:60],
    }

    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    c = l2_summary["counts"]
    print(
        f"WAVE3_TWO_LAYER_ZERO_DIFF: {report['status']} | "
        f"L1={l1_summary['status']} ({l1_summary['protected_total']} files, diff={l1_summary['diff_count']}) | "
        f"L2={l2_summary['status']} (urls={c['page_count']} h1={c['h1_count']} canon={c['canonical_count']} "
        f"title={c['title_count']} desc={c['description_count']} a8={c['total_a8_slots']} "
        f"anchors={c['total_affiliate_anchors']} pixels={c['total_tracking_pixels']} data={c['data_file_count']} diff={l2_summary['diff_count']})"
    )
    if all_errs:
        for e in all_errs[:40]:
            print(f"  - {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
