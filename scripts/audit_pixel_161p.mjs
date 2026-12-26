#!/usr/bin/env node
/**
 * Full 161-page x 375px / 1280px Playwright DOM Pixel Audit (Wave 3 Commit 1).
 *
 * Processes all 161 public built pages (excluding google*.html) in 25-page batches
 * (7 batches: 6x25 + 1x11) across 375x812 and 1280x800 viewports (322 runs).
 *
 * Strict safety guarantees:
 *   - Every non-local-origin request (*.a8.net, google-analytics.com, clarity.ms, etc.)
 *     is aborted via page.route() => external_live_requests === 0.
 *   - ZERO real clicks on any CTA or link (cta_real_clicks === 0); CTAs are inspected
 *     strictly via DOM geometry, boundingBox()/getBoundingClientRect(), and elementFromPoint().
 *
 * Checks per page x viewport:
 *   1. Horizontal overflow: document.documentElement.scrollWidth <= window.innerWidth (top/mid/bottom)
 *   2. CLS <= 0.01 (session-window PerformanceObserver ignoring hadRecentInput)
 *   3. Primary interactive elements / CTAs height >= 44px
 *   4. Visible HTML text font-size >= 12px
 *   5. Unrounded WCAG contrast >= 4.5:1 (exact floating-point luminance & alpha compositing)
 *   6. First-view primary CTA reachability on all 158 non-policy pages
 */

import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const BATCH_SIZE = 25;
const POLICY_PATHS = new Set(['/about/', '/privacy/', '/en/privacy/']);
const VIEWPORTS = [
  { width: 375, height: 812, name: '375x812' },
  { width: 1280, height: 800, name: '1280x800' },
];
const CONCURRENCY = 4;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2',
};

function parseArgs(argv) {
  const args = {
    round: 1,
    saveRound: '',
    compareBefore: '',
    out: '',
    dist: DIST,
    maxBatches: 0,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--round' && argv[i + 1]) args.round = Number.parseInt(argv[++i], 10) || 1;
    else if (a === '--save-round' && argv[i + 1]) args.saveRound = argv[++i];
    else if (a === '--compare-before' && argv[i + 1]) args.compareBefore = argv[++i];
    else if (a === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (a === '--dist' && argv[i + 1]) args.dist = argv[++i];
    else if (a === '--max-batches' && argv[i + 1]) args.maxBatches = Number.parseInt(argv[++i], 10) || 0;
  }
  return args;
}

function builtPages(distDir, dir = distDir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...builtPages(distDir, full));
    } else if (name === 'index.html') {
      const relDir = relative(distDir, dir).split('\\').join('/');
      if (name.startsWith('google')) continue;
      out.push(relDir ? `/${relDir}/` : '/');
    }
  }
  return out.sort();
}

function preloadDist(distDir) {
  const files = new Map();
  const walk = (cur) => {
    for (const name of readdirSync(cur)) {
      const full = join(cur, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else {
        const rel = '/' + relative(distDir, full).split('\\').join('/');
        files.set(rel, {
          buf: readFileSync(full),
          mime: MIME_TYPES[extname(name).toLowerCase()] || 'application/octet-stream',
        });
      }
    }
  };
  walk(distDir);
  return files;
}

function startStaticServer(fileMap) {
  return new Promise((resolve, reject) => {
    const srv = createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let entry = fileMap.get(urlPath);
      if (!entry && urlPath.endsWith('/')) entry = fileMap.get(`${urlPath}index.html`);
      if (!entry && !extname(urlPath)) entry = fileMap.get(`${urlPath}/index.html`);
      if (!entry) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'Content-Type': entry.mime, 'Content-Length': entry.buf.length });
      res.end(entry.buf);
    });
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      resolve({ srv, origin: `http://127.0.0.1:${port}` });
    });
  });
}

function chunkPages(pages, size) {
  const batches = [];
  for (let i = 0; i < pages.length; i += size) {
    batches.push(pages.slice(i, i + size));
  }
  return batches;
}

const CLS_INIT_SCRIPT = () => {
  window.__sbClsMax = 0;
  let sessionValue = 0;
  let sessionEntries = [];
  try {
    const po = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        const first = sessionEntries[0];
        const last = sessionEntries[sessionEntries.length - 1];
        if (sessionValue && entry.startTime - last.startTime < 1000 && entry.startTime - first.startTime < 5000) {
          sessionValue += entry.value;
          sessionEntries.push(entry);
        } else {
          sessionValue = entry.value;
          sessionEntries = [entry];
        }
        if (sessionValue > window.__sbClsMax) window.__sbClsMax = sessionValue;
      }
    });
    po.observe({ type: 'layout-shift', buffered: true });
  } catch {
    window.__sbClsMax = 0;
  }
};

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

async function inspectPageDom(page, vp, route) {
  const isPolicy = POLICY_PATHS.has(route);
  const isHome = route === '/';
  const metrics = await page.evaluate(({ vpW, vpH, isPolicyArg, isHomeArg }) => {
    const isVisHidden = (el) => {
      if (!el || el.closest('[hidden]')) return true;
      if (el.closest('.sr-only, .a8-slot-sr, .sb-skip-link')) return true;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number.parseFloat(cs.opacity) === 0) return true;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return true;
      // Ignore 1px clip sr-only patterns
      if (r.width <= 1.5 && r.height <= 1.5 && (cs.overflow === 'hidden' || cs.position === 'absolute')) return true;
      return false;
    };

    const parseColor = (str) => {
      if (!str || str === 'transparent' || str === 'none') return null;
      const m = str.match(/rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)/i);
      if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
      const hex = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (hex) {
        let h = hex[1];
        if (h.length === 3) h = h.split('').map((c) => c + c).join('');
        return {
          r: Number.parseInt(h.slice(0, 2), 16),
          g: Number.parseInt(h.slice(2, 4), 16),
          b: Number.parseInt(h.slice(4, 6), 16),
          a: 1,
        };
      }
      return null;
    };

    // Unrounded floating-point alpha compositing
    const composite = (fg, bg) => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a <= 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    };

    const relLum = (c) => {
      const f = (v) => {
        const s = Math.max(0, Math.min(255, v)) / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };

    // Exact unrounded WCAG 2.x contrast ratio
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
          if (col.a >= 0.9999) break;
        }
        cur = cur.parentElement;
      }
      let out = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i -= 1) {
        out = composite(layers[i], out);
      }
      return out;
    };

    const hasDirectText = (el) => {
      for (const n of el.childNodes) {
        if (n.nodeType === 3 && n.textContent.trim().length > 0) return true;
      }
      return false;
    };

    const labelOf = (el) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${
        typeof el.className === 'string' && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
          : ''
      }`;

    // 1. Horizontal overflow at top (mid & bottom checked separately after scroll)
    const topOverflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);

    // 3. Interactive elements / CTA height >= 44px
    const controlSelector = [
      'a.sb-hero-primary-cta',
      '[data-cta="primary"]',
      '.affiliate-box a',
      '.affiliate-btn',
      '.sb-compact-cta-btn',
      '#explode-btn-full',
      '.sb-fv-offer-link',
      '.mobile-nav-summary',
      '.nav-links-desktop a',
      '#sb-toc-fab',
      '.sb-toc-sheet-close',
      'main button',
      'main select',
      'main input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])',
      '.sb-filter-chip',
      '.compat-chip-btn',
      '.sb-sort-btn',
      '.sb-mobile-toc > summary',
      '.faq-item > summary',
      '.sb-next-card a',
      '.topic-cluster-nav a',
      '.sidebar-col a.sb-calc-item',
      '.sidebar-col a.sb-offer-cta',
      '.sidebar-col summary',
      'footer .footer-inner a',
      '.a8-slot-code a',
    ].join(', ');

    const seenCtrl = new Set();
    const tapViolations = [];
    for (const el of document.querySelectorAll(controlSelector)) {
      if (seenCtrl.has(el)) continue;
      seenCtrl.add(el);
      if (isVisHidden(el)) continue;
      // Skip links inside collapsed <details> other than <summary>
      const det = el.closest('details');
      if (det && !det.open && el.tagName !== 'SUMMARY') continue;
      const r = el.getBoundingClientRect();
      if (r.right <= 0 || r.left >= vpW + 1000) continue;
      if (r.height < 43.999) {
        tapViolations.push({
          kind: 'control',
          el: labelOf(el),
          w: Number(r.width.toFixed(2)),
          h: Number(r.height.toFixed(2)),
          text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 32),
        });
      }
    }

    // Also audit inline prose links on 375px touch viewport
    if (vpW <= 768) {
      for (const el of document.querySelectorAll('main p a[href], main li a[href], main td a[href], .pr-banner a[href], .article-meta a[href], .sb-page-summary a[href], .footer-transmission-more a[href], .site-footer p a[href]')) {
        if (seenCtrl.has(el)) continue;
        seenCtrl.add(el);
        if (isVisHidden(el)) continue;
        const det = el.closest('details');
        if (det && !det.open) continue;
        const r = el.getBoundingClientRect();
        if (r.right <= 0 || r.left >= vpW + 1000) continue;
        if (r.height < 43.999) {
          tapViolations.push({
            kind: 'prose-link',
            el: labelOf(el),
            w: Number(r.width.toFixed(2)),
            h: Number(r.height.toFixed(2)),
            text: (el.textContent || '').trim().slice(0, 32),
          });
        }
      }
    }

    // 4. Body & visible HTML text font-size >= 12px
    // 5. Unrounded WCAG contrast >= 4.5:1 on visible HTML text & SVG <text>
    const fontSizeViolations = [];
    const contrastViolations = [];
    const seenFont = new Set();
    const seenContrast = new Set();
    let minFontSizePx = 999;
    let minContrastRatio = 999;

    const textEls = document.querySelectorAll('body *');
    for (const el of textEls) {
      if (el.closest('svg, script, style, noscript, template, option, .a8-slot-code img')) continue;
      if (el.tagName === 'SVG' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
      if (!hasDirectText(el)) continue;
      if (isVisHidden(el)) continue;
      const det = el.closest('details');
      if (det && !det.open && el.tagName !== 'SUMMARY' && !el.closest('summary')) continue;

      const cs = getComputedStyle(el);
      const fs = Number.parseFloat(cs.fontSize) || 0;
      const ownText = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent.trim())
        .join(' ')
        .trim();
      if (!ownText) continue;

      if (fs > 0 && fs < minFontSizePx) minFontSizePx = fs;
      if (fs < 11.999) {
        const fKey = `${labelOf(el)}|${fs.toFixed(2)}`;
        if (!seenFont.has(fKey)) {
          seenFont.add(fKey);
          fontSizeViolations.push({
            el: labelOf(el),
            fontSizePx: Number(fs.toFixed(2)),
            text: ownText.slice(0, 32),
          });
        }
      }

      const fgRaw = parseColor(cs.color);
      if (fgRaw) {
        const bg = effectiveBg(el);
        const fg = fgRaw.a < 0.9999 ? composite(fgRaw, bg) : fgRaw;
        const ratio = contrastRatio(fg, bg);
        if (ratio < minContrastRatio) minContrastRatio = ratio;
        if (ratio < 4.5) {
          const cKey = `${labelOf(el)}|${cs.color}|${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}`;
          if (!seenContrast.has(cKey)) {
            seenContrast.add(cKey);
            contrastViolations.push({
              kind: 'html',
              el: labelOf(el),
              ratio,
              fg: cs.color,
              bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
              fontSizePx: Number(fs.toFixed(2)),
              text: ownText.slice(0, 32),
            });
          }
        }
      }
    }

    // SVG <text> unrounded contrast >= 4.5:1
    for (const svg of document.querySelectorAll('svg')) {
      if (isVisHidden(svg)) continue;
      const svgParentBg = effectiveBg(svg);
      const rects = [...svg.querySelectorAll('rect')].map((rect) => ({
        r: rect.getBoundingClientRect(),
        fill: parseColor(rect.getAttribute('fill') || getComputedStyle(rect).fill),
      })).filter((x) => x.fill && x.fill.a > 0 && x.r.width > 0 && x.r.height > 0);

      for (const t of svg.querySelectorAll('text')) {
        if (isVisHidden(t)) continue;
        const txt = (t.textContent || '').trim();
        if (!txt) continue;
        const tr = t.getBoundingClientRect();
        const cx = tr.left + tr.width / 2;
        const cy = tr.top + tr.height / 2;
        // Find painted stack of rects behind text center in document order
        let bg = svgParentBg;
        for (const rc of rects) {
          if (cx >= rc.r.left && cx <= rc.r.right && cy >= rc.r.top && cy <= rc.r.bottom) {
            bg = rc.fill.a < 0.9999 ? composite(rc.fill, bg) : rc.fill;
          }
        }
        const rawFill = parseColor(t.getAttribute('fill') || getComputedStyle(t).fill);
        if (!rawFill) continue;
        const fg = rawFill.a < 0.9999 ? composite(rawFill, bg) : rawFill;
        const ratio = contrastRatio(fg, bg);
        if (ratio < minContrastRatio) minContrastRatio = ratio;
        if (ratio < 4.5) {
          const sKey = `svg>text|${t.getAttribute('fill')}|${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}`;
          if (!seenContrast.has(sKey)) {
            seenContrast.add(sKey);
            contrastViolations.push({
              kind: 'svg',
              el: `svg#${svg.id || 'anon'}>text`,
              ratio,
              fg: t.getAttribute('fill') || getComputedStyle(t).fill,
              bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
              text: txt.slice(0, 32),
            });
          }
        }
      }
    }

    // 6. First-view primary CTA reachability (no click — boundingBox + elementFromPoint only)
    const ctaSelector = isHomeArg
      ? '#explode-btn-full, .sb-fv-offer-link, .nav-links a[href*="/tools/"]'
      : 'a.sb-hero-primary-cta';
    let fvCtaReachable = isPolicyArg;
    let fvCtaDetail = isPolicyArg ? 'policy_exempt' : 'not_found';
    if (!isPolicyArg) {
      for (const el of document.querySelectorAll(ctaSelector)) {
        if (isVisHidden(el)) continue;
        const r = el.getBoundingClientRect();
        const inView = r.top >= -0.5 && r.bottom <= vpH + 0.5 && r.left >= -0.5 && r.right <= vpW + 0.5;
        const sizeOk = r.width >= 43.999 && r.height >= 43.999;
        if (!inView || !sizeOk) continue;
        const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const hitOk = Boolean(topEl && (topEl === el || el.contains(topEl)));
        if (hitOk) {
          fvCtaReachable = true;
          fvCtaDetail = `ok(${Math.round(r.width)}x${Math.round(r.height)}@y=${Math.round(r.top)}..${Math.round(r.bottom)})`;
          break;
        }
        fvCtaDetail = `obstructed(${labelOf(topEl || el)})`;
      }
    }

    return {
      topOverflow,
      tapViolations,
      fontSizeViolations,
      contrastViolations,
      minFontSizePx: minFontSizePx === 999 ? null : Number(minFontSizePx.toFixed(2)),
      minContrastRatio: minContrastRatio === 999 ? null : Number(minContrastRatio.toFixed(6)),
      fvCtaReachable,
      fvCtaDetail,
    };
  }, { vpW: vp.width, vpH: vp.height, isPolicyArg: isPolicy, isHomeArg: isHome });

  return metrics;
}

function summarizeResults(results, totalPages, abortedExternalHosts, externalLiveRequests) {
  const byViewport = {};
  for (const vp of VIEWPORTS) {
    const sub = results.filter((r) => r.viewport === vp.name);
    const nonPolicy = sub.filter((r) => !r.isPolicy);
    const fvReached = nonPolicy.filter((r) => r.fvCtaReachable).length;
    byViewport[vp.name] = {
      runs: sub.length,
      passedRuns: sub.filter((r) => r.pass).length,
      overflowPages: sub.filter((r) => r.maxOverflow > 0).length,
      clsFailPages: sub.filter((r) => r.cls > 0.01).length,
      maxCls: Number(Math.max(0, ...sub.map((r) => r.cls)).toFixed(6)),
      tapViolationPages: sub.filter((r) => r.tapViolations.length > 0).length,
      tapViolationItems: sub.reduce((s, r) => s + r.tapViolations.length, 0),
      fontSizeViolationPages: sub.filter((r) => r.fontSizeViolations.length > 0).length,
      fontSizeViolationItems: sub.reduce((s, r) => s + r.fontSizeViolations.length, 0),
      contrastViolationPages: sub.filter((r) => r.contrastViolations.length > 0).length,
      contrastViolationItems: sub.reduce((s, r) => s + r.contrastViolations.length, 0),
      fvCtaReachable: fvReached,
      fvCtaTotalNonPolicy: nonPolicy.length,
      fvCtaReachabilityPct: Number(((fvReached / Math.max(1, nonPolicy.length)) * 100).toFixed(2)),
    };
  }

  return {
    totalPages,
    totalRuns: results.length,
    passedRuns: results.filter((r) => r.pass).length,
    failedRuns: results.filter((r) => !r.pass).length,
    external_live_requests: externalLiveRequests,
    cta_real_clicks: 0,
    abortedExternalHosts: Object.fromEntries(
      [...abortedExternalHosts.entries()].sort((a, b) => b[1] - a[1]),
    ),
    totals: {
      overflowPages: results.filter((r) => r.maxOverflow > 0).length,
      clsFailPages: results.filter((r) => r.cls > 0.01).length,
      maxCls: Number(Math.max(0, ...results.map((r) => r.cls)).toFixed(6)),
      tapViolationPages: results.filter((r) => r.tapViolations.length > 0).length,
      tapViolationItems: results.reduce((s, r) => s + r.tapViolations.length, 0),
      fontSizeViolationPages: results.filter((r) => r.fontSizeViolations.length > 0).length,
      fontSizeViolationItems: results.reduce((s, r) => s + r.fontSizeViolations.length, 0),
      contrastViolationPages: results.filter((r) => r.contrastViolations.length > 0).length,
      contrastViolationItems: results.reduce((s, r) => s + r.contrastViolations.length, 0),
      fvCtaFailPages: results.filter((r) => !r.isPolicy && !r.fvCtaReachable).length,
      consoleErrorPages: results.filter((r) => r.consoleErrors.length > 0).length,
      httpErrorPages: results.filter((r) => r.status !== 200).length,
    },
    byViewport,
  };
}

function collectTopOffenders(results) {
  const tapBuckets = new Map();
  const fontBuckets = new Map();
  const contrastBuckets = new Map();
  const clsPages = [];
  const overflowPages = [];
  const ctaFailPages = [];

  for (const r of results) {
    if (r.maxOverflow > 0) overflowPages.push({ route: r.route, viewport: r.viewport, maxOverflow: r.maxOverflow });
    if (r.cls > 0.01) clsPages.push({ route: r.route, viewport: r.viewport, cls: r.cls });
    if (!r.isPolicy && !r.fvCtaReachable) ctaFailPages.push({ route: r.route, viewport: r.viewport, detail: r.fvCtaDetail });

    for (const v of r.tapViolations) {
      const k = `${r.viewport}|${v.kind}|${v.el}|h=${v.h}`;
      const cur = tapBuckets.get(k) || { viewport: r.viewport, kind: v.kind, el: v.el, h: v.h, w: v.w, count: 0, sampleRoute: r.route, sampleText: v.text };
      cur.count += 1;
      tapBuckets.set(k, cur);
    }
    for (const v of r.fontSizeViolations) {
      const k = `${r.viewport}|${v.el}|fs=${v.fontSizePx}`;
      const cur = fontBuckets.get(k) || { viewport: r.viewport, el: v.el, fontSizePx: v.fontSizePx, count: 0, sampleRoute: r.route, sampleText: v.text };
      cur.count += 1;
      fontBuckets.set(k, cur);
    }
    for (const v of r.contrastViolations) {
      const k = `${v.kind}|${v.el}|${v.fg}|${v.bg}`;
      const cur = contrastBuckets.get(k) || { kind: v.kind, el: v.el, ratio: v.ratio, fg: v.fg, bg: v.bg, count: 0, sampleRoute: r.route, sampleText: v.text };
      cur.count += 1;
      if (v.ratio < cur.ratio) cur.ratio = v.ratio;
      contrastBuckets.set(k, cur);
    }
  }

  return {
    overflowPages: overflowPages.slice(0, 30),
    clsPages: clsPages.slice(0, 30),
    ctaFailPages: ctaFailPages.slice(0, 30),
    topTapOffenders: [...tapBuckets.values()].sort((a, b) => b.count - a.count).slice(0, 40),
    topFontOffenders: [...fontBuckets.values()].sort((a, b) => b.count - a.count).slice(0, 40),
    topContrastOffenders: [...contrastBuckets.values()].sort((a, b) => b.count - a.count).slice(0, 40),
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const distDir = args.dist;
  if (!existsSync(join(distDir, 'index.html'))) {
    throw new Error('dist/index.html missing; run npm run build first');
  }

  const allPages = builtPages(distDir);
  const batchesRaw = chunkPages(allPages, BATCH_SIZE);
  const batches = args.maxBatches > 0 ? batchesRaw.slice(0, args.maxBatches) : batchesRaw;
  const targetPages = batches.flat();

  const fileMap = preloadDist(distDir);
  const { srv, origin } = await startStaticServer(fileMap);
  const abortedExternalHosts = new Map();
  let externalLiveRequests = 0;

  let browser;
  const allResults = [];
  const batchSummaries = [];
  const tStart = performance.now();

  try {
    browser = await chromium.launch({ headless: true });

    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
      await ctx.addInitScript(CLS_INIT_SCRIPT);

      // Strict quarantine: abort ALL non-local requests (*.a8.net, GA4, Clarity, etc.)
      await ctx.route('**/*', (routeObj) => {
        const reqUrl = routeObj.request().url();
        let parsed;
        try {
          parsed = new URL(reqUrl);
        } catch {
          return routeObj.abort();
        }
        if (parsed.origin === origin || parsed.protocol === 'data:' || parsed.protocol === 'blob:') {
          return routeObj.continue();
        }
        const host = parsed.hostname;
        abortedExternalHosts.set(host, (abortedExternalHosts.get(host) || 0) + 1);
        return routeObj.abort();
      });

      const workerPages = [];
      for (let w = 0; w < CONCURRENCY; w += 1) {
        const p = await ctx.newPage();
        p.on('response', (resp) => {
          const u = resp.url();
          if (u.startsWith('http://') || u.startsWith('https://')) {
            if (!u.startsWith(origin)) externalLiveRequests += 1;
          }
        });
        workerPages.push(p);
      }

      for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
        const batch = batches[bIdx];
        const queue = [...batch];
        const batchOut = [];

        const runWorker = async (page) => {
          const consoleErrors = [];
          const onConsole = (m) => {
            if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/i.test(m.text())) {
              consoleErrors.push(m.text());
            }
          };
          const onPageError = (e) => consoleErrors.push(String(e));
          page.on('console', onConsole);
          page.on('pageerror', onPageError);

          while (queue.length > 0) {
            const route = queue.shift();
            consoleErrors.length = 0;
            const res = await page.goto(origin + route, { waitUntil: 'load' });
            const status = res ? res.status() : 0;
            await waitFrames(page, 2);

            const dom = await inspectPageDom(page, vp, route);

            // Check mid & bottom scroll overflow and capture CLS across scroll cycle
            await page.evaluate(() => window.scrollTo(0, 720));
            await waitFrames(page, 2);
            const midOverflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));

            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await waitFrames(page, 2);
            const botOverflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));

            await page.evaluate(() => window.scrollTo(0, 0));
            await waitFrames(page, 2);
            const cls = await page.evaluate(() => Number((window.__sbClsMax || 0).toFixed(6)));

            const maxOverflow = Math.max(dom.topOverflow, midOverflow, botOverflow);
            const isPolicy = POLICY_PATHS.has(route);
            const pass =
              status === 200 &&
              consoleErrors.length === 0 &&
              maxOverflow === 0 &&
              cls <= 0.01 &&
              dom.tapViolations.length === 0 &&
              dom.fontSizeViolations.length === 0 &&
              dom.contrastViolations.length === 0 &&
              (isPolicy || dom.fvCtaReachable);

            batchOut.push({
              batch: bIdx + 1,
              route,
              viewport: vp.name,
              isPolicy,
              status,
              pass,
              maxOverflow,
              cls,
              minFontSizePx: dom.minFontSizePx,
              minContrastRatio: dom.minContrastRatio,
              fvCtaReachable: dom.fvCtaReachable,
              fvCtaDetail: dom.fvCtaDetail,
              tapViolations: dom.tapViolations,
              fontSizeViolations: dom.fontSizeViolations,
              contrastViolations: dom.contrastViolations,
              consoleErrors: [...consoleErrors],
            });
          }

          page.off('console', onConsole);
          page.off('pageerror', onPageError);
        };

        await Promise.all(workerPages.map((p) => runWorker(p)));
        batchOut.sort((a, b) => a.route.localeCompare(b.route));
        allResults.push(...batchOut);
        batchSummaries.push({
          viewport: vp.name,
          batch: bIdx + 1,
          pages: batch.length,
          passed: batchOut.filter((r) => r.pass).length,
          failed: batchOut.filter((r) => !r.pass).length,
          overflow: batchOut.filter((r) => r.maxOverflow > 0).length,
          clsFail: batchOut.filter((r) => r.cls > 0.01).length,
          tapFail: batchOut.filter((r) => r.tapViolations.length > 0).length,
          fontFail: batchOut.filter((r) => r.fontSizeViolations.length > 0).length,
          contrastFail: batchOut.filter((r) => r.contrastViolations.length > 0).length,
          ctaFail: batchOut.filter((r) => !r.isPolicy && !r.fvCtaReachable).length,
        });
      }

      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    srv.close();
  }

  allResults.sort((a, b) => a.viewport.localeCompare(b.viewport) || a.route.localeCompare(b.route));
  const summary = summarizeResults(allResults, targetPages.length, abortedExternalHosts, externalLiveRequests);
  const offenders = collectTopOffenders(allResults);
  const elapsedMs = Math.round(performance.now() - tStart);

  const report = {
    schema_version: 1,
    round: args.round,
    batch_size: BATCH_SIZE,
    batch_count: batches.length,
    viewports: VIEWPORTS.map((v) => v.name),
    elapsed_ms: elapsedMs,
    policy_exempt_paths: [...POLICY_PATHS],
    network_quarantine: {
      route_abort_enabled: true,
      external_live_requests: externalLiveRequests,
      cta_real_clicks: 0,
      aborted_external_hosts: summary.abortedExternalHosts,
    },
    summary,
    batches: batchSummaries,
    offenders,
    failing_runs_sample: allResults
      .filter((r) => !r.pass)
      .slice(0, 60)
      .map((r) => ({
        route: r.route,
        viewport: r.viewport,
        maxOverflow: r.maxOverflow,
        cls: r.cls,
        fvCtaReachable: r.fvCtaReachable,
        tapCount: r.tapViolations.length,
        fontCount: r.fontSizeViolations.length,
        contrastCount: r.contrastViolations.length,
        tapSample: r.tapViolations.slice(0, 3),
        fontSample: r.fontSizeViolations.slice(0, 3),
        contrastSample: r.contrastViolations.slice(0, 3),
      })),
  };

  if (args.compareBefore && existsSync(args.compareBefore)) {
    const before = JSON.parse(readFileSync(args.compareBefore, 'utf8'));
    report.before_round1 = {
      round: before.round,
      summary: before.summary,
    };
    report.delta_vs_round1 = {
      passedRunsDelta: summary.passedRuns - before.summary.passedRuns,
      failedRunsDelta: summary.failedRuns - before.summary.failedRuns,
      overflowPagesDelta: summary.totals.overflowPages - before.summary.totals.overflowPages,
      clsFailPagesDelta: summary.totals.clsFailPages - before.summary.totals.clsFailPages,
      tapViolationItemsDelta: summary.totals.tapViolationItems - before.summary.totals.tapViolationItems,
      fontSizeViolationItemsDelta: summary.totals.fontSizeViolationItems - before.summary.totals.fontSizeViolationItems,
      contrastViolationItemsDelta: summary.totals.contrastViolationItems - before.summary.totals.contrastViolationItems,
      fvCtaFailPagesDelta: summary.totals.fvCtaFailPages - before.summary.totals.fvCtaFailPages,
    };
  }

  const jsonText = `${JSON.stringify(report, null, 2)}\n`;
  if (args.saveRound) {
    mkdirSync(dirname(args.saveRound), { recursive: true });
    writeFileSync(args.saveRound, jsonText, 'utf8');
  }
  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, jsonText, 'utf8');
  }

  const t = summary.totals;
  console.log(
    `PIXEL_161P_AUDIT [round=${args.round}]: ${summary.failedRuns === 0 ? 'PASS' : 'FAIL'} ` +
    `${summary.passedRuns}/${summary.totalRuns} runs (${elapsedMs}ms, batches=${batches.length}x<=${BATCH_SIZE}) | ` +
    `ext_live=${externalLiveRequests} clicks=0 | ` +
    `overflow=${t.overflowPages} cls_fail=${t.clsFailPages}(max=${t.maxCls}) ` +
    `tap_items=${t.tapViolationItems}(${t.tapViolationPages}p) ` +
    `font_items=${t.fontSizeViolationItems}(${t.fontSizeViolationPages}p) ` +
    `contrast_items=${t.contrastViolationItems}(${t.contrastViolationPages}p) ` +
    `fv_cta_fail=${t.fvCtaFailPages}`
  );

  for (const vpName of VIEWPORTS.map((v) => v.name)) {
    const v = summary.byViewport[vpName];
    console.log(
      `  [${vpName}] pass=${v.passedRuns}/${v.runs} overflow=${v.overflowPages} cls_max=${v.maxCls} ` +
      `tap=${v.tapViolationItems} font=${v.fontSizeViolationItems} contrast=${v.contrastViolationItems} ` +
      `fv_cta=${v.fvCtaReachable}/${v.fvCtaTotalNonPolicy} (${v.fvCtaReachabilityPct}%)`
    );
  }

  if (externalLiveRequests > 0) {
    console.error('SECURITY_FAIL: live external HTTP request detected!');
    process.exit(2);
  }
  if (summary.failedRuns > 0) {
    console.log('Top tap offenders:', JSON.stringify(offenders.topTapOffenders.slice(0, 12)));
    console.log('Top font offenders:', JSON.stringify(offenders.topFontOffenders.slice(0, 12)));
    console.log('Top contrast offenders:', JSON.stringify(offenders.topContrastOffenders.slice(0, 12)));
    if (offenders.overflowPages.length) console.log('Overflow pages:', JSON.stringify(offenders.overflowPages.slice(0, 8)));
    if (offenders.clsPages.length) console.log('CLS pages:', JSON.stringify(offenders.clsPages.slice(0, 8)));
    if (offenders.ctaFailPages.length) console.log('FV CTA fail pages:', JSON.stringify(offenders.ctaFailPages.slice(0, 8)));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
