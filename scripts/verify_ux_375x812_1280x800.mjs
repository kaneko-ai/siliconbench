#!/usr/bin/env node
/**
 * Playwright UX Gate at 375x812 (mobile) and 1280x800 (desktop) across all 161 built pages (322 runs).
 *
 * Enforces:
 *   1. HTTP 200, 0 console/page errors
 *   2. Zero horizontal overflow: document.documentElement.scrollWidth <= window.innerWidth
 *   3. H1 visible above the fold (top >= 0, bottom <= viewport height) on all 161 pages
 *   4. On all 158 non-policy pages:
 *      - At least 1 comparison SVG/table (or hero stage/metrics on `/`) visible above the fold
 *      - At least 1 primary CTA (>= 43.5x43.5px) visible above the fold
 *
 * Artifacts (JSON report + representative screenshots) saved strictly to:
 *   /tmp/ag-artifacts/ux-375x812-1280x800/
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const OUT_DIR = '/tmp/ag-artifacts/ux-375x812-1280x800';
const POLICY_PATHS = new Set(['/about/', '/privacy/', '/en/privacy/']);
const VIEWPORTS = [
  { width: 375, height: 812, name: '375x812' },
  { width: 1280, height: 800, name: '1280x800' },
];
const SCREENSHOT_ROUTES = new Set([
  '/',
  '/data/',
  '/en/data/',
  '/apple-silicon-llm-matrix/',
  '/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/',
  '/tools/apple-silicon-llm-calculator/',
]);

function builtPages(dir = DIST) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...builtPages(full));
    } else if (name === 'index.html') {
      const rel = relative(DIST, dir).split('\\').join('/');
      out.push(rel ? `/${rel}/` : '/');
    }
  }
  return out.sort();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(origin, child) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`preview exited with code ${child.exitCode}`);
    try {
      if ((await fetch(origin + '/')).ok) return;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('preview server timeout');
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error('dist/index.html missing; run npm run build first');
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const pages = builtPages();
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    [join(ROOT, 'node_modules', 'astro', 'astro.js'), 'preview', '--host', '127.0.0.1', '--port', String(port)],
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] },
  );

  let browser;
  const failures = [];
  const results = [];

  try {
    await waitForServer(origin, server);
    browser = await chromium.launch();

    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await ctx.route((u) => u.origin !== origin, (r) => r.abort());
      const page = await ctx.newPage();
      const consoleErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) {
          consoleErrors.push(m.text());
        }
      });
      page.on('pageerror', (e) => consoleErrors.push(String(e)));

      for (const route of pages) {
        consoleErrors.length = 0;
        const res = await page.goto(origin + route, { waitUntil: 'load' });
        const status = res ? res.status() : 0;
        const isPolicy = POLICY_PATHS.has(route);

        const metrics = await page.evaluate(({ vpH, isHome }) => {
          const isVisible = (el) => {
            if (!el || el.closest('[hidden]')) return false;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          };
          const aboveFold = (r) => r.top >= -1 && r.bottom <= vpH + 1;
          const scrollW = document.documentElement.scrollWidth;
          const innerW = window.innerWidth;

          const h1 = document.querySelector('h1');
          const h1Rect = h1 && isVisible(h1) ? h1.getBoundingClientRect() : null;
          const h1Ok = Boolean(h1Rect && aboveFold(h1Rect));

          const vizSelectors = isHome
            ? '#macmini-stage, .sb-metrics-panel, svg, table'
            : '.sb-hero-fold-svg, svg, table';
          let vizOk = false;
          let vizBottom = null;
          for (const el of document.querySelectorAll(vizSelectors)) {
            if (!isVisible(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 40) continue;
            if (aboveFold(r)) {
              vizOk = true;
              vizBottom = Math.round(r.bottom);
              break;
            }
          }

          const ctaSelectors = isHome
            ? '#explode-btn-full, .nav-links a[href*="/tools/"], .sb-fv-offer-link'
            : 'a.sb-hero-primary-cta';
          let ctaOk = false;
          let ctaBottom = null;
          for (const el of document.querySelectorAll(ctaSelectors)) {
            if (!isVisible(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.width >= 43.5 && r.height >= 43.5 && aboveFold(r)) {
              ctaOk = true;
              ctaBottom = Math.round(r.bottom);
              break;
            }
          }

          return {
            scrollW,
            innerW,
            overflow: scrollW > innerW,
            h1Ok,
            h1Bottom: h1Rect ? Math.round(h1Rect.bottom) : null,
            vizOk,
            vizBottom,
            ctaOk,
            ctaBottom,
          };
        }, { vpH: vp.height, isHome: route === '/' });

        const pass =
          status === 200 &&
          consoleErrors.length === 0 &&
          !metrics.overflow &&
          metrics.h1Ok &&
          (isPolicy || (metrics.vizOk && metrics.ctaOk));

        if (!pass) {
          failures.push({
            route,
            viewport: vp.name,
            status,
            consoleErrors: [...consoleErrors],
            ...metrics,
          });
        }

        if (SCREENSHOT_ROUTES.has(route)) {
          const slug = route === '/' ? 'home' : route.replace(/^\/|\/$/g, '').replaceAll('/', '__');
          await page.screenshot({ path: join(OUT_DIR, `${slug}__${vp.name}.png`), fullPage: false });
        }

        results.push({ route, viewport: vp.name, pass, ...metrics });
      }
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }

  const summary = {
    totalRuns: results.length,
    passedRuns: results.filter((r) => r.pass).length,
    failedRuns: failures.length,
    viewports: VIEWPORTS.map((v) => v.name),
    outDir: OUT_DIR,
  };
  writeFileSync(join(OUT_DIR, 'report.json'), JSON.stringify({ summary, failures }, null, 2) + '\n', 'utf8');
  console.log(`UX_375x812_1280x800: ${failures.length === 0 ? 'PASS' : 'FAIL'} ${summary.passedRuns}/${summary.totalRuns} runs (report: ${OUT_DIR}/report.json)`);

  if (failures.length > 0) {
    for (const f of failures.slice(0, 20)) {
      console.error('  FAIL:', JSON.stringify(f));
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
