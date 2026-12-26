/**
 * SiliconBench 互換性マトリクス（56構成・日英112ページ）向け 構成固有コンテンツ生成モジュール。
 * 各ハードウェア（7種）のメモリ帯域・放熱・買い替え境界と、各モデル（8種）の量子化挙動・KV癖・
 * 実務上の落とし穴・判断分岐を融合し、量産ページの骨格同質化を防ぐと同時に、
 * 実測値（M4 16GB Bonsai 27B）と理論推算値の厳密分離を維持する。
 */

// 7種ハードウェア固有の技術・運用・買い替えプロファイル
const HW_PROFILES = {
  'm4-16gb': {
    ja: {
      chipTrait: 'エントリー無印チップの省電力常駐枠（帯域制約と実測上限のシビアな境界）',
      thermalNote: '小型筐体ながらアイドル時消費電力が低く、150ラウンド連続推論の耐久検証でも熱警告0件を記録した静音ベース機です。一方で物理メモリ総量が小さいため、macOSのWindowServerやブラウザのタブ肥大だけで推論用の領域が削られやすいシビアさを抱えます。',
      ssdRole: '内蔵SSD容量を抑えた構成が多いため、複数モデルを保管するとすぐに圧迫されます。検証済みワークロード以外は外付けUSB4 NVMe SSDへ退避し、使わない量子化ファイルは内蔵領域に溜めない運用が鉄則です。',
      upgradeBoundary: '次の一段である24GB機へ上げるか、同予算帯で別用途を国内VPSへ切り離すかの分岐点に位置します。単体で万能を目指すより、軽量常駐の専任ノードとして役割を絞るほど投資対効果が跳ね上がります。',
      headingTag: '省電力エントリー筐体の限界線',
      archAngle: 'バックグラウンドアプリ停止とメモリ確保手順',
    },
    en: {
      chipTrait: 'compact entry power-saving envelope with strict working-set discipline',
      thermalNote: 'Even under sustained multi-hour prompts, its low-wattage silicon holds thermal equilibrium with silent fan acoustics, though macOS desktop processes aggressively compete against model weights for unified pages.',
      ssdRole: 'Base internal storage fills rapidly once two or three GGUF checkpoints accumulate; offloading inactive weights to a 40Gbps USB4 NVMe enclosure protects internal flash endurance.',
      upgradeBoundary: 'Rather than forcing heavyweight checkpoints onto entry RAM, pairing this compact host for small private jobs with an external server yields cleaner reliability.',
      headingTag: 'entry silicon memory frontier',
      archAngle: 'host memory hygiene and daemon trimming',
    },
  },
  'm4-24gb': {
    ja: {
      chipTrait: '実用エントリー拡張枠（14Bクラスの常用安定と27B帯の入口を兼ねる）',
      thermalNote: 'エントリー向けと同一のメモリ帯域でありながら物理容量が一段拡張されているため、IDEやDockerコンテナを立ち上げたままでも中型パラメータの作業領域を奪われにくい余裕が生まれます。',
      ssdRole: '複数の実験用リポジトリとウェイトを同時に切り替え始める帯域です。モデルのコールドロード待ちを短縮するためにも、USB4直結の高速外付けストレージと高速mmap読み込みの相性が重要になります。',
      upgradeBoundary: '容量には余裕が出てもトークン生成の絶対速度は上位Proチップの半分以下に留まります。応答待ち時間より「ローカル完結できるパラメータ上限」を安く広げるためのコスト重視選択です。',
      headingTag: 'コスパ型増設メモリの守備範囲',
      archAngle: 'IDE同時起動時のページ回収とロード待ち対策',
    },
    en: {
      chipTrait: 'cost-balanced expanded entry memory built for everyday desktop multitasking',
      thermalNote: 'Sharing the base entry memory bus while adding extra unified capacity lets editors, containers, and local inference coexist without instant swap stalls.',
      ssdRole: 'Switching between coding and summarization weights frequently benefits from 40Gbps external NVMe storage so cold model loads finish promptly.',
      upgradeBoundary: 'Throughput stays constrained by the single-channel class memory controller; choose this tier for affordable capacity rather than rapid long-context streaming.',
      headingTag: 'mid-entry headroom mechanics',
      archAngle: 'IDE coexistence and cold-load optimization',
    },
  },
  'm4-32gb': {
    ja: {
      chipTrait: '無印シリコンの最大容量構成（大容量だが帯域上限がボトルネック化しやすい）',
      thermalNote: '無印系で最大となる統一メモリを備える一方、メモリバス幅自体は下位構成から変わらない点が最大の盲点です。大型ファイルを読み込めても、生成速度とプロンプト初回読み込み時間が重く感じられやすくなります。',
      ssdRole: '20GB近い量子化モデルを複数抱える使い方が中心になるため、内蔵SSDの空き容量不足による仮想スワップ悪化を防ぐ意味で外部NVMe運用が必須級になります。',
      upgradeBoundary: '同じ投資額に近い領域に「容量は少ないがメモリ帯域が2倍超速いPro 24GB機」が存在します。大モデルをゆっくり夜間に回すなら32GB、日中の対話レスポンスを重視するならPro系という明確な選択基準が必要です。',
      headingTag: '無印最大容量と帯域ギャップ',
      archAngle: 'プロンプト処理遅延を前提としたバッチ指向運用',
    },
    en: {
      chipTrait: 'maximum base-silicon capacity paired with a narrow memory bus bottleneck',
      thermalNote: 'While unified capacity peaks for the base chip tier, the memory bus does not widen alongside it, making prefill latency and token streaming noticeably deliberate on denser weights.',
      ssdRole: 'Holding multiple 20GB-class checkpoints easily consumes internal flash; isolating model directories on external 40Gbps NVMe keeps system swap cleanly separated.',
      upgradeBoundary: 'This tier trades interactive speed for sheer footprint against the faster mid-pro bus; it excels at overnight batch queues rather than rapid live chat.',
      headingTag: 'capacity-heavy narrow-bus tradeoff',
      archAngle: 'prefill latency pacing for overnight queues',
    },
  },
  'm4-pro-24gb': {
    ja: {
      chipTrait: 'Pro帯域による高スループット重視構成（高速だが容量壁に早く当たる）',
      thermalNote: 'メモリ帯域が一気に倍増クラスへ跳ね上がるため、中型モデルにおける体感レスポンシブさが劇的に改善します。ただし物理容量の天井は24GB帯と共通のため、少し欲張った量子化や長文コンテキストで途端に境界へ達します。',
      ssdRole: 'モデルの読み込みと切り替えが高速になる分、ストレージ側のシーケンシャル読み出しがボトルネックに映りやすくなります。USB 3.2の10Gbps落ちケーブルを避けた正式なUSB4配線が効果を発揮します。',
      upgradeBoundary: '無印32GB機との比較では「速度を取る代わりに最大モデルサイズを割り切る」判断になります。対話型コーディング補完など人の待ち時間を削る業務で真価を発揮します。',
      headingTag: 'Pro高帯域スピード特化の壁',
      archAngle: '対話レイテンシ短縮と18GB枠の厳格管理',
    },
    en: {
      chipTrait: 'high-bandwidth Pro silicon prioritizing token velocity over brute footprint',
      thermalNote: 'Doubling memory bus throughput transforms interactive responsiveness on compact and medium checkpoints, yet the tighter unified ceiling still enforces careful context caps.',
      ssdRole: 'Fast silicon makes slow USB 3.2 enclosures painfully obvious when swapping weights; verified 40Gbps USB4 cabling keeps model switching snappy.',
      upgradeBoundary: 'Ideal when developer wait time matters more than loading bloated parameters; pair heavy overflow tasks with remote compute instead of tolerating slow swap.',
      headingTag: 'high-velocity mid-tier boundary',
      archAngle: 'interactive streaming and strict ceiling tuning',
    },
  },
  'm4-pro-48gb': {
    ja: {
      chipTrait: '速度と容量を高い次元で両立した開発現場スイートスポット構成',
      thermalNote: '高帯域メモリバスと十分な空き容量が噛み合い、開発用エディタ・ブラウザ・テスト環境を開いた状態でも中〜大型コード支援モデルを安定稼働させやすい実用上の本命帯です。',
      ssdRole: '複数の32B級モデルをプロジェクトごとに使い分けるケースが増えるため、モデル専用の外付け高速NVMeドライブと定期キャッシュ整理ルーチンを組むことで長期の快適性を維持できます。',
      upgradeBoundary: '70B級の超大型を無理にローカルへ詰め込まない限り、上位のStudio機へ買い替える必要性が薄く、消費電力・静音性・設置面積のバランスが最も優れています。',
      headingTag: '開発スイートスポットの実用余裕',
      archAngle: '実務ツール同時稼働下での安定スループット維持',
    },
    en: {
      chipTrait: 'balanced Pro workstation sweet spot uniting fast bandwidth and generous RAM',
      thermalNote: 'Wide memory channels paired with substantial unified headroom allow full development toolchains and rich local coding assistants to run simultaneously without stalling.',
      ssdRole: 'Project-specific 32B checkpoints scale quickly on disk; organizing models on a dedicated fast enclosure avoids cluttering primary OS partitions.',
      upgradeBoundary: 'Unless 70B-class weights are mandatory offline, jumping to massive Studio workstations adds cost and desk footprint for marginal everyday gain.',
      headingTag: 'developer workstation equilibrium',
      archAngle: 'multi-tool concurrency without memory contention',
    },
  },
  'm4-max-64gb': {
    ja: {
      chipTrait: 'スタジオ級超広帯域マシン（最高速の32B帯と70B軽量適性の分岐点）',
      thermalNote: 'デスクトップ大型筐体の強固な冷却機構と圧倒的なメモリ帯域により、長文コンテキストを流し込んだ際のプリフィル処理が桁違いに高速化します。長時間連続バッチでも静音かつ安定したクロックを維持します。',
      ssdRole: '数十GB規模のモデル群を複数ロードして実験する機会が多いため、大容量かつサーマルスロットリングを起こしにくい放熱フィン付きUSB4外付けSSDとの併用が推奨されます。',
      upgradeBoundary: '32Bクラスの無劣化寄り運用には完璧ですが、70Bクラスを長文コンテキストで常用すると64GBでも上限に近づきます。70B級常駐が目的なら128GB構成を見据えた比較が欠かせません。',
      headingTag: 'Max超広帯域と大型モデルの境界',
      archAngle: '高冷却ワークステーションでの長文プリフィル最適化',
    },
    en: {
      chipTrait: 'Studio-grade wide memory bus built for high-precision weights and rapid prefill',
      thermalNote: 'Substantial desktop cooling and massive memory channels crush long-context prompt ingestion times while keeping acoustic noise restrained during sustained batch runs.',
      ssdRole: 'Rotating multi-dozen-gigabyte checkpoints demands thermally stable 40Gbps enclosures with proper heatsinks to sustain peak transfer bandwidth.',
      upgradeBoundary: 'Exceptional for near-lossless 32B workflows, though pushing 70B models past moderate context windows reveals why top-tier 128GB remains distinct.',
      headingTag: 'Studio-class throughput threshold',
      archAngle: 'heavy prefill acceleration and thermal margin',
    },
  },
  'm4-max-128gb': {
    ja: {
      chipTrait: 'ローカル完結の頂点となる超大容量スタジオ構成（複数モデルの常駐と超大型向け）',
      thermalNote: 'コンシューマ最高クラスのメモリ容量とスタジオ級の並列メモリバスを併せ持ち、通常の単体推論でメモリ枯渇に陥る懸念はほぼありません。むしろ「大型モデルを常に常駐させたまま別の重い開発作業を行う」マルチタスク時の余裕が本質です。',
      ssdRole: '数百GBにおよぶ各種量子化アーカイブを手元に抱える運用になるため、RAIDや大容量NVMe＋無停電電源装置（UPS）を組み合わせたミニサーバー設計が現実的になります。',
      upgradeBoundary: '軽量モデルだけを動かすには完全にオーバースペックであり、購入回収までの損益分岐期間は非常に長くなります。極秘データの完全オフライン70B推論やマルチエージェント同時起動という明確な要件がある場合にのみ正当化されます。',
      headingTag: '超大容量マルチ常駐の絶対余力',
      archAngle: '複数モデル常駐と電源保護を見据えた運用設計',
    },
    en: {
      chipTrait: 'flagship unified-memory workstation ceiling built for massive weights and multi-model residency',
      thermalNote: 'With workstation-scale memory channels and deep capacity, single-model OOM ceases to be a concern; the defining capability becomes keeping giant assistants resident alongside full build pipelines.',
      ssdRole: 'Archiving hundreds of gigabytes of checkpoints justifies high-capacity external NVMe arrays paired with clean sine-wave UPS power protection.',
      upgradeBoundary: 'Running small everyday models on this flagship tier creates multi-year financial payback horizons unless strict offline 70B privacy or concurrent agents demand it.',
      headingTag: 'flagship multi-resident headroom',
      archAngle: 'multi-agent memory residency and UPS resilience',
    },
  },
};

// 8種モデル固有の量子化挙動・アーキテクチャ特性・実務の落とし穴
const MODEL_PROFILES = {
  'bonsai-25-27b-q2-0-mtp': {
    ja: {
      quantProfile: '1.58bit系の3値量子化（Q2_0-mtp）とMulti-Token Prediction（投機デコード）の複合型',
      behaviorNote: '通常のQ4_K_M系とは構造が根本から異なり、27Bというパラメータ規模をわずか7.37 GiB帯に凝縮しつつ、draft-mtpによる並列予測で16GB機の実測16.21 tok/sを引き出します。反面、汎用チャットや自由文創作では3値量子化特有の単調さが出やすいため、JSON抽出・定型分類・要約バッチなど制約の強いタスクに絞るべき特異点モデルです。',
      kvBehavior: '1Kあたり約0.22 GiBと27BクラスとしてはKV膨張が穏やかですが、1K→8Kへ伸ばすと実機計測でTTFT（初回応答待ち時間）が約19秒→約169秒へ大きく伸びる実測傾向があります。長文を頻繁に投げ直す対話より、システムプロンプトをキャッシュした定型バッチ処理に向いています。',
      pitfalls: [
        '--cache-ram 0 と --spec-type draft-mtp を付け忘れると、16GB機ではベースライン並み（実測約10.30 tok/s）まで速度低下やヒープ膨張を招きます。',
        'WebUIや複数スロット（--no-webui / --no-slots なし）を有効にしたままだと余計な常駐KVバッファが確保され、安全マージンを一気に食いつぶします。',
        '汎用コーディングや複雑な新規設計相談を投げると2bit級圧縮由来のハルシネーションや指示漏れが起きやすいため、構造化出力専用と割り切ることが重要です。',
      ],
      headingKey: '3値量子化MTP投機デコードの実力',
      faqFocus: '投機デコードのフラグ有無と得意タスクの線引き',
    },
    en: {
      quantProfile: 'extreme ternary-inspired Q2_0-mtp compression combined with multi-token draft speculation',
      behaviorNote: 'Unlike standard 4-bit weights, this checkpoint squeezes 27B knowledge into roughly 7.37 GiB and leverages draft-mtp speculative tokens for standout throughput on tight memory. Because aggressive quantization narrows creative flexibility, it shines brightest on strict JSON extraction, schema routing, and structured summaries rather than open-ended prose.',
      kvBehavior: 'At roughly 0.22 GiB per 1K tokens, context growth looks tame on paper, yet primary benchmarks show time-to-first-token climbs steeply from ~19s at 1K to ~169s at 8K—favoring steady batch loops over rapid chat resets.',
      pitfalls: [
        'Omitting --cache-ram 0 or --spec-type draft-mtp forfeits the speculative boost and risks heavy dirty-heap pressure on tighter hosts.',
        'Leaving built-in WebUI slots enabled silently pre-allocates extra KV buffers that shrink safe operational headroom.',
        'Using ultra-low-bit ternary weights for delicate multi-file code refactoring increases syntax drift compared to 4-bit Coder models.',
      ],
      headingKey: 'ternary Q2_0-mtp speculative mechanics',
      faqFocus: 'draft-mtp tuning flags and structured-output scope',
    },
  },
  'qwen25-7b-q4-k-m': {
    ja: {
      quantProfile: 'K-quant混合4bit量子化（Q4_K_M）を採用した高効率エントリー7Bクラス',
      behaviorNote: '4.56 GiB前後という極めて軽い重みで日本語の自然な語彙選択と指示追従性を維持できるため、ローカルAI初心者から常駐ツール連携のサブモデルまで幅広く使われます。Attention層の一部に高ビット精度を残すQ4_K_Mの恩恵により、軽量機でも論理破綻が少ない安定感があります。',
      kvBehavior: 'GQA構造により1KあたりのKV増加がわずか0.125 GiBに抑えられており、8K〜32Kの長文を投入してもメモリ消費の傾きが非常に緩やかです。長いログファイルの一括要約やシステムプロンプト常駐でも空きメモリを圧迫しにくい優等生です。',
      pitfalls: [
        '軽快さに任せてコンテキスト上限（-c 32768等）を大きく設定しすぎると、計算上のプリフィル時間が長くなり「応答まで待たされる」体感に陥ります。',
        '複雑なアルゴリズム設計や多段推論を単発プロンプトで丸投げすると、14B以上と比べて前提条件の見落としが発生しやすくなります。',
        '外部公開Botのバックエンドに使う際、ローカルMacへ直接インバウンドポートを開放するとセキュリティ事故の原因になるため、VPS分離が推奨されます。',
      ],
      headingKey: '軽量Q4_K_Mと低KV膨張の日常運用',
      faqFocus: '長文ログ投入時の待ち時間と実務レベルの線引き',
    },
    en: {
      quantProfile: 'balanced K-quant 4-bit (Q4_K_M) mixed precision on a compact 7.6B footprint',
      behaviorNote: 'Preserving higher bit-depth inside sensitive attention projections lets this lightweight checkpoint deliver crisp multilingual chat and tool formatting without crowding desktop memory.',
      kvBehavior: 'Thanks to compact grouped-query attention (~0.125 GiB per 1K tokens), scaling windows toward 16K or 32K consumes remarkably little extra unified memory.',
      pitfalls: [
        'Setting massive default context windows (such as 32K) inflates prefill latency unnecessarily during quick helper queries.',
        'Expecting deep multi-step architecture audits from 7B weights invites subtle logic omissions better delegated to 14B–32B models.',
        'Exposing local endpoints directly to the public internet bypasses edge safety; pair with an isolated VPS reverse proxy for bots.',
      ],
      headingKey: 'compact 4-bit agility and gentle KV curve',
      faqFocus: 'latency scaling and safe workload ceiling',
    },
  },
  'qwen25-14b-q4-k-m': {
    ja: {
      quantProfile: '実用日本語とコード品質のバランス点となる14.7B Q4_K_M構成',
      behaviorNote: '7Bクラスで目立ちやすかった敬語の不自然さや長文指示の抜けが大幅に減り、約8.82 GiBという現実的なサイズで実務ドキュメント作成やPRレビューに耐える品質を発揮します。標準的な開発者向けローカルLLMの基準線となるモデルです。',
      kvBehavior: '1Kあたり約0.1875 GiBで推移するため、16GBクラスでは8Kコンテキスト付近が物理的な臨界線となり、24GB以上でようやく16K〜32Kを気兼ねなく回せる特性があります。KVキャッシュをq8_0へ量子化すると16GB帯での安全幅が広がります。',
      pitfalls: [
        '重みだけで約9 GiBに迫るため、16GB環境でDockerや大容量IDEを開いたまま起動するとOSのメモリ圧縮・スワップを即座に誘発します。',
        '長いMarkdown仕様書を丸ごと渡すRAGでは、コンテキスト設定（-c）を実測余裕に合わせて制限しないと後半で急激に速度が落ちます。',
        '7Bより明確に重いため、無印チップ機では長い入力の読み込み（プロンプト処理）に数秒〜数十秒の待機を見込む必要があります。',
      ],
      headingKey: '実用14Bクラスのメモリ臨界と日本語精度',
      faqFocus: '7Bからの乗り換え価値と16GB境界の攻防',
    },
    en: {
      quantProfile: 'versatile mid-weight 14.7B Q4_K_M bridging lightweight fluency and real code review',
      behaviorNote: 'Eliminating many factual slips seen in 7B models while staying under 9 GiB in weights makes this checkpoint the practical everyday benchmark for drafting, classification, and routine code checks.',
      kvBehavior: 'Expanding roughly 0.1875 GiB per 1K tokens puts 16GB machines near their swap boundary around 8K context, whereas 24GB+ tiers easily absorb 16K–32K sessions.',
      pitfalls: [
        'Launching alongside heavy Docker containers on 16GB machines triggers immediate page compression unless background apps are trimmed.',
        'Unbounded RAG chunks quickly push memory past the Metal working-set threshold unless -c and q8_0 KV quantization are enforced.',
        'On narrower memory controllers, large system prompts take noticeably longer to prefill before the first output token appears.',
      ],
      headingKey: 'mid-weight 14B balance and context tipping point',
      faqFocus: 'upgrade rationale over 7B and swap prevention',
    },
  },
  'deepseek-r1-14b-q4-k-m': {
    ja: {
      quantProfile: '思考連鎖（Chain-of-Thought）特化の蒸留14.8B Q4_K_M推論モデル',
      behaviorNote: '回答本文の前に <think> ブロックで長い内部推論を展開するのが最大の特徴です。同じ14Bクラスの汎用モデルより数式・設計監査・条件分岐チェックの正答率が高い反面、1回の質問で大量の出力トークンを消費するため完了までの実時間が長くなります。',
      kvBehavior: '1Kあたり約0.1875 GiBに加え、出力側の思考トークンだけで2K〜4K以上を消費してKVキャッシュを押し広げます。見かけの入力長だけでメモリ計算すると、推論の途中でMetal上限に突っ込む罠にはまりやすい点に注意が必要です。',
      pitfalls: [
        '<think> トークンの長大化により実トークン消費が増えるため、短文チャット用途では通常の14B Instructより待ち時間が2〜3倍長く感じられます。',
        '出力上限（max_tokens）を小さく切りすぎると思考途中で文が途切れ、最終回答が一切生成されないまま終了するトラブルが起きます。',
        'コンテキスト余裕が狭い機種では、思考長分のKV増加を見込んで -ctk q8_0 -ctv q8_0 を必須レベルで有効にするべきです。',
      ],
      headingKey: '思考トークン膨張を織り込んだ推論設計',
      faqFocus: 'thinkブロック消費とコンテキスト安全余裕',
    },
    en: {
      quantProfile: 'distilled chain-of-thought 14.8B Q4_K_M engineered for multi-step verification',
      behaviorNote: 'Emitting explicit internal reasoning inside <think> tags sharpens math, audit logic, and edge-case planning compared to standard 14B chat checkpoints, at the cost of verbose generation steps.',
      kvBehavior: 'Beyond its ~0.1875 GiB per 1K scaling, long internal reasoning chains routinely add thousands of generated tokens to live KV state during a single turn.',
      pitfalls: [
        'Counting only input prompt tokens underestimates peak KV growth once verbose <think> trajectories expand.',
        'Capping max_tokens too aggressively truncates the reasoning scratchpad before the final answer ever begins.',
        'Slow memory buses make multi-thousand-token reasoning chains feel sluggish compared to direct Instruct models on simple chats.',
      ],
      headingKey: 'reasoning scratchpad overhead and KV budgeting',
      faqFocus: 'token budget sizing for chain-of-thought loops',
    },
  },
  'gemma-3-27b-q4-k-m': {
    ja: {
      quantProfile: '多言語精度と高い言語密度を持つ27.4B Q4_K_M構成',
      behaviorNote: '約16.44 GiBのウェイトを持ち、20GB前後のクラスとしては表現の自然さ・多言語要約・文脈理解に秀でています。ただし16GB級のマシンでは物理メモリそのものを超過するため動作せず、実質的に24GB上位〜48GB帯がターゲットになります。',
      kvBehavior: '1Kあたり約0.22 GiBの消費に加え、ベースウェイトが大きいため24GB機でもOS余力を残すと4K〜8Kが現実的な限界線になります。32GB〜48GB構成へ乗せて初めて、多文書RAGの本領を発揮できます。',
      pitfalls: [
        '24GB機で「合計18GB以内に見えるから動く」と判断すると、macOSのWindowServerや他アプリの確保分でMetal上限（約18.24 GiB目安）を超えスワップ落ちします。',
        'Q4_K_Mのまま長文を回せない環境では、無理に動かすより14Bへのダウングレードか32GB/48GB機への移行を決断すべきです。',
        '多言語トークナイザの語彙サイズが大きいため、サンプリング設定とメモリキャッシュの初期確保が軽量モデルより大きく振れます。',
      ],
      headingKey: '27B級Q4_K_Mの24GB臨界点とRAG適性',
      faqFocus: '24GB機でスワップ落ちする理由と回避策',
    },
    en: {
      quantProfile: 'dense multilingual 27.4B Q4_K_M tuned for high-fidelity synthesis',
      behaviorNote: 'Occupying roughly 16.44 GiB in 4-bit mixed weights, this checkpoint brings rich reading comprehension and cross-lingual summarization well beyond 14B tiers—provided hardware stays clear of OS memory walls.',
      kvBehavior: 'Combining ~16.44 GiB base weights with ~0.22 GiB per 1K context leaves razor-thin margins on 24GB hosts, making 32GB–48GB systems far healthier for long RAG.',
      pitfalls: [
        'Assuming 24GB unified memory easily fits a 16.44 GiB model overlooks desktop overhead and macOS Metal allocation caps.',
        'Running unquantized KV caches pushes 24GB nodes straight into SSD swap thrashing under 8K documents.',
        'On 16GB hardware, weights exceed physical memory outright; offload or drop down to 7B–14B instead of waiting on <1 tok/s swap.',
      ],
      headingKey: '27B 4-bit ceiling and desktop overhead trap',
      faqFocus: 'why 24GB tiers struggle past moderate RAG',
    },
  },
  'qwen25-32b-q4-k-m': {
    ja: {
      quantProfile: '複数ファイル補完・リファクタリング向けの32.5B Q4_K_M主力コーダーモデル',
      behaviorNote: '約19.50 GiBのウェイトを持ち、リポジトリ横断のコード生成やテスト補完でクラウドAPIに迫る実務品質を狙える人気帯です。一方で24GB機では重みだけでMetal上限を超過するため、実質的に32GB（短文限界）〜48GB以上の構成が前提になります。',
      kvBehavior: '1Kあたり約0.25 GiB消費するため、コードベースを複数ファイル（16K〜32K）貼るとKVだけで4〜8 GiBを追加消費します。32GB機でさえ長文コード補完には窮屈であり、48GB Proまたは64GB Maxで真の実力を発揮します。',
      pitfalls: [
        'コード補完用途ではIDE（VS Code / Xcode等）やテスト用Dockerが同時に数GB〜10GB近くRAMを使うため、単体計算以上のメモリ余裕が必要です。',
        '32GB無印機で動かすと120 GB/sの帯域制限により32Bの1トークン生成が約5〜6 tok/s前後に留まり、リアルタイムFIM補完には遅く感じられます。',
        'KV膨張を抑えるため、長文コード解析時は不要ファイルをプロンプトに含めず、コンテキスト長を最小限に絞る設計が不可欠です。',
      ],
      headingKey: '32B CoderのIDE共存メモリと生成速度壁',
      faqFocus: '無印32GBとPro 48GBでのコード補完体感差',
    },
    en: {
      quantProfile: 'specialized 32.5B Q4_K_M coding assistant built for multi-file refactoring',
      behaviorNote: 'Sitting near 19.50 GiB in weights, this coding powerhouse tackles repository-wide refactors and unit test authoring locally—yet its appetite clashes directly with heavy IDEs.',
      kvBehavior: 'Scaling at ~0.25 GiB per 1K tokens means pasting 16K–32K source trees adds another 4–8 GiB of live KV pressure atop the 19.5 GiB base.',
      pitfalls: [
        'Running an active IDE, browser docs, and Docker stacks alongside 32B weights overwhelms 24GB and crowds 32GB machines.',
        'Lower 120 GB/s memory controllers produce sluggish ~5–6 tok/s code streams that feel jarring during inline autocomplete.',
        'Without context pruning or Pro/Max bandwidth, multi-turn debugging sessions stall during large repository re-prefills.',
      ],
      headingKey: '32B Coder concurrency and bandwidth demands',
      faqFocus: 'IDE memory contention and bandwidth sizing',
    },
  },
  'deepseek-r1-32b-q8-0': {
    ja: {
      quantProfile: '無劣化に近い8bit量子化（Q8_0）を施した高精度32.5B思考モデル',
      behaviorNote: '同じ32.5BでもQ4_K_M（約19.5 GiB）ではなくQ8_0を選ぶことで重みが約34.45 GiBまで倍増しますが、量子化による微細な論理欠損・コードミスを極小化できます。仕様監査や難解なバグ原因特定など、速度より精度を最優先するワークステーション領域です。',
      kvBehavior: '1Kあたり約0.25 GiBに加え、思考連鎖による長大な内部トークン生成が重なるため、48GB機では4K〜8Kでもほぼ余裕ゼロの境界線上に立ちます。Q8_0の真価を安全に引き出すには64GB以上（Max構成）の広帯域と大容量が理想的です。',
      pitfalls: [
        '48GB機ではMetal上限（約36.48 GiB推算）に対してウェイトだけで約34.45 GiBを占めるため、わずか数Kトークンの思考でスワップ圏に突入します。',
        '34GB超の巨大な単一GGUFファイルとなるため、内蔵SSDを圧迫しやすくUSB4 40Gbps外付けSSDがないとコピー・ロード待ちが苦痛になります。',
        '日常的な雑談や単純要約にQ8_0を使うのは電力と待ち時間の浪費になりやすいため、通常はQ4_K_M系と用途分離する運用が賢明です。',
      ],
      headingKey: '8bit無劣化寄りQ8_0の巨大メモリ負荷',
      faqFocus: '48GB臨界の罠と64GB以上が推奨される根拠',
    },
    en: {
      quantProfile: 'high-precision 8-bit quantization (Q8_0) preserving near-FP16 reasoning fidelity',
      behaviorNote: 'Doubling footprint to roughly 34.45 GiB eliminates the subtle quantization noise of 4-bit weights, turning 32.5B reasoning into a strict auditing workhorse when accuracy overrides speed.',
      kvBehavior: 'Adding ~0.25 GiB per 1K tokens plus extended <think> chains pushes 48GB systems immediately against their ~36.48 GiB ceiling, leaving 64GB+ Studio rigs as the true safety zone.',
      pitfalls: [
        'On 48GB machines, weights consume nearly the entire estimated Metal allocation before even 4K reasoning tokens finish.',
        'Transferring 34GB+ checkpoints across slow 10Gbps USB cables creates multi-minute cold-start delays.',
        'Deploying Q8_0 for routine summaries wastes wattage and time compared to standard 4-bit models.',
      ],
      headingKey: 'near-lossless Q8_0 footprint and 48GB brink',
      faqFocus: 'precision gain versus 64GB+ Studio requirement',
    },
  },
  'llama-33-70b-q4-k-m': {
    ja: {
      quantProfile: 'コンシューマ最高峰となる70.6B級Q4_K_M超大型モデル',
      behaviorNote: '重みだけで約42.36 GiBを要求し、16GB〜48GBの一般Mac mini構成では起動すら成立しない（即スワップ崩壊またはOOM）完全なワークステーション専用領域です。複雑な意思決定統合や自律エージェントの中核として圧巻の文脈保持力を誇ります。',
      kvBehavior: '1Kあたり約0.3125 GiBとKVキャッシュ自体も大きいため、64GB構成では8K付近で急速に上限（約48.64 GiB推算）へ接近し、長文バッチを安定稼働させるには128GB構成が唯一の余裕枠となります。',
      pitfalls: [
        '32GB〜48GB機で仮想メモリ（SSDスワップ）に頼って無理やり起動しても、生成速度は1 tok/s未満に落ち込みSSD寿命だけを削る結果になります。',
        '64GB Max機であってもOSや他ツールが開いていると16K〜32Kコンテキストで上限に接触するため、ヘッドレス運用とKV量子化が必須です。',
        '70Bをローカルで回すために50万〜70万円超のMac Studioへ投資すべきか、日額/月額VPS＋クラウドAPIのハイブリッドで逃がすかの冷静なTCO判断が最も重要なクラスです。',
      ],
      headingKey: '70B超大型の物理限界と投資分岐点',
      faqFocus: 'Mac Studio投資とクラウドAPI/VPS退避のROI比較',
    },
    en: {
      quantProfile: 'workstation-tier 70.6B Q4_K_M checkpoint demanding Mac Studio class silicon',
      behaviorNote: 'Requiring ~42.36 GiB for model weights alone, this massive checkpoint instantly disqualifies 16GB–48GB Mac minis and anchors heavy autonomous reasoning on flagship desktop memory.',
      kvBehavior: 'Steep ~0.3125 GiB per 1K scaling compresses 64GB hosts tightly around 8K context, leaving 128GB Studio systems as the only relaxed long-window environment.',
      pitfalls: [
        'Forcing 42GB+ weights through SSD swap on 32GB–48GB hosts collapses throughput below 1 tok/s while wearing out internal NAND.',
        'Even 64GB rigs touch their working-set boundary above 8K unless desktop UIs stay lean and KV quantization is enabled.',
        'Spending workstation capital solely for occasional 70B prompts rarely beats pairing a compact Mac with metered cloud APIs.',
      ],
      headingKey: '70B workstation threshold and capital ROI',
      faqFocus: 'Studio investment payback versus cloud offloading',
    },
  },
};

// 56構成のインデックス・判定ごとに異なる見出し・骨格フレーズ・レイアウト順を生成
const JA_VERDICT_ANGLES = {
  comfortable: {
    leadVerb: '余裕をもってローカル常駐できる実戦構成',
    actionLabel: '余剰メモリの活用と長期固定費の圧縮策',
    decisionLabels: ['この構成を維持して常駐運用', 'USB4外付けSSDで複数モデル切替', '公開窓口だけ国内VPSへ分離', '上位機への買い替え見送り'],
  },
  tight_4k: {
    leadVerb: '短〜中文コンテキスト限定で実用域に入る境界構成',
    actionLabel: 'スワップ回避のためのコンテキスト上限固定と安全策',
    decisionLabels: ['4K〜8K制限＋q8_0 KV量子化で運用', '長文時は軽量モデルへ一時切替', '長文常用なら上位メモリ機を検討', '外部API/VPSとのハイブリッド併用'],
  },
  swap_risk: {
    leadVerb: 'わずかな長文や他アプリ併用でスワップ落ちしやすい警戒構成',
    actionLabel: 'Metal上限突破を防ぐ強制縮小・退避オプション',
    decisionLabels: ['4K固定＋バックグラウンド完全停止', '同機内の安全モデルへ即切替', '上位メモリ機へのハード更新', '夜間バッチ以外をクラウド/VPS逃がし'],
  },
  oom_vps: {
    leadVerb: '物理メモリ超過によりローカル単体起動が不可能な非対応構成',
    actionLabel: '無理なスワップ実行を避ける代替モデル＆VPS分離パス',
    decisionLabels: ['同機で動く快適モデルへ乗り換え', 'このモデル目的で上位Macへ更新', '公開・重い推論をVPS/APIへ逃がす', '手元機は開発補助に割り切る'],
  },
};

const EN_VERDICT_ANGLES = {
  comfortable: {
    leadVerb: 'clears working-set thresholds cleanly for dependable offline operation',
    actionLabel: 'Maximizing surplus memory and storage longevity',
    decisionLabels: ['Keep this tier as primary local node', 'Add 40Gbps NVMe for model rotation', 'Isolate public bots on a tiny VPS', 'Skip unnecessary hardware upgrades'],
  },
  tight_4k: {
    leadVerb: 'fits short-to-medium prompts within strict context boundaries',
    actionLabel: 'Guarding narrow Metal margins during active coding',
    decisionLabels: ['Lock 4K–8K + q8_0 KV quantization', 'Rotate to a smaller checkpoint for long logs', 'Upgrade RAM if 16K+ is mandatory', 'Offload massive prompts to cloud APIs'],
  },
  swap_risk: {
    leadVerb: 'teeters right on the Metal allocation edge where desktop noise triggers swap',
    actionLabel: 'Emergency trimming vs. cleaner hardware fallback',
    decisionLabels: ['Freeze at 4K + close desktop apps', 'Step down model tier on current Mac', 'Upgrade to wider unified RAM', 'Split overnight batch to external host'],
  },
  oom_vps: {
    leadVerb: 'exceeds physical unified RAM outright and fails locally via severe swap collapse',
    actionLabel: 'Practical replacement models and VPS/API offload routing',
    decisionLabels: ['Switch to fitting model on this host', 'Step up to Studio/Pro RAM capacity', 'Route heavy calls to VPS or API', 'Use current Mac solely for prep work'],
  },
};

// セクション順序テンプレート（素数 13 パターンで同じモデル・同じハード間の構造一致を完全に回避）
const SECTION_ORDERS = [
  ['quant', 'context', 'pitfalls', 'tco', 'launch', 'infra'],
  ['pitfalls', 'context', 'quant', 'launch', 'infra', 'tco'],
  ['context', 'pitfalls', 'tco', 'quant', 'infra', 'launch'],
  ['quant', 'pitfalls', 'launch', 'context', 'tco', 'infra'],
  ['tco', 'context', 'quant', 'pitfalls', 'infra', 'launch'],
  ['pitfalls', 'tco', 'context', 'launch', 'quant', 'infra'],
  ['context', 'quant', 'infra', 'pitfalls', 'launch', 'tco'],
  ['launch', 'quant', 'pitfalls', 'context', 'tco', 'infra'],
  ['infra', 'context', 'tco', 'pitfalls', 'quant', 'launch'],
  ['tco', 'pitfalls', 'infra', 'quant', 'context', 'launch'],
  ['quant', 'tco', 'context', 'infra', 'pitfalls', 'launch'],
  ['launch', 'context', 'infra', 'quant', 'pitfalls', 'tco'],
  ['context', 'infra', 'quant', 'tco', 'launch', 'pitfalls'],
];

/**
 * 構成インデックスに基づき、日英それぞれの固有コンテンツ（見出し群・導入文・量子化分析・落とし穴・判断分岐・固有FAQ4問）を構築する。
 */
const _profileCache = new Map();

export function buildDifferentiatedProfile(entry, lang = 'ja') {
  const key = `${entry.slug}:${lang}`;
  const hit = _profileCache.get(key);
  if (hit !== undefined) return hit;
  const profile = _buildDifferentiatedProfile(entry, lang);
  _profileCache.set(key, profile);
  return profile;
}

function _buildDifferentiatedProfile(entry, lang = 'ja') {
  const { hw, model, verdict, isMeasuredFull, isMeasuredMetal, ctx4k, ctx8k, headlineTokPerSec, maxSafeContextK, vpsBest, alternatives } = entry;
  const hwProfile = HW_PROFILES[hw.id][lang];
  const modelProfile = MODEL_PROFILES[model.id][lang];
  const verdictMeta = (lang === 'ja' ? JA_VERDICT_ANGLES : EN_VERDICT_ANGLES)[verdict];

  // 素数ストライドでハッシュし、同モデル（異Mac）7通りすべて＆同Mac（異モデル）間の構造・見出し一致を回避
  const hwKeys = Object.keys(HW_PROFILES);
  const modelKeys = Object.keys(MODEL_PROFILES);
  const hIdx = Math.max(0, hwKeys.indexOf(hw.id));
  const mIdx = Math.max(0, modelKeys.indexOf(model.id));
  const orderIdx = (hIdx * 5 + mIdx) % SECTION_ORDERS.length;
  const variantIdx = (hIdx * 3 + mIdx * 2) % 7;
  const variantAltIdx = (hIdx * 2 + mIdx * 5) % 7;
  const sectionOrder = SECTION_ORDERS[orderIdx];

  if (lang === 'en') {
    const scenarioFocusEn = [
      `When deploying ${model.shortName} on ${hw.shortLabel}, the core trade-off revolves around ${hwProfile.chipTrait} versus ${modelProfile.quantProfile}.`,
      `Evaluating ${hw.nameEn} alongside ${model.name} highlights the interaction between ${hwProfile.archAngle} and ${modelProfile.headingKey}.`,
      `Unlike cloud-hosted inference, running ${model.quantLabel} on ${hw.shortLabel} forces strict alignment of ${modelProfile.headingKey} with ${hwProfile.headingTag}.`,
      `Engineers pairing ${hw.shortLabel} with ${model.shortName} must reconcile ${hwProfile.chipTrait} directly against ${modelProfile.quantProfile}.`,
      `For unattended ${model.workloadEn} queues on ${hw.shortLabel}, memory budgeting centers on ${hwProfile.archAngle} and ${modelProfile.quantProfile}.`,
      `Before allocating budget toward ${hw.nameEn}, audit how ${modelProfile.headingKey} behaves under ${hwProfile.headingTag}.`,
      `Benchmark math for ${hw.shortLabel} with ${model.shortName} maps the boundary where ${modelProfile.quantProfile} meets ${hwProfile.chipTrait}.`,
    ][(hIdx + mIdx * 3) % 7];

    const verdictLeadEn = isMeasuredFull
      ? `Empirically verified primary configuration: ${scenarioFocusEn} With measured 16.21 tok/s mean decode and 236 MB dirty heap under draft-mtp, this setup ${verdictMeta.leadVerb}.`
      : [
          `Formula tier analysis (${isMeasuredMetal ? '12.42 GiB Metal cap measured; speed modeled' : 'unmeasured RAM tier projection'}): ${scenarioFocusEn} At ${ctx4k.totalRequiredGb} GiB 4K demand vs ${hw.metalLimitGb} GiB ceiling, it ${verdictMeta.leadVerb}.`,
          `${hw.shortLabel} bandwidth evaluation for ${model.shortName}: ${scenarioFocusEn} Resulting ${ctx4k.totalRequiredGb} GiB allocation leaves ${ctx4k.headroomGb} GiB margin, so it ${verdictMeta.leadVerb}.`,
          `Deployment check (${hwProfile.headingTag}): ${scenarioFocusEn} Accounting for ${model.weightsGb} GiB static weights and ${entry.ctx4k.kvCacheGb} GiB KV overhead, this pairing ${verdictMeta.leadVerb}.`,
          `Memory & ROI sizing (${modelProfile.headingKey}): ${scenarioFocusEn} Weighing ${hw.bandwidthGBs} GB/s bus throughput against ${hw.metalLimitGb} GiB usable RAM shows it ${verdictMeta.leadVerb}.`,
          `Pre-purchase hardware check on ${hw.nameEn}: ${scenarioFocusEn} Combined 4K runtime pressure reaches ${ctx4k.totalRequiredGb} GiB, meaning it ${verdictMeta.leadVerb}.`,
          `Architectural fit summary for ${model.workloadEn}: ${scenarioFocusEn} Modeling KV slope (${model.kvGiBPer1k} GiB/1K) against ${hw.shortLabel} limits confirms it ${verdictMeta.leadVerb}.`,
          `Workload feasibility brief (${model.quantLabel} on ${hw.shortLabel}): ${scenarioFocusEn} Static footprint leaves ${ctx4k.headroomGb} GiB against the ${hw.metalLimitGb} GiB Metal budget; overall it ${verdictMeta.leadVerb}.`,
        ][variantIdx];

    // 8通りの異構造 H2/H3 見出し群（stride mod 8 により 7機種・8モデル全てで衝突を根絶）
    const headings = {
      quant: [
        `Architecture Analysis: ${modelProfile.headingKey}`,
        `Quantization Mechanics of ${model.quantLabel} on ${hw.shortLabel}`,
        `Why ${model.shortName} Tests ${hwProfile.headingTag}`,
        `Bandwidth & Weight Packing Deep Dive (${modelProfile.headingKey})`,
        `Token Generation Physics Under ${hwProfile.archAngle}`,
        `${hw.shortLabel} Memory Bus vs ${model.shortName} Weight Geometry`,
        `Precision Trade-offs for ${model.workloadEn}`,
        `Evaluating ${model.quantLabel} Efficiency on Unified Memory`,
      ][(hIdx * 3 + mIdx) % 8],
      context: [
        `Context Scaling Profile (4K–32K) & Memory Ceiling`,
        `KV Cache Growth Curve Against ${hwProfile.headingTag}`,
        `Token Window Headroom on ${hw.shortLabel}`,
        `Projected RAM Limits from 4K to 32K Prompts`,
        `Long-Prompt Stability and ${model.kvGiBPer1k} GiB/1K Slope`,
        `Where macOS Swapping Starts on ${model.shortName}`,
        `Safe Prompt Budgeting Across Context Tiers`,
        `Context Depth vs Decode Speed Degradation (${hw.shortLabel})`,
      ][(hIdx * 5 + mIdx * 3) % 8],
      pitfalls: [
        `Operational Pitfalls & Upgrade Decision Matrix`,
        `${verdictMeta.actionLabel}`,
        `Production Failure Modes in ${hwProfile.archAngle}`,
        `Four-Way Decision Branch for ${hw.shortLabel}`,
        `Preventing Stalls When Running ${model.shortName}`,
        `Desktop Coexistence Traps & Escalation Triggers`,
        `Runtime Guardrails for Unattended ${model.workloadEn}`,
        `Allocation Traps and Escalation Playbook`,
      ][(hIdx * 7 + mIdx * 5) % 8],
      launch: [
        `Launch Flags & Fallback Routing`,
        `CLI Configuration & Replacement Candidates`,
        `Engine Settings Tuned for ${hwProfile.archAngle}`,
        `Startup Command Blueprint for ${model.shortName}`,
        `KV Quantization Flags and Safer Alternative Paths`,
        `Deterministic Boot Flags & Model Switch Triggers`,
        `Practical Invocation & Overflow Routing`,
        `Server Parameters & Tier Switching Recommendations`,
      ][(hIdx + mIdx * 7) % 8],
      tco: [
        `36-Month Power & VPS Payback Estimate`,
        `Hardware Capex vs Japanese VPS Operating Math`,
        `${hw.shortLabel} Electricity Cost & Three-Year ROI`,
        `Cumulative Hosting Savings vs 16GB Cloud Servers`,
        `Power Consumption Breakdown and Break-Even Horizon`,
        `Three-Year Ownership Cost Against Domestic VPS Plans`,
        `Capex Recovery Analysis for ${model.workloadEn}`,
        `Long-Horizon Power Draw & VPS Cost Comparison`,
      ][(hIdx * 3 + mIdx * 5) % 8],
      infra: [
        `Recommended Infrastructure & Storage Paths`,
        `Hardware & VPS Isolation Next Steps`,
        `Storage & Power Companion Options for ${hw.shortLabel}`,
        `USB4 SSD & External VPS Isolation Picks`,
        `Complementary Gear to Protect ${hwProfile.headingTag}`,
        `Offload & Expansion Hardware Worth Pairing`,
        `Practical Infrastructure Upgrades Around This Tier`,
        `Resilient Local & Hybrid Topology Options`,
      ][(hIdx * 5 + mIdx * 7) % 8],
      faq: [
        `Configuration Q&A (${modelProfile.faqFocus})`,
        `Engineering FAQ: ${hw.shortLabel} × ${model.shortName}`,
        `Deployment Verification Questions (4 Items)`,
        `Common Sizing & Billing Questions`,
        `Benchmark Classification & Limits FAQ`,
        `Key Pre-Deployment Checks`,
        `Decision Questions for Production Rollout`,
        `Hardware-Model Sizing FAQ (${hw.ramGb}GB Unified Tier)`,
      ][(hIdx * 7 + mIdx) % 8],
      matrix: [
        `Cross-Matrix Alternatives (${hw.shortLabel} vs Peers)`,
        `Sibling Models & Higher-RAM Mac Comparisons`,
        `Matrix Navigation & Empirical Benchmark Dataset`,
        `Explore Adjacent Configurations & Open CSV/JSON`,
        `Next Configurations to Compare (${model.shortName} Series)`,
        `Peer Hardware Tiers & Calculator Shortcuts`,
        `Direct Links Across the 56-Configuration Matrix`,
        `Comparable Mac Hardware & Verified Dataset Access`,
      ][(hIdx + mIdx * 3) % 8],
      subDecision: [
        `Four-Scenario Operational Decision Table`,
        `Action Triggers for ${hw.shortLabel}`,
        `Deployment Decision Paths (${model.shortName})`,
        `When to Keep, Shrink, Upgrade, or Offload`,
        `Engineering Escalation Matrix`,
        `Budget & Context Choice Guide`,
        `Production Routing Branches`,
        `Summary of Viable Deployment Choices`,
      ][(hIdx * 5 + mIdx) % 8],
    };

    const sectionIntros = {
      summaryLabel: [
        `30-Second Sizing Check`,
        `Quick Feasibility Summary`,
        `At-a-Glance Deployment Verdict`,
        `Memory & Throughput Snapshot`,
        `Hardware-Model Fit Recap`,
        `Executive Check for ${hw.shortLabel}`,
        `Core Metric Summary`,
      ][variantIdx],
      launchNote: isMeasuredFull
        ? `Verified llama-server flags from our physical M4 Mac mini (16GB) endurance test maintaining 236 MB dirty heap (-90.1%) and deterministic output.`
        : [
            `Starting CLI flags for ${model.shortName} on ${hw.shortLabel}; keep -ctk/-ctv quantized when long prompts approach Metal headroom.`,
            `Reference invocation tuned around ${hwProfile.archAngle}; bind to loopback 127.0.0.1 and test 4K memory pressure before batch queueing.`,
            `Suggested flags balancing KV cache compression with macOS UI stability on ${hw.nameEn}.`,
            `Use these baseline flags to isolate unified memory pressure on ${hw.shortLabel} before enabling unattended launchd scripts.`,
            `Recommended server launch arguments minimizing heap bloat for ${model.workloadEn} sessions.`,
            `Baseline llama.cpp runtime flags; reduce context immediately if Activity Monitor compressed memory spikes.`,
            `Practical configuration snippet for testing ${model.quantLabel} safely without triggering SSD swap thrashing.`,
          ][variantAltIdx],
      tcoNote:
        `Pairing ${hw.nameEn} ($${hw.priceUsd} ref. hardware + $${Math.round(entry.monthlyElectricityUsd * 36)} estimated 36-month electricity) against 16GB Japanese VPS pricing` +
        (vpsBest.breakEvenMonth
          ? ` yields payback near Month ${vpsBest.breakEvenMonth} versus ${vpsBest.nameEn} (~$${vpsBest.monthlyUsd}/mo).`
          : ` clarifies when local silicon out-earns recurring VPS fees.`),
    };

    // 判定別に action / condition / outcome を意味一致させた 4 択判断マトリクス
    const decisionMatrix =
      verdict === 'comfortable'
        ? [
            {
              action: verdictMeta.decisionLabels[0],
              condition: `Prompts stay within ${maxSafeContextK}K and workloads match ${model.workloadEn}.`,
              outcome: `$0 marginal token billing for offline batches without changing hardware.`,
            },
            {
              action: verdictMeta.decisionLabels[1],
              condition: `Rotating multiple GGUF or HF checkpoints alongside IDE tools on ${hw.shortLabel}.`,
              outcome: `Protects internal OS flash endurance and shortens model load pauses via 40Gbps USB4.`,
            },
            {
              action: verdictMeta.decisionLabels[2],
              condition: `Public webhooks or 24/7 HTTP ingress need reachability outside localhost.`,
              outcome: `Pair with ${vpsBest.nameEn} (~$${vpsBest.monthlyUsd}/mo) rather than exposing desktop ports.`,
            },
            {
              action: verdictMeta.decisionLabels[3],
              condition: `Existing ${hw.metalLimitGb} GiB headroom already clears ${model.shortName} daily demand.`,
              outcome: `Defers expensive workstation capex until multi-model or 70B+ needs actually appear.`,
            },
          ]
        : verdict === 'oom_vps'
          ? [
              {
                action: verdictMeta.decisionLabels[0],
                condition: `Want reliable offline execution on ${hw.shortLabel} without swap collapse (< 1 tok/s).`,
                outcome: alternatives.recommendedAltModelLabel
                  ? `Switch to ${alternatives.recommendedAltModelLabel} so working memory fits under ${hw.metalLimitGb} GiB.`
                  : `Select a quantized 7B–14B model within the ${hw.metalLimitGb} GiB boundary.`,
              },
              {
                action: verdictMeta.decisionLabels[1],
                condition: `Offline policy strictly requires running ${model.name} locally.`,
                outcome: alternatives.recommendedUpgradeHwLabelEn
                  ? `Upgrade hardware budget to ${alternatives.recommendedUpgradeHwLabelEn} for native RAM headroom.`
                  : `Move execution to dedicated server hardware with >= ${Math.ceil(ctx4k.totalRequiredGb * 1.35)}GB unified/GPU memory.`,
              },
              {
                action: verdictMeta.decisionLabels[2],
                condition: `Heavy ${model.weightsGb} GiB inference or public queues cannot wait on local RAM.`,
                outcome: `Host persistent public endpoints on ${vpsBest.nameEn} (~$${vpsBest.monthlyUsd}/mo) and call cloud GPUs/APIs as needed.`,
              },
              {
                action: verdictMeta.decisionLabels[3],
                condition: `Daily development relies on local preprocessing, testing, and lightweight filtering.`,
                outcome: `Keep ${hw.shortLabel} for zero-cost local prep while keeping ${model.shortName} completely off-box.`,
              },
            ]
          : [
              {
                action: verdictMeta.decisionLabels[0],
                condition: `Keep prompts capped at ${maxSafeContextK > 0 ? maxSafeContextK : 4}K with -ctk q8_0 -ctv q8_0 and browser tabs closed.`,
                outcome: `Prevents exceeding ${hw.metalLimitGb} GiB Metal cap and keeps interactive decode usable.`,
              },
              {
                action: verdictMeta.decisionLabels[1],
                condition: `Need comfortable long-context buffer on ${hw.shortLabel} alongside editors or Docker.`,
                outcome: alternatives.recommendedAltModelLabel
                  ? `Rotate down to ${alternatives.recommendedAltModelLabel} for safe desktop multitasking.`
                  : `Use a lighter quantization tier so KV cache growth stays swap-free.`,
              },
              {
                action: verdictMeta.decisionLabels[2],
                condition: `Uncompressed long prompts past 16K–32K with ${model.name} are mandatory locally.`,
                outcome: alternatives.recommendedUpgradeHwLabelEn
                  ? `Evaluate ${alternatives.recommendedUpgradeHwLabelEn} for wider native unified RAM margin.`
                  : `Already at maximum Mac tier; enable aggressive KV quantization (-ctk q4_0) or split inputs.`,
              },
              {
                action: verdictMeta.decisionLabels[3],
                condition: `Multi-user web requests or massive overnight chunks threaten local RAM headroom.`,
                outcome: `Run tiny public gateways on ${vpsBest.nameEn} (~$${vpsBest.monthlyUsd}/mo) and route extreme prompts to APIs.`,
              },
            ];

    // 構成固有 FAQ 4 問（質問文の構文・切り口もハッシュ別に分散させつつ、JSON-LD 4問不変条件を維持）
    const q1Templates = [
      `How reliably does ${hw.nameEn} handle ${model.name} (${model.quantLabel}) in practice?`,
      `Does ${model.shortName} fit cleanly inside ${hw.shortLabel} memory under real workloads?`,
      `What is the exact compatibility verdict for ${model.name} on ${hw.nameEn}?`,
      `Can ${hw.shortLabel} run ${model.name} without hitting macOS swap collapse?`,
    ];
    const q2Templates = [
      `Why is ${headlineTokPerSec} tok/s classified as ${isMeasuredFull ? 'empirical hardware data' : 'a formula estimate'} here?`,
      `How should engineers interpret the ${headlineTokPerSec} tok/s throughput metric on ${hw.shortLabel}?`,
      `Which figures on this page are physically measured versus bandwidth-modeled?`,
      `How much does ${hw.bandwidthGBs} GB/s memory bandwidth shape ${model.shortName} speed?`,
    ];
    const q3Templates = [
      `What specific runtime bottleneck hits ${modelProfile.headingKey} on ${hwProfile.headingTag}?`,
      `Which flags or context limits prevent instability with ${model.quantLabel} on ${hw.shortLabel}?`,
      `How do desktop apps and ${model.kvGiBPer1k} GiB/1K KV growth affect stability here?`,
      `What happens to SSD wear and memory margins if context exceeds ${maxSafeContextK > 0 ? maxSafeContextK : 4}K?`,
    ];
    const q4Templates = [
      `When does ${hw.nameEn} beat a 16GB VPS on 3-year total cost?`,
      `How do electricity bills (~$${monthlyElectricityStr(entry)}/mo) and upgrade thresholds compare?`,
      `Should teams buy ${hw.shortLabel}, upgrade RAM, or offload to ${vpsBest.nameEn}?`,
      `What is the cleanest 36-month ROI strategy for ${model.workloadEn}?`,
    ];

    const faqs = [
      {
        q: q1Templates[variantIdx % 4],
        a:
          verdict === 'oom_vps'
            ? `It does not fit locally (${verdictMeta.leadVerb}). Requiring ${model.weightsGb} GiB for weights alone (${ctx4k.totalRequiredGb} GiB at 4K) exceeds the ${hw.metalLimitGb} GiB limit by ${Math.abs(ctx4k.headroomGb)} GiB. ${alternatives.recommendedAltModelLabel ? `Run ${alternatives.recommendedAltModelLabel} on ${hw.shortLabel}` : 'Use a smaller checkpoint'} or step up hardware.`
            : `Status is ${entry.verdictLabelEn} (${ctx4k.totalRequiredGb} GiB at 4K, ${ctx4k.headroomGb >= 0 ? '+' : ''}${ctx4k.headroomGb} GiB headroom; ${ctx8k.totalRequiredGb} GiB at 8K against ${hw.metalLimitGb} GiB limit). ${hwProfile.thermalNote}`,
      },
      {
        q: q2Templates[(variantIdx + 1) % 4],
        a: isMeasuredFull
          ? `Physical benchmark data from an Apple M4 Mac mini (16GB, macOS 27.2.1): 16.21 tok/s mean decode (17.67 @ 1K, 16.14 @ 4K, 15.11 @ 8K), 236 MB dirty heap, and 0 thermal alerts over 150 rounds.`
          : `Throughput (~${headlineTokPerSec} tok/s) is a bandwidth formula projection (${hw.bandwidthGBs} GB/s). ${isMeasuredMetal ? 'Only the 12.42 GiB Metal ceiling on M4 16GB is measured; this model speed is estimated.' : 'Both RAM limit and model throughput on this hardware tier are theoretical estimates.'} Verified empirical datasets reside at /en/data/.`,
      },
      {
        q: q3Templates[(variantIdx + 2) % 4],
        a: `${modelProfile.pitfalls[0]} ${modelProfile.behaviorNote}`,
      },
      {
        q: q4Templates[(variantIdx + 3) % 4],
        a: `Running 4h/day (${hw.loadWatts}W) + 20h idle costs ~$${entry.monthlyElectricityUsd}/mo (~$${entry.annualElectricityUsd}/yr). ${vpsBest.breakEvenMonth ? `Against ${vpsBest.nameEn} (~$${vpsBest.monthlyUsd}/mo), capex breaks even around Month ${vpsBest.breakEvenMonth} (estimate).` : 'Review the TCO comparison table above.'} ${hwProfile.upgradeBoundary}`,
      },
    ];

    return {
      sectionOrder,
      headings,
      sectionIntros,
      verdictLead: verdictLeadEn,
      hwProfile,
      modelProfile,
      decisionMatrix,
      faqs,
      kpiNotes: {
        speed: isMeasuredFull ? `Empirically timed decode (${hw.shortLabel} physical)` : `Formula estimate from ${hw.bandwidthGBs} GB/s bus`,
        headroom: `${hwProfile.headingTag} (${hw.isMeasuredMetalLimit ? 'measured cap' : '76% tier est.'})`,
        context: `Focus: ${model.workloadEn}`,
        power: `4h active (${hw.loadWatts}W) + 20h standby`,
      },
    };
  }

  // 日本語プロファイル構築（素数7通り展開で全ペアのテンプレート骨格重複を除去）
  const scenarioLeadJa = [
    `${hw.shortLabel} 上で ${model.shortName} を動かす場合、設計の焦点は「${hwProfile.chipTrait}」と「${modelProfile.quantProfile}」の噛み合わせにあります。`,
    `${hw.nameJa} で ${model.name}（${model.quantLabel}）を採用するか判断する際は、${hwProfile.archAngle}と${modelProfile.headingKey}の両面から限界を見極める必要があります。`,
    `クラウドAPIではなく手元の ${hw.shortLabel} へ ${model.quantLabel} を載せる構成では、${modelProfile.headingKey}と${hwProfile.headingTag}の釣り合いが成否を分けます。`,
    `${model.workloadJa}を ${hw.shortLabel} で回す本パターンでは、${hwProfile.chipTrait}に対して${modelProfile.quantProfile}がどう振る舞うかが核になります。`,
    `実務バッチへ ${model.shortName} を組み込む前に、${hwProfile.headingTag}における${modelProfile.headingKey}の消費カーブを把握しておくことが不可欠です。`,
    `${hw.nameJa} 導入検討の要点として、${modelProfile.quantProfile}が求めるリソースに対し${hwProfile.archAngle}をどう設計するかを整理しました。`,
    `定常運用を見据えた ${hw.shortLabel} の検証では、${modelProfile.headingKey}のクセを前提に${hwProfile.archAngle}へ落とし込むのが近道です。`,
  ][(hIdx + mIdx * 3) % 7];

  const verdictLeadJa = isMeasuredFull
    ? `【一次実測済み構成】${scenarioLeadJa} M4 16GB実機計測では --spec-type draft-mtp 併用で平均 16.21 tok/s・Dirtyヒープ 236 MB・150ラウンド熱警告 0件を確認しており、${verdictMeta.leadVerb}と判定できます。`
    : [
        `【理論推算構成（${isMeasuredMetal ? 'Metal上限12.42 GiBのみ実測／速度は推算' : '容量・速度とも数式ベース理論推算'}）】${scenarioLeadJa} 4K時総メモリ要件 ${ctx4k.totalRequiredGb} GiB（Metal枠 ${hw.metalLimitGb} GiB）の照合上、本構成は${verdictMeta.leadVerb}となります。`,
        `${hw.shortLabel} における ${model.shortName} 適合検証（${isMeasuredMetal ? '上限実測・速度推算' : '理論推算'}）：${scenarioLeadJa} 計算上の4K必要容量は ${ctx4k.totalRequiredGb} GiB（余裕 ${ctx4k.headroomGb} GiB）で、運用上は${verdictMeta.leadVerb}と評価できます。`,
        `導入前サイズ診断（${hwProfile.headingTag} × ${modelProfile.headingKey}）：${scenarioLeadJa} 重み ${model.weightsGb} GiB に4K KV ${entry.ctx4k.kvCacheGb} GiB を加えた試算から、${verdictMeta.leadVerb}という見立てです。`,
        `${model.workloadJa}向けハードウェア適合分析：${scenarioLeadJa} 帯域 ${hw.bandwidthGBs} GB/s・有効上限 ${hw.metalLimitGb} GiB の前提条件に当てはめると、${verdictMeta.leadVerb}に分類されます。`,
        `予算・容量バランス評価（${hw.nameJa}）：${scenarioLeadJa} 推論時フットプリント ${ctx4k.totalRequiredGb} GiB とシステム保護余白を比較した結果、${verdictMeta.leadVerb}と判断します。`,
        `KV増加勾配とメモリ上限の突き合わせ結果：${scenarioLeadJa} 1Kあたり ${model.kvGiBPer1k} GiB 増加の計算では、${verdictMeta.leadVerb}の位置づけになります。`,
        `実戦投入可否の事前レビュー：${scenarioLeadJa} 理論上 ${hw.metalLimitGb} GiB 枠に対して ${ctx4k.headroomGb} GiB の余白となるため、全体として${verdictMeta.leadVerb}です。`,
      ][variantIdx];

  const headingsJa = {
    quant: [
      `量子化構造とボトルネック：${modelProfile.headingKey}`,
      `${model.quantLabel} の圧縮挙動と ${hwProfile.headingTag}`,
      `実務ワークロード適性（${modelProfile.headingKey}）`,
      `${hw.shortLabel} における ${model.shortName} の挙動特性`,
      `メモリバス帯域と重み配置の相性（${hw.bandwidthGBs} GB/s）`,
      `${model.workloadJa}視点で見る量子化ロスと速度境界`,
      `展開方式ごとの推論メカニズム解析`,
      `${model.quantLabel} 形式での演算負荷とメモリ設計`,
    ][(hIdx * 3 + mIdx) % 8],
    context: [
      `コンテキスト長（4K〜32K）別 メモリ・速度推移`,
      `長文投入時の KV 膨張と ${hwProfile.headingTag}`,
      `コンテキスト幅ごとの安全余裕と推論スループット`,
      `4K〜32K 稼働シミュレーション（実測／推算分離）`,
      `${model.kvGiBPer1k} GiB/1K のKV消費カーブとMetal上限線`,
      `スワップ崩壊が起きる文脈長の境界データ`,
      `段階的トークン増量時のメモリ残量テーブル`,
      `コンテキスト深さ別の推論速度低下と空き容量`,
    ][(hIdx * 5 + mIdx * 3) % 8],
    pitfalls: [
      `実務上の落とし穴と 4択買い替え判断分岐`,
      `${verdictMeta.actionLabel}`,
      `${hwProfile.archAngle}における失敗回避チェック`,
      `現場トラブル対策と投資・乗り換え分岐点`,
      `${model.shortName} 運用時に踏みやすい常駐メモリ罠`,
      `OS肥大・スワップ劣化を防ぐ 4つの行動指針`,
      `無人・夜間実行前に潰すべき運用リスク一覧`,
      `物理メモリ保護とリソース枯渇時の退避ルート`,
    ][(hIdx * 7 + mIdx * 5) % 8],
    launch: [
      `推奨起動コマンド設計と代替パス診断`,
      `運用フラグ設定と安全モデルの切り替え先`,
      `${hwProfile.archAngle}向けの具体CLIフラグ`,
      `推論起動レシピと現実的フォールバック先`,
      `llama-server 実践オプションと回避ルート`,
      `Dirtyヒープ膨張を抑える起動パラメータ例`,
      `現実的なモデル変更・上位機移行パス診断`,
      `ローカル常駐用パラメータと代替モデルの選定`,
    ][(hIdx + mIdx * 7) % 8],
    tco: [
      `36ヶ月（3年）総保有コスト・VPS比較試算`,
      `本体＋電気代と国内VPS 16GB帯の損益分岐`,
      `月間電力コストと長期運用採算ライン`,
      `購入回収シミュレーション（1日4h稼働仮定）`,
      `自宅常駐の電気代目安とクラウド月額の対比表`,
      `${hw.shortLabel} 買い切り償却と国内VPS 3社比較`,
      `3年スパンで見たハード投資対効果（推算）`,
      `待機電力を織り込んだ3年間の維持費試算`,
    ][(hIdx * 3 + mIdx * 5) % 8],
    infra: [
      `構成適合の周辺機器・ストレージ／VPS導線`,
      `この判断を補完する現実的ハード・退避先`,
      `${hwProfile.headingTag}を活かす拡張ルート`,
      `USB4 SSD・電源保護・VPS分離の選び方`,
      `${hw.shortLabel} の運用安定性を底上げする周辺投資`,
      `内蔵SSD消耗防止＆外部隔離の推奨セット`,
      `実務ワークフローを完結させる機器・サーバー候補`,
      `安定稼働を支えるストレージ増設＆クラウド逃げ先`,
    ][(hIdx * 5 + mIdx * 7) % 8],
    faq: [
      `構成固有の疑問と答え（${modelProfile.faqFocus}）`,
      `検証・買い替え判断 FAQ（${hw.shortLabel} × ${model.shortName}）`,
      `実務導入前の確認ポイント（4問）`,
      `メモリ・速度・コストのよくある質問`,
      `${model.shortName} を ${hw.shortLabel} で回す前のQ&A`,
      `実測と推算の区別・投資回収 FAQ`,
      `本番環境へ載せる前のチェックリスト質問`,
      `${hw.ramGb}GB帯での実運用に関するFAQ（4項目）`,
    ][(hIdx * 7 + mIdx) % 8],
    matrix: [
      `同機別モデル・他機種比較と一次実測データ`,
      `隣接スペック構成・速度計算機・公開データ導線`,
      `${hw.shortLabel} 他候補および上位Macへの横断リンク`,
      `56構成マトリクス内の比較候補と詳細シミュレーター`,
      `他チップ帯（Pro/Max）と軽量モデルへの近道`,
      `構成比較カードと一次実測 JSON/CSV リポジトリ`,
      `検証結果の比較・計算ツールへの案内`,
      `関連スペック構成一覧＆公開ベンチマークデータ`,
    ][(hIdx + mIdx * 3) % 8],
    subDecision: [
      `${hw.shortLabel} 運用判断マトリクス（4択分岐）`,
      `状況別の推奨アクション早見表`,
      `${model.shortName} 運用継続・切替の分岐基準`,
      `トラブル回避と買い替え・VPS逃がし基準`,
      `投資とコンテキスト制限の 4パターン選択`,
      `現場運用の意思決定テーブル`,
      `スペック不足・余裕別の実践ルート`,
      `運用継続・縮小・増設・退避の判断マトリクス`,
    ][(hIdx * 5 + mIdx) % 8],
  };

  const sectionIntrosJa = {
    summaryLabel: [
      `30秒判定サマリー`,
      `導入可否クイック診断`,
      `メモリ・速度・方針の一覧メモ`,
      `${hw.shortLabel} × ${model.shortName} 要点整理`,
      `実務配備前の3点チェック`,
      `スペック整合性の早見サマリー`,
      `主要指標と推奨ルート概要`,
    ][variantIdx],
    launchNote: isMeasuredFull
      ? 'M4 Mac mini (16GB) で出力完全一致（ratio 1.0）・Dirtyヒープ 236 MB (-90.1%) を確認した推奨起動フラグです。'
      : [
          `${hw.shortLabel} で ${model.shortName} を動かす際の参考起動フラグです（環境により微調整してください）。`,
          `${hwProfile.archAngle}を意識し、まずローカル限定バインドでメモリ消費を観測するための基準コマンドです。`,
          `長文時の膨張を抑える -ctk q8_0 -ctv q8_0 を前提とした起動例です。実際の文脈長に合わせ調整してください。`,
          `バックグラウンドアプリを整理したうえで ${model.quantLabel} の挙動を安全に確かめる最小構成コマンド例です。`,
          `並列リクエスト数やバッチ処理量に応じてコンテキスト枠を絞る運用を想定したフラグ設定になっています。`,
          `${model.workloadJa}用途で安定したレスポンスを引き出すためのllama-server起動リファレンスです。`,
          `Metal割り当て超過によるスワップ急落を防ぐため、初期は安全コンテキスト幅から始める設計を推奨します。`,
        ][variantAltIdx],
    tcoNote:
      `本体参考価格（¥${hw.priceJpy.toLocaleString()}）＋ 36ヶ月電気代（約¥${(entry.monthlyElectricityJpy * 36).toLocaleString()}）と国内VPS 16GB帯（参考月額）の比較です。` +
      (vpsBest.breakEvenMonth
        ? `${vpsBest.name}（16GB帯 ¥${vpsBest.monthlyJpy.toLocaleString()}/月）比では ${vpsBest.breakEvenMonth} ヶ月目で Mac 購入側が総コスト逆転し、36ヶ月合計で ¥${(vpsBest.total36Jpy - vpsBest.mac36Jpy).toLocaleString()} 安くなる計算です（推算）。`
        : ''),
  };

  const decisionMatrixJa =
    verdict === 'comfortable'
      ? [
          {
            action: verdictMeta.decisionLabels[0],
            condition: `入力が ${maxSafeContextK}K 以内に収まり、${model.workloadJa}を単体完結させたい場合`,
            outcome: `追加課金ゼロの完全ローカル稼働を維持しつつクラウド月額を削減できます。`,
          },
          {
            action: verdictMeta.decisionLabels[1],
            condition: `${hw.shortLabel} 上で用途別に複数の量子化GGUFモデルを切り替えて検証する場合`,
            outcome: `USB4 40Gbps外付けNVMeへ退避することで内蔵SSDのスワップ余白と寿命を守れます。`,
          },
          {
            action: verdictMeta.decisionLabels[2],
            condition: `24時間公開Webhookや外部Bot窓口を自宅回線の外へ切り出したい場合`,
            outcome: `${vpsBest.name}（参考月額 ¥${vpsBest.monthlyJpy.toLocaleString()}）等を受付に立てて自宅Macを保護できます。`,
          },
          {
            action: verdictMeta.decisionLabels[3],
            condition: `手元の ${hw.metalLimitGb} GiB 枠に余裕があり、70B級や長文RAGをローカル常用しない場合`,
            outcome: `過剰な上位ハード投資を見送り、最小限の消費電力（約¥${entry.monthlyElectricityJpy.toLocaleString()}/月）で回収できます。`,
          },
        ]
      : verdict === 'oom_vps'
        ? [
            {
              action: verdictMeta.decisionLabels[0],
              condition: `筐体を買い替えず、手元の ${hw.shortLabel} でスワップ崩壊（1 tok/s未満）を避けたい場合`,
              outcome: alternatives.recommendedAltModelLabel
                ? `${alternatives.recommendedAltModelLabel} へ切り替えることで Metal 上限内に収まります。`
                : `${hw.metalLimitGb} GiB 上限内に収まる 7B〜14B 量子化モデルへ変更してください。`,
            },
            {
              action: verdictMeta.decisionLabels[1],
              condition: `機密要件により ${model.name} クラスをどうしてもクラウドへ送らずローカル実行したい場合`,
              outcome: alternatives.recommendedUpgradeHwLabel
                ? `${alternatives.recommendedUpgradeHwLabel} クラスへのメモリ増強が現実的な解決策です。`
                : `コンシューマMacの上限を超えるため、専用GPUサーバー等（所要 ${Math.ceil(ctx4k.totalRequiredGb * 1.35)}GB 帯以上）を検討してください。`,
            },
            {
              action: verdictMeta.decisionLabels[2],
              condition: `${model.weightsGb} GiB 級の重い処理や外部公開APIを単一Macに背負わせない運用を採る場合`,
              outcome: `外部受付を ${vpsBest.name}（参考月額 ¥${vpsBest.monthlyJpy.toLocaleString()}）へ分離し、高負荷推論は外部API/GPUへ逃がします。`,
            },
            {
              action: verdictMeta.decisionLabels[3],
              condition: `日中のコード編集・テスト・軽量な前処理や構造化抽出を手元で完結させたい場合`,
              outcome: `${hw.shortLabel} を追加費用¥0の前処理母艦に徹させ、${model.shortName} 級とは役割分離します。`,
            },
          ]
        : [
            {
              action: verdictMeta.decisionLabels[0],
              condition: `文脈を ${maxSafeContextK > 0 ? maxSafeContextK : 4}K 以内に固定し、-ctk q8_0 -ctv q8_0 併用と不要アプリ停止を行う場合`,
              outcome: `Metal 上限（${hw.metalLimitGb} GiB）への接触を抑え、SSDスワップ失速を回避できます。`,
            },
            {
              action: verdictMeta.decisionLabels[1],
              condition: `ブラウザやIDEを立ち上げたまま ${hw.shortLabel} 上で安定稼働させたい場合`,
              outcome: alternatives.recommendedAltModelLabel
                ? `${alternatives.recommendedAltModelLabel} へ軽量化することで並列処理の余裕を確保できます。`
                : `ワンランク軽い量子化ファイルに切り替えて安全余裕を広げられます。`,
            },
            {
              action: verdictMeta.decisionLabels[2],
              condition: `16K〜32K超の長文プロンプトで ${model.name} の出力品質を維持したい場合`,
              outcome: alternatives.recommendedUpgradeHwLabel
                ? `${alternatives.recommendedUpgradeHwLabel} クラスへ予算を寄せる検討が妥当です。`
                : `最上位クラスのためコンテキスト分割や KV q4_0 圧縮でピーク負荷を抑える運用が必要です。`,
            },
            {
              action: verdictMeta.decisionLabels[3],
              condition: `夜間以外のバースト処理や複数人からの連続リクエストが集中する場合`,
              outcome: `${vpsBest.name}（参考月額 ¥${vpsBest.monthlyJpy.toLocaleString()}）＋クラウドAPIを併用し、ローカル独占衝突を防ぎます。`,
            },
          ];

  const q1Ja = [
    `${hw.nameJa} で ${model.name}（${model.quantLabel}）を実務投入して問題ありませんか？`,
    `${hw.shortLabel} のメモリ枠で ${model.shortName} はスワップせずに回りますか？`,
    `${model.name} を ${hw.nameJa} に載せる場合の可否判定はどうなりますか？`,
    `普段の開発ツールを開いた状態で ${hw.shortLabel} × ${model.shortName} は耐えますか？`,
  ];
  const q2Ja = [
    `${headlineTokPerSec} tok/s という速度値は実機実測ですか、理論推算ですか？`,
    `${hw.bandwidthGBs} GB/s 帯域を前提にした生成速度の信頼性と位置づけは？`,
    `本ページに掲載されている実測済み項目と推算項目の境界はどこですか？`,
    `実際に使うとき ${headlineTokPerSec} tok/s から前後する主な要因は何ですか？`,
  ];
  const q3Ja = [
    `${modelProfile.headingKey}を ${hwProfile.headingTag} で扱う際の最大の落とし穴は？`,
    `${model.kvGiBPer1k} GiB/1K のKV増加に対して安全コンテキスト上限はどう決まりますか？`,
    `ストレージ（USB4 SSD）や常駐メモリ確保で気をつけるべき設定はありますか？`,
    `コンテキスト長が ${maxSafeContextK > 0 ? maxSafeContextK : 4}K を超えたときに起きる現象と対策は？`,
  ];
  const q4Ja = [
    `1日4h稼働の電気代と、36ヶ月（3年）VPS比較の投資回収ラインは？`,
    `${hw.nameJa} を買うべきか、上位モデル増設・VPS併用のどれを選ぶべきですか？`,
    `月額電気代約¥${entry.monthlyElectricityJpy.toLocaleString()} を踏まえた最適コスト戦略は？`,
    `${model.workloadJa}を最も低コスト・低リスクで回すための最終判断基準は？`,
  ];

  const faqsJa = [
    {
      q: q1Ja[variantIdx % 4],
      a:
        verdict === 'oom_vps'
          ? `不可（OOM／スワップ崩壊）判定です。モデル重み ${model.weightsGb} GiB・4K合計 ${ctx4k.totalRequiredGb} GiB が制限枠 ${hw.metalLimitGb} GiB を ${Math.abs(ctx4k.headroomGb)} GiB 上回ります。${alternatives.recommendedAltModelLabel ? `同機なら ${alternatives.recommendedAltModelLabel} への縮小` : 'モデル縮小'}または上位メモリ機を検討してください。`
          : `判定は「${entry.verdictLabelJa}」です（4K時 ${ctx4k.totalRequiredGb} GiB / 余裕 ${ctx4k.headroomGb >= 0 ? '+' : ''}${ctx4k.headroomGb} GiB、8K時 ${ctx8k.totalRequiredGb} GiB / 余裕 ${ctx8k.headroomGb >= 0 ? '+' : ''}${ctx8k.headroomGb} GiB）。${hwProfile.thermalNote}`,
    },
    {
      q: q2Ja[(variantIdx + 1) % 4],
      a: isMeasuredFull
        ? `一次実測値です。M4 Mac mini (16GB, macOS 27.2.1) 実機で 16.21 tok/s（1K時 17.67 / 4K時 16.14 / 8K時 15.11 tok/s）、Dirtyヒープ 236 MB、150ラウンド熱警告 0件を記録しています。`
        : `数式ベース理論推算値です（${hw.bandwidthGBs} GB/s 帯域から 4K時約 ${headlineTokPerSec} tok/s を算出）。${isMeasuredMetal ? 'Metal上限 12.42 GiB のみ M4 16GB 実測値、モデル速度・負荷は未実測の推算値です。' : '上限・速度とも未実測の構成に対する理論推算値です。'}一次実測データは /data/ で公開しています。`,
    },
    {
      q: q3Ja[(variantIdx + 2) % 4],
      a: `${modelProfile.pitfalls[0]} ${modelProfile.behaviorNote}`,
    },
    {
      q: q4Ja[(variantIdx + 3) % 4],
      a: `1日4時間推論（${hw.loadWatts}W）＋20時間待機（¥31/kWh仮定）で月額約¥${entry.monthlyElectricityJpy.toLocaleString()}・年額約¥${entry.annualElectricityJpy.toLocaleString()}です。${vpsBest.breakEvenMonth ? `${vpsBest.name}（月額¥${vpsBest.monthlyJpy.toLocaleString()}参考）比で ${vpsBest.breakEvenMonth}ヶ月目に損益分岐する計算です（推算）。` : '3年比較表をご確認ください。'} ${hwProfile.upgradeBoundary}`,
    },
  ];

  return {
    sectionOrder,
    headings: headingsJa,
    sectionIntros: sectionIntrosJa,
    verdictLead: verdictLeadJa,
    hwProfile,
    modelProfile,
    decisionMatrix: decisionMatrixJa,
    faqs: faqsJa,
    kpiNotes: {
      speed: isMeasuredFull ? `M4 16GB 実測データ（一次証拠）` : `帯域幅 ${hw.bandwidthGBs} GB/s 理論推算`,
      headroom: `${hwProfile.headingTag}（${hw.isMeasuredMetalLimit ? '実測上限' : '76%理論推算'}）`,
      context: `主用途: ${model.workloadJa}`,
      power: `4h推論（${hw.loadWatts}W）＋20h待機仮定`,
    },
  };
}

function monthlyElectricityStr(entry) {
  return String(entry.monthlyElectricityUsd);
}
