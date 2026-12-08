"""Tests for zero-PII Cloudflare Worker click tracking and local daily aggregation script."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import aggregate_click_metrics  # noqa: E402


def _run_node(script: str) -> dict:
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    parsed_logs = []
    final_payload = None
    for line in lines:
        if line.startswith("{"):
            obj = json.loads(line)
            if "result" in obj:
                final_payload = obj["result"]
            else:
                parsed_logs.append(obj)
    return {"logs": parsed_logs, "result": final_payload, "raw_stdout": proc.stdout}


def test_worker_logs_zero_pii_on_same_origin_click_event() -> None:
    """POST /api/click-event で204を返し、IP・UA・Cookieゼロの構造化JSONログを出すこと。"""
    out = _run_node(
        """
import assert from 'node:assert/strict';
import worker from './worker/index.js';

const browserUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36';
const res = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    headers: {
      'User-Agent': browserUA,
      'Referer': 'https://siliconbench.kanekiti1125.workers.dev/compatibility/m4-16gb-llama-33-70b-q4-k-m/?utm=foo#top',
      'CF-Connecting-IP': '203.0.113.42',
      'Cookie': 'session=secret-cookie-value',
    },
    body: JSON.stringify({ slug: 'xserver-vps' }),
  }),
  { ASSETS: { fetch: async () => new Response('ok') } }
);
assert.equal(res.status, 204);
assert.equal(res.headers.get('Set-Cookie'), null);
console.log(JSON.stringify({ result: { status: res.status } }));
"""
    )
    assert len(out["logs"]) == 1
    ev = out["logs"][0]
    assert ev["type"] == "sb_click"
    assert ev["slug"] == "xserver-vps"
    assert ev["ref"] == "/compatibility/m4-16gb-llama-33-70b-q4-k-m/"
    assert ev["lang"] == "ja"
    assert set(ev.keys()) == {"type", "v", "ts", "date", "slug", "ref", "lang"}
    serialized = json.dumps(ev)
    assert "203.0.113.42" not in serialized
    assert "secret-cookie-value" not in serialized
    assert "utm=foo" not in serialized


def test_worker_anonymizes_external_referer_and_detects_en_from_ref() -> None:
    """外部ドメインRefererは 'external' へ丸め、payload.ref 経由で lang='en' を検出すること。"""
    out = _run_node(
        """
import worker from './worker/index.js';
const browserUA = 'Mozilla/5.0 Chrome/131.0.0.0';

await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    headers: { 'User-Agent': browserUA, 'Referer': 'https://evil-tracker.example.com/path?email=a@b.com' },
    body: JSON.stringify({ slug: 'sakura-vps' }),
  }),
  {}
);

await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    headers: { 'User-Agent': browserUA },
    body: JSON.stringify({ slug: 'kagoya-vps', ref: '/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/?secret=1' }),
  }),
  {}
);

console.log(JSON.stringify({ result: 'ok' }));
"""
    )
    assert len(out["logs"]) == 2
    ext_ev, en_ev = out["logs"]
    assert ext_ev["ref"] == "external"
    assert "evil-tracker" not in json.dumps(ext_ev)
    assert "a@b.com" not in json.dumps(ext_ev)
    assert en_ev["ref"] == "/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/"
    assert en_ev["lang"] == "en"
    assert "secret" not in json.dumps(en_ev)


def test_worker_kv_increment_with_wait_until_and_ttl() -> None:
    """CLICK_METRICS_KV バインド時に ctx.waitUntil 経由で日次バケットを加算し90日TTLを設定すること。"""
    out = _run_node(
        """
import assert from 'node:assert/strict';
import worker from './worker/index.js';

const store = new Map();
const ttlLog = [];
const pending = [];
const fakeEnv = {
  CLICK_METRICS_KV: {
    async get(k) { return store.get(k) ?? null; },
    async put(k, v, opts) { store.set(k, v); ttlLog.push(opts?.expirationTtl); },
  },
};
const fakeCtx = { waitUntil(p) { pending.push(p); } };
const ua = 'Mozilla/5.0 Chrome/131.0.0.0';

for (let i = 0; i < 2; i++) {
  const r = await worker.fetch(
    new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
      method: 'POST',
      headers: { 'User-Agent': ua, 'Referer': 'https://siliconbench.kanekiti1125.workers.dev/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/' },
      body: JSON.stringify({ slug: 'mac-mini-m4-refurb' }),
    }),
    fakeEnv,
    fakeCtx
  );
  assert.equal(r.status, 204);
  await Promise.all(pending);
}

const entries = Array.from(store.entries());
console.log(JSON.stringify({ result: { entries, ttlLog } }));
"""
    )
    entries = out["result"]["entries"]
    assert len(entries) == 1
    key, val = entries[0]
    assert key.endswith("|mac-mini-m4-refurb|ja|/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/")
    assert val == "2"
    assert out["result"]["ttlLog"] == [7776000, 7776000]


def test_worker_kv_failure_fails_open_and_preserves_204() -> None:
    """KV の get/put が例外を投げても /api/click-event が 204 で fail-open すること。"""
    out = _run_node(
        """
import assert from 'node:assert/strict';
import worker from './worker/index.js';

const pending = [];
const brokenEnv = {
  CLICK_METRICS_KV: {
    async get() { throw new Error('KV quota exceeded'); },
    async put() { throw new Error('KV write failed'); },
  },
};
const res = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    headers: { 'User-Agent': 'Mozilla/5.0 Safari/605.1.15' },
    body: JSON.stringify({ slug: 'ablenet-vps', ref: '/tools/apple-silicon-llm-calculator/' }),
  }),
  brokenEnv,
  { waitUntil(p) { pending.push(p); } }
);
await Promise.allSettled(pending);
assert.equal(res.status, 204);
console.log(JSON.stringify({ result: { status: res.status } }));
"""
    )
    assert out["result"]["status"] == 204


def test_worker_retires_go_with_410_no_403_and_rejects_invalid_click_events() -> None:
    """旧 /go/* は全UAへ 410 Gone（403遮断・302転送なし）を返し、不正 click-event では sb_click を記録しないこと。"""
    out = _run_node(
        """
import assert from 'node:assert/strict';
import worker from './worker/index.js';

const kvWrites = [];
const env = {
  CLICK_METRICS_KV: {
    async get() { return null; },
    async put(k, v) { kvWrites.push([k, v]); },
  },
};

const rGoCurl = await worker.fetch(new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', { headers: { 'User-Agent': 'curl/8.5.0' } }), env);
const rGoGpt = await worker.fetch(new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', { headers: { 'User-Agent': 'GPTBot/1.0' } }), env);
const rGoBrowser = await worker.fetch(new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', { headers: { 'User-Agent': 'Mozilla/5.0' } }), env);
const rGoPost = await worker.fetch(new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', { method: 'POST', headers: { 'User-Agent': 'Mozilla/5.0' } }), env);
const rClickGet = await worker.fetch(new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', { method: 'GET' }), env);
const rClickUnknown = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    body: JSON.stringify({ slug: 'nonexistent-slug' }),
  }),
  env
);
const rClickBadJson = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    body: '{invalid',
  }),
  env
);

assert.equal(rGoCurl.status, 410);
assert.equal(rGoGpt.status, 410);
assert.equal(rGoBrowser.status, 410);
assert.equal(rGoPost.status, 405);
assert.equal(rClickGet.status, 405);
assert.equal(rClickUnknown.status, 404);
assert.equal(rClickBadJson.status, 400);
console.log(JSON.stringify({ result: { kvWrites } }));
"""
    )
    assert out["logs"] == []
    assert out["result"]["kvWrites"] == []


def test_worker_helper_sanitize_ref_and_detect_lang() -> None:
    """sanitizeRefPath がパストラバーサルや不正文字・クエリを遮断し言語判定が正確であること。"""
    out = _run_node(
        """
import assert from 'node:assert/strict';
import { sanitizeRefPath, detectLang } from './worker/index.js';

const u1 = new URL('https://example.com/go/x?ref=//evil.com/phish');
assert.equal(sanitizeRefPath(new Request(u1), u1), 'invalid');

const u2 = new URL('https://example.com/go/x?ref=/articles/sample/?token=123#sec');
assert.equal(sanitizeRefPath(new Request(u2), u2), '/articles/sample/');

const u3 = new URL('https://example.com/go/x');
assert.equal(detectLang(u3, '/en/data/'), 'en');
assert.equal(detectLang(u3, '/compatibility/'), 'ja');
console.log(JSON.stringify({ result: 'HELPERS_OK' }));
"""
    )
    assert out["result"] == "HELPERS_OK"


def test_aggregator_parses_jsonl_and_wrangler_tail_logs_and_drops_pii() -> None:
    """aggregate_click_metrics が JSONL と wrangler tail ログを統合集計し不要なPIIを破棄すること。"""
    mixed_log = "\n".join(
        [
            json.dumps(
                {
                    "type": "sb_click",
                    "v": 1,
                    "ts": "2026-12-02T01:00:00Z",
                    "date": "2026-12-02",
                    "slug": "xserver-vps",
                    "ref": "/compatibility/m4-16gb-llama-33-70b-q4-k-m/?secret=ignore",
                    "lang": "ja",
                    "ip": "198.51.100.1",
                    "cookie": "sid=abc",
                }
            ),
            json.dumps(
                {
                    "outcome": "ok",
                    "logs": [
                        {
                            "level": "log",
                            "message": [
                                json.dumps(
                                    {
                                        "type": "sb_click",
                                        "v": 1,
                                        "ts": "2026-12-02T02:00:00Z",
                                        "date": "2026-12-02",
                                        "slug": "xserver-vps",
                                        "ref": "/en/compatibility/m4-16gb-llama-33-70b-q4-k-m/",
                                        "lang": "en",
                                    }
                                )
                            ],
                        }
                    ],
                }
            ),
            # 未知スラッグは許可リストで弾かれる
            json.dumps(
                {
                    "type": "sb_click",
                    "date": "2026-12-02",
                    "slug": "unknown-spam-slug",
                    "ref": "/",
                    "lang": "ja",
                }
            ),
        ]
    )
    allowed = aggregate_click_metrics.load_allowed_slugs(ROOT / "src" / "data" / "affiliateLinks.json")
    events = aggregate_click_metrics.parse_log_text(mixed_log, allowed)
    agg = aggregate_click_metrics.aggregate_events(events, generated_at="2026-12-02T03:00:00Z")

    assert agg["total_clicks"] == 2
    assert agg["by_slug"] == [{"slug": "xserver-vps", "clicks": 2}]
    assert agg["by_lang"] == {"en": 1, "ja": 1}
    dumped = json.dumps(agg)
    assert "198.51.100.1" not in dumped
    assert "sid=abc" not in dumped
    assert "unknown-spam-slug" not in dumped


def test_aggregator_imports_kv_export_json() -> None:
    """KV エクスポート形式 (clicks:YYYY-MM-DD|slug|lang|ref) を正しく合算できること。"""
    kv_json = json.dumps(
        {
            "clicks:2026-12-01|mac-mini-m4-refurb|ja|/compatibility/": "5",
            "clicks:2026-12-02|mac-mini-m4-refurb|ja|/compatibility/": "3",
            "clicks:2026-12-02|rakuten-m4-mac-mini|en|/en/compatibility/": "2",
        }
    )
    allowed = aggregate_click_metrics.load_allowed_slugs(ROOT / "src" / "data" / "affiliateLinks.json")
    events = aggregate_click_metrics.parse_log_text(kv_json, allowed)
    agg = aggregate_click_metrics.aggregate_events(events, generated_at="2026-12-02T05:00:00Z")

    assert agg["total_clicks"] == 10
    assert agg["daily"] == [
        {"date": "2026-12-01", "clicks": 5},
        {"date": "2026-12-02", "clicks": 5},
    ]
    assert agg["dashboard_kpis"]["top_slug"] == "mac-mini-m4-refurb"
    assert agg["dashboard_kpis"]["top_slug_clicks"] == 8


def test_aggregator_cli_sample_writes_dashboard_schema(tmp_path: Path) -> None:
    """aggregate_click_metrics.py --sample --out が DASHBOARD 互換 JSON スキーマを書き出すこと。"""
    out_file = tmp_path / "click_metrics_daily.json"
    proc = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "aggregate_click_metrics.py"),
            "--sample",
            "--out",
            str(out_file),
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert out_file.is_file()
    payload = json.loads(out_file.read_text(encoding="utf-8"))
    assert payload["schema_version"] == "siliconbench-clicks-v1"
    assert payload["privacy_policy"] == "zero-pii-no-ip-no-cookie"
    assert payload["total_clicks"] == 3
    assert payload["dashboard_kpis"]["latest_date"] == "2026-12-02"


def test_aggregator_handles_empty_or_corrupt_lines_safely(tmp_path: Path) -> None:
    """空行・壊れた JSON 行が混入してもクラッシュせず有効行のみ集計すること。"""
    bad_log = tmp_path / "noisy.log"
    bad_log.write_text(
        "\nnot-json-at-all\n{broken json\n"
        + json.dumps(
            {
                "type": "sb_click",
                "date": "2026-12-02",
                "slug": "owc-express-1m2",
                "ref": "/data/",
                "lang": "ja",
            }
        )
        + "\n",
        encoding="utf-8",
    )
    out_file = tmp_path / "out.json"
    proc = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "aggregate_click_metrics.py"),
            "--input",
            str(bad_log),
            "--out",
            str(out_file),
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0
    payload = json.loads(out_file.read_text(encoding="utf-8"))
    assert payload["total_clicks"] == 1
    assert payload["by_slug"] == [{"slug": "owc-express-1m2", "clicks": 1}]
