#!/usr/bin/env python3
"""
SiliconBench 一次実測ベンチマークデータセット（v1）生成・検証スクリプト。

M4 Mac mini (16GB) で実際に計測された数値のみ（data_class = "empirical_measured"）を
単一真実源として保持し、機械可読な JSON / CSV ファイルを生成・同期検証する。
数式ベースの理論推算値は一切含めない。
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from pathlib import Path
from typing import Any

SITE_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev"

MEASURED_RECORDS: list[dict[str, Any]] = [
    {
        "record_id": "m4_16gb_metal_working_set",
        "data_class": "empirical_measured",
        "category": "memory_ceiling",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "Metal API (MTLCreateSystemDefaultDevice)",
        "model_name": "N/A (System Metal Ceiling)",
        "quantization": "N/A",
        "file_size_gib": 0.0,
        "context_tokens": 0,
        "metric_name": "metal_recommended_max_working_set_gib",
        "metric_value": 12.42,
        "unit": "GiB",
        "baseline_value": 16.0,
        "delta_pct": -22.38,
        "rounds": 1,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-11-28",
        "notes_ja": "16GBユニファイドメモリ機においてmacOS MetalがGPUへ割り当てる推奨上限実測値",
        "notes_en": "Measured Metal recommendedMaxWorkingSetSize on 16GB M4 Mac mini",
    },
    {
        "record_id": "m4_16gb_bonsai27b_opt_decode",
        "data_class": "empirical_measured",
        "category": "inference_optimization",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server (--cache-ram 0 --no-webui --no-slots --spec-type draft-mtp -c 12288)",
        "model_name": "Ternary-Bonsai-2.5-27B-Q2_0-mtp",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 12288,
        "metric_name": "medium_long_decode_tok_s",
        "metric_value": 16.21,
        "unit": "tok/s",
        "baseline_value": 10.30,
        "delta_pct": 57.38,
        "rounds": 5,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-11-28",
        "notes_ja": "MTP有効・RAMキャッシュ無効化による中長文Decode速度（temperature=0.0, seed=42）",
        "notes_en": "Optimized medium/long decode throughput with draft-mtp and --cache-ram 0 (temp=0.0, seed=42)",
    },
    {
        "record_id": "m4_16gb_bonsai27b_opt_heap",
        "data_class": "empirical_measured",
        "category": "memory_footprint",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server (--cache-ram 0 --no-webui --no-slots --spec-type draft-mtp -c 12288)",
        "model_name": "Ternary-Bonsai-2.5-27B-Q2_0-mtp",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 12288,
        "metric_name": "dirty_malloc_large_heap_mb",
        "metric_value": 236.0,
        "unit": "MB",
        "baseline_value": 2374.0,
        "delta_pct": -90.06,
        "rounds": 5,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-11-28",
        "notes_ja": "--cache-ram 0等によるDirty Malloc Largeヒープ削減実測値（2374 MB -> 236 MB）",
        "notes_en": "Dirty Malloc Large heap reduction from 2374 MB baseline to 236 MB",
    },
    {
        "record_id": "m4_16gb_bonsai27b_opt_footprint",
        "data_class": "empirical_measured",
        "category": "memory_footprint",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server (--cache-ram 0 --no-webui --no-slots --spec-type draft-mtp -c 12288)",
        "model_name": "Ternary-Bonsai-2.5-27B-Q2_0-mtp",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 12288,
        "metric_name": "physical_footprint_gb",
        "metric_value": 0.897,
        "unit": "GB",
        "baseline_value": 2.840,
        "delta_pct": -68.42,
        "rounds": 5,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-11-28",
        "notes_ja": "vmmap計測によるプロセス物理フットプリント削減実測値（2.840 GB -> 0.897 GB）",
        "notes_en": "Process physical footprint reduction measured via vmmap (2.840 GB -> 0.897 GB)",
    },
    {
        "record_id": "m4_16gb_bonsai27b_opt_swap_delta",
        "data_class": "empirical_measured",
        "category": "memory_footprint",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server (--cache-ram 0 --no-webui --no-slots --spec-type draft-mtp -c 12288)",
        "model_name": "Ternary-Bonsai-2.5-27B-Q2_0-mtp",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 12288,
        "metric_name": "swap_used_delta_mb",
        "metric_value": -122.8,
        "unit": "MB",
        "baseline_value": 2621.2,
        "delta_pct": -104.68,
        "rounds": 5,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-11-28",
        "notes_ja": "最適化前後でのSwap増減量（+2621.2 MB増 -> -122.8 MB純減）",
        "notes_en": "Swap usage delta compared against unoptimized +2621.2 MB growth baseline",
    },
    {
        "record_id": "m4_16gb_bonsai27b_opt_determinism",
        "data_class": "empirical_measured",
        "category": "quality_determinism",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server (temperature=0.0, seed=42, q_ok=True)",
        "model_name": "Ternary-Bonsai-2.5-27B-Q2_0-mtp",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 12288,
        "metric_name": "deterministic_output_match_ratio",
        "metric_value": 1.0,
        "unit": "ratio",
        "baseline_value": 1.0,
        "delta_pct": 0.0,
        "rounds": 5,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-11-28",
        "notes_ja": "JSON妥当性(q_ok=True)および日本語出力のベースライン一致率1.0を維持",
        "notes_en": "Exact output equivalence (1.0 ratio) and valid JSON (q_ok=True) under temp=0.0, seed=42",
    },
    {
        "record_id": "m4_16gb_endurance_1k_decode",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server 127.0.0.1:8080 (cache_prompt=False, max_tokens=256)",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 1106,
        "metric_name": "endurance_1k_mean_decode_tok_s",
        "metric_value": 17.67,
        "unit": "tok/s",
        "baseline_value": 17.40,
        "delta_pct": 0.70,
        "rounds": 50,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "1Kコンテキスト帯(平均1105.5 tok)50ラウンド連続Decode平均（序盤25% 17.40 -> 終盤25% 17.52, Drift +0.70%）",
        "notes_en": "50-round 1K tier (avg 1105.5 prompt tok) mean decode 17.67 tok/s (early 17.40 vs late 17.52, +0.70% drift)",
    },
    {
        "record_id": "m4_16gb_endurance_1k_ttft_mean",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server 127.0.0.1:8080 (cache_prompt=False, max_tokens=256)",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 1106,
        "metric_name": "endurance_1k_mean_ttft_s",
        "metric_value": 19.213,
        "unit": "s",
        "baseline_value": 20.231,
        "delta_pct": 0.0,
        "rounds": 50,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "1Kコンテキスト帯50ラウンドの平均TTFT 19.213秒（baseline列にP95 20.231秒を参考併記）",
        "notes_en": "50-round 1K tier mean TTFT 19.213s (P95 TTFT 20.231s recorded in baseline_value column)",
    },
    {
        "record_id": "m4_16gb_endurance_4k_decode",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server 127.0.0.1:8080 (cache_prompt=False, max_tokens=256)",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 4753,
        "metric_name": "endurance_4k_mean_decode_tok_s",
        "metric_value": 16.14,
        "unit": "tok/s",
        "baseline_value": 15.95,
        "delta_pct": 1.65,
        "rounds": 50,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "4Kコンテキスト帯(平均4753.4 tok)50ラウンド連続Decode平均（序盤25% 15.95 -> 終盤25% 16.21, Drift +1.65%）",
        "notes_en": "50-round 4K tier (avg 4753.4 prompt tok) mean decode 16.14 tok/s (early 15.95 vs late 16.21, +1.65% drift)",
    },
    {
        "record_id": "m4_16gb_endurance_4k_ttft_mean",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server 127.0.0.1:8080 (cache_prompt=False, max_tokens=256)",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 4753,
        "metric_name": "endurance_4k_mean_ttft_s",
        "metric_value": 82.271,
        "unit": "s",
        "baseline_value": 86.465,
        "delta_pct": 0.0,
        "rounds": 50,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "4Kコンテキスト帯50ラウンドの平均TTFT 82.271秒（baseline列にP95 86.465秒を参考併記）",
        "notes_en": "50-round 4K tier mean TTFT 82.271s (P95 TTFT 86.465s recorded in baseline_value column)",
    },
    {
        "record_id": "m4_16gb_endurance_8k_decode",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server 127.0.0.1:8080 (cache_prompt=False, max_tokens=256)",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 9529,
        "metric_name": "endurance_8k_mean_decode_tok_s",
        "metric_value": 15.11,
        "unit": "tok/s",
        "baseline_value": 14.88,
        "delta_pct": 1.12,
        "rounds": 50,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "8Kコンテキスト帯(平均9529.2 tok)50ラウンド連続Decode平均（序盤25% 14.88 -> 終盤25% 15.05, Drift +1.12%）",
        "notes_en": "50-round 8K tier (avg 9529.2 prompt tok) mean decode 15.11 tok/s (early 14.88 vs late 15.05, +1.12% drift)",
    },
    {
        "record_id": "m4_16gb_endurance_8k_ttft_mean",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "llama-server 127.0.0.1:8080 (cache_prompt=False, max_tokens=256)",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 9529,
        "metric_name": "endurance_8k_mean_ttft_s",
        "metric_value": 168.857,
        "unit": "s",
        "baseline_value": 177.210,
        "delta_pct": 0.0,
        "rounds": 50,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "8Kコンテキスト帯50ラウンドの平均TTFT 168.857秒（baseline列にP95 177.210秒を参考併記）",
        "notes_en": "50-round 8K tier mean TTFT 168.857s (P95 TTFT 177.210s recorded in baseline_value column)",
    },
    {
        "record_id": "m4_16gb_endurance_total_thermal_warnings",
        "data_class": "empirical_measured",
        "category": "endurance_4h",
        "hardware_id": "m4-16gb",
        "hardware_name": "Apple M4 Mac mini (16GB Unified Memory)",
        "os_version": "macOS 27.2.1",
        "runtime": "pmset -g thermlog / vm_stat / sysctl vm.swapusage",
        "model_name": "bonsai-2.5-27b",
        "quantization": "Q2_0-mtp",
        "file_size_gib": 7.37,
        "context_tokens": 9529,
        "metric_name": "endurance_150_rounds_thermal_warnings",
        "metric_value": 0,
        "unit": "count",
        "baseline_value": 0,
        "delta_pct": 0.0,
        "rounds": 150,
        "errors": 0,
        "thermal_warnings": 0,
        "measured_date": "2026-12-01",
        "notes_ja": "150ラウンド連続負荷（エラー0件・pmset熱警告0件・Swap推移 -2808.74 MB・pageouts +19504）",
        "notes_en": "150 continuous rounds completed with 0 errors, 0 pmset thermal warnings, -2808.74 MB swap delta, +19504 pageouts",
    },
]

CSV_FIELDS = [
    "record_id",
    "data_class",
    "category",
    "hardware_id",
    "hardware_name",
    "os_version",
    "runtime",
    "model_name",
    "quantization",
    "file_size_gib",
    "context_tokens",
    "metric_name",
    "metric_value",
    "unit",
    "baseline_value",
    "delta_pct",
    "rounds",
    "errors",
    "thermal_warnings",
    "measured_date",
    "notes_ja",
    "notes_en",
]


def build_json_payload() -> dict[str, Any]:
    """一次実測 JSON データセット全体を構築する。"""
    return {
        "dataset_id": "siliconbench-measured-v1",
        "version": "1.0.0",
        "published_at": "2026-12-02",
        "publisher": {
            "name": "SiliconBench",
            "url": f"{SITE_ORIGIN}/",
            "publishing_principles": f"{SITE_ORIGIN}/about/",
        },
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "license_name": "CC-BY-4.0",
        "canonical_url": f"{SITE_ORIGIN}/data/siliconbench-measured-v1.json",
        "csv_url": f"{SITE_ORIGIN}/data/siliconbench-measured-v1.csv",
        "spec_urls": {
            "ja": f"{SITE_ORIGIN}/data/",
            "en": f"{SITE_ORIGIN}/en/data/",
        },
        "methodology": (
            "All values in this file are empirical primary measurements captured on a physical "
            "Apple M4 Mac mini (16GB unified memory, macOS 27.2.1). Formula-based theoretical projections "
            "for other RAM tiers (24GB/32GB/48GB/64GB/128GB) or unmeasured chips are strictly excluded."
        ),
        "strict_separation_policy": {
            "contains_estimates": False,
            "allowed_data_classes": ["empirical_measured"],
            "measured_hardware": ["m4-16gb"],
        },
        "record_count": len(MEASURED_RECORDS),
        "records": MEASURED_RECORDS,
    }


def render_json_text() -> str:
    """整形済み JSON 文字列を返す。"""
    return json.dumps(build_json_payload(), ensure_ascii=False, indent=2) + "\n"


def render_csv_text() -> str:
    """JSON レコードと 100% 一致する CSV 文字列（LF 改行）を返す。"""
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=CSV_FIELDS, lineterminator="\n")
    writer.writeheader()
    for row in MEASURED_RECORDS:
        writer.writerow({k: row[k] for k in CSV_FIELDS})
    return buf.getvalue()


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="SiliconBench 一次実測 JSON/CSV 生成・同期チェック")
    parser.add_argument("--out-dir", type=Path, default=repo_root / "public" / "data")
    parser.add_argument("--check", action="store_true", help="書き出さずに既存ファイルとの一致を検証する")
    args = parser.parse_args()

    out_dir: Path = args.out_dir.resolve()
    json_path = out_dir / "siliconbench-measured-v1.json"
    csv_path = out_dir / "siliconbench-measured-v1.csv"

    expected_json = render_json_text()
    expected_csv = render_csv_text()

    if args.check:
        errors: list[str] = []
        if not json_path.is_file():
            errors.append(f"JSON が存在しません: {json_path}")
        elif json_path.read_text(encoding="utf-8") != expected_json:
            errors.append(f"JSON の内容が定義と一致しません: {json_path}")

        if not csv_path.is_file():
            errors.append(f"CSV が存在しません: {csv_path}")
        elif csv_path.read_text(encoding="utf-8") != expected_csv:
            errors.append(f"CSV の内容が定義と一致しません: {csv_path}")

        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(f"OK: {json_path.name} & {csv_path.name} ({len(MEASURED_RECORDS)} measured records verified)")
        return 0

    out_dir.mkdir(parents=True, exist_ok=True)
    json_path.write_text(expected_json, encoding="utf-8")
    csv_path.write_text(expected_csv, encoding="utf-8")
    print(f"GENERATED: {json_path} & {csv_path} ({len(MEASURED_RECORDS)} records)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
