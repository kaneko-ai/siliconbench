/**
 * ChaosBarrier-16G Pro Suite v2 — Top 15 High-Intent Pages CTA SSOT.
 * Tomorrow morning: replace ONLY `CB16G_BOOTH_URL` on the line below with the live BOOTH URL.
 */
export const CB16G_BOOTH_URL = 'TODO_BOOTH_URL';

export const CB16G_PRODUCT_NAME = 'ChaosBarrier-16G Pro Suite v2';

export const CB16G_UTM_STATIC = {
  utm_source: 'siliconbench',
  utm_medium: 'cta',
  utm_campaign: 'cb16g_v2_launch',
};

export const CB16G_COPY_VARIANTS = {
  oom_swap: {
    heading: 'ChaosBarrier-16G Pro Suite v2',
    line1: '3大ランタイム自動検知＋2段階ガード（閾値6,120 MB/上限6,144 MB）で保護。',
    line2: '商用4モデル・15条件実測付。無料診断版 ¥0／フル版 ¥1,480（税込・買い切り）。',
    linkText: '無料診断版（¥0）をBOOTHで見る →',
  },
  runtime: {
    heading: 'ChaosBarrier-16G Pro Suite v2',
    line1: 'Ollama/LM Studio/llama.cpp自動検知＋0.10秒監視（上限6,144 MB）。',
    line2: '安全起動コマンド1クリック生成。無料診断版 ¥0／フル版 ¥1,480（税込・買い切り）。',
    linkText: '無料診断版（¥0）をBOOTHで見る →',
  },
  launchd: {
    heading: 'ChaosBarrier-16G Pro Suite v2',
    line1: 'START_HERE起動・launchd常駐＋2段階保護（閾値6,120 MB/上限6,144 MB）。',
    line2: 'インシデント自動保存・解除対応。無料診断版 ¥0／フル版 ¥1,480（税込・買い切り）。',
    linkText: '無料診断版（¥0）をBOOTHで見る →',
  },
  simulator: {
    heading: 'ChaosBarrier-16G Pro Suite v2',
    line1: '外部依存ゼロの16GB予算シミュレーター＋2段階保護（閾値6,120 MB/上限6,144 MB）。',
    line2: 'プレイブック・15条件生データ付。無料診断版 ¥0／フル版 ¥1,480（税込・買い切り）。',
    linkText: '無料診断版（¥0）をBOOTHで見る →',
  },
};

export const CB16G_TOP15_PAGES = {
  '/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/': {
    pageSlug: 'apple-silicon-metal-oom-swap-thrashing-fix-guide',
    variant: 'oom_swap',
    reason: 'Metal OOM・Swapスラッシング・OSフリーズ解消の最重要直結ピラー記事',
  },
  '/articles/m4-mac-mini-16gb-autonomous-agent-troubleshooting-hub/': {
    pageSlug: 'm4-mac-mini-16gb-autonomous-agent-troubleshooting-hub',
    variant: 'launchd',
    reason: '16GB M4 Mac mini無人エージェント常駐時のメモリ圧迫・障害復旧ハブ',
  },
  '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/': {
    pageSlug: 'm4-mac-mini-ollama-llamacpp-mlx-comparison-guide',
    variant: 'runtime',
    reason: '16GB M4 Mac miniでのOllama・llama.cpp等ランタイム選定読者に直結',
  },
  '/articles/apple-silicon-llm-kv-cache-quantization-context-guide/': {
    pageSlug: 'apple-silicon-llm-kv-cache-quantization-context-guide',
    variant: 'oom_swap',
    reason: '長文KVキャッシュ膨張による12.42 GiB超過・Swap急増対策に直結',
  },
  '/articles/m4-mac-mini-24x7-always-on-power-launchd-guide/': {
    pageSlug: 'm4-mac-mini-24x7-always-on-power-launchd-guide',
    variant: 'launchd',
    reason: '24時間無停止運用・launchd自動常駐デーモン設計と直接合致',
  },
  '/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/': {
    pageSlug: 'm4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark',
    variant: 'oom_swap',
    reason: '16GB実機での連続推論・Swap耐久検証読者向けの長時間保護導線',
  },
  '/articles/m4-mac-mini-16gb-hybrid-llm-guide/': {
    pageSlug: 'm4-mac-mini-16gb-hybrid-llm-guide',
    variant: 'runtime',
    reason: '16GB M4 Mac miniローカルLLM常用運用の代表ピラー記事',
  },
  '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/': {
    pageSlug: 'm4-mac-mini-16gb-vs-24gb-local-llm-buying-guide',
    variant: 'simulator',
    reason: '16GB機のメモリ上限境界を確認し16GBで安全運用したい層に直結',
  },
  '/tools/apple-silicon-llm-calculator/': {
    pageSlug: 'apple-silicon-llm-calculator',
    variant: 'simulator',
    reason: '16GB等のVRAM残量・OOM境界を試算中の高購買意欲ツール利用者',
  },
  '/tools/apple-silicon-llm-speed-kv-calculator/': {
    pageSlug: 'apple-silicon-llm-speed-kv-calculator',
    variant: 'simulator',
    reason: 'コンテキスト長増加に伴うKV肥大化・Swap危険域を試算するツール利用者',
  },
  '/apple-silicon-llm-matrix/': {
    pageSlug: 'apple-silicon-llm-matrix',
    variant: 'runtime',
    reason: '16GBを含むメモリ帯別のモデル動作可否早見表の参照読者',
  },
  '/compatibility/m4-16gb-qwen25-14b-q4-k-m/': {
    pageSlug: 'm4-16gb-qwen25-14b-q4-k-m',
    variant: 'oom_swap',
    reason: 'M4 16GB×Qwen2.5 14B（4K時10.37 GiB・8K超でSwap境界に入る高需要構成）',
  },
  '/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/': {
    pageSlug: 'm4-16gb-deepseek-r1-14b-q4-k-m',
    variant: 'oom_swap',
    reason: 'M4 16GB×DeepSeek-R1 14B（推論連鎖でKVが膨らみSwap境界に達しやすい構成）',
  },
  '/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/': {
    pageSlug: 'm4-16gb-bonsai-25-27b-q2-0-mtp',
    variant: 'runtime',
    reason: 'M4 16GB一次実測構成（安全起動フラグ管理が必須の16GB代表構成）',
  },
  '/compatibility/m4-16gb-gemma-3-27b-q4-k-m/': {
    pageSlug: 'm4-16gb-gemma-3-27b-q4-k-m',
    variant: 'oom_swap',
    reason: 'M4 16GB×Gemma 3 27B（重み16.44 GiBで起動時にSwap崩壊・フリーズを招く典型構成）',
  },
};

export function buildCb16gBoothUrl(pageSlug) {
  const base = String(CB16G_BOOTH_URL).trim().replace(/\?$/, '');
  const sep = base.includes('?') ? '&' : '?';
  const qs =
    `utm_source=${encodeURIComponent(CB16G_UTM_STATIC.utm_source)}` +
    `&utm_medium=${encodeURIComponent(CB16G_UTM_STATIC.utm_medium)}` +
    `&utm_campaign=${encodeURIComponent(CB16G_UTM_STATIC.utm_campaign)}` +
    `&utm_content=${encodeURIComponent(pageSlug)}`;
  return `${base}${sep}${qs}`;
}

export function getChaosBarrierCta(canonicalPath) {
  const entry = CB16G_TOP15_PAGES[canonicalPath];
  if (!entry) return null;
  const copy = CB16G_COPY_VARIANTS[entry.variant];
  if (!copy) {
    throw new Error(`[cb16g-cta] Unknown copy variant: ${entry.variant}`);
  }
  return {
    canonicalPath,
    pageSlug: entry.pageSlug,
    variant: entry.variant,
    reason: entry.reason,
    heading: copy.heading,
    line1: copy.line1,
    line2: copy.line2,
    linkText: copy.linkText,
    href: buildCb16gBoothUrl(entry.pageSlug),
  };
}
