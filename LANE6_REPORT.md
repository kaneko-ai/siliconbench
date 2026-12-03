# Lane 6 完了レポート（2026年12月最新ハード M5世代/RTX 5090 ＆ Looped Transformer / Yasakani 検証パック）

- **完了日時 (JST)**: `2026-12-03 02:56 JST`
- **対象リポジトリ / ブランチ**:
  - Web本体ワークツリー: `wt-sb-m5-looped`（ブランチ `feat/lane6-m5-looped`）
  - 外部配信パック: `siliconbench-syndication`（ブランチ `main`）

---

## 1. 実装・追加成果物一覧

### 1.1 SiliconBench Web本体（`wt-sb-m5-looped`）

1. **高インテント新規比較記事 2テーマ × 日英（計 4 ページ）**
   - **テーマA（ハード購買・乗り換え判断ガイド）**
     - 日本語: `src/pages/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide.astro`（`/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/`）
     - 英語: `src/pages/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide.astro`（`/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/`）
     - 構成: 冒頭 AI検索引用向け 1文完結結論サマリー、M4 16GB 実測値 vs M5 Pro / M5 Max / M5 Ultra / RTX 5090 公式仕様比較表、予算・帯域・電気代・同時利用人数の 4軸分岐表、M5 Max 36GB vs M5 Pro 64GB の価格/帯域逆転解説、API損益分岐計算機プリセット直リンク（`?mac=m5-pro-64`, `?mac=m5-max-36`, `?mac=rtx-5090`）ほか内部リンク 7本、`/go/` 経由 `<AffiliateBox>`、`TechArticle` + `FAQPage` JSON-LD、相互 `hreflang`。
   - **テーマB（Looped Transformer ＆ 国産 RTX 5090 エンジン Yasakani 検証）**
     - 日本語: `src/pages/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide.astro`（`/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/`）
     - 英語: `src/pages/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide.astro`（`/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/`）
     - 構成: 冒頭 AI検索引用向け 1文完結結論サマリー、Inkling 2 Mini（26.4B MoE / 中間12層3回ループ / 約20GB）・Qwen 3.8 Flash Next Looped（132MB BF16 アダプタ誤解整理）・DeepSeek V4.1 Flash（552B MoE / CED）・国産エンジン YASAKANI（RTX 5090 + Qwen3.8-27B 専用 / 公開値最大 1,260 tok/s）・M4 16GB 実測値の比較表、壁時計時間式 `Total_Time = (T_think + T_out) / V_decode`、文脈内リンク 5本、`/go/` 経由 `<AffiliateBox>`、`TechArticle` + `FAQPage` JSON-LD、相互 `hreflang`。

2. **既存計算機データ拡張**
   - `src/lib/apiVsMac.js`: `MAC_CONFIGS`（全8種）へ `m5-pro-64`（¥479,800 / $2,499 / 307 GB/s / 55W・7W）、`m5-max-36`（¥419,800 / $2,499 / 614 GB/s / 85W・12W）、`m5-ultra-96`（¥949,800 / $5,499 / 1,228 GB/s / 150W・20W）、`rtx-5090`（¥393,800 / $1,999 GPU単体参考 / 1,792 GB/s / 575W・65W / 有効VRAM目安 30.4 GiB）を追加し、`idleW` 機種別参照に対応（すべて `measured: false`）。
   - `src/lib/llmSpeedKv.js`: `CHIPS`（全11種）へ `m5-pro`（307 GB/s）、`m5-max`（614 GB/s）、`m5-ultra`（1,228 GB/s）、`rtx-5090`（1,792 GB/s / `isDiscreteGpu: true` による VRAM 95% = `30.4 GiB` 上限計算）を追加（すべて `measured: false`）。

3. **テスト更新・追加**
   - `tests/test_seo_invariants_property.py`: `CHIPS` 11種・`MAC_CONFIGS` 8種（JPY・USD両モードの電気代・回収月検証）、ガイド総数 31、新規4記事の境界表記・`/go/`・ピクセル・計算機リンク検証 `test_lane6_m5_and_looped_articles_invariants` を追加。
   - `tests/test_programmatic_geo_matrix.py` / `tests/test_indexnow_pipeline.py`: ビルド出力ページ期待数を `156 -> 160` へ更新。

### 1.2 外部配信パック（`siliconbench-syndication`）

- **Zenn** (`articles/`, `published: true`・バッチ `2/3`):
  - `articles/m5-mac-mini-studio-vs-m4-rtx5090-buying-guide.md`
  - `articles/looped-transformer-inkling-qwen-yasakani-guide.md`
- **Qiita** (`public/`, `private: true`・安全待機枠):
  - `public/m5-mac-mini-studio-vs-m4-rtx5090-buying-guide.md`
  - `public/looped-transformer-inkling-qwen-yasakani-guide.md`
- **DEV.to** (`devto/`, `published: false`・安全待機枠):
  - `devto/m5-mac-mini-studio-vs-m4-rtx5090-buying-guide.md`
  - `devto/looped-transformer-inkling-qwen-yasakani-guide.md`
- **Community Blast Pack** (`community_blast_lane6/`・非宣伝・一次情報押し):
  - `community_blast_lane6/README.md`
  - `community_blast_lane6/hacker_news_posts.md`（HN向け 2本＋著者ファーストコメント）
  - `community_blast_lane6/reddit_posts.md`（`r/macmini` / `r/LocalLLaMA` 向け 2本）
  - `community_blast_lane6/sns_threads_ja.md`（日本語スレッド 2本 × 4ポスト、X加重 max 224/280）
  - `community_blast_lane6/sns_threads_en.md`（英語スレッド 2本 × 4ポスト、X加重 max 246/280）

---

## 2. 事実厳守・専有範囲の確認

- **実測と公式仕様/外部報告の分離**:
  - 物理実測値（M4 Mac mini 16GB / `llama.cpp`+Metal）: Metal 上限 `12.42 GiB`、`27B Q2_0`（`7.37 GiB`）で `16.21 tok/s`、Dirty ヒープ `236 MB`、150 ラウンド熱警告 `0件`。
  - 未実測・公式仕様/外部公開引用: M5 Pro / M5 Max / M5 Ultra / RTX 5090 の価格・帯域・消費電力試算、Inkling 2 Mini・Looped-Qwen3.8-Flash-Next（132MB BF16 アダプタ）・DeepSeek V4.1 Flash・YASAKANI（公開値最大 1,260 tok/s）はすべて「未実測」「公式仕様ベース」「外部公開引用」として明記。
- **専有範囲（非変更確認済み）**: `scripts/seo_audit.py`、`src/layouts/BaseLayout.astro`、`src/components/TopicClusterNav.astro`、`src/styles/global.css`、`src/pages/index.astro`、`src/data/affiliateLinks.json`、`worker/*` は一切未変更。

---

## 3. 自動検証・独立監査結果

| チェック項目 | 実行コマンド / 担当 | 結果 |
| :--- | :--- | :--- |
| ビルド ＆ SEO決定論監査 | `npm run check` (`wt-sb-m5-looped`) | **PASS**（全 160 ページ・アフィリエイト 19 件・違反 0 件） |
| ユニット・不変条件テスト | `uv run --with pytest pytest tests/ -q` | **PASS**（46 passed） |
| 生アフィリエイト URL 検査 | `grep -rnE 'href="https?://(px\.a8\.net\|af\.moshimo\.com)' dist/` | **PASS**（0 件・すべて `/go/<slug>` 経由） |
| 外部配信ガード ＆ dry-run | `python3 scripts/check_syndication.py` / `zenn_auto_publish.py --dry-run` / `publish_devto.py --dry-run` | **PASS**（Zenn 13件・Qiita 14件・DEV.to 15件・Buttondown 6件・違反 0 件） |
| 日本語記事品質自動ゲート | `check_jp_article_quality.py --brand siliconbench --fail-under 80`（Zenn 2本・Qiita 2本） | **PASS**（平均 87.5 / 100、ブランド違反 0 件） |
| 独立検証役（Round 1 → Round 2） | `research` サブエージェントによる全ファイル・計算式・境界・文字数・実ビルド監査 | **Round 1 FAIL（EN USD回収月・EN壁時計閾値・RTX USD丸めを検出） → 修正後 Round 2 PASS** |
