import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeXWeightedLength,
  lintXDraftsMarkdown,
  DEFAULT_DRAFTS_FILE,
  JA_WEIGHT_LIMIT,
  EN_WEIGHT_LIMIT,
  SCALE_MAX,
} from '../scripts/lint-x-drafts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE_MD = fs.readFileSync(path.join(ROOT, DEFAULT_DRAFTS_FILE), 'utf8');

function lintWith(md, overrides = {}) {
  return lintXDraftsMarkdown(md, { repoRoot: ROOT, ...overrides });
}

test('live 12/28 X launch pack passes all Wave 3 quarantine rules with 0 violations', () => {
  const report = lintWith(LIVE_MD);
  assert.equal(report.status, 'PASS', report.violations.join('\n'));
  assert.equal(report.violationCount, 0);
  assert.equal(report.postsChecked, 10);
  assert.equal(report.jaCount, 6);
  assert.equal(report.enCount, 4);
  assert.equal(report.totalCodeBlocks, 10);
  assert.ok(report.jaccard.ja.maxJ3 <= 0.15, `JA maxJ3=${report.jaccard.ja.maxJ3}`);
  assert.ok(report.jaccard.en.maxJ3 <= 0.15, `EN maxJ3=${report.jaccard.en.maxJ3}`);
  for (const p of report.posts) {
    if (p.lang === 'ja') {
      assert.ok(p.xWeight <= JA_WEIGHT_LIMIT, `${p.id} weight=${p.xWeight}`);
      assert.ok(p.headroom280 >= 15, `${p.id} headroom=${p.headroom280}`);
    } else {
      assert.ok(p.xWeight <= EN_WEIGHT_LIMIT, `${p.id} weight=${p.xWeight}`);
    }
    assert.equal(p.scaleMax, SCALE_MAX);
  }
});

test('computeXWeightedLength follows official X v3 weights (URL=23, full-width=2, half-width=1)', () => {
  const url = 'https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01';
  const res = computeXWeightedLength(`#PR テスト ${url}`);
  // '#PR '(4) + 'テスト'(6) + ' '(1) + URL(23) = 34
  assert.equal(res.xWeight, 34);
  assert.equal(res.headroom280, 246);
  assert.equal(res.urls.length, 1);
});

test('enforces fixed leading #PR (JA) and #ad (EN) disclosure position', () => {
  const missingJa = LIVE_MD.replace('#PR 16GBと24GBの差額3万円を払う前に：', '16GBと24GBの差額3万円を払う前に：');
  assert.ok(lintWith(missingJa).violations.some((v) => v.includes('MISSING_OR_BURIED_PR_AD_DISCLOSURE')));

  const buriedJa = LIVE_MD.replace(
    '#PR 16GBと24GBの差額3万円を払う前に：',
    '16GBと24GBの差額3万円を払う前に：#PR ',
  );
  assert.ok(lintWith(buriedJa).violations.some((v) => v.includes('MISSING_OR_BURIED_PR_AD_DISCLOSURE')));

  const wrongEn = LIVE_MD.replace('#ad +57.4% decode gain', '#PR +57.4% decode gain');
  assert.ok(lintWith(wrongEn).violations.some((v) => v.includes('MISSING_OR_BURIED_PR_AD_DISCLOSURE')));
});

test('flags JA post exceeding 260/280 weighted limit and EN post exceeding 245/280', () => {
  const longJa = LIVE_MD.replace(
    '境界 [実測2026-11-28] https://',
    '境界となるため事前確認を推奨します。さらにモデル重みとKVキャッシュの合計容量を必ず計測して運用してください [実測2026-11-28] https://',
  );
  assert.ok(lintWith(longJa).violations.some((v) => v.includes('JA-01: X_WEIGHT_LIMIT_EXCEEDED')));

  const longEn = LIVE_MD.replace(
    '82.271s [Measured 2026-11-28] https://',
    '82.271s on uncached sequential prompt runs under sustained memory pressure [Measured 2026-11-28] https://',
  );
  assert.ok(lintWith(longEn).violations.some((v) => v.includes('EN-01: X_WEIGHT_LIMIT_EXCEEDED')));
});

test('flags opening 10-char contiguous duplicates across posts', () => {
  const dup = LIVE_MD.replace(
    '#PR Dirtyヒープ2,374→236MB（-90.06%）：',
    '#PR 16GBと24GBの差額3万円も比較：',
  );
  assert.ok(lintWith(dup).violations.some((v) => v.includes('OPENING_10CHAR_DUPLICATE')));
});

test('flags forbidden hyperbole terms constructed dynamically', () => {
  const cases = [
    ['最', '安'].join(''),
    ['絶', '対'].join(''),
    ['確', '実'].join(''),
    ['No', '.', '1'].join(''),
    ['guaran', 'teed'].join(''),
    ['cheap', 'est'].join(''),
  ];
  for (const term of cases) {
    const mutated = LIVE_MD.replace('境界 [実測2026-11-28]', `境界(${term}) [実測2026-11-28]`);
    const r = lintWith(mutated);
    assert.ok(r.violations.some((v) => v.includes('FORBIDDEN_HYPERBOLE')), `expected hyperbole fail for ${term}`);
  }
});

test('flags missing condition token and missing provenance/measurement date tag', () => {
  const noDate = LIVE_MD.replace(' [実測2026-11-28]', '');
  assert.ok(lintWith(noDate).violations.some((v) => v.includes('MISSING_SOURCE_OR_DATE_TAG')));

  const noCond = LIVE_MD.replace(
    '4時間150周の連続負荷でもpmset熱警告0件・エラー0件：1K平均17.67・4K平均16.14・8K平均15.11tok/sを維持し、筐体発熱より先に統合メモリ容量が律速',
    '4時間の連続負荷でも熱警告0件・エラー0件：1K平均17.67・4K平均16.14・8K平均15.11tok/sを維持し、筐体発熱より先に統合メモリ容量が律速',
  );
  assert.ok(lintWith(noCond).violations.some((v) => v.includes('MISSING_CONDITION_TOKEN')));
});

test('flags forbidden ASP domain, URL shortener, and cross-brand terms', () => {
  const badAsp = `https://px.${['a8', 'net'].join('.')}/svt/ejp?test=1`;
  const rAsp = lintWith(`${LIVE_MD}\n${badAsp}\n`);
  assert.ok(rAsp.violations.some((v) => v.includes('FORBIDDEN_TOKEN_DOC')));
  assert.ok(rAsp.violations.some((v) => v.includes('URL_ORIGIN_BLOCKED')));

  const badShort = `https://${['bit', 'ly'].join('.')}/abc123`;
  const rShort = lintWith(`${LIVE_MD}\n${badShort}\n`);
  assert.ok(rShort.violations.some((v) => v.includes('FORBIDDEN_TOKEN_DOC')));
  assert.ok(rShort.violations.some((v) => v.includes('URL_ORIGIN_BLOCKED')));

  const brand = ['Auto', 'Tool', ' ', 'Lab'].join('');
  assert.ok(lintWith(`${LIVE_MD}\n${brand}\n`).violations.some((v) => v.includes('FORBIDDEN_TOKEN_DOC')));
});

test('flags missing UTM parameters, nonexistent route, nonexistent source_ref, and Jaccard > 0.15', () => {
  const rNoUtm = lintWith(
    LIVE_MD.replace('?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01', ''),
  );
  assert.ok(rNoUtm.violations.some((v) => v.includes('URL_MISSING_UTM')));

  const rBadRoute = lintWith(
    LIVE_MD.replace('/en/data/?utm_source=x', '/en/nonexistent-page/?utm_source=x'),
  );
  assert.ok(rBadRoute.violations.some((v) => v.includes('URL_ROUTE_NOT_IN_LOCK')));

  const rBadRef = lintWith(
    LIVE_MD.replace('public/data/siliconbench-measured-v1.json', 'public/data/does-not-exist.json'),
  );
  assert.ok(rBadRef.violations.some((v) => v.includes('SOURCE_REF_NOT_FOUND')));

  const dupJaccard = LIVE_MD.replace(
    '#PR Dirtyヒープ2,374→236MB（-90.06%）：llama-server既定から--cache-ram 0とdraft-mtpを適用した結果、Swap増減も+2,621.2→-122.8MBへ逆転し10.3→16.21tok/s改善 [計測2026-11-28]',
    '#PR 24GBと16GBの差額3万円を払う前に：M4 16GBのMetal上限は実測12.42GiB。7.37GiBの27B Q2_0は16.21tok/sで収まり、約16.5GiBの27B Q4_K_Mは32GB以上が境界の追試 [実測2026-11-28]',
  );
  assert.ok(lintWith(dupJaccard).violations.some((v) => v.includes('JACCARD_3GRAM_JA_EXCEEDED')));
});
