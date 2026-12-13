# SiliconBench 本番デプロイ判定書（2026-12-13）

- **総合判定**: **GO**（オフラインビルド160頁・内部リンク6,838件切れ0・JSON-LD 638件パースエラー0・pytest 67/67通過・OPSEC/凍結照合0件）
- **対象ブランチ**: `polish/llmo-cvr-audit-20261213`（基点: `main@18f04a7` / 変更: 上位20頁データ層LLMOパッチのみ・他141HTML無変更）

## 1. 21:00 人間確認後の main マージ＆本番デプロイ（1コマンド）
```bash
git checkout main && git merge --ff-only polish/llmo-cvr-audit-20261213 && ASTRO_TELEMETRY_DISABLED=1 npm run check && npx wrangler deploy && git push origin main
```

## 2. もしもAmazon承認後の主力枠昇格（1コマンド）
```bash
python3 scripts/connect_moshimo_amazon.py --m4-mac-mini '<もしもAmazonどこでもリンクURL>' --promote-primary && ASTRO_TELEMETRY_DISABLED=1 npm run check && npx wrangler deploy
```
- 任意追加（同時接続可）: `--nvme-ssd-2tb` / `--external-nvme-ssd` / `--watt-power-strip`（事前確認には `--dry-run` を付与）

## 3. GA4 × GSC 連携メモ（3行）
1. GSC所有権確認（`google79c00231ba44dbf6.html`）と `sitemap-index.xml` は配信済のため、GSC「設定 > 関連付け」から対象GA4プロパティを接続する。
2. GA4管理画面「サービス間のリンク設定 > Search Console のリンク」で該当Webストリームを紐付け、オーガニック検索レポートを公開する。
3. 連携後は読取専用キーで `python3 scripts/gsc_audit.py` を実行し、平均8〜20位クエリと `/api/click-event` KV集計を突合して次弾改善に使う。
