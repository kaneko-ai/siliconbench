/**
 * Deterministic related-verification recommendation engine (3–5 cards per page).
 * Scores same-language pages by shared topic tags and category diversity so every
 * article/benchmark/matrix/dataset/tool routes users cleanly to the next verification.
 */

const ENTRIES = [
  // ---- JA ----
  { href: '/compatibility/', lang: 'ja', kind: 'マトリクス', title: 'Apple Silicon 56構成 互換性マトリクス', desc: '16GB〜128GB × 8モデルの余裕・速度・TCO一覧', tags: ['memory', 'benchmark', 'compat', 'buying'] },
  { href: '/data/', lang: 'ja', kind: '一次データ', title: '一次実測データ公開 JSON / CSV (v1)', desc: 'M4 16GB実測13レコード（CC-BY-4.0）', tags: ['dataset', 'benchmark', 'memory', 'thermal'] },
  { href: '/apple-silicon-llm-matrix/', lang: 'ja', kind: '早見表', title: 'Apple Silicon × LLM 動作早見表', desc: '8GB〜64GB以上でのモデル収容ライン', tags: ['memory', 'compat', 'buying'] },
  { href: '/articles/m4-mac-mini-16gb-hybrid-llm-guide/', lang: 'ja', kind: '実測ピラー', title: 'M4 16GB ハイブリッド常時稼働ガイド', desc: '27B Q2_0 16.21 tok/s・ヒープ236 MBの最適化手順', tags: ['memory', 'benchmark', 'engine', 'agent', 'buying'] },
  { href: '/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/', lang: 'ja', kind: '耐久実測', title: '150ラウンド連続推論・熱耐久ベンチ', desc: '1K/4K/8Kでpmset熱警告0件を実証', tags: ['thermal', 'benchmark', 'power', 'dataset'] },
  { href: '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/', lang: 'ja', kind: '購入比較', title: 'M4 Mac mini 16GB vs 24GB 比較', desc: '12.42 GiB実測上限と増設の損益分岐点', tags: ['buying', 'memory', 'compat', 'vps'] },
  { href: '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/', lang: 'ja', kind: '購入比較', title: 'M5 Pro/Max/Ultra vs M4 vs RTX 5090', desc: '帯域幅120〜1,792 GB/sと電気代の横並び検証', tags: ['buying', 'm5-gpu', 'memory', 'power'] },
  { href: '/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/', lang: 'ja', kind: '障害対策', title: 'Metal OOM・Swapスラッシング解消ガイド', desc: 'Dirtyヒープ-90.1%・物理常駐-68.4%の実測手順', tags: ['memory', 'agent', 'engine', 'benchmark'] },
  { href: '/articles/apple-silicon-llm-kv-cache-quantization-context-guide/', lang: 'ja', kind: '最適化', title: 'KVキャッシュ量子化 (q8_0 / q4_0) ガイド', desc: '長文コンテキスト時のメモリ膨張を防ぐ設定', tags: ['memory', 'engine', 'benchmark'] },
  { href: '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/', lang: 'ja', kind: '比較', title: 'Ollama・llama.cpp・MLX 比較ガイド', desc: '16GB機で失敗しない推論エンジン選定基準', tags: ['engine', 'memory', 'benchmark'] },
  { href: '/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/', lang: 'ja', kind: 'ストレージ', title: '外付けNVMe SSD選びとUSB4設計', desc: 'Gen 2x2の10Gbps落ちを避け内蔵SSD寿命を保護', tags: ['ssd', 'buying', 'memory'] },
  { href: '/articles/m4-mac-mini-24x7-always-on-power-launchd-guide/', lang: 'ja', kind: '常時稼働', title: '24時間稼働の電源・launchd運用設計', desc: '待機6W想定・自動復帰・ログ肥大防止の実装', tags: ['power', 'thermal', 'vps', 'agent'] },
  { href: '/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/', lang: 'ja', kind: '周辺機器', title: 'Mac mini 周辺機器完全ガイド（9選）', desc: 'USB4 SSD・スマートプラグ・正弦波UPS選定', tags: ['ssd', 'power', 'buying'] },
  { href: '/articles/japan-vps-5-providers-comparison-bot-llm/', lang: 'ja', kind: 'VPS比較', title: '国内VPS 5社徹底比較（Bot・LLM併用）', desc: '2GB/4GB/16GBの料金・試用・向き不向き', tags: ['vps', 'buying', 'agent', 'web'] },
  { href: '/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/', lang: 'ja', kind: 'VPS比較', title: 'Laravel for Rust × 国内VPS 5社', desc: '単一バイナリ化によるメモリ圧縮とVPS選定', tags: ['vps', 'web', 'engine'] },
  { href: '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/', lang: 'ja', kind: 'VPS防御', title: 'AIボット急増とCloudflare WAF防御', desc: '小規模VPSの帯域・CPUを守る無料枠設計', tags: ['vps', 'web', 'agent'] },
  { href: '/articles/ai-agent-cache-billing-sandbox-guide/', lang: 'ja', kind: 'エージェント', title: 'キャッシュ失効課金とサンドボックス隔離', desc: 'LLMエージェントの暴走コストと安全設計', tags: ['agent', 'vps', 'buying'] },
  { href: '/articles/selfhosted-git-low-latency-cli-iac-guide/', lang: 'ja', kind: 'インフラ', title: '軽量VPSとMacのセルフホストGit/IaC', desc: '低遅延CLI・隔離開発ノードの構築手順', tags: ['vps', 'web', 'power'] },
  { href: '/articles/rtk-rust-token-killer-m4-benchmark-guide/', lang: 'ja', kind: '実測検証', title: 'rtk (Rust Token Killer) M4実測', desc: 'CLI出力バイト削減最大87.3%の効果と限界', tags: ['agent', 'benchmark', 'engine'] },
  { href: '/articles/m4-mac-mini-16gb-autonomous-agent-troubleshooting-hub/', lang: 'ja', kind: '復旧ハブ', title: '自律LLMエージェント障害復旧ハブ', desc: '5大障害領域の切り分けコマンドと基準フラグ', tags: ['agent', 'memory', 'thermal', 'power'] },
  { href: '/articles/quixiai-nvdriver-rust-nvidia-vs-apple-silicon-llm-guide/', lang: 'ja', kind: '動向比較', title: 'QuixiAI nvdriver vs M4 Mac mini', desc: 'Rust製GPUドライバ動向と26W省電力機の住み分け', tags: ['m5-gpu', 'engine', 'power'] },
  { href: '/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/', lang: 'ja', kind: '動向検証', title: 'Looped Transformer・YASAKANI検証', desc: '省パラメータ反復構造とRTX 5090仕様境界', tags: ['m5-gpu', 'benchmark', 'memory'] },
  { href: '/tools/apple-silicon-llm-calculator/', lang: 'ja', kind: '計算機', title: 'VRAM容量・電気代シミュレーター', desc: '16GB〜64GB別のMetal判定と回収月を試算', tags: ['tool', 'memory', 'power', 'buying'] },
  { href: '/tools/vps-vs-local-mac-cost-calculator/', lang: 'ja', kind: '計算機', title: 'VPS vs Mac mini 3年TCO計算機', desc: '国内5社と電気代込み累計コストを比較', tags: ['tool', 'vps', 'buying', 'power'] },
  { href: '/tools/apple-silicon-llm-speed-kv-calculator/', lang: 'ja', kind: '計算機', title: '推論速度・KVキャッシュ計算機', desc: '帯域幅ベースtok/sと4k〜128k必要RAMを試算', tags: ['tool', 'memory', 'engine', 'benchmark'] },
  { href: '/tools/llm-api-vs-mac-mini-breakeven-calculator/', lang: 'ja', kind: '計算機', title: 'API課金 vs Mac損益分岐点計算機', desc: '月間トークン量から買い切り回収月を算出', tags: ['tool', 'buying', 'agent'] },
  { href: '/tools/mac-mini-llm-ssd-usb4-transfer-calculator/', lang: 'ja', kind: '計算機', title: '必要SSD容量・USB4転送計算機', desc: '10Gbps落下時と40Gbpsの待ち時間差を比較', tags: ['tool', 'ssd', 'buying'] },

  // ---- EN ----
  { href: '/en/compatibility/', lang: 'en', kind: 'Matrix', title: '56-Config Compatibility Matrix', desc: 'Fit, KV headroom, tok/s & 36-mo TCO (16GB–128GB)', tags: ['memory', 'benchmark', 'compat', 'buying'] },
  { href: '/en/data/', lang: 'en', kind: 'Open Data', title: 'Empirical Benchmark Dataset v1', desc: '13 M4 16GB measured records in JSON / CSV', tags: ['dataset', 'benchmark', 'memory', 'thermal'] },
  { href: '/en/m4-mac-mini-16gb-hybrid-llm-guide/', lang: 'en', kind: 'Pillar', title: 'M4 Mac mini 16GB Hybrid LLM Guide', desc: '16.21 tok/s on 27B Q2_0 & 236 MB dirty heap', tags: ['memory', 'benchmark', 'engine', 'agent', 'buying'] },
  { href: '/en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/', lang: 'en', kind: 'Endurance', title: '150-Round Thermal Endurance Test', desc: '0 pmset thermal warnings across 1K/4K/8K prompts', tags: ['thermal', 'benchmark', 'power', 'dataset'] },
  { href: '/en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/', lang: 'en', kind: 'Buying', title: 'M4 Mac mini 16GB vs 24GB Guide', desc: '12.42 GiB measured cap vs higher-RAM quant fit', tags: ['buying', 'memory', 'compat', 'vps'] },
  { href: '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/', lang: 'en', kind: 'Buying', title: 'M5 Pro/Max/Ultra vs M4 & RTX 5090', desc: 'Bandwidth (120–1,792 GB/s) & power trade-offs', tags: ['buying', 'm5-gpu', 'memory', 'power'] },
  { href: '/en/apple-silicon-metal-oom-swap-thrashing-fix-guide/', lang: 'en', kind: 'Tuning', title: 'Fix Metal OOM & Swap Thrashing', desc: 'Cutting dirty heap by 90.1% on Apple Silicon', tags: ['memory', 'agent', 'engine', 'benchmark'] },
  { href: '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/', lang: 'en', kind: 'Storage', title: 'External USB4 NVMe Storage Setup', desc: 'Avoiding the 10 Gbps USB 3.2 Gen 2x2 Mac cap', tags: ['ssd', 'buying', 'memory'] },
  { href: '/en/m4-mac-mini-24x7-always-on-power-launchd-guide/', lang: 'en', kind: '24/7 Ops', title: '24/7 M4 Mac mini Power & launchd', desc: 'Always-on idle power, sleep prevention & logs', tags: ['power', 'thermal', 'vps', 'agent'] },
  { href: '/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/', lang: 'en', kind: 'Gear Guide', title: 'Mac mini 24/7 LLM Hardware Guide', desc: 'USB4 NVMe enclosures, watt meter & sine-wave UPS', tags: ['ssd', 'power', 'buying'] },
  { href: '/en/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/', lang: 'en', kind: 'Security', title: 'AI Bot Traffic & Small VPS Defense', desc: 'Cloudflare Radar findings & free WAF rules', tags: ['vps', 'web', 'agent'] },
  { href: '/en/rtk-rust-token-killer-m4-benchmark-guide/', lang: 'en', kind: 'Benchmark', title: 'rtk (Rust Token Killer) M4 Test', desc: 'Up to 87.3% CLI byte reduction on pytest logs', tags: ['agent', 'benchmark', 'engine'] },
  { href: '/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/', lang: 'en', kind: 'Research', title: 'Looped Transformers & YASAKANI Test', desc: 'Parameter-looping vs RTX 5090 VRAM limits', tags: ['m5-gpu', 'benchmark', 'memory'] },
  { href: '/en/tools/apple-silicon-llm-calculator/', lang: 'en', kind: 'Calculator', title: 'VRAM & Electricity Calculator (USD)', desc: 'Metal headroom & US/EU power bill estimator', tags: ['tool', 'memory', 'power', 'buying'] },
  { href: '/en/tools/vps-vs-local-mac-cost-calculator/', lang: 'en', kind: 'Calculator', title: 'VPS vs Local Mac TCO Calc (USD)', desc: '36-month cost curve & break-even estimator', tags: ['tool', 'vps', 'buying', 'power'] },
  { href: '/en/tools/apple-silicon-llm-speed-kv-calculator/', lang: 'en', kind: 'Calculator', title: 'LLM Speed & KV Cache Calculator', desc: 'Bandwidth tok/s & 4K–128K KV RAM scaling', tags: ['tool', 'memory', 'engine', 'benchmark'] },
  { href: '/en/tools/llm-api-vs-mac-mini-breakeven-calculator/', lang: 'en', kind: 'Calculator', title: 'Cloud API vs Mac ROI Calculator', desc: 'Payback month with prompt-cache hit modeling', tags: ['tool', 'buying', 'agent'] },
  { href: '/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/', lang: 'en', kind: 'Calculator', title: 'NVMe Size & USB4 Transfer Calc', desc: '1–4TB sizing & 40Gbps vs 10Gbps load times', tags: ['tool', 'ssd', 'buying'] },
];

function inferTags(path) {
  const p = path.toLowerCase();
  const tags = new Set();
  if (p.includes('compat') || p.includes('matrix')) { tags.add('memory'); tags.add('compat'); tags.add('benchmark'); }
  if (p.includes('data')) { tags.add('dataset'); tags.add('benchmark'); tags.add('memory'); }
  if (p.includes('vps') || p.includes('cloudflare') || p.includes('git') || p.includes('laravel')) { tags.add('vps'); tags.add('web'); }
  if (p.includes('ssd') || p.includes('nvme') || p.includes('accessories')) { tags.add('ssd'); tags.add('buying'); }
  if (p.includes('24x7') || p.includes('power') || p.includes('endurance') || p.includes('thermal')) { tags.add('power'); tags.add('thermal'); }
  if (p.includes('oom') || p.includes('kv-cache') || p.includes('speed-kv') || p.includes('ollama')) { tags.add('memory'); tags.add('engine'); }
  if (p.includes('m5') || p.includes('rtx5090') || p.includes('nvdriver') || p.includes('looped')) { tags.add('m5-gpu'); tags.add('buying'); }
  if (p.includes('agent') || p.includes('rtk') || p.includes('cache-billing')) { tags.add('agent'); tags.add('benchmark'); }
  if (p.includes('tools/')) { tags.add('tool'); tags.add('buying'); }
  if (p.includes('16gb-vs-24gb') || p.includes('buying')) { tags.add('buying'); tags.add('memory'); }
  if (tags.size === 0) { tags.add('memory'); tags.add('benchmark'); }
  return tags;
}

/**
 * Return exactly `count` (default 4, strictly within 3..5) related verification cards.
 */
export function getRelatedVerifications(canonicalPath = '/', lang = 'ja', count = 4) {
  const clamped = Math.max(3, Math.min(5, count));
  const locale = lang === 'en' ? 'en' : 'ja';
  const pool = ENTRIES.filter((e) => e.lang === locale && e.href !== canonicalPath);
  const selfEntry = ENTRIES.find((e) => e.href === canonicalPath);
  const myTags = selfEntry ? new Set(selfEntry.tags) : inferTags(canonicalPath);

  const scored = pool.map((cand, idx) => {
    let score = 0;
    for (const t of cand.tags) {
      if (myTags.has(t)) score += 3;
    }
    // Slight preference for pairing an article with a calculator or open dataset
    if (!canonicalPath.includes('/tools/') && cand.tags.includes('tool')) score += 1;
    if (canonicalPath.includes('/compatibility/') && cand.href.endsWith('/data/')) score += 2;
    if (canonicalPath.includes('/compatibility/') && cand.href.endsWith('/compatibility/')) score += 3;
    return { cand, score, idx };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, clamped).map((s) => s.cand);
}
