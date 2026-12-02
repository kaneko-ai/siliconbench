/**
 * Mac mini ローカル LLM 必要 SSD 容量＆USB 3.2 vs USB4 転送時間計算機の純粋計算モジュール。
 * UI・DOM に依存せず、SSR・クライアント・Node 単体テストから共通利用できる。
 * ※ 各転送速度（USB 3.2 10Gbps 落ち 920 MB/s、USB4 40Gbps 3,100 MB/s、内蔵参考値）および
 *   個別モデル容量は 10 進 GB・公称規格に基づく理論参考値であり、個別 SSD 製品単体の物理実測値ではありません。
 */

export const OS_APP_RESERVE_GB = 120;
export const SLC_HEADROOM_FACTOR = 1.25;

export const INTERNAL_SSD_OPTIONS = [256, 512, 1024, 2048];
export const EXTERNAL_SSD_TIERS_TB = [1, 2, 4, 8, 12, 16];

export const SSD_PRESETS = {
  entry256: {
    id: 'entry256',
    labelJa: '256GB Mac入門（7B/14B 常用）',
    labelEn: '256GB Base Mac (7B/14B starter)',
    count7b: 3,
    count14b: 2,
    count27b: 2,
    count70b: 0,
    quantId: 'q4_k_m',
    extraCacheGb: 80,
    internalSsdGb: 256,
    syncCountPerMonth: 4,
  },
  mid512: {
    id: 'mid512',
    labelJa: '512GB 複数モデル実験',
    labelEn: '512GB Multi-Model Lab',
    count7b: 4,
    count14b: 3,
    count27b: 3,
    count70b: 2,
    quantId: 'q4_k_m',
    extraCacheGb: 220,
    internalSsdGb: 512,
    syncCountPerMonth: 6,
  },
  archive70b: {
    id: 'archive70b',
    labelJa: '70B・Q8高精度アーカイブ',
    labelEn: '70B + Q8 Research Archive',
    count7b: 2,
    count14b: 3,
    count27b: 3,
    count70b: 6,
    quantId: 'q8_0',
    extraCacheGb: 350,
    internalSsdGb: 512,
    syncCountPerMonth: 8,
  },
};

export const QUANT_OPTIONS = [
  { id: 'q4_k_m', labelJa: 'Q4_K_M（標準・省容量）', labelEn: 'Q4_K_M (standard)', factor: 1.0 },
  { id: 'q6_k', labelJa: 'Q6_K（高精度）', labelEn: 'Q6_K (high fidelity)', factor: 1.37 },
  { id: 'q8_0', labelJa: 'Q8_0（ほぼ無劣化）', labelEn: 'Q8_0 (near-lossless)', factor: 1.78 },
  { id: 'fp16', labelJa: 'FP16（研究・非量子化）', labelEn: 'FP16 (unquantized)', factor: 3.33 },
];

export const BASE_MODEL_Q4_GB = {
  7: 4.5,
  14: 8.5,
  27: 16.5,
  70: 42.0,
};

export const INTERFACE_SPEEDS = [
  {
    id: 'usb32_mac_fallback',
    nameJa: 'USB 3.2 Gen 2x2製品（Mac 接続時は 10Gbps 落ち参考）',
    nameEn: 'USB 3.2 Gen 2x2 Drive on Mac (10Gbps fallback ref)',
    mbPerSec: 920,
    measured: false,
  },
  {
    id: 'usb4_40gbps',
    nameJa: 'USB4 / Thunderbolt 4（40Gbps 参考実効）',
    nameEn: 'USB4 / Thunderbolt 4 (40Gbps ref)',
    mbPerSec: 3100,
    measured: false,
  },
  {
    id: 'internal_apple_ssd',
    nameJa: 'Mac mini 内蔵 SSD（512GB+ 比較参考）',
    nameEn: 'Internal Apple SSD (512GB+ comparison ref)',
    mbPerSec: 3300,
    measured: false,
  },
];

export function defaultSsdTransferInput() {
  const p = SSD_PRESETS.entry256;
  return {
    count7b: p.count7b,
    count14b: p.count14b,
    count27b: p.count27b,
    count70b: p.count70b,
    quantId: p.quantId,
    extraCacheGb: p.extraCacheGb,
    internalSsdGb: p.internalSsdGb,
    syncCountPerMonth: p.syncCountPerMonth,
  };
}

function clampInt(val, lo, hi, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

export function normalizeSsdTransferInput(raw = {}) {
  const def = defaultSsdTransferInput();
  const quant = QUANT_OPTIONS.find((q) => q.id === raw.quantId) || QUANT_OPTIONS[0];
  const intSsd = Number(raw.internalSsdGb);
  return {
    count7b: clampInt(raw.count7b, 0, 50, def.count7b),
    count14b: clampInt(raw.count14b, 0, 50, def.count14b),
    count27b: clampInt(raw.count27b, 0, 30, def.count27b),
    count70b: clampInt(raw.count70b, 0, 20, def.count70b),
    quantId: quant.id,
    extraCacheGb: clampInt(raw.extraCacheGb, 0, 2000, def.extraCacheGb),
    internalSsdGb: INTERNAL_SSD_OPTIONS.includes(intSsd) ? intSsd : def.internalSsdGb,
    syncCountPerMonth: clampInt(raw.syncCountPerMonth, 1, 60, def.syncCountPerMonth),
  };
}

export function serializeSsdTransferParams(rawInput) {
  const n = normalizeSsdTransferInput(rawInput);
  return new URLSearchParams({
    m7: String(n.count7b),
    m14: String(n.count14b),
    m27: String(n.count27b),
    m70: String(n.count70b),
    q: n.quantId,
    cache: String(n.extraCacheGb),
    ssd: String(n.internalSsdGb),
    sync: String(n.syncCountPerMonth),
  }).toString();
}

export function parseSsdTransferParams(searchStr) {
  const params = new URLSearchParams(searchStr || '');
  const def = defaultSsdTransferInput();
  return normalizeSsdTransferInput({
    count7b: params.get('m7') ?? def.count7b,
    count14b: params.get('m14') ?? def.count14b,
    count27b: params.get('m27') ?? def.count27b,
    count70b: params.get('m70') ?? def.count70b,
    quantId: params.get('q') ?? def.quantId,
    extraCacheGb: params.get('cache') ?? def.extraCacheGb,
    internalSsdGb: params.get('ssd') ?? def.internalSsdGb,
    syncCountPerMonth: params.get('sync') ?? def.syncCountPerMonth,
  });
}

/**
 * 必要 SSD 容量・内蔵 SSD 過不足・USB 3.2 vs USB4 転送時間比較を算出する。
 */
export function computeSsdTransfer(rawInput = {}) {
  const input = normalizeSsdTransferInput(rawInput);
  const quant = QUANT_OPTIONS.find((q) => q.id === input.quantId) || QUANT_OPTIONS[0];

  const per7 = Number((BASE_MODEL_Q4_GB[7] * quant.factor).toFixed(1));
  const per14 = Number((BASE_MODEL_Q4_GB[14] * quant.factor).toFixed(1));
  const per27 = Number((BASE_MODEL_Q4_GB[27] * quant.factor).toFixed(1));
  const per70 = Number((BASE_MODEL_Q4_GB[70] * quant.factor).toFixed(1));

  const modelsTotalGb = Number(
    (
      input.count7b * per7 +
      input.count14b * per14 +
      input.count27b * per27 +
      input.count70b * per70
    ).toFixed(1),
  );
  const totalModelsCount = input.count7b + input.count14b + input.count27b + input.count70b;
  const totalRequiredGb = Number((modelsTotalGb + input.extraCacheGb).toFixed(1));

  const usableInternalGb = Math.max(0, input.internalSsdGb - OS_APP_RESERVE_GB);
  const internalHeadroomGb = Number((usableInternalGb - totalRequiredGb).toFixed(1));
  const internalShortfallGb = internalHeadroomGb < 0 ? Number(Math.abs(internalHeadroomGb).toFixed(1)) : 0;
  const fitsInternal = internalShortfallGb === 0;

  let largestModelGb = 0;
  if (input.count70b > 0) largestModelGb = per70;
  else if (input.count27b > 0) largestModelGb = per27;
  else if (input.count14b > 0) largestModelGb = per14;
  else if (input.count7b > 0) largestModelGb = per7;

  // フォーマット後の実効容量（約93%）と SLC キャッシュ余白（25%）の双方を満たす推奨 TB 帯を選定する
  const needWithSlcGb = totalRequiredGb * SLC_HEADROOM_FACTOR;
  let recommendedExternalTb = 0;
  if (!fitsInternal) {
    recommendedExternalTb = 16;
    for (const tb of EXTERNAL_SSD_TIERS_TB) {
      if (totalRequiredGb <= tb * 900 && needWithSlcGb <= tb * 930) {
        recommendedExternalTb = tb;
        break;
      }
    }
  }

  // MB/s と整合する 10 進 GB (= 1,000 MB) 換算で転送時間を計算する
  const speedComparisons = INTERFACE_SPEEDS.map((spd) => {
    const libraryTransferSec = Number(((totalRequiredGb * 1000) / spd.mbPerSec).toFixed(1));
    const libraryTransferMin = Number((libraryTransferSec / 60).toFixed(2));
    const largestLoadSec = Number(((largestModelGb * 1000) / spd.mbPerSec).toFixed(1));
    return {
      ...spd,
      libraryTransferSec,
      libraryTransferMin,
      largestLoadSec,
    };
  });

  const usb32 = speedComparisons[0];
  const usb4 = speedComparisons[1];
  const monthlySavedMinutes = Number(
    ((usb32.libraryTransferMin - usb4.libraryTransferMin) * input.syncCountPerMonth).toFixed(1),
  );
  const speedupRatio = Number((usb4.mbPerSec / usb32.mbPerSec).toFixed(2));

  return {
    input,
    quant,
    totalModelsCount,
    modelsTotalGb,
    totalRequiredGb,
    largestModelGb,
    usableInternalGb,
    internalHeadroomGb,
    internalShortfallGb,
    fitsInternal,
    recommendedExternalTb,
    speedComparisons,
    usb32Minutes: usb32.libraryTransferMin,
    usb4Minutes: usb4.libraryTransferMin,
    monthlySavedMinutes,
    speedupRatio,
  };
}
