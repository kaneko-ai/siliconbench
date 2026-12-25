# SiliconBench Bing 1–7位ゼロクリック CTR突破PR サマリー
- ブランチ: `feat/ctr-bing-zeroclick-polish`（自動マージ・本番デプロイなし）
- 対象3ページ（Bing 1〜7位ゼロクリック5クエリ着地）:
  - `/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/`: `<title>` 58字 / `<meta>` 135字（`1TB (~740GB)`・`16.21 tok/s`・`0%`・`~5.3s TB4`・`53s NAS`先出し）
  - `/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/`: `<title>` 59字 / `<meta>` 138字（`0% tok/s loss`・`16.21 tok/s`・`12.42 GiB`・`53s+`・`~5.3s TB4`先出し）
  - `/en/tools/apple-silicon-llm-speed-kv-calculator/`: `<title>` 59字 / `<meta>` 130字（`12.42 GiB`・`16.21 tok/s`・`4K-128K`・`~47-72%`・`2026`先出し）
- FV脱スロップ: 装飾`.pill`・重複サマリーカード・色付き左ボーダーを除去し、実測KPI・モノクロ統一・390px選択欄の見切れ解消（`CLS=0`）
- 変更禁止領域: A8枠・`affiliates.json`・URL/サイトマップ・`BaseLayout.astro` すべて 0-diff
- 検証: `npm run check` / `opsec_legal_ci` (p0=0) / `llms.txt` / `audit_3sec_verdicts` / `pytest` / `lane7` / `preship` / `webkit 322/322` 全PASS
- 証跡: Before/Afterファーストビュー画像（390x844 / 1280x800）を `artifacts/screenshots/ctr-bing/` に格納しPR本文へ添付
