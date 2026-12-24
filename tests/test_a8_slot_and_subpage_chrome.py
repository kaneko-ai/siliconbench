"""A8 injection slot (pending_url fail-closed), retired-program removal, and shared subpage chrome."""
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
AFFILIATES = json.loads((ROOT / "src/data/affiliates.json").read_text(encoding="utf-8"))

# Literals are split so the retired identifiers themselves never appear in the repository.
RETIRED = [
    "s0000000" + "1642",
    "EY7" + "VN6",
    "DXW" + "FQQ",
    "s0000002" + "1185",
    "money" + "forward",
    "money" + " forward",
    "マネー" + "フォワード",
    "AutoTool" + " Lab",
    "Chaos" + "Barrier-16G",
    "auto-tool-lab" + ".booth.pm",
]
TEXT_SUFFIXES = {".html", ".js", ".mjs", ".json", ".astro", ".css", ".txt", ".xml", ".md", ".py", ".jsonc", ".csv", ".svg"}
# Policy pages and calculators keep a compact hero (breadcrumb + title) so the form stays in the first view.
POLICY = re.compile(r"^(en/)?((about|privacy|contact|disclaimer)|tools/[^/]+)/index\.html$")


def _pages():
    return sorted(p for p in DIST.rglob("*.html") if not p.name.startswith("google"))


def _node(script):
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return out.stdout


def test_retired_programs_and_separated_brands_are_absent_everywhere():
    hits = []
    for base in ("src", "public", "worker", "scripts", "tests", "docs", "mcp-server", "dist"):
        for path in (ROOT / base).rglob("*"):
            if not path.is_file() or path.suffix not in TEXT_SUFFIXES or "node_modules" in path.parts:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore").lower()
            hits += [f"{path.relative_to(ROOT)}: {term}" for term in RETIRED if term.lower() in text]
    assert hits == []


def test_xserver_slot_is_pending_and_renders_no_link_pixel_or_official_url():
    entry = AFFILIATES["xserver-vps-cloud"]
    assert "xserver-vps" not in AFFILIATES
    assert entry["status"] == "pending_url" and entry["url"] == ""
    assert "trackingPixelUrl" not in entry and "params" not in entry
    slots = 0
    for page in _pages():
        html = page.read_text(encoding="utf-8")
        slots += html.count('data-a8-status="pending_url"')
        assert 'data-a8-status="active"' not in html, page
        for href in re.findall(r'(?:href|src)="([^"]*)"', html):
            assert "xserver" not in href.lower() or href.startswith("#"), f"{page}: {href}"
        assert 'href=""' not in html and 'src=""' not in html, page
    assert slots > 0, "the pending notice must be rendered where the old CTAs were"


def test_active_slot_returns_issued_html_byte_for_byte_and_rejects_non_a8_code():
    issued = (
        '<a href="https://px.a8.net/svt/ejp?a8mat=TEST+TEST+TEST+TEST" rel="nofollow">'
        '\n<img border="0" width="300" height="250" alt="" src="https://www00.a8.net/svt/bgt?aid=0&wid=1&mid=s0"></a>'
        '\n<img border="0" width="1" height="1" src="https://www00.a8.net/0.gif?a8mat=TEST+TEST+TEST+TEST" alt="">'
    )
    out = _node(
        "import { resolveA8Slot } from './src/lib/a8Slots.js';"
        f"const html = {json.dumps(issued)};"
        "const active = resolveA8Slot('t', { status: 'active', html });"
        "const pendingWithHtml = resolveA8Slot('t', { status: 'pending_url', html });"
        "const activeEmpty = resolveA8Slot('t', { status: 'active', html: '  ' });"
        "let threw = false; try { resolveA8Slot('t', { status: 'active', html: '<a href=\"https://example.com\">x</a>' }); } catch { threw = true; }"
        "console.log(JSON.stringify({ same: active.html === html, active: active.active, p1: pendingWithHtml, p2: activeEmpty, threw }));"
    )
    res = json.loads(out)
    assert res["same"] is True and res["active"] is True
    assert res["p1"]["status"] == "pending_url" and res["p1"]["html"] == ""
    assert res["p2"]["status"] == "pending_url" and res["p2"]["html"] == ""
    assert res["threw"] is True


def test_every_page_footer_lists_external_transmission_items():
    for page in _pages():
        html = page.read_text(encoding="utf-8")
        footer = html[html.rindex("<footer"):]
        assert 'class="footer-transmission"' in footer, page
        if "/en/" in str(page.relative_to(DIST).as_posix().join(("/", ""))):
            labels = ("(1) Information sent", "(2) Recipient", "(3) Purpose")
        else:
            labels = ("① 送信される情報", "② 送信先事業者名", "③ 利用目的")
        for label in labels:
            assert label in footer, f"{page}: {label}"
        assert "Google LLC" in footer and "A8.net" in footer and "Cloudflare" in footer, page


def test_every_subpage_has_home_grade_hero_breadcrumb_and_kpi_cards():
    checked = 0
    for page in _pages():
        rel = page.relative_to(DIST).as_posix()
        if rel in ("index.html", "404.html"):
            continue
        html = page.read_text(encoding="utf-8")
        hero = re.search(r'<section class="sb-page-hero".*?</section>', html, re.S)
        assert hero, f"{rel}: hero missing"
        hero_html = hero.group(0)
        assert html.count("<h1") == 1 and "<h1" in hero_html, f"{rel}: the single <h1> must sit in the hero"
        assert html.index('class="site-pr-disclosure"') < html.index("<header"), f"{rel}: PR bar must be first"

        crumbs = [re.sub(r"<[^>]+>", "", c).strip() for c in re.findall(r"<li>(.*?)</li>", hero_html.split("</nav>")[0], re.S)]
        ld = [json.loads(b) for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)]
        flat = [x for b in ld for x in (b.get("@graph", [b]) if isinstance(b, dict) else b)]
        schema = next(x for x in flat if x.get("@type") == "BreadcrumbList")
        names = [i["name"] for i in schema["itemListElement"]]
        assert [c.replace("&amp;", "&") for c in crumbs] == names, f"{rel}: breadcrumb differs from JSON-LD"

        cards = hero_html.count('class="sb-kpi-card"')
        if POLICY.match(rel):
            assert cards == 0, rel
        else:
            assert 2 <= cards <= 4, f"{rel}: {cards} KPI cards"
            assert 'class="sb-page-summary"' in hero_html, rel
        checked += 1
    assert checked >= 150


@pytest.mark.parametrize("rel", ["compatibility/m4-16gb-llama-33-70b-q4-k-m/index.html", "en/compatibility/m4-16gb-llama-33-70b-q4-k-m/index.html"])
def test_benchmark_detail_kpis_come_from_the_compatibility_engine(rel):
    html = (DIST / rel).read_text(encoding="utf-8")
    out = _node(
        "import { getCompatibilityEntry } from './src/lib/compatibilityEngine.js';"
        "const e = getCompatibilityEntry('m4-16gb-llama-33-70b-q4-k-m');"
        "console.log(JSON.stringify([`${e.ctx4k.totalRequiredGb} GiB`, `${e.headlineTokPerSec} tok/s`]));"
    )
    hero = re.search(r'<section class="sb-page-hero".*?</section>', html, re.S).group(0)
    values = re.findall(r'<strong class="sb-kpi-value">(.*?)</strong>', hero)
    assert len(values) == 4
    for expected in json.loads(out):
        assert expected in values
