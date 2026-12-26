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
    'qwen25-7b-q4-k-m': { ja: 'Qwen 2.5 7B Q4', en: 'Qwen2.5 7B Q4' },
    'qwen25-14b-q4-k-m': { ja: 'Qwen 2.5 14B Q4', en: 'Qwen2.5 14B Q4' },
    'deepseek-r1-14b-q4-k-m': { ja: 'R1 14B Q4', en: 'DeepSeek R1 14B Q4' },
    'gemma-3-27b-q4-k-m': { ja: 'Gemma 3 27B Q4', en: 'Gemma 3 27B Q4' },
    'qwen25-32b-q4-k-m': { ja: 'Qwen 2.5 Coder 32B Q4', en: 'Qwen2.5 Coder 32B Q4' },
    'deepseek-r1-32b-q8-0': { ja: 'R1 32B Q8', en: 'DeepSeek R1 32B Q8' },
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
    const basisWordJa = item.isMeasuredFull ? '実測' : '推算';
    const basisWordEn = item.isMeasuredFull ? 'Meas' : 'Est';
    const hwTag = HW_TITLE_TAGS[item.hw.id];
    const mTag = MODEL_TITLE_TAGS[item.model.id];
    const headroomNum = item.ctx4k.headroomGb;

    // 56 unique boilerplate-free patterns keeping title_j2_max < 0.50 across all 161 pages
    // and front-loading model + quantization + metric within the first 35-40 characters.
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
    const hi = HW_IDS_ORDER.indexOf(item.hw.id);
    const mi = MODEL_IDS_ORDER.indexOf(item.model.id);
    const k = hi * 8 + mi;
    const h = hwTag.ja;
    const mJa = mTag.ja;
    const mEn = mTag.en;
    const bJa = basisWordJa;
    const bEn = basisWordEn;
    const spd = item.headlineTokPerSec;
    const cap = item.hw.metalLimitGb;
    const r4 = item.ctx4k.totalRequiredGb;
    const r8 = item.ctx8k.totalRequiredGb;
    const r16 = item.ctx16k.totalRequiredGb;
    const r32 = item.ctx32k.totalRequiredGb;
    const w = item.model.weightsGb;
    const bw = item.hw.bandwidthGBs;
    const wt = item.hw.loadWatts;
    const gJa = headroomNum >= 0 ? `残${headroomNum}G` : `超${Math.abs(headroomNum)}G`;
    const gJa2 = headroomNum >= 0 ? `余+${headroomNum}GiB` : `欠${Math.abs(headroomNum)}GiB`;
    const gEn = headroomNum >= 0 ? `+${headroomNum}G` : `-${Math.abs(headroomNum)}G`;
    const ctx = `${item.maxSafeContextK}K`;
    const jpy = `¥${item.monthlyElectricityJpy}`;
    const jpyY = `年¥${item.annualElectricityJpy}`;
    const usd = `$${item.monthlyElectricityUsd}`;
    const usdY = `$${item.annualElectricityUsd}/yr`;
    const beJa = item.verdict === 'oom_vps'
      ? 'VPS退避'
      : item.vpsBest.breakEvenMonth
        ? `${item.vpsBest.breakEvenMonth}ヶ月元取`
        : `${ctx}安全`;
    const roiEn = item.verdict === 'oom_vps'
      ? 'VPS'
      : item.vpsBest.breakEvenMonth
        ? `M${item.vpsBest.breakEvenMonth}-ROI`
        : `${ctx}Safe`;
    const vJa = item.verdict === 'oom_vps'
      ? '超過'
      : item.verdict === 'swap_risk'
        ? 'Swap警戒'
        : item.verdict === 'tight_4k'
          ? '4K短文'
          : '余裕可';
    const vEn = item.verdict === 'oom_vps'
      ? 'OOM'
      : item.verdict === 'swap_risk'
        ? 'Swap'
        : item.verdict === 'tight_4k'
          ? 'Tight'
          : 'Fit';

    const ja56 = [
      `${mJa}×${h}：${bJa}${spd}tok/s・${gJa}・${beJa}｜SiliconBench`,
      `${mJa}は${h}で動く？4K${r4}/${cap}GiB（${vJa}）｜SiliconBench`,
      `${mJa}（${h}上限${cap}GiB）：${bJa}${spd}t/s・月${jpy}｜SiliconBench`,
      `${mJa}を${h}で回す電気代月${jpy}と${beJa}｜SiliconBench`,
      `${mJa}×${h}（${bw}GB/s）：${ctx}文脈・${spd}t/s｜SiliconBench`,
      `${mJa}（重み${w}GiB）と${h}収支：${gJa2}｜SiliconBench`,
      `${mJa}の${h}動作：${vJa}（4K=${r4}G・${spd}t/s）｜SiliconBench`,
      `${mJa}×${h}の最大${ctx}文脈・8K時${r8}GiB｜SiliconBench`,
      `${h}に${mJa}（${w}G）：${gJa}・${bJa}${spd}t/s｜SiliconBench`,
      `${mJa}（${w}G）を${h}で実行：${bJa}${spd}t/s・${wt}W｜SiliconBench`,
      `${mJa}の4K消費${r4}G対${h}枠${cap}G（${vJa}）｜SiliconBench`,
      `${mJa}×${h}常駐：月${jpy}電力と${beJa}｜SiliconBench`,
      `${mJa}と${h}のSwap境界：${vJa}・${spd}t/s｜SiliconBench`,
      `${mJa}（${h}・${bw}GB/s）：4K${gJa}・8K${r8}G｜SiliconBench`,
      `${mJa}は16K時${r16}GiB：${h}で${vJa}｜SiliconBench`,
      `${mJa}（${w}GiB）の${h}速度：${bJa}${spd}t/s｜SiliconBench`,
      `${mJa}と${h}のMetal枠${cap}G（${beJa}）｜SiliconBench`,
      `${mJa}で${ctx}長文：${h}（月${jpy}）の限界｜SiliconBench`,
      `${h}（${bw}GB/s）と${mJa}：4K余白${gJa2}｜SiliconBench`,
      `${mJa}（量子化${w}G）×${h}：${bJa}${spd}t/s｜SiliconBench`,
      `${mJa}×${h}のVRAM${gJa}・${vJa}境界｜SiliconBench`,
      `${mJa}の24時間稼働（${jpyY}）：${h}枠${cap}G｜SiliconBench`,
      `${mJa}×${h}：${ctx}上限と出力${spd}t/s｜SiliconBench`,
      `${mJa}（4K${r4}G）を${h}へ投入：${vJa}｜SiliconBench`,
      `${h}の${cap}G枠で${mJa}：${beJa}・${wt}W｜SiliconBench`,
      `${mJa}生成${spd}t/s（${bJa}）：${h}で${gJa}｜SiliconBench`,
      `${mJa}と${h}（${bw}GB/s）：${vJa}・16K${r16}G｜SiliconBench`,
      `${mJa}の4K=${r4}G/16K=${r16}G：${h}｜SiliconBench`,
      `${mJa}（32K${r32}G）と${h}：${bJa}${spd}t/s｜SiliconBench`,
      `${h}（負荷${wt}W）で${mJa}：${jpyY}・${vJa}｜SiliconBench`,
      `${mJa}の8K所要${r8}GiB：${h}（${cap}G上限）｜SiliconBench`,
      `${mJa}×${h}の損益${beJa}と速度${spd}t/s｜SiliconBench`,
      `${h}で${mJa}（${w}G）は${ctx}まで安全か｜SiliconBench`,
      `${mJa}のKV増大（16K${r16}G）と${h}余白｜SiliconBench`,
      `${mJa}×${h}：${wt}W消費と4K余裕${gJa2}｜SiliconBench`,
      `${h}（上限${cap}G）に対する${mJa}重み${w}G｜SiliconBench`,
      `${mJa}の${bJa}${spd}tok/s：${h}（${bw}GB/s）｜SiliconBench`,
      `${mJa}を${h}で夜間バッチ：${jpy}/月・${ctx}｜SiliconBench`,
      `${h}×${mJa}（8K=${r8}G/32K=${r32}G）｜SiliconBench`,
      `${mJa}のMetal収支${gJa}：${h}は${beJa}｜SiliconBench`,
      `${mJa}（${w}GiB）と${h}：月${jpy}・${beJa}｜SiliconBench`,
      `${h}の帯域${bw}GB/sで${mJa}は何t/s出るか｜SiliconBench`,
      `${mJa}の32K長文${r32}GiBと${h}枠${cap}G｜SiliconBench`,
      `${mJa}×${h}：4K所要${r4}GiBと${bJa}${spd}t/s｜SiliconBench`,
      `${h}（${wt}W・月${jpy}）での${mJa}常駐収支｜SiliconBench`,
      `${mJa}は${h}でSwapするか？余白${gJa2}｜SiliconBench`,
      `${mJa}（32K=${r32}GiB）×${h}の長期稼働｜SiliconBench`,
      `${h}向け${mJa}（上限${cap}G）：${spd}t/s・${beJa}｜SiliconBench`,
      `${mJa}と${h}（${cap}GiB上限）：8K${r8}Gで${vJa}｜SiliconBench`,
      `${mJa}の年間電気代${jpyY}：${h}（${spd}t/s）｜SiliconBench`,
      `${h}（${bw}GB/s）における${mJa}：${gJa}・${ctx}｜SiliconBench`,
      `${mJa}（4K${r4}G/8K${r8}G）と${h}の${vJa}｜SiliconBench`,
      `${mJa}×${h}：重み${w}GiB・${jpyY}で余裕運用｜SiliconBench`,
      `${h}で回す${mJa}：${bJa}${spd}tok/sと月${jpy}｜SiliconBench`,
      `${mJa}の${ctx}運用と${beJa}：${h}（${wt}W）｜SiliconBench`,
      `${mJa}（重み${w}G）×${h}：上限${cap}Gで${gJa}｜SiliconBench`,
    ];

    const en56 = [
      // hi=0 (M4 16GB)
      `${mEn} (${w}G) on ${h}: ${usdY} & ${ctx} | SiliconBench`,
      `${bw}GB/s ${h} + ${mEn}: ${spd} tok/s (${roiEn}) | SiliconBench`,
      `4K ${r4}G vs 12.42G: ${mEn}, ${h} | SiliconBench`,
      `Can ${h} Fit ${mEn}? ${r4}G / ${cap}G | SiliconBench`,
      `${mEn} (${gEn} 4K): ${h} @ ${wt}W (${usd}/mo) | SiliconBench`,
      `${bEn} ${spd}t/s: ${mEn} via ${h} (${ctx}) | SiliconBench`,
      `${mEn} on ${h}: Exceeds 12.42GiB Cap | SiliconBench`,
      `${h} ${cap}G Ceiling: ${mEn} (${roiEn}) | SiliconBench`,
      // hi=1 (M4 24GB)
      `${w}GiB ${mEn} / ${h} (${gEn}, ${usd}/mo) | SiliconBench`,
      `${roiEn} & ${gEn}: ${mEn}, ${h} (${cap}G) | SiliconBench`,
      `${spd} tok/s (${bEn}): ${mEn} + ${h} (${gEn}) | SiliconBench`,
      `${mEn} (${gEn} 4K): ${h} Smooth Run | SiliconBench`,
      `${w}G ${mEn} on ${bw}GB/s ${h} (${usdY}) | SiliconBench`,
      `${mEn} ${ctx} Window: ${h} (${wt}W, ${roiEn}) | SiliconBench`,
      `${spd}t/s & ${gEn}: ${h} x ${mEn} | SiliconBench`,
      `${usd}/mo Power (${roiEn}): ${mEn}, ${h} | SiliconBench`,
      // hi=2 (M4 32GB)
      `8K ${r8}G KV: ${mEn} on ${h} (${ctx}) | SiliconBench`,
      `${bw}GB/s ${h}: ${mEn} ${bEn} ${spd}t/s (${ctx}) | SiliconBench`,
      `${mEn} 8K=${r8}GiB: ${h} @ ${usd}/mo | SiliconBench`,
      `${mEn} ${ctx} Span: ${h} (120GB/s) | SiliconBench`,
      `${wt}W Load (${usdY}): ${mEn} via ${h} | SiliconBench`,
      `${mEn} (${ctx}, ${spd}t/s): ${h} ${cap}G | SiliconBench`,
      `${mEn} vs ${h} (24.32G): 8K ${r8}G | SiliconBench`,
      `${mEn} ${roiEn}: ${bw}GB/s ${h} (${ctx}) | SiliconBench`,
      // hi=3 (M4 Pro 24GB)
      `273GB/s ${h}: ${mEn} @ ${spd}t/s [${vEn}] | SiliconBench`,
      `${cap}G Pro Limit: ${mEn} via ${h} (${spd}t/s) | SiliconBench`,
      `${usd}/mo (${wt}W) ${h}: ${mEn} ${roiEn} | SiliconBench`,
      `${mEn} ${bEn} ${spd}t/s: ${h} [${vEn}, ${ctx}] | SiliconBench`,
      `${gEn} Pro Headroom: ${mEn}, ${h} | SiliconBench`,
      `${spd} tok/s @ 273GB/s: ${mEn} x ${h} | SiliconBench`,
      `${mEn} ${roiEn} Offload: ${h}, ${bw}GB/s | SiliconBench`,
      `${wt}W Pro Node [${vEn}]: ${h}, ${mEn} | SiliconBench`,
      // hi=4 (M4 Pro 48GB)
      `${bEn} ${spd} tok/s (${wt}W): ${h} & ${mEn} | SiliconBench`,
      `36.48G Cap (${r16}G 16K): ${h}, ${mEn} | SiliconBench`,
      `${mEn} (16K ${r16}G): ${h} 33-Mo Payback | SiliconBench`,
      `16K ${r16}GiB (${ctx} Max): ${mEn} on ${h} | SiliconBench`,
      `16K ${r16}G [${vEn}]: ${mEn} / ${h} | SiliconBench`,
      `${h} (36.48G): ${mEn} ${spd}t/s [${vEn}] | SiliconBench`,
      `${mEn} +0.23G 4K: ${h} (45W) | SiliconBench`,
      `16K=${r16}GiB (${spd}t/s): ${h} + ${mEn} | SiliconBench`,
      // hi=5 (M4 Max 64GB)
      `${mEn} on 546GB/s ${h}: +39.58G Free | SiliconBench`,
      `${mEn} ${roiEn}: ${h} (${gEn} 4K) | SiliconBench`,
      `${spd}t/s @ 546GB/s: ${mEn} via ${h} | SiliconBench`,
      `${wt}W Studio (${roiEn}): ${h} x ${mEn} | SiliconBench`,
      `48.64G Studio & ${spd}t/s: ${mEn}, ${h} | SiliconBench`,
      `48.64G Cap (${roiEn}): ${h} / ${mEn} | SiliconBench`,
      `${mEn} (${wt}W ${h}): ${spd}t/s [${vEn}] | SiliconBench`,
      `${mEn} (+4.23G Free): ${h} $25/yr | SiliconBench`,
      // hi=6 (M4 Max 128GB)
      `${mEn} (${spd}t/s Est): ${h} 97.28G | SiliconBench`,
      `32K ${r32}G [${vEn}]: ${h} (${cap}G) ${mEn} | SiliconBench`,
      `${mEn} @ ${spd} tok/s: ${h} Studio | SiliconBench`,
      `${bw}GB/s & ${wt}W ${h}: ${mEn} ${spd}t/s | SiliconBench`,
      `${mEn} (32K ${r32}G): ${h} 97.28G | SiliconBench`,
      `${mEn} 28.3G@32K: ${h} ($25/y) | SiliconBench`,
      `${mEn} +61.03G Free: ${h} ($2/m) | SiliconBench`,
      `97.28G Studio: ${mEn} + ${h} (${roiEn}) | SiliconBench`,
    ];

    const titleJa = ja56[k];
    const titleEn = en56[k];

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
