"""A8 injection slot (issued HTML output byte-for-byte, fail-closed while pending), retired-program removal, and shared subpage chrome."""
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
    "s0000000" + "1642013",  # retired XServer VPS program; the successor (XServer VPS Cloud) ends in 026
    "EY7" + "VN6",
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


ISSUED = {
    "text": (
        '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4ASX02" rel="nofollow">XServer VPS クラウド</a>\n'
        '<img border="0" width="1" height="1" src="https://www16.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4ASX02" alt="">'
    ),
    "cta": (
        '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4ATCFM" rel="nofollow">VPS1台から複数台まで、用途に合わせて選ぶだけで自動構築！【XServer VPS クラウド】</a>\n'
        '<img border="0" width="1" height="1" src="https://www19.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4ATCFM" alt="">'
    ),
    "banner": (
        '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4AV9VL" rel="nofollow">\n'
        '<img border="0" width="468" height="60" alt="" src="https://www25.a8.net/svt/bgt?aid=261128386843&wid=001&eno=01&mid=s00000001642026012000&mc=1"></a>\n'
        '<img border="0" width="1" height="1" src="https://www19.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4AV9VL" alt="">'
    ),
    "rectangle": (
        '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4AV25T" rel="nofollow">\n'
        '<img border="0" width="300" height="250" alt="" src="https://www22.a8.net/svt/bgt?aid=261128386843&wid=001&eno=01&mid=s00000001642026011000&mc=1"></a>\n'
        '<img border="0" width="1" height="1" src="https://www13.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4AV25T" alt="">'
    ),
}


def test_xserver_slot_outputs_the_issued_a8_html_unmodified_and_nothing_else():
    entry = AFFILIATES["xserver-vps-cloud"]
    assert "xserver-vps" not in AFFILIATES
    assert entry["status"] == "a8_slot" and entry["url"] == ""
    assert "trackingPixelUrl" not in entry and "params" not in entry
    out = _node(
        "import { getA8Slot, A8_MATERIALS } from './src/lib/a8Slots.js';"
        "console.log(JSON.stringify(Object.fromEntries(A8_MATERIALS.map((m) => [m, getA8Slot('xserver-vps-cloud', m).html]))));"
    )
    assert json.loads(out) == ISSUED
    used = {m: 0 for m in ISSUED}
    for page in _pages():
        html = page.read_text(encoding="utf-8")
        assert 'data-a8-status="pending_url"' not in html, page
        chunks = re.findall(r'data-a8-material="(\w+)"[^>]*>.*?<span class="a8-slot-code">(.*?)</span></(?:span|aside)>', html, flags=re.S)
        assert len(chunks) == html.count('data-a8-status="active"'), page
        for material, code in chunks:
            assert code == ISSUED[material], f"{page}: {material} material was altered"
            used[material] += 1
        stripped = html
        for code in ISSUED.values():
            stripped = stripped.replace(code, "")
        assert "+DXWFQQ+" not in stripped, f"{page}: issued A8 URL appears outside the slot"
        for href in re.findall(r'(?:href|src)="([^"]*)"', stripped):
            assert "xserver" not in href.lower() or href.startswith("#"), f"{page}: {href}"
        assert 'href=""' not in html and 'src=""' not in html, page
    assert all(used.values()), used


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
