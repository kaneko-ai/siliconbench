#!/usr/bin/env node
/**
 * Runtime verification of the CRO pages against the built site (dist/).
 *
 *   npm run build && node scripts/verify_runtime.mjs
 *
 * Starts `astro preview` on a free port, drives headless Chromium over every
 * page in src/data/croPages.json at four viewports, and exits non-zero on any
 * failed assertion. Requests to other origins (ASP links, tracking pixels) are
 * answered locally, so no production ASP endpoint is ever hit, and no
 * affiliate link is clicked: clickability is checked with elementFromPoint.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOT_DIR = join(ROOT, 'artifacts', 'screenshots');
const REPORT_PATH = join(ROOT, 'artifacts', 'verify_runtime_report.json');
const VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 1280, height: 800 },
];
const SCREENSHOT_VIEWPORTS = new Set(['390x844', '1280x800']);
const PAGES = Object.entries(JSON.parse(readFileSync(join(ROOT, 'src/data/croPages.json'), 'utf8')).pages);
const TRANSPARENT_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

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
      const res = await fetch(origin + '/');
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start within 30s');
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    const hardKill = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.once('exit', () => {
      clearTimeout(hardKill);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

/** Hit-test visible primary CTAs with elementFromPoint. Never clicks. */
function hitTestPrimary(page, slot) {
  return page.evaluate((wantSlot) => {
    const out = [];
    for (const el of document.querySelectorAll(`[data-cta="primary"][data-cta-slot="${wantSlot}"]`)) {
      const r = el.getBoundingClientRect();
      const inView = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
      const points = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + 4, r.top + 4],
        [r.right - 4, r.bottom - 4],
      ];
      const hit = inView && points.every(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        return top === el || el.contains(top);
      });
      out.push({ inView, hit, width: Math.round(r.width), height: Math.round(r.height) });
    }
    return out;
  }, slot);
}

async function settle(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function centerInlineCta(page) {
  await page.evaluate(() => {
    document.querySelector('[data-cta="primary"][data-cta-slot="inline"]').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await settle(page);
}

async function verifyPage(browser, origin, path, cfg, viewport) {
  const vpName = `${viewport.width}x${viewport.height}`;
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail: ok ? '' : String(detail) });

  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => msg.type() === 'error' && consoleErrors.push(msg.text()));
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  await context.route(
    (url) => url.origin !== origin,
    (route) =>
      route.request().resourceType() === 'image'
        ? route.fulfill({ status: 200, contentType: 'image/gif', body: TRANSPARENT_GIF })
        : route.fulfill({ status: 204, body: '' }),
  );

  try {
    const response = await page.goto(origin + path, { waitUntil: 'load' });
    await settle(page);
    check('http-200', response && response.status() === 200, `status ${response && response.status()}`);

    // 1. No horizontal overflow, no truncated text in unwrapped tables
    const layout = await page.evaluate(() => {
      const scrollable = (el) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll') return true;
        }
        return false;
      };
      const truncated = [];
      for (const table of document.querySelectorAll('table')) {
        if (scrollable(table)) continue;
        const tr = table.getBoundingClientRect();
        if (tr.width === 0) continue;
        if (tr.right > innerWidth + 1) truncated.push(`table overflows viewport: ${Math.round(tr.right)} > ${innerWidth}`);
        for (const cell of table.querySelectorAll('th, td')) {
          const cs = getComputedStyle(cell);
          const clipped = cell.scrollWidth > cell.clientWidth + 1 && (cs.overflowX !== 'visible' || cs.textOverflow === 'ellipsis');
          const spills = cell.scrollWidth > cell.clientWidth + 1 && cell.getBoundingClientRect().left + cell.scrollWidth > innerWidth + 1;
          if (clipped || spills) truncated.push(`cell cut: "${cell.textContent.trim().slice(0, 30)}"`);
        }
      }
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth, truncated };
    });
    check('no-horizontal-overflow', layout.scrollWidth <= layout.innerWidth, `scrollWidth ${layout.scrollWidth} > innerWidth ${layout.innerWidth}`);
    check('no-table-truncation', layout.truncated.length === 0, layout.truncated.slice(0, 3).join(' | '));

    // 3a. PR disclosure inside the first viewport
    const pr = await page.evaluate(() => {
      const el = document.querySelector('.site-pr-disclosure');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        visible: cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && r.height > 0,
        inFirstView: r.top >= 0 && r.bottom <= innerHeight,
        onTop: Boolean(top && el.contains(top)),
        hasPr: /PR/.test(el.textContent),
      };
    });
    check('pr-disclosure-in-first-view', pr && pr.visible && pr.inFirstView && pr.onTop && pr.hasPr, JSON.stringify(pr));

    if (SCREENSHOT_VIEWPORTS.has(vpName)) {
      await page.screenshot({ path: join(SHOT_DIR, `${cfg.shotName}__${vpName}__fv.png`) });
    }

    // 3b. Affiliate link rel tokens + tracking pixel next to each link
    const links = await page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href]')].filter((a) => /(^|\.)moshimo\.com$|(^|\.)a8\.net$/.test(new URL(a.href).hostname));
      const pixels = new Set([...document.querySelectorAll('img[width="1"][height="1"]')].map((i) => i.getAttribute('src')));
      return {
        count: anchors.length,
        pixelCount: pixels.size,
        bad: anchors
          .filter((a) => {
            const rel = (a.getAttribute('rel') || '').toLowerCase().split(/\s+/);
            return rel.includes('noreferrer') || !rel.includes('nofollow') || !rel.includes('sponsored');
          })
          .map((a) => `${a.getAttribute('rel')} -> ${a.href.slice(0, 60)}`),
        untagged: [...document.querySelectorAll('a[data-sb-slug]')].filter((a) => !anchors.includes(a)).length,
      };
    });
    check('affiliate-links-present', links.count > 0 && links.untagged === 0, JSON.stringify(links));
    check('affiliate-rel-nofollow-sponsored-no-noreferrer', links.bad.length === 0, links.bad.slice(0, 3).join(' | '));
    check('tracking-pixels-present', links.pixelCount > 0, 'no 1x1 tracking pixel in DOM');

    // 4. One FAQPage block, text identical to the DOM
    const faq = await page.evaluate(() => {
      const norm = (s) => s.replace(/\s+/g, ' ').trim();
      const blocks = [];
      for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
        const data = JSON.parse(s.textContent);
        for (const node of [].concat(data['@graph'] || data)) if (node && node['@type'] === 'FAQPage') blocks.push(node);
      }
      // Every Q/A text node container the page renders (details/summary, dt/dd, headings, paragraphs)
      const texts = new Set();
      for (const el of document.querySelectorAll('main summary, main dt, main dd, main p, main h3, main span, main div, main details')) {
        texts.add(norm(el.textContent));
        const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
        if (own) texts.add(own);
      }
      const croVisible = [...document.querySelectorAll('.cro-faq-item')].map((item) => {
        const dt = item.querySelector('dt');
        const dd = item.querySelector('dd');
        const r = dd.getBoundingClientRect();
        return { q: norm(dt.textContent), a: norm(dd.textContent), shown: r.height > 0 && getComputedStyle(dd).visibility !== 'hidden' };
      });
      const entities = blocks.flatMap((b) => b.mainEntity || []);
      const missing = [];
      for (const e of entities) {
        const q = norm(e.name);
        const a = norm(e.acceptedAnswer.text);
        if (!texts.has(q)) missing.push(`Q: ${q.slice(0, 50)}`);
        if (!texts.has(a)) missing.push(`A: ${a.slice(0, 50)}`);
      }
      const names = entities.map((e) => norm(e.name).toLowerCase());
      const croInLd = croVisible.every((c) => entities.some((e) => e.name === c.q && e.acceptedAnswer.text === c.a));
      return { blocks: blocks.length, missing, dupes: names.length - new Set(names).size, croVisible, croInLd };
    });
    check('faqpage-single-block', faq.blocks === 1, `${faq.blocks} FAQPage blocks`);
    check('faqpage-no-duplicate-questions', faq.dupes === 0, `${faq.dupes} duplicate questions`);
    check('faqpage-matches-dom-text', faq.missing.length === 0, faq.missing.slice(0, 3).join(' | '));
    check(
      'cro-faq-visible-and-in-jsonld',
      faq.croVisible.length >= 1 && faq.croVisible.length <= 3 && faq.croVisible.every((c) => c.shown) && faq.croInLd,
      JSON.stringify(faq.croVisible.map((c) => c.shown)),
    );

    // Single-CTA: one primary offer, 44px touch target
    const cta = await page.evaluate(() => {
      const els = [...document.querySelectorAll('[data-cta="primary"]')];
      return {
        offers: new Set(els.map((e) => e.href)).size,
        slots: els.map((e) => e.dataset.ctaSlot).sort().join(','),
        minOk: els.every((e) => {
          const cs = getComputedStyle(e);
          return parseFloat(cs.minHeight) >= 44 && parseFloat(cs.minWidth) >= 44;
        }),
      };
    });
    check('single-primary-offer', cta.offers === 1 && cta.slots === 'inline,sticky', JSON.stringify(cta));
    check('cta-min-44px', cta.minOk, 'min-height/min-width below 44px');

    // 2. Primary CTA clickable in four states
    // State 1: initial display (no interaction yet), CTA block brought into view
    await centerInlineCta(page);
    let hits = await hitTestPrimary(page, 'inline');
    check('cta-clickable-initial', hits.length === 1 && hits[0].hit && hits[0].height >= 44 && hits[0].width >= 44, JSON.stringify(hits));
    if (SCREENSHOT_VIEWPORTS.has(vpName)) {
      await page.screenshot({ path: join(SHOT_DIR, `${cfg.shotName}__${vpName}__cta.png`) });
    }

    // State 2: mid-page, fixed bar showing
    const midY = await page.evaluate(() => {
      const blockTop = document.getElementById('cro-block').getBoundingClientRect().top + scrollY;
      return Math.round((innerHeight * 0.6 + (blockTop - innerHeight)) / 2);
    });
    await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), midY);
    await settle(page);
    hits = await hitTestPrimary(page, 'sticky');
    const stickyShown = await page.evaluate(() => !document.getElementById('cro-sticky').hidden);
    check('cta-clickable-mid-fixed-bar', stickyShown && hits.length === 1 && hits[0].hit && hits[0].height >= 44, JSON.stringify({ midY, stickyShown, hits }));
    const midOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    check('no-horizontal-overflow-with-fixed-bar', midOverflow, 'fixed bar widens the page');

    // State 3: bottom of the page
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await settle(page);
    const stickyHiddenAtBottom = await page.evaluate(() => document.getElementById('cro-sticky').hidden);
    await centerInlineCta(page);
    hits = await hitTestPrimary(page, 'inline');
    check('cta-clickable-bottom', stickyHiddenAtBottom && hits.length === 1 && hits[0].hit, JSON.stringify({ stickyHiddenAtBottom, hits }));

    // State 4: after a calculator value change (calculator pages only)
    if (cfg.calculator) {
      const changed = await page.evaluate(() => {
        const inCro = (el) => el.closest('#cro-block');
        const num = [...document.querySelectorAll('main input[type="number"]')].find((el) => !inCro(el) && !el.readOnly && !el.disabled);
        const sel = [...document.querySelectorAll('main select')].find((el) => !inCro(el) && el.options.length > 1);
        let done = 0;
        if (num) {
          num.value = '１，０００';
          if (num.value === '') num.value = String(Number(num.max || 9) || 9);
          num.dispatchEvent(new Event('input', { bubbles: true }));
          num.dispatchEvent(new Event('change', { bubbles: true }));
          done += 1;
        }
        if (sel) {
          sel.selectedIndex = sel.options.length - 1;
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          done += 1;
        }
        return done;
      });
      await settle(page);
      const brokenOutput = await page.evaluate(() => /\b(NaN|Infinity|undefined)\b/.test(document.querySelector('main').innerText));
      check('calculator-output-finite-after-change', changed > 0 && !brokenOutput, `changed ${changed}, NaN/Infinity in output: ${brokenOutput}`);
      await centerInlineCta(page);
      hits = await hitTestPrimary(page, 'inline');
      const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      check('cta-clickable-after-calc-change', hits.length === 1 && hits[0].hit && overflowAfter, JSON.stringify({ hits, overflowAfter }));
    }

    check('console-errors-0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  } catch (err) {
    check('no-exception', false, err && err.stack ? err.stack.split('\n').slice(0, 2).join(' ') : String(err));
  } finally {
    await context.close();
  }
  return { path, viewport: vpName, checks };
}

async function main() {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) {
    throw new Error('dist/ not found. Run `npm run build` first.');
  }
  mkdirSync(SHOT_DIR, { recursive: true });

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    [join(ROOT, 'node_modules', 'astro', 'astro.js'), 'preview', '--host', '127.0.0.1', '--port', String(port)],
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  let browser;
  const results = [];
  try {
    await waitForServer(origin, server);
    console.log(`preview: ${origin} (pid ${server.pid})`);
    browser = await chromium.launch({ headless: true });
    for (const [path, pageCfg] of PAGES) {
      const cfg = { calculator: Boolean(pageCfg.calculator), shotName: path.replace(/^\/|\/$/g, '').replace(/\//g, '_') };
      for (const viewport of VIEWPORTS) {
        const res = await verifyPage(browser, origin, path, cfg, viewport);
        results.push(res);
        const failed = res.checks.filter((c) => !c.ok);
        console.log(`${failed.length ? 'FAIL' : 'PASS'}  ${res.viewport.padEnd(9)} ${path}  (${res.checks.length - failed.length}/${res.checks.length})`);
        for (const f of failed) console.log(`      x ${f.name}: ${f.detail}`);
      }
    }
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
    console.log('preview server stopped (SIGTERM)');
  }

  const total = results.reduce((n, r) => n + r.checks.length, 0);
  const failed = results.reduce((n, r) => n + r.checks.filter((c) => !c.ok).length, 0);
  writeFileSync(
    REPORT_PATH,
    JSON.stringify({ pages: PAGES.map(([p]) => p), viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`), total, failed, results }, null, 2) + '\n',
  );
  console.log(`\n${failed === 0 ? 'ALL PASS' : 'FAILED'}: ${total - failed}/${total} assertions, ${PAGES.length} pages x ${VIEWPORTS.length} viewports`);
  console.log(`report: artifacts/verify_runtime_report.json, screenshots: artifacts/screenshots/`);
  return failed === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
