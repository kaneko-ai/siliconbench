1. 対象: SiliconBench ローカルリポジトリ（branch: polish/llmo-cvr-audit-20261213 / base: main@18f04a7 / コード5ファイル＋監査出力3ファイル）
2. P0完了(Step0): 凍結スナップショット取得・port8080(PID未稼働)・凍結他4リポ・connect_moshimo_amazon.py・worker/redirects.js等4ファイルのSHA-256完全一致を確認
3. P0完了(Step1): 既存node_modulesで完全オフラインビルド成功・内部リンク6,838件切れ0・/llms.txt(160URL+5データ+3MCP)・アフィリエイト19本(Amazon9/VPS・Domain6/楽天4)整合確認
4. P0完了(Step2): データ層(src/data/llmoTop20.json)＋条件描画(LlmoQuickBrief.astro/geoSchema.js)で英語NVMe計算機含む上位20頁へ要約表・FAQ・JSON-LD実装(他141HTML波及0件)
5. 未達・注意点(1): 本番反映（wrangler deploy・git push・mainマージ）は凍結契約に従い未実行のため21:00人間確認後に1コマンドで実行すること
6. 未達・注意点(2): M4 16GB一次実測値と未計測世代/USB4転送速度/外部価格参考値の厳密分離を維持済（もしもAmazon新品M4承認後は --promote-primary で主力枠昇格可）
7. 検証値(Build/Test): astro build=1.05s(160頁+確認HTML1件=161HTML) / seo_audit違反=0 / 内部リンク切れ=0(6,838件) / Sameness最大=0.6035(<0.72) / pytest=67 passed
8. 検証値(JSON-LD/OPSEC/凍結): 全161HTML内JSON-LD 638ブロックjson.loadsエラー=0 / git grep禁止ブランド・OPSEC混入=0件 / 凍結スナップショットdiff=0行
9. 21:00人間アクション: git checkout main && git merge --ff-only polish/llmo-cvr-audit-20261213 && ASTRO_TELEMETRY_DISABLED=1 npm run check && npx wrangler deploy && git push origin main
10. 所要時間・判定: 約13分（45分タイムボックス内完走） | VERDICT: GO
