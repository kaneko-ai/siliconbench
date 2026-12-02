"""Property & Worker invariants tests for SiliconBench."""

from __future__ import annotations

import json
import random
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import seo_audit  # noqa: E402


def _make_html(
    *,
    title: str = "Valid Sample Title",
    desc: str = "Valid description",
    canon: str = "https://siliconbench.kanekiti1125.workers.dev/articles/sample/",
    alternates: list[tuple[str, str]] = (),
    css_class: str = "card",
    body_extra: str = "",
) -> str:
    alt_tags = "\n".join(
        f'<link rel="alternate" hreflang="{lang}" href="{href}">' for lang, href in alternates
    )
    return (
        "<!doctype html><html><head>"
        f"<title>{title}</title>"
        f'<meta name="description" content="{desc}">'
        f'<link rel="canonical" href="{canon}">'
        f"{alt_tags}</head><body><main>"
        f'<div class="{css_class}"><h1>Heading</h1>'
        '<a href="/a/">A</a><a href="/b/">B</a>'
        f"{body_extra}</div></main></body></html>"
    )


def test_invariant_e_live_dist_zero_violations():
    """Live built dist/ (25 pages) must pass seo_audit with 0 brand/old-url/hreflang/CSS/affiliate violations."""
    rc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "seo_audit.py"), "--dist", str(ROOT / "dist")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert rc.returncode == 0, rc.stdout + "\n" + rc.stderr


def test_invariant_e_adversarial_injection_detection():
    """Injecting forbidden brand strings, DMM FX, old URLs, bad hreflang, or undefined CSS must always fail."""
    rng = random.Random(20261130)
    forbidden_samples = [
        "京大",
        "京都大学",
        "Kyoto University",
        "AutoTool Lab",
        "autotool-lab",
        "booth.pm",
        "Gumroad",
        "/Users/alice/secret",
        "CCII",
        "BOOTH",
        "DMM FX",
        "セルフバック",
    ]
    for _ in range(100):
        term = rng.choice(forbidden_samples)
        hits = seo_audit.find_forbidden_terms(f"<p>Sample text {term} inside body</p>")
        assert hits, f"Forbidden term missed: {term}"

    # Undefined CSS detection
    p = seo_audit.PageAuditParser()
    p.feed(_make_html(css_class="nonexistent-ai-slop-banner"))
    p.close()
    _, css_violations = seo_audit.audit_css_classes(
        {"articles/sample/index.html": p}, ROOT / "src" / "styles" / "global.css"
    )
    assert len(css_violations) == 1

    # Non-reciprocal hreflang detection
    page_facts = [
        {
            "path": "articles/sample/index.html",
            "canonical": "https://siliconbench.kanekiti1125.workers.dev/articles/sample/",
            "alternates": [
                {"hreflang": "ja", "href": "https://siliconbench.kanekiti1125.workers.dev/articles/sample/"},
                {"hreflang": "en", "href": "https://siliconbench.kanekiti1125.workers.dev/en/sample/"},
            ],
        },
        {
            "path": "en/sample/index.html",
            "canonical": "https://siliconbench.kanekiti1125.workers.dev/en/sample/",
            "alternates": [
                {"hreflang": "en", "href": "https://siliconbench.kanekiti1125.workers.dev/en/sample/"},
            ],
        },
    ]
    _, hl_violations = seo_audit.audit_hreflang(page_facts)
    assert hl_violations, "Non-reciprocal hreflang must fail"


def test_worker_go_redirect_bot_defense_and_allowlist():
    """Verify worker/index.js enforces allowlist, bot/CLI UA 403 block, 405 methods, and 302 noindex headers."""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliateLinks.json").read_text(encoding="utf-8"))
    expected_xserver = affiliate_data["xserver-vps"]["url"]
    expected_sakura = affiliate_data["sakura-vps"]["url"]
    expected_kagoya = affiliate_data["kagoya-vps"]["url"]

    node_script = """
    import assert from 'node:assert/strict';
    import worker from './worker/index.js';

    const fakeEnv = {
      ASSETS: {
        async fetch(req) {
          return new Response('ASSET:' + new URL(req.url).pathname, { status: 200 });
        }
      }
    };

    const browserUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

    // 1. 有効なブラウザUA + 登録済みスラッグ -> 302 + noindex
    for (const [slug, expected] of [
      ['xserver-vps', """ + json.dumps(expected_xserver) + """],
      ['sakura-vps', """ + json.dumps(expected_sakura) + """],
      ['kagoya-vps', """ + json.dumps(expected_kagoya) + """],
    ]) {
      const res = await worker.fetch(
        new Request('https://siliconbench.kanekiti1125.workers.dev/go/' + slug, {
          method: 'GET',
          headers: { 'User-Agent': browserUA },
        }),
        fakeEnv
      );
      assert.equal(res.status, 302, slug);
      assert.equal(res.headers.get('Location'), expected);
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
      assert.match(res.headers.get('Cache-Control') || '', /no-store/);
    }

    // 2. ボット/CLI/空UA -> 403
    for (const ua of ['', 'curl/8.4.0', 'GPTBot/1.0', 'ClaudeBot/1.0', 'python-requests/2.31.0', 'Mozilla/5.0 HeadlessChrome/120.0']) {
      const headers = ua ? { 'User-Agent': ua } : {};
      const res = await worker.fetch(
        new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', { method: 'GET', headers }),
        fakeEnv
      );
      assert.equal(res.status, 403, 'expected 403 for UA=' + ua);
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    }

    // 3. GET/HEAD 以外 -> 405
    const postRes = await worker.fetch(
      new Request('https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps', {
        method: 'POST',
        headers: { 'User-Agent': browserUA },
      }),
      fakeEnv
    );
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.get('X-Robots-Tag'), 'noindex, nofollow');

    // 4. 未登録・不正スラッグ・エンコード済みトラバーサル -> 404
    for (const badPath of ['/go/unknown-provider', '/go/dmm-fx', '/go/..%2F..%2Fetc/passwd', '/go/xserver-vps/extra', '/go/']) {
      const res = await worker.fetch(
        new Request('https://siliconbench.kanekiti1125.workers.dev' + badPath, {
          method: 'GET',
          headers: { 'User-Agent': browserUA },
        }),
        fakeEnv
      );
      assert.equal(res.status, 404, 'expected 404 for ' + badPath);
    }

    // 5. 通常パス -> ASSETS フォールバック
    const assetRes = await worker.fetch(
      new Request('https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-hybrid-llm-guide/', {
        method: 'GET',
        headers: { 'User-Agent': 'GPTBot/1.0' },
      }),
      fakeEnv
    );
    assert.equal(assetRes.status, 200);
    assert.equal(await assetRes.text(), 'ASSET:/articles/m4-mac-mini-16gb-hybrid-llm-guide/');
    console.log('WORKER_JS_TESTS_OK');
    """
    res = subprocess.run(
        ["node", "--input-type=module", "-e", node_script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stdout + "\n" + res.stderr
    assert "WORKER_JS_TESTS_OK" in res.stdout


def test_wave5_ui_calculators_robots_and_vps_slots():
    """Verify robots.txt /go/ disallow, 5 VPS slots, top 3-line proof strip, and JA/EN calculator share controls."""
    robots_txt = (ROOT / "dist" / "robots.txt").read_text(encoding="utf-8")
    assert "Disallow: /go/" in robots_txt

    index_html = (ROOT / "dist" / "index.html").read_text(encoding="utf-8")
    assert "誰向け" in index_html
    assert "検証基準" in index_html
    assert "Who It&#39;s For" in index_html or "Who It's For" in index_html

    ja_calc = (ROOT / "dist" / "tools" / "apple-silicon-llm-calculator" / "index.html").read_text(encoding="utf-8")
    assert 'id="calc-share-url"' in ja_calc
    assert 'id="calc-copy-md"' in ja_calc

    en_calc = (ROOT / "dist" / "en" / "tools" / "apple-silicon-llm-calculator" / "index.html").read_text(encoding="utf-8")
    assert 'id="en-calc-share-url"' in en_calc
    assert 'id="en-calc-copy-md"' in en_calc

    vps_guide = (
        ROOT / "dist" / "articles" / "ai-bot-crawler-traffic-vps-cloudflare-defense-guide" / "index.html"
    ).read_text(encoding="utf-8")
    for slug in ("ablenet-vps", "xserver-vps-cloud", "xserver-vps", "sakura-vps", "kagoya-vps"):
        assert f"/go/{slug}" in vps_guide
