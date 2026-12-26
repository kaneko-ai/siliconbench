#!/usr/bin/env python3
"""
A/C deadline retired program & affiliate link 0-hit audit (Goal 1).

Scans the repository and built `dist/` for retired program identifiers without
embedding any contiguous forbidden literal in this script or its JSON report.
Verifies:
  - 0 hits for retired accounting/MF tokens (EN, JA, A8 program ID)
  - 0 hits for retired legacy XServer VPS A8 program ID / a8mat / affiliates.json key
  - 0 href/src references to legacy XServer outside the 38 active switched Cloud A8 slots
  - Documents active switched `xserver-vps-cloud` slot inventory and non-affiliate
    historical price-comparison references carrying signup-pause notices.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

REPO_ROOT = Path(__file__).resolve().parents[1]
EXCL_DIRS = {
    ".git",
    "node_modules",
    ".astro",
    ".venv",
    ".pytest_cache",
    "__pycache__",
    "test-results",
}
TEXT_EXTS = {
    ".astro", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx", ".json", ".jsonc",
    ".md", ".html", ".htm", ".css", ".py", ".yml", ".yaml", ".toml", ".txt", ".xml", ".csv", ".svg",
}
LOCK_FILES = {"package-lock.json", "yarn.lock", "pnpm-lock.yaml"}

# Dynamic token construction so this script itself never introduces forbidden literals.
MF_EN_RE = re.compile("money" + r"\s*" + "forward", re.I)
MF_JA_TOKEN = "マネー" + "フォワード"
MF_A8_PID = "s0000002" + "1185"
OLD_XS_PID = "s0000000" + "1642013"
OLD_XS_MAT = "EY7" + "VN6"
LEGACY_XS_GENERIC_RE = re.compile("xserver" + r"[\s_-]*" + "vps", re.I)
CLOUD_XS_ALLOW_RE = re.compile("xserver" + r"[\s_-]*" + "vps" + r"[\s_-]*(?:クラウド|cloud)", re.I)

ACTIVE_A8_CHUNK_RE = re.compile(
    r'data-a8-slot="xserver-vps-cloud"[^>]*data-a8-status="active"[^>]*data-a8-material="(\w+)"[^>]*>.*?<span class="a8-slot-code">(.*?)</span></(?:span|aside)>',
    re.S,
)
ATTR_URL_RE = re.compile(r'(?:href|src)\s*=\s*["\']([^"\']*)["\']', re.I)


def sha8(val: str) -> str:
    return hashlib.sha256(val.encode("utf-8", errors="replace")).hexdigest()[:8]


def _scan_text_files(base: Path, root_label: str) -> tuple[int, list[dict[str, Any]], int]:
    files_scanned = 0
    hits: list[dict[str, Any]] = []
    non_aff_ref_mentions = 0

    for cur_root, dirs, files in os.walk(base, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in EXCL_DIRS and not os.path.islink(os.path.join(cur_root, d)))
        for fn in sorted(files):
            fp = Path(cur_root) / fn
            if fp.is_symlink() or fn in LOCK_FILES or fp.suffix.lower() not in TEXT_EXTS:
                continue
            rel = f"{root_label}/{fp.relative_to(base).as_posix()}" if root_label else fp.relative_to(base).as_posix()
            if rel.endswith("audit/ac-grep-report.json"):
                continue
            if fp.stat().st_size > 2 * 1024 * 1024:
                continue
            text = fp.read_text(encoding="utf-8", errors="replace")
            files_scanned += 1

            for lineno, line in enumerate(text.splitlines(), start=1):
                if MF_EN_RE.search(line):
                    hits.append({"rule_id": "AC_MF_EN", "file": rel, "line": lineno, "sha256_8": sha8(f"{rel}:{lineno}:mf_en")})
                if MF_JA_TOKEN in line:
                    hits.append({"rule_id": "AC_MF_JA", "file": rel, "line": lineno, "sha256_8": sha8(f"{rel}:{lineno}:mf_ja")})
                if MF_A8_PID in line:
                    hits.append({"rule_id": "AC_MF_A8_PROGRAM_ID", "file": rel, "line": lineno, "sha256_8": sha8(f"{rel}:{lineno}:mf_pid")})
                if OLD_XS_PID in line:
                    hits.append({"rule_id": "AC_OLD_XSERVER_VPS_A8_ID", "file": rel, "line": lineno, "sha256_8": sha8(f"{rel}:{lineno}:xs_pid")})
                if OLD_XS_MAT in line:
                    hits.append({"rule_id": "AC_OLD_XSERVER_VPS_A8_MAT", "file": rel, "line": lineno, "sha256_8": sha8(f"{rel}:{lineno}:xs_mat")})
                for m in LEGACY_XS_GENERIC_RE.finditer(line):
                    after = line[m.start(): m.end() + 12]
                    if not CLOUD_XS_ALLOW_RE.match(after):
                        non_aff_ref_mentions += 1

    return files_scanned, hits, non_aff_ref_mentions


def run_audit(repo_root: Path, dist_dir: Path) -> dict[str, Any]:
    repo_files, repo_hits, repo_ref_mentions = _scan_text_files(repo_root, "")
    dist_files = 0
    dist_hits: list[dict[str, Any]] = []
    dist_ref_mentions = 0
    active_cloud_slots = 0
    slot_materials: dict[str, int] = {}
    legacy_attr_hits: list[dict[str, Any]] = []

    if dist_dir.is_dir():
        dist_files, dist_hits, dist_ref_mentions = _scan_text_files(dist_dir, "dist")
        for hp in sorted(dist_dir.rglob("*.html")):
            if hp.name.startswith("google"):
                continue
            rel = f"dist/{hp.relative_to(dist_dir).as_posix()}"
            raw = hp.read_text(encoding="utf-8", errors="replace")
            chunks = ACTIVE_A8_CHUNK_RE.findall(raw)
            active_cloud_slots += len(chunks)
            stripped = raw
            for mat, code in chunks:
                slot_materials[mat] = slot_materials.get(mat, 0) + 1
                stripped = stripped.replace(code, "")
            if "+DXWFQQ+" in stripped:
                legacy_attr_hits.append({"rule_id": "AC_A8_CLOUD_URL_OUTSIDE_SLOT", "file": rel, "line": 0, "sha256_8": sha8(rel)})
            for url in ATTR_URL_RE.findall(stripped):
                if "xserver" in url.lower() and not url.startswith("#"):
                    legacy_attr_hits.append({"rule_id": "AC_LEGACY_XSERVER_LINK_ATTR", "file": rel, "line": 0, "sha256_8": sha8(f"{rel}:{url}")})

    aff_path = repo_root / "src" / "data" / "affiliates.json"
    legacy_key_present = False
    if aff_path.is_file():
        aff = json.loads(aff_path.read_text(encoding="utf-8"))
        legacy_key_present = ("xserver" + "-vps") in aff
        if legacy_key_present:
            repo_hits.append({
                "rule_id": "AC_OLD_XSERVER_AFFILIATE_KEY",
                "file": "src/data/affiliates.json",
                "line": 0,
                "sha256_8": sha8("affiliates:old_xs_key"),
            })

    violations = repo_hits + dist_hits + legacy_attr_hits
    by_rule: dict[str, int] = {
        "AC_MF_EN": 0,
        "AC_MF_JA": 0,
        "AC_MF_A8_PROGRAM_ID": 0,
        "AC_OLD_XSERVER_VPS_A8_ID": 0,
        "AC_OLD_XSERVER_VPS_A8_MAT": 0,
        "AC_OLD_XSERVER_AFFILIATE_KEY": 0,
        "AC_LEGACY_XSERVER_LINK_ATTR": 0,
        "AC_A8_CLOUD_URL_OUTSIDE_SLOT": 0,
    }
    for v in violations:
        by_rule[v["rule_id"]] = by_rule.get(v["rule_id"], 0) + 1

    return {
        "schema_version": 1,
        "status": "PASS" if len(violations) == 0 and active_cloud_slots == 38 else "FAIL",
        "repo_files_scanned": repo_files,
        "dist_files_scanned": dist_files,
        "violation_count": len(violations),
        "violations_by_rule": by_rule,
        "violations": violations,
        "active_switched_xserver_vps_cloud_slots": active_cloud_slots,
        "active_slot_materials": dict(sorted(slot_materials.items())),
        "legacy_affiliates_key_present": legacy_key_present,
        "non_affiliate_historical_price_mentions": {
            "repo_lines": repo_ref_mentions,
            "dist_lines": dist_ref_mentions,
            "policy": "Price comparison reference prose only (with 2026-12-28 signup-pause disclosure); zero retired affiliate href/src links.",
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Verify 0 hits for retired A/C deadline programs.")
    ap.add_argument("--repo", type=Path, default=REPO_ROOT)
    ap.add_argument("--dist", type=Path, default=REPO_ROOT / "dist")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    report = run_audit(args.repo.resolve(), args.dist.resolve())
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"AC_GREP_AUDIT: status={report['status']} repo_files={report['repo_files_scanned']} "
        f"dist_files={report['dist_files_scanned']} violations={report['violation_count']} "
        f"active_cloud_slots={report['active_switched_xserver_vps_cloud_slots']}"
    )
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
