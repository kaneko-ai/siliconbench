#!/usr/bin/env node
/**
 * Pre-ship audit checks against the built site (dist/).
 *
 *   npm run build && node scripts/verify_preship_audit.mjs
 *
 * Serves preloaded `dist/` bytes from an in-process Node HTTP server (Keep-Alive)
 * and drives headless Chromium with an 8-tab concurrent pool per viewport over every
 * built page at 375px, 390px, and 1440px. Fails on: horizontal scroll, a visible link
 * under 40px tall under 768px, a badge/PR note (.sb-calc-badge, .sb-offer-badge,
 * .brand-badge, .site-pr-badge, .sb-pr-note) under 12px (or wrapping/overflow),
 * a console error, an internal link with no built target, or JSON-LD `sameAs`
 * in the HTML. Requests to other origins are aborted, so no ASP endpoint is hit.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const CONCURRENCY = 8;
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

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function preloadDist(dir) {
  const fileMap = new Map();
  const validPaths = new Set();
  const pages = [];
  const sameAsPages = [];

  const walk = (cur) => {
    for (const name of readdirSync(cur)) {
      const full = join(cur, name);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else {
        const rel = '/' + relative(dir, full).split('\\').join('/');
        const buf = readFileSync(full);
        fileMap.set(rel, {
          buf,
          mime: MIME_TYPES[extname(name).toLowerCase()] || 'application/octet-stream',
        });
        validPaths.add(rel);
        if (name === 'index.html') {
          const route = '/' + relative(dir, cur).split('\\').join('/') + (cur === dir ? '' : '/');
          pages.push(route);
          validPaths.add(route);
          if (route.length > 1 && route.endsWith('/')) validPaths.add(route.slice(0, -1));
          if (buf.includes('"sameAs"')) sameAsPages.push(route);
        }
      }
    }
  };
  walk(dir);
  pages.sort();
  sameAsPages.sort();
  return { fileMap, validPaths, pages, sameAsPages };
}

function startStaticServer(fileMap) {
  return new Promise((resolve, reject) => {
    const srv = createServer((req, res) => {
      let urlPath = '/';
      try {
        urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      let entry = fileMap.get(urlPath);
      if (!entry && urlPath.endsWith('/')) entry = fileMap.get(`${urlPath}index.html`);
      if (!entry && !extname(urlPath)) entry = fileMap.get(`${urlPath}/index.html`);
      if (!entry) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': entry.mime,
        'Content-Length': entry.buf.length,
        Connection: 'keep-alive',
      });
      res.end(entry.buf);
    });
    srv.keepAliveTimeout = 60_000;
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      resolve({ srv, origin: `http://127.0.0.1:${srv.address().port}` });
    });
  });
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
  const { fileMap, validPaths, pages, sameAsPages } = preloadDist(DIST);
  const failures = [];
  const stats = {};

  const hasBuiltTarget = (pathname) => {
    let decoded = pathname;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    if (validPaths.has(decoded)) return true;
    const normalized = decoded.endsWith('/') ? decoded : `${decoded}/`;
    return validPaths.has(normalized);
  };

  for (const p of sameAsPages) failures.push(`${p}: JSON-LD sameAs is still emitted`);

  const { srv, origin } = await startStaticServer(fileMap);
  let browser;
  try {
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

      const poolSize = Math.min(CONCURRENCY, pages.length);
      const tabPool = await Promise.all(Array.from({ length: poolSize }, () => ctx.newPage()));
      const pageResults = new Array(pages.length);
      let nextIdx = 0;

      const worker = async (page) => {
        const errors = [];
        page.on('console', (m) => {
          // 外部オリジンは上で遮断しているため、その読込失敗はエラーに数えない
          if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text());
        });
        page.on('pageerror', (e) => errors.push(String(e)));

        while (true) {
          const idx = nextIdx;
          nextIdx += 1;
          if (idx >= pages.length) break;
          const p = pages[idx];
          errors.length = 0;
          const res = await page.goto(origin + p, { waitUntil: 'load' });
          const m = await page.evaluate(measure, FONT_CHECK_SELECTORS);
          pageResults[idx] = {
            status: res ? res.status() : null,
            m,
            errors: [...errors],
          };
        }
      };

      await Promise.all(tabPool.map((pg) => worker(pg)));

      for (let idx = 0; idx < pages.length; idx += 1) {
        const p = pages[idx];
        const { status, m, errors } = pageResults[idx];
        const where = `${vp.width}px ${p}`;
        if (status !== 200) failures.push(`${where}: HTTP ${status !== null ? status : 'no response'}`);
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
    srv.close();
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
