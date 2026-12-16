import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Cloudflare 本番デプロイ先 URL に合わせた静的サイト設定
export default defineConfig({
  site: 'https://siliconbench.kanekiti1125.workers.dev',
  output: 'static',
  integrations: [sitemap({ filter: (page) => !new URL(page).pathname.startsWith('/go/') })],
});
