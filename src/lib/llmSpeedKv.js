/**
 * Apple Silicon ローカル LLM 推論速度（tok/s）・FP16 KV キャッシュ・消費電力シミュレーターの純粋計算モジュール。
 * UI や DOM に依存せず、単体テスト・SSR・ブラウザクライアントから共通利用できる。
 */

export const IDLE_W = 6;
export const DAYS_PER_MONTH = 30.4;
export const FX_JPY_PER_USD = 150;
export const RUNTIME_OVERHEAD_GB = 0.8;

/**
 * M4 Mac mini (16GB) における実測リファレンス値（比較注記用）。
 * 理論計算と実測値のギャップを誠実に表示するために保持する。
 */
export const MEASURED_M4_16GB_REFERENCE = {
  chipId: 'm4',
  ramGb: 16,
  metalLimitGb: 12.42,
  notes: [
    {
      labelJa: 'Gemma 2 27B (Q2_0 / 約 9.5 GB)',
      labelEn: 'Gemma 2 27B (Q2_0 / ~9.5 GB)',
      tokPerSec: 16.21,
      ctx1kTokPerSec: 17.67,
      ctx8kTokPerSec: 15.11,
    },
  ],
};

export const CHIPS = [
  {
    id: 'm1',
    name: 'M1',
    bandwidthGBs: 68.25,
    ramOptions: [8, 16],
    efficiency: 0.72,
    loadWatts: 18,
    measured: false,
  },
  {
    id: 'm2',
    name: 'M2',
    bandwidthGBs: 100,
    ramOptions: [8, 16, 24],
    efficiency: 0.74,
    loadWatts: 20,
    measured: false,
  },
  {
    id: 'm3',
    name: 'M3',
    bandwidthGBs: 100,
    ramOptions: [8, 16, 24],
    efficiency: 0.75,
    loadWatts: 22,
    measured: false,
  },
  {
    id: 'm4',
    name: 'M4',
    bandwidthGBs: 120,
    ramOptions: [16, 24, 32],
    efficiency: 0.78,
    loadWatts: 25,
    measured: true,
  },
  {
    id: 'm4-pro',
    name: 'M4 Pro',
    bandwidthGBs: 273,
    ramOptions: [24, 48, 64],
    efficiency: 0.80,
    loadWatts: 45,
    measured: false,
  },
  {
    id: 'm4-max',
    name: 'M4 Max',
    bandwidthGBs: 546,
    ramOptions: [36, 48, 64, 128],
    efficiency: 0.80,
    loadWatts: 72,
    measured: false,
  },
  {
    id: 'm2-ultra',
    name: 'M2 Ultra',
    bandwidthGBs: 800,
    ramOptions: [64, 128, 192],
    efficiency: 0.76,
    loadWatts: 105,
    measured: false,
  },
  {
    id: 'm5-pro',
    name: 'M5 Pro (Spec)',
    bandwidthGBs: 307,
    ramOptions: [24, 48, 64],
    efficiency: 0.80,
    loadWatts: 55,
    idleWatts: 7,
    measured: false,
  },
  {
    id: 'm5-max',
    name: 'M5 Max (Spec)',
    bandwidthGBs: 614,
    ramOptions: [36, 64, 128],
    efficiency: 0.80,
    loadWatts: 85,
    idleWatts: 12,
    measured: false,
  },
  {
    id: 'm5-ultra',
    name: 'M5 Ultra (Spec)',
    bandwidthGBs: 1228,
    ramOptions: [96, 192, 512],
    efficiency: 0.78,
    loadWatts: 150,
    idleWatts: 20,
    measured: false,
  },
  {
    id: 'rtx-5090',
    name: 'RTX 5090 32GB (Spec)',
    bandwidthGBs: 1792,
    ramOptions: [32],
    efficiency: 0.82,
    loadWatts: 575,
    idleWatts: 65,
    measured: false,
    isDiscreteGpu: true,
  },
];

export const MODELS = [
  {
    id: '7',
    paramsB: 7.5,
    labelJa: '7B / 8B クラス（日常・高速応答）',
    labelEn: '7B / 8B class (fast daily tasks)',
    kvGiBPer1k: 0.125,
  },
  {
    id: '14',
    paramsB: 14.0,
    labelJa: '14B クラス（日本語・コーディング均衡）',
    labelEn: '14B class (balanced coding & reasoning)',
    kvGiBPer1k: 0.1875,
  },
  {
    id: '27',
    paramsB: 27.0,
    labelJa: '27B クラス（高精度ローカル推論）',
    labelEn: '27B class (high-accuracy local reasoning)',
    kvGiBPer1k: 0.22,
  },
  {
    id: '32',
    paramsB: 32.0,
    labelJa: '32B クラス（長文コード・解析向け）',
    labelEn: '32B class (coding & deep analysis)',
    kvGiBPer1k: 0.25,
  },
  {
    id: '70',
    paramsB: 70.0,
    labelJa: '70B クラス（大容量スタジオ級）',
    labelEn: '70B class (workstation tier)',
    kvGiBPer1k: 0.3125,
  },
];

export const QUANTS = [
  {
    id: 'q4_k_m',
    label: 'Q4_K_M',
    noteJa: 'Q4_K_M（約 4.8 bit・実用標準）',
    noteEn: 'Q4_K_M (~4.8 bpw, balanced standard)',
    bytesPerParam: 0.60,
  },
  {
    id: 'q6_k',
    label: 'Q6_K',
    noteJa: 'Q6_K（約 6.5 bit・精度優先）',
    noteEn: 'Q6_K (~6.5 bpw, high fidelity)',
    bytesPerParam: 0.82,
  },
  {
    id: 'q8_0',
    label: 'Q8_0',
    noteJa: 'Q8_0（約 8.5 bit・ほぼ無劣化）',
    noteEn: 'Q8_0 (~8.5 bpw, near-lossless)',
    bytesPerParam: 1.06,
  },
  {
    id: 'fp16',
    label: 'FP16',
    noteJa: 'FP16（16 bit・研究・非量子化）',
    noteEn: 'FP16 (16-bit unquantized)',
    bytesPerParam: 2.00,
  },
];

export const CONTEXTS = [4, 16, 32, 64, 128];

/**
 * チップ・RAM・モデル・量子化・コンテキスト長から推論速度とメモリ・電気代を算出する。
 */
export function computeSpeedKv(rawInput = {}) {
  const chip = CHIPS.find((c) => c.id === rawInput.chipId) || CHIPS.find((c) => c.id === 'm4');
  const ramGb = chip.ramOptions.includes(Number(rawInput.ramGb))
    ? Number(rawInput.ramGb)
    : chip.ramOptions[0];
  const model = MODELS.find((m) => m.id === String(rawInput.modelB)) || MODELS[1]; // default 14B
  const quant = QUANTS.find((q) => q.id === rawInput.quantId) || QUANTS[0];
  const parsedCtx = Number(rawInput.contextK);
  const contextK = CONTEXTS.includes(parsedCtx) ? parsedCtx : 16;

  const hoursNum = Number(rawInput.hoursPerDay);
  const hoursPerDay = Number.isFinite(hoursNum) ? Math.min(24, Math.max(0, hoursNum)) : 4;
  const currency = rawInput.currency === 'USD' ? 'USD' : 'JPY';
  const defaultRate = currency === 'USD' ? 0.17 : 31;
  const rateNum = Number(rawInput.rate);
  const rate = Number.isFinite(rateNum) && rateNum >= 0 ? rateNum : defaultRate;

  // モデル重み・FP16 KV キャッシュ・推論ランタイムオーバーヘッド (GB / GiB)
  const weightsGb = Number((model.paramsB * quant.bytesPerParam).toFixed(2));
  const kvCacheGb = Number((model.kvGiBPer1k * contextK).toFixed(2));
  const totalRequiredGb = Number((weightsGb + kvCacheGb + RUNTIME_OVERHEAD_GB).toFixed(2));

  // macOS Metal 推奨作業メモリ上限（M4 16GB のみ実測値 12.42 GiB を採用、単体 GPU は VRAM 95% 目安）
  const metalLimitGb =
    chip.id === 'm4' && ramGb === 16
      ? 12.42
      : Number((ramGb * (chip.isDiscreteGpu ? 0.95 : 0.76)).toFixed(2));

  // メモリ帯域幅ベースの理論推論速度（コンテキスト増加による Attention 負荷も反映）
  const effectiveReadGb = Math.max(weightsGb + kvCacheGb * 0.5, 0.5);
  const ctxPenalty = 1 / (1 + 0.003 * Math.max(0, contextK - 4));
  const rawTokPerSec = ((chip.bandwidthGBs * chip.efficiency) / effectiveReadGb) * ctxPenalty;

  let status = 'usable';
  let effectiveTokPerSec = rawTokPerSec;

  if (totalRequiredGb > ramGb) {
    status = 'oom';
    // 物理メモリ超過時は SSD スワップにより極端に低下する目安値
    effectiveTokPerSec = Math.min(rawTokPerSec * 0.08, 0.9);
  } else if (totalRequiredGb > metalLimitGb) {
    status = 'swap_risk';
    // Metal 推奨上限超過時は圧縮・部分スワップによる速度低下ペナルティ
    effectiveTokPerSec = rawTokPerSec * 0.45;
  } else if (rawTokPerSec >= 15) {
    status = 'comfortable';
  } else if (rawTokPerSec >= 8) {
    status = 'usable';
  } else {
    status = 'slow';
  }

  const tokPerSec = Number(effectiveTokPerSec.toFixed(1));
  const theoreticalTokPerSec = Number(rawTokPerSec.toFixed(1));

  // 消費電力・電気代（高負荷時間 + 残り待機電力）
  const idleHours = 24 - hoursPerDay;
  const idleWatts = chip.idleWatts ?? IDLE_W;
  const dailyKwh = Number(((chip.loadWatts * hoursPerDay + idleWatts * idleHours) / 1000).toFixed(3));
  const dailyElectricityCost = Number((dailyKwh * rate).toFixed(currency === 'USD' ? 3 : 1));
  const monthlyElectricityCost = Number(
    (dailyElectricityCost * DAYS_PER_MONTH).toFixed(currency === 'USD' ? 2 : 0),
  );

  // 1 日の生成トークン数目安（1 時間あたり連続推論想定ではなく稼働時間のうち実効 35% デューティ比で保守見積）
  const estimatedDailyTokens =
    status === 'oom' ? 0 : Math.round(tokPerSec * hoursPerDay * 3600 * 0.35);

  const memoryHeadroomGb = Number((metalLimitGb - totalRequiredGb).toFixed(2));
  const isMeasuredConfig = Boolean(chip.measured && ramGb === 16);

  return {
    chipId: chip.id,
    chipName: chip.name,
    bandwidthGBs: chip.bandwidthGBs,
    loadWatts: chip.loadWatts,
    ramGb,
    ramOptions: chip.ramOptions,
    modelB: model.id,
    modelLabelJa: model.labelJa,
    modelLabelEn: model.labelEn,
    quantId: quant.id,
    quantLabel: quant.label,
    contextK,
    hoursPerDay,
    rate,
    currency,
    weightsGb,
    kvCacheGb,
    runtimeOverheadGb: RUNTIME_OVERHEAD_GB,
    totalRequiredGb,
    metalLimitGb,
    memoryHeadroomGb,
    theoreticalTokPerSec,
    tokPerSec,
    status,
    dailyKwh,
    dailyElectricityCost,
    monthlyElectricityCost,
    estimatedDailyTokens,
    isMeasuredConfig,
  };
}

/**
 * 全 11 チップ（各チップの代表メモリまたは選択条件互換のメモリ）の比較表データを生成する。
 */
export function compareChips(rawInput = {}) {
  const targetRam = Number(rawInput.ramGb) || 16;
  return CHIPS.map((chip) => {
    // 選択チップは選択 RAM を使い、他チップは targetRam 以上で最小の搭載可能 RAM（なければ最大 RAM）を選択
    let pickedRam = chip.ramOptions[0];
    if (chip.id === rawInput.chipId && chip.ramOptions.includes(targetRam)) {
      pickedRam = targetRam;
    } else {
      const candidate = chip.ramOptions.find((r) => r >= targetRam);
      pickedRam = candidate !== undefined ? candidate : chip.ramOptions[chip.ramOptions.length - 1];
    }
    return computeSpeedKv({
      ...rawInput,
      chipId: chip.id,
      ramGb: pickedRam,
    });
  });
}

/**
 * コンテキスト長（4k〜128k）別の KV キャッシュ増大と速度変化カーブを返す。
 */
export function contextCurve(rawInput = {}) {
  return CONTEXTS.map((contextK) =>
    computeSpeedKv({
      ...rawInput,
      contextK,
    }),
  );
}
