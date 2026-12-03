/**
 * siliconbench-mcp ツール・リソース定義および純粋ロジック実装（外部依存ゼロ）。
 * 単一真実源として親リポジトリの `src/lib/compatibilityEngine.js`・`src/lib/apiVsMac.js`・
 * `public/data/siliconbench-measured-v1.json` を直接参照し、すべての応答に出典URLを付与する。
 */

import fs from 'node:fs';
import {
  HARDWARE_LIST,
  MODEL_LIST,
  buildAllCompatibilityEntries,
  evaluateContextPoint,
  getCompatibilityEntry,
} from '../src/lib/compatibilityEngine.js';
import {
  API_PRESETS,
  API_TIERS,
  MAC_CONFIGS,
  computeApiVsMac,
  serializeApiVsMacParams,
} from '../src/lib/apiVsMac.js';
import {
  CORRECTION_POLICY_URL,
  DATASET_ID,
  ENTITY_KG_URL,
  LLMS_TXT_URL,
  ORG_ID,
  SITE_ORIGIN,
} from '../src/lib/geoSchema.js';

const MEASURED_DATASET_PATH = new URL('../public/data/siliconbench-measured-v1.json', import.meta.url);
const ENTITY_KG_PATH = new URL('../public/data/entity-knowledge-graph.json', import.meta.url);
const FEEDBACK_GUIDE_PATH = new URL('../public/data/correction-and-benchmark-request.json', import.meta.url);

function loadJsonFile(urlObj) {
  return JSON.parse(fs.readFileSync(urlObj, 'utf8'));
}

export function getMeasuredDataset() {
  return loadJsonFile(MEASURED_DATASET_PATH);
}

const VALID_HARDWARE_IDS = HARDWARE_LIST.map((h) => h.id);
const VALID_MODEL_IDS = MODEL_LIST.map((m) => m.id);
const VALID_MAC_TCO_IDS = MAC_CONFIGS.map((m) => m.id);

const HARDWARE_ALIASES = new Map([
  ['m4-16', 'm4-16gb'],
  ['m4-16gb', 'm4-16gb'],
  ['m4 16gb', 'm4-16gb'],
  ['m4-24', 'm4-24gb'],
  ['m4-24gb', 'm4-24gb'],
  ['m4 24gb', 'm4-24gb'],
  ['m4-32', 'm4-32gb'],
  ['m4-32gb', 'm4-32gb'],
  ['m4 32gb', 'm4-32gb'],
  ['m4-pro-24', 'm4-pro-24gb'],
  ['m4-pro-24gb', 'm4-pro-24gb'],
  ['m4 pro 24gb', 'm4-pro-24gb'],
  ['m4-pro-48', 'm4-pro-48gb'],
  ['m4-pro-48gb', 'm4-pro-48gb'],
  ['m4 pro 48gb', 'm4-pro-48gb'],
  ['m4-max-64', 'm4-max-64gb'],
  ['m4-max-64gb', 'm4-max-64gb'],
  ['m4 max 64gb', 'm4-max-64gb'],
  ['m4-max-128', 'm4-max-128gb'],
  ['m4-max-128gb', 'm4-max-128gb'],
  ['m4 max 128gb', 'm4-max-128gb'],
]);

const MODEL_ALIASES = new Map([
  ['bonsai', 'bonsai-25-27b-q2-0-mtp'],
  ['bonsai-27b', 'bonsai-25-27b-q2-0-mtp'],
  ['bonsai-2.5-27b', 'bonsai-25-27b-q2-0-mtp'],
  ['qwen-7b', 'qwen25-7b-q4-k-m'],
  ['qwen2.5-7b', 'qwen25-7b-q4-k-m'],
  ['qwen-14b', 'qwen25-14b-q4-k-m'],
  ['qwen2.5-14b', 'qwen25-14b-q4-k-m'],
  ['r1-14b', 'deepseek-r1-14b-q4-k-m'],
  ['deepseek-r1-14b', 'deepseek-r1-14b-q4-k-m'],
  ['gemma-27b', 'gemma-3-27b-q4-k-m'],
  ['gemma-3-27b', 'gemma-3-27b-q4-k-m'],
  ['qwen-32b', 'qwen25-32b-q4-k-m'],
  ['qwen2.5-coder-32b', 'qwen25-32b-q4-k-m'],
  ['r1-32b', 'deepseek-r1-32b-q8-0'],
  ['deepseek-r1-32b', 'deepseek-r1-32b-q8-0'],
  ['llama-70b', 'llama-33-70b-q4-k-m'],
  ['llama-3.3-70b', 'llama-33-70b-q4-k-m'],
]);

const TCO_MAC_ALIASES = new Map([
  ['m4-16', 'm4-16'],
  ['m4-16gb', 'm4-16'],
  ['m4 16gb', 'm4-16'],
  ['m4-24', 'm4-24'],
  ['m4-24gb', 'm4-24'],
  ['m4 24gb', 'm4-24'],
  ['m4-32', 'm4-32'],
  ['m4-32gb', 'm4-32'],
  ['m4 32gb', 'm4-32'],
  ['m4-pro-48', 'm4-pro-48'],
  ['m4-pro-48gb', 'm4-pro-48'],
  ['m4 pro 48gb', 'm4-pro-48'],
]);

function normalizeToken(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}

function resolveHardwareId(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const rawLower = String(raw).trim().toLowerCase();
  const norm = normalizeToken(raw);
  if (HARDWARE_ALIASES.has(rawLower)) return HARDWARE_ALIASES.get(rawLower);
  if (HARDWARE_ALIASES.has(norm)) return HARDWARE_ALIASES.get(norm);
  const exact = HARDWARE_LIST.find((h) => h.id === norm || h.shortLabel.toLowerCase() === rawLower);
  return exact ? exact.id : '__INVALID__';
}

function resolveModelId(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const rawLower = String(raw).trim().toLowerCase();
  const norm = normalizeToken(raw);
  if (MODEL_ALIASES.has(rawLower)) return MODEL_ALIASES.get(rawLower);
  if (MODEL_ALIASES.has(norm)) return MODEL_ALIASES.get(norm);
  const exact = MODEL_LIST.find(
    (m) =>
      m.id === norm ||
      m.shortName.toLowerCase() === rawLower ||
      m.name.toLowerCase() === rawLower,
  );
  if (exact) return exact.id;
  // 部分一致（単一候補に絞れる場合のみ許可）
  const partial = MODEL_LIST.filter(
    (m) =>
      m.id.includes(norm) ||
      m.name.toLowerCase().includes(rawLower) ||
      m.shortName.toLowerCase().includes(rawLower),
  );
  return partial.length === 1 ? partial[0].id : '__INVALID__';
}

function resolveTcoMacId(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const rawLower = String(raw).trim().toLowerCase();
  const norm = normalizeToken(raw);
  if (TCO_MAC_ALIASES.has(rawLower)) return TCO_MAC_ALIASES.get(rawLower);
  if (TCO_MAC_ALIASES.has(norm)) return TCO_MAC_ALIASES.get(norm);
  const exact = MAC_CONFIGS.find((m) => m.id === norm || m.shortName.toLowerCase() === rawLower);
  return exact ? exact.id : '__INVALID__';
}

function baseCitations(lang = 'en') {
  const isJa = lang === 'ja';
  return {
    publisher: 'SiliconBench',
    organization_id: ORG_ID,
    dataset_id: DATASET_ID,
    dataset_url: `${SITE_ORIGIN}${isJa ? '/data/' : '/en/data/'}`,
    empirical_json_url: `${SITE_ORIGIN}/data/siliconbench-measured-v1.json`,
    empirical_csv_url: `${SITE_ORIGIN}/data/siliconbench-measured-v1.csv`,
    entity_kg_url: ENTITY_KG_URL,
    correction_guide_url: CORRECTION_POLICY_URL,
    feedback_api_url: `${SITE_ORIGIN}/api/feedback-guide`,
    llms_txt_url: LLMS_TXT_URL,
  };
}

/**
 * 1. Apple Silicon × Local LLM 互換性・Metal上限・推論速度・電気代・代替案チェック
 */
export function checkMacLlmCompatibility(args = {}) {
  const lang = String(args.lang || 'en').toLowerCase() === 'ja' ? 'ja' : 'en';
  const contextKRaw = args.context_k ?? 8;
  const contextK = Number(contextKRaw);
  const hubUrl = `${SITE_ORIGIN}${lang === 'ja' ? '/compatibility/' : '/en/compatibility/'}`;
  if (!Number.isFinite(contextK) || contextK < 1 || contextK > 128) {
    return {
      isError: true,
      data: {
        error: 'Invalid context_k. Provide a finite number between 1 and 128 (e.g. 4, 8, 16, 32).',
        citations: {
          ...baseCitations(lang),
          source_url: hubUrl,
        },
      },
    };
  }

  const hwId = resolveHardwareId(args.hardware_id);
  const modelId = resolveModelId(args.model_id);

  if (hwId === '__INVALID__') {
    return {
      isError: true,
      data: {
        error: `Unknown hardware_id: ${String(args.hardware_id)}`,
        valid_hardware_ids: VALID_HARDWARE_IDS,
        citations: {
          ...baseCitations(lang),
          source_url: `${SITE_ORIGIN}${lang === 'ja' ? '/compatibility/' : '/en/compatibility/'}`,
        },
      },
    };
  }

  if (modelId === '__INVALID__') {
    return {
      isError: true,
      data: {
        error: `Unknown model_id: ${String(args.model_id)}`,
        valid_model_ids: VALID_MODEL_IDS,
        citations: {
          ...baseCitations(lang),
          source_url: `${SITE_ORIGIN}${lang === 'ja' ? '/compatibility/' : '/en/compatibility/'}`,
        },
      },
    };
  }

  const allEntries = buildAllCompatibilityEntries();
  const base = baseCitations(lang);

  // ケースA: ハード＆モデルの両方指定 -> 詳細互換性＋指定コンテキスト評価を返却
  if (hwId && modelId) {
    const slug = `${hwId}-${modelId}`;
    const entry = getCompatibilityEntry(slug);
    const customPoint = evaluateContextPoint(entry.hw, entry.model, Math.round(contextK));
    const pageUrl = `${SITE_ORIGIN}${lang === 'ja' ? `/compatibility/${slug}/` : `/en/compatibility/${slug}/`}`;

    return {
      isError: false,
      data: {
        mode: 'single_pair',
        slug,
        lang,
        data_classification: entry.measurementStatus,
        is_empirical_full: entry.isMeasuredFull,
        is_measured_metal_ceiling: entry.isMeasuredMetal,
        strict_separation_notice: entry.isMeasuredFull
          ? 'Primary empirical measurement captured on physical Apple M4 Mac mini (16GB, macOS 27.2.1).'
          : entry.isMeasuredMetal
            ? 'Metal working-set ceiling (12.42 GiB) is empirically measured on M4 16GB; model throughput and non-Bonsai metrics are formula-based theoretical estimates.'
            : 'Both Metal ceiling (76% of unified memory) and throughput are formula-based theoretical estimates (not yet physically measured).',
        hardware: {
          id: entry.hw.id,
          name: lang === 'ja' ? entry.hw.nameJa : entry.hw.nameEn,
          ram_gb: entry.hw.ramGb,
          bandwidth_gb_s: entry.hw.bandwidthGBs,
          metal_limit_gib: entry.hw.metalLimitGb,
          is_measured_hardware: entry.hw.isMeasuredHardware,
          price_jpy: entry.hw.priceJpy,
          price_usd: entry.hw.priceUsd,
        },
        model: {
          id: entry.model.id,
          name: entry.model.name,
          quantization: entry.model.quantLabel,
          params_b: entry.model.paramsB,
          weights_gib: entry.model.weightsGb,
          kv_gib_per_1k: entry.model.kvGiBPer1k,
          repo_slug: entry.model.repoSlug,
        },
        verdict: entry.verdict,
        verdict_label: lang === 'ja' ? entry.verdictLabelJa : entry.verdictLabelEn,
        headline_tok_per_sec: entry.headlineTokPerSec,
        max_safe_context_k: entry.maxSafeContextK,
        requested_context_evaluation: customPoint,
        context_matrix: entry.points,
        measured_specs: entry.measuredSpec,
        electricity_estimate: {
          assumed_hours_per_day: 4,
          monthly_jpy: entry.monthlyElectricityJpy,
          annual_jpy: entry.annualElectricityJpy,
          monthly_usd: entry.monthlyElectricityUsd,
          annual_usd: entry.annualElectricityUsd,
        },
        recommended_cli_command: entry.cliCommand,
        alternatives: {
          recommended_alt_model_slug: entry.alternatives.recommendedAltModelSlug,
          recommended_alt_model_label: entry.alternatives.recommendedAltModelLabel,
          recommended_upgrade_hw_slug: entry.alternatives.recommendedUpgradeHwSlug,
          recommended_upgrade_hw_label:
            lang === 'ja' ? entry.alternatives.recommendedUpgradeHwLabel : entry.alternatives.recommendedUpgradeHwLabelEn,
          strategy: lang === 'ja' ? entry.alternatives.strategyJa : entry.alternatives.strategyEn,
        },
        citations: {
          ...base,
          source_url: pageUrl,
          matrix_url: hubUrl,
        },
      },
    };
  }

  // ケースB: ハードのみ指定 -> そのMacで動く8モデル一覧をランク付きで返却
  if (hwId && !modelId) {
    const rankOrder = { comfortable: 0, tight_4k: 1, swap_risk: 2, oom_vps: 3 };
    const filtered = allEntries
      .filter((e) => e.hw.id === hwId)
      .sort((a, b) => rankOrder[a.verdict] - rankOrder[b.verdict] || b.headlineTokPerSec - a.headlineTokPerSec)
      .map((e) => ({
        slug: e.slug,
        model_id: e.model.id,
        model_name: `${e.model.name} (${e.model.quantLabel})`,
        weights_gib: e.model.weightsGb,
        verdict: e.verdict,
        verdict_label: lang === 'ja' ? e.verdictLabelJa : e.verdictLabelEn,
        data_classification: e.measurementStatus,
        headline_tok_per_sec: e.headlineTokPerSec,
        max_safe_context_k: e.maxSafeContextK,
        point_at_requested_context: evaluateContextPoint(e.hw, e.model, Math.round(contextK)),
        source_url: `${SITE_ORIGIN}${lang === 'ja' ? `/compatibility/${e.slug}/` : `/en/compatibility/${e.slug}/`}`,
      }));

    return {
      isError: false,
      data: {
        mode: 'by_hardware',
        hardware_id: hwId,
        context_k: Math.round(contextK),
        lang,
        strict_separation_notice:
          'Only m4-16gb + bonsai-25-27b-q2-0-mtp is fully measured physically (12.42 GiB Metal ceiling is measured on m4-16gb). All other metrics are formula estimates.',
        count: filtered.length,
        candidates: filtered,
        citations: {
          ...base,
          source_url: hubUrl,
        },
      },
    };
  }

  // ケースC: モデルのみ指定 -> 7ハードでの適合一覧を返却
  if (!hwId && modelId) {
    const rankOrder = { comfortable: 0, tight_4k: 1, swap_risk: 2, oom_vps: 3 };
    const filtered = allEntries
      .filter((e) => e.model.id === modelId)
      .sort((a, b) => rankOrder[a.verdict] - rankOrder[b.verdict] || a.hw.priceJpy - b.hw.priceJpy)
      .map((e) => ({
        slug: e.slug,
        hardware_id: e.hw.id,
        hardware_name: lang === 'ja' ? e.hw.nameJa : e.hw.nameEn,
        ram_gb: e.hw.ramGb,
        price_jpy: e.hw.priceJpy,
        price_usd: e.hw.priceUsd,
        verdict: e.verdict,
        verdict_label: lang === 'ja' ? e.verdictLabelJa : e.verdictLabelEn,
        data_classification: e.measurementStatus,
        headline_tok_per_sec: e.headlineTokPerSec,
        max_safe_context_k: e.maxSafeContextK,
        point_at_requested_context: evaluateContextPoint(e.hw, e.model, Math.round(contextK)),
        source_url: `${SITE_ORIGIN}${lang === 'ja' ? `/compatibility/${e.slug}/` : `/en/compatibility/${e.slug}/`}`,
      }));

    return {
      isError: false,
      data: {
        mode: 'by_model',
        model_id: modelId,
        context_k: Math.round(contextK),
        lang,
        strict_separation_notice:
          'Only m4-16gb + bonsai-25-27b-q2-0-mtp is fully measured physically. Other hardware tiers are formula estimates.',
        count: filtered.length,
        candidates: filtered,
        citations: {
          ...base,
          source_url: hubUrl,
        },
      },
    };
  }

  // ケースD: 両方未指定 -> 利用可能なハード・モデル一覧カタログを返却
  return {
    isError: false,
    data: {
      mode: 'catalog',
      lang,
      hardware_list: HARDWARE_LIST.map((h) => ({
        id: h.id,
        name: lang === 'ja' ? h.nameJa : h.nameEn,
        ram_gb: h.ramGb,
        metal_limit_gib: h.metalLimitGb,
        is_measured_hardware: h.isMeasuredHardware,
      })),
      model_list: MODEL_LIST.map((m) => ({
        id: m.id,
        name: m.name,
        quantization: m.quantLabel,
        weights_gib: m.weightsGb,
        kv_gib_per_1k: m.kvGiBPer1k,
      })),
      citations: {
        ...base,
        source_url: hubUrl,
      },
    },
  };
}

/**
 * 2. クラウド LLM API vs Apple Silicon Mac mini 損益分岐点・月額コスト計算
 */
export function calcApiVsMacBreakeven(args = {}) {
  const lang = String(args.lang || 'en').toLowerCase() === 'ja' ? 'ja' : 'en';
  const currency = String(args.currency || (lang === 'ja' ? 'JPY' : 'USD')).toUpperCase() === 'JPY' ? 'JPY' : 'USD';
  const base = baseCitations(lang);
  const calcPath =
    lang === 'ja'
      ? '/tools/llm-api-vs-mac-mini-breakeven-calculator/'
      : '/en/tools/llm-api-vs-mac-mini-breakeven-calculator/';

  const rawInput = {};
  if (args.preset !== undefined && args.preset !== null && String(args.preset).trim() !== '') {
    const presetKey = String(args.preset).trim().toLowerCase();
    const p = API_PRESETS[presetKey];
    if (!p) {
      return {
        isError: true,
        data: {
          error: `Unknown preset: ${String(args.preset)}`,
          valid_presets: Object.keys(API_PRESETS),
          citations: { ...base, source_url: `${SITE_ORIGIN}${calcPath}` },
        },
      };
    }
    rawInput.tierId = p.tierId;
    rawInput.inputUsdPer1M = p.inputUsdPer1M;
    rawInput.outputUsdPer1M = p.outputUsdPer1M;
    rawInput.inputMPerMonth = p.inputMPerMonth;
    rawInput.outputMPerMonth = p.outputMPerMonth;
    rawInput.cacheHitPct = p.cacheHitPct;
    rawInput.offloadPct = p.offloadPct;
    rawInput.macId = p.macId;
    rawInput.hoursPerDay = p.hoursPerDay;
    rawInput.months = p.months;
  }

  if (args.tier_id !== undefined && args.tier_id !== null && String(args.tier_id).trim() !== '') {
    const tid = String(args.tier_id).trim().toLowerCase();
    if (!API_TIERS.some((t) => t.id === tid)) {
      return {
        isError: true,
        data: {
          error: `Unknown tier_id: ${String(args.tier_id)}`,
          valid_tier_ids: API_TIERS.map((t) => t.id),
          citations: { ...base, source_url: `${SITE_ORIGIN}${calcPath}` },
        },
      };
    }
    rawInput.tierId = tid;
  }

  const hasCustomPrice = args.input_usd_per_1m !== undefined || args.output_usd_per_1m !== undefined;
  if (hasCustomPrice && !args.tier_id) {
    rawInput.tierId = 'custom';
  }
  if (args.input_usd_per_1m !== undefined) rawInput.inputUsdPer1M = Number(args.input_usd_per_1m);
  if (args.output_usd_per_1m !== undefined) rawInput.outputUsdPer1M = Number(args.output_usd_per_1m);
  if (args.input_m_per_month !== undefined) rawInput.inputMPerMonth = Number(args.input_m_per_month);
  if (args.output_m_per_month !== undefined) rawInput.outputMPerMonth = Number(args.output_m_per_month);
  if (args.cache_hit_pct !== undefined) rawInput.cacheHitPct = Number(args.cache_hit_pct);
  if (args.offload_pct !== undefined) rawInput.offloadPct = Number(args.offload_pct);
  if (args.hours_per_day !== undefined) rawInput.hoursPerDay = Number(args.hours_per_day);
  if (args.months !== undefined) rawInput.months = Number(args.months);
  if (args.rate !== undefined) rawInput.rate = Number(args.rate);

  if (args.mac_id !== undefined && args.mac_id !== null && String(args.mac_id).trim() !== '') {
    const resolvedMac = resolveTcoMacId(args.mac_id);
    if (resolvedMac === '__INVALID__') {
      return {
        isError: true,
        data: {
          error: `Unknown mac_id: ${String(args.mac_id)}`,
          valid_mac_ids: VALID_MAC_TCO_IDS,
          citations: { ...base, source_url: `${SITE_ORIGIN}${calcPath}` },
        },
      };
    }
    rawInput.macId = resolvedMac;
  }

  rawInput.currency = currency;
  const result = computeApiVsMac(rawInput, currency);
  const queryStr = serializeApiVsMacParams(result.input, currency);
  const shareUrl = `${SITE_ORIGIN}${calcPath}?${queryStr}`;

  return {
    isError: false,
    data: {
      lang,
      currency,
      data_classification: result.mac.measured ? 'hybrid_measured_baseline_plus_ref_prices' : 'reference_estimate',
      strict_separation_notice: result.mac.measured
        ? 'M4 Mac mini 16GB baseline (12.42 GiB Metal limit, 16.21 tok/s) is empirically measured; hardware list prices, electricity rates, and cloud API tier prices are reference estimates.'
        : 'Selected Mac tier, power consumption, hardware price, and cloud API tier prices are reference estimates (M4 16GB is the physical reference machine).',
      normalized_input: result.input,
      mac_config: {
        id: result.mac.id,
        name: lang === 'ja' ? result.mac.nameJa : result.mac.nameEn,
        is_measured_baseline: result.mac.measured,
        metal_limit_gib: result.mac.metalLimitGiB,
        measured_tok_per_sec_ref: result.mac.tokPerSecRef,
        hardware_cost: result.macHardwareCost,
      },
      summary: {
        cloud_only_monthly: result.cloudMonthly,
        residual_api_monthly: result.residualApiMonthly,
        mac_monthly_kwh: result.macMonthlyKwh,
        mac_power_monthly: result.macPowerMonthly,
        hybrid_monthly: result.hybridMonthly,
        monthly_savings: result.monthlySavings,
        break_even_month: result.breakEvenMonth,
        horizon_months: result.input.months,
        horizon_cloud_total: result.horizonCloudTotal,
        horizon_hybrid_total: result.horizonHybridTotal,
        horizon_net_savings: result.horizonNetSavings,
        mac_wins_within_horizon: result.macWinsWithinHorizon,
      },
      tier_comparison_matrix: result.tierMatrix,
      citations: {
        ...base,
        source_url: shareUrl,
        calculator_url: `${SITE_ORIGIN}${calcPath}`,
      },
    },
  };
}

/**
 * 3. SiliconBench 一次実測ベンチマークデータセット（siliconbench-measured-v1.json）の検索・参照
 */
export function getEmpiricalBenchmark(args = {}) {
  const lang = String(args.lang || 'en').toLowerCase() === 'ja' ? 'ja' : 'en';
  const dataset = getMeasuredDataset();
  const base = baseCitations(lang);
  const enduranceUrl = `${SITE_ORIGIN}${
    lang === 'ja'
      ? '/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/'
      : '/en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/'
  }`;

  const recordIdFilter = args.record_id ? String(args.record_id).trim() : null;
  const categoryFilter = args.category ? String(args.category).trim().toLowerCase() : null;
  const hwFilterRaw = args.hardware_id ? resolveHardwareId(args.hardware_id) : null;
  const queryFilter = args.query ? String(args.query).trim().toLowerCase() : null;

  let records = dataset.records.slice();

  if (recordIdFilter) {
    records = records.filter((r) => r.record_id === recordIdFilter);
  }
  if (categoryFilter) {
    records = records.filter((r) => String(r.category).toLowerCase() === categoryFilter);
  }
  if (hwFilterRaw) {
    if (hwFilterRaw === '__INVALID__') {
      const rawLower = String(args.hardware_id).trim().toLowerCase();
      records = records.filter((r) => r.hardware_id.toLowerCase() === rawLower);
    } else {
      records = records.filter((r) => r.hardware_id === hwFilterRaw);
    }
  }
  if (queryFilter) {
    records = records.filter((r) =>
      [
        r.record_id,
        r.category,
        r.metric_name,
        r.model_name,
        r.runtime,
        r.notes_ja,
        r.notes_en,
      ]
        .join(' ')
        .toLowerCase()
        .includes(queryFilter),
    );
  }

  const unmeasuredHwRequested = hwFilterRaw && hwFilterRaw !== 'm4-16gb';

  return {
    isError: false,
    data: {
      dataset_id: dataset.dataset_id,
      version: dataset.version,
      published_at: dataset.published_at,
      license: dataset.license_name,
      strict_separation_policy: dataset.strict_separation_policy,
      methodology: dataset.methodology,
      empirical_policy_notice: unmeasuredHwRequested
        ? `No empirical primary measurements exist for hardware_id='${String(args.hardware_id)}'. Only 'm4-16gb' is physically measured in siliconbench-measured-v1; use check_mac_llm_compatibility for formula-based estimates.`
        : 'All returned records have data_class="empirical_measured" with zero theoretical estimates.',
      available_categories: [...new Set(dataset.records.map((r) => r.category))],
      total_dataset_records: dataset.record_count,
      matched_count: records.length,
      records,
      citations: {
        ...base,
        source_url: base.dataset_url,
        endurance_article_url: enduranceUrl,
      },
    },
  };
}

export const TOOL_DEFINITIONS = [
  {
    name: 'check_mac_llm_compatibility',
    description:
      'Check Apple Silicon Mac local LLM compatibility, Metal working-set headroom, tok/s (empirical for M4 16GB + Bonsai 27B Q2_0-mtp; formula estimates clearly labeled for others), electricity cost, CLI flags, and upgrade/VPS alternatives with canonical citation URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        hardware_id: {
          type: 'string',
          description:
            'Hardware tier ID (e.g., m4-16gb, m4-24gb, m4-32gb, m4-pro-24gb, m4-pro-48gb, m4-max-64gb, m4-max-128gb). Omit to rank hardware for a model.',
        },
        model_id: {
          type: 'string',
          description:
            'Model ID or alias (e.g., bonsai-25-27b-q2-0-mtp, qwen25-7b-q4-k-m, qwen25-14b-q4-k-m, deepseek-r1-14b-q4-k-m, gemma-3-27b-q4-k-m, qwen25-32b-q4-k-m, deepseek-r1-32b-q8-0, llama-33-70b-q4-k-m). Omit to rank models for hardware.',
        },
        context_k: {
          type: 'number',
          description: 'Target context length in thousands of tokens (1 to 128). Default: 8.',
          default: 8,
        },
        lang: {
          type: 'string',
          enum: ['en', 'ja'],
          description: 'Preferred citation and label language (en or ja). Default: en.',
          default: 'en',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'calc_api_vs_mac_breakeven',
    description:
      'Calculate monthly savings and payback breakeven month comparing cloud LLM API billing against buying an Apple Silicon Mac mini hybrid setup, returning a parameterized calculator citation URL.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['light', 'agent', 'team'],
          description: 'Optional usage preset (light, agent, team) used as baseline defaults.',
        },
        tier_id: {
          type: 'string',
          enum: ['frontier', 'balanced', 'flash', 'custom'],
          description: 'Cloud API pricing tier (frontier, balanced, flash, custom).',
        },
        input_usd_per_1m: { type: 'number', description: 'Custom input token price (USD per 1M tokens).' },
        output_usd_per_1m: { type: 'number', description: 'Custom output token price (USD per 1M tokens).' },
        input_m_per_month: { type: 'number', description: 'Monthly input volume in millions of tokens.' },
        output_m_per_month: { type: 'number', description: 'Monthly output volume in millions of tokens.' },
        cache_hit_pct: { type: 'number', description: 'Prompt cache hit percentage (0-90).' },
        offload_pct: { type: 'number', description: 'Share of workload offloaded to local Mac (10-100).' },
        mac_id: {
          type: 'string',
          description: 'Target Mac configuration (m4-16 / m4-16gb, m4-24 / m4-24gb, m4-32 / m4-32gb, m4-pro-48 / m4-pro-48gb).',
        },
        hours_per_day: { type: 'number', description: 'Active inference hours per day (1-24).' },
        months: { type: 'number', description: 'TCO evaluation horizon in months (6-36).' },
        rate: { type: 'number', description: 'Electricity rate (USD/kWh or JPY/kWh depending on currency).' },
        currency: {
          type: 'string',
          enum: ['USD', 'JPY'],
          description: 'Display currency (USD or JPY).',
        },
        lang: {
          type: 'string',
          enum: ['en', 'ja'],
          description: 'Preferred citation and label language (en or ja). Default: en.',
          default: 'en',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_empirical_benchmark',
    description:
      'Query SiliconBench primary empirical benchmark measurements (siliconbench-measured-v1.json, physical Apple M4 Mac mini 16GB only, zero theoretical estimates) with CC-BY-4.0 dataset and endurance article citations.',
    inputSchema: {
      type: 'object',
      properties: {
        record_id: { type: 'string', description: 'Exact record_id (e.g., m4_16gb_metal_working_set).' },
        category: {
          type: 'string',
          description:
            'Filter by category (memory_ceiling, inference_optimization, memory_footprint, quality_determinism, endurance_4h).',
        },
        hardware_id: {
          type: 'string',
          description: 'Hardware ID filter (only m4-16gb has primary physical records in v1).',
        },
        query: { type: 'string', description: 'Keyword substring filter across metric names, models, and notes.' },
        lang: {
          type: 'string',
          enum: ['en', 'ja'],
          description: 'Preferred citation URL language (en or ja). Default: en.',
          default: 'en',
        },
      },
      additionalProperties: false,
    },
  },
];

export function callTool(name, rawArgs = {}) {
  const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
  switch (name) {
    case 'check_mac_llm_compatibility':
      return checkMacLlmCompatibility(args);
    case 'calc_api_vs_mac_breakeven':
      return calcApiVsMacBreakeven(args);
    case 'get_empirical_benchmark':
      return getEmpiricalBenchmark(args);
    default:
      return null;
  }
}

export const RESOURCE_DEFINITIONS = [
  {
    uri: 'siliconbench://data/measured-v1',
    name: 'SiliconBench Empirical Measured Dataset v1 (JSON)',
    description: '13 primary physical measurements captured on Apple M4 Mac mini (16GB, macOS 27.2.1), zero estimates.',
    mimeType: 'application/json',
  },
  {
    uri: 'siliconbench://data/entity-knowledge-graph',
    name: 'SiliconBench Entity Knowledge Graph (JSON-LD)',
    description: 'Canonical @id registry linking Organization, WebSite, Dataset, Testbed Hardware, MCP Server, and Feedback Guide.',
    mimeType: 'application/json',
  },
  {
    uri: 'siliconbench://data/feedback-guide',
    name: 'SiliconBench Data Correction & Benchmark Request Guide (JSON)',
    description: 'SIGNALZ-style lightweight specification for reporting errata or requesting new hardware benchmarks.',
    mimeType: 'application/json',
  },
];

export function readResource(uri) {
  switch (uri) {
    case 'siliconbench://data/measured-v1':
      return {
        uri,
        mimeType: 'application/json',
        text: fs.readFileSync(MEASURED_DATASET_PATH, 'utf8'),
      };
    case 'siliconbench://data/entity-knowledge-graph':
      return {
        uri,
        mimeType: 'application/json',
        text: fs.readFileSync(ENTITY_KG_PATH, 'utf8'),
      };
    case 'siliconbench://data/feedback-guide':
      return {
        uri,
        mimeType: 'application/json',
        text: fs.readFileSync(FEEDBACK_GUIDE_PATH, 'utf8'),
      };
    default:
      return null;
  }
}
