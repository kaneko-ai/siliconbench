import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeXCharLength, lintXDraftsMarkdown, DEFAULT_DRAFTS_FILE } from '../scripts/lint-x-drafts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE_MD = fs.readFileSync(path.join(ROOT, DEFAULT_DRAFTS_FILE), 'utf8');

function lintWith(md, overrides = {}) {
  return lintXDraftsMarkdown(md, { repoRoot: ROOT, ...overrides });
}

test('live 12/28 X launch pack passes all quarantine rules with 0 violations', () => {
  const report = lintWith(LIVE_MD);
  assert.equal(report.status, 'PASS', report.violations.join('\n'));
  assert.equal(report.violationCount, 0);
  assert.equal(report.postsChecked, 10);
  assert.equal(report.jaCount, 6);
  assert.equal(report.enCount, 4);
  assert.equal(report.totalCodeBlocks, 10);
  assert.ok(report.jaccard.ja.maxJ3 <= 0.15, `JA maxJ3=${report.jaccard.ja.maxJ3}`);
  assert.ok(report.jaccard.en.maxJ3 <= 0.15, `EN maxJ3=${report.jaccard.en.maxJ3}`);
});

test('computeXCharLength counts any URL as exactly 23 characters', () => {
  const url = 'https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01';
  const res = computeXCharLength(`#PR テスト ${url}`);
  assert.equal(res.xChars, Array.from('#PR テスト ').length + 23);
  assert.equal(res.urls.length, 1);
});

test('flags missing #PR/#ad disclosure', () => {
  const mutated = LIVE_MD.replace('#PR M4 Mac mini 16GBのMetal上限は実測12.42 GiB', 'M4 Mac mini 16GBのMetal上限は実測12.42 GiB');
  const report = lintWith(mutated);
  assert.equal(report.status, 'FAIL');
  assert.ok(report.violations.some((v) => v.includes('MISSING_OR_BURIED_PR_AD_DISCLOSURE')));
});

test('flags JA post exceeding 140 X-adjusted characters', () => {
  const mutated = LIVE_MD.replace(
    '32GB以上が境界 https://',
    '32GB以上が境界であり実運用では必ず確認が必要です https://',
  );
  const report = lintWith(mutated);
  assert.equal(report.status, 'FAIL');
  assert.ok(report.violations.some((v) => v.includes('X_CHAR_LIMIT_EXCEEDED')));
});

test('flags EN post exceeding 260 X-adjusted characters', () => {
  const mutated = LIVE_MD.replace(
    'averages 82.271s https://',
    'averages 82.271s on uncached sequential prompts during physical stress runs https://',
  );
  const report = lintWith(mutated);
  assert.equal(report.status, 'FAIL');
  assert.ok(report.violations.some((v) => v.includes('X_CHAR_LIMIT_EXCEEDED')));
});

test('flags forbidden ASP domain and URL shortener links', () => {
  const badAsp = `https://px.${['a8', 'net'].join('.')}/svt/ejp?test=1`;
  const rAsp = lintWith(`${LIVE_MD}\n${badAsp}\n`);
  assert.ok(rAsp.violations.some((v) => v.includes('FORBIDDEN_TOKEN_DOC')));
  assert.ok(rAsp.violations.some((v) => v.includes('URL_ORIGIN_BLOCKED')));

  const badShort = `https://${['bit', 'ly'].join('.')}/abc123`;
  const rShort = lintWith(`${LIVE_MD}\n${badShort}\n`);
  assert.ok(rShort.violations.some((v) => v.includes('FORBIDDEN_TOKEN_DOC')));
  assert.ok(rShort.violations.some((v) => v.includes('URL_ORIGIN_BLOCKED')));
});

test('flags forbidden cross-brand terms constructed dynamically', () => {
  const brand = ['Auto', 'Tool', ' ', 'Lab'].join('');
  const r = lintWith(`${LIVE_MD}\n${brand}\n`);
  assert.equal(r.status, 'FAIL');
  assert.ok(r.violations.some((v) => v.includes('FORBIDDEN_TOKEN_DOC')));
});

test('flags missing UTM parameters and nonexistent SiliconBench route', () => {
  const rNoUtm = lintWith(
    LIVE_MD.replace('?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01', ''),
  );
  assert.ok(rNoUtm.violations.some((v) => v.includes('URL_MISSING_UTM')));

  const rBadRoute = lintWith(
    LIVE_MD.replace('/en/data/?utm_source=x', '/en/nonexistent-page/?utm_source=x'),
  );
  assert.ok(rBadRoute.violations.some((v) => v.includes('URL_ROUTE_NOT_IN_LOCK')));
});

test('flags missing or nonexistent source_ref path', () => {
  const r = lintWith(
    LIVE_MD.replace('public/data/siliconbench-measured-v1.json', 'public/data/does-not-exist.json'),
  );
  assert.equal(r.status, 'FAIL');
  assert.ok(r.violations.some((v) => v.includes('SOURCE_REF_NOT_FOUND')));
});

test('flags language-partitioned 3-gram Jaccard > 0.15', () => {
  const ja01Body = '#PR M4 Mac mini 16GBのMetal上限は実測12.42 GiB（-22.38%）。7.37 GiBの27B Q2_0は16.21 tok/sで収まり、約16.5 GiBの27B Q4_K_Mは32GB以上が境界';
  const r = lintWith(
    LIVE_MD.replace(
      '#PR llama-server標準で2,374 MBのDirtyヒープは--cache-ram 0とdraft-mtpで236 MB（-90.06%）へ縮小。Swapも-122.8 MBに転じ10.3→16.21 tok/s改善',
      `${ja01Body.slice(0, 75)}の追試メモ`,
    ),
  );
  assert.equal(r.status, 'FAIL');
  assert.ok(r.violations.some((v) => v.includes('JACCARD_3GRAM_JA_EXCEEDED')));
});
