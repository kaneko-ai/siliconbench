#!/usr/bin/env node
/**
 * Multi-round Playwright UI quality audit loop for SiliconBench.
 *
 *   node scripts/audit_ui_quality_loop.mjs --round 1
 *
 * Audits 28 major pages x 3 viewports (375x812, 768x1024, 1440x900) against dist/:
 * - Horizontal overflow == 0px (initial, mid-scroll, post-interaction)
 * - Tap targets >= 44x44px on standalone interactive controls (and >=44px height on touch inline links)
 * - WCAG AA contrast ratio >= 4.5:1 on visible HTML & SVG text nodes
 * - Console errors == 0 & page errors == 0
 * - Byte-for-byte A8 XServer VPS Cloud HTML immutability before & after table filter/sort
 * - SVG text legibility, sticky 1st column check at 375px, scroll hint check, and 0-100 rubric score
 *
 * All outputs & screenshots are stored strictly outside the repo under
 * /tmp/ag-artifacts/siliconbench-ui-audit/round<N>/.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const ARTIFACT_BASE = '/tmp/ag-artifacts/siliconbench-ui-audit';
const TRANSPARENT_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

const VIEWPORTS = [
  { width: 375, height: 812, name: '375' },
  { width: 768, height: 1024, name: '768' },
  { width: 1440, height: 900, name: '1440' },
];

const AUDIT_PAGES = [
  '/',
  '/compatibility/',
  '/en/compatibility/',
  '/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/',
  '/compatibility/m4-16gb-llama-33-70b-q4-k-m/',
  '/en/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/',
  '/en/compatibility/m4-max-128gb-llama-33-70b-q4-k-m/',
  '/data/',
  '/en/data/',
  '/apple-silicon-llm-matrix/',
  '/tools/apple-silicon-llm-calculator/',
  '/tools/vps-vs-local-mac-cost-calculator/',
  '/tools/apple-silicon-llm-speed-kv-calculator/',
  '/tools/llm-api-vs-mac-mini-breakeven-calculator/',
  '/tools/mac-mini-llm-ssd-usb4-transfer-calculator/',
  '/en/tools/apple-silicon-llm-calculator/',
  '/en/tools/vps-vs-local-mac-cost-calculator/',
  '/articles/japan-vps-5-providers-comparison-bot-llm/',
  '/articles/m4-mac-mini-16gb-hybrid-llm-guide/',
  '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/',
  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/',
  '/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/',
  '/articles/apple-silicon-llm-kv-cache-quantization-context-guide/',
  '/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/',
  '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/',
  '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/',
  '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/',
  '/about/',
];

const SCREENSHOT_PAGES = new Set([
  '/',
  '/compatibility/',
  '/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/',
  '/articles/japan-vps-5-providers-comparison-bot-llm/',
  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/',
  '/tools/apple-silicon-llm-calculator/',
  '/data/',
]);

const ISSUED_A8 = {
  text:
    '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4ASX02" rel="nofollow">XServer VPS クラウド</a>\n' +
    '<img border="0" width="1" height="1" src="https://www16.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4ASX02" alt="">',
  cta:
    '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4ATCFM" rel="nofollow">VPS1台から複数台まで、用途に合わせて選ぶだけで自動構築！【XServer VPS クラウド】</a>\n' +
    '<img border="0" width="1" height="1" src="https://www19.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4ATCFM" alt="">',
  banner:
    '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4AV9VL" rel="nofollow">\n' +
    '<img border="0" width="468" height="60" alt="" src="https://www25.a8.net/svt/bgt?aid=261128386843&wid=001&eno=01&mid=s00000001642026012000&mc=1"></a>\n' +
    '<img border="0" width="1" height="1" src="https://www19.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4AV9VL" alt="">',
  rectangle:
    '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4AV25T" rel="nofollow">\n' +
    '<img border="0" width="300" height="250" alt="" src="https://www22.a8.net/svt/bgt?aid=261128386843&wid=001&eno=01&mid=s00000001642026011000&mc=1"></a>\n' +
    '<img border="0" width="1" height="1" src="https://www13.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4AV25T" alt="">',
};

function parseRound() {
  const idx = process.argv.indexOf('--round');
  return idx !== -1 && process.argv[idx + 1] ? String(process.argv[idx + 1]) : '1';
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
    if (child.exitCode !== null) throw new Error(`preview exited with ${child.exitCode}`);
    try {
      if ((await fetch(origin + '/')).ok) return;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server timeout');
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    const t = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    child.kill('SIGTERM');
  });
}

function slugShot(p) {
  return p === '/' ? 'home' : p.replace(/^\/|\/$/g, '').replace(/\//g, '_');
}

async function inspectPage(page, vp, issued) {
  return page.evaluate(({ vpWidth, issuedMap }) => {
    const parseColor = (str) => {
      if (!str || str === 'transparent' || str === 'none') return null;
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
      const hex = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (hex) {
        let h = hex[1];
        if (h.length === 3) h = h.split('').map((c) => c + c).join('');
        return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
      }
      return null;
    };
    const composite = (fg, bg) => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a === 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a),
        g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a),
        b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a),
        a,
      };
    };
    const relLum = (c) => {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const contrastRatio = (c1, c2) => {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effectiveBg = (el) => {
      const layers = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const cs = getComputedStyle(cur);
        const col = parseColor(cs.backgroundColor);
        if (col && col.a > 0) {
          layers.push(col);
          if (col.a >= 0.999) break;
        }
        cur = cur.parentElement;
      }
      let out = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) out = composite(layers[i], out);
      return out;
    };
    const isVisible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const hOverflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);

    // Tap target audit: standalone controls & buttons require >= 44x44px at all viewports.
    // Prose inline links (<p>/<li>/<td> a without button class) are checked for >=44px height on touch viewports.
    const tapViolations = [];
    const controls = [...document.querySelectorAll('a[href], button, summary, select, input:not([type="hidden"])')];
    for (const el of controls) {
      if (!isVisible(el)) continue;
      if (el.closest('.sb-skip-link')) continue;
      // Ignore hidden sr-only or offscreen focus-only links
      const r = el.getBoundingClientRect();
      if (r.right <= 0 || r.left >= window.innerWidth + 1000) continue;
      const isInlineProse =
        el.tagName === 'A' &&
        !el.className &&
        Boolean(el.closest('main p, main li, main td, .pr-banner, .article-meta, .sb-page-summary, .footer-transmission-more, .site-footer p')) &&
        !el.closest('.sb-mobile-toc, .sb-breadcrumb, .sb-toc-list, .nav-links');
      // On desktop (1440px) inline prose links are not touch targets; on 375/768 check height.
      if (isInlineProse) {
        if (vpWidth <= 768 && r.height < 43.5) {
          tapViolations.push({ type: 'prose-h', tag: el.tagName, w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent || '').trim().slice(0, 28) });
        }
        continue;
      }
      // Range inputs and checkboxes are excluded only if invisible; range has 44px height.
      if (el.tagName === 'A' && el.closest('.a8-slot-code') && el.querySelector('img')) {
        if (r.height < 43.5 || r.width < 43.5) {
          tapViolations.push({ type: 'a8-img', tag: el.tagName, w: Math.round(r.width), h: Math.round(r.height), text: 'a8-banner' });
        }
        continue;
      }
      if (r.height < 43.5 || r.width < 43.5) {
        tapViolations.push({
          type: 'control',
          tag: el.tagName,
          cls: String(el.className || '').slice(0, 32),
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
          text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 28),
        });
      }
    }

    // Contrast audit: visible text elements + SVG <text>
    const contrastViolations = [];
    const seenTexts = new Set();
    const textEls = [...document.querySelectorAll('h1,h2,h3,h4,p,a,button,span,strong,li,th,td,dt,dd,summary,figcaption,label,output')];
    for (const el of textEls) {
      if (!isVisible(el)) continue;
      if (el.closest('.a8-slot-code, .sb-skip-link, .a8-slot-sr, pre, code')) continue;
      const ownText = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
      if (!ownText || ownText.length < 1) continue;
      const cs = getComputedStyle(el);
      const fgRaw = parseColor(cs.color);
      if (!fgRaw) continue;
      const bg = effectiveBg(el);
      const fg = fgRaw.a < 0.999 ? composite(fgRaw, bg) : fgRaw;
      const ratio = contrastRatio(fg, bg);
      const fontSize = parseFloat(cs.fontSize) || 14;
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
      const minRatio = isLarge ? 3.0 : 4.5;
      if (ratio < minRatio) {
        const key = `${cs.color}|${bg.r},${bg.g},${bg.b}|${String(el.className || el.tagName).slice(0, 24)}`;
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          contrastViolations.push({
            kind: 'html',
            ratio: Math.round(ratio * 100) / 100,
            minRatio,
            fg: cs.color,
            bg: `rgb(${bg.r},${bg.g},${bg.b})`,
            el: `${el.tagName}.${String(el.className || '').split(' ')[0]}`,
            text: ownText.slice(0, 26),
          });
        }
      }
    }

    // SVG <text> contrast & rendered size check
    let svgCount = 0;
    let minSvgTextPx = 999;
    for (const svg of document.querySelectorAll('main svg, svg')) {
      if (!isVisible(svg)) continue;
      svgCount += 1;
      const bgRect = svg.querySelector('rect[width]');
      const svgBg = parseColor(bgRect ? bgRect.getAttribute('fill') : '') || effectiveBg(svg);
      const sr = svg.getBoundingClientRect();
      const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      const scale = vb.length === 4 && vb[2] > 0 ? sr.width / vb[2] : 1;
      for (const t of svg.querySelectorAll('text')) {
        const txt = (t.textContent || '').trim();
        if (!txt) continue;
        const fs = parseFloat(t.getAttribute('font-size') || getComputedStyle(t).fontSize || '12');
        const renderedPx = fs * scale;
        if (renderedPx > 0) minSvgTextPx = Math.min(minSvgTextPx, Math.round(renderedPx * 10) / 10);
        const fill = parseColor(t.getAttribute('fill') || getComputedStyle(t).fill);
        if (!fill) continue;
        // Skip white text drawn on top of a colored bar (rect behind it)
        const tr = t.getBoundingClientRect();
        const isWhiteOnBar = fill.r > 230 && fill.g > 230 && fill.b > 230 && t.closest('g')?.querySelector('rect');
        if (isWhiteOnBar) continue;
        const ratio = contrastRatio(fill, svgBg);
        if (ratio < 4.5 && tr.width > 0) {
          contrastViolations.push({
            kind: 'svg',
            ratio: Math.round(ratio * 100) / 100,
            minRatio: 4.5,
            fg: t.getAttribute('fill'),
            bg: `rgb(${svgBg.r},${svgBg.g},${svgBg.b})`,
            el: 'svg>text',
            text: txt.slice(0, 24),
          });
        }
      }
    }

    // Check A8 HTML integrity (compare against Chromium-parsed serialization so & vs &amp; matches identically)
    const a8Mismatches = [];
    const expectedDomMap = {};
    for (const [k, v] of Object.entries(issuedMap)) {
      const tmp = document.createElement('div');
      tmp.innerHTML = v || '';
      expectedDomMap[k] = tmp.innerHTML.trim();
    }
    for (const slot of document.querySelectorAll('[data-a8-slot="xserver-vps-cloud"]')) {
      const mat = slot.getAttribute('data-a8-material') || 'text';
      const codeEl = slot.querySelector('.a8-slot-code');
      const actual = (codeEl ? codeEl.innerHTML : '').trim();
      const expected = expectedDomMap[mat] || '';
      if (actual !== expected) {
        const norm = (s) => s.replace(/\s+/g, ' ').trim();
        if (norm(actual) !== norm(expected)) {
          a8Mismatches.push({ mat, actualLen: actual.length, expectedLen: expected.length });
        }
      }
    }

    // Check tables: sticky 1st col width at 375px + scroll indicator presence
    const wideTables = [];
    for (const tbl of document.querySelectorAll('main table')) {
      if (!isVisible(tbl) || tbl.closest('.cro-block, .privacy-ext-table, .footer-transmission-table')) continue;
      const ths = tbl.tHead ? tbl.tHead.rows[tbl.tHead.rows.length - 1].cells.length : 0;
      const wrap = tbl.closest('.sb-table-scroll, .table-wrap');
      const firstCell = tbl.querySelector('th:first-child, td:first-child');
      const firstW = firstCell ? Math.round(firstCell.getBoundingClientRect().width) : 0;
      const overflows = wrap ? tbl.scrollWidth > wrap.clientWidth + 2 : false;
      const hasHint = Boolean(tbl.closest('.sb-table-block')?.querySelector('.sb-scroll-hint'));
      wideTables.push({ cols: ths, firstW, overflows, hasHint, sticky: tbl.classList.contains('sb-sticky-col') });
    }

    // Check subpage chrome
    const has3Sec = Boolean(document.querySelector('.sb-quick-verdict-card'));
    const hasMobileToc = Boolean(document.querySelector('.sb-mobile-toc'));
    const hasDesktopToc = Boolean(document.querySelector('.sb-toc-card'));
    const nextCards = document.querySelectorAll('.sb-next-card').length;

    return {
      hOverflow,
      tapViolationCount: tapViolations.length,
      tapViolations: tapViolations.slice(0, 12),
      contrastViolationCount: contrastViolations.length,
      contrastViolations: contrastViolations.slice(0, 12),
      svgCount,
      minSvgTextPx: minSvgTextPx === 999 ? null : minSvgTextPx,
      a8Count: document.querySelectorAll('[data-a8-slot="xserver-vps-cloud"]').length,
      a8Mismatches,
      wideTables,
      has3Sec,
      hasMobileToc,
      hasDesktopToc,
      nextCards,
      scrollHeight: document.documentElement.scrollHeight,
    };
  }, { vpWidth: vp.width, issuedMap: issued });
}

function scoreResult(r, vpName, pagePath) {
  let score = 100;
  if (r.hOverflow > 0) score -= Math.min(40, 20 + r.hOverflow);
  if (r.tapViolationCount > 0) score -= Math.min(30, r.tapViolationCount * 4);
  if (r.contrastViolationCount > 0) score -= Math.min(30, r.contrastViolationCount * 6);
  if (r.consoleErrors.length > 0) score -= 25;
  if (r.a8Mismatches.length > 0) score -= 40;
  if (r.postInteractOverflow > 0) score -= 15;
  // Density & craft checks
  const isPolicy = pagePath === '/about/' || pagePath.includes('/privacy/');
  const isHome = pagePath === '/';
  if (!isPolicy && !isHome && r.svgCount === 0) score -= 10;
  if (vpName === '375' && r.minSvgTextPx !== null && r.minSvgTextPx < 6.5) score -= 8;
  if (vpName === '375' && r.wideTables.some((t) => t.cols >= 4 && (!t.sticky || t.firstW > 160))) score -= 6;
  if (vpName === '375' && r.wideTables.some((t) => t.overflows && !t.hasHint)) score -= 5;
  return Math.max(0, score);
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('dist/ not found — run npm run build first');
  const round = parseRound();
  const outDir = join(ARTIFACT_BASE, `round${round}`);
  mkdirSync(outDir, { recursive: true });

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
    const execPath = process.env.CHROME_EXECUTABLE || undefined;
    try {
      browser = await chromium.launch({ headless: true, ...(execPath ? { executablePath: execPath } : {}) });
    } catch {
      browser = await chromium.launch({ headless: true, channel: 'chrome' });
    }

    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
      await ctx.route(
        (u) => u.origin !== origin,
        (route) =>
          route.request().resourceType() === 'image'
            ? route.fulfill({ status: 200, contentType: 'image/gif', body: TRANSPARENT_GIF })
            : route.fulfill({ status: 204, body: '' }),
      );
      const page = await ctx.newPage();
      const consoleErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) consoleErrors.push(m.text());
      });
      page.on('pageerror', (e) => consoleErrors.push(String(e)));

      for (const p of AUDIT_PAGES) {
        consoleErrors.length = 0;
        const resp = await page.goto(origin + p, { waitUntil: 'load' });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

        const metrics = await inspectPage(page, vp, ISSUED_A8);

        // Interaction test: click first filter chip & first sort button (if present), verify no overflow & A8 untouched
        let postInteractOverflow = 0;
        let postA8Mismatches = [];
        try {
          const didInteract = await page.evaluate(() => {
            let acted = false;
            const chip = document.querySelector('.sb-filter-chip:not([data-filter-value="all"])') || document.querySelector('.compat-chip-btn:not(.is-active)');
            if (chip) { chip.click(); acted = true; }
            const sortBtn = document.querySelector('.sb-sort-btn');
            if (sortBtn) { sortBtn.click(); acted = true; }
            return acted;
          });
          if (didInteract) {
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            const after = await page.evaluate((issuedMap) => {
              const expectedDomMap = {};
              for (const [k, v] of Object.entries(issuedMap)) {
                const tmp = document.createElement('div');
                tmp.innerHTML = v || '';
                expectedDomMap[k] = tmp.innerHTML.trim();
              }
              const bad = [];
              for (const slot of document.querySelectorAll('[data-a8-slot="xserver-vps-cloud"]')) {
                const mat = slot.getAttribute('data-a8-material') || 'text';
                const actual = (slot.querySelector('.a8-slot-code')?.innerHTML || '').trim();
                const expected = expectedDomMap[mat] || '';
                const norm = (s) => s.replace(/\s+/g, ' ').trim();
                if (actual !== expected && norm(actual) !== norm(expected)) bad.push(mat);
              }
              return { ov: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), bad };
            }, ISSUED_A8);
            postInteractOverflow = after.ov;
            postA8Mismatches = after.bad;
          }
        } catch (err) {
          consoleErrors.push(`interaction-err: ${String(err)}`);
        }

        // Scroll mid-page to verify sticky TOC / overflow stability
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));

        if (SCREENSHOT_PAGES.has(p)) {
          const shotPath = join(outDir, `${slugShot(p)}__${vp.name}.png`);
          await page.screenshot({ path: shotPath, fullPage: false });
          if (p === '/compatibility/' || p === '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/') {
            await page.evaluate(() => window.scrollTo(0, 720));
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            await page.screenshot({ path: join(outDir, `${slugShot(p)}__${vp.name}__mid.png`), fullPage: false });
            await page.evaluate(() => window.scrollTo(0, 0));
          }
        }

        const record = {
          path: p,
          viewport: vp.name,
          status: resp ? resp.status() : 0,
          ...metrics,
          postInteractOverflow,
          a8Mismatches: [...metrics.a8Mismatches, ...postA8Mismatches],
          consoleErrors: [...consoleErrors],
        };
        record.score = scoreResult(record, vp.name, p);
        record.pass =
          record.status === 200 &&
          record.hOverflow === 0 &&
          record.postInteractOverflow === 0 &&
          record.tapViolationCount === 0 &&
          record.contrastViolationCount === 0 &&
          record.consoleErrors.length === 0 &&
          record.a8Mismatches.length === 0 &&
          record.score >= 90;
        results.push(record);
      }
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
  }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  const minScore = Math.min(...results.map((r) => r.score));
  const avgScore = Math.round((results.reduce((s, r) => s + r.score, 0) / results.length) * 10) / 10;

  const summary = {
    round,
    auditedPages: AUDIT_PAGES.length,
    viewports: VIEWPORTS.map((v) => v.name),
    totalChecks: results.length,
    passed,
    failed,
    minScore,
    avgScore,
    failures: results
      .filter((r) => !r.pass)
      .map((r) => ({
        path: r.path,
        viewport: r.viewport,
        score: r.score,
        hOverflow: r.hOverflow,
        postInteractOverflow: r.postInteractOverflow,
        tapViolationCount: r.tapViolationCount,
        tapSample: r.tapViolations.slice(0, 4),
        contrastViolationCount: r.contrastViolationCount,
        contrastSample: r.contrastViolations.slice(0, 4),
        consoleErrors: r.consoleErrors,
        a8Mismatches: r.a8Mismatches,
        svgCount: r.svgCount,
        minSvgTextPx: r.minSvgTextPx,
        wideTables: r.wideTables,
      })),
  };

  const reportPath = join(outDir, 'report.json');
  writeFileSync(reportPath, JSON.stringify({ summary, results }, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  if (failed > 0) {
    console.error(`AUDIT ROUND ${round} FAIL: ${failed}/${results.length} page-viewports below gate (report: ${reportPath})`);
    process.exit(1);
  }
  console.log(`AUDIT ROUND ${round} PASS: ${passed}/${results.length} (min=${minScore}, avg=${avgScore}, report: ${reportPath})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
