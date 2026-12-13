# 上位20頁 LLMO / AI Overviews 改善パッチ 変更要約

- ブランチ: `polish/llmo-cvr-audit-20261213`（基点: `main@18f04a7`）
- 実施日: 2026-12-13
- 影響範囲: 対象20頁のみ描画・構造化データ拡張（残余141 HTMLファイルへの波及 **0件** を機械検証済み）

## 1. 対象20頁の選定根拠

既存データおよびリポジトリ構成から以下の3軸で上位20頁（英語8頁・日本語12頁）を選定した。

1. **AI引用購買質問（`scripts/ai_citation_monitor/buying_questions_50.json`）の引用頻度**: 日英50問で最頻引用される計算機群（特に英語API損益分岐3問、日英VRAM/TCO/速度KV計算機、日英150ラウンド耐久実測、Metal OOM対策、国内VPS 5社比較）。
2. **収益導線密度（`src/data/affiliateLinks.json`）および必須指定テーマ**: 英語NVMe SSD容量・USB4転送計算機（必須指定・公式ASP 6枠）をはじめとする全10本の対話計算機、および主要ハードウェア・ランタイム・VPS比較頁。
3. **自動生成互換表112頁の不変条件保護（`reports/compat_112_pretriage.md` / `tests/test_programmatic_geo_matrix.py`）**: 互換表112頁は `FAQPage.mainEntity == 4` や `Sameness < 0.72` の厳格回帰契約を持つため対象外とし、主力48頁（core_48）から上位20頁へ集中投下した。

## 2. アーキテクチャ変更（データ層分離・条件付き描画）

| ファイル | 変更種別 | 変更内容 |
| :--- | :--- | :--- |
| `src/data/llmoTop20.json` | 新規追加 | 上位20頁の `canonicalPath` をキーとする要約テキスト・比較表4行・追加FAQ 2問・トピック定義データ層 |
| `src/components/LlmoQuickBrief.astro` | 新規追加 | `entry` 存在時のみ `<section class="card tool-section llmo-brief-card">` を描画する条件付きコンポーネント |
| `src/layouts/BaseLayout.astro` | 最小更新 | `llmoTop20[canonicalPath]`（または `llmoBrief` props）存在時のみ `<LlmoQuickBrief>` を描画し、SSR目次 `tocItems` へ `<h2 id>` を安全同期（本文最初の `<h2>` は不変） |
| `src/lib/geoSchema.js` | 後方互換拡張 | `llmoEntry` 存在時のみ既存単一 `FAQPage.mainEntity` へ追加FAQを重複除外マージし（単一 `FAQPage` 維持）、主要エンティティへ `SpeakableSpecification`・`Table` (`hasPart`)・`about` を付与 |
| `src/styles/global.css` | 最小追記 | `.llmo-brief-card` / `.llmo-direct-answer` / `.llmo-faq-stack` を既存 `:root` CSS変数のみで定義（未定義CSSクラス0件維持） |

※凍結対象4ファイル（`scripts/connect_moshimo_amazon.py`, `worker/redirects.js`, `worker/index.js`, `src/data/affiliateLinks.json`）は1バイトも変更していない。

## 3. 対象20頁一覧と追加内容

| # | 正規パス (`canonicalPath`) | 言語 | 区分 | 追加要約表（4行） | 追加FAQ統合 | JSON-LD拡張 |
|---:|---|---|---|---|---|---|
| 1 | `/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/` | EN | 必須指定・NVMe計算機 | 256GB実用136GB / 1TB〜4TB安全枠 / USB4 3,100 vs 920 MB/s / 16.21 tok/s実測境界 | +2問（既存単一FAQPageへ統合） | `Speakable` + `Table` + `about` |
| 2 | `/tools/mac-mini-llm-ssd-usb4-transfer-calculator/` | JA | NVMe計算機 | 内蔵256GB枠 / 7B〜70B容量目安 / 10Gbps落ち対策 / RAM常駐境界 | +2問（統合） | `Speakable` + `Table` + `about` |
| 3 | `/en/tools/apple-silicon-llm-calculator/` | EN | VRAM・電力計算機 | 16GB実測12.42 GiB / 24GB・32GB・64GB+推算枠と$599〜$999目安 | +2問（統合） | `Speakable` + `Table` + `about` |
| 4 | `/tools/apple-silicon-llm-calculator/` | JA | VRAM・電力計算機 | 16GB実測12.42 GiB / 24GB・32GB・64GB+推算と94,800〜154,800円目安 | +2問（統合） | `Speakable` + `Table` + `about` |
| 5 | `/en/tools/apple-silicon-llm-speed-kv-calculator/` | EN | 速度・KV計算機 | M4 120 GB/s実測〜M5 Ultra 1,228 GB/s / RTX 5090 1,792 GB/s公称比較 | +2問（統合） | `Speakable` + `Table` + `about` |
| 6 | `/tools/apple-silicon-llm-speed-kv-calculator/` | JA | 速度・KV計算機 | 11チップ帯域幅・稼働電力目安と4K〜128K FP16 KV膨張ルール | +2問（統合） | `Speakable` + `Table` + `about` |
| 7 | `/en/tools/llm-api-vs-mac-mini-breakeven-calculator/` | EN | API損益分岐計算機 | Light $20〜30 / Agent $215 / Heavy $500+ / M5・5090回収月目安 | +2問（統合） | `Speakable` + `Table` + `about` |
| 8 | `/tools/llm-api-vs-mac-mini-breakeven-calculator/` | JA | API損益分岐計算機 | ライト・エージェント常用（5ヶ月回収目安）・ヘビー・上位機回収試算 | +2問（統合） | `Speakable` + `Table` + `about` |
| 9 | `/en/tools/vps-vs-local-mac-cost-calculator/` | EN | VPS TCO計算機 | 2GB Bot / 4GB Web / 16GB LLM（11ヶ月目分岐） / 二層ハイブリッド | +2問（統合） | `Speakable` + `Table` + `about` |
| 10 | `/tools/vps-vs-local-mac-cost-calculator/` | JA | VPS TCO計算機 | 国内VPS 5社2GB〜16GB参考月額と8W/12W/26W Mac電力モデル対照 | +2問（統合） | `Speakable` + `Table` + `about` |
| 11 | `/apple-silicon-llm-matrix/` | JA | 横断比較マトリクス | 16GB実測12.42 GiB〜64GB/128GB+・70.1GB超モデル境界整理 | +2問（統合） | `Speakable` + `Table` + `about` |
| 12 | `/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/` | JA | 主要比較ガイド | Metal上限差・+30,000円分岐式（約9.5ヶ月）・120 GB/s同一帯域 | +2問（統合） | `Speakable` + `Table` + `about` |
| 13 | `/en/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/` | EN | 主要比較ガイド | 12.42 GiB実測 vs ~18.0 GiB推算・+$200差額・30B境界 | +2問（統合） | `Speakable` + `Table` + `about` |
| 14 | `/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/` | JA | 主要比較ガイド | M4 16GB実測 vs M5 Pro/Max/Ultra・RTX 5090（公称帯域・電力・価格目安） | +2問（統合） | `Speakable` + `Table` + `about` |
| 15 | `/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/` | EN | 主要比較ガイド | M4 16GB Measured vs Dec 2026 Official Specs (M5 Series / RTX 5090) | +2問（統合） | `Speakable` + `Table` + `about` |
| 16 | `/articles/japan-vps-5-providers-comparison-bot-llm/` | JA | 主要比較ガイド | KAGOYA/XServer/さくら/ABLENET/ConoHa 2GB〜16GB参考月額・役割分担 | +2問（統合） | `Speakable` + `Table` + `about` |
| 17 | `/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/` | JA | 主要比較ガイド | llama.cpp実測基準（236 MB/16.21 tok/s）vs Ollama・MLX未計測区分 | +2問（統合） | `Speakable` + `Table` + `about` |
| 18 | `/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/` | JA | 一次実測ベンチ | 1K/4K/8K各50回（17.67/16.14/15.11 tok/s）・TTFT・熱警告0件・Swap変化 | +2問（統合） | `Speakable` + `Table` + `about` |
| 19 | `/en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/` | EN | 一次実測ベンチ | 150-Round 1K/4K/8K Measured Decode/TTFT, 0 pmset Warnings, -2,808.74 MB Swap | +2問（統合） | `Speakable` + `Table` + `about` |
| 20 | `/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/` | JA | 一次実測ベンチ | 最適化前後実測（10.30→16.21 tok/s・Dirtyヒープ2,374→236 MB・不採用設定） | +2問（統合） | `Speakable` + `Table` + `about` |

## 4. 検証結果と実測・推算分離の保証

- **数値捏造ゼロ**: 20頁すべての数値は既存コード（`public/data/siliconbench-measured-v1.json`, `src/lib/*.js`, 既存 `.astro` ページ）内から引用し、M4 Mac mini 16GB 一次実測値と未計測世代・公称仕様・参考単価を全エントリで明示分離した。
- **非波及検証**: ビルド済み161 HTML（コンテンツ160頁＋GSC所有権確認HTML 1件）に対し、`PATCHED=20` / `UNTOUCHED=141`、`llmo-brief-card` と `speakable` の対象外漏出 **0件** を確認。
- **品質ゲート全通過**: JSON-LD 全638ブロック `json.loads` エラー **0件**、`seo_audit.py` 違反 **0件**（Sameness最大 `0.6035 < 0.72`）、`build_llms_txt.py --check` 通過、`pytest` 全67件 PASS。
