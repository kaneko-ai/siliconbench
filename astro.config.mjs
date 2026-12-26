import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Cloudflare 本番デプロイ先 URL に合わせた静的サイト設定
export default defineConfig({
  site: 'https://siliconbench.kanekiti1125.workers.dev',
  output: 'static',
  build: {
    concurrency: 1,
  },
  vite: {
    json: {
      stringify: true,
    },
    build: {
      target: 'es2022',
      cssMinify: 'esbuild',
      reportCompressedSize: false,
    },
    plugins: [
      {
        name: 'sb-fast-ssr',
        configEnvironment(name) {
          if (name !== 'client') {
            return {
              build: {
                reportCompressedSize: false,
                rollupOptions: { treeshake: false },
              },
            };
          }
        },
        config(_cfg, env) {
          if (env?.isSsrBuild) {
            return {
              build: {
                reportCompressedSize: false,
                rollupOptions: { treeshake: false },
              },
            };
          }
        },
      },
    ],
  },
  integrations: [sitemap({ filter: (page) => !new URL(page).pathname.startsWith('/go/') })],
});
