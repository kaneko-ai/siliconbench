# SiliconBench（独立アフィリエイト特化ブログ）

Astro ＋ Cloudflare Pages 構成（月額ホスト費用0円）で構築した、ローカルAI・Apple Silicon・開発環境の実測検証メディアです。

## ローカルプレビュー手順

```bash
cd ~/auto-income/affiliate-authority-blog
npm run dev
```

ブラウザで以下を開いて確認できます：
- トップページ: `http://localhost:4321/`
- ピラー記事 #1: `http://localhost:4321/articles/m4-mac-mini-16gb-hybrid-llm-guide/`

## 本番ビルド確認

```bash
cd ~/auto-income/affiliate-authority-blog
npm run build
```

## アフィリエイトリンクの一元管理

リンク先は `src/data/affiliates.json` に集約しています。ASP（Amazonアソシエイト・A8.net・もしもアフィリエイト等）の審査通過後、該当キーの `url` をアフィリエイトリンクへ差し替え、`isAffiliate` を `true` に変更して再デプロイしてください。

## Cloudflare Pages 設定

- **Framework preset**: `Astro`
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Root directory**: `/`

## A8.net injection slot (XServer VPS Cloud)

`src/lib/a8Slots.js` holds the A8-issued ad code for XServer VPS Cloud. While `status` is `'pending_url'` every placement renders a suspension notice and no link, pixel or direct vendor URL. To go live, paste the HTML issued by A8.net into the `html` template literal without changing a character and set `status: 'active'`; `A8Slot.astro` outputs it as-is. `npm run check` fails if a pending slot leaks a vendor link or if a retired program ID (`RETIRED_A8_TERMS` in `scripts/seo_audit.py`) reappears.

## GA4

A standard build emits `gtag.js` for the production measurement ID (`DEFAULT_GA4_ID` in `src/lib/telemetry.js`) on every page. The loader only fires on the production hostname, so previews and local builds send nothing. Set `PUBLIC_GA_ID` to another `G-XXXXXXXX` ID to override it, or to an empty / invalid value to disable GA4.

```bash
PUBLIC_GA_ID=G-XXXXXXXX npm run build
```
