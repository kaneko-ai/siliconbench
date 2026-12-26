/**
 * 100% SSOT-driven Google DeepMind `demolab` subtractive inline SVG chart builder.
 *
 * ZERO hand-typed benchmark numbers: every plotted value, threshold marker, axis max,
 * bar width, formatted value string, and aria-label is computed exclusively from
 * existing locked SSOT JSON datasets.
 *
 * Strict 5-color `demolab` palette:
 *   - #FFFFFF background
 *   - #111111 primary label / baseline axis / comparison bar
 *   - #575B5F secondary label / axis tick / estimated bar
 *   - #D8DCE0 hairline rule / vertical grid (never used on <text>)
 *   - #0369A1 single accent (primary measured metric / measured threshold)
 */

import measuredV1 from '../../public/data/siliconbench-measured-v1.json' with { type: 'json' };
import swapCliffV1 from '../data/m4-16gb-swap-cliff-v1.json' with { type: 'json' };
import evidenceData from '../data/evidence.json' with { type: 'json' };
import compatMatrix from '../data/compatibilityMatrix.json' with { type: 'json' };
import modelSpecsDec2026 from '../data/modelSpecsDec2026.json' with { type: 'json' };
import heroArenaSnapshot from '../data/heroArenaSnapshot.json' with { type: 'json' };
import radarSnapshot from '../data/radarSnapshot.json' with { type: 'json' };

export const DEMOLAB_PALETTE = {
  bg: '#FFFFFF',
  ink: '#111111',
  muted: '#575B5F',
  rule: '#D8DCE0',
  accent: '#0369A1',
};

export const DEMOLAB_VIEWBOX_W = 360;
const PAD_X = 12;
const PLOT_W = DEMOLAB_VIEWBOX_W - PAD_X * 2; // 336
const FONT_SIZE = 13;

export const DEFAULT_SSOT_DATASETS = {
  measuredV1,
  swapCliffV1,
  evidenceData,
  compatMatrix,
  modelSpecsDec2026,
  heroArenaSnapshot,
  radarSnapshot,
};

export const TOP20_ROUTES = new Set([
  '/en/m4-mac-mini-24x7-always-on-power-launchd-guide/',
  '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/',
  '/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/',
  '/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/',
  '/articles/japan-vps-5-providers-comparison-bot-llm/',
  '/articles/rtk-rust-token-killer-m4-benchmark-guide/',
  '/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/',
  '/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/',
  '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/',
  '/articles/m4-mac-mini-16gb-hybrid-llm-guide/',
  '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/',
  '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/',
  '/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/',
  '/en/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/',
  '/en/m4-mac-mini-16gb-hybrid-llm-guide/',
  '/en/apple-silicon-metal-oom-swap-thrashing-fix-guide/',
  '/articles/selfhosted-git-low-latency-cli-iac-guide/',
  '/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/',
  '/en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/',
  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/',
]);

export function makeSvgId(route) {
  const clean = String(route || '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/^articles\//, 'ja-')
    .replace(/^en\//, 'en-')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `demolab-svg-${clean}`;
}

export function computeNiceMax(values) {
  const maxVal = Math.max(...values.filter((v) => Number.isFinite(v) && v > 0), 1);
  const raw = maxVal * 1.15;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const frac = raw / base;
  let step;
  if (frac <= 1.2) step = 1.2;
  else if (frac <= 1.5) step = 1.5;
  else if (frac <= 2) step = 2;
  else if (frac <= 2.5) step = 2.5;
  else if (frac <= 3) step = 3;
  else if (frac <= 4) step = 4;
  else if (frac <= 5) step = 5;
  else if (frac <= 6) step = 6;
  else if (frac <= 8) step = 8;
  else step = 10;
  return Number((step * base).toPrecision(6));
}

function fmtNum(val, decimals = 2) {
  if (!Number.isFinite(val)) return '0';
  const rounded = Number(val.toFixed(decimals));
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: decimals > 0 && Math.abs(rounded % 1) > 1e-6 ? Math.min(decimals, 2) : 0,
    maximumFractionDigits: decimals,
  });
}

function estTextW(text) {
  let w = 0;
  for (const ch of String(text || '')) {
    w += ch.charCodeAt(0) > 127 ? 13.4 : 7.8;
  }
  return w + 4;
}

function rec(ds, id) {
  const found = ds.measuredV1.records.find((r) => r.record_id === id);
  if (!found) throw new Error(`Missing measuredV1 record: ${id}`);
  return found;
}

function hw(ds, id) {
  const found = ds.compatMatrix.hardware.find((h) => h.id === id);
  if (!found) throw new Error(`Missing compatMatrix hardware: ${id}`);
  return found;
}

function mdl(ds, id) {
  const found = ds.compatMatrix.models.find((m) => m.id === id);
  if (!found) throw new Error(`Missing compatMatrix model: ${id}`);
  return found;
}

function ev(ds, id) {
  const found = ds.evidenceData.records[id];
  if (!found) throw new Error(`Missing evidence record: ${id}`);
  return found;
}

function specDec(ds, id) {
  const found = ds.modelSpecsDec2026.entries.find((e) => e.id === id);
  if (!found) throw new Error(`Missing modelSpecsDec2026 entry: ${id}`);
  return found;
}

function maxSwapCliffMb(ds) {
  const vals = ds.swapCliffV1.records
    .map((r) => r.swap_used_mb_max)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  return vals.length ? Math.max(...vals) : 0;
}

function layoutChart(rawSpec) {
  const allVals = rawSpec.rows.map((r) => r.value);
  if (rawSpec.marker) allVals.push(rawSpec.marker.value);
  const maxVal = computeNiceMax(allVals);
  const halfVal = maxVal / 2;

  let cursorY = rawSpec.marker ? 42 : 24;
  const rows = rawSpec.rows.map((row) => {
    const lw = estTextW(row.label);
    const vw = estTextW(row.valueText);
    const stacked = lw + vw > PLOT_W - 14;
    const labelY = cursorY;
    const valY = stacked ? cursorY + 17 : cursorY;
    const valX = stacked ? PAD_X : DEMOLAB_VIEWBOX_W - PAD_X;
    const valAnchor = stacked ? 'start' : 'end';
    const barY = valY + 7;
    const barH = 10;
    const barW = Math.max(4, Number(((Math.max(0, row.value) / maxVal) * PLOT_W).toFixed(1)));
    cursorY = barY + barH + 23;
    return {
      label: row.label,
      valueText: row.valueText,
      value: row.value,
      color: row.color,
      labelColor: row.labelColor || DEMOLAB_PALETTE.ink,
      valColor: row.valColor || DEMOLAB_PALETTE.muted,
      labelY,
      valY,
      valX,
      valAnchor,
      barY,
      barH,
      barW,
    };
  });

  const axisY = cursorY - 11;
  const height = axisY + 28;
  const tickY = axisY + 18;

  let marker = null;
  if (rawSpec.marker) {
    const mx = Number(Math.min(DEMOLAB_VIEWBOX_W - PAD_X, Math.max(PAD_X, PAD_X + (rawSpec.marker.value / maxVal) * PLOT_W)).toFixed(1));
    const mw = estTextW(rawSpec.marker.label);
    let anchor = 'middle';
    let tx = mx;
    if (mx - mw / 2 < PAD_X) {
      anchor = 'start';
      tx = PAD_X;
    } else if (mx + mw / 2 > DEMOLAB_VIEWBOX_W - PAD_X) {
      anchor = 'end';
      tx = DEMOLAB_VIEWBOX_W - PAD_X;
    }
    marker = {
      x: mx,
      tx,
      anchor,
      label: rawSpec.marker.label,
      value: rawSpec.marker.value,
      color: DEMOLAB_PALETTE.accent,
    };
  }

  return {
    ...rawSpec,
    width: DEMOLAB_VIEWBOX_W,
    height,
    padX: PAD_X,
    plotW: PLOT_W,
    fontSize: FONT_SIZE,
    maxVal,
    midTickLabel: fmtNum(halfVal, halfVal % 1 === 0 ? 0 : 1),
    maxTickLabel: `${fmtNum(maxVal, maxVal % 1 === 0 ? 0 : 1)} ${rawSpec.unit}`,
    axisY,
    tickY,
    marker,
    rows,
  };
}

function buildRawSpec(route, ds) {
  const isEn = route.startsWith('/en/');
  const metalRec = rec(ds, 'm4_16gb_metal_working_set');
  const decodeOpt = rec(ds, 'm4_16gb_bonsai27b_opt_decode');
  const heapOpt = rec(ds, 'm4_16gb_bonsai27b_opt_heap');
  const swapOpt = rec(ds, 'm4_16gb_bonsai27b_opt_swap_delta');
  const end1k = rec(ds, 'm4_16gb_endurance_1k_decode');
  const end4k = rec(ds, 'm4_16gb_endurance_4k_decode');
  const end8k = rec(ds, 'm4_16gb_endurance_8k_decode');
  const ttft1k = rec(ds, 'm4_16gb_endurance_1k_ttft_mean');
  const ttft4k = rec(ds, 'm4_16gb_endurance_4k_ttft_mean');
  const ttft8k = rec(ds, 'm4_16gb_endurance_8k_ttft_mean');

  if (
    route === '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/' ||
    route === '/en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/'
  ) {
    const m24 = hw(ds, 'm4-24gb');
    const q14 = mdl(ds, 'qwen25-14b-q4-k-m');
    const g27 = mdl(ds, 'gemma-3-27b-q4-k-m');
    const q32 = mdl(ds, 'qwen25-32b-q4-k-m');
    const w27 = decodeOpt.file_size_gib;
    return {
      caption: isEn
        ? `Figure 1: Model Weights vs. 16GB Measured Ceiling (${metalRec.metric_value} GiB) & 24GB Est. (${m24.metalLimitGb} GiB)`
        : `図1：モデル重み vs 16GB実測上限（${metalRec.metric_value} GiB）・24GB推定上限（${m24.metalLimitGb} GiB）`,
      note: isEn
        ? `Accent bar = M4 16GB measured SSOT (${w27} GiB / ${metalRec.metric_value} GiB cap). Dark/gray bars = compatibilityMatrix.json specs.`
        : `青実棒＝M4 16GB一次実測（${w27} GiB / 上限${metalRec.metric_value} GiB）。濃墨・灰棒＝SSOT互換仕様値。`,
      unit: 'GiB',
      marker: {
        value: metalRec.metric_value,
        label: isEn ? `16GB ${metalRec.metric_value} GiB` : `16GB実測 ${metalRec.metric_value}`,
      },
      rows: [
        { label: isEn ? 'Bonsai 27B Q2_0' : '27B Q2_0 (実測)', value: w27, valueText: `${fmtNum(w27, 2)} GiB`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: `${q14.shortName} Q4`, value: q14.weightsGb, valueText: `${fmtNum(q14.weightsGb, 2)} GiB`, color: DEMOLAB_PALETTE.ink },
        { label: `${g27.shortName} Q4`, value: g27.weightsGb, valueText: `${fmtNum(g27.weightsGb, 2)} GiB`, color: DEMOLAB_PALETTE.muted },
        { label: `${q32.shortName} Q4`, value: q32.weightsGb, valueText: `${fmtNum(q32.weightsGb, 2)} GiB`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: isEn
        ? `Model weights comparison against ${metalRec.metric_value} GiB measured 16GB Metal cap: Bonsai 27B ${w27} GiB, ${q14.shortName} ${q14.weightsGb} GiB, ${g27.shortName} ${g27.weightsGb} GiB, ${q32.shortName} ${q32.weightsGb} GiB`
        : `16GB実測Metal上限${metalRec.metric_value} GiBに対するモデル重み比較: 27B Q2_0 ${w27} GiB、${q14.shortName} ${q14.weightsGb} GiB、${g27.shortName} ${g27.weightsGb} GiB、${q32.shortName} ${q32.weightsGb} GiB`,
      ssotSources: ['public/data/siliconbench-measured-v1.json', 'src/data/compatibilityMatrix.json'],
    };
  }

  if (
    route === '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/' ||
    route === '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/'
  ) {
    const h16 = hw(ds, 'm4-16gb');
    const h48 = hw(ds, 'm4-pro-48gb');
    const h64 = hw(ds, 'm4-max-64gb');
    const h128 = hw(ds, 'm4-max-128gb');
    return {
      caption: isEn
        ? 'Figure 1: Apple Silicon Memory Bandwidth (GB/s) — Measured Base vs. Published Tiers'
        : '図1：Apple Silicon メモリ帯域幅比較（GB/s）— 実測基点と上位公称仕様',
      note: isEn
        ? `Only ${h16.shortLabel} (${metalRec.metric_value} GiB ceiling) is physically measured; higher tiers reflect compatibilityMatrix.json specs.`
        : `実測基点は${h16.shortLabel}（Metal上限${metalRec.metric_value} GiB）のみ。上位構成はcompatibilityMatrix.jsonの公称帯域幅。`,
      unit: 'GB/s',
      rows: [
        { label: `${h16.shortLabel}${isEn ? ' (Base)' : ' (実測基点)'}`, value: h16.bandwidthGBs, valueText: `${fmtNum(h16.bandwidthGBs, 0)} GB/s`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: h48.shortLabel, value: h48.bandwidthGBs, valueText: `${fmtNum(h48.bandwidthGBs, 0)} GB/s`, color: DEMOLAB_PALETTE.ink },
        { label: h64.shortLabel, value: h64.bandwidthGBs, valueText: `${fmtNum(h64.bandwidthGBs, 0)} GB/s`, color: DEMOLAB_PALETTE.muted },
        { label: `${h128.shortLabel} (${h128.metalLimitGb}G)`, value: h128.bandwidthGBs, valueText: `${fmtNum(h128.bandwidthGBs, 0)} GB/s`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: isEn
        ? `Memory bandwidth comparison: ${h16.shortLabel} ${h16.bandwidthGBs} GB/s, ${h48.shortLabel} ${h48.bandwidthGBs} GB/s, ${h64.shortLabel} ${h64.bandwidthGBs} GB/s, ${h128.shortLabel} ${h128.bandwidthGBs} GB/s`
        : `メモリ帯域幅比較: ${h16.shortLabel} ${h16.bandwidthGBs} GB/s、${h48.shortLabel} ${h48.bandwidthGBs} GB/s、${h64.shortLabel} ${h64.bandwidthGBs} GB/s、${h128.shortLabel} ${h128.bandwidthGBs} GB/s`,
      ssotSources: ['src/data/compatibilityMatrix.json', 'public/data/siliconbench-measured-v1.json'],
    };
  }

  if (
    route === '/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/' ||
    route === '/en/apple-silicon-metal-oom-swap-thrashing-fix-guide/'
  ) {
    const cliffMax = maxSwapCliffMb(ds);
    return {
      caption: isEn
        ? 'Figure 1: Heap & Swap Pressure (MB, Lower = Safer on M4 16GB)'
        : '図1：M4 16GB ヒープ＆スワップ圧力の比較（MB・低いほど安全）',
      note: isEn
        ? `Source: siliconbench-measured-v1.json & m4-16gb-swap-cliff-v1.json (Dirty heap ${heapOpt.baseline_value}->${heapOpt.metric_value} MB).`
        : `出典: siliconbench-measured-v1.json / m4-16gb-swap-cliff-v1.json（Dirtyヒープ ${fmtNum(heapOpt.baseline_value, 0)}→${fmtNum(heapOpt.metric_value, 0)} MB）。`,
      unit: 'MB',
      rows: [
        { label: isEn ? 'Optimized Heap' : '最適化後ヒープ', value: heapOpt.metric_value, valueText: `${fmtNum(heapOpt.metric_value, 0)} MB`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: isEn ? 'Default Dirty Heap' : '標準 Dirty ヒープ', value: heapOpt.baseline_value, valueText: `${fmtNum(heapOpt.baseline_value, 0)} MB`, color: DEMOLAB_PALETTE.ink },
        { label: isEn ? 'Baseline Swap Δ' : '標準 Swap 増加', value: swapOpt.baseline_value, valueText: `+${fmtNum(swapOpt.baseline_value, 1)} MB`, color: DEMOLAB_PALETTE.muted },
        { label: isEn ? 'Swap-Cliff Peak' : '40件スイープ最大', value: cliffMax, valueText: `${fmtNum(cliffMax, 1)} MB`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: isEn
        ? `Memory pressure on M4 16GB: optimized heap ${heapOpt.metric_value} MB, default heap ${heapOpt.baseline_value} MB, baseline swap delta ${swapOpt.baseline_value} MB, swap cliff peak ${cliffMax} MB`
        : `M4 16GBメモリ圧力比較: 最適化後ヒープ${heapOpt.metric_value} MB、標準ヒープ${heapOpt.baseline_value} MB、標準Swap増分${swapOpt.baseline_value} MB、スイープ最大${cliffMax} MB`,
      ssotSources: ['public/data/siliconbench-measured-v1.json', 'src/data/m4-16gb-swap-cliff-v1.json'],
    };
  }

  if (
    route === '/articles/m4-mac-mini-16gb-hybrid-llm-guide/' ||
    route === '/en/m4-mac-mini-16gb-hybrid-llm-guide/' ||
    route === '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/'
  ) {
    return {
      caption: isEn
        ? 'Figure 1: Measured Decode Speed on M4 16GB (tok/s, Higher = Faster)'
        : '図1：M4 16GB 実測 Decode 速度比較（tok/s・高いほど高速）',
      note: isEn
        ? `Measured on 27B Q2_0 (${decodeOpt.file_size_gib} GiB), metal ceiling ${metalRec.metric_value} GiB (siliconbench-measured-v1.json).`
        : `一次実測値：27B Q2_0（${decodeOpt.file_size_gib} GiB）・Metal上限${metalRec.metric_value} GiB（siliconbench-measured-v1.json）。`,
      unit: 'tok/s',
      rows: [
        { label: isEn ? 'Default Baseline' : '標準設定 (Before)', value: decodeOpt.baseline_value, valueText: `${fmtNum(decodeOpt.baseline_value, 2)} tok/s`, color: DEMOLAB_PALETTE.muted },
        { label: isEn ? 'Optimized (MTP)' : '最適化後 (MTP)', value: decodeOpt.metric_value, valueText: `${fmtNum(decodeOpt.metric_value, 2)} tok/s`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: isEn ? 'Endurance 1K (50x)' : '耐久 1K帯 (50回)', value: end1k.metric_value, valueText: `${fmtNum(end1k.metric_value, 2)} tok/s`, color: DEMOLAB_PALETTE.ink },
        { label: isEn ? 'Endurance 8K (50x)' : '耐久 8K帯 (50回)', value: end8k.metric_value, valueText: `${fmtNum(end8k.metric_value, 2)} tok/s`, color: DEMOLAB_PALETTE.ink },
      ],
      ariaLabel: isEn
        ? `Measured decode throughput on M4 16GB: default ${decodeOpt.baseline_value}, optimized ${decodeOpt.metric_value}, 1K endurance ${end1k.metric_value}, 8K endurance ${end8k.metric_value} tok/s`
        : `M4 16GB実測Decode速度: 標準${decodeOpt.baseline_value}、最適化後${decodeOpt.metric_value}、1K耐久${end1k.metric_value}、8K耐久${end8k.metric_value} tok/s`,
      ssotSources: ['public/data/siliconbench-measured-v1.json'],
    };
  }

  if (route === '/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/') {
    const therm = rec(ds, 'm4_16gb_endurance_total_thermal_warnings');
    return {
      caption: '図1：150ラウンド耐久 Decode 平均速度（tok/s）vs 標準基準値',
      note: `出典: siliconbench-measured-v1.json（全${therm.rounds}周・熱警告${therm.metric_value}件・エラー${therm.errors}件）。`,
      unit: 'tok/s',
      rows: [
        { label: '1K帯 耐久平均 (50回)', value: end1k.metric_value, valueText: `${fmtNum(end1k.metric_value, 2)} tok/s`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: '4K帯 耐久平均 (50回)', value: end4k.metric_value, valueText: `${fmtNum(end4k.metric_value, 2)} tok/s`, color: DEMOLAB_PALETTE.ink },
        { label: '8K帯 耐久平均 (50回)', value: end8k.metric_value, valueText: `${fmtNum(end8k.metric_value, 2)} tok/s`, color: DEMOLAB_PALETTE.ink },
        { label: '未最適化基準 (Before)', value: decodeOpt.baseline_value, valueText: `${fmtNum(decodeOpt.baseline_value, 2)} tok/s`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: `150ラウンド耐久Decode平均速度: 1K帯${end1k.metric_value}、4K帯${end4k.metric_value}、8K帯${end8k.metric_value}、未最適化基準${decodeOpt.baseline_value} tok/s`,
      ssotSources: ['public/data/siliconbench-measured-v1.json'],
    };
  }

  if (route === '/articles/rtk-rust-token-killer-m4-benchmark-guide/') {
    return {
      caption: '図1：入力長圧縮が効く理由 — M4 16GB 非キャッシュ TTFT 実測（秒）',
      note: `出典: siliconbench-measured-v1.json（27B Q2_0 連続負荷時。入力長を8K→1Kへ圧縮する意義を示す一次実測）。`,
      unit: 's',
      rows: [
        { label: '1K帯 平均 TTFT', value: ttft1k.metric_value, valueText: `${fmtNum(ttft1k.metric_value, 2)} s`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: '4K帯 平均 TTFT', value: ttft4k.metric_value, valueText: `${fmtNum(ttft4k.metric_value, 2)} s`, color: DEMOLAB_PALETTE.ink },
        { label: '8K帯 平均 TTFT', value: ttft8k.metric_value, valueText: `${fmtNum(ttft8k.metric_value, 2)} s`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: `M4 16GB非キャッシュTTFT実測: 1K帯${ttft1k.metric_value}秒、4K帯${ttft4k.metric_value}秒、8K帯${ttft8k.metric_value}秒`,
      ssotSources: ['public/data/siliconbench-measured-v1.json'],
    };
  }

  if (
    route === '/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/' ||
    route === '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/' ||
    route === '/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/'
  ) {
    const usb4 = ev(ds, 'usb4-link-rate');
    const g2x2 = ev(ds, 'usb32-gen2x2-on-mac-link-rate');
    const g1 = ev(ds, 'usb32-gen1-link-rate');
    return {
      caption: isEn
        ? 'Figure 1: External Storage Nominal Link Rate on Mac (Gbps)'
        : '図1：Mac 接続時の外付け SSD 規格別リンク速度目安（Gbps）',
      note: isEn
        ? `Source: evidence.json (verified ${usb4.confirmedAt}). Gen 2x2 enclosures negotiate down on macOS.`
        : `出典: evidence.json（確認日 ${usb4.confirmedAt}）。Gen 2x2 は Mac 上で 10Gbps 相当へ低下します。`,
      unit: 'Gbps',
      rows: [
        { label: isEn ? 'USB4 / TB4' : 'USB4 / TB4', value: usb4.value, valueText: `${usb4.value} Gbps`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: isEn ? 'Gen 2x2 (on Mac)' : 'Gen 2x2 (Mac接続)', value: g2x2.value, valueText: `${g2x2.value} Gbps`, color: DEMOLAB_PALETTE.ink },
        { label: 'USB 3.2 Gen 1', value: g1.value, valueText: `${g1.value} Gbps`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: isEn
        ? `External SSD link rates on Mac: USB4 ${usb4.value} Gbps, Gen 2x2 fallback ${g2x2.value} Gbps, USB 3.2 Gen 1 ${g1.value} Gbps`
        : `Mac接続時の外付けSSDリンク速度: USB4 ${usb4.value} Gbps、Gen 2x2落下時 ${g2x2.value} Gbps、USB 3.2 Gen 1 ${g1.value} Gbps`,
      ssotSources: ['src/data/evidence.json'],
    };
  }

  if (route === '/en/m4-mac-mini-24x7-always-on-power-launchd-guide/') {
    const h16 = hw(ds, 'm4-16gb');
    const h48 = hw(ds, 'm4-pro-48gb');
    const h64 = hw(ds, 'm4-max-64gb');
    return {
      caption: 'Figure 1: Reference Load Power Draw by Apple Silicon Tier (W)',
      note: `Source: compatibilityMatrix.json loadWatts (M4 16GB baseline ${h16.loadWatts}W, ${metalRec.metric_value} GiB Metal cap).`,
      unit: 'W',
      rows: [
        { label: h16.shortLabel, value: h16.loadWatts, valueText: `${h16.loadWatts} W`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: h48.shortLabel, value: h48.loadWatts, valueText: `${h48.loadWatts} W`, color: DEMOLAB_PALETTE.ink },
        { label: h64.shortLabel, value: h64.loadWatts, valueText: `${h64.loadWatts} W`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: `Reference load wattage: ${h16.shortLabel} ${h16.loadWatts} W, ${h48.shortLabel} ${h48.loadWatts} W, ${h64.shortLabel} ${h64.loadWatts} W`,
      ssotSources: ['src/data/compatibilityMatrix.json', 'public/data/siliconbench-measured-v1.json'],
    };
  }

  if (
    route === '/articles/japan-vps-5-providers-comparison-bot-llm/' ||
    route === '/articles/selfhosted-git-low-latency-cli-iac-guide/'
  ) {
    const vXs = ev(ds, 'vps-4gb-monthly-xserver-vps');
    const vAb = ev(ds, 'vps-4gb-monthly-ablenet-vps');
    const vSk = ev(ds, 'vps-4gb-monthly-sakura-vps');
    return {
      caption: '図1：国内VPS 4GB帯 参考月額（税込・1ヶ月契約基準）',
      note: `出典: evidence.json（確認日 ${vAb.confirmedAt}）。XServer VPS は比較参考値（12/28 14:00〜新規受付一時停止予定）。`,
      unit: '円',
      rows: [
        { label: 'XServer参考 (停止予定)', value: vXs.value, valueText: `${fmtNum(vXs.value, 0)}円`, color: DEMOLAB_PALETTE.muted },
        { label: 'ABLENET VPS 4GB', value: vAb.value, valueText: `${fmtNum(vAb.value, 0)}円`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: 'さくらのVPS 4GB', value: vSk.value, valueText: `${fmtNum(vSk.value, 0)}円`, color: DEMOLAB_PALETTE.ink },
      ],
      ariaLabel: `国内VPS 4GB帯参考月額: XServer参考${vXs.value}円、ABLENET ${vAb.value}円、さくら${vSk.value}円`,
      ssotSources: ['src/data/evidence.json'],
    };
  }

  if (
    route === '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/' ||
    route === '/en/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/'
  ) {
    const botGlobal = ds.radarSnapshot.botClass.global.bot;
    const botJp = ds.radarSnapshot.botClass.jp.bot;
    const gTop = ds.radarSnapshot.aiBotsUserAgent.global[0];
    const jTop = ds.radarSnapshot.aiBotsUserAgent.jp[0];
    return {
      caption: isEn
        ? 'Figure 1: Automated Bot Traffic & Top AI UA Share (Cloudflare Radar 28d)'
        : '図1：Bot トラフィック比率と首位 AI クローラー占有率（Cloudflare Radar 28日）',
      note: isEn
        ? `Source: radarSnapshot.json (fetched ${ds.radarSnapshot.fetchedAt.slice(0, 10)}).`
        : `出典: radarSnapshot.json（取得日 ${ds.radarSnapshot.fetchedAt.slice(0, 10)}）。`,
      unit: '%',
      rows: [
        { label: isEn ? 'Global Bot Share' : '世界 Bot 比率', value: botGlobal, valueText: `${fmtNum(botGlobal, 2)}%`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: isEn ? 'Japan Bot Share' : '日本 Bot 比率', value: botJp, valueText: `${fmtNum(botJp, 2)}%`, color: DEMOLAB_PALETTE.ink },
        { label: `Global #1 (${gTop.name})`, value: gTop.pct, valueText: `${fmtNum(gTop.pct, 2)}%`, color: DEMOLAB_PALETTE.muted },
        { label: `JP #1 (${jTop.name})`, value: jTop.pct, valueText: `${fmtNum(jTop.pct, 2)}%`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: isEn
        ? `Cloudflare Radar 28-day bot share: Global ${botGlobal}%, Japan ${botJp}%, top global UA ${gTop.name} ${gTop.pct}%, top JP UA ${jTop.name} ${jTop.pct}%`
        : `Cloudflare Radar 28日間データ: 世界Bot比率${botGlobal}%、日本Bot比率${botJp}%、世界首位${gTop.name} ${gTop.pct}%、日本首位${jTop.name} ${jTop.pct}%`,
      ssotSources: ['src/data/radarSnapshot.json'],
    };
  }

  if (
    route === '/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/' ||
    route === '/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/'
  ) {
    const q9 = specDec(ds, 'qwen3-5-9b');
    const mc15 = specDec(ds, 'minicpm5-15b-a2-5b');
    const g47 = specDec(ds, 'glm-4-7-flash');
    const b27 = decodeOpt.file_size_gib;
    return {
      caption: isEn
        ? `Figure 1: Published Quant Size vs. M4 16GB Measured Cap (${metalRec.metric_value} GiB)`
        : `図1：公開量子化サイズ vs M4 16GB 実測上限（${metalRec.metric_value} GiB）`,
      note: isEn
        ? `Bonsai 27B (${b27} GiB) is measured; other entries reflect modelSpecsDec2026.json (${ds.modelSpecsDec2026.unmeasured_display_label}).`
        : `Bonsai 27B（${b27} GiB）は実測値。他モデルは modelSpecsDec2026.json 公開仕様（未実測）。`,
      unit: 'GB',
      marker: {
        value: metalRec.metric_value,
        label: isEn ? `Cap ${metalRec.metric_value} GiB` : `上限 ${metalRec.metric_value} GiB`,
      },
      rows: [
        { label: q9.name, value: q9.specs.official_quantization_size_gb.value, valueText: `${fmtNum(q9.specs.official_quantization_size_gb.value, 2)} GB`, color: DEMOLAB_PALETTE.ink },
        { label: isEn ? 'Bonsai 27B (Meas.)' : 'Bonsai 27B (実測)', value: b27, valueText: `${fmtNum(b27, 2)} GiB`, color: DEMOLAB_PALETTE.accent, valColor: DEMOLAB_PALETTE.accent },
        { label: mc15.name, value: mc15.specs.official_quantization_size_gb.value, valueText: `${fmtNum(mc15.specs.official_quantization_size_gb.value, 2)} GB`, color: DEMOLAB_PALETTE.muted },
        { label: g47.name, value: g47.specs.official_quantization_size_gb.value, valueText: `${fmtNum(g47.specs.official_quantization_size_gb.value, 2)} GB`, color: DEMOLAB_PALETTE.muted },
      ],
      ariaLabel: isEn
        ? `Quantized weight comparison against ${metalRec.metric_value} GiB ceiling: ${q9.name} ${q9.specs.official_quantization_size_gb.value} GB, Bonsai 27B ${b27} GiB, ${mc15.name} ${mc15.specs.official_quantization_size_gb.value} GB, ${g47.name} ${g47.specs.official_quantization_size_gb.value} GB`
        : `M4 16GB上限${metalRec.metric_value} GiBとの量子化容量比較: ${q9.name} ${q9.specs.official_quantization_size_gb.value} GB、Bonsai 27B ${b27} GiB、${mc15.name} ${mc15.specs.official_quantization_size_gb.value} GB、${g47.name} ${g47.specs.official_quantization_size_gb.value} GB`,
      ssotSources: ['public/data/siliconbench-measured-v1.json', 'src/data/modelSpecsDec2026.json'],
    };
  }

  return null;
}

export function buildDemolabChartSpec(canonicalPath, datasetsOverride = null) {
  const ds = datasetsOverride || DEFAULT_SSOT_DATASETS;
  const raw = buildRawSpec(canonicalPath, ds);
  if (!raw) return null;
  const laid = layoutChart(raw);
  return {
    ...laid,
    route: canonicalPath,
    svgId: makeSvgId(canonicalPath),
    inTop20: TOP20_ROUTES.has(canonicalPath),
  };
}
