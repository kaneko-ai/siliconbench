/**
 * Lane 7 統合テスト（Node.js 組み込み test runner: `node --test tests/lane7_mcp_and_worker.test.mjs`）
 * 1. Cloudflare Worker Temporal API 日付バケット処理（UTC境界・うるう年・フォールバック・例外耐性）
 * 2. SIGNALZ `/api/feedback-guide` エンドポイント & 静的 JSON 一致検証
 * 3. Entity Knowledge Graph (`src/lib/geoSchema.js`) & `public/data/entity-knowledge-graph.json` 整合性
 * 4. `siliconbench-mcp` ローカル MCP サーバー実プロセス stdio JSON-RPC 2.0 E2E テスト
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import worker, {
  buildClickEvent,
  handleFeedbackGuideRequest,
  resolveUtcDateBucket,
} from '../worker/index.js';
import { FEEDBACK_GUIDE_SPEC } from '../worker/feedbackGuide.js';
import {
  CORRECTION_POLICY_URL,
  DATASET_ID,
  ENTITY_KG_URL,
  HARDWARE_M4_16GB_ID,
  MCP_SERVER_ID,
  ORG_ID,
  buildEmpiricalDatasetSchema,
  buildEntityKnowledgeGraph,
  buildOrganizationSchema,
} from '../src/lib/geoSchema.js';
import { computeApiVsMac } from '../src/lib/apiVsMac.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function createMockTemporal(fixedIso = '2026-12-03T01:02:03Z') {
  function wrapInstant(epochMs) {
    const d = new Date(epochMs);
    const yyyy = String(d.getUTCFullYear()).padStart(4, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    return {
      epochMilliseconds: epochMs,
      toString: () => d.toISOString(),
      toZonedDateTimeISO: (tz) => {
        assert.equal(tz, 'UTC');
        return {
          toPlainDate: () => ({
            toString: () => dateStr,
          }),
        };
      },
    };
  }
  return {
    Now: {
      instant: () => wrapInstant(Date.parse(fixedIso)),
    },
    Instant: {
      fromEpochMilliseconds: (ms) => wrapInstant(ms),
      from: (iso) => wrapInstant(Date.parse(iso)),
    },
  };
}

test('Worker resolveUtcDateBucket uses Temporal API across UTC midnight, leap day, and year boundary', () => {
  const mockTemporal = createMockTemporal('2026-12-03T00:00:00Z');

  // Temporal.Now.instant() 経路（nowInput 省略時）
  const nowBucket = resolveUtcDateBucket(null, mockTemporal);
  assert.equal(nowBucket.clockSource, 'temporal');
  assert.equal(nowBucket.date, '2026-12-03');
  assert.equal(nowBucket.ts, '2026-12-03T00:00:00.000Z');

  // JST 08:59 (UTC 23:59) と JST 09:00 (UTC 00:00) の日付境界
  const beforeUtcMidnight = resolveUtcDateBucket(new Date('2026-12-02T23:59:59.999Z'), mockTemporal);
  assert.equal(beforeUtcMidnight.clockSource, 'temporal');
  assert.equal(beforeUtcMidnight.date, '2026-12-02');

  const atUtcMidnight = resolveUtcDateBucket(new Date('2026-12-03T00:00:00.000Z'), mockTemporal);
  assert.equal(atUtcMidnight.clockSource, 'temporal');
  assert.equal(atUtcMidnight.date, '2026-12-03');

  // うるう日・年越し境界
  const leapDay = resolveUtcDateBucket(new Date('2028-02-29T12:34:56.000Z'), mockTemporal);
  assert.equal(leapDay.date, '2028-02-29');
  const yearEnd = resolveUtcDateBucket(new Date('2026-12-31T23:59:59.000Z'), mockTemporal);
  const yearStart = resolveUtcDateBucket(new Date('2027-01-01T00:00:00.000Z'), mockTemporal);
  assert.equal(yearEnd.date, '2026-12-31');
  assert.equal(yearStart.date, '2027-01-01');
});

test('Worker resolveUtcDateBucket falls back safely when Temporal is unavailable or throws', () => {
  const fixedDate = new Date('2026-12-03T15:30:00.000Z');

  // Temporal 未実装環境フォールバック
  const noTemporal = resolveUtcDateBucket(fixedDate, undefined);
  assert.equal(noTemporal.clockSource, 'date_fallback');
  assert.equal(noTemporal.date, '2026-12-03');
  assert.equal(noTemporal.ts, '2026-12-03T15:30:00.000Z');

  // Temporal 例外発生時フェイルオープン
  const brokenTemporal = {
    Now: {
      instant() {
        throw new Error('Temporal runtime failure');
      },
    },
    Instant: {
      fromEpochMilliseconds() {
        throw new Error('Temporal Instant failure');
      },
    },
  };
  const recovered = resolveUtcDateBucket(fixedDate, brokenTemporal);
  assert.equal(recovered.clockSource, 'date_fallback');
  assert.equal(recovered.date, '2026-12-03');

  // buildClickEvent の厳密7キー（ゼロPII）契約維持
  const reqUrl = new URL('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps');
  const req = new Request(reqUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 Chrome/131.0.0.0',
      'CF-Connecting-IP': '198.51.100.77',
    },
  });
  const ev = buildClickEvent('xserver-vps', req, reqUrl, fixedDate, createMockTemporal());
  assert.deepEqual(Object.keys(ev).sort(), ['date', 'lang', 'ref', 'slug', 'ts', 'type', 'v']);
  assert.equal(ev.date, '2026-12-03');
});

test('Worker /api/feedback-guide serves SIGNALZ JSON to bots and browsers and matches static JSON', async () => {
  const staticJson = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/correction-and-benchmark-request.json'), 'utf8'),
  );
  assert.deepEqual(staticJson, FEEDBACK_GUIDE_SPEC);

  for (const ua of ['curl/8.5.0', 'ClaudeBot/1.0', 'Mozilla/5.0 Safari/605.1.15']) {
    const res = await worker.fetch(
      new Request('https://siliconbench.kanekiti1125.workers.dev/api/feedback-guide', {
        method: 'GET',
        headers: { 'User-Agent': ua },
      }),
      {},
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
    assert.match(res.headers.get('X-SiliconBench-Date-UTC') || '', /^\d{4}-\d{2}-\d{2}$/);
    const body = await res.json();
    assert.deepEqual(body, staticJson);
  }

  const headRes = await worker.fetch(
    new Request('https://siliconbench.kanekiti1125.workers.dev/api/feedback-guide/', { method: 'HEAD' }),
    {},
  );
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');

  const optRes = handleFeedbackGuideRequest(
    new Request('https://siliconbench.kanekiti1125.workers.dev/api/feedback-guide', { method: 'OPTIONS' }),
    new Date('2026-12-03T00:00:00Z'),
    createMockTemporal(),
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('X-SiliconBench-Date-UTC'), '2026-12-03');

  const postRes = await worker.fetch(
    new Request('https://siliconbench.kanekiti1125.workers.dev/api/feedback-guide', { method: 'POST' }),
    {},
  );
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get('Allow'), 'GET, HEAD, OPTIONS');
});

test('Worker retires /go/* with 410 (no 403/302) and accepts passive POST /api/click-event', async () => {
  for (const ua of ['Mozilla/5.0 Chrome/131.0.0.0', 'curl/8.5.0', 'GPTBot/1.0', 'Amazonbot/0.1']) {
    const goRes = await worker.fetch(
      new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', {
        method: 'GET',
        headers: { 'User-Agent': ua },
      }),
      {},
    );
    assert.equal(goRes.status, 410);
    assert.equal(goRes.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  }

  const kvStore = new Map();
  const pending = [];
  const clickRes = await worker.fetch(
    new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ slug: 'xserver-vps', ref: '/tools/apple-silicon-llm-calculator/', lang: 'ja' }),
    }),
    {
      CLICK_METRICS_KV: {
        async get(k) {
          return kvStore.get(k) ?? null;
        },
        async put(k, v) {
          kvStore.set(k, v);
        },
      },
    },
    {
      waitUntil(p) {
        pending.push(p);
      },
    },
  );
  assert.equal(clickRes.status, 204);
  await Promise.all(pending);
  assert.equal(kvStore.size, 1);

  const badRes = await worker.fetch(
    new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
      method: 'POST',
      body: JSON.stringify({ slug: 'unregistered-slug' }),
    }),
    {},
  );
  assert.equal(badRes.status, 404);
});

test('Entity Knowledge Graph matches public/data/entity-knowledge-graph.json and links canonical @ids', () => {
  const org = buildOrganizationSchema('en');
  assert.equal(org['@id'], ORG_ID);
  assert.equal(org.correctionsPolicy, CORRECTION_POLICY_URL);

  const ds = buildEmpiricalDatasetSchema('en');
  assert.equal(ds['@id'], DATASET_ID);
  assert.equal(ds.identifier, 'siliconbench-measured-v1');
  assert.deepEqual(ds.about, { '@id': HARDWARE_M4_16GB_ID });

  const kg = buildEntityKnowledgeGraph();
  const diskKg = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/entity-knowledge-graph.json'), 'utf8'),
  );
  assert.deepEqual(kg, diskKg);
  const ids = new Set(kg['@graph'].map((n) => n['@id']));
  assert.ok(ids.has(ORG_ID));
  assert.ok(ids.has(DATASET_ID));
  assert.ok(ids.has(HARDWARE_M4_16GB_ID));
  assert.ok(ids.has(MCP_SERVER_ID));
  assert.equal(kg['@graph'].find((n) => n['@id'] === MCP_SERVER_ID)?.url, 'https://siliconbench.kanekiti1125.workers.dev/llms.txt');
  assert.ok(ENTITY_KG_URL.endsWith('/data/entity-knowledge-graph.json'));
});

function runMcpSession(requests) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT_DIR, 'mcp-server/server.mjs')], {
      cwd: ROOT_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });

    for (const req of requests) {
      const line = typeof req === 'string' ? req : JSON.stringify(req);
      child.stdin.write(`${line}\n`);
    }
    child.stdin.end();
  });
}

test('siliconbench-mcp stdio server handles full MCP lifecycle, all 3 tools, resources, and errors', async () => {
  const requests = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'ping', params: {} },
    { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} },
    { jsonrpc: '2.0', id: 4, method: 'resources/list', params: {} },
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'resources/read',
      params: { uri: 'siliconbench://data/measured-v1' },
    },
    // Tool 1a: Measured hardware + model
    {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'check_mac_llm_compatibility',
        arguments: { hardware_id: 'm4-16gb', model_id: 'bonsai-25-27b-q2-0-mtp', context_k: 8, lang: 'en' },
      },
    },
    // Tool 1b: OOM 70B on 16GB + alias
    {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'check_mac_llm_compatibility',
        arguments: { hardware_id: 'M4 16GB', model_id: 'llama-70b', context_k: 4, lang: 'ja' },
      },
    },
    // Tool 1c: Hardware-only ranking + model alias
    {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: {
        name: 'check_mac_llm_compatibility',
        arguments: { hardware_id: 'M4 Pro 48GB', context_k: 16, lang: 'en' },
      },
    },
    // Tool 1d: Invalid hardware ID
    {
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: {
        name: 'check_mac_llm_compatibility',
        arguments: { hardware_id: 'nonexistent-chip', model_id: 'qwen-7b' },
      },
    },
    // Tool 2a: Breakeven preset + mac_id alias
    {
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: {
        name: 'calc_api_vs_mac_breakeven',
        arguments: { preset: 'agent', mac_id: 'm4-16gb', currency: 'USD', lang: 'en' },
      },
    },
    // Tool 2b: Custom API pricing
    {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'calc_api_vs_mac_breakeven',
        arguments: {
          input_usd_per_1m: 5.0,
          output_usd_per_1m: 20.0,
          input_m_per_month: 60,
          output_m_per_month: 12,
          mac_id: 'm4-24gb',
          currency: 'JPY',
          lang: 'ja',
        },
      },
    },
    // Tool 3a: All empirical records
    {
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'get_empirical_benchmark', arguments: { lang: 'ja' } },
    },
    // Tool 3b: Endurance category filter
    {
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'get_empirical_benchmark', arguments: { category: 'endurance_4h' } },
    },
    // Tool 3c: Unmeasured hardware filter -> 0 records + strict notice
    {
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'get_empirical_benchmark', arguments: { hardware_id: 'm4-max-128gb' } },
    },
    // Malformed JSON + unknown method error handling
    '{invalid json',
    { jsonrpc: '2.0', id: 15, method: 'unknown/method', params: {} },
  ];

  const { code, stdout, stderr } = await runMcpSession(requests);
  assert.equal(code, 0, `stderr=${stderr}`);
  assert.equal(stderr.trim(), '');

  const lines = stdout.trim().split('\n').map((l) => JSON.parse(l));
  // notification (notifications/initialized) には応答が返らないため 16 レスポンス
  assert.equal(lines.length, 16);

  const byId = new Map(lines.filter((x) => x.id !== null).map((x) => [x.id, x]));
  assert.equal(byId.get(1).result.serverInfo.name, 'siliconbench-mcp');
  assert.deepEqual(byId.get(2).result, {});
  assert.deepEqual(
    byId.get(3).result.tools.map((t) => t.name),
    ['check_mac_llm_compatibility', 'calc_api_vs_mac_breakeven', 'get_empirical_benchmark'],
  );
  assert.equal(byId.get(4).result.resources.length, 3);
  const measuredRes = JSON.parse(byId.get(5).result.contents[0].text);
  assert.equal(measuredRes.record_count, 13);

  // 1a: Measured M4 16GB + Bonsai
  const r1a = byId.get(6).result;
  assert.equal(r1a.isError, false);
  assert.equal(r1a.structuredContent.data_classification, 'measured_full');
  assert.equal(r1a.structuredContent.headline_tok_per_sec, 16.21);
  assert.equal(r1a.structuredContent.hardware.metal_limit_gib, 12.42);
  assert.equal(
    r1a.structuredContent.citations.source_url,
    'https://siliconbench.kanekiti1125.workers.dev/en/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/',
  );

  // 1b: OOM 70B on 16GB
  const r1b = byId.get(7).result;
  assert.equal(r1b.isError, false);
  assert.equal(r1b.structuredContent.verdict, 'oom_vps');
  assert.equal(r1b.structuredContent.data_classification, 'measured_ceiling_formula_model');
  assert.ok(r1b.structuredContent.citations.source_url.endsWith('/compatibility/m4-16gb-llama-33-70b-q4-k-m/'));

  // 1c: M4 Pro 48GB ranking
  const r1c = byId.get(8).result;
  assert.equal(r1c.structuredContent.mode, 'by_hardware');
  assert.equal(r1c.structuredContent.count, 8);
  assert.ok(r1c.structuredContent.candidates.every((c) => c.source_url.startsWith('https://siliconbench.kanekiti1125.workers.dev/en/compatibility/')));

  // 1d: Invalid hardware ID
  const r1d = byId.get(9).result;
  assert.equal(r1d.isError, true);
  assert.ok(Array.isArray(r1d.structuredContent.valid_hardware_ids));

  // 2a: Breakeven parity with computeApiVsMac
  const r2a = byId.get(10).result;
  assert.equal(r2a.isError, false);
  const directApi = computeApiVsMac({ macId: 'm4-16', currency: 'USD' }, 'USD');
  assert.equal(r2a.structuredContent.summary.break_even_month, directApi.breakEvenMonth);
  assert.equal(r2a.structuredContent.summary.monthly_savings, directApi.monthlySavings);
  assert.ok(
    r2a.structuredContent.citations.source_url.startsWith(
      'https://siliconbench.kanekiti1125.workers.dev/en/tools/llm-api-vs-mac-mini-breakeven-calculator/?',
    ),
  );

  // 2b: Custom pricing JPY
  const r2b = byId.get(11).result;
  assert.equal(r2b.structuredContent.normalized_input.tierId, 'custom');
  assert.equal(r2b.structuredContent.normalized_input.macId, 'm4-24');
  assert.equal(r2b.structuredContent.data_classification, 'reference_estimate');

  // 3a: All 13 empirical records
  const r3a = byId.get(12).result;
  assert.equal(r3a.structuredContent.matched_count, 13);
  assert.equal(r3a.structuredContent.strict_separation_policy.contains_estimates, false);
  assert.equal(r3a.structuredContent.citations.source_url, 'https://siliconbench.kanekiti1125.workers.dev/data/');

  // 3b: Endurance 4h
  const r3b = byId.get(13).result;
  assert.equal(r3b.structuredContent.matched_count, 7);

  // 3c: Unmeasured hardware
  const r3c = byId.get(14).result;
  assert.equal(r3c.structuredContent.matched_count, 0);
  assert.match(r3c.structuredContent.empirical_policy_notice, /No empirical primary measurements exist/);

  // Parse error & method not found
  const parseErr = lines.find((x) => x.id === null);
  assert.equal(parseErr.error.code, -32700);
  assert.equal(byId.get(15).error.code, -32601);
});
