/**
 * クラウド LLM API 課金 vs Apple Silicon Mac mini 月額損益分岐点計算機の純粋計算モジュール。
 * UI・DOM に依存せず、SSR・クライアント・Node 単体テストから共通利用できる。
 * ※ クラウド API 単価・電力単価（待機電力は機種別参考目安）・24GB/32GB/M4 Pro/M5 Pro/M5 Max/M5 Ultra/RTX 5090 本体価格は公開仕様ベースの参考目安（M4 16GB のみ物理ベンチ実績あり）。
 */

export const IDLE_W = 6;
export const DAYS_PER_MONTH = 30.4;
export const FX_JPY_PER_USD = 150;

export const API_PRESETS = {
  light: {
    id: 'light',
    labelJa: '個人開発ライト（月$20〜30帯）',
    labelEn: 'Solo Dev Light (~$20–30/mo)',
    tierId: 'flash',
    inputUsdPer1M: 0.15,
    outputUsdPer1M: 0.6,
    inputMPerMonth: 90,
    outputMPerMonth: 25,
    cacheHitPct: 30,
    offloadPct: 70,
    macId: 'm4-16',
    hoursPerDay: 4,
    months: 24,
  },
  agent: {
    id: 'agent',
    labelJa: 'AIエージェント常用（月$210帯）',
    labelEn: 'Daily AI Agents (~$215/mo)',
    tierId: 'frontier',
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
    inputMPerMonth: 45,
    outputMPerMonth: 8,
    cacheHitPct: 40,
    offloadPct: 70,
    macId: 'm4-16',
    hoursPerDay: 6,
    months: 24,
  },
  team: {
    id: 'team',
    labelJa: '夜間バッチヘビー（月$500超帯）',
    labelEn: 'Heavy Batch / Team ($500+/mo)',
    tierId: 'frontier',
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
    inputMPerMonth: 120,
    outputMPerMonth: 25,
    cacheHitPct: 30,
    offloadPct: 80,
    macId: 'm4-24',
    hoursPerDay: 12,
    months: 24,
  },
};

export const API_TIERS = [
  {
    id: 'frontier',
    labelJa: 'フロンティア推論級（参考目安: In $3.00 / Out $15.00 per 1M）',
    labelEn: 'Frontier Reasoning ref ($3.00 in / $15.00 out per 1M)',
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
  },
  {
    id: 'balanced',
    labelJa: '中堅実用級（参考目安: In $0.80 / Out $3.20 per 1M）',
    labelEn: 'Balanced Coding ref ($0.80 in / $3.20 out per 1M)',
    inputUsdPer1M: 0.8,
    outputUsdPer1M: 3.2,
  },
  {
    id: 'flash',
    labelJa: '軽量・バッチ級（参考目安: In $0.15 / Out $0.60 per 1M）',
    labelEn: 'Lightweight Batch ref ($0.15 in / $0.60 out per 1M)',
    inputUsdPer1M: 0.15,
    outputUsdPer1M: 0.6,
  },
  {
    id: 'custom',
    labelJa: '任意の単価を手入力（USD / 1M トークン）',
    labelEn: 'Custom USD per 1M tokens',
    inputUsdPer1M: 2.5,
    outputUsdPer1M: 10.0,
  },
];

export const MAC_CONFIGS = [
  {
    id: 'm4-16',
    nameJa: 'M4 Mac mini 16GB（実測基準機：発売時Apple直販参考 94,800円）',
    nameEn: 'M4 Mac mini 16GB (measured baseline, launch direct ref ~$599)',
    shortName: 'M4 Mac mini 16GB',
    jpy: 94800,
    usd: 599,
    loadW: 25,
    idleW: 6,
    bandwidthGBs: 120,
    measured: true,
    metalLimitGiB: 12.42,
    tokPerSecRef: 16.21,
  },
  {
    id: 'm4-24',
    nameJa: 'M4 Mac mini 24GB（未計測参考：発売時Apple直販参考 124,800円）',
    nameEn: 'M4 Mac mini 24GB (unmeasured launch direct ref, ~$799)',
    shortName: 'M4 Mac mini 24GB',
    jpy: 124800,
    usd: 799,
    loadW: 26,
    idleW: 6,
    bandwidthGBs: 120,
    measured: false,
    metalLimitGiB: 18.0,
    tokPerSecRef: null,
  },
  {
    id: 'm4-32',
    nameJa: 'M4 Mac mini 32GB（未計測参考：発売時Apple直販参考 154,800円）',
    nameEn: 'M4 Mac mini 32GB (unmeasured launch direct ref, ~$999)',
    shortName: 'M4 Mac mini 32GB',
    jpy: 154800,
    usd: 999,
    loadW: 27,
    idleW: 6,
    bandwidthGBs: 120,
    measured: false,
    metalLimitGiB: 24.0,
    tokPerSecRef: null,
  },
  {
    id: 'm4-pro-48',
    nameJa: 'M4 Pro Mac mini 48GB（未計測参考：248,800円目安）',
    nameEn: 'M4 Pro Mac mini 48GB (unmeasured ref, ~$1,599)',
    shortName: 'M4 Pro Mac mini 48GB',
    jpy: 248800,
    usd: 1599,
    loadW: 45,
    idleW: 6,
    bandwidthGBs: 273,
    measured: false,
    metalLimitGiB: 36.5,
    tokPerSecRef: null,
  },
  {
    id: 'm5-pro-64',
    nameJa: 'Mac mini M5 Pro 64GB（公式仕様参考：479,800円・帯域 307 GB/s）',
    nameEn: 'Mac mini M5 Pro 64GB (official spec ref, ~$2,499, 307 GB/s)',
    shortName: 'Mac mini M5 Pro 64GB',
    jpy: 479800,
    usd: 2499,
    loadW: 55,
    idleW: 7,
    bandwidthGBs: 307,
    measured: false,
    metalLimitGiB: 48.6,
    tokPerSecRef: null,
  },
  {
    id: 'm5-max-36',
    nameJa: 'Mac Studio M5 Max 36GB（公式仕様参考：419,800円・帯域 460 GB/s）',
    nameEn: 'Mac Studio M5 Max 36GB (official spec ref, $2,499, 460 GB/s)',
    shortName: 'Mac Studio M5 Max 36GB',
    jpy: 419800,
    usd: 2499,
    loadW: 85,
    idleW: 12,
    bandwidthGBs: 460,
    measured: false,
    metalLimitGiB: 27.4,
    tokPerSecRef: null,
  },
  {
    id: 'm5-ultra-96',
    nameJa: 'Mac Studio M5 Ultra 96GB（公式仕様参考：949,800円・帯域 1,228 GB/s）',
    nameEn: 'Mac Studio M5 Ultra 96GB (official spec ref, $5,499, 1,228 GB/s)',
    shortName: 'Mac Studio M5 Ultra 96GB',
    jpy: 949800,
    usd: 5499,
    loadW: 150,
    idleW: 20,
    bandwidthGBs: 1228,
    measured: false,
    metalLimitGiB: 73.0,
    tokPerSecRef: null,
  },
  {
    id: 'rtx-5090',
    nameJa: 'RTX 5090 32GB（GPU単体公式価格参考：393,800円・帯域 1,792 GB/s・PC別途）',
    nameEn: 'RTX 5090 32GB (GPU MSRP ref, $1,999, 1,792 GB/s; host PC excl.)',
    shortName: 'RTX 5090 32GB (GPU ref)',
    jpy: 393800,
    usd: 1999,
    loadW: 575,
    idleW: 65,
    bandwidthGBs: 1792,
    measured: false,
    metalLimitGiB: 30.4,
    tokPerSecRef: null,
  },
];

export function defaultApiVsMacInput(currency = 'JPY') {
  const isUsd = currency === 'USD';
  const base = API_PRESETS.agent;
  return {
    tierId: base.tierId,
    inputUsdPer1M: base.inputUsdPer1M,
    outputUsdPer1M: base.outputUsdPer1M,
    inputMPerMonth: base.inputMPerMonth,
    outputMPerMonth: base.outputMPerMonth,
    cacheHitPct: base.cacheHitPct,
    offloadPct: base.offloadPct,
    macId: base.macId,
    hoursPerDay: base.hoursPerDay,
    months: base.months,
    rate: isUsd ? 0.17 : 31,
    currency: isUsd ? 'USD' : 'JPY',
  };
}

function clampFinite(val, lo, hi, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

export function normalizeApiVsMacInput(raw = {}, fallbackCurrency = 'JPY') {
  const def = defaultApiVsMacInput(raw.currency === 'USD' ? 'USD' : fallbackCurrency);
  const tier = API_TIERS.find((t) => t.id === raw.tierId) || API_TIERS[0];
  const mac = MAC_CONFIGS.find((m) => m.id === raw.macId) || MAC_CONFIGS[0];
  const isCustom = tier.id === 'custom';

  const inputUsdPer1M = isCustom
    ? clampFinite(raw.inputUsdPer1M, 0, 200, tier.inputUsdPer1M)
    : tier.inputUsdPer1M;
  const outputUsdPer1M = isCustom
    ? clampFinite(raw.outputUsdPer1M, 0, 500, tier.outputUsdPer1M)
    : tier.outputUsdPer1M;

  return {
    tierId: tier.id,
    inputUsdPer1M: Number(inputUsdPer1M.toFixed(2)),
    outputUsdPer1M: Number(outputUsdPer1M.toFixed(2)),
    inputMPerMonth: Math.round(clampFinite(raw.inputMPerMonth, 0, 2000, def.inputMPerMonth) * 10) / 10,
    outputMPerMonth: Math.round(clampFinite(raw.outputMPerMonth, 0, 500, def.outputMPerMonth) * 10) / 10,
    cacheHitPct: Math.round(clampFinite(raw.cacheHitPct, 0, 90, def.cacheHitPct)),
    offloadPct: Math.round(clampFinite(raw.offloadPct, 10, 100, def.offloadPct)),
    macId: mac.id,
    hoursPerDay: Math.round(clampFinite(raw.hoursPerDay, 1, 24, def.hoursPerDay)),
    months: Math.round(clampFinite(raw.months, 6, 36, def.months)),
    rate: Number(clampFinite(raw.rate, 0, def.currency === 'USD' ? 2 : 120, def.rate).toFixed(def.currency === 'USD' ? 2 : 1)),
    currency: def.currency,
  };
}

export function serializeApiVsMacParams(rawInput, fallbackCurrency = 'JPY') {
  const n = normalizeApiVsMacInput(rawInput, fallbackCurrency);
  return new URLSearchParams({
    tier: n.tierId,
    inP: String(n.inputUsdPer1M),
    outP: String(n.outputUsdPer1M),
    inM: String(n.inputMPerMonth),
    outM: String(n.outputMPerMonth),
    cache: String(n.cacheHitPct),
    offload: String(n.offloadPct),
    mac: n.macId,
    hours: String(n.hoursPerDay),
    months: String(n.months),
    rate: String(n.rate),
  }).toString();
}

export function parseApiVsMacParams(searchStr, fallbackCurrency = 'JPY') {
  const params = new URLSearchParams(searchStr || '');
  const def = defaultApiVsMacInput(fallbackCurrency);
  return normalizeApiVsMacInput(
    {
      tierId: params.get('tier') ?? def.tierId,
      inputUsdPer1M: params.get('inP') ?? def.inputUsdPer1M,
      outputUsdPer1M: params.get('outP') ?? def.outputUsdPer1M,
      inputMPerMonth: params.get('inM') ?? def.inputMPerMonth,
      outputMPerMonth: params.get('outM') ?? def.outputMPerMonth,
      cacheHitPct: params.get('cache') ?? def.cacheHitPct,
      offloadPct: params.get('offload') ?? def.offloadPct,
      macId: params.get('mac') ?? def.macId,
      hoursPerDay: params.get('hours') ?? def.hoursPerDay,
      months: params.get('months') ?? def.months,
      rate: params.get('rate') ?? def.rate,
      currency: fallbackCurrency,
    },
    fallbackCurrency,
  );
}

function toDisplayMoney(usdAmount, currency) {
  if (currency === 'USD') {
    return Number(usdAmount.toFixed(2));
  }
  return Math.round(usdAmount * FX_JPY_PER_USD);
}

/**
 * クラウド API 全額利用 vs ローカル Mac mini ハイブリッド運用の月額・損益分岐を算出する。
 */
export function computeApiVsMac(rawInput = {}, fallbackCurrency = 'JPY') {
  const input = normalizeApiVsMacInput(rawInput, fallbackCurrency);
  const mac = MAC_CONFIGS.find((m) => m.id === input.macId) || MAC_CONFIGS[0];
  const isUsd = input.currency === 'USD';

  // プロンプトキャッシュ命中分は入力単価 75% 割引想定（残 25% 課金）
  const effectiveInputFactor = 1.0 - (input.cacheHitPct / 100) * 0.75;
  const cloudInputUsd = input.inputMPerMonth * input.inputUsdPer1M * effectiveInputFactor;
  const cloudOutputUsd = input.outputMPerMonth * input.outputUsdPer1M;
  const cloudMonthlyUsd = cloudInputUsd + cloudOutputUsd;
  const cloudMonthly = toDisplayMoney(cloudMonthlyUsd, input.currency);

  const residualShare = 1.0 - input.offloadPct / 100;
  const residualApiMonthlyUsd = cloudMonthlyUsd * residualShare;
  const residualApiMonthly = toDisplayMoney(residualApiMonthlyUsd, input.currency);

  const idleW = mac.idleW ?? IDLE_W;
  const macMonthlyKwh = Number(
    (((mac.loadW * input.hoursPerDay + idleW * (24 - input.hoursPerDay)) / 1000) * DAYS_PER_MONTH).toFixed(2),
  );
  const macPowerMonthly = Number((macMonthlyKwh * input.rate).toFixed(isUsd ? 2 : 0));
  const hybridMonthly = Number((residualApiMonthly + macPowerMonthly).toFixed(isUsd ? 2 : 0));

  const monthlySavings = Number((cloudMonthly - hybridMonthly).toFixed(isUsd ? 2 : 0));
  const macHardwareCost = isUsd ? mac.usd : mac.jpy;
  const breakEvenMonth = monthlySavings > 0 ? Math.ceil(macHardwareCost / monthlySavings) : null;

  const horizonCloudTotal = Number((cloudMonthly * input.months).toFixed(isUsd ? 2 : 0));
  const horizonHybridTotal = Number((macHardwareCost + hybridMonthly * input.months).toFixed(isUsd ? 2 : 0));
  const horizonNetSavings = Number((horizonCloudTotal - horizonHybridTotal).toFixed(isUsd ? 2 : 0));
  const macWinsWithinHorizon = breakEvenMonth !== null && breakEvenMonth <= input.months;

  const series = [];
  for (let m = 0; m <= input.months; m += 1) {
    series.push({
      month: m,
      cloudCum: Number((cloudMonthly * m).toFixed(isUsd ? 2 : 0)),
      hybridCum: Number((macHardwareCost + hybridMonthly * m).toFixed(isUsd ? 2 : 0)),
    });
  }

  const tierMatrix = API_TIERS.filter((t) => t.id !== 'custom').map((t) => {
    const cUsd =
      input.inputMPerMonth * t.inputUsdPer1M * effectiveInputFactor +
      input.outputMPerMonth * t.outputUsdPer1M;
    const cMonthly = toDisplayMoney(cUsd, input.currency);
    const hMonthly = Number((toDisplayMoney(cUsd * residualShare, input.currency) + macPowerMonthly).toFixed(isUsd ? 2 : 0));
    const mSave = Number((cMonthly - hMonthly).toFixed(isUsd ? 2 : 0));
    const be = mSave > 0 ? Math.ceil(macHardwareCost / mSave) : null;
    const netHorizon = Number((cMonthly * input.months - (macHardwareCost + hMonthly * input.months)).toFixed(isUsd ? 2 : 0));
    return {
      tierId: t.id,
      labelJa: t.labelJa,
      labelEn: t.labelEn,
      cloudMonthly: cMonthly,
      hybridMonthly: hMonthly,
      monthlySavings: mSave,
      breakEvenMonth: be,
      netHorizon,
    };
  });

  return {
    input,
    mac,
    cloudMonthly,
    residualApiMonthly,
    macMonthlyKwh,
    macPowerMonthly,
    hybridMonthly,
    monthlySavings,
    macHardwareCost,
    breakEvenMonth,
    horizonCloudTotal,
    horizonHybridTotal,
    horizonNetSavings,
    macWinsWithinHorizon,
    series,
    tierMatrix,
  };
}
