import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Cloudflare Pages 向け静的サイト設定（独自ドメイン設定時に site を差し替え）
export default defineConfig({
  site: 'https://siliconbench.pages.dev',
  output: 'static',
  integrations: [sitemap()],
});
