# SiliconBench 自動生成互換表 112 ページ 静的プレトリアージレポート

> 本レポートは `dist/` のビルド済み全 160 ページを対象に、自動生成された互換表 112 ページ（日 56 + 英 56）の
> 本文文字数・独自データ密度・内部リンク数・兄弟ページ間テンプレート類似度を静的に計測した事前仕分け表です。
> **重要**: 本レポートのみで即時 `noindex` は行わず、`scripts/gsc_audit.py` の URL Inspection（未インデックス滞留）および
> Search Analytics（直近 90 日の表示回数・クリック）結果と突合したうえで 14 日以内に最終判定してください。

## 1. 全体サマリー

| 項目 | 数値 |
| --- | ---: |
| 分析対象（自動生成互換表） | **112 ページ**（JA 56 / EN 56） |
| **Tier P1（最優先 `noindex` / 親ハブ・計算機統合候補）** | **26 ページ** |
| **Tier P2（準優先トリアージ候補：GSC 表示 0 なら統合）** | **66 ページ** |
| **Tier Keep-Watch（維持・内部リンク強化候補）** | **18 ページ** |
| **Tier Protected（実機一次実測ペア・恒久保護）** | **2 ページ** |
| 平均本文文字数（JA / EN） | 5225.1 文字 / 8087.4 文字 |
| 兄弟ページ最大複合類似度（`seo_audit.py` 基準 `< 0.72`） | `0.6035` |

## 2. GSC 結果到着後の 14 日トリアージ判定ルール

1. **Protected（2 ページ）**: M4 Mac mini 16GB 実機一次実測ペア（日・英）。GSC 状態にかかわらず **絶対に `noindex` しない**。
2. **Tier P1 ∩ GSC 未インデックス（`Discovered/Crawled - currently not indexed`）かつ 90 日表示 0**: 最優先で `noindex`＋`sitemap` 除外し、読者導線を親ハブ（`/compatibility/`・`/en/compatibility/`）および速度・KV 計算機へ集約する。
3. **Tier P2 ∩ GSC 未インデックスかつ 90 日表示 0**: P1 整理後に依然として未インデックスのまま滞留する場合、第 2 波として親ハブ統合または `noindex` 対象とする。
4. **Tier Keep-Watch（M4 16GB Metal 実測群・`swap_risk`/`tight_4k` 境界線群・主力記事被リンクあり）**: 購買意思決定に直結するため原則維持し、GSC 8〜20 位クエリが見えたページから優先して実測注記・FAQ を肉付けする。

## 3. 恒久保護ページ（Protected: 2 ページ）

| パス | 言語 | 本文文字数 | 独自 4-gram 率 | 主力48p被リンク | 最大兄弟類似度 | 判定 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/` | JA | 5534 | 9.1% | 1 | 0.5205 | `comfortable` |
| `/en/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/` | EN | 8560 | 20.6% | 1 | 0.5032 | `comfortable` |

## 4. 最優先トリアージ候補（Tier P1: 上位 20 件 / 全 26 件）

| 順位 | パス | スコア | 区分 | 判定 | 文字数 | 独自4g率 | 主力被リンク | 最大類似度 | 主な理由 |
| ---: | --- | ---: | --- | --- | ---: | ---: | ---: | ---: | --- |
| 1 | `/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` | 81.8 | `formula_only` | `oom_vps` | 5543 | 1.5% | 1 | 0.6035 | 極端容量超過(未実測機×大型モデル) |
| 2 | `/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` | 81.7 | `formula_only` | `oom_vps` | 5561 | 1.8% | 1 | 0.6035 | 極端容量超過(未実測機×大型モデル) |
| 3 | `/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` | 81.4 | `formula_only` | `oom_vps` | 5616 | 2.0% | 1 | 0.6007 | 極端容量超過(未実測機×大型モデル) |
| 4 | `/compatibility/m4-32gb-llama-33-70b-q4-k-m/` | 81.3 | `formula_only` | `oom_vps` | 5490 | 2.7% | 1 | 0.6007 | 極端容量超過(未実測機×大型モデル) |
| 5 | `/en/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` | 79.9 | `formula_only` | `oom_vps` | 8353 | 7.3% | 1 | 0.5931 | 極端容量超過(未実測機×大型モデル) |
| 6 | `/en/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` | 79.8 | `formula_only` | `oom_vps` | 8384 | 7.7% | 1 | 0.5931 | 極端容量超過(未実測機×大型モデル) |
| 7 | `/en/compatibility/m4-32gb-llama-33-70b-q4-k-m/` | 79.5 | `formula_only` | `oom_vps` | 8301 | 7.5% | 1 | 0.5899 | 極端容量超過(未実測機×大型モデル) |
| 8 | `/en/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` | 79.4 | `formula_only` | `oom_vps` | 8415 | 7.9% | 1 | 0.5899 | 極端容量超過(未実測機×大型モデル) |
| 9 | `/compatibility/m4-24gb-deepseek-r1-32b-q8-0/` | 79.0 | `formula_only` | `oom_vps` | 5471 | 1.3% | 1 | 0.5765 | 極端容量超過(未実測機×大型モデル) |
| 10 | `/compatibility/m4-24gb-llama-33-70b-q4-k-m/` | 78.6 | `formula_only` | `oom_vps` | 5509 | 2.2% | 1 | 0.5743 | 極端容量超過(未実測機×大型モデル) |
| 11 | `/en/compatibility/m4-24gb-deepseek-r1-32b-q8-0/` | 78.1 | `formula_only` | `oom_vps` | 8138 | 6.4% | 1 | 0.5751 | 極端容量超過(未実測機×大型モデル) |
| 12 | `/compatibility/m4-max-128gb-qwen25-14b-q4-k-m/` | 78.0 | `formula_only` | `comfortable` | 5121 | 1.6% | 1 | 0.5678 | 極端オーバースペック(128GB機×小中型モデル) |
| 13 | `/compatibility/m4-max-64gb-qwen25-7b-q4-k-m/` | 77.4 | `formula_only` | `comfortable` | 5166 | 2.2% | 1 | 0.5629 | オーバースペック(64GB機×7Bモデル) |
| 14 | `/en/compatibility/m4-max-128gb-qwen25-14b-q4-k-m/` | 77.2 | `formula_only` | `comfortable` | 8074 | 7.0% | 1 | 0.5673 | 極端オーバースペック(128GB機×小中型モデル) |
| 15 | `/en/compatibility/m4-24gb-llama-33-70b-q4-k-m/` | 77.1 | `formula_only` | `oom_vps` | 8279 | 8.7% | 1 | 0.5687 | 極端容量超過(未実測機×大型モデル) |
| 16 | `/en/compatibility/m4-max-128gb-deepseek-r1-14b-q4-k-m/` | 77.1 | `formula_only` | `comfortable` | 7933 | 6.9% | 1 | 0.5659 | 極端オーバースペック(128GB機×小中型モデル) |
| 17 | `/compatibility/m4-max-128gb-bonsai-25-27b-q2-0-mtp/` | 76.5 | `formula_only` | `comfortable` | 5296 | 1.9% | 1 | 0.5536 | 極端オーバースペック(128GB機×小中型モデル) |
| 18 | `/compatibility/m4-max-128gb-deepseek-r1-14b-q4-k-m/` | 76.5 | `formula_only` | `comfortable` | 5122 | 2.0% | 1 | 0.5535 | 極端オーバースペック(128GB機×小中型モデル) |
| 19 | `/compatibility/m4-max-128gb-qwen25-7b-q4-k-m/` | 75.7 | `formula_only` | `comfortable` | 5129 | 2.0% | 1 | 0.5459 | 極端オーバースペック(128GB機×小中型モデル) |
| 20 | `/en/compatibility/m4-max-128gb-bonsai-25-27b-q2-0-mtp/` | 75.2 | `formula_only` | `comfortable` | 8505 | 7.2% | 1 | 0.5484 | 極端オーバースペック(128GB機×小中型モデル) |

## 5. 全 112 ページ静的プレトリアージ一覧（優先度順）

| # | Tier | スコア | パス | 区分 | 判定 | 文字数 | 独自4g率 | 数値密度/1k | 主力被リンク | 全被リンク | 発リンク | 最大兄弟類似度 | 最近傍兄弟 |
| ---: | --- | ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | **P1** | 81.8 | `/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` | `formula_only` | `oom_vps` | 5543 | 1.5% | 11.0 | 1 | 10 | 25 | 0.6035 | `/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` |
| 2 | **P1** | 81.7 | `/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` | `formula_only` | `oom_vps` | 5561 | 1.8% | 11.3 | 1 | 10 | 25 | 0.6035 | `/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` |
| 3 | **P1** | 81.4 | `/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` | `formula_only` | `oom_vps` | 5616 | 2.0% | 10.7 | 1 | 10 | 26 | 0.6007 | `/compatibility/m4-32gb-llama-33-70b-q4-k-m/` |
| 4 | **P1** | 81.3 | `/compatibility/m4-32gb-llama-33-70b-q4-k-m/` | `formula_only` | `oom_vps` | 5490 | 2.7% | 10.8 | 1 | 10 | 26 | 0.6007 | `/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` |
| 5 | **P1** | 79.9 | `/en/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` | `formula_only` | `oom_vps` | 8353 | 7.3% | 6.7 | 1 | 10 | 25 | 0.5931 | `/en/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` |
| 6 | **P1** | 79.8 | `/en/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` | `formula_only` | `oom_vps` | 8384 | 7.7% | 6.7 | 1 | 10 | 25 | 0.5931 | `/en/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` |
| 7 | **P1** | 79.5 | `/en/compatibility/m4-32gb-llama-33-70b-q4-k-m/` | `formula_only` | `oom_vps` | 8301 | 7.5% | 6.8 | 1 | 10 | 26 | 0.5899 | `/en/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` |
| 8 | **P1** | 79.4 | `/en/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` | `formula_only` | `oom_vps` | 8415 | 7.9% | 6.5 | 1 | 10 | 26 | 0.5899 | `/en/compatibility/m4-32gb-llama-33-70b-q4-k-m/` |
| 9 | **P1** | 79.0 | `/compatibility/m4-24gb-deepseek-r1-32b-q8-0/` | `formula_only` | `oom_vps` | 5471 | 1.3% | 10.8 | 1 | 10 | 25 | 0.5765 | `/compatibility/m4-pro-24gb-deepseek-r1-32b-q8-0/` |
| 10 | **P1** | 78.6 | `/compatibility/m4-24gb-llama-33-70b-q4-k-m/` | `formula_only` | `oom_vps` | 5509 | 2.2% | 10.3 | 1 | 10 | 26 | 0.5743 | `/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` |
| 11 | **P1** | 78.1 | `/en/compatibility/m4-24gb-deepseek-r1-32b-q8-0/` | `formula_only` | `oom_vps` | 8138 | 6.4% | 6.8 | 1 | 10 | 25 | 0.5751 | `/en/compatibility/m4-16gb-deepseek-r1-32b-q8-0/` |
| 12 | **P1** | 78.0 | `/compatibility/m4-max-128gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 5121 | 1.6% | 10.9 | 1 | 10 | 23 | 0.5678 | `/compatibility/m4-max-64gb-qwen25-14b-q4-k-m/` |
| 13 | **P1** | 77.4 | `/compatibility/m4-max-64gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 5166 | 2.2% | 11.0 | 1 | 10 | 24 | 0.5629 | `/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` |
| 14 | **P1** | 77.2 | `/en/compatibility/m4-max-128gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 8074 | 7.0% | 6.6 | 1 | 10 | 23 | 0.5673 | `/en/compatibility/m4-max-64gb-qwen25-14b-q4-k-m/` |
| 15 | **P1** | 77.1 | `/en/compatibility/m4-24gb-llama-33-70b-q4-k-m/` | `formula_only` | `oom_vps` | 8279 | 8.7% | 6.6 | 1 | 10 | 26 | 0.5687 | `/en/compatibility/m4-32gb-llama-33-70b-q4-k-m/` |
| 16 | **P1** | 77.1 | `/en/compatibility/m4-max-128gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 7933 | 6.9% | 6.3 | 1 | 10 | 23 | 0.5659 | `/en/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` |
| 17 | **P1** | 76.5 | `/compatibility/m4-max-128gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 5296 | 1.9% | 10.8 | 1 | 11 | 24 | 0.5536 | `/compatibility/m4-pro-48gb-bonsai-25-27b-q2-0-mtp/` |
| 18 | **P1** | 76.5 | `/compatibility/m4-max-128gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 5122 | 2.0% | 10.7 | 1 | 10 | 23 | 0.5535 | `/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` |
| 19 | **P1** | 75.7 | `/compatibility/m4-max-128gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 5129 | 2.0% | 10.9 | 1 | 10 | 23 | 0.5459 | `/compatibility/m4-max-64gb-qwen25-7b-q4-k-m/` |
| 20 | **P1** | 75.2 | `/en/compatibility/m4-max-128gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 8505 | 7.2% | 6.0 | 1 | 11 | 24 | 0.5484 | `/en/compatibility/m4-max-64gb-bonsai-25-27b-q2-0-mtp/` |
| 21 | **P1** | 74.7 | `/en/compatibility/m4-max-64gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 7957 | 8.0% | 6.7 | 1 | 10 | 24 | 0.5445 | `/en/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` |
| 22 | **P1** | 74.6 | `/en/compatibility/m4-max-128gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 7996 | 7.4% | 6.6 | 1 | 10 | 23 | 0.5430 | `/en/compatibility/m4-max-64gb-qwen25-7b-q4-k-m/` |
| 23 | **P1** | 68.5 | `/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/` | `formula_only` | `comfortable` | 7807 | 5.7% | 7.4 | 1 | 8 | 26 | 0.5969 | `/en/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` |
| 24 | **P1** | 68.4 | `/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 5066 | 1.6% | 11.2 | 1 | 15 | 23 | 0.5907 | `/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 25 | **P1** | 68.3 | `/en/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 7923 | 7.0% | 6.3 | 1 | 15 | 23 | 0.5969 | `/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/` |
| 26 | **P1** | 68.3 | `/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` | `formula_only` | `comfortable` | 5226 | 2.5% | 11.7 | 1 | 8 | 25 | 0.5907 | `/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` |
| 27 | **P2** | 67.5 | `/en/compatibility/m4-max-128gb-qwen25-32b-q4-k-m/` | `formula_only` | `comfortable` | 7959 | 5.8% | 7.0 | 1 | 5 | 25 | 0.5875 | `/en/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` |
| 28 | **P2** | 67.5 | `/compatibility/m4-max-64gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 5291 | 1.7% | 11.3 | 1 | 11 | 25 | 0.5817 | `/compatibility/m4-pro-48gb-bonsai-25-27b-q2-0-mtp/` |
| 29 | **P2** | 67.5 | `/compatibility/m4-pro-48gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 5166 | 1.5% | 10.8 | 1 | 14 | 25 | 0.5817 | `/compatibility/m4-max-64gb-bonsai-25-27b-q2-0-mtp/` |
| 30 | **P2** | 67.4 | `/en/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 7917 | 6.2% | 6.4 | 1 | 13 | 24 | 0.5875 | `/en/compatibility/m4-max-128gb-qwen25-32b-q4-k-m/` |
| 31 | **P2** | 67.3 | `/en/compatibility/m4-24gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 7921 | 6.6% | 6.4 | 1 | 15 | 23 | 0.5871 | `/en/compatibility/m4-max-64gb-deepseek-r1-32b-q8-0/` |
| 32 | **P2** | 67.3 | `/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 5035 | 1.8% | 10.9 | 1 | 15 | 23 | 0.5806 | `/compatibility/m4-pro-24gb-deepseek-r1-14b-q4-k-m/` |
| 33 | **P2** | 67.3 | `/compatibility/m4-pro-24gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 5132 | 1.9% | 11.1 | 1 | 15 | 23 | 0.5806 | `/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` |
| 34 | **P2** | 67.2 | `/en/compatibility/m4-max-64gb-deepseek-r1-32b-q8-0/` | `formula_only` | `comfortable` | 7961 | 7.4% | 7.2 | 1 | 5 | 26 | 0.5871 | `/en/compatibility/m4-24gb-qwen25-14b-q4-k-m/` |
| 35 | **P2** | 67.2 | `/en/compatibility/m4-max-64gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 8271 | 6.0% | 6.5 | 1 | 11 | 25 | 0.5853 | `/en/compatibility/m4-pro-48gb-bonsai-25-27b-q2-0-mtp/` |
| 36 | **P2** | 67.1 | `/en/compatibility/m4-pro-48gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 8493 | 7.3% | 6.0 | 1 | 14 | 25 | 0.5853 | `/en/compatibility/m4-max-64gb-bonsai-25-27b-q2-0-mtp/` |
| 37 | **P2** | 67.1 | `/compatibility/m4-24gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 5213 | 1.6% | 10.4 | 1 | 16 | 24 | 0.5777 | `/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 38 | **P2** | 67.0 | `/compatibility/m4-32gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 5067 | 1.6% | 11.1 | 1 | 15 | 23 | 0.5775 | `/compatibility/m4-24gb-qwen25-7b-q4-k-m/` |
| 39 | **P2** | 67.0 | `/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 5050 | 2.0% | 10.9 | 1 | 13 | 24 | 0.5772 | `/compatibility/m4-pro-24gb-qwen25-7b-q4-k-m/` |
| 40 | **P2** | 66.9 | `/compatibility/m4-24gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 4981 | 2.3% | 10.6 | 1 | 15 | 23 | 0.5775 | `/compatibility/m4-32gb-qwen25-7b-q4-k-m/` |
| 41 | **P2** | 66.9 | `/compatibility/m4-pro-24gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 5121 | 2.0% | 10.9 | 1 | 15 | 23 | 0.5772 | `/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` |
| 42 | **P2** | 66.9 | `/compatibility/m4-max-64gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 5171 | 1.7% | 11.0 | 1 | 10 | 24 | 0.5760 | `/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` |
| 43 | **P2** | 66.9 | `/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 5027 | 1.4% | 10.9 | 1 | 13 | 24 | 0.5760 | `/compatibility/m4-max-64gb-deepseek-r1-14b-q4-k-m/` |
| 44 | **P2** | 66.9 | `/compatibility/m4-32gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 5249 | 1.6% | 10.9 | 1 | 16 | 24 | 0.5758 | `/compatibility/m4-pro-24gb-bonsai-25-27b-q2-0-mtp/` |
| 45 | **P2** | 66.9 | `/compatibility/m4-max-128gb-qwen25-32b-q4-k-m/` | `formula_only` | `comfortable` | 5198 | 1.2% | 12.1 | 1 | 5 | 25 | 0.5756 | `/compatibility/m4-max-64gb-qwen25-32b-q4-k-m/` |
| 46 | **P2** | 66.8 | `/compatibility/m4-pro-24gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 5364 | 2.0% | 10.6 | 1 | 16 | 24 | 0.5758 | `/compatibility/m4-32gb-bonsai-25-27b-q2-0-mtp/` |
| 47 | **P2** | 66.8 | `/compatibility/m4-max-64gb-qwen25-32b-q4-k-m/` | `formula_only` | `comfortable` | 5207 | 2.0% | 12.1 | 1 | 5 | 26 | 0.5756 | `/compatibility/m4-max-128gb-qwen25-32b-q4-k-m/` |
| 48 | **P2** | 66.7 | `/en/compatibility/m4-max-128gb-llama-33-70b-q4-k-m/` | `formula_only` | `comfortable` | 8074 | 6.5% | 6.8 | 1 | 5 | 25 | 0.5811 | `/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/` |
| 49 | **P2** | 66.4 | `/en/compatibility/m4-32gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 7784 | 5.6% | 6.8 | 1 | 15 | 23 | 0.5771 | `/en/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` |
| 50 | **P2** | 66.3 | `/en/compatibility/m4-max-64gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 8039 | 8.5% | 6.5 | 1 | 10 | 24 | 0.5793 | `/en/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` |
| 51 | **P2** | 66.3 | `/en/compatibility/m4-pro-48gb-gemma-3-27b-q4-k-m/` | `formula_only` | `comfortable` | 7965 | 7.0% | 6.8 | 1 | 11 | 25 | 0.5772 | `/en/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 52 | **P2** | 66.2 | `/en/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 7891 | 6.5% | 6.6 | 1 | 13 | 24 | 0.5759 | `/en/compatibility/m4-pro-24gb-qwen25-7b-q4-k-m/` |
| 53 | **P2** | 66.2 | `/compatibility/m4-max-128gb-deepseek-r1-32b-q8-0/` | `formula_only` | `comfortable` | 5300 | 3.0% | 11.5 | 1 | 5 | 25 | 0.5710 | `/compatibility/m4-max-64gb-deepseek-r1-32b-q8-0/` |
| 54 | **P2** | 66.2 | `/compatibility/m4-max-64gb-deepseek-r1-32b-q8-0/` | `formula_only` | `comfortable` | 5238 | 2.7% | 11.8 | 1 | 5 | 26 | 0.5710 | `/compatibility/m4-max-128gb-deepseek-r1-32b-q8-0/` |
| 55 | **P2** | 66.1 | `/en/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` | `formula_only` | `comfortable` | 8025 | 7.8% | 6.8 | 1 | 8 | 25 | 0.5772 | `/en/compatibility/m4-pro-48gb-gemma-3-27b-q4-k-m/` |
| 56 | **P2** | 66.1 | `/compatibility/m4-pro-48gb-gemma-3-27b-q4-k-m/` | `formula_only` | `comfortable` | 5097 | 2.0% | 11.6 | 1 | 11 | 25 | 0.5694 | `/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 57 | **P2** | 66.0 | `/compatibility/m4-max-64gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 4997 | 1.8% | 11.4 | 1 | 10 | 24 | 0.5678 | `/compatibility/m4-max-128gb-qwen25-14b-q4-k-m/` |
| 58 | **P2** | 65.9 | `/en/compatibility/m4-pro-24gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 8046 | 8.6% | 6.3 | 1 | 15 | 23 | 0.5759 | `/en/compatibility/m4-pro-48gb-qwen25-7b-q4-k-m/` |
| 59 | **P2** | 65.9 | `/en/compatibility/m4-pro-24gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 8403 | 7.2% | 5.8 | 1 | 16 | 24 | 0.5740 | `/en/compatibility/m4-32gb-bonsai-25-27b-q2-0-mtp/` |
| 60 | **P2** | 65.8 | `/en/compatibility/m4-32gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 8444 | 8.1% | 6.0 | 1 | 16 | 24 | 0.5740 | `/en/compatibility/m4-pro-24gb-bonsai-25-27b-q2-0-mtp/` |
| 61 | **P2** | 65.8 | `/compatibility/m4-pro-48gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 5072 | 2.4% | 10.8 | 1 | 13 | 24 | 0.5663 | `/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` |
| 62 | **P2** | 65.6 | `/en/compatibility/m4-24gb-qwen25-7b-q4-k-m/` | `formula_only` | `comfortable` | 7875 | 8.0% | 6.5 | 1 | 15 | 23 | 0.5726 | `/en/compatibility/m4-32gb-qwen25-7b-q4-k-m/` |
| 63 | **P2** | 65.4 | `/en/compatibility/m4-pro-24gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 7924 | 7.5% | 6.3 | 1 | 15 | 23 | 0.5700 | `/en/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` |
| 64 | **P2** | 65.4 | `/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/` | `formula_only` | `comfortable` | 5128 | 1.6% | 12.1 | 1 | 8 | 26 | 0.5614 | `/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` |
| 65 | **P2** | 65.3 | `/en/compatibility/m4-max-64gb-qwen25-32b-q4-k-m/` | `formula_only` | `comfortable` | 7993 | 7.7% | 7.1 | 1 | 5 | 26 | 0.5686 | `/en/compatibility/m4-max-128gb-qwen25-32b-q4-k-m/` |
| 66 | **P2** | 65.3 | `/compatibility/m4-32gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 5065 | 2.1% | 10.9 | 1 | 15 | 23 | 0.5619 | `/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` |
| 67 | **P2** | 65.3 | `/compatibility/m4-max-128gb-llama-33-70b-q4-k-m/` | `formula_only` | `comfortable` | 5204 | 1.7% | 11.3 | 1 | 5 | 25 | 0.5606 | `/compatibility/m4-32gb-deepseek-r1-14b-q4-k-m/` |
| 68 | **P2** | 65.2 | `/en/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 8011 | 7.0% | 6.5 | 1 | 15 | 23 | 0.5676 | `/en/compatibility/m4-pro-48gb-qwen25-14b-q4-k-m/` |
| 69 | **P2** | 65.2 | `/en/compatibility/m4-max-64gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 8006 | 6.8% | 6.7 | 1 | 10 | 24 | 0.5673 | `/en/compatibility/m4-max-128gb-qwen25-14b-q4-k-m/` |
| 70 | **P2** | 65.1 | `/en/compatibility/m4-24gb-bonsai-25-27b-q2-0-mtp/` | `formula_only` | `comfortable` | 8216 | 6.7% | 6.0 | 1 | 16 | 24 | 0.5656 | `/en/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 71 | **P2** | 64.9 | `/en/compatibility/m4-pro-48gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 8140 | 9.6% | 6.5 | 1 | 13 | 24 | 0.5676 | `/en/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` |
| 72 | **P2** | 64.8 | `/compatibility/m4-24gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 5066 | 2.2% | 10.5 | 1 | 15 | 23 | 0.5570 | `/compatibility/m4-32gb-qwen25-14b-q4-k-m/` |
| 73 | **P2** | 64.6 | `/en/compatibility/m4-max-128gb-deepseek-r1-32b-q8-0/` | `formula_only` | `comfortable` | 8119 | 9.0% | 6.9 | 1 | 5 | 25 | 0.5639 | `/en/compatibility/m4-max-64gb-deepseek-r1-32b-q8-0/` |
| 74 | **P2** | 64.4 | `/compatibility/m4-24gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 5096 | 2.5% | 10.4 | 1 | 15 | 23 | 0.5530 | `/compatibility/m4-pro-24gb-deepseek-r1-14b-q4-k-m/` |
| 75 | **P2** | 63.6 | `/compatibility/m4-max-64gb-llama-33-70b-q4-k-m/` | `formula_only` | `comfortable` | 5128 | 1.6% | 11.5 | 1 | 9 | 26 | 0.5450 | `/compatibility/m4-max-128gb-llama-33-70b-q4-k-m/` |
| 76 | **P2** | 63.4 | `/en/compatibility/m4-32gb-qwen25-14b-q4-k-m/` | `formula_only` | `comfortable` | 7972 | 7.5% | 6.5 | 1 | 15 | 23 | 0.5503 | `/en/compatibility/m4-pro-24gb-qwen25-14b-q4-k-m/` |
| 77 | **P2** | 63.2 | `/en/compatibility/m4-max-64gb-llama-33-70b-q4-k-m/` | `formula_only` | `comfortable` | 7950 | 6.6% | 7.0 | 1 | 9 | 26 | 0.5476 | `/en/compatibility/m4-24gb-deepseek-r1-14b-q4-k-m/` |
| 78 | **P2** | 63.2 | `/compatibility/m4-max-128gb-gemma-3-27b-q4-k-m/` | `formula_only` | `comfortable` | 5060 | 1.5% | 11.9 | 1 | 8 | 24 | 0.5407 | `/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 79 | **P2** | 63.0 | `/en/compatibility/m4-24gb-deepseek-r1-14b-q4-k-m/` | `formula_only` | `comfortable` | 7940 | 7.9% | 6.2 | 1 | 15 | 23 | 0.5474 | `/en/compatibility/m4-pro-48gb-deepseek-r1-14b-q4-k-m/` |
| 80 | **P2** | 61.0 | `/en/compatibility/m4-max-128gb-gemma-3-27b-q4-k-m/` | `formula_only` | `comfortable` | 8132 | 8.6% | 6.6 | 1 | 8 | 24 | 0.5288 | `/en/compatibility/m4-max-64gb-gemma-3-27b-q4-k-m/` |
| 81 | **P2** | 57.5 | `/en/compatibility/m4-24gb-gemma-3-27b-q4-k-m/` | `formula_only` | `tight_4k` | 7806 | 7.7% | 6.7 | 1 | 13 | 24 | 0.5710 | `/en/compatibility/m4-32gb-gemma-3-27b-q4-k-m/` |
| 82 | **P2** | 57.5 | `/en/compatibility/m4-32gb-gemma-3-27b-q4-k-m/` | `formula_only` | `tight_4k` | 7889 | 7.5% | 6.7 | 1 | 13 | 24 | 0.5710 | `/en/compatibility/m4-24gb-gemma-3-27b-q4-k-m/` |
| 83 | **P2** | 57.2 | `/compatibility/m4-24gb-gemma-3-27b-q4-k-m/` | `formula_only` | `tight_4k` | 5027 | 2.0% | 10.9 | 1 | 13 | 24 | 0.5602 | `/compatibility/m4-32gb-gemma-3-27b-q4-k-m/` |
| 84 | **P2** | 57.2 | `/compatibility/m4-32gb-gemma-3-27b-q4-k-m/` | `formula_only` | `tight_4k` | 5093 | 1.8% | 11.2 | 1 | 13 | 24 | 0.5602 | `/compatibility/m4-24gb-gemma-3-27b-q4-k-m/` |
| 85 | **P2** | 57.1 | `/compatibility/m4-24gb-qwen25-32b-q4-k-m/` | `formula_only` | `swap_risk` | 5246 | 1.9% | 11.2 | 1 | 10 | 25 | 0.5590 | `/compatibility/m4-pro-24gb-qwen25-32b-q4-k-m/` |
| 86 | **P2** | 57.1 | `/compatibility/m4-pro-24gb-qwen25-32b-q4-k-m/` | `formula_only` | `swap_risk` | 5175 | 1.9% | 12.0 | 1 | 10 | 25 | 0.5590 | `/compatibility/m4-24gb-qwen25-32b-q4-k-m/` |
| 87 | **P2** | 55.7 | `/compatibility/m4-pro-24gb-gemma-3-27b-q4-k-m/` | `formula_only` | `tight_4k` | 5160 | 2.9% | 11.1 | 1 | 13 | 24 | 0.5469 | `/compatibility/m4-32gb-gemma-3-27b-q4-k-m/` |
| 88 | **P2** | 55.2 | `/compatibility/m4-pro-48gb-deepseek-r1-32b-q8-0/` | `formula_only` | `tight_4k` | 5121 | 2.2% | 11.7 | 1 | 8 | 26 | 0.5411 | `/compatibility/m4-16gb-qwen25-14b-q4-k-m/` |
| 89 | **P2** | 54.7 | `/en/compatibility/m4-pro-48gb-deepseek-r1-32b-q8-0/` | `formula_only` | `tight_4k` | 7894 | 8.1% | 7.0 | 1 | 8 | 26 | 0.5442 | `/en/compatibility/m4-16gb-qwen25-14b-q4-k-m/` |
| 90 | **P2** | 54.5 | `/en/compatibility/m4-pro-24gb-gemma-3-27b-q4-k-m/` | `formula_only` | `tight_4k` | 7876 | 7.7% | 6.6 | 1 | 13 | 24 | 0.5416 | `/en/compatibility/m4-24gb-gemma-3-27b-q4-k-m/` |
| 91 | **P2** | 54.5 | `/en/compatibility/m4-24gb-qwen25-32b-q4-k-m/` | `formula_only` | `swap_risk` | 7848 | 7.0% | 7.0 | 1 | 10 | 25 | 0.5413 | `/en/compatibility/m4-pro-24gb-qwen25-32b-q4-k-m/` |
| 92 | **P2** | 54.4 | `/en/compatibility/m4-pro-24gb-qwen25-32b-q4-k-m/` | `formula_only` | `swap_risk` | 8032 | 7.8% | 7.0 | 1 | 10 | 25 | 0.5413 | `/en/compatibility/m4-24gb-qwen25-32b-q4-k-m/` |
| 93 | **Keep-Watch** | 53.6 | `/compatibility/m4-32gb-qwen25-32b-q4-k-m/` | `formula_only` | `tight_4k` | 5206 | 2.7% | 11.7 | 1 | 10 | 25 | 0.5264 | `/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/` |
| 94 | **Keep-Watch** | 52.8 | `/en/compatibility/m4-32gb-qwen25-32b-q4-k-m/` | `formula_only` | `tight_4k` | 7949 | 8.9% | 7.0 | 1 | 10 | 25 | 0.5274 | `/en/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/` |
| 95 | **Keep-Watch** | 51.6 | `/compatibility/m4-pro-48gb-llama-33-70b-q4-k-m/` | `formula_only` | `swap_risk` | 5153 | 1.8% | 11.3 | 1 | 8 | 26 | 0.5060 | `/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/` |
| 96 | **Keep-Watch** | 48.3 | `/compatibility/m4-16gb-gemma-3-27b-q4-k-m/` | `metal_limit_measured` | `oom_vps` | 5516 | 1.5% | 9.6 | 1 | 13 | 24 | 0.5900 | `/compatibility/m4-32gb-deepseek-r1-32b-q8-0/` |
| 97 | **Keep-Watch** | 47.9 | `/en/compatibility/m4-pro-48gb-llama-33-70b-q4-k-m/` | `formula_only` | `swap_risk` | 8155 | 7.8% | 6.7 | 1 | 8 | 26 | 0.4786 | `/en/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/` |
| 98 | **Keep-Watch** | 46.9 | `/compatibility/m4-16gb-deepseek-r1-32b-q8-0/` | `metal_limit_measured` | `oom_vps` | 5539 | 1.6% | 10.1 | 1 | 10 | 25 | 0.5765 | `/compatibility/m4-24gb-deepseek-r1-32b-q8-0/` |
| 99 | **Keep-Watch** | 46.3 | `/en/compatibility/m4-16gb-qwen25-32b-q4-k-m/` | `metal_limit_measured` | `oom_vps` | 8216 | 8.2% | 6.6 | 1 | 10 | 25 | 0.5790 | `/en/compatibility/m4-32gb-llama-33-70b-q4-k-m/` |
| 100 | **Keep-Watch** | 45.9 | `/en/compatibility/m4-16gb-deepseek-r1-32b-q8-0/` | `metal_limit_measured` | `oom_vps` | 8418 | 7.8% | 6.4 | 1 | 10 | 25 | 0.5751 | `/en/compatibility/m4-24gb-deepseek-r1-32b-q8-0/` |
| 101 | **Keep-Watch** | 45.9 | `/compatibility/m4-16gb-qwen25-32b-q4-k-m/` | `metal_limit_measured` | `oom_vps` | 5560 | 2.7% | 10.1 | 1 | 10 | 25 | 0.5683 | `/compatibility/m4-32gb-llama-33-70b-q4-k-m/` |
| 102 | **Keep-Watch** | 44.9 | `/compatibility/m4-16gb-llama-33-70b-q4-k-m/` | `metal_limit_measured` | `oom_vps` | 5611 | 2.0% | 9.6 | 1 | 10 | 26 | 0.5574 | `/compatibility/m4-pro-24gb-llama-33-70b-q4-k-m/` |
| 103 | **Keep-Watch** | 44.2 | `/en/compatibility/m4-16gb-qwen25-7b-q4-k-m/` | `metal_limit_measured` | `comfortable` | 8034 | 7.5% | 6.2 | 1 | 15 | 23 | 0.5579 | `/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/` |
| 104 | **Keep-Watch** | 42.4 | `/en/compatibility/m4-16gb-llama-33-70b-q4-k-m/` | `metal_limit_measured` | `oom_vps` | 8389 | 7.7% | 6.4 | 1 | 10 | 26 | 0.5411 | `/en/compatibility/m4-24gb-llama-33-70b-q4-k-m/` |
| 105 | **Keep-Watch** | 42.4 | `/en/compatibility/m4-16gb-gemma-3-27b-q4-k-m/` | `metal_limit_measured` | `oom_vps` | 8255 | 6.2% | 6.1 | 1 | 13 | 24 | 0.5395 | `/en/compatibility/m4-16gb-deepseek-r1-32b-q8-0/` |
| 106 | **Keep-Watch** | 42.4 | `/compatibility/m4-16gb-qwen25-7b-q4-k-m/` | `metal_limit_measured` | `comfortable` | 5309 | 2.9% | 9.4 | 1 | 15 | 23 | 0.5348 | `/compatibility/m4-max-128gb-qwen25-7b-q4-k-m/` |
| 107 | **Keep-Watch** | 35.2 | `/compatibility/m4-16gb-qwen25-14b-q4-k-m/` | `metal_limit_measured` | `tight_4k` | 5128 | 2.0% | 9.6 | 1 | 15 | 23 | 0.5411 | `/compatibility/m4-pro-48gb-deepseek-r1-32b-q8-0/` |
| 108 | **Keep-Watch** | 34.8 | `/en/compatibility/m4-16gb-qwen25-14b-q4-k-m/` | `metal_limit_measured` | `tight_4k` | 8046 | 7.4% | 6.1 | 1 | 15 | 23 | 0.5442 | `/en/compatibility/m4-pro-48gb-deepseek-r1-32b-q8-0/` |
| 109 | **Keep-Watch** | 32.5 | `/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/` | `metal_limit_measured` | `tight_4k` | 5186 | 2.5% | 9.6 | 1 | 15 | 23 | 0.5160 | `/compatibility/m4-32gb-qwen25-32b-q4-k-m/` |
| 110 | **Keep-Watch** | 31.7 | `/en/compatibility/m4-16gb-deepseek-r1-14b-q4-k-m/` | `metal_limit_measured` | `tight_4k` | 7994 | 8.8% | 6.1 | 1 | 15 | 23 | 0.5170 | `/en/compatibility/m4-32gb-qwen25-32b-q4-k-m/` |
| 111 | **Protected** | 0.0 | `/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/` | `full_measured` | `comfortable` | 5534 | 9.1% | 10.3 | 1 | 16 | 24 | 0.5205 | `/compatibility/m4-max-128gb-bonsai-25-27b-q2-0-mtp/` |
| 112 | **Protected** | 0.0 | `/en/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/` | `full_measured` | `comfortable` | 8560 | 20.6% | 6.1 | 1 | 16 | 24 | 0.5032 | `/en/compatibility/m4-max-128gb-bonsai-25-27b-q2-0-mtp/` |
