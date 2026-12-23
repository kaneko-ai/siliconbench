"""Unit tests for scripts/ingest_m4_swap_cliff.py using isolated temporary mock fixtures only."""

from __future__ import annotations

import csv
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "ingest_m4_swap_cliff.py"


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT), *args],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )


def _sample_jsonl_rows() -> list[dict]:
    return [
        # FP16 series: stable at 4K/16K, tight or cliff at 32K, clear swap cliff at 64K
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "fp16", "context_tokens": 4096, "decode_tok_s": 25.0, "prefill_tok_s": 310.0, "ttft_ms": 1300.0, "swap_used_mb": 0.0, "physical_footprint_gb": 6.4, "thermal_warnings": 0, "measured_date": "2026-12-23", "synthetic_test": True},
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "fp16", "context_tokens": 4096, "decode_tok_s": 25.4, "prefill_tok_s": 315.0, "ttft_ms": 1280.0, "swap_used_mb": 0.0, "physical_footprint_gb": 6.5, "thermal_warnings": 0, "measured_date": "2026-12-23", "synthetic_test": True},
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "fp16", "context_tokens": 16384, "decode_tok_s": 22.8, "prefill_tok_s": 250.0, "ttft_ms": 4800.0, "swap_used_mb": 32.0, "physical_footprint_gb": 9.8, "thermal_warnings": 0, "measured_date": "2026-12-23", "synthetic_test": True},
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "fp16", "context_tokens": 32768, "decode_tok_s": 14.0, "prefill_tok_s": 140.0, "ttft_ms": 18200.0, "swap_used_mb": 1420.0, "physical_footprint_gb": 13.1, "thermal_warnings": 1, "thermal_state": "moderate", "measured_date": "2026-12-23", "synthetic_test": True},
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "fp16", "context_tokens": 65536, "decode_tok_s": 3.2, "prefill_tok_s": 40.0, "ttft_ms": 95000.0, "swap_used_mb": 4200.0, "physical_footprint_gb": 14.8, "thermal_warnings": 2, "thermal_state": "heavy", "measured_date": "2026-12-23", "synthetic_test": True},
        # Q4_0 KV series: stays stable through 32K, tight at 64K
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "q4_0", "context_tokens": 4096, "decode_tok_s": 24.8, "prefill_tok_s": 300.0, "ttft_ms": 1350.0, "swap_used_mb": 0.0, "physical_footprint_gb": 5.8, "thermal_warnings": 0, "measured_date": "2026-12-23", "synthetic_test": True},
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "q4_0", "context_tokens": 32768, "decode_tok_s": 22.0, "prefill_tok_s": 210.0, "ttft_ms": 9800.0, "swap_used_mb": 12.0, "physical_footprint_gb": 8.4, "thermal_warnings": 0, "measured_date": "2026-12-23", "synthetic_test": True},
        {"model": "Qwen2.5-7B-Instruct", "quant": "Q4_K_M", "file_size_gib": 4.56, "kv_cache_quant": "q4_0", "context_tokens": 65536, "decode_tok_s": 18.2, "prefill_tok_s": 140.0, "ttft_ms": 28400.0, "swap_used_mb": 128.0, "physical_footprint_gb": 11.7, "thermal_warnings": 0, "measured_date": "2026-12-23", "synthetic_test": True},
    ]


class TestIngestM4SwapCliff(unittest.TestCase):
    def test_no_dummy_dataset_committed_in_src_data(self) -> None:
        dataset_path = ROOT / "src" / "data" / "m4-16gb-swap-cliff-v1.json"
        if not dataset_path.exists():
            return
        raw_text = dataset_path.read_text(encoding="utf-8")
        payload = json.loads(raw_text)
        self.assertEqual(payload["dataset_id"], "siliconbench-m4-16gb-swap-cliff-v1")
        self.assertEqual(payload["data_class"], "empirical_measured")
        self.assertIs(payload["contains_estimates"], False)
        self.assertGreaterEqual(payload["record_count"], 20)
        low_json = raw_text.lower()
        for marker in ("synthetic", "mock", "dummy", "placeholder", "fake_fixture"):
            self.assertNotIn(marker, low_json)
        report_path = ROOT / "reports" / "m4-16gb-swap-cliff-table.md"
        self.assertTrue(report_path.is_file())
        low_md = report_path.read_text(encoding="utf-8").lower()
        for marker in ("synthetic", "mock", "dummy", "placeholder", "fake_fixture"):
            self.assertNotIn(marker, low_md)

    def test_m4_sweep_v1_native_schema_ingestion(self) -> None:
        rows = [
            {
                "schema_version": "m4_sweep_v1",
                "timestamp_utc": "2026-12-22T17:23:03Z",
                "model_id": "qwen2.5-3b-q4_0",
                "model_filename": "qwen2.5-3b-instruct-q4_0.gguf",
                "model_size_gb": 1.86,
                "ctx_len": 4096,
                "kv_k": "f16",
                "kv_v": "f16",
                "status": "COMPLETED",
                "prompt_n": 3749,
                "pp_tok_s": 523.36,
                "tg_tok_s": 43.77,
                "peak_rss_mb": 2212.34,
                "dirty_malloc_mb": 40.0,
                "peak_swap_mb": 5003.0,
                "swap_delta_mb": 0.0,
                "ns_thermal_state": 0,
                "pmset_therm_warn": 0,
                "synthetic_test": True,
            },
            {
                "schema_version": "m4_sweep_v1",
                "timestamp_utc": "2026-12-22T17:07:15Z",
                "model_id": "bonsai-2.5-27b-q2_0",
                "model_filename": "Ternary-Bonsai-2.5-27B-Q2_0-mtp.gguf",
                "model_size_gb": 7.37,
                "ctx_len": 4096,
                "kv_k": "f16",
                "kv_v": "f16",
                "status": "SWAP_CLIFF_ABORTED",
                "pp_tok_s": None,
                "tg_tok_s": None,
                "peak_rss_mb": 4581.5,
                "dirty_malloc_mb": 0.0,
                "peak_swap_mb": 5035.0,
                "swap_delta_mb": 2389.12,
                "ns_thermal_state": 0,
                "pmset_therm_warn": 0,
                "synthetic_test": True,
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            inp = tmp_dir / "m4_sweep_v1.jsonl"
            out_json = tmp_dir / "out.json"
            out_md = tmp_dir / "out.md"
            inp.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
            res = _run_cli("--input", str(inp), "--out-json", str(out_json), "--out-md", str(out_md), "--allow-synthetic-test")
            self.assertEqual(res.returncode, 0, res.stderr)
            payload = json.loads(out_json.read_text(encoding="utf-8"))
            by_model = {s["model_name"]: s for s in payload["series_summary"]}
            self.assertEqual(by_model["qwen2.5-3b"]["max_stable_context_tokens"], 4096)
            self.assertIsNone(by_model["qwen2.5-3b"]["swap_cliff_onset_context_tokens"])
            self.assertIsNone(by_model["bonsai-2.5-27b"]["max_stable_context_tokens"])
            self.assertEqual(by_model["bonsai-2.5-27b"]["swap_cliff_onset_context_tokens"], 4096)

    def test_jsonl_aggregation_swap_cliff_detection_and_check_mode(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            inp = tmp_dir / "m4_sweep_raw.jsonl"
            out_json = tmp_dir / "m4-16gb-swap-cliff-v1.json"
            out_md = tmp_dir / "m4-16gb-swap-cliff-table.md"
            inp.write_text("\n".join(json.dumps(r) for r in _sample_jsonl_rows()) + "\n", encoding="utf-8")

            res = _run_cli("--input", str(inp), "--out-json", str(out_json), "--out-md", str(out_md), "--allow-synthetic-test")
            self.assertEqual(res.returncode, 0, res.stderr)

            payload = json.loads(out_json.read_text(encoding="utf-8"))
            self.assertEqual(payload["dataset_id"], "siliconbench-m4-16gb-swap-cliff-v1")
            self.assertEqual(payload["contains_estimates"], False)
            self.assertEqual(payload["record_count"], 7)

            by_kv = {s["kv_cache_quant"]: s for s in payload["series_summary"]}
            self.assertEqual(by_kv["FP16"]["swap_cliff_onset_context_tokens"], 32768)
            self.assertEqual(by_kv["FP16"]["max_stable_context_tokens"], 16384)
            self.assertEqual(by_kv["FP16"]["total_thermal_warnings"], 3)
            self.assertIsNone(by_kv["Q4_0"]["swap_cliff_onset_context_tokens"])
            self.assertEqual(by_kv["Q4_0"]["max_stable_context_tokens"], 32768)

            md = out_md.read_text(encoding="utf-8")
            self.assertIn("JA要点", md)
            self.assertIn("EN Summary", md)
            self.assertIn("swap_cliff", md)
            self.assertIn("tight_near_ceiling", md)

            chk = _run_cli("--input", str(inp), "--out-json", str(out_json), "--out-md", str(out_md), "--allow-synthetic-test", "--check")
            self.assertEqual(chk.returncode, 0, chk.stderr)

    def test_csv_ingestion_succeeds(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            inp = tmp_dir / "sweep.csv"
            out_json = tmp_dir / "out.json"
            out_md = tmp_dir / "out.md"
            fieldnames = [
                "model_name", "model_quant", "file_size_gib", "kv_cache_quant",
                "context_tokens", "decode_tok_s", "swap_used_mb", "thermal_warnings",
                "rounds", "measured_date", "synthetic_test",
            ]
            with inp.open("w", encoding="utf-8", newline="") as fh:
                writer = csv.DictWriter(fh, fieldnames=fieldnames)
                writer.writeheader()
                writer.writerow({
                    "model_name": "Llama-3-8B",
                    "model_quant": "Q4_K_M",
                    "file_size_gib": "4.9",
                    "kv_cache_quant": "Q8_0",
                    "context_tokens": "8192",
                    "decode_tok_s": "21.5",
                    "swap_used_mb": "0",
                    "thermal_warnings": "0",
                    "rounds": "3",
                    "measured_date": "2026-12-23",
                    "synthetic_test": "true",
                })
            res = _run_cli("--input", str(inp), "--out-json", str(out_json), "--out-md", str(out_md), "--allow-synthetic-test")
            self.assertEqual(res.returncode, 0, res.stderr)
            payload = json.loads(out_json.read_text(encoding="utf-8"))
            self.assertEqual(payload["records"][0]["rounds"], 3)

    def test_schema_errors_fail_with_exit_1(self) -> None:
        bad_rows = [
            {"model_name": "M", "file_size_gib": 4.0, "kv_cache_quant": "FP16", "context_tokens": 4096, "decode_tok_s": 10.0, "swap_used_mb": 0.0, "synthetic_test": True},
            {"model_name": "M", "model_quant": "Q4", "file_size_gib": 4.0, "kv_cache_quant": "FP16", "context_tokens": 4096, "decode_tok_s": 10.0, "swap_used_mb": -1.0, "synthetic_test": True},
            {"model_name": "M", "model_quant": "Q4", "file_size_gib": 4.0, "kv_cache_quant": "FP32", "context_tokens": 4096, "decode_tok_s": 10.0, "swap_used_mb": 0.0, "synthetic_test": True},
            {"model_name": "M", "model_quant": "Q4", "file_size_gib": 4.0, "kv_cache_quant": "FP16", "context_tokens": 4096, "decode_tok_s": 10.0, "swap_used_mb": 0.0, "data_class": "formula_estimate", "synthetic_test": True},
            {"model_name": "M", "model_quant": "Q4", "file_size_gib": 4.0, "kv_cache_quant": "FP16", "context_tokens": 4096, "decode_tok_s": 0.0, "swap_used_mb": 0.0, "oom_errors": 0, "synthetic_test": True},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            for idx, row in enumerate(bad_rows):
                inp = tmp_dir / f"bad_{idx}.jsonl"
                inp.write_text(json.dumps(row) + "\n", encoding="utf-8")
                res = _run_cli("--input", str(inp), "--dry-run", "--allow-synthetic-test")
                self.assertEqual(res.returncode, 1, f"case {idx} should fail schema: {res.stdout} {res.stderr}")

            nan_inp = tmp_dir / "bad_nan.jsonl"
            nan_inp.write_text(
                '{"model_name":"M","model_quant":"Q4","file_size_gib":4.0,"kv_cache_quant":"FP16","context_tokens":4096,"decode_tok_s":NaN,"swap_used_mb":0.0,"synthetic_test":true}\n',
                encoding="utf-8",
            )
            res = _run_cli("--input", str(nan_inp), "--dry-run", "--allow-synthetic-test")
            self.assertEqual(res.returncode, 1)

    def test_opsec_violations_fail_closed_with_exit_2(self) -> None:
        base = {"model_name": "M", "model_quant": "Q4", "file_size_gib": 4.0, "kv_cache_quant": "FP16", "context_tokens": 4096, "decode_tok_s": 10.0, "swap_used_mb": 0.0, "synthetic_test": True}
        mac_prefix = "/" + "Users" + "/alice/run.log"
        linux_prefix = "/" + "home" + "/bob/run.log"
        win_prefix = "\\" + "Users" + "\\carol\\run.log"
        fake_email = "researcher" + "@" + "university-lab.jp"
        fake_secret = "sk-" + ("a" * 34)
        bad_payloads = [
            {**base, "runtime": mac_prefix},
            {**base, "runtime": linux_prefix},
            {**base, "runtime": win_prefix},
            {**base, "notes": fake_email},
            {**base, "serial_number": "C02FAKE12345"},
            {**base, "notes": "123e4567-e89b-12d3-a456-426614174000"},
            {**base, "notes": "aa:bb:cc:dd:ee:ff"},
            {**base, "notes": fake_secret},
            {**base, "notes": "AutoTool" + " Lab"},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            for idx, row in enumerate(bad_payloads):
                inp = tmp_dir / f"opsec_{idx}.jsonl"
                inp.write_text(json.dumps(row) + "\n", encoding="utf-8")
                res = _run_cli("--input", str(inp), "--dry-run", "--allow-synthetic-test")
                self.assertEqual(res.returncode, 2, f"case {idx} should fail OPSEC: {res.stdout} {res.stderr}")
                self.assertNotIn(fake_email, res.stderr)
                self.assertNotIn(fake_secret, res.stderr)

    def test_blocks_synthetic_writes_inside_src_or_public(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            inp = Path(tmp) / "m.jsonl"
            inp.write_text(json.dumps(_sample_jsonl_rows()[0]) + "\n", encoding="utf-8")
            res = _run_cli(
                "--input", str(inp),
                "--out-json", str(ROOT / "src" / "data" / "should-never-exist.json"),
                "--out-md", str(Path(tmp) / "m.md"),
                "--allow-synthetic-test",
            )
            self.assertEqual(res.returncode, 1)
            self.assertFalse((ROOT / "src" / "data" / "should-never-exist.json").exists())


if __name__ == "__main__":
    unittest.main()
