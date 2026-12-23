#!/usr/bin/env node
/**
 * Pre-ship audit checks against the built site (dist/).
 *
 *   npm run build && node scripts/verify_preship_audit.mjs
 *
 * Starts `astro preview` on a free port and drives headless Chromium over every
 * built page at 390px and 1440px. Fails on: horizontal scroll, a visible link
 * under 40px tall at 390px, a badge/PR note (.sb-calc-badge, .sb-offer-badge,
 * .brand-badge, .site-pr-badge, .sb-pr-note) under 12px (or wrapping/overflow),
 * a console error, an internal link with no built target, or JSON-LD `sameAs`
 * in the HTML. Requests to other origins are aborted, so no ASP endpoint is hit.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const MIN_TAP_PX = 40;
const MIN_BADGE_PX = 12;
// 12px（0.75rem）以上を強制するバッジ・PR注記セレクタ一覧（Shift Left 再発防止）
const FONT_CHECK_SELECTORS = [
  '.sb-calc-badge',
  '.sb-offer-badge',
  '.brand-badge',
  '.site-pr-badge',
  '.sb-pr-note',
];

function builtPages(dir = DIST) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...builtPages(full));
    else if (name === 'index.html') out.push('/' + relative(DIST, dir).split('\\').join('/') + (dir === DIST ? '' : '/'));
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
    if (child.exitCode !== null) throw new Error(`preview server exited with code ${child.exitCode}`);
    try {
      if ((await fetch(origin + '/')).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start within 30s');
}

function hasBuiltTarget(pathname) {
  const p = join(DIST, decodeURIComponent(pathname));
  return (existsSync(p) && statSync(p).isFile()) || existsSync(join(p, 'index.html'));
}

function measure(selectors) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const links = [...document.querySelectorAll('a[href]')].filter(visible).map((a) => ({
    height: Math.round(a.getBoundingClientRect().height * 10) / 10,
    nav: Boolean(a.closest('.nav-links')),
    text: a.textContent.trim().slice(0, 30),
  }));
  const badges = [...document.querySelectorAll(selectors.join(', '))].filter(visible).map((b) => {
    const r = b.getBoundingClientRect();
    const pr = b.parentElement.getBoundingClientRect();
    const s = getComputedStyle(b);
    const fontSize = parseFloat(s.fontSize);
    const matchedSelectors = selectors.filter((sel) => b.matches(sel));
    // .sb-pr-note はサイドバー内の複数行注記段落のため、折り返しは許容し文字サイズ（>=12px）とはみ出しを検査する
    const allowWrap = b.matches('.sb-pr-note');
    return {
      matchedSelectors,
      fontSize,
      wrapped: !allowWrap && Math.round(r.height / (parseFloat(s.lineHeight) || fontSize * 1.6)) > 1,
      overflow: r.right > pr.right + 0.5 || b.scrollWidth > b.clientWidth + 1,
      text: b.textContent.trim(),
    };
  });
  const internal = [...new Set([...document.querySelectorAll('a[href]')].filter((a) => a.origin === location.origin).map((a) => a.pathname))];
  const de = document.documentElement;
  return { links, badges, internal, hscroll: de.scrollWidth > de.clientWidth };
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('dist/ not found: run `npm run build` first');
  const pages = builtPages();
  const failures = [];
  const stats = {};

  const sameAsPages = pages.filter((p) => readFileSync(join(DIST, p, 'index.html'), 'utf8').includes('"sameAs"'));
  for (const p of sameAsPages) failures.push(`${p}: JSON-LD sameAs is still emitted`);

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    [join(ROOT, 'node_modules', 'astro', 'astro.js'), 'preview', '--host', '127.0.0.1', '--port', String(port)],
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  let browser;
  try {
    await waitForServer(origin, server);
    browser = await chromium.launch();
    const brokenInternal = new Set();
    for (const vp of VIEWPORTS) {
      const s = {
        pages: pages.length,
        hscroll: 0,
        links: 0,
        minLink: Infinity,
        minNav: Infinity,
        shortLinks: 0,
        badges: 0,
        minBadge: Infinity,
        badBadges: 0,
        selectorStats: Object.fromEntries(FONT_CHECK_SELECTORS.map((sel) => [sel, { count: 0, minFontSize: Infinity }])),
        consoleErrors: 0,
      };
      const ctx = await browser.newContext({ viewport: vp });
      await ctx.route((u) => u.origin !== origin, (r) => r.abort());
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => {
        // 外部オリジンは上で遮断しているため、その読込失敗はエラーに数えない
        if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      for (const p of pages) {
        errors.length = 0;
        const res = await page.goto(origin + p, { waitUntil: 'load' });
        const where = `${vp.width}px ${p}`;
        if (!res || res.status() !== 200) failures.push(`${where}: HTTP ${res ? res.status() : 'no response'}`);
        const m = await page.evaluate(measure, FONT_CHECK_SELECTORS);
        if (m.hscroll) {
          s.hscroll += 1;
          failures.push(`${where}: horizontal scroll`);
        }
        s.links += m.links.length;
        s.badges += m.badges.length;
        for (const b of m.badges) {
          s.minBadge = Math.min(s.minBadge, b.fontSize);
          for (const sel of b.matchedSelectors) {
            s.selectorStats[sel].count += 1;
            s.selectorStats[sel].minFontSize = Math.min(s.selectorStats[sel].minFontSize, b.fontSize);
          }
          if (b.fontSize < MIN_BADGE_PX || b.wrapped || b.overflow) {
            s.badBadges += 1;
            failures.push(`${where}: badge [${b.matchedSelectors.join(',')}] "${b.text}" ${b.fontSize}px wrapped=${b.wrapped} overflow=${b.overflow}`);
          }
        }
        if (vp.width < 768) {
          for (const l of m.links) {
            s.minLink = Math.min(s.minLink, l.height);
            if (l.nav) s.minNav = Math.min(s.minNav, l.height);
            if (l.height < MIN_TAP_PX) {
              s.shortLinks += 1;
              failures.push(`${where}: link "${l.text}" is ${l.height}px tall`);
            }
          }
        }
        for (const path of m.internal) if (!hasBuiltTarget(path)) brokenInternal.add(`${p} -> ${path}`);
        s.consoleErrors += errors.length;
        for (const e of errors) failures.push(`${where}: console error: ${e}`);
      }
      for (const sel of FONT_CHECK_SELECTORS) {
        if (s.selectorStats[sel].count === 0) {
          failures.push(`${vp.width}px: selector "${sel}" matched 0 visible elements across all pages`);
        }
      }
      await ctx.close();
      stats[`${vp.width}px`] = s;
    }
    for (const b of brokenInternal) failures.push(`broken internal link: ${b}`);
    stats.brokenInternalLinks = brokenInternal.size;
    stats.pagesWithSameAs = sameAsPages.length;
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }

  console.log(JSON.stringify(stats, null, 2));
  if (failures.length) {
    console.error(`FAIL: ${failures.length} problem(s)`);
    for (const f of failures.slice(0, 50)) console.error('  - ' + f);
    process.exit(1);
  }
  console.log('PASS');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
