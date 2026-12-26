import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  canonicalizeRoute,
  detectMockProvenance,
  diagnoseSearchPerformance,
  extractA8Inventory,
  FALLBACK_A8_ROUTE_MAP,
  normalizeGa4Rows,
  normalizeSearchRows,
  parseCsv,
  renderMarkdownReport,
} from '../scripts/diagnose-gsc-0click.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const CLI = path.join(ROOT, 'scripts', 'diagnose-gsc-0click.mjs');

test('1. parseCsv strips UTF-8 BOM, skips # comment preamble, and handles quoted commas/quotes', () => {
  const csv = '\uFEFF# GA4 Export Header\n# Date: 2026-12\nPage,Query,Impressions\n"https://siliconbench.kanekiti1125.workers.dev/data/","m4, ""16gb""",120\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].Query, 'm4, "16gb"');
  assert.equal(rows[0].Impressions, '120');
});

test('2. normalizeSearchRows parses English GSC CSV with % CTR', () => {
  const csv = 'Top pages,Top queries,Clicks,Impressions,CTR,Position\nhttps://siliconbench.kanekiti1125.workers.dev/en/data/,m4 16gb llm,2,200,1.0%,4.2\n';
  const rows = normalizeSearchRows(csv, 'gsc');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].route, '/en/data/');
  assert.equal(rows[0].query, 'm4 16gb llm');
  assert.equal(rows[0].ctr, 0.01);
  assert.equal(rows[0].position, 4.2);
});

test('3. normalizeSearchRows parses Japanese GSC CSV headers', () => {
  const csv = '上位のページ,上位のクエリ,クリック数,表示回数,CTR,掲載順位\n/tools/apple-silicon-llm-calculator/,m4 vram 計算,1,150,0.67%,6.1\n';
  const rows = normalizeSearchRows(csv, 'gsc');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].route, '/tools/apple-silicon-llm-calculator/');
  assert.equal(rows[0].impressions, 150);
  assert.equal(rows[0].clicks, 1);
});

test('4. normalizeSearchRows parses GSC Search Analytics API JSON rows[].keys', () => {
  const apiJson = {
    rows: [
      { keys: ['m4 mac mini nvme', 'https://siliconbench.kanekiti1125.workers.dev/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/'], clicks: 0, impressions: 180, ctr: 0, position: 3.4 },
    ],
  };
  const rows = normalizeSearchRows(apiJson, 'gsc');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].query, 'm4 mac mini nvme');
  assert.equal(rows[0].route, '/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/');
});

test('5. normalizeSearchRows parses Bing Webmaster EN & JA CSV exports', () => {
  const en = 'URL,Keyword,Clicks,Impressions,CTR,Avg. Position\nhttps://siliconbench.kanekiti1125.workers.dev/en/tools/apple-silicon-llm-speed-kv-calculator/,kv cache calc,0,130,0%,5.0\n';
  const ja = 'ページ,キーワード,クリック数,インプレッション,クリック率,平均掲載順位\n/articles/japan-vps-5-providers-comparison-bot-llm/,国内vps llm,3,90,3.33%,12.5\n';
  const rEn = normalizeSearchRows(en, 'bing');
  const rJa = normalizeSearchRows(ja, 'bing');
  assert.equal(rEn[0].source, 'bing');
  assert.equal(rEn[0].impressions, 130);
  assert.equal(rJa[0].position, 12.5);
  assert.equal(rJa[0].route, '/articles/japan-vps-5-providers-comparison-bot-llm/');
});

test('6. normalizeGa4Rows parses JA & EN GA4 CSV/JSON and merges engagement boost', () => {
  const ga4Csv = '# Property: SiliconBench\nランディング ページ,セッション,エンゲージメント率,キーイベント\n/tools/vps-vs-local-mac-cost-calculator/?utm_source=x,80,68.5%,4\n';
  const ga4EnJson = [{ landingPage: '/en/data/', sessions: 40, engagementRate: 0.30, keyEvents: 0 }];
  const rJa = normalizeGa4Rows(ga4Csv);
  const rEn = normalizeGa4Rows(ga4EnJson);
  assert.equal(rJa[0].route, '/tools/vps-vs-local-mac-cost-calculator/');
  assert.equal(rJa[0].engagementRate, 0.685);
  assert.equal(rEn[0].route, '/en/data/');

  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/tools/vps-vs-local-mac-cost-calculator/', query: 'vps mac tco', clicks: 0, impressions: 120, ctr: 0, position: 5 },
      { route: '/en/data/', query: 'm4 data', clicks: 0, impressions: 120, ctr: 0, position: 5 },
    ],
    ga4Rows: [...rJa, ...rEn],
  });
  const boosted = diag.buckets.zero_click_high_imp.find((x) => x.route === '/tools/vps-vs-local-mac-cost-calculator/');
  const plain = diag.buckets.zero_click_high_imp.find((x) => x.route === '/en/data/');
  assert.equal(boosted.ga4Multiplier, 1.15);
  assert.equal(plain.ga4Multiplier, 1.0);
  assert.ok(boosted.priorityScore > plain.priorityScore);
});

test('7. canonicalizeRoute strips origin, query string, hash, and normalizes trailing slash', () => {
  assert.equal(canonicalizeRoute('https://siliconbench.kanekiti1125.workers.dev/data?foo=1#bar'), '/data/');
  assert.equal(canonicalizeRoute('https://siliconbench.kanekiti1125.workers.dev'), '/');
  assert.equal(canonicalizeRoute('articles/japan-vps-5-providers-comparison-bot-llm'), '/articles/japan-vps-5-providers-comparison-bot-llm/');
});

test('8. INSUFFICIENT_DATA guard prevents rewrites below minImpressions (boundary 49 vs 50)', () => {
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/data/', query: 'low imp query', clicks: 0, impressions: 49, ctr: 0, position: 3.0 },
      { route: '/data/', query: 'exact threshold query', clicks: 0, impressions: 50, ctr: 0, position: 3.0 },
    ],
    minImpressions: 50,
    highImpThreshold: 100,
  });
  assert.equal(diag.counts.insufficient_data, 1);
  assert.equal(diag.buckets.insufficient_data[0].bucket, 'INSUFFICIENT_DATA');
  assert.equal(diag.buckets.insufficient_data[0].action, 'HOLD_NO_REWRITE');
  assert.equal(diag.buckets.quick_wins.length, 1);
  assert.equal(diag.buckets.quick_wins[0].query, 'exact threshold query');
});

test('9. classifies zero_click_high_imp correctly (pos<=10, imp>=100, clicks=0 or ctr<=1%)', () => {
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/en/data/', query: 'zero click q', clicks: 0, impressions: 150, ctr: 0, position: 4.5 },
      { route: '/about/', query: 'sub 1pct q', clicks: 1, impressions: 200, ctr: 0.005, position: 6.0 },
    ],
  });
  assert.equal(diag.counts.zero_click_high_imp, 2);
  const items = diag.buckets.zero_click_high_imp;
  assert.ok(items[0].priorityScore >= items[1].priorityScore);
  assert.deepEqual(
    items.map((x) => x.query).sort(),
    ['sub 1pct q', 'zero click q']
  );
  assert.ok(items.every((x) => x.position <= 10 && x.impressions >= 100 && (x.clicks === 0 || x.ctr <= 0.01)));
});

test('10. classifies quick_wins when pos<=10 and CTR is below 75% of expected curve', () => {
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/en/data/', query: 'underperforming ctr', clicks: 4, impressions: 200, ctr: 0.02, position: 2.0 },
      { route: '/about/', query: 'healthy ctr', clicks: 40, impressions: 200, ctr: 0.20, position: 2.0 },
    ],
  });
  assert.equal(diag.counts.quick_wins, 1);
  assert.equal(diag.buckets.quick_wins[0].query, 'underperforming ctr');
});

test('11. classifies striking_distance strictly for 10 < position <= 20', () => {
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/data/', query: 'rank 11', clicks: 2, impressions: 100, ctr: 0.02, position: 11.0 },
      { route: '/about/', query: 'rank 20', clicks: 1, impressions: 100, ctr: 0.01, position: 20.0 },
      { route: '/privacy/', query: 'rank 21', clicks: 0, impressions: 100, ctr: 0, position: 21.0 },
    ],
  });
  assert.equal(diag.counts.striking_distance, 2);
  assert.ok(diag.buckets.striking_distance.every((x) => x.position > 10 && x.position <= 20));
});

test('12. detects cannibalization when >=2 routes each hold >=20% share of a query', () => {
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/compatibility/', query: 'm4 16gb matrix', clicks: 3, impressions: 60, ctr: 0.05, position: 7.0 },
      { route: '/apple-silicon-llm-matrix/', query: 'm4 16gb matrix', clicks: 2, impressions: 40, ctr: 0.05, position: 9.0 },
    ],
  });
  assert.equal(diag.counts.cannibalization, 1);
  assert.equal(diag.buckets.cannibalization[0].competingRoutes.length, 2);
  assert.equal(diag.buckets.cannibalization[0].a8SlotCount, 1);
});

test('13. ignores single-dominant query split (<20% secondary share) for cannibalization', () => {
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/compatibility/', query: 'dominant query', clicks: 10, impressions: 180, ctr: 0.055, position: 4.0 },
      { route: '/data/', query: 'dominant query', clicks: 0, impressions: 20, ctr: 0, position: 14.0 },
    ],
  });
  assert.equal(diag.counts.cannibalization, 0);
});

test('14. extractA8Inventory matches all 38 live active xserver-vps-cloud slots in dist/ and fallback map', () => {
  const live = extractA8Inventory(DIST);
  const fallback = extractA8Inventory('/nonexistent-dist-path');
  assert.equal(live.totalSlots, 38);
  assert.equal(live.routesWithSlots, 30);
  assert.equal(fallback.totalSlots, 38);
  assert.equal(fallback.routesWithSlots, Object.keys(FALLBACK_A8_ROUTE_MAP).length);
  for (const [route, info] of live.byRoute.entries()) {
    assert.deepEqual(fallback.byRoute.get(route), info, `Mismatch on ${route}`);
  }
});

test('15. A8 1-slot and 3-slot multipliers strictly outrank identical non-A8 pages', () => {
  const inv = extractA8Inventory(DIST);
  const diag = diagnoseSearchPerformance({
    gscRows: [
      { route: '/data/', query: 'bench', clicks: 0, impressions: 150, ctr: 0, position: 5 },
      { route: '/compatibility/', query: 'bench', clicks: 0, impressions: 150, ctr: 0, position: 5 },
      { route: '/tools/apple-silicon-llm-calculator/', query: 'bench', clicks: 0, impressions: 150, ctr: 0, position: 5 },
    ],
    a8Inventory: inv,
  });
  const list = diag.buckets.zero_click_high_imp;
  assert.equal(list[0].route, '/tools/apple-silicon-llm-calculator/');
  assert.equal(list[0].a8SlotCount, 3);
  assert.equal(list[0].a8Multiplier, 1.95);
  assert.equal(list[1].route, '/compatibility/');
  assert.equal(list[1].a8Multiplier, 1.65);
  assert.equal(list[2].route, '/data/');
  assert.equal(list[2].a8Multiplier, 1.0);
  assert.ok(list[0].priorityScore > list[1].priorityScore);
  assert.ok(list[1].priorityScore > list[2].priorityScore);
});

test('16. detectMockProvenance enforces [MOCK] on --mock, fixture/sample filenames, and synthetic JSON flags', () => {
  assert.equal(detectMockProvenance({ cliMock: true }), true);
  assert.equal(detectMockProvenance({ inputPaths: ['/tmp/gsc_sample_export.csv'] }), true);
  assert.equal(detectMockProvenance({ inputPaths: ['/tmp/fixtures/data.json'] }), true);
  assert.equal(detectMockProvenance({ jsonPayloads: [{ synthetic: true, rows: [] }] }), true);
  assert.equal(detectMockProvenance({ rawTexts: ['# [MOCK] synthetic export\nPage,Clicks\n'] }), true);
  assert.equal(detectMockProvenance({ inputPaths: ['/var/exports/gsc_prod_202612.csv'], rawTexts: ['Page,Clicks\n'] }), false);

  const mockReport = diagnoseSearchPerformance({
    gscRows: [{ route: '/data/', query: 'q', clicks: 0, impressions: 120, ctr: 0, position: 5 }],
    isMock: true,
  });
  assert.equal(mockReport.provenanceTag, '[MOCK]');
  assert.ok(mockReport.buckets.zero_click_high_imp[0].displayLabel.startsWith('[MOCK] '));
  assert.ok(renderMarkdownReport(mockReport).startsWith('# [MOCK] '));
});

test('17. clean production input carries [LIVE] tag without [MOCK] label', () => {
  const report = diagnoseSearchPerformance({
    gscRows: [{ route: '/data/', query: 'real query', clicks: 0, impressions: 120, ctr: 0, position: 5 }],
    isMock: false,
  });
  assert.equal(report.provenanceTag, '[LIVE]');
  assert.ok(!renderMarkdownReport(report).includes('[MOCK]'));
});

test('18. CLI end-to-end writes JSON/MD with [MOCK] on synthetic CSV and exits non-zero without inputs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-gsc-cli-'));
  try {
    const csvPath = path.join(tmpDir, 'gsc_mock_202612.csv');
    const jsonOut = path.join(tmpDir, 'out.json');
    const mdOut = path.join(tmpDir, 'out.md');
    fs.writeFileSync(
      csvPath,
      'Page,Query,Clicks,Impressions,CTR,Position\n/tools/vps-vs-local-mac-cost-calculator/,mac vs vps,0,210,0%,4.0\n/data/,tiny query,0,10,0%,3.0\n',
      'utf8',
    );
    const stdout = execFileSync(
      process.execPath,
      [CLI, '--gsc', csvPath, '--dist', DIST, '--json-out', jsonOut, '--md-out', mdOut],
      { encoding: 'utf8' },
    );
    assert.ok(stdout.startsWith('[MOCK] DIAGNOSE_GSC:'), stdout);
    const saved = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
    assert.equal(saved.isMock, true);
    assert.equal(saved.a8InventorySummary.totalSlots, 38);
    assert.equal(saved.counts.zero_click_high_imp, 1);
    assert.equal(saved.counts.insufficient_data, 1);
    assert.ok(fs.readFileSync(mdOut, 'utf8').startsWith('# [MOCK] '));

    const bad = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
    assert.notEqual(bad.status, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
