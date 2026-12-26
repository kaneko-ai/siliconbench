/**
 * Unique 2-sentence LLMO conclusion blocks for the 26 major non-compactCta pages.
 * Each entry answers: (1) who / at what VRAM or Metal ceiling / chooses what,
 * and (2) the quantitative boundary condition for upgrading, quantizing, or offloading.
 */

export const LLMO_CONCLUSION_BLOCKS = {
  // 6 major comparison guides
  '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/':
    '7B〜14Bや27B Q2_0（7.37 GiB）を単一ユーザーで回す開発者は、Metal実測上限12.42 GiBに収まるM4 Mac mini 16GB（実測16.21 tok/s）を選ぶべきです。ただし27B Q4_K_M（約16.5 GiB）や長文KVを常用するなら、実効推定約18.0 GiBの24GB構成でも不足するため32GB以上または外部API併用へ切り替えてください。',
  '/en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/':
    'Solo developers targeting 7B to 14B models or 27B Q2_0 (7.37 GiB) should select the measured M4 Mac mini 16GB because it fits inside the 12.42 GiB Metal ceiling at 16.21 tok/s. When your weights approach 27B Q4_K_M (~16.5 GiB) or heavy context caches, even the estimated ~18.0 GiB ceiling on 24GB runs short, so move to 32GB unified memory or API fallback.',
  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/':
    '予算10万円以下かつ単一利用のエンジニアはM4 16GB（120 GB/s実測基点）で始め、27B Q4以上や複数人同時処理には公式仕様のM5 Max 36GB（460 GB/s）やM5 Pro 64GB（307 GB/s）を選ぶのが合理的です。境界として、32GB以下のVRAMに収まり575W TGPの電力を許容できるCUDA用途のみRTX 5090（1,792 GB/s・未実測）が優位になり、70B Q4（約42GB）超は単体で乗り切りません。',
  '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/':
    'Budget-constrained builders staying under 12.42 GiB Metal memory keep the lab-measured M4 16GB (120 GB/s), whereas teams running 27B Q4 or 64GB-class local models step up to official-spec M5 Max 36GB (460 GB/s) or M5 Pro 64GB (307 GB/s). Reserve the unmeasured RTX 5090 (1,792 GB/s, 575W TGP) strictly for CUDA workloads inside 32GB VRAM, because 70B Q4 weights (~42GB) still spill beyond a single card.',
  '/articles/japan-vps-5-providers-comparison-bot-llm/':
    '24時間のWebhook受信や監視Botを動かす運用者は、月額上限770円〜2,033円（税込・2026-12-22確認）の国内VPS 2GB帯と自宅M4 16GBを役割分担する二層構成が現実的です。逆に16GB帯VPS（月額8,800〜15,730円目安）へ重い推論を載せると数ヶ月〜1年強でMac本体が損益分岐するため、27B推論（16.21 tok/s実測）はローカル側へ残してください。',
  '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/':
    '16GB M4 Mac mini（Metal上限12.42 GiB）で導入速度を重視する利用者はOllama、常駐ヒープ236 MBとKV制御を詰めたい無人運用者はllama.cpp（16.21 tok/s実測）、Python検証派はMLXを選ぶと手戻りを減らせます。複数エンジンで同一モデルを重複保存すると内蔵SSDが圧迫されるため、重み保管先が数十GBを超えたらUSB4（40Gbps）外付けNVMeへ逃がしてください。',

  // 5 hub, data, and matrix pages
  '/compatibility/':
    '購入前にモデル適合を確定したい日本語ユーザーは、7ハード構成×8モデルの56通り（実測1件・推算55件）を横断できる本マトリクスで4K必須容量とMetal上限の差を先に照合すべきです。残余白がマイナスまたはスワップ域に入る構成はdecode速度が急落するため、量子化を下げるか国内VPS 2GB帯への分離を検討してください。',
  '/en/compatibility/':
    'Buyers sizing Apple Silicon for local weights should filter this 56-config compatibility index (1 measured M4 16GB baseline plus 55 modeled pairs) against each tier Metal working-set ceiling before purchasing RAM. Any pairing that exceeds usable GiB at 4K or 16K context triggers SSD swap throttling, marking the exact threshold to quantize lower or offload externally.',
  '/data/':
    '実測値を再検証・引用したい研究者やエンジニアは、CC-BY-4.0公開のM4 Mac mini 16GB一次ログ（12.42 GiB上限・16.21 tok/s・熱警告0件）をJSON/CSVから直接取得できます。未計測の24GB〜128GB帯や新世代モデル仕様はnullおよび推算ラベルで厳格に分離しており、実測値との混同を許容しない設計です。',
  '/en/data/':
    'Engineers auditing our findings can download the primary CC-BY-4.0 JSON and CSV dataset capturing the physical M4 Mac mini 16GB baseline (12.42 GiB Metal cap, 16.21 tok/s, zero pmset thermal alerts). Higher memory tiers and upcoming silicon entries stay strictly labeled as modeled or null until physically benchmarked, preventing mixed-provenance conclusions.',
  '/apple-silicon-llm-matrix/':
    'M4世代とM5世代の選定で迷う導入担当者は、帯域120 GB/sの実測基点（M4 16GB）と307〜1,228 GB/sの公称帯域モデルを同一の比較軸で並べた本テーブルから対象帯域を特定できます。モデル重みとKVキャッシュの合計が実効GiB上限の8割を超えた時点が、上位帯域機または量子化変更の判断境界です。',

  // 10 interactive calculators
  '/tools/apple-silicon-llm-calculator/':
    '手元のMacまたは購入候補のVRAM収支を知りたい人は、統合メモリ容量・量子化ビット・コンテキスト長を入力してMetal上限（16GB実測12.42 GiB基準）に対する余裕幅を事前判定できます。試算結果がスワップ警告または上限超過になった場合は、KV量子化（q4_0）の適用か32GB以上への増設が必要になる境界ラインです。',
  '/tools/apple-silicon-llm-speed-kv-calculator/':
    '長文チャットやRAGの応答待ち時間を予測したい開発者は、チップ帯域幅（120〜1,228 GB/s）とKVキャッシュ形式から理論decode速度（tok/s）と必要GiBを同時に試算できます。コンテキスト長32K〜128Kでメモリ残量が枯渇する条件では実効速度が理論値より大きく低下するため、上限前のチャンク分割やctx制限を実施してください。',
  '/tools/llm-api-vs-mac-mini-breakeven-calculator/':
    '従量課金APIの月額請求が増え始めた個人・小規模チームは、月間トークン量とローカル移行率を入れてM4 16GB〜M5 Ultra各構成の回収月数と電気代を試算すべきです。月間コストが数千円未満かつモデル更新頻度が高い用途ではAPI継続の方が総額有利になり、電気代単価31円/kWh条件で回収が24ヶ月を超えるなら買い替えを見送れます。',
  '/tools/mac-mini-llm-ssd-usb4-transfer-calculator/':
    '内蔵256GB/512GBの容量不足に直面するMac mini利用者は、モデル総容量とインターフェース規格（USB4 40Gbps／Thunderbolt 4対USB 3.2 Gen 2x2）から転送秒数と実効帯域を比較できます。Mac環境ではGen 2x2接続が10Gbpsへ頭打ちになるため、10GB超の重みを頻繁に入れ替えるなら40Gbps対応ケースを選ぶ境界条件が明確になります。',
  '/tools/vps-vs-local-mac-cost-calculator/':
    '買い切りMac miniと月額VPSのどちらが得か迷う運用者は、運用月数（6〜36ヶ月）と稼働時間（1kWh=31円仮定）を入力して国内VPS 5社との累計TCO交点を比較できます。2GB帯の常駐Bot（月額上限770〜2,033円）は長期間VPSが安価に推移する一方、16GB帯（8,800円〜）が必要になった時点がローカル購入へ切り替える分岐点です。',
  '/en/tools/apple-silicon-llm-calculator/':
    'Developers checking hardware fit enter unified memory tier, quantization bits, and prompt context to compare required GiB against the measured 12.42 GiB Metal ceiling on M4 16GB. Crossing into swap-risk territory signals the hard boundary where you must apply q4_0 KV quantization, drop model size, or move up to 32GB unified memory.',
  '/en/tools/apple-silicon-llm-speed-kv-calculator/':
    'Engineers sizing long-context sessions use chip bandwidth (120 to 1,228 GB/s) and KV precision inside this tool to project token speed (tok/s) alongside cache GiB growth. Once 32K to 128K context allocations crowd out OS headroom, real decode throughput drops sharply below bandwidth theory unless context is capped or quantized.',
  '/en/tools/llm-api-vs-mac-mini-breakeven-calculator/':
    'Teams balancing recurring cloud bills against local hardware input monthly token volume and offload ratio to model payback months across M4 16GB through M5 Ultra presets. If projected payback stretches past 24 months at $0.17/kWh or workloads demand rapid frontier-model swaps, metered cloud APIs remain the lower-risk spending choice.',
  '/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/':
    'Mac mini owners offloading oversized weights evaluate 1TB to 4TB NVMe pools across Thunderbolt 4, USB4 (40Gbps), USB 3.2 Gen 2x2, and SMB shares to predict load times in seconds. Because Apple Silicon caps Gen 2x2 enclosures at 10Gbps, switching models larger than 10GB regularly favors genuine 40Gbps controllers to avoid transfer bottlenecks.',
  '/en/tools/vps-vs-local-mac-cost-calculator/':
    'Infrastructure planners weighing upfront Mac ownership against monthly VPS hosting compare 6 to 36 month cumulative spend across five Japan VPS providers and local power draw. Lightweight 2GB daemons (JPY 770 to 2,033 per month) favor VPS longevity, whereas sustained 16GB RAM requirements tilt total ownership cost toward buying local silicon within roughly one year.',

  // 5 flagship EN guides
  '/en/m4-mac-mini-16gb-hybrid-llm-guide/':
    'Solo engineers running privacy-sensitive local tasks on a 16GB M4 Mac mini should process 7B to 27B Q2_0 (16.21 tok/s, 12.42 GiB Metal cap) locally while routing public webhooks to a low-cost 2GB VPS. Splitting workloads keeps local RAM clear of network daemons and triggers cloud fallback strictly when weights exceed 12.42 GiB or concurrency climbs past one stream.',
  '/en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/':
    'Operators scheduling unattended overnight batch inference on M4 Mac mini 16GB can run sustained 27B Q2_0 workloads for 150 rounds (4 hours) with zero pmset thermal alerts and stable 236 MB dirty heap. Watch ambient intake temperatures and swap counters closely, because exceeding the 12.42 GiB Metal working set erodes throughput far sooner than chassis heat.',
  '/en/m4-mac-mini-24x7-always-on-power-launchd-guide/':
    'Self-hosters operating a headless M4 Mac mini around the clock should pair launchd supervision, FileVault reboot awareness, and a measured 6W idle budget to keep monthly electricity near a few dollars. When automatic power-loss recovery or strict public uptime SLAs are mandatory, keep external entrypoints on a remote VPS with redundant grid power.',
  '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/':
    'Developers outgrowing 256GB or 512GB internal storage should move GGUF and MLX model caches onto a USB4 or Thunderbolt 4 (40Gbps) external NVMe SSD instead of slower 10Gbps enclosures or SMB network shares. Preserving fast sequential reads minimizes cold model swap stalls while keeping macOS swap space free on the internal boot drive.',
  '/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/':
    'Builders deploying a 24/7 Mac mini LLM node should budget for three core peripherals: a Thunderbolt 4 or USB4 NVMe enclosure, a pure sine-wave UPS, and a wall power meter verifying real Watt draw. Add active enclosure cooling and higher-VA battery capacity once external SSD loads exceed 40GB model swaps or attach redundant network gear.',
};

/**
 * Return the bespoke 2-sentence LLMO conclusion block for a canonical path, or null.
 * @param {string} canonicalPath
 * @returns {string | null}
 */
export function getLlmoConclusionBlock(canonicalPath) {
  return LLMO_CONCLUSION_BLOCKS[canonicalPath] ?? null;
}
