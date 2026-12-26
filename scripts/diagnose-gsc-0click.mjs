#!/usr/bin/env node
/**
 * Zero-dependency GSC / Bing Webmaster Tools / GA4 0-click & 38-A8 priority diagnosis CLI.
 *
 * Design principles (inspired by search-console-mcp pre-diagnosis workflows):
 *   - Zero external npm dependencies (Node stdlib only)
 *   - Bilingual CSV & JSON support (Japanese & English headers, UTF-8 BOM, GA4 '#' comment preambles)
 *   - Classifies eligible items into: quick_wins / striking_distance / zero_click_high_imp / cannibalization
 *   - Prioritizes routes carrying any of the 38 active xserver-vps-cloud A8 slots (1.50 + 0.15 * min(slots, 3))
 *   - Enforces minimum impression guard (impressions < minImpressions -> INSUFFICIENT_DATA, HOLD_NO_REWRITE)
 *   - Forces [MOCK] label on outputs whenever --mock, mock/fixture/sample/synthetic/test filenames,
 *     or synthetic JSON flags are detected
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SITE_ORIGIN = 'https://siliconbench.kanekiti1125.workers.dev';
export const DEFAULT_MIN_IMPRESSIONS = 50;
export const DEFAULT_HIGH_IMP_THRESHOLD = 100;

// Exact 38-slot / 30-route baseline extracted from built dist/ (used only when dist/ is absent).
export const FALLBACK_A8_ROUTE_MAP = Object.freeze({
  '/': { count: 2, materials: ['cta'] },
  '/apple-silicon-llm-matrix/': { count: 1, materials: ['rectangle'] },
  '/articles/ai-agent-cache-billing-sandbox-guide/': { count: 1, materials: ['cta'] },
  '/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/': { count: 2, materials: ['banner', 'text'] },
  '/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/': { count: 1, materials: ['cta'] },
  '/articles/japan-vps-5-providers-comparison-bot-llm/': { count: 2, materials: ['banner', 'text'] },
  '/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/': { count: 1, materials: ['banner'] },
  '/articles/m4-mac-mini-16gb-autonomous-agent-troubleshooting-hub/': { count: 1, materials: ['cta'] },
  '/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/': { count: 1, materials: ['cta'] },
  '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/': { count: 1, materials: ['cta'] },
  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/': { count: 1, materials: ['cta'] },
  '/articles/rtk-rust-token-killer-m4-benchmark-guide/': { count: 1, materials: ['cta'] },
  '/articles/selfhosted-git-low-latency-cli-iac-guide/': { count: 1, materials: ['cta'] },
  '/compatibility/': { count: 1, materials: ['rectangle'] },
  '/en/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/': { count: 1, materials: ['cta'] },
  '/en/apple-silicon-metal-oom-swap-thrashing-fix-guide/': { count: 1, materials: ['cta'] },
  '/en/compatibility/': { count: 1, materials: ['rectangle'] },
  '/en/m4-mac-mini-16gb-hybrid-llm-guide/': { count: 1, materials: ['cta'] },
  '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/': { count: 1, materials: ['cta'] },
  '/en/rtk-rust-token-killer-m4-benchmark-guide/': { count: 1, materials: ['cta'] },
  '/en/tools/apple-silicon-llm-calculator/': { count: 1, materials: ['text'] },
  '/en/tools/apple-silicon-llm-speed-kv-calculator/': { count: 1, materials: ['text'] },
  '/en/tools/llm-api-vs-mac-mini-breakeven-calculator/': { count: 1, materials: ['text'] },
  '/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/': { count: 1, materials: ['text'] },
  '/en/tools/vps-vs-local-mac-cost-calculator/': { count: 2, materials: ['cta', 'text'] },
  '/tools/apple-silicon-llm-calculator/': { count: 3, materials: ['rectangle', 'text'] },
  '/tools/apple-silicon-llm-speed-kv-calculator/': { count: 1, materials: ['text'] },
  '/tools/llm-api-vs-mac-mini-breakeven-calculator/': { count: 1, materials: ['text'] },
  '/tools/mac-mini-llm-ssd-usb4-transfer-calculator/': { count: 1, materials: ['text'] },
  '/tools/vps-vs-local-mac-cost-calculator/': { count: 3, materials: ['cta', 'text'] },
});

const MOCK_PATH_RE = /(?:^|[\\/_.-])(?:mock|fixture|fixtures|sample|synthetic|test|tests|dummy)(?:[\\/_. -]|$)/i;
const A8_SLOT_RE = /data-a8-slot=["']xserver-vps-cloud["'][^>]*data-a8-status=["']active["'][^>]*data-a8-material=["'](\w+)["']/gi;

const SEARCH_PAGE_HEADERS = ['上位のページ', 'ページ', 'url', 'page', 'top pages', 'landing page', 'page url'];
const SEARCH_QUERY_HEADERS = ['上位のクエリ', 'クエリ', '検索クエリ', 'キーワード', 'query', 'top queries', 'queries', 'keyword'];
const SEARCH_CLICK_HEADERS = ['クリック数', 'clicks', 'click'];
const SEARCH_IMP_HEADERS = ['表示回数', 'インプレッション', 'impressions', 'impression', 'impr'];
const SEARCH_CTR_HEADERS = ['ctr', 'クリック率'];
const SEARCH_POS_HEADERS = ['掲載順位', '平均掲載順位', '順位', 'position', 'average position', 'avg. position', 'avg position'];

const GA4_PAGE_HEADERS = [
  'ランディング ページ + クエリ文字列',
  'ランディング ページ',
  'ページパスとスクリーンクラス',
  'ページロケーション',
  'landing page + query string',
  'landing page',
  'page path and screen class',
  'page location',
  'pagepath',
  'landingpage',
  'page',
];
const GA4_SESSION_HEADERS = ['セッション', 'sessions', 'session'];
const GA4_ENG_HEADERS = ['エンゲージメント率', 'engagement rate', 'engagementrate'];
const GA4_CONV_HEADERS = ['キーイベント', 'コンバージョン', 'key events', 'conversions', 'keyevents'];

export function canonicalizeRoute(rawUrlOrPath = '') {
  const s = String(rawUrlOrPath || '').trim();
  if (!s) return '/';
  let pathname = s;
  if (/^https?:\/\//i.test(s)) {
    try {
      pathname = new URL(s).pathname;
    } catch {
      pathname = s;
    }
  } else {
    pathname = s.split('#', 1)[0].split('?', 1)[0];
  }
  pathname = pathname.trim();
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  pathname = pathname.replace(/\/+/g, '/');
  if (pathname !== '/' && !pathname.endsWith('/')) {
    const lastSeg = pathname.split('/').pop() || '';
    if (!lastSeg.includes('.')) pathname += '/';
  }
  return pathname;
}

export function expectedCtrForPosition(position) {
  if (position <= 1.5) return 0.28;
  if (position <= 2.5) return 0.15;
  if (position <= 3.5) return 0.10;
  if (position <= 5.5) return 0.065;
  if (position <= 10.0) return 0.035;
  if (position <= 20.0) return 0.015;
  return 0.005;
}

function parseNumber(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const s = String(val ?? '').trim().replace(/,/g, '');
  if (!s) return fallback;
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

function parseRate(val) {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 1 && val <= 100 ? val / 100 : val;
  }
  const s = String(val).trim().replace(/,/g, '');
  if (s.endsWith('%')) {
    const n = Number(s.slice(0, -1).trim());
    return Number.isFinite(n) ? n / 100 : null;
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return n > 1 && n <= 100 ? n / 100 : n;
}

/**
 * RFC 4180 CSV parser handling UTF-8 BOM, leading '#' comment lines (GA4 exports),
 * embedded commas/newlines, and escaped double quotes ("").
 */
export function parseCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rawLines = clean.split(/\r?\n/);
  let startIdx = 0;
  while (startIdx < rawLines.length) {
    const trimmed = rawLines[startIdx].trim();
    if (!trimmed || trimmed.startsWith('#')) {
      startIdx += 1;
      continue;
    }
    break;
  }
  const payload = rawLines.slice(startIdx).join('\n');
  if (!payload.trim()) return [];

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload[i];
    if (inQuotes) {
      if (ch === '"') {
        if (payload[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj = {};
    for (let i = 0; i < headers.length; i += 1) {
      obj[headers[i]] = (cols[i] ?? '').trim();
    }
    return obj;
  });
}

function pickField(obj, candidates) {
  const entries = Object.entries(obj || {});
  for (const cand of candidates) {
    const cLow = cand.toLowerCase();
    for (const [k, v] of entries) {
      if (k.trim().toLowerCase() === cLow) return v;
    }
  }
  return undefined;
}

export function normalizeSearchRows(input, source = 'gsc') {
  let rawRows = [];
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return normalizeSearchRows(JSON.parse(trimmed), source);
    }
    rawRows = parseCsv(input);
  } else if (Array.isArray(input)) {
    rawRows = input;
  } else if (input && typeof input === 'object' && Array.isArray(input.rows)) {
    rawRows = input.rows;
  } else {
    return [];
  }

  const out = [];
  for (const r of rawRows) {
    if (!r || typeof r !== 'object') continue;
    let rawPage = '';
    let rawQuery = '';

    if (Array.isArray(r.keys)) {
      if (r.keys.length === 1) {
        const k0 = String(r.keys[0] ?? '').trim();
        if (/^https?:\/\//i.test(k0) || k0.startsWith('/')) rawPage = k0;
        else rawQuery = k0;
      } else if (r.keys.length >= 2) {
        const k0 = String(r.keys[0] ?? '').trim();
        const k1 = String(r.keys[1] ?? '').trim();
        if (/^https?:\/\//i.test(k0) || k0.startsWith('/')) {
          rawPage = k0;
          rawQuery = k1;
        } else {
          rawQuery = k0;
          rawPage = k1;
        }
      }
    }

    const pVal = pickField(r, SEARCH_PAGE_HEADERS);
    const qVal = pickField(r, SEARCH_QUERY_HEADERS);
    if (pVal !== undefined && String(pVal).trim()) rawPage = String(pVal).trim();
    if (qVal !== undefined && String(qVal).trim()) rawQuery = String(qVal).trim();

    if (!rawPage && !rawQuery) continue;

    const clicks = Math.max(0, parseNumber(pickField(r, SEARCH_CLICK_HEADERS), 0));
    const impressions = Math.max(0, parseNumber(pickField(r, SEARCH_IMP_HEADERS), 0));
    const rawCtr = parseRate(pickField(r, SEARCH_CTR_HEADERS));
    const ctr = rawCtr !== null ? rawCtr : (impressions > 0 ? clicks / impressions : 0);
    const position = Math.max(0, parseNumber(pickField(r, SEARCH_POS_HEADERS), 0));
    const rowSource = String(r.source || source).toLowerCase();

    out.push({
      source: rowSource,
      route: rawPage ? canonicalizeRoute(rawPage) : '',
      query: rawQuery.replace(/\s+/g, ' ').trim(),
      clicks,
      impressions,
      ctr: Number(ctr.toFixed(6)),
      position: Number(position.toFixed(2)),
    });
  }
  return out;
}

export function normalizeGa4Rows(input) {
  let rawRows = [];
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return normalizeGa4Rows(JSON.parse(trimmed));
    }
    rawRows = parseCsv(input);
  } else if (Array.isArray(input)) {
    rawRows = input;
  } else if (input && typeof input === 'object' && Array.isArray(input.rows)) {
    rawRows = input.rows;
  } else {
    return [];
  }

  const out = [];
  for (const r of rawRows) {
    if (!r || typeof r !== 'object') continue;
    const rawPage = pickField(r, GA4_PAGE_HEADERS);
    if (!rawPage) continue;
    const sessions = Math.max(0, parseNumber(pickField(r, GA4_SESSION_HEADERS), 0));
    const engRaw = parseRate(pickField(r, GA4_ENG_HEADERS));
    const keyEvents = Math.max(0, parseNumber(pickField(r, GA4_CONV_HEADERS), 0));
    out.push({
      route: canonicalizeRoute(String(rawPage)),
      sessions,
      engagementRate: engRaw ?? 0,
      keyEvents,
    });
  }
  return out;
}

export function extractA8Inventory(distDir) {
  const byRoute = new Map();
  let totalSlots = 0;

  if (distDir && fs.existsSync(distDir) && fs.statSync(distDir).isDirectory()) {
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          walk(full);
        } else if (ent.name === 'index.html') {
          const rel = path.relative(distDir, full).replace(/\\/g, '/');
          if (path.basename(rel).startsWith('google')) continue;
          const html = fs.readFileSync(full, 'utf8');
          const matches = [...html.matchAll(A8_SLOT_RE)];
          if (matches.length > 0) {
            const route = rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
            const materials = [...new Set(matches.map((m) => m[1]))].sort();
            byRoute.set(route, { count: matches.length, materials });
            totalSlots += matches.length;
          }
        }
      }
    };
    walk(distDir);
    return { totalSlots, routesWithSlots: byRoute.size, source: 'dist', byRoute };
  }

  for (const [route, meta] of Object.entries(FALLBACK_A8_ROUTE_MAP)) {
    byRoute.set(route, { count: meta.count, materials: [...meta.materials] });
    totalSlots += meta.count;
  }
  return { totalSlots, routesWithSlots: byRoute.size, source: 'fallback', byRoute };
}

export function detectMockProvenance({ cliMock = false, inputPaths = [], jsonPayloads = [], rawTexts = [] } = {}) {
  if (cliMock) return true;
  for (const p of inputPaths) {
    if (MOCK_PATH_RE.test(String(p || ''))) return true;
  }
  for (const obj of jsonPayloads) {
    if (!obj || typeof obj !== 'object') continue;
    if (
      obj.mock === true ||
      obj.synthetic === true ||
      obj.synthetic_test === true ||
      obj.is_mock === true ||
      obj.meta?.is_mock === true ||
      obj.meta?.mock === true
    ) {
      return true;
    }
    if (Array.isArray(obj.rows) && obj.rows.some((r) => r && (r.mock === true || r.synthetic === true || r.synthetic_test === true))) {
      return true;
    }
    if (Array.isArray(obj) && obj.some((r) => r && (r.mock === true || r.synthetic === true || r.synthetic_test === true))) {
      return true;
    }
  }
  for (const txt of rawTexts) {
    const head = String(txt || '').replace(/^\uFEFF/, '').slice(0, 400);
    if (/^\s*#\s*(?:\[MOCK\]|mock\b|synthetic\b)/im.test(head)) return true;
  }
  return false;
}

function mergeGa4ByRoute(ga4Rows) {
  const map = new Map();
  for (const r of ga4Rows || []) {
    if (!r.route) continue;
    const prev = map.get(r.route) || { sessions: 0, weightedEng: 0, keyEvents: 0 };
    const sessions = prev.sessions + r.sessions;
    const weightedEng = prev.weightedEng + r.engagementRate * r.sessions;
    map.set(r.route, {
      sessions,
      weightedEng,
      engagementRate: sessions > 0 ? Number((weightedEng / sessions).toFixed(4)) : Math.max(prev.engagementRate || 0, r.engagementRate),
      keyEvents: prev.keyEvents + r.keyEvents,
    });
  }
  return map;
}

function a8Info(a8Inventory, route) {
  const hit = a8Inventory?.byRoute?.get(route);
  return hit ? { count: hit.count, materials: hit.materials } : { count: 0, materials: [] };
}

function calcPriorityScore({ impressions, ctr, position, bucket, a8SlotCount, ga4 }) {
  const expCtr = expectedCtrForPosition(position);
  const targetCtr = bucket === 'striking_distance' ? expectedCtrForPosition(5.0) : expCtr;
  const potentialClicksGain = Math.max(0, impressions * Math.max(0, targetCtr - ctr));
  const bucketWeight = bucket === 'zero_click_high_imp' ? 1.25 : bucket === 'quick_wins' ? 1.15 : 1.0;
  const a8Multiplier = a8SlotCount > 0 ? Number((1.50 + 0.15 * Math.min(a8SlotCount, 3)).toFixed(2)) : 1.0;
  const ga4Multiplier = ga4 && (ga4.engagementRate >= 0.55 || ga4.keyEvents > 0) ? 1.15 : 1.0;
  const priorityScore = Number((Math.max(1, potentialClicksGain) * bucketWeight * a8Multiplier * ga4Multiplier).toFixed(2));
  return {
    expectedCtr: Number(expCtr.toFixed(4)),
    targetCtr: Number(targetCtr.toFixed(4)),
    potentialClicksGain: Number(potentialClicksGain.toFixed(2)),
    a8Multiplier,
    ga4Multiplier,
    priorityScore,
  };
}

function sortFindings(arr) {
  return arr.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if ((b.a8SlotCount || 0) !== (a.a8SlotCount || 0)) return (b.a8SlotCount || 0) - (a.a8SlotCount || 0);
    if (b.impressions !== a.impressions) return b.impressions - a.impressions;
    return String(a.route || a.query || '').localeCompare(String(b.route || b.query || ''));
  });
}

export function diagnoseSearchPerformance({
  gscRows = [],
  bingRows = [],
  ga4Rows = [],
  a8Inventory = extractA8Inventory(null),
  minImpressions = DEFAULT_MIN_IMPRESSIONS,
  highImpThreshold = DEFAULT_HIGH_IMP_THRESHOLD,
  isMock = false,
} = {}) {
  const provenanceTag = isMock ? '[MOCK]' : '[LIVE]';
  const ga4Map = mergeGa4ByRoute(ga4Rows);
  const allRows = [
    ...gscRows.map((r) => ({ ...r, source: r.source || 'gsc' })),
    ...bingRows.map((r) => ({ ...r, source: r.source || 'bing' })),
  ];

  // Aggregate duplicates per (source, route, query).
  const aggMap = new Map();
  for (const r of allRows) {
    const key = `${r.source}|${r.route}|${r.query.toLowerCase()}`;
    const prev = aggMap.get(key);
    if (!prev) {
      aggMap.set(key, { ...r, posSum: r.position * Math.max(1, r.impressions), posWeight: Math.max(1, r.impressions) });
    } else {
      const w = Math.max(1, r.impressions);
      prev.clicks += r.clicks;
      prev.impressions += r.impressions;
      prev.posSum += r.position * w;
      prev.posWeight += w;
      prev.ctr = prev.impressions > 0 ? Number((prev.clicks / prev.impressions).toFixed(6)) : 0;
      prev.position = Number((prev.posSum / prev.posWeight).toFixed(2));
    }
  }
  const aggregated = [...aggMap.values()].map(({ posSum, posWeight, ...rest }) => rest);

  const buckets = {
    zero_click_high_imp: [],
    quick_wins: [],
    striking_distance: [],
    cannibalization: [],
    insufficient_data: [],
  };

  // Query-level cannibalization detection across >= 2 distinct routes.
  const queryGroups = new Map();
  for (const r of aggregated) {
    if (!r.query || !r.route) continue;
    const qKey = r.query.toLowerCase();
    let routeMap = queryGroups.get(qKey);
    if (!routeMap) {
      routeMap = { query: r.query, routes: new Map() };
      queryGroups.set(qKey, routeMap);
    }
    const prev = routeMap.routes.get(r.route) || { clicks: 0, impressions: 0, posSum: 0, posWeight: 0, sources: new Set() };
    const w = Math.max(1, r.impressions);
    prev.clicks += r.clicks;
    prev.impressions += r.impressions;
    prev.posSum += r.position * w;
    prev.posWeight += w;
    prev.sources.add(r.source);
    routeMap.routes.set(r.route, prev);
  }

  const perRouteFloor = Math.min(15, Math.ceil(minImpressions * 0.25));
  for (const group of queryGroups.values()) {
    if (group.routes.size < 2) continue;
    const ranked = [...group.routes.entries()]
      .map(([route, s]) => {
        const a8 = a8Info(a8Inventory, route);
        return {
          route,
          clicks: s.clicks,
          impressions: s.impressions,
          ctr: s.impressions > 0 ? Number((s.clicks / s.impressions).toFixed(4)) : 0,
          position: Number((s.posSum / s.posWeight).toFixed(2)),
          sources: [...s.sources].sort(),
          a8SlotCount: a8.count,
          a8Materials: a8.materials,
        };
      })
      .filter((x) => x.impressions >= perRouteFloor)
      .sort((a, b) => b.impressions - a.impressions);

    if (ranked.length < 2) continue;
    const totalImp = ranked.reduce((acc, x) => acc + x.impressions, 0);
    if (totalImp < minImpressions) continue;
    const withShares = ranked.map((x) => ({ ...x, impressionShare: Number((x.impressions / totalImp).toFixed(4)) }));
    if (withShares[1].impressionShare < 0.20) continue;

    const maxA8Slots = Math.max(...withShares.map((x) => x.a8SlotCount));
    const a8Multiplier = maxA8Slots > 0 ? Number((1.50 + 0.15 * Math.min(maxA8Slots, 3)).toFixed(2)) : 1.0;
    const totalClicks = withShares.reduce((acc, x) => acc + x.clicks, 0);
    const priorityScore = Number((Math.max(1, totalImp * 0.05) * a8Multiplier).toFixed(2));
    const labelBase = `cannibalization "${group.query}" (${withShares.length} URLs, ${totalImp} imp)`;
    buckets.cannibalization.push({
      bucket: 'cannibalization',
      displayLabel: isMock ? `[MOCK] ${labelBase}` : labelBase,
      query: group.query,
      route: withShares[0].route,
      competingRoutes: withShares,
      clicks: totalClicks,
      impressions: totalImp,
      a8SlotCount: maxA8Slots,
      a8Multiplier,
      priorityScore,
      action: 'CONSOLIDATE_OR_DIFFERENTIATE_INTENT',
    });
  }

  // Per-row diagnostic bucket classification with strict minImpressions guard.
  for (const r of aggregated) {
    const a8 = a8Info(a8Inventory, r.route);
    const ga4 = ga4Map.get(r.route) || null;
    const baseLabel = `${r.source.toUpperCase()} ${r.route || '(site)'}${r.query ? ` | "${r.query}"` : ''}`;

    if (r.impressions < minImpressions) {
      buckets.insufficient_data.push({
        bucket: 'INSUFFICIENT_DATA',
        displayLabel: isMock ? `[MOCK] ${baseLabel}` : baseLabel,
        source: r.source,
        route: r.route,
        query: r.query,
        clicks: r.clicks,
        impressions: r.impressions,
        ctr: r.ctr,
        position: r.position,
        a8SlotCount: a8.count,
        a8Materials: a8.materials,
        ga4,
        priorityScore: 0,
        action: 'HOLD_NO_REWRITE',
      });
      continue;
    }

    const expCtr = expectedCtrForPosition(r.position);
    let bucket = null;
    let action = '';
    if (r.position <= 10 && r.impressions >= Math.max(minImpressions, highImpThreshold) && (r.clicks === 0 || r.ctr <= 0.01)) {
      bucket = 'zero_click_high_imp';
      action = 'REWRITE_TITLE_DESC_DIRECT_ANSWER';
    } else if (r.position <= 10 && r.ctr < expCtr * 0.75) {
      bucket = 'quick_wins';
      action = 'SHARPEN_TITLE_CTR_HOOK';
    } else if (r.position > 10 && r.position <= 20) {
      bucket = 'striking_distance';
      action = 'ADD_TARGET_SECTION_AND_INTERNAL_LINKS';
    }
    if (!bucket) continue;

    const score = calcPriorityScore({
      impressions: r.impressions,
      ctr: r.ctr,
      position: r.position,
      bucket,
      a8SlotCount: a8.count,
      ga4,
    });

    buckets[bucket].push({
      bucket,
      displayLabel: isMock ? `[MOCK] ${baseLabel}` : baseLabel,
      source: r.source,
      route: r.route,
      query: r.query,
      clicks: r.clicks,
      impressions: r.impressions,
      ctr: r.ctr,
      position: r.position,
      a8SlotCount: a8.count,
      a8Materials: a8.materials,
      ga4,
      ...score,
      action,
    });
  }

  sortFindings(buckets.zero_click_high_imp);
  sortFindings(buckets.quick_wins);
  sortFindings(buckets.striking_distance);
  sortFindings(buckets.cannibalization);

  const topPriorities = sortFindings([
    ...buckets.zero_click_high_imp,
    ...buckets.quick_wins,
    ...buckets.striking_distance,
    ...buckets.cannibalization,
  ]).slice(0, 15);

  return {
    schemaVersion: 1,
    provenanceTag,
    isMock,
    banner: isMock
      ? '[MOCK] Synthetic/fixture input detected — do NOT rewrite live titles from these numbers.'
      : '[LIVE] Real export input.',
    thresholds: { minImpressions, highImpThreshold },
    a8InventorySummary: {
      totalSlots: a8Inventory.totalSlots,
      routesWithSlots: a8Inventory.routesWithSlots,
      source: a8Inventory.source,
    },
    counts: {
      rowsEvaluated: aggregated.length,
      ga4RoutesMerged: ga4Map.size,
      zero_click_high_imp: buckets.zero_click_high_imp.length,
      quick_wins: buckets.quick_wins.length,
      striking_distance: buckets.striking_distance.length,
      cannibalization: buckets.cannibalization.length,
      insufficient_data: buckets.insufficient_data.length,
    },
    topPriorities,
    buckets,
  };
}

export function renderMarkdownReport(report) {
  const prefix = report.isMock ? '[MOCK] ' : '';
  const lines = [
    `# ${prefix}SiliconBench GSC / Bing / GA4 0-Click & 38 A8 Priority Diagnosis`,
    '',
    `> ${report.banner}`,
    `- A8 inventory: ${report.a8InventorySummary.totalSlots} active slots across ${report.a8InventorySummary.routesWithSlots} routes (${report.a8InventorySummary.source})`,
    `- Thresholds: minImpressions=${report.thresholds.minImpressions}, highImpThreshold=${report.thresholds.highImpThreshold}`,
    `- Counts: zero_click_high_imp=${report.counts.zero_click_high_imp}, quick_wins=${report.counts.quick_wins}, striking_distance=${report.counts.striking_distance}, cannibalization=${report.counts.cannibalization}, INSUFFICIENT_DATA=${report.counts.insufficient_data}`,
    '',
    `## ${prefix}Top Priority Actions`,
    '',
    '| Score | Bucket | A8 Slots | Route / Query | Imp | Clicks | Pos | Action |',
    '| ---: | :--- | ---: | :--- | ---: | ---: | ---: | :--- |',
  ];
  for (const item of report.topPriorities) {
    lines.push(
      `| ${item.priorityScore} | ${item.bucket} | ${item.a8SlotCount} | ${item.displayLabel} | ${item.impressions} | ${item.clicks} | ${item.position ?? '-'} | ${item.action} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function readInputFile(filePath, defaultSource) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Input file not found: ${abs}`);
  }
  const raw = fs.readFileSync(abs, 'utf8');
  let parsed = null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    parsed = JSON.parse(trimmed);
  }
  return { abs, raw, parsed, source: defaultSource };
}

function main() {
  const args = process.argv.slice(2);
  let gscFiles = [];
  let bingFiles = [];
  let ga4Files = [];
  let distDir = path.resolve(process.cwd(), 'dist');
  let minImpressions = DEFAULT_MIN_IMPRESSIONS;
  let highImpThreshold = DEFAULT_HIGH_IMP_THRESHOLD;
  let cliMock = false;
  let jsonOut = null;
  let mdOut = null;

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if ((a === '--gsc' || a === '--input') && args[i + 1]) {
      gscFiles.push(args[++i]);
    } else if (a === '--bing' && args[i + 1]) {
      bingFiles.push(args[++i]);
    } else if (a === '--ga4' && args[i + 1]) {
      ga4Files.push(args[++i]);
    } else if (a === '--dist' && args[i + 1]) {
      distDir = path.resolve(args[++i]);
    } else if (a === '--min-impressions' && args[i + 1]) {
      minImpressions = Math.max(1, Number(args[++i]));
    } else if (a === '--high-imp' && args[i + 1]) {
      highImpThreshold = Math.max(1, Number(args[++i]));
    } else if (a === '--mock') {
      cliMock = true;
    } else if (a === '--json-out' && args[i + 1]) {
      jsonOut = path.resolve(args[++i]);
    } else if (a === '--md-out' && args[i + 1]) {
      mdOut = path.resolve(args[++i]);
    }
  }

  if (gscFiles.length === 0 && bingFiles.length === 0 && ga4Files.length === 0) {
    console.error('DIAGNOSE_GSC: ERROR specify at least one of --gsc, --bing, --ga4, or --input');
    process.exit(1);
  }

  const allPaths = [...gscFiles, ...bingFiles, ...ga4Files];
  const jsonPayloads = [];
  const rawTexts = [];
  const gscRows = [];
  const bingRows = [];
  const ga4Rows = [];

  try {
    for (const fp of gscFiles) {
      const f = readInputFile(fp, 'gsc');
      rawTexts.push(f.raw);
      if (f.parsed) jsonPayloads.push(f.parsed);
      gscRows.push(...normalizeSearchRows(f.parsed ?? f.raw, 'gsc'));
    }
    for (const fp of bingFiles) {
      const f = readInputFile(fp, 'bing');
      rawTexts.push(f.raw);
      if (f.parsed) jsonPayloads.push(f.parsed);
      bingRows.push(...normalizeSearchRows(f.parsed ?? f.raw, 'bing'));
    }
    for (const fp of ga4Files) {
      const f = readInputFile(fp, 'ga4');
      rawTexts.push(f.raw);
      if (f.parsed) jsonPayloads.push(f.parsed);
      ga4Rows.push(...normalizeGa4Rows(f.parsed ?? f.raw));
    }
  } catch (err) {
    console.error(`DIAGNOSE_GSC: ERROR ${err.message}`);
    process.exit(1);
  }

  const isMock = detectMockProvenance({ cliMock, inputPaths: allPaths, jsonPayloads, rawTexts });
  const a8Inventory = extractA8Inventory(distDir);
  const report = diagnoseSearchPerformance({
    gscRows,
    bingRows,
    ga4Rows,
    a8Inventory,
    minImpressions,
    highImpThreshold,
    isMock,
  });

  if (jsonOut) {
    fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
    fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  if (mdOut) {
    fs.mkdirSync(path.dirname(mdOut), { recursive: true });
    fs.writeFileSync(mdOut, renderMarkdownReport(report), 'utf8');
  }

  console.log(
    `${report.provenanceTag} DIAGNOSE_GSC: rows=${report.counts.rowsEvaluated} ` +
    `a8_slots=${report.a8InventorySummary.totalSlots} zero_click=${report.counts.zero_click_high_imp} ` +
    `quick_wins=${report.counts.quick_wins} striking=${report.counts.striking_distance} ` +
    `cannibal=${report.counts.cannibalization} insufficient=${report.counts.insufficient_data}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
