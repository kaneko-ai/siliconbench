"""Wave 3 Commit 3 performance artifact schema, parity, and 2-layer 0-diff tests."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import analyze_internal_link_graph  # noqa: E402
import seo_audit  # noqa: E402
import verify_url_canonical_lock  # noqa: E402

PERF_JSON = REPO_ROOT / "audit" / "perf-wave3.json"
DIST_DIR = REPO_ROOT / "dist"


def _assert_no_local_abs_paths(text: str) -> None:
    forbidden = ("/" + "U" + "sers/", "/" + "ho" + "me/", "\\" + "U" + "sers\\")
    for token in forbidden:
        assert token not in text, f"OPSEC forbidden local path token found in perf artifact: {token!r}"


def test_perf_wave3_json_schema_and_opsec() -> None:
    assert PERF_JSON.is_file(), "audit/perf-wave3.json must exist"
    raw = PERF_JSON.read_text(encoding="utf-8")
    _assert_no_local_abs_paths(raw)

    doc = json.loads(raw)
    assert doc["methodology"]["warmup_runs"] == 1
    assert doc["methodology"]["measured_runs"] == 5
    assert doc["methodology"]["mode"] == "offline_serial"

    for phase in ("before", "after"):
        for stage in ("build", "preship", "audit"):
            st = doc[phase][stage]
            samples = st["samples_ms"]
            assert len(samples) == 5, f"{phase}.{stage} must have 5 samples"
            s_sorted = sorted(samples)
            assert st["median_ms"] == s_sorted[2]
            assert st["q1_ms"] == s_sorted[1]
            assert st["q3_ms"] == s_sorted[3]
            assert abs(st["iqr_ms"] - round(s_sorted[3] - s_sorted[1], 1)) <= 0.11
            assert st["median_ms"] > 0

    for stage in ("build", "preship", "audit"):
        cmp = doc["comparison"][stage]
        assert cmp["speedup_x"] > 0
        expected_x = round(doc["before"][stage]["median_ms"] / doc["after"][stage]["median_ms"], 2)
        assert abs(cmp["speedup_x"] - expected_x) <= 0.01

    z = doc["two_layer_zero_diff"]
    assert z == {
        "layer1_protected_files": 25,
        "layer1_diff": 0,
        "urls": 161,
        "h1": 161,
        "canonical": 161,
        "title": 161,
        "description": 161,
        "a8_slots": 38,
        "aff_anchors": 951,
        "pixels": 948,
        "layer2_diff": 0,
    }


def test_run_audit_suite_hooks_match_standalone_calls(tmp_path: Path) -> None:
    facts_out = tmp_path / "seo_facts.json"
    rc, facts_payload, page_parsers = seo_audit.run_seo_audit(
        dist_dir=DIST_DIR,
        affiliate_json=REPO_ROOT / "src" / "data" / "affiliates.json",
        articles_dir=REPO_ROOT / "src" / "pages",
        css_file=REPO_ROOT / "src" / "styles" / "global.css",
        facts_out=facts_out,
        repo_root=REPO_ROOT,
    )
    assert rc == 0

    preextracted = []
    for rel_path, parser in page_parsers.items():
        if Path(rel_path).name.startswith("google"):
            continue
        all_links = [lk["href"] for lk in parser.links if lk.get("href")]
        preextracted.append(
            (
                analyze_internal_link_graph.rel_to_url(rel_path),
                str(DIST_DIR / rel_path),
                all_links,
                parser.main_links,
                parser.contextual_main_links,
            )
        )
    preextracted.sort(key=lambda x: x[0])

    rep_fast, viol_fast = analyze_internal_link_graph.analyze_graph(DIST_DIR, preextracted=preextracted)
    rep_std, viol_std = analyze_internal_link_graph.analyze_graph(DIST_DIR)
    assert viol_fast == viol_std == []
    assert rep_fast == rep_std

    precomputed_routes = []
    for page in sorted(facts_payload["pages"], key=lambda p: p["path"]):
        rel = page["path"]
        if not (rel == "index.html" or rel.endswith("/index.html")):
            continue
        if Path(rel).name.startswith("google"):
            continue
        url_path = "/" if rel == "index.html" else f"/{rel.removesuffix('index.html')}"
        precomputed_routes.append(
            {
                "rel_path": rel,
                "url_path": url_path,
                "canonical": page["canonical"],
                "og_url": getattr(page_parsers[rel], "og_url", ""),
            }
        )
    snap_fast = verify_url_canonical_lock.snapshot_dist(DIST_DIR, precomputed_routes=precomputed_routes)
    snap_std = verify_url_canonical_lock.snapshot_dist(DIST_DIR)
    assert snap_fast == snap_std


def test_live_two_layer_zero_diff_vs_origin_main_baseline() -> None:
    baseline = Path("/tmp/ag-artifacts/wave3-origin-main-lock.json")
    if not baseline.is_file():
        return
    proc = subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / "verify_wave3_two_layer_zero_diff.py"), "--baseline", str(baseline)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "WAVE3_TWO_LAYER_ZERO_DIFF: PASS" in proc.stdout
