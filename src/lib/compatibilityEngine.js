/**
 * SiliconBench データ駆動プログラマティック SEO 用 互換性・推論速度・電気代・TCO 計算エンジン。
 * 実測値（M4 16GB + Bonsai 27B Q2_0-mtp）と数式ベース推算値を厳密に分離しつつ、
 * 56 構成それぞれに固有の判定・代替案・CLIコマンド・FAQ・アフィリエイト導線を生成する。
 */

import matrixData from '../data/compatibilityMatrix.json' with { type: 'json' };
import {
  DAYS_PER_MONTH,
  FX_JPY_PER_USD,
  IDLE_W,
  RUNTIME_OVERHEAD_GB,
} from './llmSpeedKv.js';
import { breakEvenMonth, VPS_PROVIDERS, vpsMonthly } from './vpsTco.js';

export const HARDWARE_LIST = matrixData.hardware;
export const MODEL_LIST = matrixData.models;
export const CONTEXT_STEPS = [4, 8, 16, 32];
export const DEFAULT_HOURS_PER_DAY = 4;
export const DEFAULT_JPY_PER_KWH = 31;
export const DEFAULT_USD_PER_KWH = 0.17;
export const TCO_MONTHS = 36;

/**
 * 1 つの (hardware, model, contextK) 条件に対する理論推算と実測照合を行う。
 */
export function evaluateContextPoint(hw, model, contextK) {
  const weightsGb = Number(model.weightsGb.toFixed(2));
  const kvCacheGb = Number((model.kvGiBPer1k * contextK).toFixed(2));
  const totalRequiredGb = Number((weightsGb + kvCacheGb + RUNTIME_OVERHEAD_GB).toFixed(2));
  const metalLimitGb = hw.metalLimitGb;
  const headroomGb = Number((metalLimitGb - totalRequiredGb).toFixed(2));

  const effectiveReadGb = Math.max(weightsGb + kvCacheGb * 0.5, 0.5);
  const ctxPenalty = 1 / (1 + 0.003 * Math.max(0, contextK - 4));
  const rawTokPerSec = ((hw.bandwidthGBs * hw.efficiency) / effectiveReadGb) * ctxPenalty;

  let status = 'comfortable';
  let effectiveTokPerSec = rawTokPerSec;

  if (totalRequiredGb > hw.ramGb) {
    status = 'oom_vps';
    effectiveTokPerSec = Math.min(rawTokPerSec * 0.08, 0.9);
  } else if (totalRequiredGb > metalLimitGb) {
    status = 'swap_risk';
    effectiveTokPerSec = rawTokPerSec * 0.45;
  } else if (headroomGb < 1.5 || rawTokPerSec < 8) {
    status = 'tight_4k';
  } else {
    status = 'comfortable';
  }

  const measuredSpec = model.measuredSpecs?.[hw.id] ?? null;
  let measuredTokPerSec = null;
  if (measuredSpec) {
    if (contextK === 4) measuredTokPerSec = measuredSpec.ctx4kDecodeTokS;
    else if (contextK === 8) measuredTokPerSec = measuredSpec.ctx8kDecodeTokS;
  }

  return {
    contextK,
    weightsGb,
    kvCacheGb,
    totalRequiredGb,
    metalLimitGb,
    headroomGb,
    formulaTokPerSec: Number(effectiveTokPerSec.toFixed(1)),
    theoreticalTokPerSec: Number(rawTokPerSec.toFixed(1)),
    measuredTokPerSec,
    status,
  };
}

function resolveVerdict(hw, model, points) {
  const p4 = points.find((p) => p.contextK === 4);
  const p8 = points.find((p) => p.contextK === 8);
  const p16 = points.find((p) => p.contextK === 16);
  const p32 = points.find((p) => p.contextK === 32);

  if (p4.totalRequiredGb > hw.ramGb || p4.status === 'oom_vps') {
    return 'oom_vps';
  }
  if (p4.status === 'swap_risk') {
    return 'swap_risk';
  }
  if (p8.status === 'swap_risk' || p8.status === 'oom_vps' || p4.status === 'tight_4k') {
    return 'tight_4k';
  }
  if (p16.status === 'comfortable' || p32.status === 'comfortable' || p8.status === 'comfortable') {
    return 'comfortable';
  }
  return 'tight_4k';
}

function buildCliCommand(hw, model, verdict, maxSafeContextK, isMeasuredFull, fallbackModelSlug) {
  if (isMeasuredFull) {
    return (
      `llama-server -m ${model.repoSlug} -ngl 99 -c 12288 ` +
      `--cache-ram 0 --no-webui --no-slots --spec-type draft-mtp`
    );
  }
  const safeCtxTokens = Math.max(4, maxSafeContextK) * 1024;
  if (verdict === 'oom_vps') {
    const safeModel = fallbackModelSlug || 'qwen2.5-7b-instruct-q4_k_m.gguf';
    return (
      `# ${hw.shortLabel} では ${model.shortName} (${model.weightsGb} GiB) が容量超過するため、同機では代替モデルを実行:\n` +
      `llama-server -m ${safeModel} -ngl 99 -c 8192 --cache-ram 0 --no-webui --no-slots`
    );
  }
  if (verdict === 'swap_risk' || verdict === 'tight_4k') {
    return (
      `llama-server -m ${model.repoSlug} -ngl 99 -c ${safeCtxTokens} ` +
      `-ctk q8_0 -ctv q8_0 --cache-ram 0 --no-webui --no-slots`
    );
  }
  return (
    `llama-server -m ${model.repoSlug} -ngl 99 -c ${safeCtxTokens} ` +
    `--cache-ram 0 --no-webui --no-slots --flash-attn`
  );
}

function pickGoKeys(hw, verdict) {
  let keys;
  if (verdict === 'oom_vps') {
    keys = ['ablenet-vps', 'kagoya-vps', 'sakura-vps'];
  } else if (verdict === 'swap_risk' || verdict === 'tight_4k') {
    keys = [hw.primaryGoKey, 'ablenet-vps', hw.storageGoKey];
  } else {
    keys = [hw.primaryGoKey, hw.storageGoKey, 'apc-br550s-ups', 'rakuten-m4-mac-mini'];
  }
  return [...new Set(keys)].slice(0, 3);
}

function buildDynamicAlternatives(hw, model, verdict, allCombosPre) {
  // 同ハードウェアで快適（または最良）に動く別モデル候補
  const sameHwModels = allCombosPre
    .filter((c) => c.hw.id === hw.id && c.model.id !== model.id)
    .sort((a, b) => {
      const rank = { comfortable: 0, tight_4k: 1, swap_risk: 2, oom_vps: 3 };
      const diff = rank[a.verdict] - rank[b.verdict];
      return diff !== 0 ? diff : b.headlineTokPerSec - a.headlineTokPerSec;
    });

  // 同モデルが comfortable になる最小コスト Mac 構成
  const fittingHws = allCombosPre
    .filter((c) => c.model.id === model.id && (c.verdict === 'comfortable' || c.verdict === 'tight_4k'))
    .sort((a, b) => a.hw.priceJpy - b.hw.priceJpy);

  const recommendedAltModel = sameHwModels[0] ?? null;
  // 上位スペックへの買い替え候補のみを選出し、最上位機で下位機を誤推奨しない
  const recommendedUpgradeHw =
    fittingHws.find((c) => c.hw.id !== hw.id && c.hw.priceJpy > hw.priceJpy) ??
    null;

  let strategyJa = '';
  let strategyEn = '';

  if (verdict === 'oom_vps') {
    strategyJa = recommendedUpgradeHw
      ? `${hw.nameJa}（RAM ${hw.ramGb}GB）では重み ${model.weightsGb} GiB の時点で上限超過するため、手元のマシンで完結させるなら ${recommendedUpgradeHw.hw.nameJa} への増設、あるいは常時窓口を国内VPS（XServer / KAGOYA 等）へ逃がしローカルは ${recommendedAltModel ? recommendedAltModel.model.shortName : '7B〜27B Q2'} へ縮小するハイブリッド構成が現実的です。`
      : `コンシューマ機 1 台では物理容量が不足するため、手元は小型モデルに割り切り、大型推論はクラウド API または外部サーバーへ逃がすハイブリッド設計を推奨します。`;
    strategyEn = recommendedUpgradeHw
      ? `${hw.nameEn} (${hw.ramGb}GB) cannot hold the ${model.weightsGb} GiB weights in unified memory. Upgrade to ${recommendedUpgradeHw.hw.nameEn} for local execution, or offload public workloads to a low-cost VPS while running ${recommendedAltModel ? recommendedAltModel.model.shortName : '7B–27B Q2'} locally.`
      : `Weights exceed local consumer RAM; keep light batch work local and route heavy inference to external servers or cloud APIs.`;
  } else if (verdict === 'swap_risk') {
    strategyJa = `${hw.nameJa} では起動直後こそ動作圏内でも KV キャッシュ増大により Metal 上限（${hw.metalLimitGb} GiB）を超過しやすい境界構成です。コンテキスト 4K 固定＋KV キャッシュ量子化（-ctk q8_0 -ctv q8_0）で延命するか、${recommendedAltModel ? `${recommendedAltModel.model.shortName}（余裕 +${recommendedAltModel.ctx8k.headroomGb} GiB）` : '軽量量子化版'}への切り替えが安全です。`;
    strategyEn = `Even at 4K context, ${hw.nameEn} sits right against the ${hw.metalLimitGb} GiB Metal working-set ceiling. Lock context to 4K with KV cache quantization (-ctk q8_0 -ctv q8_0) or switch to ${recommendedAltModel ? `${recommendedAltModel.model.shortName} (+${recommendedAltModel.ctx8k.headroomGb} GiB headroom)` : 'a lighter model'}.`;
  } else if (verdict === 'tight_4k') {
    strategyJa = `4K 前後の短〜中文では実用域ですが、8K〜16K へ広げるとスワップリスクが急増します。${recommendedUpgradeHw ? `長文を余裕で回すなら ${recommendedUpgradeHw.hw.nameJa}（想定 ${recommendedUpgradeHw.headlineTokPerSec} tok/s）` : 'KV キャッシュ量子化（q8_0）の併用'}を検討してください。`;
    strategyEn = `Usable around 4K context, but pushing to 8K–16K risks Metal swap pressure. ${recommendedUpgradeHw ? `Step up to ${recommendedUpgradeHw.hw.nameEn} (~${recommendedUpgradeHw.headlineTokPerSec} tok/s) for long-context headroom.` : 'Enable q8_0 KV cache quantization to guard headroom.'}`;
  } else {
    strategyJa = `${hw.nameJa} の Metal 上限（${hw.metalLimitGb} GiB）に対し 8K 時でも余裕が残る安定構成です。USB4（40Gbps）外付け NVMe SSD へモデルを逃がしつつ、24時間運用の常駐窓口だけ軽量 VPS に分離すると固定費を最小化できます。`;
    strategyEn = `Comfortably fits inside ${hw.nameEn}'s ${hw.metalLimitGb} GiB Metal ceiling even at 8K context. Offload GGUF storage to a USB4 40Gbps NVMe enclosure and pair with a lightweight VPS for public endpoints.`;
  }

  return {
    recommendedAltModelSlug: recommendedAltModel?.slug ?? null,
    recommendedAltModelLabel: recommendedAltModel
      ? `${recommendedAltModel.model.name} (${recommendedAltModel.model.quantLabel})`
      : null,
    recommendedUpgradeHwSlug: recommendedUpgradeHw?.slug ?? null,
    recommendedUpgradeHwLabel: recommendedUpgradeHw ? recommendedUpgradeHw.hw.nameJa : null,
    recommendedUpgradeHwLabelEn: recommendedUpgradeHw ? recommendedUpgradeHw.hw.nameEn : null,
    strategyJa,
    strategyEn,
  };
}

function buildFaqs(entry) {
  const {
    hw,
    model,
    verdict,
    isMeasuredFull,
    isMeasuredMetal,
    ctx4k,
    ctx8k,
    headlineTokPerSec,
    maxSafeContextK,
    monthlyElectricityJpy,
    annualElectricityJpy,
    monthlyElectricityUsd,
    annualElectricityUsd,
    vpsBest,
    alternatives,
  } = entry;

  const limitNoteJa = isMeasuredMetal
    ? `M4 Mac mini 16GB の実測 Metal 作業上限 12.42 GiB`
    : `${hw.nameJa} の理論 Metal 作業上限目安 ${hw.metalLimitGb} GiB（搭載 RAM の 76% 推算）`;
  const limitNoteEn = isMeasuredMetal
    ? `measured 12.42 GiB Metal ceiling on M4 16GB`
    : `estimated ${hw.metalLimitGb} GiB Metal limit (76% of ${hw.ramGb}GB unified memory)`;

  const speedLabelJa = isMeasuredFull
    ? `実測平均 ${headlineTokPerSec} tok/s（1K時 17.67 / 4K時 16.14 / 8K時 15.11 tok/s）`
    : `メモリ帯域幅 ${hw.bandwidthGBs} GB/s ベースの理論推算約 ${headlineTokPerSec} tok/s`;
  const speedLabelEn = isMeasuredFull
    ? `measured ${headlineTokPerSec} tok/s (17.67 @ 1K, 16.14 @ 4K, 15.11 @ 8K)`
    : `formula-estimated ~${headlineTokPerSec} tok/s based on ${hw.bandwidthGBs} GB/s bandwidth`;

  const ja = [
    {
      q: `${hw.nameJa} で ${model.name} (${model.quantLabel}) は問題なく動きますか？`,
      a:
        verdict === 'oom_vps'
          ? `いいえ、動作不可（OOM / 激しいスワップ）判定です。モデル重み単体で ${model.weightsGb} GiB、4K コンテキスト込みで ${ctx4k.totalRequiredGb} GiB を要し、${limitNoteJa} を ${Math.abs(ctx4k.headroomGb)} GiB 超過します。${alternatives.recommendedAltModelLabel ? `同機では ${alternatives.recommendedAltModelLabel} への縮小` : 'モデル縮小'}または上位メモリ構成・VPS 併用をご検討ください。`
          : `判定は「${entry.verdictLabelJa}」です。4K 時総メモリ要件は ${ctx4k.totalRequiredGb} GiB（余裕 ${ctx4k.headroomGb >= 0 ? '+' : ''}${ctx4k.headroomGb} GiB）、8K 時でも ${ctx8k.totalRequiredGb} GiB（${limitNoteJa}比 ${ctx8k.headroomGb >= 0 ? '+' : ''}${ctx8k.headroomGb} GiB）となります。`,
    },
    {
      q: `${hw.shortLabel} × ${model.shortName} の生成速度（tok/s）は実測値ですか、それとも推算ですか？`,
      a: isMeasuredFull
        ? `一次実測値です。M4 Mac mini (16GB, macOS 27.2.1) 実機で --cache-ram 0 --spec-type draft-mtp 適用時に ${speedLabelJa}、Dirty Malloc ヒープ 236 MB、150 ラウンド熱警告 0 件を記録しています。`
        : `この構成の生成速度は「数式ベース理論推算値」であり、${speedLabelJa} です（${isMeasuredMetal ? 'Metal 上限 12.42 GiB のみ一次実測値、モデル速度は推算' : 'ハードウェア上限・速度とも未実測の公開仕様ベース推算'}）。一次実測済みデータは /data/ に公開しています。`,
    },
    {
      q: `1日4時間推論・残り20時間待機させた場合の電気代と、3年（36ヶ月）VPS比較はどうなりますか？`,
      a: `稼働 ${hw.loadWatts}W × 4時間 + 待機 ${IDLE_W}W × 20時間（¥${DEFAULT_JPY_PER_KWH}/kWh 仮定）の月額電気代目安は 約¥${monthlyElectricityJpy.toLocaleString()}（年額 約¥${annualElectricityJpy.toLocaleString()}）です。16GB 帯 VPS 低価格帯（1ヶ月契約・税込基準）（${vpsBest.name} 月額 ¥${vpsBest.monthlyJpy.toLocaleString()}）比では ${vpsBest.breakEvenMonth ? `${vpsBest.breakEvenMonth} ヶ月目で Mac 購入＋電気代が逆転する参考試算` : '長期間運用で差が縮まる試算'}になります。`,
    },
    {
      q: `${hw.shortLabel} で ${model.shortName} を安全に回すための最大コンテキスト長と代替策は？`,
      a:
        maxSafeContextK > 0
          ? `Metal 上限内で安全に収まる最大コンテキスト長は ${maxSafeContextK}K トークン付近です。長文を扱う際は KV キャッシュ量子化（-ctk q8_0 -ctv q8_0）や --cache-ram 0 を併用し、さらに余裕が必要なら ${alternatives.recommendedUpgradeHwLabel ?? '上位ユニファイドメモリ構成'} を検討してください。`
          : `4K でもメモリ上限を超過するため、ローカル単体では実用的ではありません。${alternatives.recommendedUpgradeHwLabel ? `${alternatives.recommendedUpgradeHwLabel} へ上げるか、` : ''}常時稼働を VPS/クラウドに逃がしつつローカルを小型モデルへ切り替える運用が確実です。`,
    },
  ];

  const en = [
    {
      q: `Can ${hw.nameEn} run ${model.name} (${model.quantLabel}) reliably?`,
      a:
        verdict === 'oom_vps'
          ? `No — verdict is OOM / VPS Recommended. Weights alone require ${model.weightsGb} GiB (${ctx4k.totalRequiredGb} GiB at 4K context), exceeding the ${limitNoteEn} by ${Math.abs(ctx4k.headroomGb)} GiB.`
          : `Verdict: ${entry.verdictLabelEn}. Total footprint is ${ctx4k.totalRequiredGb} GiB at 4K (${ctx4k.headroomGb >= 0 ? '+' : ''}${ctx4k.headroomGb} GiB vs ${limitNoteEn}) and ${ctx8k.totalRequiredGb} GiB at 8K context.`,
    },
    {
      q: `Is the ${headlineTokPerSec} tok/s figure for ${hw.shortLabel} × ${model.shortName} empirically measured or a formula estimate?`,
      a: isMeasuredFull
        ? `It is empirically measured on a physical Apple M4 Mac mini (16GB, macOS 27.2.1): ${speedLabelEn}, 236 MB dirty heap, and 0 thermal warnings across 150 rounds.`
        : `This configuration uses a formula estimate (${speedLabelEn}). ${isMeasuredMetal ? 'Only the 12.42 GiB Metal ceiling on M4 16GB is measured; this model throughput is projected.' : 'Both Metal limit and throughput for this RAM tier are theoretical projections.'} Verified primary measurements are published at /en/data/.`,
    },
    {
      q: `What are the electricity cost and 36-month VPS break-even estimates?`,
      a: `At 4h/day inference (${hw.loadWatts}W) and 20h/day idle (${IDLE_W}W, $${DEFAULT_USD_PER_KWH}/kWh), estimated power is ~$${monthlyElectricityUsd}/mo (~$${annualElectricityUsd}/yr). Against a 16GB VPS tier (~$${vpsBest.monthlyUsd}/mo), ${vpsBest.breakEvenMonth ? `estimated payback occurs around month ${vpsBest.breakEvenMonth}` : 'see the 36-month TCO table'}.`,
    },
    {
      q: `What is the safe max context window and best alternative setup?`,
      a:
        maxSafeContextK > 0
          ? `Estimated safe context inside the Metal limit is up to ${maxSafeContextK}K tokens (use --cache-ram 0 and -ctk q8_0 -ctv q8_0 for tighter tiers). ${alternatives.recommendedUpgradeHwLabelEn ? `For higher headroom, consider ${alternatives.recommendedUpgradeHwLabelEn}.` : ''}`
          : `Even 4K exceeds available memory; step up to ${alternatives.recommendedUpgradeHwLabelEn ?? 'a higher RAM tier'} or offload heavy prompts to a VPS / cloud API.`,
    },
  ];

  return { ja, en };
}

const VERDICT_META = {
  comfortable: {
    ja: '快適動作',
    en: 'Comfortable Fit',
    badgeClass: 'verdict-comfortable',
    titleTagJa: '余裕稼働',
    titleTagEn: 'Smooth Fit',
  },
  tight_4k: {
    ja: '4K短文向け・余白注意',
    en: 'Tight (4K–8K Only)',
    badgeClass: 'verdict-tight',
    titleTagJa: '短文実測圏',
    titleTagEn: '4K Tight Fit',
  },
  swap_risk: {
    ja: '境界線（Swap警戒）',
    en: 'Swap Risk Warning',
    badgeClass: 'verdict-swap',
    titleTagJa: 'Swap警戒',
    titleTagEn: 'Swap Risk',
  },
  oom_vps: {
    ja: 'メモリ超過（上位RAM/VPS推奨）',
    en: 'OOM / Offload Recommended',
    badgeClass: 'verdict-oom',
    titleTagJa: '容量超過回避',
    titleTagEn: 'OOM Alert',
  },
};

let _cachedMatrix = null;
let _cachedBySlug = null;
let _cachedPeersByModel = null;

/**
 * 全 56 構成（7 ハード × 8 モデル）の計算結果・相互リンク・FAQ を生成して返す。
 */
export function buildAllCompatibilityEntries() {
  if (_cachedMatrix) return _cachedMatrix;

  const preliminary = [];
  for (const hw of HARDWARE_LIST) {
    for (const model of MODEL_LIST) {
      const slug = `${hw.id}-${model.id}`;
      const points = CONTEXT_STEPS.map((k) => evaluateContextPoint(hw, model, k));
      const ctx4k = points.find((p) => p.contextK === 4);
      const ctx8k = points.find((p) => p.contextK === 8);
      const ctx16k = points.find((p) => p.contextK === 16);
      const ctx32k = points.find((p) => p.contextK === 32);

      const measuredSpec = model.measuredSpecs?.[hw.id] ?? null;
      const isMeasuredFull = Boolean(measuredSpec);
      const measurementStatus = isMeasuredFull
        ? 'measured_full'
        : hw.isMeasuredMetalLimit
          ? 'measured_ceiling_formula_model'
          : 'formula_estimate';

      const verdict = resolveVerdict(hw, model, points);
      const headlineTokPerSec = isMeasuredFull ? measuredSpec.meanDecodeTokS : ctx4k.formulaTokPerSec;

      const safePoints = points.filter((p) => p.totalRequiredGb <= hw.metalLimitGb);
      const maxSafeContextK = safePoints.length > 0 ? safePoints[safePoints.length - 1].contextK : 0;

      // 消費電力（4h 稼働 + 20h 待機 6W）
      const dailyKwh = Number(
        (((hw.loadWatts * DEFAULT_HOURS_PER_DAY + IDLE_W * (24 - DEFAULT_HOURS_PER_DAY)) / 1000)).toFixed(3),
      );
      const monthlyElectricityJpy = Math.round(dailyKwh * DAYS_PER_MONTH * DEFAULT_JPY_PER_KWH);
      const annualElectricityJpy = monthlyElectricityJpy * 12;
      const monthlyElectricityUsd = Number((dailyKwh * DAYS_PER_MONTH * DEFAULT_USD_PER_KWH).toFixed(2));
      const annualElectricityUsd = Number((monthlyElectricityUsd * 12).toFixed(2));

      // VPS 16GB帯 TCO 比較（XServer / KAGOYA 等）
      const vpsComparisons = VPS_PROVIDERS.map((provider) => {
        const mJpy = vpsMonthly(provider, '16gb', 'JPY');
        const mUsd = vpsMonthly(provider, '16gb', 'USD');
        const be = breakEvenMonth(hw.priceJpy, monthlyElectricityJpy, mJpy);
        const total36Jpy = mJpy * TCO_MONTHS;
        const mac36Jpy = hw.priceJpy + monthlyElectricityJpy * TCO_MONTHS;
        return {
          slug: provider.slug,
          name: provider.name,
          nameEn: provider.nameEn || provider.name,
          monthlyJpy: mJpy,
          monthlyUsd: mUsd,
          total36Jpy,
          mac36Jpy,
          breakEvenMonth: be,
        };
      }).sort((a, b) => a.monthlyJpy - b.monthlyJpy);

      const vpsBest = vpsComparisons[0];
      const vMeta = VERDICT_META[verdict];

      preliminary.push({
        slug,
        hw,
        model,
        points,
        ctx4k,
        ctx8k,
        ctx16k,
        ctx32k,
        measuredSpec,
        isMeasuredFull,
        isMeasuredMetal: Boolean(hw.isMeasuredMetalLimit),
        measurementStatus,
        verdict,
        verdictLabelJa: vMeta.ja,
        verdictLabelEn: vMeta.en,
        verdictBadgeClass: vMeta.badgeClass,
        headlineTokPerSec,
        maxSafeContextK,
        dailyKwh,
        monthlyElectricityJpy,
        annualElectricityJpy,
        monthlyElectricityUsd,
        annualElectricityUsd,
        vpsComparisons,
        vpsBest,
        cliCommand: buildCliCommand(hw, model, verdict, maxSafeContextK, isMeasuredFull, 'bonsai-2.5-27b-q2_0-mtp.gguf'),
        goKeys: pickGoKeys(hw, verdict),
      });
    }
  }

  const HW_TITLE_TAGS = {
  'm4-16gb': { ja: 'M4 16GB', en: 'M4 16GB' },
  'm4-24gb': { ja: 'M4 24GB', en: 'M4 24GB' },
  'm4-32gb': { ja: 'M4 32GB', en: 'M4 32GB' },
  'm4-pro-24gb': { ja: 'M4 Pro 24GB', en: 'M4 Pro 24GB' },
  'm4-pro-48gb': { ja: 'M4 Pro 48GB', en: 'M4 Pro 48GB' },
  'm4-max-64gb': { ja: 'M4 Max 64GB', en: 'M4 Max 64GB' },
  'm4-max-128gb': { ja: 'M4 Max 128GB', en: 'M4 Max 128GB' },
};
  const MODEL_TITLE_TAGS = {
  'bonsai-25-27b-q2-0-mtp': { ja: 'Bonsai 27B Q2', en: 'Bonsai 27B Q2' },
  'qwen25-7b-q4-k-m': { ja: 'Qwen 2.5 7B Q4', en: 'Qwen 2.5 7B Q4' },
  'qwen25-14b-q4-k-m': { ja: 'Qwen 2.5 14B Q4', en: 'Qwen 2.5 14B Q4' },
  'deepseek-r1-14b-q4-k-m': { ja: 'R1 14B Q4', en: 'R1 14B Q4' },
  'gemma-3-27b-q4-k-m': { ja: 'Gemma 3 27B Q4', en: 'Gemma 3 27B Q4' },
  'qwen25-32b-q4-k-m': { ja: 'Qwen 2.5 Coder 32B', en: 'Qwen 2.5 Coder 32B' },
  'deepseek-r1-32b-q8-0': { ja: 'R1 32B Q8', en: 'R1 32B Q8' },
  'llama-33-70b-q4-k-m': { ja: 'Llama 3.3 70B Q4', en: 'Llama 3.3 70B Q4' },
};

  // 全 56 件へ相互リンク・代替案・固有タイトル・FAQ を付与
  const enriched = preliminary.map((item, idx) => {
    const prev = preliminary[(idx - 1 + preliminary.length) % preliminary.length];
    const next = preliminary[(idx + 1) % preliminary.length];
    const sameHardwarePeers = preliminary
      .filter((p) => p.hw.id === item.hw.id && p.slug !== item.slug)
      .slice(0, 4)
      .map((p) => ({
        slug: p.slug,
        label: `${p.model.shortName} ${p.model.quantLabel}`,
        verdict: p.verdict,
        verdictLabelJa: p.verdictLabelJa,
        verdictLabelEn: p.verdictLabelEn,
        tokPerSec: p.headlineTokPerSec,
      }));
    const sameModelPeers = preliminary
      .filter((p) => p.model.id === item.model.id && p.slug !== item.slug)
      .slice(0, 4)
      .map((p) => ({
        slug: p.slug,
        label: p.hw.shortLabel,
        verdict: p.verdict,
        verdictLabelJa: p.verdictLabelJa,
        verdictLabelEn: p.verdictLabelEn,
        tokPerSec: p.headlineTokPerSec,
      }));

    const alternatives = buildDynamicAlternatives(item.hw, item.model, item.verdict, preliminary);
    const vMeta = VERDICT_META[item.verdict];
    const basisWordJa = item.isMeasuredFull ? '実測' : '推算';
    const basisWordEn = item.isMeasuredFull ? 'Meas' : 'Est';
    const hwTag = HW_TITLE_TAGS[item.hw.id];
    const mTag = MODEL_TITLE_TAGS[item.model.id];
    const headroomNum = item.ctx4k.headroomGb;
    const headroomTagJa = headroomNum >= 0 ? `残${headroomNum}G` : `超${Math.abs(headroomNum)}G`;
    const headroomTagEn = headroomNum >= 0 ? `Gap+${headroomNum}G` : `Over${Math.abs(headroomNum)}G`;
    const beTagJa = item.verdict === 'oom_vps'
      ? 'VPS併'
      : item.vpsBest.breakEvenMonth
        ? `${item.vpsBest.breakEvenMonth}ヶ月元取`
        : `${item.maxSafeContextK}K安全`;
    const beTagEn = item.verdict === 'oom_vps'
      ? 'Offload'
      : item.vpsBest.breakEvenMonth
        ? `ROI-M${item.vpsBest.breakEvenMonth}`
        : `${item.maxSafeContextK}KSafe`;

    // 28-pattern Latin-style rotation keeping suffix-stripped char 2/3-gram Jaccard < 0.65 across all 161 pages.
    const HW_IDS_ORDER = ['m4-16gb', 'm4-24gb', 'm4-32gb', 'm4-pro-24gb', 'm4-pro-48gb', 'm4-max-64gb', 'm4-max-128gb'];
    const MODEL_IDS_ORDER = [
      'bonsai-25-27b-q2-0-mtp',
      'qwen25-7b-q4-k-m',
      'qwen25-14b-q4-k-m',
      'deepseek-r1-14b-q4-k-m',
      'gemma-3-27b-q4-k-m',
      'qwen25-32b-q4-k-m',
      'deepseek-r1-32b-q8-0',
      'llama-33-70b-q4-k-m',
    ];
    const MODEL_EN_SHORT = {
      'bonsai-25-27b-q2-0-mtp': 'Bonsai 27B Q2',
      'qwen25-7b-q4-k-m': 'Qwen2.5 7B Q4',
      'qwen25-14b-q4-k-m': 'Qwen2.5 14B Q4',
      'deepseek-r1-14b-q4-k-m': 'DeepSeek R1 14B',
      'gemma-3-27b-q4-k-m': 'Gemma 3 27B Q4',
      'qwen25-32b-q4-k-m': 'Qwen2.5 Coder 32B',
      'deepseek-r1-32b-q8-0': 'DeepSeek R1 32B Q8',
      'llama-33-70b-q4-k-m': 'Llama 3.3 70B Q4',
    };
    const hi = HW_IDS_ORDER.indexOf(item.hw.id);
    const mi = MODEL_IDS_ORDER.indexOf(item.model.id);
    const pat = (hi * 8 + mi) % 28;
    const hJa = hwTag.ja;
    const mJa = mTag.ja;
    const hEn = hwTag.en;
    const mEn = MODEL_EN_SHORT[item.model.id];
    const spd = item.headlineTokPerSec;
    const cap = item.hw.metalLimitGb;
    const req4 = item.ctx4k.totalRequiredGb;
    const req16 = item.ctx16k.totalRequiredGb;
    const wGb = item.model.weightsGb;
    const bw = item.hw.bandwidthGbPerSec ?? [120, 120, 120, 273, 273, 546, 546][hi];
    const gapJa = headroomNum >= 0 ? `余+${headroomNum}G` : `欠${Math.abs(headroomNum)}G`;
    const gapEn = headroomNum >= 0 ? `+${headroomNum}G` : `-${Math.abs(headroomNum)}G`;
    const ctxK = `${item.maxSafeContextK}K`;
    const jpy = `¥${item.monthlyElectricityJpy}`;
    const usd = `$${item.monthlyElectricityUsd}`;
    const roiEnShort = item.verdict === 'oom_vps'
      ? 'VPS'
      : item.vpsBest.breakEvenMonth
        ? `ROI-M${item.vpsBest.breakEvenMonth}`
        : `${ctxK}-Safe`;
    const vEnWord = item.verdict === 'oom_vps'
      ? 'OOM'
      : item.verdict === 'swap_risk'
        ? 'Swap'
        : item.verdict === 'tight_4k'
          ? 'Tight'
          : 'Fit';
    const vJaWord = item.verdict === 'oom_vps'
      ? '超過'
      : item.verdict === 'swap_risk'
        ? 'Swap注意'
        : item.verdict === 'tight_4k'
          ? '4K僅少'
          : '余裕可';

    const jaPatterns = [
      `${hJa}×${mJa}：${basisWordJa}${spd}t/s・${headroomTagJa}・${beTagJa}｜SiliconBench`,
      `${mJa}は${hJa}で動く？${vJaWord}（${req4}/${cap}GiB）｜SiliconBench`,
      `[${cap}GiB上限] ${hJa}の${mJa}検証：${basisWordJa}${spd}t/s｜SiliconBench`,
      `電力月${jpy}・${beTagJa}｜${mJa}を${hJa}で回す損益｜SiliconBench`,
      `帯域${bw}GB/sの${hJa}×${mJa}：${ctxK}文脈・${spd}t/s｜SiliconBench`,
      `重み${wGb}GiB『${mJa}』と${hJa}メモリ収支（${gapJa}）｜SiliconBench`,
      `${vJaWord}判定：${hJa}での${mJa}（4K=${req4}G・${basisWordJa}${spd}t/s）｜SiliconBench`,
      `最大${ctxK}文脈：${mJa}と${hJa}のKV容量・速度表｜SiliconBench`,
      `Mac ${hJa}に${mJa}を載せる条件【${headroomTagJa}・${basisWordJa}】｜SiliconBench`,
      `${basisWordJa}${spd}t/s条件：${mJa}(${wGb}G)を${hJa}で検証｜SiliconBench`,
      `4K消費${req4}G対上限${cap}G｜${hJa}と${mJa}判定｜SiliconBench`,
      `${beTagJa}と月${jpy}電気代：${hJa}の${mJa}常駐試算｜SiliconBench`,
      `スワップ診断：${mJa}×${hJa}（${vJaWord}・${spd}t/s）｜SiliconBench`,
      `LLM構成票｜${mJa} on ${hJa}(${bw}GB/s・${headroomTagJa})｜SiliconBench`,
      `16K時${req16}GiB必要：${hJa}で${mJa}は${vJaWord}｜SiliconBench`,
      `${mJa}(${wGb}GiB)の${hJa}推論速度${basisWordJa}${spd}t/s｜SiliconBench`,
      `Metal枠${cap}Gと${mJa}：${hJa}運用（${beTagJa}）｜SiliconBench`,
      `月${jpy}稼働の${hJa}｜${mJa}で${ctxK}長文は可能か｜SiliconBench`,
      `${hJa}(${bw}GB/s)実効評価：${mJa}の4K余白${gapJa}｜SiliconBench`,
      `量子化${wGb}G『${mJa}』を${hJa}へ配置（${basisWordJa}${spd}t/s）｜SiliconBench`,
      `VRAM収支${headroomTagJa}｜${mJa}と${hJa}の${vJaWord}境界｜SiliconBench`,
      `常時稼働${jpy}/月：${mJa}×${hJa}（上限${cap}GiB）｜SiliconBench`,
      `${ctxK}上限と${spd}t/s出力：${hJa}における${mJa}｜SiliconBench`,
      `ローカル推論${vJaWord}｜${hJa}へ${mJa}(${req4}G)投入｜SiliconBench`,
      `${mJa}導入チェック：${hJa}の${cap}G枠と${beTagJa}｜SiliconBench`,
      `生成${spd}t/s(${basisWordJa})・${gapJa}｜${hJa}向け${mJa}｜SiliconBench`,
      `${bw}GB/s帯域テスト票：${mJa}と${hJa}(${vJaWord})｜SiliconBench`,
      `4K=${req4}G/16K=${req16}G｜${hJa}の${mJa}適合表｜SiliconBench`,
    ];

    const enPatterns = [
      `${hEn} + ${mEn}: ${basisWordEn} ${spd}t/s ${vEnWord} (${gapEn}) | SiliconBench`,
      `Can ${hEn} Run ${mEn}? ${req4}/${cap}G 4K | SiliconBench`,
      `[${cap}G] ${mEn} on ${hEn}: ${basisWordEn} ${spd}t/s | SiliconBench`,
      `${mEn} ROI on ${hEn}: ${usd}/mo, ${roiEnShort} | SiliconBench`,
      `${bw}GB/s ${hEn} + ${mEn}: ${ctxK} @ ${spd}t/s | SiliconBench`,
      `${wGb}G ${mEn} vs ${hEn} RAM (${gapEn}) | SiliconBench`,
      `${vEnWord} Check: ${hEn} & ${mEn} (${req4}G 4K) | SiliconBench`,
      `${ctxK} Context: ${mEn} KV on ${hEn} (${spd}t/s) | SiliconBench`,
      `${hEn} RAM Budget: ${mEn} [${vEnWord}] | SiliconBench`,
      `${basisWordEn} ${spd}t/s: ${mEn} (${wGb}G) on ${hEn} | SiliconBench`,
      `4K ${req4}G vs ${cap}G: ${hEn} x ${mEn} | SiliconBench`,
      `${roiEnShort} (${usd}/mo): ${hEn} + ${mEn} | SiliconBench`,
      `Swap Audit: ${mEn} + ${hEn} (${vEnWord}, ${spd}t/s) | SiliconBench`,
      `LLM Spec: ${mEn} on ${hEn} (${bw}GB/s, ${gapEn}) | SiliconBench`,
      `16K=${req16}G: ${mEn} on ${hEn} [${vEnWord}] | SiliconBench`,
      `${mEn} (${wGb}G) on ${hEn}: ${basisWordEn} ${spd}t/s | SiliconBench`,
      `Metal ${cap}G vs ${mEn} on ${hEn} (${roiEnShort}) | SiliconBench`,
      `${usd}/mo Power: ${hEn} + ${mEn} (${ctxK}) | SiliconBench`,
      `${hEn} (${bw}GB/s) Eval: ${mEn} ${gapEn} | SiliconBench`,
      `Quant ${wGb}G ${mEn} on ${hEn} (${spd}t/s) | SiliconBench`,
      `Margin ${gapEn}: ${mEn} & ${hEn} [${vEnWord}] | SiliconBench`,
      `24/7 ${usd}/mo: ${mEn} x ${hEn} (${cap}G) | SiliconBench`,
      `${ctxK} Cap & ${spd}t/s: ${mEn} via ${hEn} | SiliconBench`,
      `Local ${vEnWord}: ${hEn} + ${mEn} (${req4}G) | SiliconBench`,
      `${mEn} Matrix: ${hEn} ${cap}G & ${roiEnShort} | SiliconBench`,
      `${spd}t/s (${basisWordEn}) ${gapEn}: ${hEn} ${mEn} | SiliconBench`,
      `${bw}GB/s Card: ${mEn} / ${hEn} (${vEnWord}) | SiliconBench`,
      `4K ${req4}G / 16K ${req16}G: ${hEn} + ${mEn} | SiliconBench`,
    ];

    const titleJa = jaPatterns[pat];
    const titleEn = enPatterns[pat];

    const DEC2026_CTR_HW_TIERS = new Set(['m4-16gb', 'm4-24gb', 'm4-32gb', 'm4-pro-24gb', 'm4-pro-48gb', 'm4-max-64gb', 'm4-max-128gb']);
    const useDec2026Ctr = DEC2026_CTR_HW_TIERS.has(item.hw.id);
    const vEnShort = item.verdict === 'oom_vps'
      ? 'OOM/Offload'
      : item.verdict === 'swap_risk'
        ? 'Swap Risk'
        : item.verdict === 'tight_4k'
          ? '4K Tight'
          : 'Smooth Fit';
    const descJa = useDec2026Ctr
      ? `2026年12月｜${item.hw.shortLabel}（Metal ${item.hw.metalLimitGb}GiB${item.isMeasuredMetal ? '実測' : '推算'}）×` +
        `${item.model.name} ${item.model.quantLabel}（${item.model.weightsGb}GiB）：${item.verdictLabelJa}、` +
        `4K余裕${item.ctx4k.headroomGb >= 0 ? '+' : ''}${item.ctx4k.headroomGb}GiB・${basisWordJa}${item.headlineTokPerSec}tok/s・電気代¥${item.monthlyElectricityJpy}/月（8モデル56構成）。`
      : `${item.hw.nameJa}（Metal上限${item.hw.metalLimitGb}GiB${item.isMeasuredMetal ? '実測' : '推算'}）で ` +
        `${item.model.name} ${item.model.quantLabel}（重み${item.model.weightsGb}GiB）を動かす互換性判定（${item.verdictLabelJa}）。` +
        `4K余裕${item.ctx4k.headroomGb >= 0 ? '+' : ''}${item.ctx4k.headroomGb}GiB・速度${basisWordJa}${item.headlineTokPerSec}tok/s・月額電気代¥${item.monthlyElectricityJpy}を比較。`;
    const descEn = useDec2026Ctr
      ? `Dec 2026: ${item.hw.shortLabel} (${item.hw.metalLimitGb} GiB Metal ${item.isMeasuredMetal ? 'meas.' : 'est.'}) x ` +
        `${item.model.shortName} ${item.model.quantLabel} (${item.model.weightsGb} GiB) — ${vEnShort}, ` +
        `${item.ctx4k.headroomGb >= 0 ? '+' : ''}${item.ctx4k.headroomGb} GiB 4K, ${item.headlineTokPerSec} tok/s, $${item.monthlyElectricityUsd}/mo (8-LLM 56-config).`
      : `${item.hw.nameEn} (${item.hw.metalLimitGb} GiB Metal ${item.isMeasuredMetal ? 'measured' : 'est.'}): ` +
        `${item.model.name} ${item.model.quantLabel} (${item.model.weightsGb} GiB) — ${item.verdictLabelEn}, ` +
        `${item.ctx4k.headroomGb >= 0 ? '+' : ''}${item.ctx4k.headroomGb} GiB 4K, ${item.headlineTokPerSec} tok/s, $${item.monthlyElectricityUsd}/mo.`;

    const withMeta = {
      ...item,
      alternatives,
      titleJa,
      titleEn,
      descJa,
      descEn,
      prevPeer: { slug: prev.slug, label: `${prev.hw.shortLabel} × ${prev.model.shortName}` },
      nextPeer: { slug: next.slug, label: `${next.hw.shortLabel} × ${next.model.shortName}` },
      sameHardwarePeers,
      sameModelPeers,
    };
    withMeta.faqs = buildFaqs(withMeta);
    return withMeta;
  });

  _cachedMatrix = enriched;
  _cachedBySlug = new Map(enriched.map((e) => [e.slug, e]));
  _cachedPeersByModel = new Map();
  for (const e of enriched) {
    let list = _cachedPeersByModel.get(e.model.id);
    if (!list) {
      list = [];
      _cachedPeersByModel.set(e.model.id, list);
    }
    list.push(e);
  }
  return enriched;
}

export function getCompatibilityEntry(slug) {
  if (!_cachedBySlug) buildAllCompatibilityEntries();
  return _cachedBySlug.get(slug) ?? null;
}

export function getPeersByModelId(modelId) {
  if (!_cachedPeersByModel) buildAllCompatibilityEntries();
  return _cachedPeersByModel.get(modelId) ?? [];
}
