# SiliconBench AI参照・GEO基盤ブリーフ（Lane 7）

> 最終更新日: 2026-12-03（JST）  
> 正規オリジン: `https://siliconbench.kanekiti1125.workers.dev/`  
> 適用範囲: `siliconbench-mcp` / Entity Knowledge Graph / `public/llms.txt` / AI引用監視（50問購買質問） / SIGNALZ 誤り指摘・実測リクエスト導線

---

## 1. プロジェクト運用憲章（絶対ルール）

1. **一次実測値と理論推算値の厳密分離**:
   - 一次実測済みハードウェアは **Apple M4 Mac mini (16GB, macOS 27.2.1)**（`hardware_id: m4-16gb`）のみです。
   - 24GB / 32GB / 48GB / 64GB / 128GB 構成・未計測モデル・電気代試算・クラウド API 単価・VPS 月額費用はすべて公開仕様ベースの理論推算・参考目安として区別表示し、`siliconbench-measured-v1.json` には一切混入させません。
2. **完全ブランド分離・追加費用ゼロ**:
   - SiliconBench 以外の外部媒体・別ブランド・学術機関名称・商用直リンク等を一切混在させません。
   - アフィリエイト遷移は必ず `/go/<slug>` 許可リスト（`worker/redirects.js` / `src/data/affiliateLinks.json`）のみを経由し、生リンク露出をゼロに保ちます。
   - 有料APIや外部有料監視SaaSは使用せず、ローカル完結スクリプト・標準API（Cloudflare Workers `Temporal` API 等）のみで運用します。
3. **`llms.txt` の採用位置づけ**:
   - 従来の個別記事中心の運用から、全156ページ（うちプログラマティック互換性詳細112ページ）＋ CC-BY-4.0 公開 JSON/CSV ＋ Entity KG ＋ ローカル MCP サーバーを統合する構造化段階へ移行したため、AI エージェント向けの機械可読インデックスとして `public/llms.txt` を決定論的生成・同期検証（`scripts/ai_citation_monitor/build_llms_txt.py --check`）付きで整備しました。

---

## 2. 一次実測データ一覧（`siliconbench-measured-v1.json` 全13レコード）

単一真実源: `public/data/siliconbench-measured-v1.json` / `public/data/siliconbench-measured-v1.csv`（ライセンス: `CC-BY-4.0`、`contains_estimates: false`）

| `record_id` | カテゴリ | モデル / 対象 | 実測値 (`metric_value` / `unit`) | ベースライン比較 | 条件・注記 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `m4_16gb_metal_working_set` | `memory_ceiling` | System Metal Ceiling | **12.42 GiB** | 16.0 GiB (-22.38%) | `MTLCreateSystemDefaultDevice` `recommendedMaxWorkingSetSize` |
| `m4_16gb_bonsai27b_opt_decode` | `inference_optimization` | `Ternary-Bonsai-2.5-27B-Q2_0-mtp` (7.37 GiB) | **16.21 tok/s** | 10.3 tok/s (+57.38%) | `--cache-ram 0 --spec-type draft-mtp -c 12288` (`temp=0.0, seed=42`, 5 rounds) |
| `m4_16gb_bonsai27b_opt_heap` | `memory_footprint` | `Ternary-Bonsai-2.5-27B-Q2_0-mtp` (7.37 GiB) | **236.0 MB** | 2374.0 MB (-90.06%) | Dirty Malloc Large ヒープ削減（`-c 12288`, 5 rounds） |
| `m4_16gb_bonsai27b_opt_footprint` | `memory_footprint` | `Ternary-Bonsai-2.5-27B-Q2_0-mtp` (7.37 GiB) | **0.897 GB** | 2.84 GB (-68.42%) | `vmmap` によるプロセス物理フットプリント実測（5 rounds） |
| `m4_16gb_bonsai27b_opt_swap_delta` | `memory_footprint` | `Ternary-Bonsai-2.5-27B-Q2_0-mtp` (7.37 GiB) | **-122.8 MB** | +2621.2 MB (-104.68%) | Swap 使用増減量（5 rounds） |
| `m4_16gb_bonsai27b_opt_determinism` | `quality_determinism` | `Ternary-Bonsai-2.5-27B-Q2_0-mtp` (7.37 GiB) | **1.0 ratio** | 1.0 (0.0%) | JSON妥当性 (`q_ok=True`) および決定論的出力一致率 |
| `m4_16gb_endurance_1k_decode` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **17.67 tok/s** | 17.4 tok/s (+0.7%) | 1K帯 (平均1106 tok) 50ラウンド連続Decode平均 |
| `m4_16gb_endurance_1k_ttft_mean` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **19.213 s** | P95 20.231 s | 1K帯 50ラウンド平均 TTFT |
| `m4_16gb_endurance_4k_decode` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **16.14 tok/s** | 15.95 tok/s (+1.65%) | 4K帯 (平均4753 tok) 50ラウンド連続Decode平均 |
| `m4_16gb_endurance_4k_ttft_mean` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **82.271 s** | P95 86.465 s | 4K帯 50ラウンド平均 TTFT |
| `m4_16gb_endurance_8k_decode` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **15.11 tok/s** | 14.88 tok/s (+1.12%) | 8K帯 (平均9529 tok) 50ラウンド連続Decode平均 |
| `m4_16gb_endurance_8k_ttft_mean` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **168.857 s** | P95 177.21 s | 8K帯 50ラウンド平均 TTFT |
| `m4_16gb_endurance_total_thermal_warnings` | `endurance_4h` | `bonsai-2.5-27b` (`Q2_0-mtp`) | **0 count** | 0 (0.0%) | 150ラウンド連続負荷でエラー0件・`pmset`熱警告0件 |

---

## 3. 正規 Entity `@id` レジストリ（Schema.org / Knowledge Graph）

完全な JSON-LD `@graph` は `public/data/entity-knowledge-graph.json`（生成元: `src/lib/geoSchema.js`）で管理しています。

| エンティティ役割 | 正規 `@id` | `@type` | 参照URL・外部連携 |
| :--- | :--- | :--- | :--- |
| 発行組織 | `https://siliconbench.kanekiti1125.workers.dev/#organization` | `Organization` | `sameAs`: `https://github.com/kaneko-ai/siliconbench`, `publishingPrinciples`: `/about/`, `correctionsPolicy`: `/data/correction-and-benchmark-request.json` |
| Webサイト | `https://siliconbench.kanekiti1125.workers.dev/#website` | `WebSite` | `https://siliconbench.kanekiti1125.workers.dev/`（`inLanguage`: `ja`, `en`） |
| 一次実測データセット | `https://siliconbench.kanekiti1125.workers.dev/#empirical-dataset` | `Dataset` | `/data/`・`/en/data/`・`/data/siliconbench-measured-v1.json`・`.csv`（`CC-BY-4.0`） |
| 基準実機ハードウェア | `https://siliconbench.kanekiti1125.workers.dev/#hardware-m4-mac-mini-16gb` | `Product` | `/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/`（`sku: m4-16gb`） |
| ローカルMCPサーバー | `https://siliconbench.kanekiti1125.workers.dev/#mcp-server` | `SoftwareApplication` | `siliconbench-mcp`（3ツール公開、`isBasedOn`: `#empirical-dataset`） |
| SIGNALZ フィードバック仕様 | `https://siliconbench.kanekiti1125.workers.dev/data/correction-and-benchmark-request.json#guide` | `WebPage` | `/data/correction-and-benchmark-request.json` および `/api/feedback-guide` |

---

## 4. 60日凍結リスト（Freeze Window: `2026-12-03` 〜 `2027-02-01` JST）

AI 検索エンジン（Perplexity / ChatGPT Search / Claude / Google AI Overviews）および外部 MCP クライアントによる引用の安定性を確保するため、以下の識別子・URL・スキーマキーは **60日間変更・削除・リダイレクト先変更を禁止（凍結）** します。

| 凍結区分 | 凍結対象（変更禁止） | 例外として許可される更新 |
| :--- | :--- | :--- |
| **正規ドメイン** | `https://siliconbench.kanekiti1125.workers.dev/` | なし（変更不可） |
| **Entity `@id`** | `#organization`, `#website`, `#empirical-dataset`, `#hardware-m4-mac-mini-16gb`, `#mcp-server`, `correction-and-benchmark-request.json#guide` | 付随プロパティの非破壊的追記のみ |
| **公開データURL** | `/data/siliconbench-measured-v1.json`, `/data/siliconbench-measured-v1.csv`, `/data/entity-knowledge-graph.json`, `/data/correction-and-benchmark-request.json`, `/api/feedback-guide`, `/llms.txt` | 誤り修正時のパッチ版追加・記録追記（既存13 `record_id` の削除・改名は禁止） |
| **既存記事・ツールURL（44本）** | トップ・`/about/`・`/privacy/`・`/apple-silicon-llm-matrix/`・`/data/`・`/en/data/`・`/compatibility/`・`/en/compatibility/`・`/articles/*` (17本)・`/en/*` (9本)・`/tools/*` (5本)・`/en/tools/*` (5本) | 本文中の実測値誤り修正・`hreflang` 維持下の追記のみ |
| **互換性マトリクス112ページ** | `/compatibility/<hw>-<model>/` (56件) および `/en/compatibility/<hw>-<model>/` (56件) の全スラッグ規則と双方向 `hreflang` ペア | 計算ロジックの改善や新規実測値追加は可（既存112 URLの削除・リネーム禁止） |
| **MCP ツール名・引数名** | `check_mac_llm_compatibility`, `calc_api_vs_mac_breakeven`, `get_empirical_benchmark` | 任意引数の後方互換追加のみ |
| **`/go/<slug>` 許可リスト** | `worker/redirects.js` および `src/data/affiliateLinks.json` 登録済み19スラッグ | 新規承認リンクの追加のみ（既存スラッグ削除・生URL露出禁止） |

- **凍結解除・見直し手順**: 2027-02-01 以降に `scripts/ai_citation_monitor/monitor.py` の引用率レポートおよび Google Search Console / クリック集計ログを確認し、URL変更が必要な場合は 301 リダイレクトと `llms.txt`・`entity-knowledge-graph.json` の同時更新を条件として解除します。

---

## 5. AI引用監視（50問）＆ SIGNALZ 信頼導線の運用フロー

1. **ローカル準備度チェック（無料・オフライン完結）**:
   ```bash
   python3 scripts/ai_citation_monitor/monitor.py --mode local-readiness
   ```
   - `scripts/ai_citation_monitor/buying_questions_50.json`（日本語25問＋英語25問＝計50問）に対し、`public/llms.txt`・`dist/`・一次実測JSON・MCPツール定義の網羅率を検査します。
2. **定期AI引用ギャップ評価（無料・外部ログ入力）**:
   - プロンプトパック（`--mode export-prompt-pack`）で出力した50問を、手元の無料枠AI検索またはローカルLLMへ投入し、回答ログ（JSON/JSONL）を `--mode evaluate-responses --responses <file>` で評価します。
   - ドメイン引用率・正規URL一致率・一次実測ファクト再現率を7クラスタ×日英別に集計し、未引用ギャップ上位から優先改善リストを出力します。
3. **SIGNALZ 式誤り指摘・実測リクエスト導線**:
   - 外部エージェントや読者が誤り・新規実測要望を送信する際は、`GET /api/feedback-guide`（または静的 `/data/correction-and-benchmark-request.json`）を参照し、GitHub Issue テンプレート（`data-correction` / `benchmark-request`）経由で再現コマンド・実測ログ付きで受け付けます。
   - 確認前の推定値を `empirical_measured` へ昇格させることは禁止されています。
