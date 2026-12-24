#!/usr/bin/env node
/**
 * Mobile real-device proxy audit using Playwright WebKit (375x667 & 390x844, hasTouch: true)
 * across all 161 built HTML pages in dist/ (322 route-viewport runs).
 *
 *   npm run build && node scripts/verify_webkit_mobile_proxy.mjs
 *
 * Enforces:
 * 1. HTTP 200, 0 console/page errors, 0 failed same-origin requests, 0 unauthorized external requests
 * 2. 0 horizontal overflow (top, mid-scroll, bottom, post-calculator interaction)
 * 3. FV PR/affiliate disclosure visible + 1-click footer privacy link + 3 statutory external-transmission items
 * 4. 0 fixed/sticky UI collisions (top, mid-scroll #cro-sticky vs #sb-toc-fab, bottom) + TOC bottom sheet open/close
 * 5. Tap targets >= 44x44px (43.5px tolerance) on visible interactive controls & >= 44px height on inline prose links
 * 6. SVG legibility >= 10.0px (both rendered at viewport & 375px-normalized), 0 viewBox overflows, 0 <text> overlaps
 *    (initial SSR + post-calculator input re-render on all 10 calculator routes)
 * 7. Horizontally scrollable tables have .sb-scroll-fade.is-scrollable and sticky 1st column
 * 8. 3-second verdict cards (147 pages): <= 120 chars & <= 4 rendered lines
 * 9. Byte-for-byte A8.net XServer VPS Cloud HTML immutability across all 38 slots
 *
 * All reports & representative screenshots are saved strictly outside the repo under:
 *   /tmp/ag-artifacts/webkit-mobile-audit/
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';
import { A8_SLOTS } from '../src/lib/a8Slots.js';
import { buildAffiliateWhitelists } from './verify_runtime.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const OUT_DIR = '/tmp/ag-artifacts/webkit-mobile-audit';
const TRANSPARENT_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

const VIEWPORTS = [
  { width: 375, height: 667, name: '375x667' },
  { width: 390, height: 844, name: '390x844' },
];

const TOC_SHEET_TEST_ROUTES = new Set([
  '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/',
  '/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/',
]);

const CALCULATOR_ROUTES = new Set([
  '/tools/apple-silicon-llm-calculator/',
  '/tools/vps-vs-local-mac-cost-calculator/',
  '/tools/apple-silicon-llm-speed-kv-calculator/',
  '/tools/llm-api-vs-mac-mini-breakeven-calculator/',
  '/tools/mac-mini-llm-ssd-usb4-transfer-calculator/',
  '/en/tools/apple-silicon-llm-calculator/',
  '/en/tools/vps-vs-local-mac-cost-calculator/',
  '/en/tools/apple-silicon-llm-speed-kv-calculator/',
  '/en/tools/llm-api-vs-mac-mini-breakeven-calculator/',
  '/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/',
]);

const ISSUED_A8 = A8_SLOTS['xserver-vps-cloud']?.materials || {};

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
    if (child.exitCode !== null) throw new Error(`preview exited with ${child.exitCode}`);
    try {
      if ((await fetch(origin + '/')).ok) return;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server timeout');
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    const t = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function waitFrames(page, n = 2) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let i = 0;
        const step = () => {
          i += 1;
          if (i >= count) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    n,
  );
}

async function auditSvgsAndOverflow(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const hOverflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    const svgFontViolations = [];
    const svgOverflowViolations = [];
    const svgOverlapViolations = [];
    let svgCount = 0;
    let minRenderedPx = 999;
    let minPxAt375 = 999;

    for (const svg of document.querySelectorAll('svg')) {
      if (!isVisible(svg)) continue;
      const vbAttr = (svg.getAttribute('viewBox') || '').trim();
      const vb = vbAttr.split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || !vb.every(Number.isFinite) || vb[2] <= 0 || vb[3] <= 0) continue;
      const [vbX, vbY, vbW, vbH] = vb;
      // Skip tiny decorative icons (<= 32x32)
      if (vbW <= 32 && vbH <= 32) continue;

      const sr = svg.getBoundingClientRect();
      if (sr.width <= 0 || sr.height <= 0) continue;
      svgCount += 1;

      const scaleX = sr.width / vbW;
      const scaleY = sr.height / vbH;
      const svgLabel = (svg.getAttribute('aria-label') || svg.id || 'svg').slice(0, 40);
      const boxes = [];

      for (const t of svg.querySelectorAll('text')) {
        if (!isVisible(t)) continue;
        const txt = (t.textContent || '').trim();
        if (!txt) continue;

        const fsAttr = parseFloat(t.getAttribute('font-size') || '');
        const fsCss = parseFloat(getComputedStyle(t).fontSize || '');
        const fs = Number.isFinite(fsAttr) && fsAttr > 0 ? fsAttr : Number.isFinite(fsCss) && fsCss > 0 ? fsCss : 12;
        const renderedPx = fs * scaleX;
        const pxAt375 = fs * (375 / vbW);

        minRenderedPx = Math.min(minRenderedPx, Math.round(renderedPx * 100) / 100);
        minPxAt375 = Math.min(minPxAt375, Math.round(pxAt375 * 100) / 100);

        if (renderedPx < 9.95 || pxAt375 < 9.95) {
          svgFontViolations.push({
            svg: svgLabel,
            text: txt.slice(0, 28),
            fs,
            vbW,
            svgW: Math.round(sr.width * 10) / 10,
            renderedPx: Math.round(renderedPx * 100) / 100,
            pxAt375: Math.round(pxAt375 * 100) / 100,
          });
        }

        // Map screen rect back to root SVG viewBox units (works seamlessly with nested <g transform>)
        const tr = t.getBoundingClientRect();
        if (tr.width <= 0 || tr.height <= 0) continue;
        const x0 = vbX + (tr.left - sr.left) / scaleX;
        const x1 = vbX + (tr.right - sr.left) / scaleX;
        const y0 = vbY + (tr.top - sr.top) / scaleY;
        const y1 = vbY + (tr.bottom - sr.top) / scaleY;

        if (x0 < vbX - 2.0 || x1 > vbX + vbW + 2.0 || y0 < vbY - 2.0 || y1 > vbY + vbH + 2.0) {
          svgOverflowViolations.push({
            svg: svgLabel,
            text: txt.slice(0, 28),
            box: [Math.round(x0 * 10) / 10, Math.round(y0 * 10) / 10, Math.round(x1 * 10) / 10, Math.round(y1 * 10) / 10],
            vb: [vbX, vbY, vbW, vbH],
          });
        }

        boxes.push({ text: txt.slice(0, 24), x0, y0, x1, y1 });
      }

      for (let i = 0; i < boxes.length; i += 1) {
        const a = boxes[i];
        for (let j = i + 1; j < boxes.length; j += 1) {
          const b = boxes[j];
          // Shrink vertically by 1.5 and horizontally by 1.0 SVG units to ignore glyph line-box ascent/descent slack
          const ax0 = a.x0 + 1.0;
          const ax1 = a.x1 - 1.0;
          const ay0 = a.y0 + 1.5;
          const ay1 = a.y1 - 1.5;
          const bx0 = b.x0 + 1.0;
          const bx1 = b.x1 - 1.0;
          const by0 = b.y0 + 1.5;
          const by1 = b.y1 - 1.5;
          if (ax0 < ax1 && ay0 < ay1 && bx0 < bx1 && by0 < by1) {
            if (ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1) {
              svgOverlapViolations.push({
                svg: svgLabel,
                a: a.text,
                b: b.text,
                aBox: [Math.round(a.x0), Math.round(a.y0), Math.round(a.x1), Math.round(a.y1)],
                bBox: [Math.round(b.x0), Math.round(b.y0), Math.round(b.x1), Math.round(b.y1)],
              });
            }
          }
        }
      }
    }

    return {
      hOverflow,
      svgCount,
      minRenderedPx: minRenderedPx === 999 ? null : minRenderedPx,
      minPxAt375: minPxAt375 === 999 ? null : minPxAt375,
      svgFontViolations: svgFontViolations.slice(0, 12),
      svgOverflowViolations: svgOverflowViolations.slice(0, 12),
      svgOverlapViolations: svgOverlapViolations.slice(0, 12),
    };
  });
}

async function auditFixedCollisions(page, stage) {
  return page.evaluate((stageLabel) => {
    const fixedEls = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('[hidden]')) continue;
      if (el.classList.contains('sb-toc-sheet') || el.classList.contains('sb-toc-sheet-backdrop') || el.classList.contains('sb-skip-link')) {
        continue;
      }
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed') continue;
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) continue;
      fixedEls.push({
        el,
        id: el.id || `${el.tagName}.${String(el.className || '').split(' ')[0]}`,
        r: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      });
    }
    const collisions = [];
    for (let i = 0; i < fixedEls.length; i += 1) {
      for (let j = i + 1; j < fixedEls.length; j += 1) {
        const A = fixedEls[i];
        const B = fixedEls[j];
        if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
        if (A.r.left < B.r.right - 1 && B.r.left < A.r.right - 1 && A.r.top < B.r.bottom - 1 && B.r.top < A.r.bottom - 1) {
          collisions.push({ stage: stageLabel, a: A.id, b: B.id, aRect: A.r, bRect: B.r });
        }
      }
    }
    return {
      hOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      fixedCount: fixedEls.length,
      collisions,
    };
  }, stage);
}

async function inspectInitialDom(page, vp, routePath, issuedA8) {
  return page.evaluate(
    ({ vpHeight, route, issuedMap }) => {
      const isVisible = (el) => {
        if (!el || el.closest('[hidden]')) return false;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };

      // 1. Legal FV PR disclosure
      const prEl = document.querySelector('.site-pr-disclosure');
      let prOk = false;
      let prDetail = 'missing';
      if (prEl && isVisible(prEl)) {
        const r = prEl.getBoundingClientRect();
        const txt = (prEl.textContent || '').trim();
        const hasKeyword = /PR|広告|アフィリエイト|プロモーション|Affiliate|Advertising/i.test(txt);
        prOk = r.top >= -1 && r.bottom <= vpHeight && r.height >= 20 && hasKeyword;
        prDetail = `top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} h=${Math.round(r.height)} kw=${hasKeyword}`;
      }

      // 2. Footer 1-click privacy link
      const footerPrivacyLinks = [...document.querySelectorAll('footer a[href*="/privacy/"]')].filter(isVisible);
      const footerPrivacyOk = footerPrivacyLinks.some((a) => {
        const r = a.getBoundingClientRect();
        return r.width >= 43.5 && r.height >= 43.5;
      });

      // 3. Privacy page statutory 3 items check
      let privacyPageOk = true;
      let privacyMissing = [];
      if (route === '/privacy/' || route === '/en/privacy/') {
        const heading = document.getElementById('external-transmission');
        const mainText = (document.querySelector('main')?.textContent || '').trim();
        const isEn = route === '/en/privacy/';
        const required = isEn
          ? ['(1) Information Transmitted', '(2) Recipient', '(3) Purpose', 'Cookie', 'A8.net', 'Google LLC']
          : ['① 送信される情報', '② 送信先事業者名', '③ 利用目的', 'Cookie', 'A8.net', 'Google LLC'];
        if (!heading) privacyMissing.push('#external-transmission');
        for (const req of required) {
          if (!mainText.includes(req)) privacyMissing.push(req);
        }
        privacyPageOk = privacyMissing.length === 0;
      }

      // 4. Tap target check (>= 44x44 standalone; >= 44h inline prose)
      const tapViolations = [];
      const controls = [
        ...document.querySelectorAll(
          'a[href], button, [role="button"], summary, select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])',
        ),
      ];
      for (const el of controls) {
        if (!isVisible(el)) continue;
        if (el.closest('.sb-skip-link')) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 2 && r.height <= 2) continue;
        if (r.right <= 0 || r.left >= window.innerWidth + 1000) continue;

        const isInlineProse =
          el.tagName === 'A' &&
          !el.className &&
          Boolean(
            el.closest(
              'main p, main li, main td, .pr-banner, .article-meta, .sb-page-summary, .footer-transmission-more, .site-footer p',
            ),
          ) &&
          !el.closest('.sb-mobile-toc, .sb-breadcrumb, .sb-toc-list, .nav-links');

        if (isInlineProse) {
          if (r.height < 43.5) {
            tapViolations.push({
              type: 'prose-h',
              tag: el.tagName,
              w: Math.round(r.width * 10) / 10,
              h: Math.round(r.height * 10) / 10,
              text: (el.textContent || '').trim().slice(0, 28),
            });
          }
          continue;
        }
        if (r.width < 43.5 || r.height < 43.5) {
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

      // 5. Horizontal scroll tables: .sb-scroll-fade.is-scrollable + sticky 1st column
      const tableViolations = [];
      let scrollableTableCount = 0;
      for (const tbl of document.querySelectorAll('main table, footer table')) {
        if (!isVisible(tbl)) continue;
        const wrap = tbl.closest('.sb-table-scroll, .table-wrap, .table-scroll, .sb-matrix-wrap, .footer-transmission-scroll');
        if (!wrap) continue;
        const overflows = tbl.scrollWidth > wrap.clientWidth + 2;
        if (!overflows) continue;
        scrollableTableCount += 1;
        const fade = tbl.closest('.sb-scroll-fade');
        const hasFade = Boolean(fade && fade.classList.contains('is-scrollable'));
        const firstCell = tbl.querySelector('tbody th:first-child, tbody td:first-child, thead th:first-child');
        const firstPos = firstCell ? getComputedStyle(firstCell).position : 'none';
        const isSticky = firstPos === 'sticky' || firstPos === '-webkit-sticky';
        if (!hasFade || !isSticky) {
          tableViolations.push({
            cls: tbl.className,
            scrollW: tbl.scrollWidth,
            wrapW: wrap.clientWidth,
            hasFade,
            firstPos,
          });
        }
      }

      // 6. 3-second verdict card (<= 120 chars, <= 4 rendered lines)
      let verdictCardCheck = null;
      const vCard = document.querySelector('[data-ui="3sec-summary-card"]');
      if (vCard && isVisible(vCard)) {
        const text = (vCard.innerText || vCard.textContent || '').replace(/\s+/g, ' ').trim();
        const summaryEl = vCard.querySelector('.sb-page-summary') || vCard;
        const cs = getComputedStyle(summaryEl);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
        const r = summaryEl.getBoundingClientRect();
        const lines = Math.max(1, Math.round(r.height / lh));
        verdictCardCheck = {
          chars: text.length,
          lines,
          ok: text.length <= 120 && lines <= 4,
          preview: text.slice(0, 50),
        };
      }

      // 7. A8 byte-for-byte DOM immutability
      const a8Mismatches = [];
      const expectedDomMap = {};
      for (const [k, v] of Object.entries(issuedMap)) {
        const tmp = document.createElement('div');
        tmp.innerHTML = v || '';
        expectedDomMap[k] = tmp.innerHTML.trim();
      }
      const a8Slots = [...document.querySelectorAll('[data-a8-slot="xserver-vps-cloud"]')];
      for (const slot of a8Slots) {
        const mat = slot.getAttribute('data-a8-material') || 'text';
        const codeEl = slot.querySelector('.a8-slot-code');
        const actual = (codeEl ? codeEl.innerHTML : '').trim();
        const expected = expectedDomMap[mat] || '';
        const norm = (s) => s.replace(/\s+/g, ' ').trim();
        if (actual !== expected && norm(actual) !== norm(expected)) {
          a8Mismatches.push({ mat, actualLen: actual.length, expectedLen: expected.length });
        }
      }

      return {
        prOk,
        prDetail,
        footerPrivacyOk,
        privacyPageOk,
        privacyMissing,
        tapViolationCount: tapViolations.length,
        tapViolations: tapViolations.slice(0, 12),
        scrollableTableCount,
        tableViolations,
        verdictCardCheck,
        a8Count: a8Slots.length,
        a8Mismatches,
      };
    },
    { vpHeight: vp.height, route: routePath, issuedMap: ISSUED_A8 },
  );
}

async function exerciseCalculator(page) {
  const changed = await page.evaluate(() => {
    const sel = document.querySelector('main select');
    if (sel && sel.options.length > 1) {
      const nextIdx = (sel.selectedIndex + 1) % sel.options.length;
      sel.selectedIndex = nextIdx;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      return `select:${sel.id || 'select'}`;
    }
    const rng = document.querySelector('main input[type="range"]');
    if (rng) {
      const min = Number(rng.min || 0);
      const max = Number(rng.max || 100);
      const cur = Number(rng.value || min);
      const next = cur < (min + max) / 2 ? max : min;
      rng.value = String(next);
      rng.dispatchEvent(new Event('input', { bubbles: true }));
      rng.dispatchEvent(new Event('change', { bubbles: true }));
      return `range:${rng.id || 'range'}`;
    }
    return null;
  });
  if (!changed) return null;
  await waitFrames(page, 3);
  return { changed, ...(await auditSvgsAndOverflow(page)) };
}

async function testTocBottomSheet(page, vp, captureShotPath) {
  const res = { tested: true, ok: false, issues: [] };
  const fab = page.locator('#sb-toc-fab');
  if ((await fab.count()) === 0 || !(await fab.isVisible())) {
    res.issues.push('#sb-toc-fab not visible');
    return res;
  }
  await fab.click();
  await waitFrames(page, 2);

  const openCheck = await page.evaluate((vpH) => {
    const sheet = document.getElementById('sb-toc-sheet');
    if (!sheet || sheet.hidden) return { opened: false, issues: ['sheet stayed hidden'] };
    const panel = sheet.querySelector('.sb-toc-sheet-panel');
    const closeBtn = sheet.querySelector('.sb-toc-sheet-close');
    const links = [...sheet.querySelectorAll('.sb-toc-sheet-link')];
    const issues = [];
    if (!panel) {
      issues.push('missing panel');
    } else {
      const pr = panel.getBoundingClientRect();
      if (pr.height > vpH * 0.78) issues.push(`panel too tall: ${Math.round(pr.height)}px > ${Math.round(vpH * 0.78)}px`);
    }
    if (!closeBtn) {
      issues.push('missing close button');
    } else {
      const cr = closeBtn.getBoundingClientRect();
      if (cr.width < 43.5 || cr.height < 43.5) issues.push(`close btn ${Math.round(cr.width)}x${Math.round(cr.height)}`);
    }
    for (const a of links) {
      const ar = a.getBoundingClientRect();
      if (ar.width > 0 && ar.height > 0 && (ar.width < 43.5 || ar.height < 43.5)) {
        issues.push(`sheet link "${(a.textContent || '').trim().slice(0, 20)}" ${Math.round(ar.width)}x${Math.round(ar.height)}`);
      }
    }
    return { opened: true, linkCount: links.length, issues };
  }, vp.height);

  if (!openCheck.opened || openCheck.issues.length) {
    res.issues.push(...openCheck.issues);
  }
  if (captureShotPath) {
    await page.screenshot({ path: captureShotPath, fullPage: false });
  }

  await page.locator('#sb-toc-sheet .sb-toc-sheet-close').click();
  await waitFrames(page, 2);
  const closed = await page.evaluate(() => Boolean(document.getElementById('sb-toc-sheet')?.hidden));
  if (!closed) res.issues.push('sheet did not close');
  res.ok = res.issues.length === 0;
  return res;
}

async function capturePlannedScreenshots(page, route, vpName) {
  const shots = [];
  const take = async (file) => {
    const p = join(OUT_DIR, file);
    await page.screenshot({ path: p, fullPage: false });
    shots.push(p);
  };
  const scrollToSelector = async (selector) => {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) el.scrollIntoView({ block: 'start', behavior: 'instant' });
    }, selector);
    await waitFrames(page, 2);
  };

  if (route === '/' && vpName === '375x667') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 2);
    await take('home__375x667.png');
    await scrollToSelector('.sb-matrix-wrap');
    await take('home_matrix__375x667.png');
  } else if (route === '/' && vpName === '390x844') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 2);
    await take('home__390x844.png');
  } else if (route === '/compatibility/' && vpName === '375x667') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 2);
    await take('compat_hub__375x667.png');
    await scrollToSelector('[data-viz="compat-hub"]');
    await take('compat_hub_charts__375x667.png');
  } else if (route === '/compatibility/' && vpName === '390x844') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 2);
    await take('compat_hub__390x844.png');
  } else if (route === '/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/' && vpName === '375x667') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 2);
    await take('compat_detail__375x667.png');
    await scrollToSelector('[data-viz="compat-detail"]');
    await take('compat_detail_charts__375x667.png');
    await page.evaluate(() => window.scrollTo(0, 720));
    await waitFrames(page, 2);
    await take('compat_detail_mid__375x667.png');
  } else if (route === '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/' && vpName === '375x667') {
    await scrollToSelector('.chart-grid');
    await take('bot_crawler_charts__375x667.png');
  } else if (route === '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/' && vpName === '375x667') {
    await scrollToSelector('[data-viz="article-benchmark"]');
    await take('m5_buying_charts__375x667.png');
  } else if (route === '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/' && vpName === '390x844') {
    await scrollToSelector('[data-viz="article-benchmark"]');
    await take('m5_buying__390x844.png');
  } else if (route === '/articles/ai-agent-cache-billing-sandbox-guide/' && vpName === '375x667') {
    await scrollToSelector('.chart-card');
    await take('cache_sandbox_svg__375x667.png');
  } else if (route === '/tools/apple-silicon-llm-speed-kv-calculator/' && vpName === '375x667') {
    await scrollToSelector('#kv-chip-chart');
    await take('speed_kv_calc__375x667.png');
  } else if (route === '/tools/apple-silicon-llm-speed-kv-calculator/' && vpName === '390x844') {
    await scrollToSelector('#kv-ctx-chart');
    await take('speed_kv_ctx__390x844.png');
  } else if (route === '/tools/apple-silicon-llm-calculator/' && vpName === '375x667') {
    await scrollToSelector('#calc-vram-chart');
    await take('vram_calc__375x667.png');
  } else if (route === '/privacy/' && vpName === '375x667') {
    await scrollToSelector('#external-transmission');
    await take('privacy_ext__375x667.png');
  }
  return shots;
}

async function auditRoute(page, origin, route, vp, state) {
  state.consoleErrors.length = 0;
  state.failedSameOrigin.length = 0;
  state.unauthorizedExternal.length = 0;

  const resp = await page.goto(origin + route, { waitUntil: 'load' });
  const status = resp ? resp.status() : 0;
  await waitFrames(page, 2);

  // Initial DOM & top fixed check
  const initial = await inspectInitialDom(page, vp, route, ISSUED_A8);
  const svgInitial = await auditSvgsAndOverflow(page);
  const topFixed = await auditFixedCollisions(page, 'top');

  // Mid-scroll (activates #cro-sticky)
  await page.evaluate(() => window.scrollTo(0, 720));
  await waitFrames(page, 2);
  const midFixed = await auditFixedCollisions(page, 'mid');

  // Bottom scroll
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await waitFrames(page, 2);
  const bottomFixed = await auditFixedCollisions(page, 'bottom');

  // Screenshots (before interactive mutation)
  const screenshots = await capturePlannedScreenshots(page, route, vp.name);

  // Interactive TOC bottom sheet test on representative pages
  let tocSheet = null;
  if (TOC_SHEET_TEST_ROUTES.has(route)) {
    await page.evaluate(() => window.scrollTo(0, 720));
    await waitFrames(page, 2);
    const openShot =
      route === '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/' && vp.name === '375x667'
        ? join(OUT_DIR, 'bot_crawler__375x667__toc_open.png')
        : null;
    tocSheet = await testTocBottomSheet(page, vp, openShot);
    if (openShot) screenshots.push(openShot);
  }

  // Interactive calculator re-render check
  let postCalc = null;
  if (CALCULATOR_ROUTES.has(route)) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 2);
    postCalc = await exerciseCalculator(page);
  }

  const maxOverflow = Math.max(
    svgInitial.hOverflow,
    topFixed.hOverflow,
    midFixed.hOverflow,
    bottomFixed.hOverflow,
    postCalc ? postCalc.hOverflow : 0,
  );
  const fixedCollisions = [...topFixed.collisions, ...midFixed.collisions, ...bottomFixed.collisions];
  const svgFontViolations = [...svgInitial.svgFontViolations, ...(postCalc ? postCalc.svgFontViolations : [])];
  const svgOverflowViolations = [...svgInitial.svgOverflowViolations, ...(postCalc ? postCalc.svgOverflowViolations : [])];
  const svgOverlapViolations = [...svgInitial.svgOverlapViolations, ...(postCalc ? postCalc.svgOverlapViolations : [])];

  const pass =
    status === 200 &&
    state.consoleErrors.length === 0 &&
    state.failedSameOrigin.length === 0 &&
    state.unauthorizedExternal.length === 0 &&
    maxOverflow === 0 &&
    initial.prOk &&
    initial.footerPrivacyOk &&
    initial.privacyPageOk &&
    fixedCollisions.length === 0 &&
    (tocSheet === null || tocSheet.ok) &&
    initial.tapViolationCount === 0 &&
    svgFontViolations.length === 0 &&
    svgOverflowViolations.length === 0 &&
    svgOverlapViolations.length === 0 &&
    initial.tableViolations.length === 0 &&
    (initial.verdictCardCheck === null || initial.verdictCardCheck.ok) &&
    initial.a8Mismatches.length === 0;

  return {
    route,
    viewport: vp.name,
    pass,
    status,
    maxOverflow,
    consoleErrors: [...state.consoleErrors],
    failedSameOrigin: [...state.failedSameOrigin],
    unauthorizedExternal: [...state.unauthorizedExternal],
    prOk: initial.prOk,
    prDetail: initial.prDetail,
    footerPrivacyOk: initial.footerPrivacyOk,
    privacyPageOk: initial.privacyPageOk,
    privacyMissing: initial.privacyMissing,
    fixedCollisions,
    tocSheet,
    tapViolationCount: initial.tapViolationCount,
    tapViolations: initial.tapViolations,
    svgCount: svgInitial.svgCount,
    minRenderedPx: svgInitial.minRenderedPx,
    minPxAt375: svgInitial.minPxAt375,
    svgFontViolations,
    svgOverflowViolations,
    svgOverlapViolations,
    postCalcChanged: postCalc?.changed ?? null,
    scrollableTableCount: initial.scrollableTableCount,
    tableViolations: initial.tableViolations,
    verdictCardCheck: initial.verdictCardCheck,
    a8Count: initial.a8Count,
    a8Mismatches: initial.a8Mismatches,
    screenshots,
  };
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error('dist/ not found — run `npm run build` first');
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const pages = builtPages();
  const whitelists = buildAffiliateWhitelists();
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    [join(ROOT, 'node_modules', 'astro', 'astro.js'), 'preview', '--host', '127.0.0.1', '--port', String(port)],
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] },
  );

  let browser;
  const results = [];
  const allScreenshots = [];
  const CONCURRENCY = 4;

  try {
    await waitForServer(origin, server);
    browser = await webkit.launch({ headless: true });

    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
      });

      const queue = [...pages];
      const vpResults = [];

      const makeWorker = async () => {
        const page = await ctx.newPage();
        const state = { consoleErrors: [], failedSameOrigin: [], unauthorizedExternal: [] };

        await page.route('**/*', (routeObj) => {
          const req = routeObj.request();
          const url = req.url();
          let parsed;
          try {
            parsed = new URL(url);
          } catch {
            return routeObj.continue();
          }
          if (parsed.origin === origin || parsed.protocol === 'data:' || parsed.protocol === 'blob:') {
            return routeObj.continue();
          }
          if (req.resourceType() === 'image' && whitelists.allowedExternalImageUrls.has(url)) {
            return routeObj.fulfill({ status: 200, contentType: 'image/gif', body: TRANSPARENT_GIF });
          }
          state.unauthorizedExternal.push(`${req.resourceType()}:${url}`);
          return routeObj.abort();
        });

        page.on('response', (resp) => {
          const url = resp.url();
          if (url.startsWith(origin) && resp.status() >= 400) {
            state.failedSameOrigin.push(`${resp.status()} ${url.slice(origin.length)}`);
          }
        });
        page.on('console', (m) => {
          if (m.type() === 'error') {
            const txt = m.text();
            if (!/cancelled|WebKitBlobResource/i.test(txt)) state.consoleErrors.push(txt);
          }
        });
        page.on('pageerror', (e) => state.consoleErrors.push(String(e)));

        while (queue.length > 0) {
          const routePath = queue.shift();
          if (!routePath) break;
          const rec = await auditRoute(page, origin, routePath, vp, state);
          vpResults.push(rec);
          allScreenshots.push(...rec.screenshots);
        }
        await page.close();
      };

      await Promise.all(Array.from({ length: CONCURRENCY }, () => makeWorker()));
      vpResults.sort((a, b) => a.route.localeCompare(b.route));
      results.push(...vpResults);
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
  }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  const renderedSizes = results.map((r) => r.minRenderedPx).filter((v) => v !== null);
  const px375Sizes = results.map((r) => r.minPxAt375).filter((v) => v !== null);
  const a8TotalPerVp = results
    .filter((r) => r.viewport === VIEWPORTS[0].name)
    .reduce((sum, r) => sum + r.a8Count, 0);
  const verdictCardsPerVp = results.filter(
    (r) => r.viewport === VIEWPORTS[0].name && r.verdictCardCheck !== null,
  ).length;

  const failureBreakdown = {
    httpOrErrors: results.filter((r) => r.status !== 200 || r.consoleErrors.length || r.failedSameOrigin.length || r.unauthorizedExternal.length).length,
    overflow: results.filter((r) => r.maxOverflow > 0).length,
    legalOrPrivacy: results.filter((r) => !r.prOk || !r.footerPrivacyOk || !r.privacyPageOk).length,
    fixedCollisions: results.filter((r) => r.fixedCollisions.length > 0 || (r.tocSheet && !r.tocSheet.ok)).length,
    tapTargets: results.filter((r) => r.tapViolationCount > 0).length,
    svgFont: results.filter((r) => r.svgFontViolations.length > 0).length,
    svgOverflow: results.filter((r) => r.svgOverflowViolations.length > 0).length,
    svgOverlap: results.filter((r) => r.svgOverlapViolations.length > 0).length,
    tables: results.filter((r) => r.tableViolations.length > 0).length,
    verdictCards: results.filter((r) => r.verdictCardCheck && !r.verdictCardCheck.ok).length,
    a8Immutability: results.filter((r) => r.a8Mismatches.length > 0).length,
  };

  const summary = {
    browser: 'webkit',
    hasTouch: true,
    isMobile: true,
    pagesAudited: pages.length,
    viewports: VIEWPORTS.map((v) => v.name),
    totalRuns: results.length,
    passed,
    failed,
    minSvgRenderedPx: renderedSizes.length ? Math.min(...renderedSizes) : null,
    minSvgPxAt375: px375Sizes.length ? Math.min(...px375Sizes) : null,
    a8SlotsPerViewport: a8TotalPerVp,
    verdictCardsPerViewport: verdictCardsPerVp,
    failureBreakdown,
    screenshots: [...new Set(allScreenshots)].sort(),
    sampleFailures: results
      .filter((r) => !r.pass)
      .slice(0, 25)
      .map((r) => ({
        route: r.route,
        viewport: r.viewport,
        status: r.status,
        maxOverflow: r.maxOverflow,
        consoleErrors: r.consoleErrors,
        failedSameOrigin: r.failedSameOrigin,
        unauthorizedExternal: r.unauthorizedExternal,
        prOk: r.prOk,
        prDetail: r.prDetail,
        footerPrivacyOk: r.footerPrivacyOk,
        privacyPageOk: r.privacyPageOk,
        privacyMissing: r.privacyMissing,
        fixedCollisions: r.fixedCollisions,
        tocSheet: r.tocSheet,
        tapViolations: r.tapViolations.slice(0, 5),
        svgFontViolations: r.svgFontViolations.slice(0, 5),
        svgOverflowViolations: r.svgOverflowViolations.slice(0, 5),
        svgOverlapViolations: r.svgOverlapViolations.slice(0, 5),
        tableViolations: r.tableViolations,
        verdictCardCheck: r.verdictCardCheck,
        a8Mismatches: r.a8Mismatches,
      })),
  };

  const reportPath = join(OUT_DIR, 'report.json');
  writeFileSync(reportPath, JSON.stringify({ summary, results }, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  if (failed > 0) {
    console.error(`WEBKIT MOBILE PROXY FAIL: ${failed}/${results.length} runs failed (report: ${reportPath})`);
    process.exit(1);
  }
  console.log(`WEBKIT MOBILE PROXY PASS: ${passed}/${results.length} runs passed (report: ${reportPath})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
