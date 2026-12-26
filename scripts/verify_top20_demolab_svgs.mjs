#!/usr/bin/env node
/**
 * Wave 3 Commit 2 manifest generator & mechanical gate verifier for Top 20 `demolab` inline SVGs.
 *
 * Modes:
 *   --write-manifest   Deterministically compute and write config/top20-svg-manifest.json
 *   (default)          Validate manifest parity, SVG byte/element/id/a11y/palette rules,
 *                      zero-hand-typed SSOT reactivity, and WebKit + Chromium 375px legibility.
 */

import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { buildDemolabChartSpec, DEFAULT_SSOT_DATASETS, makeSvgId } from '../src/lib/demolabSvgBuilder.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const MANIFEST_PATH = join(ROOT, 'config', 'top20-svg-manifest.json');
const X_DRAFTS_PATH = join(ROOT, 'docs', 'distribution', 'x-launch-drafts-2026-12-28.md');
const ALLOWED_COLORS = new Set(['#FFFFFF', '#111111', '#575B5F', '#D8DCE0', '#0369A1']);
const MAX_SVG_BYTES = 12288;
const MAX_ELEMENTS = 40;
const MIN_RENDERED_FONT_PX = 11.0;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function computeTop20Entries() {
  const md = readFileSync(X_DRAFTS_PATH, 'utf8');
  const xUrls = [...md.matchAll(/landing_url:\s*(https:\/\/[^\s]+)/g)].map((m) => new URL(m[1]).pathname);
  const xSet = new Set(xUrls);

  const dirs = [
    join(ROOT, 'src', 'pages', 'articles'),
    join(ROOT, 'src', 'pages', 'en'),
  ];
  const candidates = [];
  for (const dir of dirs) {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.astro') || name === 'privacy.astro') continue;
      const full = join(dir, name);
      if (!statSync(full).isFile()) continue;
      const rel = relative(join(ROOT, 'src', 'pages'), full).split('\\').join('/');
      const route = `/${rel.slice(0, -'.astro'.length)}/`;
      const builtPath = join(DIST, route.replace(/^\/+|\/+$/g, ''), 'index.html');
      if (!existsSync(builtPath)) continue;
      const html = readFileSync(builtPath, 'utf8');
      const artMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
      const art = (artMatch ? artMatch[1] : html)
        .replace(/<(script|style|svg|nav)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      candidates.push({
        route,
        source_astro: relative(ROOT, full).split('\\').join('/'),
        lang: route.startsWith('/en/') ? 'en' : 'ja',
        prose_chars: Array.from(art).length,
        is_x_launch: xSet.has(route),
      });
    }
  }

  const xArticles = candidates.filter((c) => c.is_x_launch).sort((a, b) => b.prose_chars - a.prose_chars || a.route.localeCompare(b.route));
  const rest = candidates.filter((c) => !c.is_x_launch).sort((a, b) => b.prose_chars - a.prose_chars || a.route.localeCompare(b.route));
  const selected = [...xArticles, ...rest.slice(0, 20 - xArticles.length)];

  return selected.map((item, idx) => {
    const spec = buildDemolabChartSpec(item.route);
    return {
      rank: idx + 1,
      route: item.route,
      source_astro: item.source_astro,
      lang: item.lang,
      selection_reason: item.is_x_launch ? 'x_launch_2026_12_28' : 'char_count_top',
      prose_chars: item.prose_chars,
      svg_id: makeSvgId(item.route),
      ssot_json_sources: spec ? spec.ssotSources : [],
    };
  });
}

function writeManifest() {
  const entries = computeTop20Entries();
  if (entries.length !== 20) throw new Error(`Expected 20 entries, got ${entries.length}`);
  const payload = {
    schema_version: 1,
    selection_rule: 'All 12/28 X-launch editorial articles (TechArticle) plus remaining articles ranked by rendered <article> prose character count descending, total 20.',
    palette: ['#FFFFFF', '#111111', '#575B5F', '#D8DCE0', '#0369A1'],
    mechanical_gates: {
      max_bytes: MAX_SVG_BYTES,
      max_elements: MAX_ELEMENTS,
      min_rendered_font_px_375: MIN_RENDERED_FONT_PX,
      max_overlaps: 0,
      new_pngs_allowed: 0,
      new_faqpage_allowed: 0,
    },
    entry_count: entries.length,
    entries,
  };
  mkdirSync(dirname(MANIFEST_PATH), { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`TOP20_MANIFEST_WRITTEN: ${relative(ROOT, MANIFEST_PATH)} (${entries.length} entries)`);
}

function countSvgElements(svgMarkup) {
  // Count opening tags (excluding closing tags and declarations)
  const matches = svgMarkup.match(/<[a-zA-Z][a-zA-Z0-9:-]*(?:\s|\/?>)/g) || [];
  return matches.length;
}

function preloadDist(distDir) {
  const files = new Map();
  const walk = (cur) => {
    for (const name of readdirSync(cur)) {
      const full = join(cur, name);
      if (statSync(full).isDirectory()) walk(full);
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
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'Content-Type': entry.mime, 'Content-Length': entry.buf.length });
      res.end(entry.buf);
    });
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve({ srv, origin: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function testSsotMutationReactivity() {
  const base = buildDemolabChartSpec('/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/');
  const cloned = structuredClone(DEFAULT_SSOT_DATASETS);
  const rec = cloned.measuredV1.records.find((r) => r.record_id === 'm4_16gb_metal_working_set');
  rec.metric_value = 14.88;
  const mutated = buildDemolabChartSpec('/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/', cloned);
  if (!base || !mutated) throw new Error('SSOT mutation spec returned null');
  if (base.marker.value === mutated.marker.value || base.marker.label === mutated.marker.label) {
    throw new Error('SSOT mutation did not update demolab marker dynamically!');
  }
  const baseUsb = buildDemolabChartSpec('/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/');
  const cloned2 = structuredClone(DEFAULT_SSOT_DATASETS);
  cloned2.evidenceData.records['usb4-link-rate'].value = 80;
  const mutUsb = buildDemolabChartSpec('/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/', cloned2);
  if (baseUsb.rows[0].valueText === mutUsb.rows[0].valueText || baseUsb.maxVal === mutUsb.maxVal) {
    throw new Error('SSOT mutation did not update USB4 bar dynamically!');
  }
  return true;
}

async function auditBrowserEngine(engineName, browserType, origin, entries) {
  let browser;
  const failures = [];
  let minFontPx = 999;
  let totalOverlaps = 0;
  let totalClips = 0;
  let totalOverflow = 0;

  try {
    browser = await browserType.launch({ headless: true });
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 });
    await ctx.route('**/*', (r) => {
      try {
        const u = new URL(r.request().url());
        if (u.origin === origin || u.protocol === 'data:' || u.protocol === 'blob:') return r.continue();
      } catch {
        /* abort */
      }
      return r.abort();
    });
    const page = await ctx.newPage();

    for (const item of entries) {
      await page.goto(origin + item.route, { waitUntil: 'load' });
      const res = await page.evaluate(({ expectedId }) => {
        const svg = document.getElementById(expectedId);
        if (!svg) return { found: false };
        const sr = svg.getBoundingClientRect();
        const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
        const [vbX, vbY, vbW, vbH] = vb;
        const scaleX = sr.width / vbW;
        const scaleY = sr.height / vbH;
        const hOverflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        let minPx = 999;
        let clips = 0;
        const boxes = [];

        for (const t of svg.querySelectorAll('text')) {
          const txt = (t.textContent || '').trim();
          if (!txt) continue;
          const fs = Number.parseFloat(t.getAttribute('font-size') || getComputedStyle(t).fontSize || '12');
          const renderedPx = fs * scaleX;
          if (renderedPx < minPx) minPx = renderedPx;
          const tr = t.getBoundingClientRect();
          const x0 = vbX + (tr.left - sr.left) / scaleX;
          const x1 = vbX + (tr.right - sr.left) / scaleX;
          const y0 = vbY + (tr.top - sr.top) / scaleY;
          const y1 = vbY + (tr.bottom - sr.top) / scaleY;
          if (x0 < vbX - 1.5 || x1 > vbX + vbW + 1.5 || y0 < vbY - 1.5 || y1 > vbY + vbH + 1.5) clips += 1;
          boxes.push({ txt, x0, y0, x1, y1 });
        }

        let overlaps = 0;
        const overlapPairs = [];
        for (let i = 0; i < boxes.length; i += 1) {
          for (let j = i + 1; j < boxes.length; j += 1) {
            const a = boxes[i];
            const b = boxes[j];
            if (a.x0 + 1 < b.x1 - 1 && b.x0 + 1 < a.x1 - 1 && a.y0 + 1.5 < b.y1 - 1.5 && b.y0 + 1.5 < a.y1 - 1.5) {
              overlaps += 1;
              overlapPairs.push(`${a.txt} <-> ${b.txt}`);
            }
          }
        }
        return {
          found: true,
          svgWidth: Number(sr.width.toFixed(1)),
          minPx: Number(minPx.toFixed(2)),
          clips,
          overlaps,
          overlapPairs,
          hOverflow,
        };
      }, { expectedId: item.svg_id });

      if (!res.found) {
        failures.push(`${engineName} ${item.route}: missing #${item.svg_id}`);
        continue;
      }
      minFontPx = Math.min(minFontPx, res.minPx);
      totalOverlaps += res.overlaps;
      totalClips += res.clips;
      totalOverflow += res.hOverflow;
      if (res.minPx < MIN_RENDERED_FONT_PX || res.overlaps > 0 || res.clips > 0 || res.hOverflow > 0) {
        failures.push(`${engineName} ${item.route}: ${JSON.stringify(res)}`);
      }
    }
    await ctx.close();
  } finally {
    if (browser) await browser.close();
  }

  return { engine: engineName, minFontPx, totalOverlaps, totalClips, totalOverflow, failures };
}

async function verifyAll() {
  if (!existsSync(MANIFEST_PATH)) throw new Error('config/top20-svg-manifest.json missing');
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const entries = manifest.entries || [];
  if (entries.length !== 20) throw new Error(`Expected 20 manifest entries, got ${entries.length}`);

  const seenIds = new Set();
  const staticErrors = [];
  let maxBytes = 0;
  let maxElements = 0;

  for (const item of entries) {
    if (seenIds.has(item.svg_id)) staticErrors.push(`Duplicate svg_id: ${item.svg_id}`);
    seenIds.add(item.svg_id);

    const htmlPath = join(DIST, item.route.replace(/^\/+|\/+$/g, ''), 'index.html');
    if (!existsSync(htmlPath)) {
      staticErrors.push(`Missing built HTML for ${item.route}`);
      continue;
    }
    const html = readFileSync(htmlPath, 'utf8');
    const matches = [...html.matchAll(/<svg\b[^>]*data-demolab-svg="true"[^>]*>[\s\S]*?<\/svg>/gi)];
    if (matches.length !== 1) {
      staticErrors.push(`${item.route}: expected 1 data-demolab-svg="true", found ${matches.length}`);
      continue;
    }
    const svg = matches[0][0];
    const bytes = Buffer.byteLength(svg, 'utf8');
    const elemCount = countSvgElements(svg);
    maxBytes = Math.max(maxBytes, bytes);
    maxElements = Math.max(maxElements, elemCount);

    if (bytes > MAX_SVG_BYTES) staticErrors.push(`${item.route}: ${bytes}B > ${MAX_SVG_BYTES}B`);
    if (elemCount > MAX_ELEMENTS) staticErrors.push(`${item.route}: ${elemCount} elements > ${MAX_ELEMENTS}`);
    if (!svg.includes(`id="${item.svg_id}"`)) staticErrors.push(`${item.route}: missing id="${item.svg_id}"`);
    if (!svg.includes('data-top20-svg="true"')) staticErrors.push(`${item.route}: missing data-top20-svg="true"`);
    for (const attr of ['viewBox="', 'width="', 'height="', 'role="img"', 'aria-label="']) {
      if (!svg.includes(attr)) staticErrors.push(`${item.route}: missing ${attr}`);
    }
    for (const banned of ['lineargradient', 'radialgradient', '<filter', 'drop-shadow', 'box-shadow']) {
      if (svg.toLowerCase().includes(banned)) staticErrors.push(`${item.route}: banned SVG feature ${banned}`);
    }
    const hexes = [...new Set((svg.match(/#[0-9a-fA-F]{6}\b/g) || []).map((c) => c.toUpperCase()))];
    for (const h of hexes) {
      if (!ALLOWED_COLORS.has(h)) staticErrors.push(`${item.route}: disallowed color ${h}`);
    }
  }

  // Prove zero hand-typed numbers via in-memory SSOT mutation
  testSsotMutationReactivity();

  // Browser 375px verification (WebKit + Chromium)
  const fileMap = preloadDist(DIST);
  const { srv, origin } = await startStaticServer(fileMap);
  let webkitRes;
  let chromiumRes;
  try {
    chromiumRes = await auditBrowserEngine('chromium', chromium, origin, entries);
    webkitRes = await auditBrowserEngine('webkit', webkit, origin, entries);
  } finally {
    srv.close();
  }

  const allErrors = [...staticErrors, ...chromiumRes.failures, ...webkitRes.failures];
  console.log(
    `TOP20_DEMOLAB_SVGS: ${allErrors.length === 0 ? 'PASS' : 'FAIL'} ` +
    `count=${entries.length}/20 max_bytes=${maxBytes} max_elements=${maxElements} ` +
    `ssot_mutation=OK chromium_375_min_px=${chromiumRes.minFontPx} chromium_overlaps=${chromiumRes.totalOverlaps} ` +
    `webkit_375_min_px=${webkitRes.minFontPx} webkit_overlaps=${webkitRes.totalOverlaps} violations=${allErrors.length}`,
  );
  if (allErrors.length > 0) {
    for (const e of allErrors) console.error('  FAIL:', e);
    process.exit(1);
  }
}

async function main() {
  if (process.argv.includes('--write-manifest')) {
    writeManifest();
    return;
  }
  await verifyAll();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
