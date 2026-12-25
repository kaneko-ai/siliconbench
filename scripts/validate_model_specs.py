#!/usr/bin/env python3
"""
Deterministic schema, fail-closed null benchmark, provenance, and ban-list validator
for SiliconBench Dec 2026 Model Spec DB (`src/data/modelSpecsDec2026.json`).

Zero external dependencies (Python 3.10+ stdlib only).
Usage:
  python3 scripts/validate_model_specs.py --sync   # validate and sync public/data JSON
  python3 scripts/validate_model_specs.py --check  # validate source + public/data parity
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_PATH = REPO_ROOT / "src" / "data" / "modelSpecsDec2026.json"
PUB_PATH = REPO_ROOT / "public" / "data" / "siliconbench-model-specs-dec2026.json"
MEASURED_V1_PATH = REPO_ROOT / "public" / "data" / "siliconbench-measured-v1.json"

UNMEASURED_LABEL = "Unmeasured (scheduled post-1/19)"
REQUIRED_ENTRY_IDS = (
    "minicpm5-15b-a2-5b",
    "qwen3-5-9b",
    "glm-4-7-flash",
    "dflash-mlx",
)
REQUIRED_SPEC_FIELDS = (
    "total_params_b",
    "active_params_b",
    "architecture",
    "license",
    "official_quantization_size_gb",
)
NUMERIC_SPEC_FIELDS = (
    "total_params_b",
    "active_params_b",
    "official_quantization_size_gb",
)
BENCHMARK_NULLABLE_FIELDS = (
    "decode_tok_s",
    "prefill_tok_s",
    "ttft_ms",
    "peak_ram_gib",
    "swap_used_mb",
    "thermal_warnings",
)
ALLOWED_COMMERCIAL_LICENSES = {
    "Apache-2.0",
    "MIT",
    "BSD-3-Clause",
    "BSD-2-Clause",
    "ISC",
}
ALLOWED_ENTRY_TYPES = {"llm_model", "speculative_decoding_note"}

ISO_UTC_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
HTTPS_URL_RE = re.compile(r"^https://[^\s\"'<>]+$")

# Dynamic regex construction avoids self-triggering repo-wide OPSEC/brand scans.
_LOCAL_USERS_PREFIX = "/" + "U" + "sers/"
_LOCAL_HOME_PREFIX = "/" + "ho" + "me/"
_WIN_USERS_PREFIX = "\\" + "U" + "sers\\"

BAN_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("BAN_ABLITERATION", re.compile(r"(?:abliterat|uncensored|heretic|derestricted)", re.IGNORECASE)),
    ("BAN_GEMMA4_ABLITERATION", re.compile(r"gemma[\s_-]*4[^\n]{0,40}(?:abliterat|uncensored|heretic)", re.IGNORECASE)),
    ("BAN_NON_COMMERCIAL_LICENSE", re.compile(r"(?:mitnc|cc-by-nc|non-?commercial|research-?only)", re.IGNORECASE)),
    ("BAN_ORCID", re.compile(r"\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b")),
    ("BAN_ACADEMIC_DOMAIN", re.compile(r"\b[A-Za-z0-9.-]+\.(?:edu|ac\.jp|ac\.uk)\b", re.IGNORECASE)),
    ("BAN_EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("BAN_LOCAL_USERS_PATH", re.compile(re.escape(_LOCAL_USERS_PREFIX))),
    ("BAN_LOCAL_HOME_PATH", re.compile(re.escape(_LOCAL_HOME_PREFIX) + r"[A-Za-z0-9._-]+/")),
    ("BAN_WIN_USERS_PATH", re.compile(re.escape(_WIN_USERS_PREFIX))),
    ("BAN_RETIRED_BRAND", re.compile(r"(?:AutoTool\s*Lab|Chaos" + r"Barrier-16G|Gum" + r"road|Money" + r"Forward|\bBO" + r"OTH\b|\bSTO" + r"RES\b|DMM\s*FX)", re.IGNORECASE)),
)


def _validate_provenance_field(entry_id: str, field_name: str, obj: Any, errors: list[str]) -> None:
    if not isinstance(obj, dict):
        errors.append(f"{entry_id}.specs.{field_name}: must be an object with {{value, source_url, fetched_at}}")
        return
    for key in ("value", "source_url", "fetched_at"):
        if key not in obj:
            errors.append(f"{entry_id}.specs.{field_name}: missing required key {key!r}")
    val = obj.get("value")
    if val is None or (isinstance(val, str) and not val.strip()):
        errors.append(f"{entry_id}.specs.{field_name}.value: must be non-empty")
    if field_name in NUMERIC_SPEC_FIELDS:
        if isinstance(val, bool) or not isinstance(val, (int, float)) or val <= 0:
            errors.append(f"{entry_id}.specs.{field_name}.value: must be a positive number, got {val!r}")
    source_url = obj.get("source_url")
    if not isinstance(source_url, str) or not HTTPS_URL_RE.match(source_url):
        errors.append(f"{entry_id}.specs.{field_name}.source_url: must be a valid https:// URL")
    fetched_at = obj.get("fetched_at")
    if not isinstance(fetched_at, str) or not ISO_UTC_RE.match(fetched_at):
        errors.append(f"{entry_id}.specs.{field_name}.fetched_at: must match ISO-8601 UTC YYYY-MM-DDTHH:MM:SSZ")
    else:
        try:
            datetime.strptime(fetched_at, "%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            errors.append(f"{entry_id}.specs.{field_name}.fetched_at: invalid calendar date {fetched_at!r}")


def validate_payload(payload: Any, measured_dataset: dict[str, Any] | None = None) -> list[str]:
    """Validate Dec 2026 model spec JSON structure, provenance, fail-closed nulls, and ban list."""
    errors: list[str] = []
    if not isinstance(payload, dict):
        return ["root payload must be a JSON object"]

    # Ban-list scan across serialized payload
    raw_serialized = json.dumps(payload, ensure_ascii=False)
    for rule_id, pat in BAN_PATTERNS:
        if pat.search(raw_serialized):
            errors.append(f"{rule_id}: prohibited content detected in model specs payload")

    for req_key in ("schema_version", "dataset_id", "updated_at", "unmeasured_display_label", "entries"):
        if req_key not in payload:
            errors.append(f"root missing required key {req_key!r}")

    if payload.get("unmeasured_display_label") != UNMEASURED_LABEL:
        errors.append(f"root unmeasured_display_label must be {UNMEASURED_LABEL!r}")

    entries = payload.get("entries")
    if not isinstance(entries, list) or not entries:
        errors.append("root entries must be a non-empty list")
        return errors

    measured_record_ids: set[str] = set()
    if isinstance(measured_dataset, dict):
        for rec in measured_dataset.get("records", []):
            if isinstance(rec, dict) and rec.get("data_class") == "empirical_measured" and rec.get("record_id"):
                measured_record_ids.add(str(rec["record_id"]))

    seen_ids: set[str] = set()
    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"entries[{idx}]: must be an object")
            continue
        eid = str(entry.get("id") or f"index-{idx}")
        if eid in seen_ids:
            errors.append(f"{eid}: duplicate entry id")
        seen_ids.add(eid)

        entry_type = entry.get("entry_type")
        if entry_type not in ALLOWED_ENTRY_TYPES:
            errors.append(f"{eid}: invalid entry_type {entry_type!r}")

        if entry.get("commercial_compatible") is not True:
            errors.append(f"{eid}: commercial_compatible must be true (non-commercial entries are banned)")

        specs = entry.get("specs")
        if not isinstance(specs, dict):
            errors.append(f"{eid}: missing specs object")
            continue

        for field_name in REQUIRED_SPEC_FIELDS:
            if field_name not in specs:
                errors.append(f"{eid}.specs: missing required field {field_name!r}")
            else:
                _validate_provenance_field(eid, field_name, specs[field_name], errors)

        if entry_type == "speculative_decoding_note":
            if "speculative_decoding_note" not in specs:
                errors.append(f"{eid}.specs: speculative_decoding_note entry must include specs.speculative_decoding_note")
            else:
                _validate_provenance_field(eid, "speculative_decoding_note", specs["speculative_decoding_note"], errors)

        # License commercial compatibility check
        lic_val = specs.get("license", {}).get("value") if isinstance(specs.get("license"), dict) else None
        if lic_val not in ALLOWED_COMMERCIAL_LICENSES:
            errors.append(f"{eid}.specs.license.value: {lic_val!r} is not in allowed commercial licenses {sorted(ALLOWED_COMMERCIAL_LICENSES)}")

        # Active params cannot exceed total params
        tot = specs.get("total_params_b", {}).get("value") if isinstance(specs.get("total_params_b"), dict) else None
        act = specs.get("active_params_b", {}).get("value") if isinstance(specs.get("active_params_b"), dict) else None
        if isinstance(tot, (int, float)) and isinstance(act, (int, float)) and act > tot:
            errors.append(f"{eid}: active_params_b ({act}) cannot exceed total_params_b ({tot})")

        # Fail-closed hardware benchmark verification
        hw_benches = entry.get("hardware_benchmarks")
        if not isinstance(hw_benches, dict) or "m4_16gb" not in hw_benches:
            errors.append(f"{eid}: missing hardware_benchmarks.m4_16gb")
            continue

        m4 = hw_benches["m4_16gb"]
        if not isinstance(m4, dict):
            errors.append(f"{eid}.hardware_benchmarks.m4_16gb: must be an object")
            continue

        status = m4.get("measurement_status")
        if status == "unmeasured":
            if m4.get("display_label") != UNMEASURED_LABEL:
                errors.append(f"{eid}: unmeasured display_label must be exactly {UNMEASURED_LABEL!r}")
            for bf in BENCHMARK_NULLABLE_FIELDS:
                if bf not in m4:
                    errors.append(f"{eid}.hardware_benchmarks.m4_16gb: missing key {bf!r}")
                elif m4[bf] is not None:
                    errors.append(
                        f"{eid}.hardware_benchmarks.m4_16gb.{bf}: FAIL-CLOSED violation — "
                        f"unmeasured benchmark field backfilled with {m4[bf]!r} (must be null)"
                    )
            if m4.get("measured_record_id") is not None:
                errors.append(f"{eid}: unmeasured entry must have measured_record_id=null")
        elif status == "measured":
            rec_id = m4.get("measured_record_id")
            if not isinstance(rec_id, str) or rec_id not in measured_record_ids:
                errors.append(
                    f"{eid}: FAIL-CLOSED violation — measurement_status='measured' requires a valid "
                    f"empirical_measured record_id in siliconbench-measured-v1.json (got {rec_id!r})"
                )
        else:
            errors.append(f"{eid}: invalid measurement_status {status!r} (expected 'unmeasured' or 'measured')")

    for req_id in REQUIRED_ENTRY_IDS:
        if req_id not in seen_ids:
            errors.append(f"missing required Dec 2026 entry id {req_id!r}")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate & sync Dec 2026 verified model spec DB.")
    parser.add_argument("--sync", action="store_true", help="Copy validated src JSON to public/data/ endpoint")
    parser.add_argument("--check", action="store_true", help="Verify src JSON and public/data/ byte-parity")
    args = parser.parse_args()

    if not SRC_PATH.is_file():
        print(f"FAIL: missing source file {SRC_PATH}", file=sys.stderr)
        return 1

    src_text = SRC_PATH.read_text(encoding="utf-8")
    payload = json.loads(src_text)
    measured = json.loads(MEASURED_V1_PATH.read_text(encoding="utf-8")) if MEASURED_V1_PATH.is_file() else None
    errors = validate_payload(payload, measured)
    if errors:
        print(f"FAIL: model spec validation failed ({len(errors)} error(s)):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    if args.sync:
        PUB_PATH.parent.mkdir(parents=True, exist_ok=True)
        PUB_PATH.write_text(src_text, encoding="utf-8")
        print(f"SYNCED: {PUB_PATH.relative_to(REPO_ROOT)} ({len(payload['entries'])} entries)")
        return 0

    if args.check or not args.sync:
        if not PUB_PATH.is_file():
            print(f"FAIL: missing public endpoint {PUB_PATH.relative_to(REPO_ROOT)} (run --sync)", file=sys.stderr)
            return 1
        pub_text = PUB_PATH.read_text(encoding="utf-8")
        if pub_text != src_text:
            print(
                f"FAIL: {PUB_PATH.relative_to(REPO_ROOT)} drifted from {SRC_PATH.relative_to(REPO_ROOT)} (run --sync)",
                file=sys.stderr,
            )
            return 1
        print(f"MODEL_SPECS_DEC2026: PASS entries={len(payload['entries'])} fail_closed_null=OK parity=OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
