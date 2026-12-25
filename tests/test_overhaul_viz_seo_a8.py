"""Comprehensive guardrail suite for SiliconBench UI/viz/SEO overhaul & A8 immutability."""
from __future__ import annotations

import hashlib
import html as html_lib
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"

# Split literals so this test file never self-triggers retired/brand scans.
REPO_WIDE_FORBIDDEN = (
    "s0000000" + "1642013",
    "EY7" + "VN6",
    "s0000002" + "1185",
    "money" + "forward",
    "money" + " forward",
    "マネー" + "フォワード",
    "AutoTool" + " Lab",
    "Chaos" + "Barrier-16G",
    "auto-tool-lab" + ".booth.pm",
    "hayami" + "hyo",
    "stores" + ".jp",
    "stores" + ".fun",
    "/" + "U" + "sers/",
)
CONTENT_AND_DIST_FORBIDDEN = (
    "auto" + "tool-lab",
    "Gum" + "road",
    "DMM" + " FX",
)
CONTENT_AND_DIST_REGEX = (
    re.compile(r"\b" + "BO" + "OTH" + r"\b", re.IGNORECASE),
)
REPO_WIDE_REGEX = (
    re.compile(r"\b" + "STO" + "RES" + r"\b"),
    re.compile(r"/" + "ho" + "me/[A-Za-z0-9._-]+/"),
)

ISSUED_A8 = {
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
EXPECTED_A8_COUNTS = {"text": 14, "cta": 17, "banner": 3, "rectangle": 4}
A8_SHA256 = {
    "src/lib/a8Slots.js": "38ad7b0da4f25230474fd93886b6a40df81e782209b6807fbe8797872f66be29",
    "src/components/A8Slot.astro": "b7aebe96d0b63d3d9ed360af11b03f759434ff9eeea54e7c34655402a61a47fa",
}
TEXT_SUFFIXES = {".html", ".js", ".mjs", ".json", ".astro", ".css", ".txt", ".xml", ".md", ".py", ".jsonc", ".csv", ".svg"}
POLICY_PATHS = {"/about/", "/privacy/", "/en/privacy/"}
TOOL_RE = re.compile(r"^/(en/)?tools/[^/]+/$")


def _pages() -> list[tuple[str, Path]]:
    out = []
    for p in sorted(DIST.rglob("index.html")):
        if p.name.startswith("google"):
            continue
        rel = p.relative_to(DIST).as_posix()
        url = "/" if rel == "index.html" else f"/{rel.removesuffix('index.html')}"
        out.append((url, p))
    return out


def _ea_width(s: str) -> int:
    return sum(2 if unicodedata.east_asian_width(c) in ("W", "F") else 1 for c in s)


def _meta_content(page_html: str, attr: str, name: str) -> str | None:
    m = re.search(
        rf'<meta\b[^>]*\b{attr}="{re.escape(name)}"[^>]*\bcontent="([^"]*)"',
        page_html,
        flags=re.I,
    )
    if not m:
        m = re.search(
            rf'<meta\b[^>]*\bcontent="([^"]*)"[^>]*\b{attr}="{re.escape(name)}"',
            page_html,
            flags=re.I,
        )
    return html_lib.unescape(m.group(1)) if m else None


def _extract_jsonld(page_html: str) -> list[dict]:
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', page_html, flags=re.S)
    items: list[dict] = []
    for raw in blocks:
        parsed = json.loads(raw)
        if isinstance(parsed, dict) and "@graph" in parsed and isinstance(parsed["@graph"], list):
            items.extend(x for x in parsed["@graph"] if isinstance(x, dict))
        elif isinstance(parsed, dict):
            items.append(parsed)
        elif isinstance(parsed, list):
            items.extend(x for x in parsed if isinstance(x, dict))
    return items


def test_a8_38_slots_unmodified_and_source_hashes_locked() -> None:
    for rel, expected in A8_SHA256.items():
        actual = hashlib.sha256((ROOT / rel).read_bytes()).hexdigest()
        assert actual == expected, f"{rel} hash drifted: {actual} != {expected}"

    counts = {k: 0 for k in EXPECTED_A8_COUNTS}
    pages = _pages()
    assert len(pages) == 161
    for url, p in pages:
        raw = p.read_text(encoding="utf-8")
        chunks = re.findall(
            r'data-a8-material="(\w+)"[^>]*>.*?<span class="a8-slot-code">(.*?)</span></(?:span|aside)>',
            raw,
            flags=re.S,
        )
        assert len(chunks) == raw.count('data-a8-status="active"'), url
        for mat, code in chunks:
            assert code == ISSUED_A8[mat], f"{url}: material {mat} altered"
            counts[mat] += 1
    assert counts == EXPECTED_A8_COUNTS, counts
    assert sum(counts.values()) == 38


def test_zero_retired_brands_or_opsec_leaks_across_repo_and_dist() -> None:
    hits: list[str] = []
    repo_dirs = ("src", "public", "worker", "scripts", "tests", "docs", "mcp-server", "dist")
    content_dirs = {"src", "public", "worker", "docs", "mcp-server", "dist"}
    for base in repo_dirs:
        base_dir = ROOT / base
        if not base_dir.exists():
            continue
        for path in base_dir.rglob("*"):
            if not path.is_file() or path.suffix not in TEXT_SUFFIXES or "node_modules" in path.parts:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            low = text.lower()
            for term in REPO_WIDE_FORBIDDEN:
                if term.lower() in low:
                    hits.append(f"{path.relative_to(ROOT)}: {term}")
            for pat in REPO_WIDE_REGEX:
                m = pat.search(text)
                if m:
                    hits.append(f"{path.relative_to(ROOT)}: {m.group(0)}")
            if base in content_dirs:
                for term in CONTENT_AND_DIST_FORBIDDEN:
                    if term.lower() in low:
                        hits.append(f"{path.relative_to(ROOT)}: {term}")
                for pat in CONTENT_AND_DIST_REGEX:
                    m = pat.search(text)
                    if m:
                        hits.append(f"{path.relative_to(ROOT)}: {m.group(0)}")
    assert hits == [], "\n".join(hits[:25])


def test_internal_link_graph_zero_orphans_and_max_depth_le_3() -> None:
    json_out = Path("/tmp/ag-artifacts/internal_link_graph.json")
    proc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "analyze_internal_link_graph.py"), "--json-out", str(json_out)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    report = json.loads(json_out.read_text(encoding="utf-8"))
    s = report["summary"]
    assert s["status"] == "PASS"
    assert s["total_pages"] == 161
    assert s["orphan_count"] == 0
    assert s["unreachable_count"] == 0
    assert s["max_click_depth"] <= 3
    assert s["deep_page_count"] == 0
    assert s["broken_link_count"] == 0


def test_jsonld_schema_completeness_all_161_pages() -> None:
    pages = _pages()
    assert len(pages) == 161
    compat_data_count = 0
    article_matrix_count = 0
    tool_count = 0

    for url, p in pages:
        raw = p.read_text(encoding="utf-8")
        schemas = _extract_jsonld(raw)
        types = {s.get("@type") for s in schemas}
        assert "Organization" in types, f"{url}: missing Organization"
        assert "BreadcrumbList" in types, f"{url}: missing BreadcrumbList"

        for s in schemas:
            if s.get("@type") == "FAQPage":
                entities = s.get("mainEntity") or []
                assert len(entities) >= 1, f"{url}: empty FAQPage.mainEntity"
                for q in entities:
                    assert q.get("@type") == "Question" and q.get("name"), f"{url}: invalid Question"
                    ans = q.get("acceptedAnswer") or {}
                    assert ans.get("@type") == "Answer" and ans.get("text"), f"{url}: invalid Answer"

        if url == "/":
            assert {"WebSite", "Dataset"}.issubset(types), f"{url}: {types}"
        elif url == "/about/":
            assert "AboutPage" in types, f"{url}: {types}"
        elif url in ("/privacy/", "/en/privacy/"):
            assert "WebPage" in types, f"{url}: {types}"
        elif TOOL_RE.match(url):
            assert "WebApplication" in types, f"{url}: {types}"
            tool_count += 1
        elif url in ("/compatibility/", "/en/compatibility/", "/data/", "/en/data/") or "/compatibility/" in url:
            assert {"Dataset", "FAQPage"}.issubset(types), f"{url}: {types}"
            compat_data_count += 1
        else:
            assert {"TechArticle", "FAQPage"}.issubset(types), f"{url}: {types}"
            article_matrix_count += 1

    assert tool_count == 10
    assert compat_data_count == 116
    assert article_matrix_count == 31


def test_titles_descriptions_and_ogp_parity_all_161_pages() -> None:
    pages = _pages()
    assert len(pages) == 161
    titles: dict[str, str] = {}
    descs: dict[str, str] = {}
    errors: list[str] = []

    for url, p in pages:
        raw = p.read_text(encoding="utf-8")
        m_t = re.search(r"<title>(.*?)</title>", raw, flags=re.S | re.I)
        if not m_t:
            errors.append(f"{url}: missing <title>")
            continue
        title = html_lib.unescape(m_t.group(1)).strip()
        desc = (_meta_content(raw, "name", "description") or "").strip()
        is_en = url.startswith("/en/")

        if title in titles:
            errors.append(f"dup title: {url} == {titles[title]} ({title})")
        titles[title] = url
        if desc in descs:
            errors.append(f"dup desc: {url} == {descs[desc]}")
        descs[desc] = url

        if is_en:
            if len(title) > 72 or "| SiliconBench" not in title:
                errors.append(f"{url}: EN title issue len={len(title)} -> {title}")
            if not (110 <= len(desc) <= 165):
                errors.append(f"{url}: EN desc len={len(desc)} out of [110,165]")
        else:
            if _ea_width(title) > 84 or "SiliconBench" not in title:
                errors.append(f"{url}: JA title issue width={_ea_width(title)} -> {title}")
            if not (90 <= len(desc) <= 165):
                errors.append(f"{url}: JA desc len={len(desc)} out of [90,165]")

        m_can = re.search(r'<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"', raw, flags=re.I)
        canonical = html_lib.unescape(m_can.group(1)) if m_can else ""
        if _meta_content(raw, "property", "og:title") != title:
            errors.append(f"{url}: og:title mismatch")
        if _meta_content(raw, "name", "twitter:title") != title:
            errors.append(f"{url}: twitter:title mismatch")
        if _meta_content(raw, "property", "og:description") != desc:
            errors.append(f"{url}: og:description mismatch")
        if _meta_content(raw, "name", "twitter:description") != desc:
            errors.append(f"{url}: twitter:description mismatch")
        if _meta_content(raw, "property", "og:url") != canonical:
            errors.append(f"{url}: og:url != canonical")
        if not _meta_content(raw, "property", "og:image"):
            errors.append(f"{url}: missing og:image")
        if not _meta_content(raw, "name", "twitter:card"):
            errors.append(f"{url}: missing twitter:card")

    assert errors == [], "\n".join(errors[:30])


def test_pure_svg_viz_and_unified_chrome_coverage() -> None:
    svg_pages = 0
    chrome_pages = 0
    errors: list[str] = []

    for url, p in _pages():
        raw = p.read_text(encoding="utf-8")
        if url not in POLICY_PATHS:
            if "<svg" not in raw:
                errors.append(f"{url}: missing static inline <svg> visualization")
            else:
                svg_pages += 1

        if url != "/" and url not in POLICY_PATHS and not TOOL_RE.match(url):
            if 'data-ui="3sec-summary-card"' not in raw:
                errors.append(f"{url}: missing 3-sec summary card")
            if 'class="sb-mobile-toc"' not in raw:
                errors.append(f"{url}: missing mobile TOC")
            if 'class="sidebar-col"' in raw and "sb-toc-card" not in raw:
                errors.append(f"{url}: missing desktop sticky sb-toc-card")
            next_cards = raw.count('class="sb-next-card"')
            if not (3 <= next_cards <= 5):
                errors.append(f"{url}: related verification cards={next_cards} (expected 3..5)")
            chrome_pages += 1

    assert errors == [], "\n".join(errors[:30])
    assert svg_pages == 158, f"expected 158 non-policy pages with <svg>, got {svg_pages}"
    assert chrome_pages == 147, f"expected 147 article/benchmark/matrix/dataset pages, got {chrome_pages}"


def test_verify_runtime_exact_a8_whitelist_accepts_unmodified_and_rejects_tampering() -> None:
    """Negative & positive tests for scripts/verify_runtime.mjs exact-match A8 whitelist."""
    script = r"""
import assert from 'node:assert/strict';
import { buildAffiliateWhitelists, validateAffiliateDomSnapshot } from './scripts/verify_runtime.mjs';

const wl = buildAffiliateWhitelists();
assert.equal(wl.exactA8SlotRules.size, 4);

const textRule = wl.exactA8SlotRules.get('xserver-vps-cloud:text');
const bannerRule = wl.exactA8SlotRules.get('xserver-vps-cloud:banner');
const [regUrl, regInfo] = [...wl.exactRegisteredMap.entries()][0];

// 1. Valid unmodified A8 slot + valid registered affiliate passes cleanly
const ok = validateAffiliateDomSnapshot({
  anchors: [
    {
      href: textRule.href,
      rel: 'nofollow',
      inActiveA8Slot: true,
      a8SlotKey: 'xserver-vps-cloud',
      a8Material: 'text',
      slotPixelSrcs: [textRule.pixelSrc],
      slotBannerSrcs: [],
    },
    {
      href: bannerRule.href,
      rel: 'nofollow',
      inActiveA8Slot: true,
      a8SlotKey: 'xserver-vps-cloud',
      a8Material: 'banner',
      slotPixelSrcs: [bannerRule.pixelSrc],
      slotBannerSrcs: [bannerRule.bannerSrc],
    },
    {
      href: regUrl,
      rel: 'nofollow sponsored noopener',
      inActiveA8Slot: false,
    },
  ],
  pixelSrcs: [textRule.pixelSrc, bannerRule.pixelSrc, regInfo.trackingPixelUrl].filter(Boolean),
  untagged: 0,
}, wl);
assert.deepEqual(ok.bad, []);
assert.deepEqual(ok.badPixels, []);

// 2. Tampered A8 rel (added noreferrer or sponsored) must FAIL
const badRel = validateAffiliateDomSnapshot({
  anchors: [{
    href: textRule.href,
    rel: 'nofollow noreferrer',
    inActiveA8Slot: true,
    a8SlotKey: 'xserver-vps-cloud',
    a8Material: 'text',
    slotPixelSrcs: [textRule.pixelSrc],
    slotBannerSrcs: [],
  }],
  pixelSrcs: [textRule.pixelSrc],
  untagged: 0,
}, wl);
assert.ok(badRel.bad.length === 1 && badRel.bad[0].includes('a8-rel-mismatch'));

// 3. A8 issued URL placed outside .a8-slot-code must FAIL
const leakedOutside = validateAffiliateDomSnapshot({
  anchors: [{ href: textRule.href, rel: 'nofollow', inActiveA8Slot: false }],
  pixelSrcs: [textRule.pixelSrc],
  untagged: 0,
}, wl);
assert.ok(leakedOutside.bad.length === 1 && leakedOutside.bad[0].includes('unregistered-affiliate-url'));

// 4. Tampered A8 0.gif pixel must FAIL
const badPixel = validateAffiliateDomSnapshot({
  anchors: [{
    href: textRule.href,
    rel: 'nofollow',
    inActiveA8Slot: true,
    a8SlotKey: 'xserver-vps-cloud',
    a8Material: 'text',
    slotPixelSrcs: ['https://www16.a8.net/0.gif?a8mat=TAMPERED'],
    slotBannerSrcs: [],
  }],
  pixelSrcs: ['https://www16.a8.net/0.gif?a8mat=TAMPERED'],
  untagged: 0,
}, wl);
assert.ok(badPixel.bad.some((x) => x.includes('a8-pixel-mismatch')));
assert.ok(badPixel.badPixels.some((x) => x.includes('unwhitelisted-pixel')));

// 5. Standard affiliate with noreferrer or missing sponsored must FAIL
const badStd = validateAffiliateDomSnapshot({
  anchors: [{ href: regUrl, rel: 'nofollow noreferrer', inActiveA8Slot: false }],
  pixelSrcs: [regInfo.trackingPixelUrl].filter(Boolean),
  untagged: 0,
}, wl);
assert.ok(badStd.bad.length === 1);

console.log('WHITELIST_TESTS_OK');
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert "WHITELIST_TESTS_OK" in proc.stdout


def test_3sec_verdict_cards_147_compact_and_zero_template_duplicates() -> None:
    """All 147 3-sec verdict cards must be <=120 chars, <=4 lines at 375px, and 100% unique skeletons."""
    json_out = Path("/tmp/ag-artifacts/verdict_audit_pytest.json")
    proc = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "audit_3sec_verdicts.py"),
            "--dist",
            str(DIST),
            "--json-out",
            str(json_out),
            "--strict",
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    report = json.loads(json_out.read_text(encoding="utf-8"))
    s = report["summary"]
    assert s["card_count"] == 147
    assert s["over_120_count"] == 0
    assert s["over_4_lines_count"] == 0
    assert s["unique_skeleton_count"] == 147
    assert s["max_cluster_size"] == 1


def test_legal_fv_pr_disclosure_and_external_transmission_3_items_all_161_pages() -> None:
    """Guarantee FV PR disclosure on all ad pages + 1-click footer reachability to statutory 3-item external transmission."""
    pages = _pages()
    assert len(pages) == 161
    ad_re = re.compile(r'(?:px\.a8\.net|af\.moshimo\.com|data-a8-slot=|rel="[^"]*sponsored)', re.I)

    for url, p in pages:
        raw = p.read_text(encoding="utf-8")
        is_en = url.startswith("/en/")
        m_pr = re.search(r'<aside\b[^>]*class="[^"]*\bsite-pr-disclosure\b[^"]*"[^>]*>(.*?)</aside>', raw, re.S | re.I)
        assert m_pr is not None, f"{url}: missing .site-pr-disclosure"
        pr_text = re.sub(r"<[^>]+>", " ", m_pr.group(1))
        assert "PR" in pr_text, f"{url}: PR label missing in .site-pr-disclosure"
        if is_en:
            assert "affiliate" in pr_text.lower(), f"{url}: affiliate disclosure missing"
        else:
            assert "アフィリエイト広告" in pr_text, f"{url}: Japanese affiliate disclosure missing"

        m_hdr = re.search(r"<header\b", raw, re.I)
        assert m_hdr is not None and m_pr.start() < m_hdr.start(), f"{url}: PR disclosure must precede <header>"

        m_ad = ad_re.search(raw)
        if m_ad:
            assert m_pr.start() < m_ad.start(), f"{url}: PR disclosure must precede first affiliate markup"

        footer = raw[raw.rindex("<footer"):]
        if is_en:
            assert 'href="/en/privacy/' in footer, f"{url}: missing 1-click EN privacy link in footer"
        else:
            assert 'href="/privacy/' in footer, f"{url}: missing 1-click JA privacy link in footer"

    # JA /privacy/ statutory 3-item check (総務省「外部送信規律」)
    ja_priv = (DIST / "privacy" / "index.html").read_text(encoding="utf-8")
    assert 'id="external-transmission"' in ja_priv
    assert 'class="privacy-ext-table"' in ja_priv
    for token in (
        "外部送信規律",
        "① 送信される情報",
        "② 送信先事業者名",
        "③ 利用目的",
        "Cookie",
        "リファラ",
        "株式会社ファンコミュニケーションズ",
        "A8.net",
        "Google LLC",
        "GA4",
        "Google Analytics 4",
        "アフィリエイト広告の成果計測",
        "アクセス解析",
    ):
        assert token in ja_priv, f"/privacy/: missing statutory token {token!r}"

    # EN /en/privacy/ statutory 3-item check
    en_priv = (DIST / "en" / "privacy" / "index.html").read_text(encoding="utf-8")
    assert 'id="external-transmission"' in en_priv
    assert 'class="privacy-ext-table"' in en_priv
    for token in (
        "External Transmission",
        "(1) Information Transmitted",
        "(2) Recipient",
        "(3) Purpose of Use",
        "Cookies",
        "referrer",
        "F@N Communications",
        "A8.net",
        "Google LLC",
        "GA4",
        "Google Analytics 4",
    ):
        assert token in en_priv, f"/en/privacy/: missing statutory token {token!r}"


def test_favicon_and_head_seo_tags_all_161_pages() -> None:
    """Verify /favicon.svg exists and every one of the 161 pages links favicon + valid head metadata."""
    assert (DIST / "favicon.svg").is_file(), "dist/favicon.svg missing"
    pages = _pages()
    assert len(pages) == 161
    for url, p in pages:
        raw = p.read_text(encoding="utf-8")
        m_head = re.search(r"<head\b[^>]*>(.*?)</head>", raw, flags=re.S | re.I)
        assert m_head is not None, f"{url}: missing <head>"
        head = m_head.group(1)
        assert 'rel="icon"' in head and 'href="/favicon.svg"' in head, f"{url}: missing /favicon.svg link"
        assert 'rel="canonical"' in head, f"{url}: missing canonical link"
        assert 'property="og:url"' in head, f"{url}: missing og:url"
        assert 'property="og:image"' in head, f"{url}: missing og:image"

