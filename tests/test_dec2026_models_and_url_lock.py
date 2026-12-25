"""Unit & CI regression tests for Dec 2026 Model Spec DB (fail-closed null), ban-list, URL 0-diff lock, and ASP 0-diff lock."""

from __future__ import annotations

import copy
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import validate_model_specs  # noqa: E402
import verify_url_canonical_lock  # noqa: E402

SRC_SPECS = ROOT / "src" / "data" / "modelSpecsDec2026.json"
PUB_SPECS = ROOT / "public" / "data" / "siliconbench-model-specs-dec2026.json"
DIST_SPECS = ROOT / "dist" / "data" / "siliconbench-model-specs-dec2026.json"
MEASURED_V1 = ROOT / "public" / "data" / "siliconbench-measured-v1.json"
URL_LOCK = ROOT / "tests" / "fixtures" / "url_canonical_lock.json"

LOCKED_ASP_AND_EVIDENCE_FILES = (
    "src/lib/a8Slots.js",
    "src/components/A8Slot.astro",
    "src/data/affiliates.json",
    "worker/redirects.js",
    "src/data/croPages.json",
    "src/data/compactCta.json",
    "src/data/evidence.json",
    "src/lib/vpsTco.js",
)


def _load_src() -> dict:
    return json.loads(SRC_SPECS.read_text(encoding="utf-8"))


def _load_measured() -> dict:
    return json.loads(MEASURED_V1.read_text(encoding="utf-8"))


def test_dec2026_specs_pass_strict_schema_and_parity() -> None:
    payload = _load_src()
    measured = _load_measured()
    errors = validate_model_specs.validate_payload(payload, measured)
    assert errors == [], errors

    assert PUB_SPECS.is_file(), "public/data/siliconbench-model-specs-dec2026.json missing"
    assert PUB_SPECS.read_text(encoding="utf-8") == SRC_SPECS.read_text(encoding="utf-8")
    if DIST_SPECS.is_file():
        assert DIST_SPECS.read_text(encoding="utf-8") == SRC_SPECS.read_text(encoding="utf-8")

    ids = {entry["id"] for entry in payload["entries"]}
    assert ids == {"minicpm5-15b-a2-5b", "qwen3-5-9b", "glm-4-7-flash", "dflash-mlx"}

    for entry in payload["entries"]:
        m4 = entry["hardware_benchmarks"]["m4_16gb"]
        assert m4["measurement_status"] == "unmeasured"
        assert m4["display_label"] == "Unmeasured (scheduled post-1/19)"
        for field in validate_model_specs.BENCHMARK_NULLABLE_FIELDS:
            assert m4[field] is None, f"{entry['id']}.{field} must be null"


def test_fail_closed_rejects_any_backfilled_benchmark_estimate() -> None:
    measured = _load_measured()
    for field, bogus_val in (
        ("decode_tok_s", 42.5),
        ("prefill_tok_s", 180.0),
        ("ttft_ms", 210),
        ("peak_ram_gib", 10.4),
        ("swap_used_mb", 0),
        ("thermal_warnings", 0),
    ):
        mutated = copy.deepcopy(_load_src())
        mutated["entries"][0]["hardware_benchmarks"]["m4_16gb"][field] = bogus_val
        errors = validate_model_specs.validate_payload(mutated, measured)
        assert any("FAIL-CLOSED" in err and field in err for err in errors), (
            f"Expected fail-closed rejection when {field} is backfilled, got: {errors}"
        )


def test_fail_closed_rejects_unverified_measured_status_bypass() -> None:
    mutated = copy.deepcopy(_load_src())
    m4 = mutated["entries"][1]["hardware_benchmarks"]["m4_16gb"]
    m4["measurement_status"] = "measured"
    m4["decode_tok_s"] = 31.2
    m4["measured_record_id"] = "fake-unverified-record"
    errors = validate_model_specs.validate_payload(mutated, _load_measured())
    assert any("FAIL-CLOSED" in err for err in errors), errors


def test_provenance_requires_source_url_and_fetched_at() -> None:
    measured = _load_measured()
    mutated_url = copy.deepcopy(_load_src())
    del mutated_url["entries"][0]["specs"]["total_params_b"]["source_url"]
    errors_url = validate_model_specs.validate_payload(mutated_url, measured)
    assert any("source_url" in err for err in errors_url), errors_url

    mutated_ts = copy.deepcopy(_load_src())
    mutated_ts["entries"][1]["specs"]["license"]["fetched_at"] = "2026-12-25"
    errors_ts = validate_model_specs.validate_payload(mutated_ts, measured)
    assert any("fetched_at" in err for err in errors_ts), errors_ts


def test_ban_list_rejects_gemma4_abliteration_mitnc_and_opsec_leaks() -> None:
    measured = _load_measured()

    # 1. Gemma 4 abliteration entry must be rejected
    m_ablit = copy.deepcopy(_load_src())
    m_ablit["entries"][0]["name"] = "Gemma 4 12B Abliterated"
    errs = validate_model_specs.validate_payload(m_ablit, measured)
    assert any("BAN_" in e for e in errs), errs

    # 2. MITNC-1.0 commercial-incompatible license must be rejected
    m_mitnc = copy.deepcopy(_load_src())
    m_mitnc["entries"][2]["specs"]["license"]["value"] = "MITNC-1.0"
    errs = validate_model_specs.validate_payload(m_mitnc, measured)
    assert any("BAN_NON_COMMERCIAL_LICENSE" in e for e in errs), errs

    # 3. ORCID / university domain / local user path leaks must be rejected
    m_orcid = copy.deepcopy(_load_src())
    m_orcid["entries"][0]["developer"] = "0000-0002-1825-0097"
    assert any("BAN_ORCID" in e for e in validate_model_specs.validate_payload(m_orcid, measured))

    m_uni = copy.deepcopy(_load_src())
    m_uni["entries"][0]["specs"]["architecture"]["value"] += " (example.ac.jp)"
    assert any("BAN_ACADEMIC_DOMAIN" in e for e in validate_model_specs.validate_payload(m_uni, measured))

    m_path = copy.deepcopy(_load_src())
    m_path["entries"][0]["specs"]["architecture"]["value"] += " /" + "U" + "sers/local/model"
    assert any("BAN_LOCAL_USERS_PATH" in e for e in validate_model_specs.validate_payload(m_path, measured))


def test_js_helper_renders_exact_unmeasured_label() -> None:
    script = (
        "import assert from 'node:assert/strict';"
        "import { UNMEASURED_LABEL, renderBenchmarkValue, DEC2026_MODEL_SPECS } from './src/lib/modelSpecsDec2026.js';"
        "assert.equal(UNMEASURED_LABEL, 'Unmeasured (scheduled post-1/19)');"
        "assert.equal(renderBenchmarkValue(null, 'tok/s'), 'Unmeasured (scheduled post-1/19)');"
        "assert.equal(renderBenchmarkValue(undefined), 'Unmeasured (scheduled post-1/19)');"
        "assert.equal(renderBenchmarkValue(16.21, 'tok/s'), '16.21 tok/s');"
        "assert.equal(DEC2026_MODEL_SPECS.entries.length, 4);"
        "console.log('JS_HELPER_OK');"
    )
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert "JS_HELPER_OK" in proc.stdout


def test_url_canonical_lock_passes_and_detects_mutations() -> None:
    lock = json.loads(URL_LOCK.read_text(encoding="utf-8"))
    actual = verify_url_canonical_lock.snapshot_dist(ROOT / "dist")
    assert actual["page_count"] == 161
    assert verify_url_canonical_lock.compare_against_lock(actual, lock) == []

    # Mutate a canonical URL -> must fail
    mut_can = copy.deepcopy(actual)
    mut_can["routes"][0]["canonical"] += "drifted/"
    errs_can = verify_url_canonical_lock.compare_against_lock(mut_can, lock)
    assert any("CANONICAL DRIFT" in e for e in errs_can), errs_can

    # Mutate a slug -> must fail
    mut_slug = copy.deepcopy(actual)
    mut_slug["routes"][1]["url_path"] = "/renamed-slug/"
    errs_slug = verify_url_canonical_lock.compare_against_lock(mut_slug, lock)
    assert any("SLUG DRIFT" in e for e in errs_slug), errs_slug

    # Remove a route -> must fail
    mut_drop = copy.deepcopy(actual)
    mut_drop["routes"].pop()
    errs_drop = verify_url_canonical_lock.compare_against_lock(mut_drop, lock)
    assert any("REMOVED route" in e for e in errs_drop), errs_drop

    # Mutate sitemap -> must fail
    mut_sm = copy.deepcopy(actual)
    mut_sm["sitemap_locs"].append("https://siliconbench.kanekiti1125.workers.dev/new-unauthorized/")
    errs_sm = verify_url_canonical_lock.compare_against_lock(mut_sm, lock)
    assert any("SITEMAP ADDED" in e for e in errs_sm), errs_sm


def test_asp_and_pr18_locked_files_have_zero_diff_vs_main() -> None:
    proc = subprocess.run(
        ["git", "diff", "--name-only", "main", "--", *LOCKED_ASP_AND_EVIDENCE_FILES],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    changed = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    assert changed == [], f"Locked ASP/PR#18/evidence files modified: {changed}"
