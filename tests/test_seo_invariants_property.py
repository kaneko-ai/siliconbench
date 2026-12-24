"""Property & Worker invariants tests for SiliconBench."""

from __future__ import annotations

import json
import os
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
    """Live built dist/ (40 pages) must pass seo_audit with 0 brand/old-url/hreflang/CSS/affiliate violations."""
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
    env_terms = [
        x.strip()
        for x in os.environ.get("OPSEC_BLOCKLIST", "").replace("\n", ",").replace(";", ",").split(",")
        if x.strip()
    ]
    forbidden_samples = [
        "AutoTool" + " Lab",
        "Chaos" + "Barrier-16G",
        "auto-tool-lab" + ".booth.pm",
        "s0000000" + "1642",
        "s0000002" + "1185",
        "Money" + "Forward",
        "マネー" + "フォワード",
        "autotool-lab",
        "booth.pm",
        "Gumroad",
        "/" + "U" + "sers/alice/secret",
        "BOOTH",
        "DMM FX",
        "セルフバック",
    ] + env_terms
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


def _has_href(html: str, url: str) -> bool:
    """Astro による & -> &amp; エスケープを考慮して href 属性の一致を判定する。"""
    return f'href="{url}"' in html or f'href="{url.replace("&", "&amp;")}"' in html


def test_worker_go_redirect_retired_without_403_and_click_event_allowlist():
    """Verify worker/index.js retires /go/* with 410 (zero 403/302) and validates POST /api/click-event allowlist."""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    assert "xserver-vps" not in affiliate_data, "旧 XServer VPS プログラムのキーは削除済みであること"
    assert affiliate_data["xserver-vps-cloud"]["status"] == "pending_url"
    assert affiliate_data["xserver-vps-cloud"]["url"] == "" and "trackingPixelUrl" not in affiliate_data["xserver-vps-cloud"]
    assert affiliate_data["sakura-vps"]["isAffiliate"] is True
    assert affiliate_data["kagoya-vps"]["isAffiliate"] is True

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

    // 1. 旧 /go/* はブラウザ・ボット・CLI・空UA いずれにも 410 Gone を返す（302転送・403遮断ゼロ）
    for (const ua of [browserUA, '', 'curl/8.4.0', 'GPTBot/1.0', 'ClaudeBot/1.0', 'Amazonbot/0.1', 'python-requests/2.31.0', 'Mozilla/5.0 HeadlessChrome/120.0']) {
      const headers = ua ? { 'User-Agent': ua } : {};
      for (const path of ['/go/ablenet-vps', '/go/sakura-vps', '/go/unknown-provider', '/go/']) {
        const res = await worker.fetch(
          new Request('https://siliconbench.kanekiti1125.workers.dev' + path, { method: 'GET', headers }),
          fakeEnv
        );
        assert.equal(res.status, 410, 'expected 410 for ' + path + ' UA=' + ua);
        assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
        assert.match(res.headers.get('Cache-Control') || '', /no-store/);
      }
    }

    // 2. /go/* の GET/HEAD 以外 -> 405
    const postRes = await worker.fetch(
      new Request('https://siliconbench.kanekiti1125.workers.dev/go/ablenet-vps', {
        method: 'POST',
        headers: { 'User-Agent': browserUA },
      }),
      fakeEnv
    );
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.get('X-Robots-Tag'), 'noindex, nofollow');

    // 3. POST /api/click-event: 許可リスト内スラッグ -> 204、未登録・不正スラッグ -> 404
    for (const slug of ['ablenet-vps', 'sakura-vps', 'kagoya-vps']) {
      const okRes = await worker.fetch(
        new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
          method: 'POST',
          headers: { 'User-Agent': browserUA },
          body: JSON.stringify({ slug, ref: '/tools/apple-silicon-llm-calculator/', lang: 'ja' }),
        }),
        fakeEnv
      );
      assert.equal(okRes.status, 204, slug);
    }
    for (const badSlug of ['unknown-provider', 'dmm-fx', '../etc/passwd', '']) {
      const badRes = await worker.fetch(
        new Request('https://siliconbench.kanekiti1125.workers.dev/api/click-event', {
          method: 'POST',
          headers: { 'User-Agent': browserUA },
          body: JSON.stringify({ slug: badSlug }),
        }),
        fakeEnv
      );
      assert.equal(badRes.status, 404, 'expected 404 for ' + badSlug);
    }

    // 4. 通常パス -> ASSETS フォールバック（GPTBot でも 200）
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
    """Verify robots.txt disallows /go/, 5 direct A8 VPS slots with pixels, 3-tier funnel on all 10 calculators, and JA/EN share controls."""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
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

    # 全10計算機（日5＋英5）に結果直下の3層マネタイズ導線（tier-routes-panel）が出力されること
    all_calcs = [
        "tools/apple-silicon-llm-calculator",
        "tools/vps-vs-local-mac-cost-calculator",
        "tools/apple-silicon-llm-speed-kv-calculator",
        "tools/llm-api-vs-mac-mini-breakeven-calculator",
        "tools/mac-mini-llm-ssd-usb4-transfer-calculator",
        "en/tools/apple-silicon-llm-calculator",
        "en/tools/vps-vs-local-mac-cost-calculator",
        "en/tools/apple-silicon-llm-speed-kv-calculator",
        "en/tools/llm-api-vs-mac-mini-breakeven-calculator",
        "en/tools/mac-mini-llm-ssd-usb4-transfer-calculator",
    ]
    for rel in all_calcs:
        calc_html = (ROOT / "dist" / rel / "index.html").read_text(encoding="utf-8")
        assert 'class="card tier-routes-panel"' in calc_html, f"{rel}: 3層導線パネルが欠落しています"
        assert 'href="/go/' not in calc_html, f"{rel}: 廃止済み /go/ リンクが残存しています"
        for slug in ("ablenet-vps", "sakura-vps", "kagoya-vps"):
            assert _has_href(calc_html, affiliate_data[slug]["url"]), f"{rel}: {slug} 公式URL欠落"
            pixel = affiliate_data[slug]["trackingPixelUrl"]
            assert pixel.replace("&", "&amp;") in calc_html or pixel in calc_html, f"{rel}: {slug} pixel 欠落"

    vps_guide = (
        ROOT / "dist" / "articles" / "ai-bot-crawler-traffic-vps-cloudflare-defense-guide" / "index.html"
    ).read_text(encoding="utf-8")
    assert 'href="/go/' not in vps_guide
    for slug in ("ablenet-vps", "sakura-vps", "kagoya-vps"):
        assert _has_href(vps_guide, affiliate_data[slug]["url"])
        pixel = affiliate_data[slug]["trackingPixelUrl"]
        assert pixel.replace("&", "&amp;") in vps_guide or pixel in vps_guide


def test_vps_vs_mac_tco_calculator_pages_share_and_affiliate_cards():
    """VPS vs Mac TCO 計算機（日英）が共有URL・Markdownコピー・5社公式リンク・Pixel・相互 hreflang を出力していること。"""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    aff_slugs = ("ablenet-vps", "sakura-vps", "kagoya-vps")
    pages = {
        "tco": ROOT / "dist" / "tools" / "vps-vs-local-mac-cost-calculator" / "index.html",
        "en-tco": ROOT / "dist" / "en" / "tools" / "vps-vs-local-mac-cost-calculator" / "index.html",
    }
    for prefix, path in pages.items():
        html = path.read_text(encoding="utf-8")
        for suffix in ("share-url", "copy-url", "share-md", "copy-md", "chart", "verdict-title"):
            assert f'id="{prefix}-{suffix}"' in html, f"{path}: {prefix}-{suffix} がありません"
        for slug in aff_slugs:
            assert _has_href(html, affiliate_data[slug]["url"]), f"{path}: {slug} 公式URLがありません"
            assert affiliate_data[slug]["trackingPixelUrl"].replace("&", "&amp;") in html or affiliate_data[slug][
                "trackingPixelUrl"
            ] in html, f"{path}: {slug} の trackingPixelUrl がありません"
            assert f'id="{prefix}-card-{slug}"' in html
        # ConoHa は非アフィリエイトのため公式 URL へ直接リンク（sponsored なし）
        assert f'id="{prefix}-card-vps-hosting"' in html
        assert affiliate_data["vps-hosting"]["url"] in html
        # 廃止済み /go/ リンクが一切残っていないこと
        assert 'href="/go/' not in html
        assert 'hreflang="ja" href="https://siliconbench.kanekiti1125.workers.dev/tools/vps-vs-local-mac-cost-calculator/"' in html
        assert 'hreflang="en" href="https://siliconbench.kanekiti1125.workers.dev/en/tools/vps-vs-local-mac-cost-calculator/"' in html


def test_vps_vs_mac_tco_calculation_logic():
    """TCO 計算ロジック（電力量・損益分岐月・判定・USD 換算）の不変条件を node で検証する。"""
    node_script = """
    import assert from 'node:assert/strict';
    import { computeTco, breakEvenMonth, macMonthlyKwh, cumulativeSeries, VPS_PROVIDERS, USE_CASES } from './src/lib/vpsTco.js';

    // 電力量: 24h 常駐Bot (8W) = 8 * 24 / 1000 * 30.4 kWh
    assert.ok(Math.abs(macMonthlyKwh('bot', 24) - 5.8368) < 1e-9);
    // 稼働 8h の LLM: 26W * 8h + 6W * 16h
    assert.ok(Math.abs(macMonthlyKwh('llm', 8) - (304 / 1000) * 30.4) < 1e-9);

    // 損益分岐: ceil(price / (vps - power))、VPS が電気代以下なら null
    assert.equal(breakEvenMonth(94800, 200, 9500), Math.ceil(94800 / 9300));
    assert.equal(breakEvenMonth(94800, 500, 500), null);
    assert.equal(breakEvenMonth(94800, 600, 500), null);

    // 5社すべてが全メモリ帯の料金を持ち、slug が一意
    const slugs = new Set(VPS_PROVIDERS.map((p) => p.slug));
    assert.equal(slugs.size, 5);
    for (const p of VPS_PROVIDERS) for (const uc of Object.values(USE_CASES)) assert.ok(p.monthlyJpy[uc.vpsTier] > 0);

    // 判定の一貫性: 期間合計が Mac より安い ⇔ vpsCheaper ⇔ 損益分岐月が期間外（または null）
    for (const useCase of Object.keys(USE_CASES)) {
      for (const months of [6, 12, 24, 36]) {
        for (const hours of [1, 8, 24]) {
          for (const currency of ['JPY', 'USD']) {
            const rate = currency === 'USD' ? 0.17 : 31;
            const macPrice = currency === 'USD' ? 599 : 94800;
            const r = computeTco({ months, hoursPerDay: hours, useCase, rate, macPrice, currency, vpsSlug: 'xserver-vps-cloud' });
            assert.equal(r.selected.slug, 'xserver-vps-cloud');
            for (const p of r.providers) {
              assert.equal(p.vpsCheaper, p.total < r.macTotal);
              if (!p.vpsCheaper) assert.ok(p.breakEven !== null && p.breakEven <= months, `${useCase}/${months}/${p.slug}`);
            }
            assert.equal(r.verdict, r.selected.vpsCheaper ? 'vps' : 'mac');
            assert.ok(r.providers.every((p) => r.cheapest.total <= p.total));
          }
        }
      }
    }

    // 2026-12-22 訂正後の 1ヶ月契約税込基準値（XServer 2GB=1,980円、KAGOYA 2GB=770円 / 4GB=1,760円）を固定検証
    const bySlug = Object.fromEntries(VPS_PROVIDERS.map((p) => [p.slug, p.monthlyJpy]));
    assert.equal(bySlug['xserver-vps-cloud']['2gb'], 1980);
    assert.equal(bySlug['kagoya-vps']['2gb'], 770);
    assert.equal(bySlug['kagoya-vps']['4gb'], 1760);

    // 代表シナリオ: 24h 常駐Bot・24ヶ月なら XServer VPS が安く、8h ローカルLLM なら Mac が 11ヶ月目で逆転
    const bot = computeTco({ months: 24, hoursPerDay: 24, useCase: 'bot', rate: 31, macPrice: 94800, currency: 'JPY', vpsSlug: 'xserver-vps-cloud' });
    assert.equal(bot.verdict, 'vps');
    const llm = computeTco({ months: 24, hoursPerDay: 8, useCase: 'llm', rate: 31, macPrice: 94800, currency: 'JPY', vpsSlug: 'xserver-vps-cloud' });
    assert.equal(llm.verdict, 'mac');
    assert.equal(llm.selected.breakEven, 11);

    // 累計系列: 0ヶ月目は Mac=本体価格・VPS=0
    const s = cumulativeSeries(94800, 200, 1265, 12);
    assert.equal(s.length, 13);
    assert.equal(s[0].mac, 94800);
    assert.equal(s[0].vps, 0);
    console.log('TCO_LOGIC_TESTS_OK');
    """
    res = subprocess.run(
        ["node", "--input-type=module", "-e", node_script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stdout + "\n" + res.stderr
    assert "TCO_LOGIC_TESTS_OK" in res.stdout


def test_moshimo_amazon_products_direct_tags_and_pixels():
    """もしも Amazon 9商品が公式直接URL・共通 Pixel 付きで指定ページに出力され、英語版 32GB 価格が $999 に統一されていること。"""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    pixel = "https://i.moshimo.com/af/i/impression?a_id=5931195&p_id=170&pc_id=185&pl_id=4062"
    placements = {
        ("mac-mini-2026-m6", "mac-mini-m4-refurb", "ugreen-mac-mini-dock"): [
            "tools/vps-vs-local-mac-cost-calculator",
            "en/tools/vps-vs-local-mac-cost-calculator",
            "tools/apple-silicon-llm-calculator",
            "en/tools/apple-silicon-llm-calculator",
        ],
        ("ugreen-usb4-nvme-case", "owc-express-1m2", "nextorage-nx-p4se-1tb"): [
            "articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide",
            "articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide",
            "en/m4-mac-mini-external-nvme-ssd-llm-storage-guide",
        ],
        ("tapo-p110m-plug", "apc-br550s-ups", "cyberpower-cpj500-ups"): [
            "articles/m4-mac-mini-24x7-always-on-power-launchd-guide",
            "articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark",
            "en/m4-mac-mini-24x7-always-on-power-launchd-guide",
        ],
    }
    for slugs, pages in placements.items():
        for slug in slugs:
            entry = affiliate_data[slug]
            assert entry["isAffiliate"] is True and entry["useGoRedirect"] is False
            assert entry["trackingPixelUrl"] == pixel
            assert entry["url"].startswith("https://af.moshimo.com/af/c/click?a_id=5931195&p_id=170&pc_id=185&pl_id=4062&url=")
        for page in pages:
            html = (ROOT / "dist" / page / "index.html").read_text(encoding="utf-8")
            assert pixel.replace("&", "&amp;") in html or pixel in html, f"{page}: 共通 Pixel がありません"
            assert 'href="/go/' not in html
            for slug in slugs:
                assert _has_href(html, affiliate_data[slug]["url"]), f"{page}: {slug} 公式URLがありません"

    en_calc_src = (ROOT / "src" / "pages" / "en" / "tools" / "apple-silicon-llm-calculator.astro").read_text(encoding="utf-8")
    assert "32: 999" in en_calc_src and "1399" not in en_calc_src and "$1,399" not in en_calc_src


def test_speed_kv_calculator_pages_share_and_affiliate_links() -> None:
    """日英 Speed & KV キャッシュ計算機の出力 HTML・共有 UI・公式ASPリンク・ピクセルを検証する。"""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    pages = [
        ("tools/apple-silicon-llm-speed-kv-calculator", "kv"),
        ("en/tools/apple-silicon-llm-speed-kv-calculator", "en-kv"),
    ]
    expected_aff_slugs = [
        "rakuten-m4-mac-mini",
        "mac-mini-m4-refurb",
        "mac-mini-2026-m6",
        "ugreen-mac-mini-dock",
        "ugreen-usb4-nvme-case",
        "ablenet-vps",
        "sakura-vps",
        "kagoya-vps",
    ]
    for rel, prefix in pages:
        html_path = ROOT / "dist" / rel / "index.html"
        assert html_path.is_file(), f"ビルド結果が見つかりません: {html_path}"
        html = html_path.read_text(encoding="utf-8")

        assert 'hreflang="ja"' in html and 'hreflang="en"' in html
        assert f'id="{prefix}-share-url"' in html
        assert f'id="{prefix}-copy-url"' in html
        assert f'id="{prefix}-share-md"' in html
        assert f'id="{prefix}-copy-md"' in html
        assert "16.21" in html and "12.42" in html

        assert 'href="/go/' not in html
        for slug in expected_aff_slugs:
            assert _has_href(html, affiliate_data[slug]["url"]), f"{rel}: {slug} 公式URLが見つかりません"
            pixel = affiliate_data[slug].get("trackingPixelUrl", "")
            if pixel:
                assert pixel.replace("&", "&amp;") in html or pixel in html, (
                    f"{rel}: {slug} の計測ピクセルが欠落しています"
                )


def test_speed_kv_calculation_logic() -> None:
    """llmSpeedKv.js の帯域幅 tok/s・KV キャッシュ増加・Metal 上限判定・電気代計算を検証する。"""
    js_probe = """
import { CHIPS, computeSpeedKv, compareChips, contextCurve } from './src/lib/llmSpeedKv.js';
const m4 = computeSpeedKv({ chipId: 'm4', ramGb: 16, modelB: '14', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 4, rate: 31, currency: 'JPY' });
const m4Max = computeSpeedKv({ chipId: 'm4-max', ramGb: 64, modelB: '14', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 4, rate: 0.17, currency: 'USD' });
const m5Pro = computeSpeedKv({ chipId: 'm5-pro', ramGb: 64, modelB: '27', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 6, rate: 31, currency: 'JPY' });
const m5Max = computeSpeedKv({ chipId: 'm5-max', ramGb: 36, modelB: '27', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 6, rate: 31, currency: 'JPY' });
const m5Ultra = computeSpeedKv({ chipId: 'm5-ultra', ramGb: 96, modelB: '70', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 6, rate: 31, currency: 'JPY' });
const rtx5090 = computeSpeedKv({ chipId: 'rtx-5090', ramGb: 32, modelB: '27', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 6, rate: 31, currency: 'JPY' });
const curve = contextCurve({ chipId: 'm4', ramGb: 16, modelB: '14', quantId: 'q4_k_m', hoursPerDay: 4, rate: 31, currency: 'JPY' });
const chips = compareChips({ chipId: 'm4', ramGb: 16, modelB: '14', quantId: 'q4_k_m', contextK: 16, hoursPerDay: 4, rate: 31, currency: 'JPY' });
console.log(JSON.stringify({ chipCount: CHIPS.length, m4, m4Max, m5Pro, m5Max, m5Ultra, rtx5090, curve, chips }));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_probe],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    assert data["chipCount"] == 11
    m4 = data["m4"]
    m4_max = data["m4Max"]
    m5_pro = data["m5Pro"]
    m5_max = data["m5Max"]
    m5_ultra = data["m5Ultra"]
    rtx_5090 = data["rtx5090"]
    assert m4["metalLimitGb"] == 12.42
    assert m4["isMeasuredConfig"] is True
    assert m4_max["isMeasuredConfig"] is False
    assert m4_max["tokPerSec"] > m4["tokPerSec"] > 0
    assert m5_pro["bandwidthGBs"] == 307 and m5_pro["isMeasuredConfig"] is False
    assert m5_max["bandwidthGBs"] == 460 and m5_max["tokPerSec"] > m5_pro["tokPerSec"]
    assert m5_ultra["bandwidthGBs"] == 1228 and m5_ultra["status"] == "comfortable"
    assert rtx_5090["bandwidthGBs"] == 1792 and rtx_5090["metalLimitGb"] == 30.4
    assert rtx_5090["tokPerSec"] > m5_max["tokPerSec"] and rtx_5090["isMeasuredConfig"] is False
    assert rtx_5090["monthlyElectricityCost"] > m5_max["monthlyElectricityCost"] > m5_pro["monthlyElectricityCost"]
    assert m4["dailyKwh"] > 0 and m4["dailyElectricityCost"] > 0
    assert m4_max["currency"] == "USD" and m4_max["dailyElectricityCost"] > 0

    curve = data["curve"]
    assert [p["contextK"] for p in curve] == [4, 16, 32, 64, 128]
    assert curve[-1]["kvCacheGb"] > curve[0]["kvCacheGb"]
    assert curve[-1]["status"] in ("oom", "swap_risk")
    assert len(data["chips"]) == 11


def test_jsonld_structured_data_all_major_pages() -> None:
    """全主要ページ（トップ・計算機10本・日英ガイド27本）の JSON-LD スキーマ整合性を検証する。"""
    import re

    dist_dir = ROOT / "dist"
    ld_pattern = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.DOTALL)

    def load_types(rel_file: str) -> list[dict]:
        raw_html = (dist_dir / rel_file).read_text(encoding="utf-8")
        items = []
        for block in ld_pattern.findall(raw_html):
            parsed = json.loads(block)
            if isinstance(parsed, list):
                items.extend(parsed)
            elif isinstance(parsed, dict):
                items.append(parsed)
        return items

    home_items = load_types("index.html")
    assert any(x.get("@type") == "WebSite" and x.get("name") and x.get("url") for x in home_items)

    tool_rels = [
        "tools/apple-silicon-llm-calculator/index.html",
        "tools/vps-vs-local-mac-cost-calculator/index.html",
        "tools/apple-silicon-llm-speed-kv-calculator/index.html",
        "tools/llm-api-vs-mac-mini-breakeven-calculator/index.html",
        "tools/mac-mini-llm-ssd-usb4-transfer-calculator/index.html",
        "en/tools/apple-silicon-llm-calculator/index.html",
        "en/tools/vps-vs-local-mac-cost-calculator/index.html",
        "en/tools/apple-silicon-llm-speed-kv-calculator/index.html",
        "en/tools/llm-api-vs-mac-mini-breakeven-calculator/index.html",
        "en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/index.html",
    ]
    for rel in tool_rels:
        items = load_types(rel)
        types = [x.get("@type") for x in items]
        assert "WebApplication" in types, f"{rel}: WebApplication がありません"
        assert "FAQPage" in types, f"{rel}: FAQPage がありません"
        assert "Organization" in types, f"{rel}: Organization JSON-LD がありません"
        assert "Article" not in types, f"{rel}: 不要な Article が残っています"
        webapp = next(x for x in items if x.get("@type") == "WebApplication")
        assert webapp.get("featureList"), f"{rel}: featureList が空です"

    guide_paths = sorted(p.relative_to(dist_dir).as_posix() for p in (dist_dir / "articles").glob("*/index.html"))
    guide_paths += sorted(
        p.relative_to(dist_dir).as_posix()
        for p in (dist_dir / "en").glob("*/index.html")
        if p.parent.name not in ("tools", "compatibility", "data", "privacy")
    )
    guide_paths.append("apple-silicon-llm-matrix/index.html")
    assert len(guide_paths) == 31, f"ガイドページ数不一致: {len(guide_paths)}"
    for rel in guide_paths:
        items = load_types(rel)
        techs = [x for x in items if x.get("@type") == "TechArticle"]
        faqs = [x for x in items if x.get("@type") == "FAQPage"]
        assert len(techs) == 1 and techs[0].get("proficiencyLevel") == "Intermediate", f"{rel}: TechArticle 不備"
        assert len(faqs) == 1 and len(faqs[0].get("mainEntity", [])) > 0, f"{rel}: FAQPage 不備"


def test_money_guides_amazon_9_and_vps_5_invariants() -> None:
    """周辺機器9選ガイド(日/英)と国内VPS 5社比較ガイド(日)の公式ASP直接導線・Pixel・ConoHa直リンクを検証する。"""
    import re

    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    amazon_9 = [
        "mac-mini-m4-refurb",
        "mac-mini-2026-m6",
        "ugreen-mac-mini-dock",
        "ugreen-usb4-nvme-case",
        "owc-express-1m2",
        "nextorage-nx-p4se-1tb",
        "tapo-p110m-plug",
        "apc-br550s-ups",
        "cyberpower-cpj500-ups",
    ]
    moshimo_pixel = "https://i.moshimo.com/af/i/impression?a_id=5931195&p_id=170&pc_id=185&pl_id=4062"

    for rel, unmeasured_kw in [
        ("articles/mac-mini-local-llm-accessories-ssd-ups-power-guide", "未計測"),
        ("en/mac-mini-local-llm-accessories-ssd-ups-power-guide", "not yet measured"),
    ]:
        html = (ROOT / "dist" / rel / "index.html").read_text(encoding="utf-8")
        assert 'hreflang="ja"' in html and 'hreflang="en"' in html
        assert unmeasured_kw in html, f"{rel}: M6 未計測明記がありません"
        assert moshimo_pixel.replace("&", "&amp;") in html or moshimo_pixel in html
        assert 'href="/go/' not in html
        for slug in amazon_9:
            assert _has_href(html, affiliate_data[slug]["url"]), f"{rel}: {slug} 公式URLが欠落しています"

    vps_html = (ROOT / "dist" / "articles" / "japan-vps-5-providers-comparison-bot-llm" / "index.html").read_text(
        encoding="utf-8"
    )
    assert 'href="/go/' not in vps_html
    assert 'href="/tools/vps-vs-local-mac-cost-calculator/"' in vps_html
    assert "/go/vps-hosting" not in vps_html
    for slug in ["ablenet-vps", "sakura-vps", "kagoya-vps"]:
        assert _has_href(vps_html, affiliate_data[slug]["url"]), f"VPSガイド: {slug} 公式URLが欠落しています"
        pixel = affiliate_data[slug]["trackingPixelUrl"]
        assert pixel.replace("&", "&amp;") in vps_html or pixel in vps_html, f"VPSガイド: {slug} pixel 欠落"

    conoha_match = re.search(r'<a\b[^>]*href="https://www\.conoha\.jp/vps/"[^>]*>', vps_html)
    assert conoha_match is not None, "ConoHa VPS の公式直リンクが見つかりません"
    assert "sponsored" not in conoha_match.group(0).lower(), "ConoHa 直リンクに sponsored が付いています"

    index_html = (ROOT / "dist" / "index.html").read_text(encoding="utf-8")
    assert 'href="/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/"' in index_html
    assert 'href="/articles/japan-vps-5-providers-comparison-bot-llm/"' in index_html
    assert 'href="/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/"' in index_html

    tco_html = (ROOT / "dist" / "tools" / "vps-vs-local-mac-cost-calculator" / "index.html").read_text(encoding="utf-8")
    assert 'href="/articles/japan-vps-5-providers-comparison-bot-llm/"' in tco_html
    assert 'href="/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/"' in tco_html


def test_longtail_engine_and_kv_guides_invariants() -> None:
    """高成約ロングテール記事2本（推論エンジン比較・KVキャッシュ量子化）の公式ASP導線・計測ピクセル・未計測明記を検証する。"""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))

    cases = [
        (
            "articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide",
            ["mac-mini-m4-refurb", "ugreen-usb4-nvme-case", "owc-express-1m2", "sakura-vps"],
        ),
        (
            "articles/apple-silicon-llm-kv-cache-quantization-context-guide",
            [
                "mac-mini-m4-refurb",
                "mac-mini-2026-m6",
                "ugreen-mac-mini-dock",
                "tapo-p110m-plug",
                "apc-br550s-ups",
                "ablenet-vps",
                "kagoya-vps",
            ],
        ),
    ]

    index_html = (ROOT / "dist" / "index.html").read_text(encoding="utf-8")
    for rel, slugs in cases:
        html = (ROOT / "dist" / rel / "index.html").read_text(encoding="utf-8")
        assert 'href="/go/' not in html
        assert "未計測" in html, f"{rel}: 未計測の明記が不足しています"
        assert f'href="/{rel}/"' in index_html, f"index.html に /{rel}/ への導線がありません"
        for slug in slugs:
            assert _has_href(html, affiliate_data[slug]["url"]), f"{rel}: {slug} 公式URLが欠落しています"
            pixel = affiliate_data[slug]["trackingPixelUrl"]
            assert pixel.replace("&", "&amp;") in html or pixel in html, f"{rel}: {slug} pixel 欠落"


def test_topic_cluster_internal_links_zero_orphans() -> None:
    """全40ページに孤立ページがなく、日英それぞれの計算機5本・主要キラー記事への内部リンクが網羅されることを検証する。"""
    import re

    dist_dir = ROOT / "dist"
    pages: dict[str, set[str]] = {}
    for html_path in sorted(dist_dir.rglob("index.html")):
        rel = "/" + html_path.relative_to(dist_dir).as_posix().replace("index.html", "")
        if rel == "//":
            rel = "/"
        text = html_path.read_text(encoding="utf-8")
        m = re.search(r"<main\b[^>]*>(.*?)</main>", text, re.S)
        body = m.group(1) if m else text
        pages[rel] = set(re.findall(r'href="(/[^"#?]*)"', body))

    assert len(pages) >= 140, f"ページ数不足: {len(pages)}"

    in_deg = {p: 0 for p in pages}
    for src, links in pages.items():
        for dst in links:
            if dst in in_deg and dst != src:
                in_deg[dst] += 1

    orphans = [p for p, deg in in_deg.items() if p != "/" and deg == 0]
    assert orphans == [], f"孤立ページを検出: {orphans}"

    ja_required = [
        "/tools/apple-silicon-llm-calculator/",
        "/tools/vps-vs-local-mac-cost-calculator/",
        "/tools/apple-silicon-llm-speed-kv-calculator/",
        "/tools/llm-api-vs-mac-mini-breakeven-calculator/",
        "/tools/mac-mini-llm-ssd-usb4-transfer-calculator/",
        "/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/",
        "/articles/japan-vps-5-providers-comparison-bot-llm/",
        "/articles/quixiai-nvdriver-rust-nvidia-vs-apple-silicon-llm-guide/",
        "/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/",
    ]
    en_required = [
        "/en/tools/apple-silicon-llm-calculator/",
        "/en/tools/vps-vs-local-mac-cost-calculator/",
        "/en/tools/apple-silicon-llm-speed-kv-calculator/",
        "/en/tools/llm-api-vs-mac-mini-breakeven-calculator/",
        "/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/",
        "/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/",
    ]

    for page, links in pages.items():
        req = en_required if page.startswith("/en/") else ja_required
        missing = [target for target in req if target != page and target not in links]
        assert missing == [], f"{page} に必須内部リンクが不足: {missing}"


def test_api_vs_mac_calculator_logic_and_url_roundtrip() -> None:
    """API課金 vs Mac mini 計算機のロジック・URLパラメータ往復復元・日英HTML・SSR表記整合を検証する。"""
    probe = """
import { API_PRESETS, MAC_CONFIGS, computeApiVsMac, serializeApiVsMacParams, parseApiVsMacParams } from './src/lib/apiVsMac.js';
const customIn = {
  tierId: 'custom',
  inputUsdPer1M: 4.5,
  outputUsdPer1M: 18.0,
  inputMPerMonth: 60,
  outputMPerMonth: 12,
  cacheHitPct: 50,
  offloadPct: 75,
  macId: 'm4-24',
  hoursPerDay: 8,
  months: 30,
  rate: 33,
  currency: 'JPY',
};
const qs = serializeApiVsMacParams(customIn, 'JPY');
const restored = parseApiVsMacParams('?' + qs, 'JPY');
const resJpy = computeApiVsMac(restored, 'JPY');
const resUsd = computeApiVsMac({ ...customIn, rate: 0.2, currency: 'USD' }, 'USD');
const zeroRes = computeApiVsMac({ ...customIn, inputMPerMonth: 0, outputMPerMonth: 0 }, 'JPY');
const lightUsd = computeApiVsMac({ ...API_PRESETS.light, rate: 0.17, currency: 'USD' }, 'USD');
const m5ProRes = computeApiVsMac(parseApiVsMacParams('?' + serializeApiVsMacParams({ ...API_PRESETS.agent, macId: 'm5-pro-64' }, 'JPY'), 'JPY'), 'JPY');
const m5MaxRes = computeApiVsMac(parseApiVsMacParams('?' + serializeApiVsMacParams({ ...API_PRESETS.agent, macId: 'm5-max-36' }, 'JPY'), 'JPY'), 'JPY');
const m5UltraRes = computeApiVsMac(parseApiVsMacParams('?' + serializeApiVsMacParams({ ...API_PRESETS.agent, macId: 'm5-ultra-96' }, 'JPY'), 'JPY'), 'JPY');
const rtx5090Res = computeApiVsMac(parseApiVsMacParams('?' + serializeApiVsMacParams({ ...API_PRESETS.agent, macId: 'rtx-5090' }, 'JPY'), 'JPY'), 'JPY');
const m5ProUsd = computeApiVsMac({ ...API_PRESETS.agent, macId: 'm5-pro-64', rate: 0.17, currency: 'USD' }, 'USD');
const m5MaxUsd = computeApiVsMac({ ...API_PRESETS.agent, macId: 'm5-max-36', rate: 0.17, currency: 'USD' }, 'USD');
const m5UltraUsd = computeApiVsMac({ ...API_PRESETS.agent, macId: 'm5-ultra-96', rate: 0.17, currency: 'USD' }, 'USD');
const rtx5090Usd = computeApiVsMac({ ...API_PRESETS.agent, macId: 'rtx-5090', rate: 0.17, currency: 'USD' }, 'USD');
console.log(JSON.stringify({
  macCount: MAC_CONFIGS.length,
  customIn,
  restored,
  resJpy,
  resUsd,
  zeroRes,
  lightUsd,
  m5ProRes,
  m5MaxRes,
  m5UltraRes,
  rtx5090Res,
  m5ProUsd,
  m5MaxUsd,
  m5UltraUsd,
  rtx5090Usd,
}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", probe],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    assert data["macCount"] == 8
    assert data["restored"] == data["customIn"]
    rj = data["resJpy"]
    ru = data["resUsd"]
    zr = data["zeroRes"]
    lu = data["lightUsd"]
    assert rj["cloudMonthly"] > rj["hybridMonthly"] > 0
    assert rj["breakEvenMonth"] is not None and 1 <= rj["breakEvenMonth"] <= 12
    assert rj["horizonNetSavings"] > 0
    assert len(rj["series"]) == 31
    assert len(rj["tierMatrix"]) == 3
    assert ru["input"]["currency"] == "USD" and ru["cloudMonthly"] > ru["hybridMonthly"]
    assert zr["breakEvenMonth"] is None and zr["monthlySavings"] <= 0
    assert 20.0 <= lu["cloudMonthly"] <= 30.0, f"light プリセット実計算が $20-30 帯から乖離: {lu['cloudMonthly']}"

    m5p = data["m5ProRes"]
    m5m = data["m5MaxRes"]
    m5u = data["m5UltraRes"]
    rtx = data["rtx5090Res"]
    assert m5p["mac"]["id"] == "m5-pro-64" and m5p["mac"]["bandwidthGBs"] == 307 and m5p["mac"]["measured"] is False
    assert m5m["mac"]["id"] == "m5-max-36" and m5m["mac"]["bandwidthGBs"] == 460 and m5m["mac"]["measured"] is False
    assert m5u["mac"]["id"] == "m5-ultra-96" and m5u["mac"]["bandwidthGBs"] == 1228 and m5u["mac"]["measured"] is False
    assert rtx["mac"]["id"] == "rtx-5090" and rtx["mac"]["bandwidthGBs"] == 1792 and rtx["mac"]["measured"] is False
    assert rtx["mac"]["metalLimitGiB"] == 30.4
    assert rtx["macPowerMonthly"] > m5u["macPowerMonthly"] > m5m["macPowerMonthly"] > m5p["macPowerMonthly"]
    assert m5p["breakEvenMonth"] == 22 and m5m["breakEvenMonth"] == 20 and m5u["breakEvenMonth"] == 45 and rtx["breakEvenMonth"] == 22

    m5p_u = data["m5ProUsd"]
    m5m_u = data["m5MaxUsd"]
    m5u_u = data["m5UltraUsd"]
    rtx_u = data["rtx5090Usd"]
    assert m5p_u["macPowerMonthly"] == 2.36 and m5p_u["breakEvenMonth"] == 17
    assert m5m_u["macPowerMonthly"] == 3.75 and m5m_u["breakEvenMonth"] == 18
    assert m5u_u["macPowerMonthly"] == 6.51 and m5u_u["breakEvenMonth"] == 39
    assert rtx_u["macPowerMonthly"] == 23.88 and rtx_u["breakEvenMonth"] == 16

    ja_html = (ROOT / "dist" / "tools" / "llm-api-vs-mac-mini-breakeven-calculator" / "index.html").read_text(
        encoding="utf-8"
    )
    assert "¥-" not in ja_html and "-¥" in ja_html
    assert "4ヶ月目回収試算" not in ja_html and "5ヶ月目回収試算" in ja_html

    en_html = (ROOT / "dist" / "en" / "tools" / "llm-api-vs-mac-mini-breakeven-calculator" / "index.html").read_text(
        encoding="utf-8"
    )
    assert "公式サイトで無料お試しを見る" not in en_html and "Start 10-Day Free Trial" in en_html

    for rel, prefix in [
        ("tools/llm-api-vs-mac-mini-breakeven-calculator", "api"),
        ("en/tools/llm-api-vs-mac-mini-breakeven-calculator", "en-api"),
    ]:
        html = (ROOT / "dist" / rel / "index.html").read_text(encoding="utf-8")
        assert 'hreflang="ja"' in html and 'hreflang="en"' in html
        assert f'id="{prefix}-share-url"' in html and f'id="{prefix}-copy-md"' in html
        assert "12.42" in html and "16.21" in html
        assert 'href="/go/' not in html


def test_ssd_transfer_calculator_logic_and_url_roundtrip() -> None:
    """必要SSD容量＆USB3.2 vs USB4計算機のロジック・URL復元・日英HTMLを検証する。"""
    probe = """
import { SSD_PRESETS, computeSsdTransfer, serializeSsdTransferParams, parseSsdTransferParams } from './src/lib/ssdTransfer.js';
const sampleIn = {
  count7b: 4,
  count14b: 3,
  count27b: 2,
  count70b: 3,
  quantId: 'q6_k',
  extraCacheGb: 150,
  internalSsdGb: 512,
  syncCountPerMonth: 6,
};
const qs = serializeSsdTransferParams(sampleIn);
const restored = parseSsdTransferParams('?' + qs);
const res = computeSsdTransfer(restored);
const smallRes = computeSsdTransfer({ count7b: 2, count14b: 1, count27b: 0, count70b: 0, quantId: 'q4_k_m', extraCacheGb: 20, internalSsdGb: 512, syncCountPerMonth: 2 });
const archiveRes = computeSsdTransfer(SSD_PRESETS.archive70b);
const hugeRes = computeSsdTransfer({ count7b: 50, count14b: 50, count27b: 30, count70b: 20, quantId: 'fp16', extraCacheGb: 2000, internalSsdGb: 512, syncCountPerMonth: 2 });
console.log(JSON.stringify({ sampleIn, restored, res, smallRes, archiveRes, hugeRes }));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", probe],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    assert data["restored"] == data["sampleIn"]
    res = data["res"]
    small = data["smallRes"]
    archive = data["archiveRes"]
    huge = data["hugeRes"]
    assert res["fitsInternal"] is False and res["internalShortfallGb"] > 0
    assert res["recommendedExternalTb"] in (1, 2, 4, 8, 12, 16)
    assert archive["recommendedExternalTb"] == 2
    assert huge["recommendedExternalTb"] in (12, 16)
    assert res["usb32Minutes"] > res["usb4Minutes"] > 0
    assert res["monthlySavedMinutes"] > 0 and res["speedupRatio"] > 3.0
    assert small["fitsInternal"] is True and small["internalShortfallGb"] == 0 and small["recommendedExternalTb"] == 0

    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    for rel, prefix in [
        ("tools/mac-mini-llm-ssd-usb4-transfer-calculator", "ssd"),
        ("en/tools/mac-mini-llm-ssd-usb4-transfer-calculator", "en-ssd"),
    ]:
        html = (ROOT / "dist" / rel / "index.html").read_text(encoding="utf-8")
        assert 'hreflang="ja"' in html and 'hreflang="en"' in html
        assert f'id="{prefix}-share-url"' in html and f'id="{prefix}-copy-md"' in html
        assert 'href="/go/' not in html
        for slug in ("ugreen-mac-mini-dock", "ugreen-usb4-nvme-case", "owc-express-1m2", "nextorage-nx-p4se-1tb"):
            assert _has_href(html, affiliate_data[slug]["url"])


def test_dec2_trend_articles_invariants() -> None:
    """12/2トレンド速報2本（nvdriver vs Apple Silicon / Laravel Rust × VPS 5社）の不変条件を検証する。"""
    import re

    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))

    nv_html = (
        ROOT / "dist" / "articles" / "quixiai-nvdriver-rust-nvidia-vs-apple-silicon-llm-guide" / "index.html"
    ).read_text(encoding="utf-8")
    assert "未実測" in nv_html and "12.42" in nv_html and "16.21" in nv_html
    assert "QuixiAI" in nv_html and "nvdriver" in nv_html
    assert 'href="/go/' not in nv_html
    for slug in ("mac-mini-m4-refurb", "mac-mini-2026-m6", "ugreen-usb4-nvme-case", "tapo-p110m-plug", "apc-br550s-ups"):
        assert _has_href(nv_html, affiliate_data[slug]["url"])

    lr_html = (
        ROOT / "dist" / "articles" / "laravel-for-rust-vs-php-japan-vps-5-providers-guide" / "index.html"
    ).read_text(encoding="utf-8")
    assert "Laravel" in lr_html and "未実測" in lr_html
    assert 'href="/go/' not in lr_html and "/go/vps-hosting" not in lr_html
    for slug in ("ablenet-vps", "sakura-vps", "kagoya-vps"):
        assert _has_href(lr_html, affiliate_data[slug]["url"])
        pixel = affiliate_data[slug]["trackingPixelUrl"]
        assert pixel.replace("&", "&amp;") in lr_html or pixel in lr_html
    conoha_match = re.search(r'<a\b[^>]*href="https://www\.conoha\.jp/vps/"[^>]*>', lr_html)
    assert conoha_match is not None and "sponsored" not in conoha_match.group(0).lower()


def test_geo_organization_sameas_and_schema_enrichment() -> None:
    """全ページへ GEO 用 Organization JSON-LD（publishingPrinciples・Dataset・BreadcrumbList・@id 紐付け）が出力され、sameAs が一切出力されないことを検証する。"""
    import re

    dist_dir = ROOT / "dist"
    ld_pattern = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.DOTALL)
    html_files = sorted(dist_dir.rglob("index.html"))
    assert len(html_files) >= 140
    for html_path in html_files:
        rel = html_path.relative_to(dist_dir).as_posix()
        raw_html = html_path.read_text(encoding="utf-8")
        assert "og-siliconbench.png" in raw_html, f"{rel}: og:image PNG が未設定です"
        items = []
        for block in ld_pattern.findall(raw_html):
            parsed = json.loads(block)
            items.extend(parsed if isinstance(parsed, list) else [parsed])
        orgs = [x for x in items if x.get("@type") == "Organization"]
        assert len(orgs) >= 1, f"{html_path}: Organization JSON-LD がありません"
        assert '"sameAs"' not in raw_html, f"{rel}: JSON-LD に sameAs が残っています"
        assert orgs[0].get("publishingPrinciples") == "https://siliconbench.kanekiti1125.workers.dev/about/"
        assert "12.42 GiB" in orgs[0].get("description", "")
        if rel in ("index.html", "about/index.html"):
            assert any(x.get("@type") == "Dataset" for x in items), f"{rel}: Dataset JSON-LD がありません"
        else:
            bcs = [x for x in items if x.get("@type") == "BreadcrumbList"]
            assert len(bcs) >= 1, f"{rel}: BreadcrumbList JSON-LD がありません"
            bc_urls = [el.get("item") for el in bcs[0].get("itemListElement", [])]
            assert len(bc_urls) == len(set(bc_urls)), f"{rel}: BreadcrumbList に重複 URL があります: {bc_urls}"
        for x in items:
            if x.get("@type") in ("WebApplication", "TechArticle", "WebSite", "AboutPage", "WebPage"):
                assert x.get("inLanguage") in ("ja", "en"), f"{rel}: {x.get('@type')} に inLanguage がありません"


def test_lane6_m5_and_looped_articles_invariants() -> None:
    """Lane 6 新規4記事（M5/RTX 5090比較・Looped Transformer/Yasakani検証 日英）の境界表記・/go/・計算機リンクを検証する。"""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    cases = [
        (
            "articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide",
            "ja",
            ["mac-mini-m4-refurb", "mac-mini-2026-m6", "ugreen-usb4-nvme-case", "tapo-p110m-plug", "apc-br550s-ups"],
            ["未実測", "公式仕様", "12.42", "16.21", "307", "460", "1,228", "1,792", "/tools/llm-api-vs-mac-mini-breakeven-calculator/"],
        ),
        (
            "en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide",
            "en",
            ["mac-mini-m4-refurb", "ugreen-usb4-nvme-case", "tapo-p110m-plug", "apc-br550s-ups"],
            ["unmeasured", "official spec", "12.42", "16.21", "307", "460", "1,228", "1,792", "/en/tools/llm-api-vs-mac-mini-breakeven-calculator/"],
        ),
        (
            "articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide",
            "ja",
            ["mac-mini-m4-refurb", "mac-mini-2026-m6", "ugreen-usb4-nvme-case", "tapo-p110m-plug", "apc-br550s-ups"],
            ["未実測", "Inkling 2 Mini", "Qwen 3.8", "DeepSeek V4.1", "YASAKANI", "132 MB", "12.42", "16.21", "/tools/apple-silicon-llm-speed-kv-calculator/"],
        ),
        (
            "en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide",
            "en",
            ["mac-mini-m4-refurb", "ugreen-usb4-nvme-case", "tapo-p110m-plug", "apc-br550s-ups"],
            ["unmeasured", "Inkling 2 Mini", "Qwen 3.8", "DeepSeek V4.1", "YASAKANI", "132 MB", "12.42", "16.21", "/en/tools/apple-silicon-llm-speed-kv-calculator/"],
        ),
    ]
    for rel, _lang, slugs, required_terms in cases:
        html = (ROOT / "dist" / rel / "index.html").read_text(encoding="utf-8")
        assert 'hreflang="ja"' in html and 'hreflang="en"' in html
        assert 'href="/go/' not in html
        for term in required_terms:
            assert term in html, f"{rel}: 必須要素 '{term}' が見つかりません"
        for slug in slugs:
            assert _has_href(html, affiliate_data[slug]["url"]), f"{rel}: {slug} 公式URLが欠落しています"
            pixel = affiliate_data[slug]["trackingPixelUrl"]
            assert pixel.replace("&", "&amp;") in html or pixel in html, f"{rel}: {slug} pixel 欠落"


