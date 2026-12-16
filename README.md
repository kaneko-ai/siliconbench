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

## GA4 (optional)

`gtag.js` is emitted on every page only when `PUBLIC_GA_ID` is set to a GA4 measurement ID (`G-XXXXXXXX`) at build time. When it is unset or malformed, no GA4 code is output.

```bash
PUBLIC_GA_ID=G-XXXXXXXX npm run build
```
