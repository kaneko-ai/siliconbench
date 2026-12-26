"""Regression tests for Step 2 Cloudflare 6-stage adversarial audit (CF-001..CF-005) & A/C 0-hit proof."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST_DIR = ROOT / "dist"


def test_jsonld_safe_serialization_and_dist_clean() -> None:
    """CF-001: serializeJsonLdSafe escapes <, U+2028, and U+2029; built JSON-LD has zero raw breakout tags."""
    proc = subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            (
                "import assert from 'node:assert/strict';"
                "import { serializeJsonLdSafe } from './src/lib/geoSchema.js';"
                "const out = serializeJsonLdSafe({ a: '</script><!--\\u2028\\u2029' });"
                "assert.ok(!out.includes('<'), 'raw < leaked');"
                "assert.ok(!out.includes('\\u2028'), 'raw U+2028 leaked');"
                "assert.ok(!out.includes('\\u2029'), 'raw U+2029 leaked');"
                "assert.deepEqual(JSON.parse(out), { a: '</script><!--\\u2028\\u2029' });"
                "console.log('JSONLD_SAFE_OK');"
            ),
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    assert "JSONLD_SAFE_OK" in proc.stdout

    ld_re = re.compile(r'<script\b[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.S | re.I)
    for hp in sorted(DIST_DIR.rglob("index.html")):
        if hp.name.startswith("google"):
            continue
        raw = hp.read_text(encoding="utf-8")
        for m in ld_re.finditer(raw):
            body = m.group(1)
            assert "<!--" not in body, f"Raw <!-- in JSON-LD: {hp}"
            assert "</script" not in body.lower(), f"Raw </script in JSON-LD: {hp}"
            json.loads(body)


def test_worker_rejects_oversized_utf8_and_content_length() -> None:
    """CF-002: POST /api/click-event enforces streaming UTF-8 byte cap (2048 B) and Content-Length pre-check."""
    script = """
import assert from 'node:assert/strict';
import worker, { MAX_CLICK_EVENT_BODY_BYTES } from './worker/index.js';

assert.equal(MAX_CLICK_EVENT_BODY_BYTES, 2048);

// 800 CJK chars => UTF-16 .length=800 (would pass old bug), UTF-8 bytes=2400 (>2048).
const cjkPayload = JSON.stringify({ slug: 'ablenet-vps', ref: '/articles/' + 'あ'.repeat(800) });
assert.ok(cjkPayload.length < 2048);
assert.ok(new TextEncoder().encode(cjkPayload).byteLength > 2048);

const rCjk = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    body: cjkPayload,
  }),
  {}
);
assert.equal(rCjk.status, 400);

// Oversized Content-Length rejected upfront.
const rCl = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    headers: { 'Content-Length': '999999' },
    body: JSON.stringify({ slug: 'ablenet-vps' }),
  }),
  {}
);
assert.equal(rCl.status, 400);

// Streaming body exceeding 2048 bytes cancels cleanly and returns 400.
let cancelled = false;
let pulls = 0;
const stream = new ReadableStream({
  pull(controller) {
    pulls += 1;
    controller.enqueue(new Uint8Array(1024).fill(65));
    if (pulls >= 10) controller.close();
  },
  cancel() {
    cancelled = true;
  },
});
const rStream = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    body: stream,
    duplex: 'half',
  }),
  {}
);
assert.equal(rStream.status, 400);
assert.equal(cancelled, true);
assert.ok(pulls < 10, 'stream should cancel before pulling all chunks');

// Valid small payload still succeeds with 204.
const rOk = await worker.fetch(
  new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
    method: 'POST',
    body: JSON.stringify({ slug: 'ablenet-vps', ref: '/' }),
  }),
  {}
);
assert.equal(rOk.status, 204);
console.log('WORKER_BOUNDS_OK');
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    assert "WORKER_BOUNDS_OK" in proc.stdout


def test_calculators_have_no_innerhtml_sinks() -> None:
    """CF-003: JA and EN Apple Silicon LLM calculators must not assign innerHTML."""
    for rel in (
        "src/pages/tools/apple-silicon-llm-calculator.astro",
        "src/pages/en/tools/apple-silicon-llm-calculator.astro",
    ):
        text = (ROOT / rel).read_text(encoding="utf-8")
        assert ".innerHTML" not in text, f"innerHTML sink found in {rel}"
        assert "createElementNS" in text, f"expected createElementNS in {rel}"


def test_mcp_server_rejects_oversized_frames() -> None:
    """CF-004: mcp-server/server.mjs exports MAX_STDIO_FRAME_BYTES and returns -32600 for oversized Content-Length."""
    script = """
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { MAX_STDIO_FRAME_BYTES } from './mcp-server/server.mjs';

assert.equal(MAX_STDIO_FRAME_BYTES, 1024 * 1024);

const child = spawn(process.execPath, ['./mcp-server/server.mjs'], { stdio: ['pipe', 'pipe', 'pipe'] });
let out = '';
child.stdout.on('data', (d) => { out += d.toString('utf8'); });
child.stdin.write('Content-Length: 9999999\\r\\n\\r\\n');
child.stdin.end();
await new Promise((resolve) => child.on('close', resolve));
const line = out.trim().split('\\n').find(Boolean);
assert.ok(line, 'expected JSON-RPC error response');
const parsed = JSON.parse(line);
assert.equal(parsed.error.code, -32600);
console.log('MCP_BOUNDS_OK');
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    assert "MCP_BOUNDS_OK" in proc.stdout


def test_no_unqualified_superlatives_in_src() -> None:
    """CF-005: No unqualified banned superlatives in src/ outside compactCta.js ban list."""
    pat = re.compile(r"最速|最安|No\.1|No\.\s*1|決定版|完全攻略|\bUltimate\b|\bInsane\b", re.I)
    hits: list[str] = []
    for p in sorted((ROOT / "src").rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT).as_posix()
        if rel == "src/lib/compactCta.js":
            continue
        for lineno, line in enumerate(p.read_text(encoding="utf-8", errors="ignore").splitlines(), start=1):
            if pat.search(line):
                hits.append(f"{rel}:{lineno}: {line.strip()[:80]}")
    assert hits == [], "Unqualified superlatives found:\n" + "\n".join(hits)


def test_audit_artifacts_schema_and_counts() -> None:
    """Goal 1 & Goal 3: Validate audit JSON artifacts and REPORT.md consistency."""
    ac = json.loads((ROOT / "audit" / "ac-grep-report.json").read_text(encoding="utf-8"))
    assert ac["status"] == "PASS"
    assert ac["violation_count"] == 0
    assert ac["active_switched_xserver_vps_cloud_slots"] == 38

    ledger = json.loads((ROOT / "audit" / "coverage-ledger.json").read_text(encoding="utf-8"))
    assert ledger["totals"]["stages_completed"] == 6
    assert len(ledger["stages"]) == 6

    p1 = json.loads((ROOT / "audit" / "pass1-findings.json").read_text(encoding="utf-8"))
    assert len(p1["findings"]) == 10

    p2 = json.loads((ROOT / "audit" / "pass2-disproof.json").read_text(encoding="utf-8"))
    assert p2["counts"] == {"confirmed": 5, "needs_validation": 1, "rejected": 4}
    verdict_ids = {v["id"] for v in p2["verdicts"]}
    p1_ids = {f["id"] for f in p1["findings"]}
    assert verdict_ids == p1_ids

    report_md = (ROOT / "audit" / "REPORT.md").read_text(encoding="utf-8")
    assert "CF-001" in report_md and "CF-010" in report_md
    assert ("/" + "Users/") not in report_md
    assert ("/" + "home/") not in report_md
