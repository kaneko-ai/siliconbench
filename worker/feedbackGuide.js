/**
 * SIGNALZ式「データ誤り指摘・実測リクエスト」用軽量ガイド仕様（単一真実源）。
 * Cloudflare Worker (`/api/feedback-guide`) と静的公開 JSON (`/data/correction-and-benchmark-request.json`) の
 * 双方から同一仕様を配信し、人間・外部AIエージェント双方に再現性あるフィードバック導線を提供する。
 */

export const FEEDBACK_GUIDE_SPEC = Object.freeze({
  schema_version: 'siliconbench-feedback-guide-v1',
  entity_id: 'https://siliconbench.kanekiti1125.workers.dev/#organization',
  dataset_id: 'siliconbench-measured-v1',
  canonical_json_url: 'https://siliconbench.kanekiti1125.workers.dev/data/correction-and-benchmark-request.json',
  api_endpoint: 'https://siliconbench.kanekiti1125.workers.dev/api/feedback-guide',
  policy: {
    zero_pii: true,
    auth_required: false,
    write_mode: 'external_github_issue_only',
    strict_empirical_promotion_rule:
      'Estimates are never promoted to empirical_measured without reproducible physical hardware logs.',
  },
  supported_methods: ['GET', 'HEAD', 'OPTIONS'],
  request_types: {
    data_correction: {
      label_ja: 'データ誤り・計算差異の指摘（Errata）',
      label_en: 'Data Errata & Formula Discrepancy Report',
      summary_ja:
        '一次実測値・互換性判定・電気代/TCO試算の誤りや不整合を発見した場合に、再現コマンドと実測ログ付きで報告するためのガイドです。',
      summary_en:
        'Report discrepancies in empirical measurements, compatibility verdicts, or TCO/power formulas with reproducible CLI commands and logs.',
      submission_url:
        'https://github.com/kaneko-ai/siliconbench/issues/new?labels=data-correction&template=data-correction.md',
      required_fields: [
        'target_url',
        'record_id_or_metric',
        'observed_value',
        'expected_value',
        'reproduction_command',
        'environment',
      ],
      verification_criteria: [
        'temperature=0.0',
        'seed=42',
        'vmmap/pmset telemetry or exact formula diff against src/lib/compatibilityEngine.js',
      ],
    },
    benchmark_request: {
      label_ja: '新規実測ベンチマークのリクエスト',
      label_en: 'Physical Hardware Benchmark Request',
      summary_ja:
        '未実測のApple Silicon構成・モデル量子化・コンテキスト長について、M4実機等での一次実測をリクエストするためのガイドです。',
      summary_en:
        'Request new physical Apple Silicon measurements for unmeasured RAM tiers, model quantizations, or context windows.',
      submission_url:
        'https://github.com/kaneko-ai/siliconbench/issues/new?labels=benchmark-request&template=benchmark-request.md',
      required_fields: [
        'hardware_id',
        'model_name',
        'quantization',
        'context_tokens',
        'use_case',
        'priority_rationale',
      ],
      measurement_protocol: [
        '1K/4K/8K decode tok/s',
        'TTFT mean and P95',
        'dirty malloc heap via vmmap',
        'pmset -g thermlog & sysctl vm.swapusage',
      ],
    },
  },
  triage_sla: {
    acknowledgement_days: 7,
    errata_patch_target_days: 14,
    changelog_policy: 'All verified errata bump dataset patch/minor version with dated notes.',
  },
});
