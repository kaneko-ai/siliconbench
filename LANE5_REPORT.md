# Lane 5 完了報告書（跨ページ同質化解消 ＆ 収益サイドバー構築）

- **作業ディレクトリ:** `/Users/user7/auto-income/wt-sb-sameness`（ブランチ: `feat/lane5-sameness-sidebar`）
- **専有・隔離確認:** `/Users/user7/auto-income/affiliate-authority-blog`（`main`）および他 worktree への変更は一切行っていません。新規ページ追加は 0 件（全 156 ページ維持）、禁止ブランド語の混入は 0 件です。
- **総合判定:** **`PASS`**（`npm run check` 違反 0 件 / `pytest` 50 件全 PASS / 独立検証役 第 2 ラウンド PASS）

---

## 1. Before / After 監査サマリー

| 指標 | Before（改修前実測） | After（改修後実測） | 備考 |
|---|---:|---:|---|
| 総合監査ステータス (`seo_audit.py`) | `FAIL` | **`PASS`** | 全 156 HTML ページ対象 |
| 総違反数 (`violation_count`) | `3,084` | **`0`** | ゲート 100% 通過 |
| 同質化リスク (`FAIL_TEMPLATE_RISK >= 0.72`) | `3,057` ペア | **`0` ペア** | 全 5,796 同一言語ペア検査 |
| 骨格最大類似度 (`sameness_max_similarity`) | `1.0000` | **`0.6035`** | `>= 0.72` 未満を余裕で達成 |
| 孤立ページ数 (`orphan_page_count < 2`) | `2` 件 | **`0` 件** | `TopicClusterNav` 除外後の文脈リンク |
| 最小文脈内リンク数 (`min_contextual_inlinks`) | `1` 本 | **`3` 本** | 孤立ページ完全解消 |
| Title 長超過 (`JA幅>84 / EN長>78`) | `25` 件 | **`0` 件** | JA 15 件・EN 10 件を短縮 |
| H1 重複 (`dup_h1_count`) | `0` 件 | **`0` 件** | 全 156 ページユニーク |
| `[CHECK]`/`[TODO]` 残存 (`todo_marker_count`) | `0` 件 | **`0` 件** | 未解消マーカーなし |
| アフィリエイト規約 (`audited_affiliates`) | `19` / 19 PASS | **`19` / 19 PASS** | 生 URL (`px.a8.net`/`af.moshimo.com`) 0 件 |
| ビルド CSS 未定義クラス・未定義変数 | 未チェック（変数チェック新設） | **違反 `0` 件** | `var(--...)` 未定義検出も追加 |
| `pytest` 回帰スイート | 既存 45 件 | **全 `50` 件 PASS** | 敵対的新規テスト 5 件追加 |

---

## 2. 実装した機能・改修詳細

### 2.1 Jason Zhu 式「跨ページ同質化チェック（Sameness Test）」と品質ゲート拡張
- 対象ファイル: [seo_audit.py](file:///Users/user7/auto-income/wt-sb-sameness/scripts/seo_audit.py)
- **`SamenessBodyExtractor`**: `<main>` 内のみを対象とし、`<script>` / `<style>` / `<nav>` / `<header>` / `<footer>` / `<aside>` と `TopicClusterNav`（`<section aria-label="関連ツール・ガイド導線">` / `"Related tools and guides"`）を除外して本文と `<h2>`/`<h3>` を抽出します。
- **`mask_skeleton_text`**: ハードウェア名・モデル名・量子化表記・VPS 社名（`Sakura VPS` / `さくらのVPS` 含む）・数値＋単位をマスクし、入れ替え型の骨格コピーを正確に炙り出します。
- **複合類似度スコア**:
  $$\text{composite} = 0.40 \times \text{cos}_{3\text{-gram}} + 0.35 \times \text{Jaccard}_{4\text{-gram}} + 0.25 \times \text{sim}_{H2/H3}$$
  `0.72` 以上を `FAIL_TEMPLATE_RISK` として不合格にします。
- **品質ゲート追加**: 孤立ページ（`TopicClusterNav` 除外後の文脈内リンク `< 2` 本）、複数ページ間の H1 重複、Title 文字幅上限（JA 幅 `84` / EN 長 `78`）、`[CHECK]`/`[TODO]` 残存、および `global.css` 内の未定義 `var(--...)` 変数チェックを統合しました。

### 2.2 量産 112 ページ（互換性マトリクス日英 56 構成）の徹底差別化
- 対象ファイル:
  - [compatibilityDifferentiation.js](file:///Users/user7/auto-income/wt-sb-sameness/src/data/compatibilityDifferentiation.js)
  - [compatibility/[slug].astro](file:///Users/user7/auto-income/wt-sb-sameness/src/pages/compatibility/%5Bslug%5D.astro)
  - [en/compatibility/[slug].astro](file:///Users/user7/auto-income/wt-sb-sameness/src/pages/en/compatibility/%5Bslug%5D.astro)
  - [compatibilityEngine.js](file:///Users/user7/auto-income/wt-sb-sameness/src/lib/compatibilityEngine.js)
- **3 層差別化設計**:
  1. **ハードウェア 7 機種固有の技術プロファイル**: メモリ帯域・放熱静音特性・USB4 外付け SSD 運用役割・上位機/VPS 買い替え境界を個別記述。
  2. **モデル 8 種固有の量子化挙動**: 3値 MTP 投機デコード・Reasoning 思考トークン膨張・32B Coder IDE 競合・Q8 帯域壁など、実務上の落とし穴 3 項目と KV 増加特性を固有化。
  3. **素数ストライドによる骨格分散**: セクション配列 13 パターン（`(hIdx * 5 + mIdx) % 13`）と見出し群 8 パターン（法 7 と法 8 の衝突回避）により、同一モデル別 Mac 7 通り・同一 Mac 別モデル 8 通りの骨格重複を完全に防ぎました。
- **判定別 4 択判断マトリクスと実測・推算分離**: `comfortable` / `tight_4k` / `swap_risk` / `oom_vps` ごとに `action`・`condition`・`outcome` が意味一致した 4 択判断表と固有 FAQ 4 問を出力しています。また `badge-measured` は一次実測済みの M4 16GB × Bonsai 2.5 27B（`12.42 GiB` / `16.21 tok/s` / `236 MB`）のみに限定し、他 55 構成×日英はすべて理論推算・未実測として厳密分離しています。

### 2.3 Title 25 件最適化・孤立ページ 0 件化・主力記事研磨
- **Title 長超過 25 件解消**: [apple-silicon-llm-matrix.astro](file:///Users/user7/auto-income/wt-sb-sameness/src/pages/apple-silicon-llm-matrix.astro)、日英計算機ツール、JA 12 記事・EN 9 記事の `<title>` を検索意図先頭・JA 幅 84 以下 / EN 長 78 以下へ短縮しました（最大実測幅 JA 82 / EN 75）。
- **孤立ページ 0 件化**: 文脈入リンクが 1 本だった [apple-silicon-llm-kv-cache-quantization-context-guide.astro](file:///Users/user7/auto-income/wt-sb-sameness/src/pages/articles/apple-silicon-llm-kv-cache-quantization-context-guide.astro) と [m4-mac-mini-ollama-llamacpp-mlx-comparison-guide.astro](file:///Users/user7/auto-income/wt-sb-sameness/src/pages/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide.astro) に対し、関連ピラー記事 5 本の `<main>` 本文内から文脈リンクを追加（全ページの最小文脈入リンクが `1 → 3` 以上へ向上）。EN 側 `in=2` 記事 2 本も文脈リンクを補強しました。
- **主力ピラー 9 記事の冒頭研磨**: `<h1>` 直下へ「**結論:**」で始まる直接回答 1 文と関連ガイド・計算機への文脈内導線を追加しました。

### 2.4 PC スティッキー収益サイドバー ＆ SSR 静的目次（CLS 0・ポップアップ 0）
- 対象ファイル:
  - [sidebarConfig.js](file:///Users/user7/auto-income/wt-sb-sameness/src/lib/sidebarConfig.js)
  - [RevenueSidebar.astro](file:///Users/user7/auto-income/wt-sb-sameness/src/components/RevenueSidebar.astro)
  - [BaseLayout.astro](file:///Users/user7/auto-income/wt-sb-sameness/src/layouts/BaseLayout.astro)
  - [global.css](file:///Users/user7/auto-income/wt-sb-sameness/src/styles/global.css)
- **文脈適合 3 モジュール構成（`<aside class="sidebar-col">`）**:
  1. **計算機ショートカット 2 件**: 記事・互換性ページの内容に応じて最適な 2 ツール（速度・KV / API vs Mac 損益分岐 / VPS TCO / USB4 SSD 転送 / VRAM・電気代）を自動選出。
  2. **高単価比較カード 2 件（PR 表記）**: Mac mini・国内 VPS・USB4 NVMe ケース・正弦波 UPS の中からページ適合 2 件を選出し、すべて `/go/<slug>`・`rel="sponsored noopener noreferrer"`・`trackingPixelUrl`（1×1 計測ピクセル）経由で出力。
  3. **SSR 静的ページ内目次**: `BaseLayout.astro` にてビルド時に `<script>`/`<style>`/`<pre>`/`<svg>`/`<nav>` を保護しつつ `<h2>` へ重複しない `id` を付与・抽出し、クライアント JS による後から挿入（CLS 発生要因）を完全に排除しました。
- **レイアウト・法務分離**: デスクトップ（`>= 1080px`）は `1180px` 幅の 2 カラム（右 `300px` スティッキー）、モバイル（`< 1080px`）は `<main>` 下へ 1 カラム配置。`/about/`・`/privacy/` はサイドバー非表示としています。ポップアップ・モーダルは 0 件です。

---

## 3. 独立検証役レビュー履歴と修正事項

| ラウンド | 判定 | 主な検出事項と対応内容 |
|---|---|---|
| 第 1 ラウンド | `FAIL` | 1. `global.css` で未定義変数 `var(--primary)` を `.sb-offer-btn` 等に使用していたため白地に白文字となっていた問題を `var(--text)` へ修正。<br>2. `m4-max-128gb` 系 16 ページで `pickGoKeys` が `apc-br550s-ups` を二重生成していた問題を重複排除へ修正。<br>3. `decisionMatrix` / `decisionMatrixJa` の行と判定別ラベルの意味不整合を `verdict` 別分岐へ修正。<br>4. 英語版の `.slice(0, 68)` 途中途切れ文字列を完全文へ置換。<br>5. 最上位 `m4-max-128gb` で下位 `m4-pro-48gb` を「Upgrade」として推奨するフォールバックを削除。<br>6. `seo_audit.py` へ `Sakura VPS` マスク・CSS 変数検査を追加、`BaseLayout.astro` の `<code>` 退避除外と ID 衝突防止、テストを全 156 ページ走査へ拡張。 |
| 第 2 ラウンド | **`PASS`** | 上記 1〜6 すべてをソース・再ビルド済み `dist/`（HTML/CSS）・全 `pytest`（[test_sameness_and_sidebar.py](file:///Users/user7/auto-income/wt-sb-sameness/tests/test_sameness_and_sidebar.py)）で再検査し、残存問題 0 件を確認。 |

---

## 4. 最終検証コマンドと実行結果

- `npm run check`（`astro build && python3 scripts/seo_audit.py`）: **終了コード 0**（`PASS | 検査ページ数: 156 | アフィリエイト検査数: 19 | 違反数: 0`）
- `uv run --no-project --python 3.12 --with pytest python -m pytest -q tests/`: **50 passed**（既存 45 件 + 新規 5 件）
- `git -C /Users/user7/auto-income/affiliate-authority-blog status --short`: ワークツリー外の `affiliate-authority-blog` に本作業からの変更なし
