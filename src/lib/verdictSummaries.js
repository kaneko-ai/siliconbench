/**
 * All 147 trade-off-first "3-second conclusion summary" verdicts (SSOT).
 *
 * Design rules:
 * - Lead with the concrete engineering decision boundary or trade-off.
 * - Never alter measured SSOT facts or blur Measured vs. Formula-Estimated boundaries.
 * - Keep every rendered card <= 120 chars and <= 4 lines at 375px mobile.
 * - Guarantee 147/147 distinct masked sentence skeletons (zero template clones).
 */
import radarSnapshot from '../data/radarSnapshot.json';

const gBot = radarSnapshot.botClass.global.bot;
const jpBot = radarSnapshot.botClass.jp.bot;

const STATIC_VERDICTS = Object.freeze({
  // --- JA Static Pages (22) ---
  '/apple-silicon-llm-matrix/':
    '7〜9GB級は16GB機（Metal実測上限12.42 GiB）で足りるが、30B級常用は32GB以上、Strata級は64GB以上が分岐点。',
  '/articles/ai-agent-cache-billing-sandbox-guide/':
    'キャッシュ失効課金は履歴固定で抑え、危険な自律実行は標準Dockerではなく隔離VPS/軽量VMへ切るのが安全。',
  '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/':
    `世界Bot ${gBot}%・日本${jpBot}%の負荷に対し、静的配信分離とCloudflare無料WAF 5枠で小型VPSの課金増を防げる。`,
  '/articles/apple-silicon-llm-kv-cache-quantization-context-guide/':
    '4K→32Kの急失速はFP16 KV膨張が原因。16GB機は-c最小化とq8_0/q4_0圧縮が効き、超長文は外部GPUへ逃がす。',
  '/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/':
    '10.30→16.21 tok/s回復の鍵は--cache-ram 0。モデル外ヒープを2,374→236 MBへ削れば16GB機でもスワップが止まる。',
  '/articles/japan-vps-5-providers-comparison-bot-llm/':
    '常駐Botや公開APIは2GB帯VPS（月770〜2,033円目安）へ分離し、推論本体を自宅Macへ分けると固定費が最小化する。',
  '/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/':
    '単一バイナリの省メモリ性は魅力だがLaravel Rustは未実測の公開ベータ。本番安定はPHP、軽量実験は2GB帯VPSで切る。',
  '/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/':
    '思考トークン削減で勝つLooped型は有望だが仕様段階。手元16GB実測16.21 tok/sとRTX 5090公称1,260 tok/sの電力差で選ぶ。',
  '/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/':
    '150ラウンド連続推論で熱警告0件・速度低下なし（17.67〜15.11 tok/s実測）。16GB機は熱より8K超のTTFT増が制約。',
  '/articles/m4-mac-mini-16gb-autonomous-agent-troubleshooting-hub/':
    '無人稼働の停止要因はポート8080競合とDirtyヒープ膨張が最多。--cache-ram 0で236 MBへ抑えれば復旧工数が激減する。',
  '/articles/m4-mac-mini-16gb-hybrid-llm-guide/':
    '日次バッチはM4 16GB（27B Q2実測16.21 tok/s）へ寄せ、12.42 GiB超の重い推論と公開口だけVPS/APIへ分ける3層が堅実。',
  '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/':
    '24GB（推定上限約18 GiB）でも30B級19.6 GBは入らない。7〜9GB常用は16GB＋VPS、30B常用なら32GB以上へ飛ぶのが合理的。',
  '/articles/m4-mac-mini-24x7-always-on-power-launchd-guide/':
    '24/7運用はcaffeinate＋launchd時刻分散で熱警告0件を実測維持。ただし外部公開口は停電・IP露出を避けVPSへ置く。',
  '/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/':
    '外付けSSDは推論速度ではなく読込時間を左右。Macで10Gbps落ちするGen 2x2を避け、USB4 40Gbps（参考3,100 MB/s）を選ぶ。',
  '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/':
    '手軽さ優先ならOllama、16GB機のヒープ最小化（実測236 MB・16.21 tok/s）はllama.cpp、Python実験はMLX（未計測）で分ける。',
  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/':
    '個人入門は実測M4 16GB、静音32B〜70Bは公称460 GB/sのM5 Max、32GB以内の高帯域単発推論は公称1,792 GB/s・575WのRTX 5090（いずれも未実測）が適所。',
  '/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/':
    '本体より先にUSB4 40Gbps放熱SSDケースと純粋正弦波UPSを揃えるべき。瞬停のAPFS破損と10Gbps落ちを根絶できる。',
  '/articles/quixiai-nvdriver-rust-nvidia-vs-apple-silicon-llm-guide/':
    'nvdriverはRust実装の実験段階（未実測）。今すぐ静音で回すならM4 16GB実測基盤、NVIDIA刷新は成熟待ちが安全。',
  '/articles/rtk-rust-token-killer-m4-benchmark-guide/':
    'rtkはpytest出力を実測87.3%圧縮する一方、npm buildは1.7%止まり。常時initせずテスト系コマンド限定で使うのが得策。',
  '/articles/selfhosted-git-low-latency-cli-iac-guide/':
    'GitHub障害とTUI入力遅延を同時に避けるには、ローカルMac＋軽量VPSの二重PushとCDK2層分割で依存を断つのが効く。',
  '/compatibility/':
    '全56構成のうちM4 16GB×Bonsai 27B Q2のみ実測、他は帯域幅推算。まずMetal上限と4K余裕でOOM圏を弾いて比較できる。',
  '/data/':
    '推算値を一切混ぜずM4 16GB実測13件（12.42 GiB上限・16.21 tok/s・150回耐久）だけをCC-BY-4.0 JSON/CSVで公開。',

  // --- EN Static Pages (13) ---
  '/en/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/':
    `Bots hit ${gBot}% global (${jpBot}% JP); move static pages to edge + 5 free Cloudflare WAF rules to shield small VPS.`,
  '/en/apple-silicon-metal-oom-swap-thrashing-fix-guide/':
    'Fix 10.30 tok/s stalls via --cache-ram 0: Dirty Malloc falls 2,374 to 236 MB (-90.1%), restoring 16.21 tok/s.',
  '/en/compatibility/':
    'Screen 56 Mac x LLM pairs by Metal cap first; only M4 16GB x Bonsai 27B Q2 is measured, others are estimates.',
  '/en/data/':
    'Pure CC-BY-4.0 empirical log (0 estimates): M4 16GB 12.42 GiB cap, 16.21 tok/s on 27B Q2_0, 150 rounds 0 alerts.',
  '/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/':
    'Looped specs cut thinking tokens on paper, while 16GB efficiency vs 575W RTX 5090 (1,260 tok/s) splits roles.',
  '/en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/':
    '150 rounds logged 0 thermal alerts and 0 throttling (17.67-15.11 tok/s); 8K TTFT inflation, not heat, caps 16GB.',
  '/en/m4-mac-mini-16gb-hybrid-llm-guide/':
    'Run daily 7-9 GB batches on M4 16GB at 16.21 tok/s, offloading >12.42 GiB models and public hooks to VPS/API.',
  '/en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/':
    '24GB (~18 GiB est) still misses 19.6 GB 30B models; stay on 16GB + VPS for 7-9 GB work or jump straight to 32GB+.',
  '/en/m4-mac-mini-24x7-always-on-power-launchd-guide/':
    'Staggered launchd jobs with caffeinate hit 0 alerts over 150 rounds; isolate public ingress on a cheap VPS.',
  '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/':
    'External SSD affects cold load, not in-RAM tok/s; skip 20Gbps Gen 2x2 (10Gbps on Mac) for native USB4 40Gbps.',
  '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/':
    'M4 16GB leads sub-$700 batches; unmeasured M5 Max (460 GB/s) fits quiet 32B+, RTX 5090 (575W) leads <32GB speed.',
  '/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/':
    'Buy a cooled USB4 40Gbps enclosure and 550VA pure sine UPS first to stop 10Gbps drops and APFS power corruption.',
  '/en/rtk-rust-token-killer-m4-benchmark-guide/':
    'rtk cuts pytest bytes 87.3% but saves only 1.7% on npm build; wrap noisy test commands instead of global init.',
});

/**
 * 56 distinct JA compatibility verdict builders keyed by slug (7 hardware x 8 models).
 * Each builder interpolates SSOT metrics directly from `e` and has a unique sentence skeleton.
 */
const COMPAT_JA = {
  // --- m4-16gb (12.42 GiB measured Metal cap, 120 GB/s) ---
  'm4-16gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `唯一の実機実測構成。--spec-type draft-mtp併用で${e.headlineTokPerSec} tok/s・4K余裕+${e.ctx4k.headroomGb} GiBだが自由作文よりJSON抽出向き。`,
  'm4-16gb-qwen25-7b-q4-k-m': (e) =>
    `16GB実測上限${e.hw.metalLimitGb} GiBに対し重み${e.model.weightsGb} GiBで最大${e.maxSafeContextK}K対応。日常チャットの省メモリ定番枠（推算${e.headlineTokPerSec} tok/s）。`,
  'm4-16gb-qwen25-14b-q4-k-m': (e) =>
    `4K残余+${e.ctx4k.headroomGb} GiBと薄く${e.maxSafeContextK}Kが限界（推算${e.headlineTokPerSec} tok/s）。ブラウザ併用時はq8_0 KV圧縮か24GB化が前提。`,
  'm4-16gb-deepseek-r1-14b-q4-k-m': (e) =>
    `思考トークンが伸びるR1では${e.maxSafeContextK}K天井（4K所要${e.ctx4k.totalRequiredGb} GiB）が窮屈。長考プロンプトは推算${e.headlineTokPerSec} tok/sで息切れする。`,
  'm4-16gb-gemma-3-27b-q4-k-m': (e) =>
    `重み単体${e.model.weightsGb} GiBで実測上限${e.hw.metalLimitGb} GiBを${Math.abs(e.ctx4k.headroomGb)} GiB超過。スワップ失速（推算${e.headlineTokPerSec} tok/s）のため32GB以上必須。`,
  'm4-16gb-qwen25-32b-q4-k-m': (e) =>
    `16GB機では物理容量不足（4K不足${Math.abs(e.ctx4k.headroomGb)} GiB・推算${e.headlineTokPerSec} tok/s）。コード補完は7B〜14Bへ落とすか48GB機へ移すべき。`,
  'm4-16gb-deepseek-r1-32b-q8-0': (e) =>
    `Q8無劣化寄りの代償で重み${e.model.weightsGb} GiBに達し16GBでは起動不能（-${Math.abs(e.ctx4k.headroomGb)} GiB）。64GB級か外部APIへ切り分ける判断が妥当。`,
  'm4-16gb-llama-33-70b-q4-k-m': (e) =>
    `70B重み${e.model.weightsGb} GiBは実測上限の3倍超でローカル不可（推算${e.headlineTokPerSec} tok/s）。手元は軽量バッチに徹し大型推論はクラウドへ逃がす。`,

  // --- m4-24gb (18.24 GiB est cap, 120 GB/s) ---
  'm4-24gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `24GB化で${e.maxSafeContextK}Kまで余裕+${e.ctx4k.headroomGb} GiB広がるが帯域は${e.hw.bandwidthGBs} GB/s据置（推算${e.headlineTokPerSec} tok/s）。速度目的ならPro帯が先。`,
  'm4-24gb-qwen25-7b-q4-k-m': (e) =>
    `7B単体では残余+${e.ctx4k.headroomGb} GiBと過剰気味。IDEやDockerを同時起動しつつ推算${e.headlineTokPerSec} tok/sで回したい兼業デスクトップ向き。`,
  'm4-24gb-qwen25-14b-q4-k-m': (e) =>
    `14B Q4が32Kまで収まる（4K余白+${e.ctx4k.headroomGb} GiB）のが24GB最大の利点。ただし帯域制約で推算${e.headlineTokPerSec} tok/sと速度は控えめ。`,
  'm4-24gb-deepseek-r1-14b-q4-k-m': (e) =>
    `16GBで詰まる長文思考も24GB（推定上限${e.hw.metalLimitGb} GiB）なら${e.maxSafeContextK}K確保。推算${e.headlineTokPerSec} tok/sの応答待ちを許容できるかが焦点。`,
  'm4-24gb-gemma-3-27b-q4-k-m': (e) =>
    `4K残余わずか+${e.ctx4k.headroomGb} GiBの綱渡り（8K所要${e.ctx8k.totalRequiredGb} GiBで超過）。推算${e.headlineTokPerSec} tok/sの遅さも含め27B Q4常用は32GB以上推奨。`,
  'm4-24gb-qwen25-32b-q4-k-m': (e) =>
    `起動直後からMetal推定上限${e.hw.metalLimitGb} GiBを${Math.abs(e.ctx4k.headroomGb)} GiBはみ出しSwap圏（推算${e.headlineTokPerSec} tok/s）。24GB増設では32B壁を越えられない。`,
  'm4-24gb-deepseek-r1-32b-q8-0': (e) =>
    `重み${e.model.weightsGb} GiBに対し24GBは${Math.abs(e.ctx4k.headroomGb)} GiB不足し実用外。Q8運用は48GBでも厳しく、64GB Max帯かQ4降格が現実解。`,
  'm4-24gb-llama-33-70b-q4-k-m': (e) =>
    `4K所要${e.ctx4k.totalRequiredGb} GiBで物理RAM24GBを大幅超過（推算${e.headlineTokPerSec} tok/s）。70Bをローカルで扱う予算帯ではなく14B常駐へ絞るべき。`,

  // --- m4-32gb (24.32 GiB est cap, 120 GB/s) ---
  'm4-32gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `32GB枠なら+${e.ctx4k.headroomGb} GiB余るため2bit圧縮にこだわる理由が薄い。帯域${e.hw.bandwidthGBs} GB/s（推算${e.headlineTokPerSec} tok/s）よりQ4高画質化が活きる。`,
  'm4-32gb-qwen25-7b-q4-k-m': (e) =>
    `4K消費は${e.ctx4k.totalRequiredGb} GiBのみで残余+${e.ctx4k.headroomGb} GiB。7B専用なら16GBで十分、32GBは複数ツール常駐か上位モデル併用が前提。`,
  'm4-32gb-qwen25-14b-q4-k-m': (e) =>
    `14B Q4に${e.ctx4k.headroomGb} GiBもの余白を残し${e.maxSafeContextK}K常用が安定。速度は推算${e.headlineTokPerSec} tok/s止まりのため、体感重視ならPro 24GBと天秤。`,
  'm4-32gb-deepseek-r1-14b-q4-k-m': (e) =>
    `長文RAGと推論連鎖を同時に抱えても+${e.ctx4k.headroomGb} GiB余裕。月額電気代目安¥${e.monthlyElectricityJpy}で省電力だが推算${e.headlineTokPerSec} tok/sの待ち時間は残る。`,
  'm4-32gb-gemma-3-27b-q4-k-m': (e) =>
    `32GBで初めて${e.maxSafeContextK}K全帯域が収まる（4K余白+${e.ctx4k.headroomGb} GiB）一方、帯域120 GB/sが足枷で推算${e.headlineTokPerSec} tok/sとバッチ向き。`,
  'm4-32gb-qwen25-32b-q4-k-m': (e) =>
    `無印M4で32B Coderが収まる最小構成（${e.maxSafeContextK}K安全・余白+${e.ctx4k.headroomGb} GiB）。ただし推算${e.headlineTokPerSec} tok/sのため対話補完は48GB Proが快適。`,
  'm4-32gb-deepseek-r1-32b-q8-0': (e) =>
    `32GB本体でもQ8重み${e.model.weightsGb} GiBは載らず${Math.abs(e.ctx4k.headroomGb)} GiB不足。同機で32Bを動かすならQ4_K_Mへ落とす以外の選択肢はない。`,
  'm4-32gb-llama-33-70b-q4-k-m': (e) =>
    `32GB上限${e.hw.metalLimitGb} GiBを${Math.abs(e.ctx4k.headroomGb)} GiB超えるOOM帯（推算${e.headlineTokPerSec} tok/s）。70B目標なら64GB Max以上へ予算を引き上げるかVPS併用。`,

  // --- m4-pro-24gb (18.24 GiB est cap, 273 GB/s) ---
  'm4-pro-24gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `帯域273 GB/sで推算${e.headlineTokPerSec} tok/sへ倍増し${e.maxSafeContextK}K余裕（+${e.ctx4k.headroomGb} GiB）。ただし価格差回収に${e.vpsBest.breakEvenMonth}ヶ月かかる点を要吟味。`,
  'm4-pro-24gb-qwen25-7b-q4-k-m': (e) =>
    `推算${e.headlineTokPerSec} tok/sの即応チャットと残余+${e.ctx4k.headroomGb} GiBを両立。ローカル補完の体感速度を最優先しつつ出費を抑えたい層に刺さる。`,
  'm4-pro-24gb-qwen25-14b-q4-k-m': (e) =>
    `14B Q4が推算${e.headlineTokPerSec} tok/s・${e.maxSafeContextK}K対応へ跳ねる絶妙帯。無印24GB比2.3倍の帯域差が日本語レビューの待ち時間を劇的に縮める。`,
  'm4-pro-24gb-deepseek-r1-14b-q4-k-m': (e) =>
    `思考トークンの多いR1 14Bで273 GB/s帯域（推算${e.headlineTokPerSec} tok/s）が直結。4K余裕+${e.ctx4k.headroomGb} GiBだが27B Q4以上へ伸ばせない上限に注意。`,
  'm4-pro-24gb-gemma-3-27b-q4-k-m': (e) =>
    `速度は推算${e.headlineTokPerSec} tok/sと実用域に入るが4K残余+${e.ctx4k.headroomGb} GiBで8K即Swap。27B Q4を本気で回すならPro 48GBを選ぶべき。`,
  'm4-pro-24gb-qwen25-32b-q4-k-m': (e) =>
    `高帯域でもRAM24GBの壁で4Kから${Math.abs(e.ctx4k.headroomGb)} GiB超過し推算${e.headlineTokPerSec} tok/sへ失速。Coder 32B狙いなら無印32GBよりPro 48GB一択。`,
  'm4-pro-24gb-deepseek-r1-32b-q8-0': (e) =>
    `帯域273 GB/sを活かす前に重み${e.model.weightsGb} GiBでOOM（不足${Math.abs(e.ctx4k.headroomGb)} GiB）。この筐体では14B Q4以下の高速回転に割り切るのが正解。`,
  'm4-pro-24gb-llama-33-70b-q4-k-m': (e) =>
    `70B所要${e.ctx4k.totalRequiredGb} GiBは24GB機の物理外（推算${e.headlineTokPerSec} tok/s）。軽量モデルの高速応答機として使い、70B級は外部APIへ振る構成が堅実。`,

  // --- m4-pro-48gb (36.48 GiB est cap, 273 GB/s) ---
  'm4-pro-48gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `余白+${e.ctx4k.headroomGb} GiB・推算${e.headlineTokPerSec} tok/sと盤石だが48GB機に2bit量子化はもったいない。精度重視でGemma 27B Q4等へ上げるのが筋。`,
  'm4-pro-48gb-qwen25-7b-q4-k-m': (e) =>
    `推算${e.headlineTokPerSec} tok/s・残余+${e.ctx4k.headroomGb} GiBで複数コンテナと常駐モデルを同時並列できる開発母艦。7B単体目的ならオーバースペック。`,
  'm4-pro-48gb-qwen25-14b-q4-k-m': (e) =>
    `4K消費${e.ctx4k.totalRequiredGb} GiBに対し推定上限${e.hw.metalLimitGb} GiBと余裕大。IDE・DB同時起動でも推算${e.headlineTokPerSec} tok/sを落とさず開発できる。`,
  'm4-pro-48gb-deepseek-r1-14b-q4-k-m': (e) =>
    `32K長文＋重いビルド作業を並走させても+${e.ctx4k.headroomGb} GiB残る安定帯（推算${e.headlineTokPerSec} tok/s）。さらに上位32Bモデルへ移行余地もある。`,
  'm4-pro-48gb-gemma-3-27b-q4-k-m': (e) =>
    `27B Q4を実用速度（推算${e.headlineTokPerSec} tok/s）と${e.maxSafeContextK}K余裕（+${e.ctx4k.headroomGb} GiB）で両立する本命機。VPS比回収は${e.vpsBest.breakEvenMonth}ヶ月目安。`,
  'm4-pro-48gb-qwen25-32b-q4-k-m': (e) =>
    `Coder 32B運用のスイートスポット。余白+${e.ctx4k.headroomGb} GiBでエディタ併用しつつ推算${e.headlineTokPerSec} tok/s・${e.maxSafeContextK}K長文補完が現実的になる。`,
  'm4-pro-48gb-deepseek-r1-32b-q8-0': (e) =>
    `Q8重み${e.model.weightsGb} GiBが辛うじて4K収容（残余+${e.ctx4k.headroomGb} GiB・推算${e.headlineTokPerSec} tok/s）だが8Kで即超過。実用はQ4版か64GB Maxへ。`,
  'm4-pro-48gb-llama-33-70b-q4-k-m': (e) =>
    `48GBでもMetal推定上限${e.hw.metalLimitGb} GiBを${Math.abs(e.ctx4k.headroomGb)} GiB超えSwap警戒（推算${e.headlineTokPerSec} tok/s）。70B常駐は64GB Max以上が必要。`,

  // --- m4-max-64gb (48.64 GiB est cap, 546 GB/s) ---
  'm4-max-64gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `546 GB/s帯域で推算${e.headlineTokPerSec} tok/sと超高速だが64GB投資（回収${e.vpsBest.breakEvenMonth}ヶ月目安）を2bitモデルだけで使うのは割高。多モデル並列向け。`,
  'm4-max-64gb-qwen25-7b-q4-k-m': (e) =>
    `推算${e.headlineTokPerSec} tok/sの爆速応答と+${e.ctx4k.headroomGb} GiB余白。単体7Bには過剰投資だが、複数エージェント同時応答の高速ルーター役なら活きる。`,
  'm4-max-64gb-qwen25-14b-q4-k-m': (e) =>
    `14B Q4が推算${e.headlineTokPerSec} tok/sでクラウド並みに返り余白+${e.ctx4k.headroomGb} GiB。大量ドキュメントの連続要約バッチで時間短縮効果が大きい。`,
  'm4-max-64gb-deepseek-r1-14b-q4-k-m': (e) =>
    `長い思考連鎖も推算${e.headlineTokPerSec} tok/sでストレス激減（${e.maxSafeContextK}K対応）。ただし電気代目安¥${e.monthlyElectricityJpy}/月・本体高価な点は要比較。`,
  'm4-max-64gb-gemma-3-27b-q4-k-m': (e) =>
    `27B Q4が推算${e.headlineTokPerSec} tok/sへ加速し余白+${e.ctx4k.headroomGb} GiB。Pro 48GBの2倍近い応答性で多言語RAGを対話的に回せるスタジオ帯。`,
  'm4-max-64gb-qwen25-32b-q4-k-m': (e) =>
    `32B Coderが推算${e.headlineTokPerSec} tok/s・余白+${e.ctx4k.headroomGb} GiBで対話補完に追従。本体回収${e.vpsBest.breakEvenMonth}ヶ月と重いため業務利用の生産性回収が前提。`,
  'm4-max-64gb-deepseek-r1-32b-q8-0': (e) =>
    `Q8無劣化寄り32Bが初めて${e.maxSafeContextK}K安全圏（余白+${e.ctx4k.headroomGb} GiB・推算${e.headlineTokPerSec} tok/s）。量子化劣化を嫌う仕様監査の最小実用機。`,
  'm4-max-64gb-llama-33-70b-q4-k-m': (e) =>
    `70B Q4がローカル動作する入口（4K余白+${e.ctx4k.headroomGb} GiB・${e.maxSafeContextK}K安全・推算${e.headlineTokPerSec} tok/s）。32K超や並列常駐なら128GBが必要。`,

  // --- m4-max-128gb (97.28 GiB est cap, 546 GB/s) ---
  'm4-max-128gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `残余+${e.ctx4k.headroomGb} GiB（推算${e.headlineTokPerSec} tok/s）と128GBの大半が遊休。70B級と同時常駐させる副モデル用途でなければ下位機が合理的。`,
  'm4-max-128gb-qwen25-7b-q4-k-m': (e) =>
    `重み${e.model.weightsGb} GiBに対し推定上限${e.hw.metalLimitGb} GiBで推算${e.headlineTokPerSec} tok/s。大型モデル群の裏で分類・前処理を担う常駐ワーカー兼務が前提。`,
  'm4-max-128gb-qwen25-14b-q4-k-m': (e) =>
    `14B単体では+${e.ctx4k.headroomGb} GiB余りVPS比回収${e.vpsBest.breakEvenMonth}ヶ月と長期化。複数14B〜70Bモデルを切替ゼロで同時待機させるラボ構成向け。`,
  'm4-max-128gb-deepseek-r1-14b-q4-k-m': (e) =>
    `推算${e.headlineTokPerSec} tok/sで高速だが128GB容量を活かし切れない。機密70BとR1 14Bを同時ロードするマルチエージェント基盤なら意味が出る。`,
  'm4-max-128gb-gemma-3-27b-q4-k-m': (e) =>
    `27B Q4を推算${e.headlineTokPerSec} tok/sで回しつつ+${e.ctx4k.headroomGb} GiBの空きを別モデルや大規模RAG索引へ割ける。単体運用なら64GBで十分。`,
  'm4-max-128gb-qwen25-32b-q4-k-m': (e) =>
    `Coder 32B（推算${e.headlineTokPerSec} tok/s）と70Bレビュー役を1台へ同居可能（残余+${e.ctx4k.headroomGb} GiB）。単独コーディング用途なら48GB/64GBが割安。`,
  'm4-max-128gb-deepseek-r1-32b-q8-0': (e) =>
    `Q8 32Bでも+${e.ctx4k.headroomGb} GiB残り、大型IDEや別推論サーバーと干渉ゼロ（推算${e.headlineTokPerSec} tok/s）。完全オフラインの高精度検証機として盤石。`,
  'm4-max-128gb-llama-33-70b-q4-k-m': (e) =>
    `70B Q4を${e.maxSafeContextK}K長文まで余裕+${e.ctx4k.headroomGb} GiB・推算${e.headlineTokPerSec} tok/sで常用できる唯一帯。投資回収${e.vpsBest.breakEvenMonth}ヶ月と機密要件の秤。`,
};

/**
 * 56 distinct EN compatibility verdict builders keyed by slug (7 hardware x 8 models).
 * Each builder interpolates SSOT metrics directly from `e`, stays <= 112 chars, and has a unique skeleton.
 */
const COMPAT_EN = {
  // --- m4-16gb ---
  'm4-16gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `Only measured pair: ${e.headlineTokPerSec} tok/s (+${e.ctx4k.headroomGb} GiB at 4K) via draft-mtp; great for JSON batches, weak for prose.`,
  'm4-16gb-qwen25-7b-q4-k-m': (e) =>
    `Fits easily inside 16GB's ${e.hw.metalLimitGb} GiB measured cap (${e.model.weightsGb} GiB weights, ${e.maxSafeContextK}K safe, ~${e.headlineTokPerSec} tok/s est).`,
  'm4-16gb-qwen25-14b-q4-k-m': (e) =>
    `Tight +${e.ctx4k.headroomGb} GiB margin caps safe prompts at ${e.maxSafeContextK}K (~${e.headlineTokPerSec} tok/s est); close apps or upgrade to 24GB.`,
  'm4-16gb-deepseek-r1-14b-q4-k-m': (e) =>
    `Long reasoning chains hit 16GB's ${e.maxSafeContextK}K wall (${e.ctx4k.totalRequiredGb} GiB at 4K, ~${e.headlineTokPerSec} tok/s est); keep prompts short.`,
  'm4-16gb-gemma-3-27b-q4-k-m': (e) =>
    `Weights (${e.model.weightsGb} GiB) blow past 16GB's measured cap by ${Math.abs(e.ctx4k.headroomGb)} GiB (~${e.headlineTokPerSec} tok/s est); step up to 32GB+.`,
  'm4-16gb-qwen25-32b-q4-k-m': (e) =>
    `Physical OOM on 16GB (-${Math.abs(e.ctx4k.headroomGb)} GiB deficit, ~${e.headlineTokPerSec} tok/s est); drop to 7B-14B or move coding to 48GB.`,
  'm4-16gb-deepseek-r1-32b-q8-0': (e) =>
    `Near-lossless Q8 demands ${e.model.weightsGb} GiB, missing 16GB by ${Math.abs(e.ctx4k.headroomGb)} GiB; route heavy audits to cloud or 64GB Max.`,
  'm4-16gb-llama-33-70b-q4-k-m': (e) =>
    `70B weights (${e.model.weightsGb} GiB) triple 16GB's limit (~${e.headlineTokPerSec} tok/s est); reserve this node for small local batches.`,

  // --- m4-24gb ---
  'm4-24gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `24GB unlocks ${e.maxSafeContextK}K (+${e.ctx4k.headroomGb} GiB est), yet 120 GB/s bus holds speed near ~${e.headlineTokPerSec} tok/s est; Pro buys speed.`,
  'm4-24gb-qwen25-7b-q4-k-m': (e) =>
    `Leaves +${e.ctx4k.headroomGb} GiB free (~${e.headlineTokPerSec} tok/s est); overkill for solo 7B unless running Docker and IDEs beside it.`,
  'm4-24gb-qwen25-14b-q4-k-m': (e) =>
    `Key win of 24GB: full ${e.maxSafeContextK}K support (+${e.ctx4k.headroomGb} GiB est), traded against modest ~${e.headlineTokPerSec} tok/s est base-M4 speed.`,
  'm4-24gb-deepseek-r1-14b-q4-k-m': (e) =>
    `Removes 16GB's ${e.hw.metalLimitGb} GiB context squeeze for R1 chains (${e.maxSafeContextK}K safe), though ~${e.headlineTokPerSec} tok/s est feels deliberate.`,
  'm4-24gb-gemma-3-27b-q4-k-m': (e) =>
    `Razor-thin +${e.ctx4k.headroomGb} GiB margin at 4K spills at 8K (${e.ctx8k.totalRequiredGb} GiB) and crawls (~${e.headlineTokPerSec} tok/s est); pick 32GB+.`,
  'm4-24gb-qwen25-32b-q4-k-m': (e) =>
    `Exceeds 24GB's ~${e.hw.metalLimitGb} GiB est ceiling by ${Math.abs(e.ctx4k.headroomGb)} GiB even at 4K (~${e.headlineTokPerSec} tok/s est); swap degrades coding.`,
  'm4-24gb-deepseek-r1-32b-q8-0': (e) =>
    `Short by ${Math.abs(e.ctx4k.headroomGb)} GiB against ${e.model.weightsGb} GiB Q8 weights; use Q4 on higher RAM or offload to cloud APIs.`,
  'm4-24gb-llama-33-70b-q4-k-m': (e) =>
    `4K footprint (${e.ctx4k.totalRequiredGb} GiB) overflows 24GB RAM entirely (~${e.headlineTokPerSec} tok/s est); stick to 14B models on this tier.`,

  // --- m4-32gb ---
  'm4-32gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `With +${e.ctx4k.headroomGb} GiB unused (~${e.headlineTokPerSec} tok/s est), heavy 2-bit compression wastes 32GB; prefer Q4 quality models.`,
  'm4-32gb-qwen25-7b-q4-k-m': (e) =>
    `Consumes just ${e.ctx4k.totalRequiredGb} GiB out of ${e.hw.metalLimitGb} GiB est; 16GB suffices for 7B alone unless stacking heavy dev apps.`,
  'm4-32gb-qwen25-14b-q4-k-m': (e) =>
    `Effortless ${e.maxSafeContextK}K fit (+${e.ctx4k.headroomGb} GiB est), yet 120 GB/s caps speed at ~${e.headlineTokPerSec} tok/s est vs faster Pro 24GB.`,
  'm4-32gb-deepseek-r1-14b-q4-k-m': (e) =>
    `Steady low-wattage ($${e.monthlyElectricityUsd}/mo est) ${e.maxSafeContextK}K reasoning (+${e.ctx4k.headroomGb} GiB), trading ~${e.headlineTokPerSec} tok/s est latency.`,
  'm4-32gb-gemma-3-27b-q4-k-m': (e) =>
    `First base-M4 tier holding ${e.maxSafeContextK}K (+${e.ctx4k.headroomGb} GiB est), but ~${e.headlineTokPerSec} tok/s est bandwidth suits background runs.`,
  'm4-32gb-qwen25-32b-q4-k-m': (e) =>
    `Cheapest Mac fitting Coder 32B (${e.maxSafeContextK}K safe, +${e.ctx4k.headroomGb} GiB est), though ~${e.headlineTokPerSec} tok/s est lags interactive IDE use.`,
  'm4-32gb-deepseek-r1-32b-q8-0': (e) =>
    `Still ${Math.abs(e.ctx4k.headroomGb)} GiB short for ${e.model.weightsGb} GiB Q8 weights; switch to Q4_K_M on 32GB or step up to 64GB Max.`,
  'm4-32gb-llama-33-70b-q4-k-m': (e) =>
    `Overflows 32GB Metal est limit by ${Math.abs(e.ctx4k.headroomGb)} GiB (~${e.headlineTokPerSec} tok/s est); 70B local hosting starts at 64GB Studio.`,

  // --- m4-pro-24gb ---
  'm4-pro-24gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `273 GB/s bus lifts speed to ~${e.headlineTokPerSec} tok/s est (${e.maxSafeContextK}K fit), balanced against a ${e.vpsBest.breakEvenMonth}-month VPS payback.`,
  'm4-pro-24gb-qwen25-7b-q4-k-m': (e) =>
    `Snappy ~${e.headlineTokPerSec} tok/s est chat with +${e.ctx4k.headroomGb} GiB headroom; ideal when response speed beats big-model size.`,
  'm4-pro-24gb-qwen25-14b-q4-k-m': (e) =>
    `Standout 14B sweet spot: ~${e.headlineTokPerSec} tok/s est and ${e.maxSafeContextK}K safe (+${e.ctx4k.headroomGb} GiB) via 2.3x base-M4 memory bandwidth.`,
  'm4-pro-24gb-deepseek-r1-14b-q4-k-m': (e) =>
    `273 GB/s bandwidth (~${e.headlineTokPerSec} tok/s est) shrinks R1 thinking waits cleanly, though 24GB caps upgrades below 27B Q4.`,
  'm4-pro-24gb-gemma-3-27b-q4-k-m': (e) =>
    `Usable ~${e.headlineTokPerSec} tok/s est speed, yet +${e.ctx4k.headroomGb} GiB 4K margin fails at 8K; choose Pro 48GB for real 27B work.`,
  'm4-pro-24gb-qwen25-32b-q4-k-m': (e) =>
    `Fast memory bus cannot save a -${Math.abs(e.ctx4k.headroomGb)} GiB RAM deficit (~${e.headlineTokPerSec} tok/s est); Coder 32B needs Pro 48GB.`,
  'm4-pro-24gb-deepseek-r1-32b-q8-0': (e) =>
    `Q8 weights (${e.model.weightsGb} GiB) exceed 24GB by ${Math.abs(e.ctx4k.headroomGb)} GiB before bandwidth matters; keep this box on 14B Q4.`,
  'm4-pro-24gb-llama-33-70b-q4-k-m': (e) =>
    `70B needs ${e.ctx4k.totalRequiredGb} GiB and OOMs (~${e.headlineTokPerSec} tok/s est); pair Pro 24GB's fast 14B with cloud APIs for 70B.`,

  // --- m4-pro-48gb ---
  'm4-pro-48gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `Runs ~${e.headlineTokPerSec} tok/s est with +${e.ctx4k.headroomGb} GiB free, but 48GB deserves sharper Q4 models instead of 2-bit weights.`,
  'm4-pro-48gb-qwen25-7b-q4-k-m': (e) =>
    `Leaves +${e.ctx4k.headroomGb} GiB spare at ~${e.headlineTokPerSec} tok/s est—justified only when running full stacks alongside local AI.`,
  'm4-pro-48gb-qwen25-14b-q4-k-m': (e) =>
    `Uses only ${e.ctx4k.totalRequiredGb} of ${e.hw.metalLimitGb} GiB est (~${e.headlineTokPerSec} tok/s est), keeping IDE builds and 32K chats clash-free.`,
  'm4-pro-48gb-deepseek-r1-14b-q4-k-m': (e) =>
    `Zero contention for 32K reasoning beside dev servers (+${e.ctx4k.headroomGb} GiB, ~${e.headlineTokPerSec} tok/s est), with room to grow.`,
  'm4-pro-48gb-gemma-3-27b-q4-k-m': (e) =>
    `Balanced 27B Q4 pick: ~${e.headlineTokPerSec} tok/s est and ${e.maxSafeContextK}K headroom (+${e.ctx4k.headroomGb} GiB) with ~${e.vpsBest.breakEvenMonth}-mo payback.`,
  'm4-pro-48gb-qwen25-32b-q4-k-m': (e) =>
    `Prime Coder 32B workstation: +${e.ctx4k.headroomGb} GiB margin holds ${e.maxSafeContextK}K multi-file context at ~${e.headlineTokPerSec} tok/s est.`,
  'm4-pro-48gb-deepseek-r1-32b-q8-0': (e) =>
    `Barely squeezes 4K (+${e.ctx4k.headroomGb} GiB, ~${e.headlineTokPerSec} tok/s est) and overflows 8K; use Q4 on 48GB or step to 64GB Max.`,
  'm4-pro-48gb-llama-33-70b-q4-k-m': (e) =>
    `4K demand overshoots 48GB's ~${e.hw.metalLimitGb} GiB est cap by ${Math.abs(e.ctx4k.headroomGb)} GiB (~${e.headlineTokPerSec} tok/s est); 70B needs 64GB+.`,

  // --- m4-max-64gb ---
  'm4-max-64gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `546 GB/s hits ~${e.headlineTokPerSec} tok/s est, yet a ${e.vpsBest.breakEvenMonth}-mo payback makes 64GB overkill for solo 2-bit batch jobs.`,
  'm4-max-64gb-qwen25-7b-q4-k-m': (e) =>
    `Blistering ~${e.headlineTokPerSec} tok/s est (+${e.ctx4k.headroomGb} GiB free); best justified as a fast router paired with larger models.`,
  'm4-max-64gb-qwen25-14b-q4-k-m': (e) =>
    `Cloud-like ~${e.headlineTokPerSec} tok/s est throughput (+${e.ctx4k.headroomGb} GiB margin) accelerates bulk local summarization pipelines.`,
  'm4-max-64gb-deepseek-r1-14b-q4-k-m': (e) =>
    `Cuts R1 chain-of-thought wait dramatically (~${e.headlineTokPerSec} tok/s est, ${e.maxSafeContextK}K safe), offset by $${e.monthlyElectricityUsd}/mo power & price.`,
  'm4-max-64gb-gemma-3-27b-q4-k-m': (e) =>
    `Doubles Pro 48GB's speed to ~${e.headlineTokPerSec} tok/s est with +${e.ctx4k.headroomGb} GiB free for interactive multilingual RAG.`,
  'm4-max-64gb-qwen25-32b-q4-k-m': (e) =>
    `Interactive ~${e.headlineTokPerSec} tok/s est Coder 32B (+${e.ctx4k.headroomGb} GiB), worth the ${e.vpsBest.breakEvenMonth}-mo capex only for daily heavy coding.`,
  'm4-max-64gb-deepseek-r1-32b-q8-0': (e) =>
    `Smallest tier running Q8 32B cleanly to ${e.maxSafeContextK}K (+${e.ctx4k.headroomGb} GiB, ~${e.headlineTokPerSec} tok/s est) without precision compromise.`,
  'm4-max-64gb-llama-33-70b-q4-k-m': (e) =>
    `Entry point for local 70B Q4 (+${e.ctx4k.headroomGb} GiB at 4K, ${e.maxSafeContextK}K safe, ~${e.headlineTokPerSec} tok/s est); 32K needs 128GB.`,

  // --- m4-max-128gb ---
  'm4-max-128gb-bonsai-25-27b-q2-0-mtp': (e) =>
    `Leaves +${e.ctx4k.headroomGb} GiB idle (~${e.headlineTokPerSec} tok/s est); sensible only as a sidecar beside resident 70B weights.`,
  'm4-max-128gb-qwen25-7b-q4-k-m': (e) =>
    `Tiny ${e.model.weightsGb} GiB slice of 97.28 GiB est (~${e.headlineTokPerSec} tok/s est); use as a concurrent helper worker, not solo.`,
  'm4-max-128gb-qwen25-14b-q4-k-m': (e) =>
    `A ${e.vpsBest.breakEvenMonth}-mo payback fails for solo 14B (+${e.ctx4k.headroomGb} GiB free); shines when keeping 14B and 70B hot together.`,
  'm4-max-128gb-deepseek-r1-14b-q4-k-m': (e) =>
    `Fast ~${e.headlineTokPerSec} tok/s est reasoning, yet 128GB pays off only in multi-agent setups hosting giant offline models too.`,
  'm4-max-128gb-gemma-3-27b-q4-k-m': (e) =>
    `Runs 27B at ~${e.headlineTokPerSec} tok/s est while keeping +${e.ctx4k.headroomGb} GiB open for vector indexes; pick 64GB if single-model.`,
  'm4-max-128gb-qwen25-32b-q4-k-m': (e) =>
    `Co-hosts Coder 32B (~${e.headlineTokPerSec} tok/s est) plus a 70B reviewer (+${e.ctx4k.headroomGb} GiB left); solo coders save with 48-64GB.`,
  'm4-max-128gb-deepseek-r1-32b-q8-0': (e) =>
    `Keeps near-lossless Q8 32B (~${e.headlineTokPerSec} tok/s est) resident with +${e.ctx4k.headroomGb} GiB left for full offline lab workloads.`,
  'm4-max-128gb-llama-33-70b-q4-k-m': (e) =>
    `Only tier giving 70B Q4 full ${e.maxSafeContextK}K room (+${e.ctx4k.headroomGb} GiB, ~${e.headlineTokPerSec} tok/s est); weigh privacy vs ${e.vpsBest.breakEvenMonth}-mo ROI.`,
};

export function getStaticPageVerdictSummary(canonicalPath) {
  return STATIC_VERDICTS[canonicalPath] ?? null;
}

export function getCompatibilityVerdictSummary(entry, lang = 'ja') {
  const map = lang === 'en' ? COMPAT_EN : COMPAT_JA;
  const builder = map[entry.slug];
  if (!builder) {
    throw new Error(`[verdictSummaries] Missing ${lang} verdict builder for slug: ${entry.slug}`);
  }
  return builder(entry);
}
