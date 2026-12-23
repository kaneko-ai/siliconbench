#!/usr/bin/env python3
"""
M4 Mac mini (16GB) 64K長文脈・KV量子化・スワップ崖・発熱データ受け入れパイプライン。

ローカル Mac が出力した `m4_sweep_raw.jsonl`（または集計 CSV）を入力に取り、
1. スキーマ・数値境界検証およびマルチラン集計（スワップ崖 onset 自動判定）
2. Fail-Closed OPSEC 検査（ローカルパス・シリアル/UUID・MAC・メール・秘密鍵・禁則語）
3. サイト掲載用 JSON（`src/data/m4-16gb-swap-cliff-v1.json` 形式）と比較記事用 Markdown 表生成
を決定論的に実行する（Python 3.10+ 標準ライブラリのみ・外部依存ゼロ）。

終了コード:
  0: 正常終了（または --check 一致）
  1: スキーマエラー・入力エラー・本番ディレクトリ保護違反・--check 不一致
  2: OPSEC 違反（Fail-Closed。生データは一切出力せずルールID・行番号・SHA256先頭8文字のみ通知）
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import re
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any

SITE_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev"
DATASET_ID = "siliconbench-m4-16gb-swap-cliff-v1"
DATASET_VERSION = "1.0.0"
HARDWARE_ID = "m4-16gb"
HARDWARE_NAME = "Apple M4 Mac mini (16GB Unified Memory)"
METAL_CEILING_GIB = 12.42
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"

ALLOWED_KV_QUANTS = frozenset({"FP16", "BF16", "Q8_0", "Q4_0", "Q4_1", "Q5_0", "Q5_1", "IQ4_NL"})
THERMAL_ORDER = {"nominal": 0, "unknown": 1, "moderate": 2, "heavy": 3, "trapping": 4}
SYNTHETIC_MARKERS = ("synthetic", "mock", "dummy", "placeholder", "fake_fixture")

SWAP_CLIFF_MB_THRESHOLD = 512.0
SWAP_CLIFF_DROP_PCT_THRESHOLD = -35.0
TIGHT_SWAP_MB_THRESHOLD = 64.0
TIGHT_FOOTPRINT_GB_THRESHOLD = 11.5

FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "model_name": ("model_name", "model", "model_id"),
    "model_quant": ("model_quant", "quantization", "weight_quant", "quant"),
    "file_size_gib": ("file_size_gib", "weight_gib", "model_size_gib", "size_gib", "model_size_gb"),
    "runtime": ("runtime", "engine", "backend"),
    "os_version": ("os_version", "macos_version"),
    "measured_date": ("measured_date", "date"),
    "timestamp": ("timestamp", "ts", "timestamp_utc"),
    "context_tokens": ("context_tokens", "ctx", "n_ctx", "context_length", "ctx_len"),
    "kv_cache_quant": ("kv_cache_quant", "kv_quant", "cache_type_k", "kv_type", "kv_k"),
    "decode_tok_s": ("decode_tok_s", "tg_tok_s", "eval_tok_s", "decode_tps"),
    "prefill_tok_s": ("prefill_tok_s", "pp_tok_s", "prompt_tok_s"),
    "ttft_ms": ("ttft_ms", "first_token_ms"),
    "ttft_s": ("ttft_s",),
    "swap_used_mb": ("swap_used_mb", "swap_mb", "vm_swap_used_mb", "peak_swap_mb"),
    "swap_delta_mb": ("swap_delta_mb", "swap_used_delta_mb"),
    "physical_footprint_gb": ("physical_footprint_gb", "footprint_gb", "phys_footprint_gb", "peak_memory_gb"),
    "dirty_malloc_mb": ("dirty_malloc_mb", "dirty_malloc_large_heap_mb"),
    "thermal_warnings": ("thermal_warnings", "pmset_thermal_warnings", "thermal_throttle_events", "pmset_therm_warn"),
    "thermal_state": ("thermal_state", "thermal_pressure", "pmset_state"),
    "oom_errors": ("oom_errors", "errors", "oom_count"),
    "rounds": ("rounds", "runs", "samples"),
    "data_class": ("data_class",),
    "synthetic_test": ("synthetic_test", "is_mock"),
}


def _ascii(codes: tuple[int, ...]) -> str:
    return bytes(codes).decode("ascii")


_PREFIX_MAC = _ascii((47, 85, 115, 101, 114, 115, 47))
_PREFIX_LINUX = _ascii((47, 104, 111, 109, 101, 47))
_PREFIX_WIN = _ascii((92, 85, 115, 101, 114, 115, 92))
_PREFIX_MAC_TMP = _ascii((47, 112, 114, 105, 118, 97, 116, 101, 47, 118, 97, 114, 47, 102, 111, 108, 100, 101, 114, 115, 47))

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@(?!example\.(?:com|org|net)\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
_HW_KEY_RE = re.compile(
    r"\b(?:serial_number|hardware_uuid|ioplatformserialnumber|ioplatformuuid)\b",
    re.IGNORECASE,
)
_UUID_RE = re.compile(r"\b[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}\b")
_MAC_ADDR_RE = re.compile(r"\b(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\b")
_SECRET_RES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("OPSEC_SECRET_API_SK", re.compile(r"\bsk-(?:ant-|proj-|live-)?[A-Za-z0-9_-]{20,}\b")),
    ("OPSEC_SECRET_GH", re.compile(r"\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,}|gho_[A-Za-z0-9]{30,})\b")),
    ("OPSEC_SECRET_AWS", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("OPSEC_SECRET_PEM", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----")),
)


class SchemaValidationError(ValueError):
    """入力スキーマまたは数値境界チェック違反。"""


class OpsecViolationError(RuntimeError):
    """OPSEC 違反（Fail-Closed）。"""

    def __init__(self, findings: list[dict[str, Any]]) -> None:
        self.findings = findings
        super().__init__(f"OPSEC_FAIL_CLOSED: {len(findings)} violation(s) detected")


def _sha8(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8", errors="replace")).hexdigest()[:8]


def _load_forbidden_brand_terms() -> tuple[tuple[str, ...], tuple[re.Pattern[str], ...]]:
    repo_scripts = Path(__file__).resolve().parent
    substrings: list[str] = []
    word_patterns: list[re.Pattern[str]] = []
    if str(repo_scripts) not in sys.path:
        sys.path.insert(0, str(repo_scripts))
    try:
        import seo_audit  # type: ignore

        substrings.extend(str(x) for x in seo_audit.FORBIDDEN_SUBSTRINGS if x)
        word_patterns.extend(seo_audit.FORBIDDEN_WORD_PATTERNS)
    except Exception:
        env_raw = os.environ.get("OPSEC_BLOCKLIST", "").strip()
        if env_raw:
            substrings.extend(x.strip() for x in re.split(r"[,\n;]+", env_raw) if x.strip())

    env_extra = os.environ.get("OPSEC_BLOCKLIST", "").strip()
    if env_extra:
        for tok in re.split(r"[,\n;]+", env_extra):
            clean = tok.strip()
            if clean and clean not in substrings:
                substrings.append(clean)
    return (tuple(substrings), tuple(word_patterns))


def scan_text_for_opsec(
    text: str,
    source_label: str,
    forbidden_substrings: tuple[str, ...],
    forbidden_patterns: tuple[re.Pattern[str], ...],
) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for lineno, line in enumerate(text.splitlines(), start=1):
        if any(p in line for p in (_PREFIX_MAC, _PREFIX_LINUX, _PREFIX_WIN, _PREFIX_MAC_TMP)):
            findings.append({"rule_id": "OPSEC_LOCAL_PATH", "source": source_label, "line": lineno, "sha256_8": _sha8(f"path:{lineno}")})
        if _EMAIL_RE.search(line):
            findings.append({"rule_id": "OPSEC_PERSONAL_EMAIL", "source": source_label, "line": lineno, "sha256_8": _sha8(f"email:{lineno}")})
        if _HW_KEY_RE.search(line):
            findings.append({"rule_id": "OPSEC_HW_IDENTIFIER_FIELD", "source": source_label, "line": lineno, "sha256_8": _sha8(f"hwkey:{lineno}")})
        if _UUID_RE.search(line):
            findings.append({"rule_id": "OPSEC_HW_UUID", "source": source_label, "line": lineno, "sha256_8": _sha8(f"uuid:{lineno}")})
        if _MAC_ADDR_RE.search(line):
            findings.append({"rule_id": "OPSEC_MAC_ADDRESS", "source": source_label, "line": lineno, "sha256_8": _sha8(f"mac:{lineno}")})
        for rule_id, pat in _SECRET_RES:
            m = pat.search(line)
            if m:
                findings.append({"rule_id": rule_id, "source": source_label, "line": lineno, "sha256_8": _sha8(m.group(0))})
        low = line.lower()
        for tok in forbidden_substrings:
            tok_low = tok.lower()
            if tok_low and tok_low in low:
                findings.append({"rule_id": "OPSEC_FORBIDDEN_TERM", "source": source_label, "line": lineno, "sha256_8": _sha8(tok_low)})
        for pat in forbidden_patterns:
            if pat.search(line):
                findings.append({"rule_id": "OPSEC_FORBIDDEN_PATTERN", "source": source_label, "line": lineno, "sha256_8": _sha8(pat.pattern)})
    return findings


def _pick(row: dict[str, Any], canonical: str) -> Any:
    for key in FIELD_ALIASES[canonical]:
        if key in row and row[key] is not None and str(row[key]).strip() != "":
            return row[key]
    return None


def _parse_float(value: Any, field: str, *, allow_none: bool = False, min_value: float | None = None) -> float | None:
    if value is None or str(value).strip() == "":
        if allow_none:
            return None
        raise SchemaValidationError(f"Missing required numeric field: {field}")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise SchemaValidationError(f"Invalid float for {field}: {value!r}") from exc
    if not math.isfinite(parsed):
        raise SchemaValidationError(f"Non-finite value for {field}: {value!r}")
    if min_value is not None and parsed < min_value:
        raise SchemaValidationError(f"Value out of range for {field}: {parsed} < {min_value}")
    return parsed


def _parse_int(value: Any, field: str, *, default: int | None = None, min_value: int | None = None, max_value: int | None = None) -> int:
    if value is None or str(value).strip() == "":
        if default is not None:
            return default
        raise SchemaValidationError(f"Missing required integer field: {field}")
    try:
        if isinstance(value, bool):
            raise ValueError("bool is not int")
        fval = float(value)
        if not math.isfinite(fval) or not fval.is_integer():
            raise ValueError("non-integer")
        parsed = int(fval)
    except (TypeError, ValueError) as exc:
        raise SchemaValidationError(f"Invalid integer for {field}: {value!r}") from exc
    if min_value is not None and parsed < min_value:
        raise SchemaValidationError(f"Value out of range for {field}: {parsed} < {min_value}")
    if max_value is not None and parsed > max_value:
        raise SchemaValidationError(f"Value out of range for {field}: {parsed} > {max_value}")
    return parsed


def _parse_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if value is None:
        return False
    return str(value).strip().lower() in {"1", "true", "yes", "y"}


def _is_synthetic_row(row: dict[str, Any]) -> bool:
    if _parse_bool(_pick(row, "synthetic_test")):
        return True
    for k in ("model_name", "runtime", "notes", "notes_en", "notes_ja"):
        v = str(row.get(k) or "").lower()
        if any(m in v for m in SYNTHETIC_MARKERS):
            return True
    return False


def _normalize_row(row: dict[str, Any], allow_synthetic: bool, row_label: str) -> tuple[dict[str, Any], bool]:
    is_synth = _is_synthetic_row(row)
    if is_synth and not allow_synthetic:
        raise SchemaValidationError(f"{row_label}: synthetic/mock marker rejected without --allow-synthetic-test")

    data_class = _pick(row, "data_class")
    if data_class is not None and str(data_class).strip() != "empirical_measured":
        raise SchemaValidationError(f"{row_label}: data_class must be 'empirical_measured', got {data_class!r}")

    model_name = _pick(row, "model_name")
    model_quant = _pick(row, "model_quant")
    if model_name and not model_quant and (
        str(row.get("schema_version") or "").strip() == "m4_sweep_v1" or row.get("model_filename")
    ):
        m_quant = re.fullmatch(
            r"(.+?)-(q\d_[01](?:_[kmsl])?|iq\d_[a-z]+|fp16|bf16|f16)",
            str(model_name).strip(),
            re.IGNORECASE,
        )
        if m_quant:
            model_name = m_quant.group(1)
            model_quant = m_quant.group(2).upper()
    if not model_name or not model_quant:
        raise SchemaValidationError(f"{row_label}: model_name and model_quant are required")

    file_size_gib = _parse_float(_pick(row, "file_size_gib"), f"{row_label}.file_size_gib", min_value=0.0)
    assert file_size_gib is not None

    ctx = _parse_int(_pick(row, "context_tokens"), f"{row_label}.context_tokens", min_value=512, max_value=262144)

    kv_raw = _pick(row, "kv_cache_quant")
    if not kv_raw:
        raise SchemaValidationError(f"{row_label}: kv_cache_quant is required")
    kv_quant = str(kv_raw).strip().upper()
    if kv_quant == "F16":
        kv_quant = "FP16"
    if kv_quant not in ALLOWED_KV_QUANTS:
        raise SchemaValidationError(f"{row_label}: unsupported kv_cache_quant {kv_quant!r}")

    oom_errors = _parse_int(_pick(row, "oom_errors"), f"{row_label}.oom_errors", default=0, min_value=0)
    row_status = str(row.get("status") or "").strip().upper()
    if row_status in {"SWAP_CLIFF_ABORTED", "OOM", "OOM_ABORTED"}:
        oom_errors = max(oom_errors, 1)

    raw_decode = _pick(row, "decode_tok_s")
    if raw_decode is None and oom_errors > 0:
        decode_tok_s = 0.0
    else:
        decode_tok_s = _parse_float(raw_decode, f"{row_label}.decode_tok_s", min_value=0.0)
    assert decode_tok_s is not None
    if decode_tok_s <= 0.0 and oom_errors == 0:
        raise SchemaValidationError(f"{row_label}: decode_tok_s must be > 0 when oom_errors == 0")

    prefill_tok_s = _parse_float(_pick(row, "prefill_tok_s"), f"{row_label}.prefill_tok_s", allow_none=True, min_value=0.0)
    ttft_ms = _parse_float(_pick(row, "ttft_ms"), f"{row_label}.ttft_ms", allow_none=True, min_value=0.0)
    if ttft_ms is None:
        ttft_s = _parse_float(_pick(row, "ttft_s"), f"{row_label}.ttft_s", allow_none=True, min_value=0.0)
        if ttft_s is not None:
            ttft_ms = round(ttft_s * 1000.0, 2)
    if ttft_ms is None and prefill_tok_s is not None and prefill_tok_s > 0.0 and row.get("prompt_n") not in (None, ""):
        prompt_n = _parse_float(row.get("prompt_n"), f"{row_label}.prompt_n", allow_none=True, min_value=0.0)
        if prompt_n is not None and prompt_n > 0.0:
            ttft_ms = round((prompt_n / prefill_tok_s) * 1000.0, 2)

    swap_used_mb = _parse_float(_pick(row, "swap_used_mb"), f"{row_label}.swap_used_mb", min_value=0.0)
    assert swap_used_mb is not None
    swap_delta_mb = _parse_float(_pick(row, "swap_delta_mb"), f"{row_label}.swap_delta_mb", allow_none=True)
    footprint_gb = _parse_float(_pick(row, "physical_footprint_gb"), f"{row_label}.physical_footprint_gb", allow_none=True, min_value=0.0)
    if footprint_gb is None and row.get("peak_rss_mb") not in (None, ""):
        rss_mb = _parse_float(row.get("peak_rss_mb"), f"{row_label}.peak_rss_mb", allow_none=True, min_value=0.0)
        if rss_mb is not None and rss_mb > 0.0:
            footprint_gb = round(rss_mb / 1024.0, 3)
    dirty_malloc_mb = _parse_float(_pick(row, "dirty_malloc_mb"), f"{row_label}.dirty_malloc_mb", allow_none=True, min_value=0.0)
    thermal_warnings = _parse_int(_pick(row, "thermal_warnings"), f"{row_label}.thermal_warnings", default=0, min_value=0)
    rounds = _parse_int(_pick(row, "rounds"), f"{row_label}.rounds", default=1, min_value=1)

    t_state_raw = _pick(row, "thermal_state")
    if t_state_raw is None:
        if row.get("ns_thermal_state") not in (None, ""):
            ns_val = _parse_int(row.get("ns_thermal_state"), f"{row_label}.ns_thermal_state", min_value=0)
            thermal_state = {0: "nominal", 1: "nominal", 2: "moderate", 3: "heavy"}.get(ns_val, "unknown")
        else:
            thermal_state = "nominal" if thermal_warnings == 0 else "moderate"
    else:
        thermal_state = str(t_state_raw).strip().lower()
        if thermal_state not in THERMAL_ORDER:
            raise SchemaValidationError(f"{row_label}: invalid thermal_state {thermal_state!r}")

    runtime = str(_pick(row, "runtime") or "llama-server").strip()
    os_version = str(_pick(row, "os_version") or "macOS 27.2.1").strip()

    m_date_raw = _pick(row, "measured_date")
    ts_raw = _pick(row, "timestamp")
    if m_date_raw is not None:
        m_date = str(m_date_raw).strip()[:10]
    elif ts_raw is not None:
        m_date = str(ts_raw).strip()[:10]
    else:
        m_date = date.today().isoformat()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", m_date):
        raise SchemaValidationError(f"{row_label}: invalid measured_date {m_date!r}")

    return (
        {
            "model_name": str(model_name).strip(),
            "model_quant": str(model_quant).strip(),
            "file_size_gib": round(file_size_gib, 3),
            "runtime": runtime,
            "os_version": os_version,
            "measured_date": m_date,
            "context_tokens": ctx,
            "kv_cache_quant": kv_quant,
            "decode_tok_s": decode_tok_s,
            "prefill_tok_s": prefill_tok_s,
            "ttft_ms": ttft_ms,
            "swap_used_mb": swap_used_mb,
            "swap_delta_mb": swap_delta_mb,
            "physical_footprint_gb": footprint_gb,
            "dirty_malloc_mb": dirty_malloc_mb,
            "thermal_warnings": thermal_warnings,
            "thermal_state": thermal_state,
            "oom_errors": oom_errors,
            "rounds": rounds,
        },
        is_synth,
    )


def _p95(values: list[float]) -> float | None:
    if not values:
        return None
    s = sorted(values)
    idx = max(0, min(len(s) - 1, math.ceil(0.95 * len(s)) - 1))
    return round(s[idx], 3)


def _mean(values: list[float]) -> float | None:
    if not values:
        return None
    return round(sum(values) / len(values), 3)


def _slug_part(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def load_input_rows(input_paths: list[Path], allow_synthetic: bool) -> tuple[list[dict[str, Any]], bool]:
    forbidden_substrings, forbidden_patterns = _load_forbidden_brand_terms()
    opsec_findings: list[dict[str, Any]] = []
    normalized_rows: list[dict[str, Any]] = []
    saw_synthetic = False

    for inp in input_paths:
        if not inp.is_file():
            raise SchemaValidationError(f"Input file not found: {inp}")
        raw_text = inp.read_text(encoding="utf-8")
        opsec_findings.extend(scan_text_for_opsec(raw_text, inp.name, forbidden_substrings, forbidden_patterns))
        suffix = inp.suffix.lower()
        if suffix in {".jsonl", ".ndjson"}:
            for lineno, line in enumerate(raw_text.splitlines(), start=1):
                stripped = line.strip()
                if not stripped:
                    continue
                try:
                    obj = json.loads(stripped)
                except json.JSONDecodeError as exc:
                    raise SchemaValidationError(f"{inp.name}:{lineno}: invalid JSONL ({exc.msg})") from exc
                if not isinstance(obj, dict):
                    raise SchemaValidationError(f"{inp.name}:{lineno}: expected JSON object")
                norm, is_synth = _normalize_row(obj, allow_synthetic, f"{inp.name}:{lineno}")
                normalized_rows.append(norm)
                saw_synthetic = saw_synthetic or is_synth
        elif suffix == ".csv":
            reader = csv.DictReader(raw_text.splitlines())
            if not reader.fieldnames:
                raise SchemaValidationError(f"{inp.name}: CSV header missing")
            for lineno, row in enumerate(reader, start=2):
                if not any(v and str(v).strip() for v in row.values()):
                    continue
                norm, is_synth = _normalize_row(row, allow_synthetic, f"{inp.name}:{lineno}")
                normalized_rows.append(norm)
                saw_synthetic = saw_synthetic or is_synth
        else:
            raise SchemaValidationError(f"Unsupported input extension for {inp.name} (expected .jsonl, .ndjson, or .csv)")

    if opsec_findings:
        raise OpsecViolationError(opsec_findings)
    if not normalized_rows:
        raise SchemaValidationError("No benchmark records found in input files")
    return (normalized_rows, saw_synthetic)


def aggregate_records(rows: list[dict[str, Any]], saw_synthetic: bool) -> dict[str, Any]:
    grouped: dict[tuple[str, str, str, int, str], list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        key = (r["model_name"], r["model_quant"], r["kv_cache_quant"], r["context_tokens"], r["runtime"])
        grouped[key].append(r)

    records: list[dict[str, Any]] = []
    for (model_name, model_quant, kv_quant, ctx, runtime), items in sorted(grouped.items()):
        decode_vals = [float(x["decode_tok_s"]) for x in items]
        prefill_vals = [float(x["prefill_tok_s"]) for x in items if x["prefill_tok_s"] is not None]
        ttft_vals = [float(x["ttft_ms"]) for x in items if x["ttft_ms"] is not None]
        swap_vals = [float(x["swap_used_mb"]) for x in items]
        swap_delta_vals = [float(x["swap_delta_mb"]) for x in items if x["swap_delta_mb"] is not None]
        fp_vals = [float(x["physical_footprint_gb"]) for x in items if x["physical_footprint_gb"] is not None]
        dirty_vals = [float(x["dirty_malloc_mb"]) for x in items if x["dirty_malloc_mb"] is not None]
        worst_thermal = max((x["thermal_state"] for x in items), key=lambda s: THERMAL_ORDER[s])
        latest_date = max(x["measured_date"] for x in items)
        record_id = f"m4_16gb_{_slug_part(model_name)}_{_slug_part(model_quant)}_kv_{kv_quant.lower()}_{ctx}"

        records.append(
            {
                "record_id": record_id,
                "data_class": "synthetic_test_only" if saw_synthetic else "empirical_measured",
                "hardware_id": HARDWARE_ID,
                "hardware_name": HARDWARE_NAME,
                "os_version": items[-1]["os_version"],
                "runtime": runtime,
                "model_name": model_name,
                "model_quant": model_quant,
                "file_size_gib": round(max(float(x["file_size_gib"]) for x in items), 3),
                "kv_cache_quant": kv_quant,
                "context_tokens": ctx,
                "rounds": sum(int(x["rounds"]) for x in items),
                "decode_tok_s_mean": _mean(decode_vals),
                "decode_tok_s_p95": _p95(decode_vals),
                "prefill_tok_s_mean": _mean(prefill_vals),
                "ttft_ms_mean": _mean(ttft_vals),
                "ttft_ms_p95": _p95(ttft_vals),
                "swap_used_mb_max": round(max(swap_vals), 2),
                "swap_delta_mb_max": round(max(swap_delta_vals), 2) if swap_delta_vals else None,
                "physical_footprint_gb_max": round(max(fp_vals), 3) if fp_vals else None,
                "dirty_malloc_mb_max": round(max(dirty_vals), 2) if dirty_vals else None,
                "thermal_warnings": sum(int(x["thermal_warnings"]) for x in items),
                "thermal_state": worst_thermal,
                "oom_errors": sum(int(x["oom_errors"]) for x in items),
                "measured_date": latest_date,
                "decode_drop_pct_vs_min_ctx": 0.0,
                "regime": "in_ram_stable",
            }
        )

    by_series: dict[tuple[str, str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for rec in records:
        by_series[(rec["model_name"], rec["model_quant"], rec["kv_cache_quant"], rec["runtime"])].append(rec)

    series_summary: list[dict[str, Any]] = []
    for (model_name, model_quant, kv_quant, runtime), s_recs in sorted(by_series.items()):
        s_recs.sort(key=lambda r: r["context_tokens"])
        baseline_decode = s_recs[0]["decode_tok_s_mean"] or 0.0
        max_stable_ctx: int | None = None
        cliff_onset_ctx: int | None = None

        for rec in s_recs:
            cur_decode = rec["decode_tok_s_mean"] or 0.0
            drop_pct = ((cur_decode - baseline_decode) / baseline_decode * 100.0) if baseline_decode > 0 else 0.0
            rec["decode_drop_pct_vs_min_ctx"] = round(drop_pct, 2)

            fp_max = rec["physical_footprint_gb_max"] or 0.0
            eff_swap_mb = (
                max(0.0, rec["swap_delta_mb_max"])
                if rec["swap_delta_mb_max"] is not None
                else rec["swap_used_mb_max"]
            )
            if rec["oom_errors"] > 0:
                regime = "oom_abort"
            elif eff_swap_mb >= SWAP_CLIFF_MB_THRESHOLD or (drop_pct <= SWAP_CLIFF_DROP_PCT_THRESHOLD and eff_swap_mb > 0):
                regime = "swap_cliff"
            elif eff_swap_mb >= TIGHT_SWAP_MB_THRESHOLD or fp_max >= TIGHT_FOOTPRINT_GB_THRESHOLD:
                regime = "tight_near_ceiling"
            else:
                regime = "in_ram_stable"
            rec["regime"] = regime

            if regime == "in_ram_stable":
                max_stable_ctx = rec["context_tokens"]
            if cliff_onset_ctx is None and regime in {"swap_cliff", "oom_abort"}:
                cliff_onset_ctx = rec["context_tokens"]

        series_summary.append(
            {
                "model_name": model_name,
                "model_quant": model_quant,
                "kv_cache_quant": kv_quant,
                "runtime": runtime,
                "contexts_tested": [r["context_tokens"] for r in s_recs],
                "max_stable_context_tokens": max_stable_ctx,
                "swap_cliff_onset_context_tokens": cliff_onset_ctx,
                "total_rounds": sum(r["rounds"] for r in s_recs),
                "total_thermal_warnings": sum(r["thermal_warnings"] for r in s_recs),
                "total_oom_errors": sum(r["oom_errors"] for r in s_recs),
            }
        )

    published_at = max(r["measured_date"] for r in records)
    return {
        "dataset_id": DATASET_ID,
        "version": DATASET_VERSION,
        "data_class": "synthetic_test_only" if saw_synthetic else "empirical_measured",
        "contains_estimates": False,
        "license": LICENSE_URL,
        "hardware_id": HARDWARE_ID,
        "hardware_name": HARDWARE_NAME,
        "metal_working_set_ceiling_gib": METAL_CEILING_GIB,
        "canonical_url": f"{SITE_ORIGIN}/data/",
        "published_at": published_at,
        "record_count": len(records),
        "series_summary": series_summary,
        "records": records,
    }


def _fmt_opt(val: float | None, suffix: str = "") -> str:
    if val is None:
        return "N/A"
    return f"{val:.2f}{suffix}" if suffix == " GB" else f"{val:.1f}{suffix}"


def render_markdown(payload: dict[str, Any]) -> str:
    highlights = []
    for s in payload["series_summary"]:
        stable = f"{s['max_stable_context_tokens']} tok" if s["max_stable_context_tokens"] else "none"
        onset = f"{s['swap_cliff_onset_context_tokens']} tok" if s["swap_cliff_onset_context_tokens"] else "not reached"
        highlights.append(
            f"{s['model_name']} ({s['model_quant']}, KV={s['kv_cache_quant']}): stable up to {stable}, swap cliff onset={onset}"
        )
    verdict_en = (
        f"Measured M4 Mac mini (16GB, Metal ceiling {METAL_CEILING_GIB} GiB) long-context KV sweep ({payload['published_at']}): "
        + "; ".join(highlights)
        + "."
    )
    verdict_ja = (
        f"M4 Mac mini（16GB・実測Metal上限{METAL_CEILING_GIB} GiB）長文脈・KV量子化スイープ実測（{payload['published_at']}）: "
        + " / ".join(highlights)
        + "。"
    )

    lines = [
        f"# M4 Mac mini (16GB) 64K Long-Context & Swap-Cliff Sweep (`{payload['dataset_id']}`)",
        "",
        f"> **JA要点**: {verdict_ja}",
        ">",
        f"> **EN Summary**: {verdict_en}",
        "",
        f"- **Data Class**: `{payload['data_class']}` (`contains_estimates: false`)",
        f"- **Hardware**: {payload['hardware_name']} (Metal ceiling `{METAL_CEILING_GIB} GiB`)",
        f"- **License**: {payload['license']}",
        f"- **Record Count**: {payload['record_count']}",
        "",
        "| Model / Weight Quant | KV Cache | Context | Decode (tok/s) | Vs Min Ctx | Peak Footprint | Swap Used | pmset Thermal | Regime |",
        "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |",
    ]
    for r in payload["records"]:
        decode = f"{r['decode_tok_s_mean']:.2f}" if r["decode_tok_s_mean"] is not None else "0.00"
        drop = f"{r['decode_drop_pct_vs_min_ctx']:+.1f}%"
        fp = _fmt_opt(r["physical_footprint_gb_max"], " GB")
        swap = f"{r['swap_used_mb_max']:.1f} MB"
        therm = f"{r['thermal_warnings']} ({r['thermal_state']})"
        lines.append(
            f"| `{r['model_name']} {r['model_quant']}` | `{r['kv_cache_quant']}` | {r['context_tokens']} | "
            f"{decode} | {drop} | {fp} | {swap} | {therm} | `{r['regime']}` |"
        )
    lines.append("")
    return "\n".join(lines)


def _is_inside(path: Path, parent: Path) -> bool:
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def main(argv: list[str] | None = None) -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Validate, OPSEC-gate, and convert M4 16GB 64K swap-cliff sweep logs.")
    parser.add_argument("--input", nargs="+", type=Path, required=True, help="Input .jsonl/.ndjson/.csv sweep file(s)")
    parser.add_argument(
        "--out-json",
        type=Path,
        default=repo_root / "src" / "data" / "m4-16gb-swap-cliff-v1.json",
        help="Output site JSON path",
    )
    parser.add_argument(
        "--out-md",
        type=Path,
        default=repo_root / "reports" / "m4-16gb-swap-cliff-table.md",
        help="Output Markdown comparison table path",
    )
    parser.add_argument("--check", action="store_true", help="Verify outputs match deterministically without writing")
    parser.add_argument("--dry-run", action="store_true", help="Run OPSEC and schema validation without writing outputs")
    parser.add_argument(
        "--allow-synthetic-test",
        action="store_true",
        help="Permit synthetic/mock fixture rows ONLY when outputs resolve outside src/ and public/",
    )
    args = parser.parse_args(argv)

    try:
        rows, saw_synthetic = load_input_rows(args.input, args.allow_synthetic_test)
        out_json = args.out_json.resolve()
        out_md = args.out_md.resolve()
        if saw_synthetic and (
            _is_inside(out_json, repo_root / "src")
            or _is_inside(out_json, repo_root / "public")
            or _is_inside(out_md, repo_root / "src")
            or _is_inside(out_md, repo_root / "public")
        ):
            raise SchemaValidationError("Refusing to write synthetic/mock data inside src/ or public/")

        payload = aggregate_records(rows, saw_synthetic)
        json_text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        md_text = render_markdown(payload)

        forbidden_substrings, forbidden_patterns = _load_forbidden_brand_terms()
        out_findings = scan_text_for_opsec(json_text, "out-json", forbidden_substrings, forbidden_patterns)
        out_findings.extend(scan_text_for_opsec(md_text, "out-md", forbidden_substrings, forbidden_patterns))
        if out_findings:
            raise OpsecViolationError(out_findings)

        if args.dry_run:
            print(
                f"OK (dry-run): records={payload['record_count']} series={len(payload['series_summary'])} "
                f"data_class={payload['data_class']} opsec_violations=0"
            )
            return 0

        if args.check:
            ok_json = out_json.is_file() and out_json.read_text(encoding="utf-8") == json_text
            ok_md = out_md.is_file() and out_md.read_text(encoding="utf-8") == md_text
            if not (ok_json and ok_md):
                print("ERROR: output files missing or out of date with input sweep", file=sys.stderr)
                return 1
            print(f"OK (check): records={payload['record_count']} series={len(payload['series_summary'])} opsec_violations=0")
            return 0

        out_json.parent.mkdir(parents=True, exist_ok=True)
        out_md.parent.mkdir(parents=True, exist_ok=True)
        out_json.write_text(json_text, encoding="utf-8")
        out_md.write_text(md_text, encoding="utf-8")
        print(
            f"INGESTED: records={payload['record_count']} series={len(payload['series_summary'])} "
            f"data_class={payload['data_class']} opsec_violations=0"
        )
        return 0
    except OpsecViolationError as exc:
        print(f"OPSEC_FAIL_CLOSED: count={len(exc.findings)}", file=sys.stderr)
        for item in exc.findings[:20]:
            print(f"  [FAIL] {item['rule_id']} {item['source']}:{item['line']} ({item['sha256_8']})", file=sys.stderr)
        return 2
    except SchemaValidationError as exc:
        print(f"SCHEMA_ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
