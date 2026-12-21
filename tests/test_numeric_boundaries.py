"""Boundary-value tests for the calculator input guard (src/lib/numericInput.js)."""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run_node(code: str):
    out = subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def numeric(expr: str):
    return run_node(
        "import * as n from './src/lib/numericInput.js';"
        f"const r = {expr};"
        "console.log(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)));"
    )


def test_fullwidth_digits_and_commas_are_normalized():
    assert numeric("""[
      n.sanitizeNumber('１２３'), n.sanitizeNumber('1,234'), n.sanitizeNumber('１，２３４．５'),
      n.sanitizeNumber('　12 '), n.sanitizeNumber('3．5'), n.normalizeNumericText('１２，３４５')
    ]""") == [123, 1234, 1234.5, 12, 3.5, "12345"]


def test_exponent_notation_accepted_by_number_inputs_is_kept():
    assert numeric("[n.sanitizeNumber('1e2', { min: 1, fallback: 20 }), n.sanitizeNumber('2.5E-1'), n.sanitizeNumber('1e', { fallback: 7 })]") == [100, 0.25, 7]


def test_zero_negative_nan_infinity_never_escape():
    opts = "{ min: 1, max: 60, fallback: 24 }"
    assert numeric(f"""[
      n.sanitizeNumber(0, {opts}), n.sanitizeNumber(-5, {opts}), n.sanitizeNumber('－５', {opts}),
      n.sanitizeNumber(NaN, {opts}), n.sanitizeNumber(Infinity, {opts}), n.sanitizeNumber(-Infinity, {opts}),
      n.sanitizeNumber('', {opts}), n.sanitizeNumber(null, {opts}), n.sanitizeNumber(undefined, {opts}),
      n.sanitizeNumber('abc', {opts}), n.sanitizeNumber('1e999', {opts}), n.sanitizeNumber('12abc', {opts}),
      n.sanitizeNumber(1000, {opts}), n.sanitizeNumber('Infinity', {opts})
    ]""") == [1, 1, 1, 24, 24, 24, 24, 24, 24, 24, 24, 24, 60, 24]


def test_defaults_clamp_to_non_negative_finite():
    assert numeric("[n.sanitizeNumber(-1), n.sanitizeNumber(NaN), n.sanitizeNumber('x', { fallback: Infinity })]") == [0, 0, 0]


def test_safe_divide_never_returns_nan_or_infinity():
    assert numeric("""[
      n.safeDivide(10, 2), n.safeDivide(1, 0), n.safeDivide(0, 0), n.safeDivide(1, NaN),
      n.safeDivide(Infinity, 1), n.safeDivide(1, 0, 720), n.safeDivide(1, -0)
    ]""") == [5, 0, 0, 0, 0, 720, 0]


def test_swap_warning_switches_strictly_above_metal_limit():
    assert numeric("""[
      n.METAL_LIMIT_GIB, n.memoryPressureState(12.42), n.memoryPressureState(12.4200001), n.memoryPressureState(12.43),
      n.memoryPressureState(0), n.memoryPressureState(-3), n.memoryPressureState(NaN), n.memoryPressureState('１２．５'),
      n.memoryPressureState(20, 18), n.memoryPressureState(17, 18), n.memoryPressureState(13, 0), n.memoryPressureState(13, NaN)
    ]""") == [12.42, "fit", "swap", "swap", "fit", "fit", "fit", "swap", "swap", "fit", "swap", "swap"]


def test_inline_runtime_matches_module():
    assert run_node(
        "import { inlineNumericRuntime } from './src/lib/numericInput.js';"
        "const window = {}; eval(inlineNumericRuntime());"
        "console.log(JSON.stringify([window.SBNumeric.sanitizeNumber('１，０００', {max: 500}), window.SBNumeric.memoryPressureState(12.5)]))"
    ) == [500, "swap"]


def test_calculators_stay_finite_on_hostile_input():
    """Every calculator core returns only finite numbers when fed 0 / negative / NaN / Infinity."""
    res = run_node("""
      import { sanitizeNumber as s } from './src/lib/numericInput.js';
      import { computeSsdTransfer, defaultSsdTransferInput } from './src/lib/ssdTransfer.js';
      import { computeSpeedKv } from './src/lib/llmSpeedKv.js';
      const bad = [0, -1, NaN, Infinity, -Infinity, '', '０', 'abc', '１，０００'];
      const nonFinite = [];
      const walk = (v, path) => {
        if (typeof v === 'number' && !Number.isFinite(v)) nonFinite.push(path);
        else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], path + '.' + k);
      };
      for (const b of bad) {
        const d = defaultSsdTransferInput();
        walk(computeSsdTransfer({ ...d,
          count7b: s(b, { max: 50 }), count14b: s(b, { max: 50 }), count27b: s(b, { max: 30 }), count70b: s(b, { max: 20 }),
          extraCacheGb: s(b, { max: 2000 }), internalSsdGb: s(b, { min: 1, max: 8192, fallback: 256 }),
          syncCountPerMonth: s(b, { min: 1, max: 60, fallback: 1 }) }), 'ssd[' + String(b) + ']');
        walk(computeSpeedKv({ chipId: 'm4', ramGb: s(b, { min: 8, max: 512, fallback: 16 }), modelB: '27', quantId: 'q4_k_m',
          contextK: s(b, { min: 1, max: 1024, fallback: 4 }), hoursPerDay: s(b, { max: 24, fallback: 4 }),
          rate: s(b, { max: 100, fallback: 31 }), currency: 'JPY' }), 'kv[' + String(b) + ']');
      }
      console.log(JSON.stringify(nonFinite));
    """)
    assert res == []


def test_speed_kv_calculator_flags_swap_above_measured_limit():
    res = run_node("""
      import { computeSpeedKv } from './src/lib/llmSpeedKv.js';
      import { memoryPressureState } from './src/lib/numericInput.js';
      const out = [];
      for (const ctx of [4, 16, 32, 64, 128]) {
        const r = computeSpeedKv({ chipId: 'm4', ramGb: 16, modelB: '27', quantId: 'q4_k_m', contextK: ctx, hoursPerDay: 4, rate: 31, currency: 'JPY' });
        out.push([r.metalLimitGb, r.totalRequiredGb, r.status, memoryPressureState(r.totalRequiredGb, r.metalLimitGb)]);
      }
      console.log(JSON.stringify(out));
    """)
    assert res, "no rows"
    for limit, needed, status, state in res:
        assert limit == 12.42
        assert (state == "swap") == (needed > 12.42)
        if state == "swap":
            assert status in ("swap_risk", "oom")
        else:
            assert status not in ("swap_risk", "oom")


def test_vps_tco_formatters_and_price_clamp_handle_extremes_and_negatives():
    """TCO フォーマッタ両関数（fmt/fmtAxis）の有限値防御・負数 ▲ 表示・本体価格上限クランプ（1e99対策）を検証する。"""
    res = run_node("""
      import { createTcoFormatters } from './src/lib/vpsTcoUi.js';
      import { sanitizeNumber } from './src/lib/numericInput.js';
      const jp = createTcoFormatters('JPY', 'ja-JP', ' 円');
      const us = createTcoFormatters('USD', 'en-US', '');
      console.log(JSON.stringify({
        jpFmtNeg: jp.fmt(-12000),
        jpAxisNeg: jp.fmtAxis(-12000),
        jpFmtNan: jp.fmt(NaN),
        jpAxisInf: jp.fmtAxis(Infinity),
        jpFmtZero: jp.fmt(0),
        usFmtNeg: us.fmt(-120),
        usFmtSmallNeg: us.fmt(-12.5),
        usAxisNeg: us.fmtAxis(-120),
        usFmtInf: us.fmt(-Infinity),
        clampedJpy: sanitizeNumber('1e99', { min: 1, max: 5000000, fallback: 94800 }),
        clampedUsd: sanitizeNumber('1e99', { min: 1, max: 50000, fallback: 599 }),
        clampedNeg: sanitizeNumber('-1', { min: 1, max: 5000000, fallback: 94800 }),
        clampedNan: sanitizeNumber('NaN', { min: 1, max: 5000000, fallback: 94800 }),
      }));
    """)
    assert res["jpFmtNeg"] == "▲12,000 円"
    assert res["jpAxisNeg"] == "▲12,000 円"
    assert res["jpFmtNan"] == "—"
    assert res["jpAxisInf"] == "—"
    assert res["jpFmtZero"] == "0 円"
    assert res["usFmtNeg"] == "▲$120"
    assert res["usFmtSmallNeg"] == "▲$12.50"
    assert res["usAxisNeg"] == "▲$120"
    assert res["usFmtInf"] == "—"
    assert res["clampedJpy"] == 5000000
    assert res["clampedUsd"] == 50000
    assert res["clampedNeg"] == 1
    assert res["clampedNan"] == 94800
