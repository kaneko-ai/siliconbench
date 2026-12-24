"""SSOT invariants for affiliates.json / evidence.json / croPages.json (docs/cro_playbook.md)."""

import json
import re
import subprocess
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

import pytest

ROOT = Path(__file__).resolve().parents[1]
AFFILIATES = json.loads((ROOT / "src/data/affiliates.json").read_text(encoding="utf-8"))
EVIDENCE = json.loads((ROOT / "src/data/evidence.json").read_text(encoding="utf-8"))
CRO = json.loads((ROOT / "src/data/croPages.json").read_text(encoding="utf-8"))["pages"]

REL = "nofollow sponsored noopener"
MOSHIMO = {
    "moshimo-amazon": {"a_id": "5931195", "promotion_id": "170", "pc_id": "185", "pl_id": "4062", "shop_site_id": "702363"},
    "moshimo-rakuten": {"a_id": "5931194", "promotion_id": "54", "pc_id": "54", "pl_id": "616"},
}
MEASURED = {
    "m4-16gb-decode-speed": (16.21, "16.21 tok/s"),
    "m4-16gb-metal-limit": (12.42, "12.42 GiB"),
    "m4-16gb-thermal-warnings": (0, "0/150"),
}
BANNED_OFFERS = ("kagoya", "freee", "money" + "forward", "wiz")
JA_CHARS = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff\uff00-\uffef]")
LIMITS = {"ja": {"micro": 28, "pratfall": 35, "faq": 80}, "en": {"micro": 55, "pratfall": 70, "faq": 160}}

AFF = {k: v for k, v in AFFILIATES.items() if v.get("isAffiliate")}


def test_affiliates_has_18_asp_entries():
    assert len(AFF) == 18
    counts = {}
    for e in AFF.values():
        counts[e["asp"]] = counts.get(e["asp"], 0) + 1
    assert counts == {"moshimo-amazon": 9, "moshimo-rakuten": 4, "a8": 5}


@pytest.mark.parametrize("slug", sorted(AFF))
def test_affiliate_entry_ids_and_required_params(slug):
    e = AFF[slug]
    assert e["rel"] == REL
    assert "noreferrer" not in e["rel"]
    if e.get("a8Slot"):
        # A8 slot: the issued HTML lives in src/lib/a8Slots.js, so the entry itself carries no URL, pixel or a8mat.
        assert e["asp"] == "a8" and e["a8Slot"] == slug
        assert e["url"] == "" and "trackingPixelUrl" not in e and "params" not in e
        return
    for field in ("name", "url", "buttonText", "trackingPixelUrl", "asp", "params"):
        assert e.get(field), f"{slug}: {field} missing"
    q = dict(parse_qsl(urlsplit(e["url"]).query))
    pq = dict(parse_qsl(urlsplit(e["trackingPixelUrl"]).query))
    if e["asp"] in MOSHIMO:
        assert e["params"] == MOSHIMO[e["asp"]]
        assert urlsplit(e["url"]).netloc == "af.moshimo.com"
        assert (q["a_id"], q["p_id"], q["pc_id"], q["pl_id"]) == (
            e["params"]["a_id"], e["params"]["promotion_id"], e["params"]["pc_id"], e["params"]["pl_id"])
        assert q.get("url", "").startswith("https://"), "destination url param required"
        assert urlsplit(e["trackingPixelUrl"]).netloc == "i.moshimo.com"
        assert (pq["a_id"], pq["p_id"], pq["pc_id"], pq["pl_id"]) == (q["a_id"], q["p_id"], q["pc_id"], q["pl_id"])
    else:
        assert e["asp"] == "a8"
        assert urlsplit(e["url"]).netloc == "px.a8.net"
        assert re.fullmatch(r"[0-9A-Z]+\+[0-9A-Z]+\+[0-9A-Z]+\+[0-9A-Z]+", e["params"]["a8mat"])
        assert urlsplit(e["url"]).query == "a8mat=" + e["params"]["a8mat"]
        assert urlsplit(e["trackingPixelUrl"]).query == "a8mat=" + e["params"]["a8mat"]
        assert re.fullmatch(r"www\d+\.a8\.net", urlsplit(e["trackingPixelUrl"]).netloc)


def test_non_affiliate_entries_carry_no_asp_fields():
    for slug, e in AFFILIATES.items():
        if not e.get("isAffiliate"):
            assert e.get("asp") is None and "rel" not in e and "trackingPixelUrl" not in e, slug


def test_no_fixed_price_or_stock_for_amazon_rakuten():
    price = re.compile(r"[¥￥]\s?\d|\d[\d,]*\s?円|在庫(あり|わずか|切れ)|in stock", re.I)
    for slug, e in AFF.items():
        if e["asp"] in MOSHIMO:
            assert not price.search(e["name"] + e["buttonText"]), slug


def test_evidence_enum_is_mandatory():
    assert EVIDENCE["evidenceTypes"] == ["measured", "spec_estimated"]
    for rid, r in EVIDENCE["records"].items():
        assert r.get("evidence_type") in ("measured", "spec_estimated"), rid
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", r["confirmedAt"]), rid
        assert r["label"]["ja"] and r["label"]["en"], rid
        assert not JA_CHARS.search(r["label"]["en"]), rid
        assert isinstance(r["value"], (int, float)), rid


def test_only_m4_16gb_baseline_is_measured():
    measured = {rid: r for rid, r in EVIDENCE["records"].items() if r["evidence_type"] == "measured"}
    assert set(measured) == set(MEASURED)
    for rid, (value, display) in MEASURED.items():
        r = measured[rid]
        assert r["device"] == EVIDENCE["measuredDevice"] == "m4-mac-mini-16gb"
        assert (r["value"], r["display"]) == (value, display)
        assert r.get("reproduce"), f"{rid}: reproduction command required"


def test_estimates_never_quote_as_measured():
    for rid, r in EVIDENCE["records"].items():
        if r["evidence_type"] == "spec_estimated":
            assert "device" not in r and "reproduce" not in r, rid
            assert r.get("formula"), rid
            text = r["label"]["ja"] + r["label"]["en"] + r["formula"]
            assert not re.search(r"実測|\bmeasured\b", text, re.I), rid


def test_vps_reference_prices_match_calculator_module():
    out = subprocess.run(
        ["node", "--input-type=module", "-e",
         "import {VPS_PROVIDERS as p} from './src/lib/vpsTco.js';"
         "console.log(JSON.stringify(Object.fromEntries(p.map(x=>[x.slug,x.monthlyJpy['4gb']]))))"],
        cwd=ROOT, capture_output=True, text=True, check=True)
    prices = json.loads(out.stdout)
    for slug, provider in (("ablenet-vps", "ablenet-vps"), ("xserver-vps", "xserver-vps-cloud"), ("sakura-vps", "sakura-vps")):
        assert EVIDENCE["records"][f"vps-4gb-monthly-{slug}"]["value"] == prices[provider]


def test_cro_covers_ten_pages_including_required():
    assert len(CRO) == 10
    for required in (
        "/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/",
        "/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/",
        "/articles/japan-vps-5-providers-comparison-bot-llm/",
    ):
        assert required in CRO


@pytest.mark.parametrize("path", sorted(CRO))
def test_cro_page_follows_playbook(path):
    p = CRO[path]
    lang = p["lang"]
    assert lang == ("en" if path.startswith("/en/") else "ja")
    lim = LIMITS[lang]

    # Single-CTA rule
    offers = [p.get(k) for k in ("primary", "support", "outline", "text") if p.get(k)]
    for slug in offers:
        assert slug in AFF, slug
        assert not any(b in slug for b in BANNED_OFFERS), slug
    if p["kind"] == "hardware":
        assert AFF[p["primary"]]["asp"] == "moshimo-amazon"
        assert AFF[p["support"]]["asp"] == "moshimo-rakuten"
        assert "outline" not in p and "text" not in p
        assert p["microcopy"] in ("最新価格・在庫は公式商品ページで確認", "Check the latest price and stock on the product page")
    else:
        assert (p["primary"], p["outline"], p["text"]) == ("ablenet-vps", "xserver-vps-cloud", "sakura-vps")

    # Microcopy / pratfall / FAQ limits
    assert len(p["cta"]) <= lim["micro"] and len(p["microcopy"]) <= lim["micro"]
    assert 1 <= len(p["pratfall"]) <= 2
    assert all(len(x) <= lim["pratfall"] for x in p["pratfall"])
    assert 1 <= len(p["faqs"]) <= 3
    assert all(len(f["a"]) <= lim["faq"] for f in p["faqs"])
    assert len({f["q"] for f in p["faqs"]}) == len(p["faqs"])

    # Evidence + gauge reference evidence.json only
    for rid in p["evidence"] + p["gauge"]["rows"]:
        assert rid in EVIDENCE["records"], rid
    assert p["gauge"]["winner"] in p["gauge"]["rows"]
    values = [EVIDENCE["records"][r]["value"] for r in p["gauge"]["rows"]]
    best = min(values) if p["gauge"].get("lowerIsBetter") else max(values)
    assert EVIDENCE["records"][p["gauge"]["winner"]]["value"] == best

    # Center-stage table: 3 tiers, 4 cells per row
    assert len(p["table"]["cols"]) == 3 and len(p["table"]["names"]) == 3
    assert all(len(r) == 4 for r in p["table"]["rows"])

    blob = json.dumps(p, ensure_ascii=False)
    if lang == "en":
        assert not JA_CHARS.search(blob), "Japanese text on an English page"
    assert not re.search(r"5\.0\s?★|★{5}", blob)
    if p["kind"] == "hardware":
        assert not re.search(r"[¥￥$]\s?\d|\d[\d,]*\s?円", blob), "fixed price on an Amazon/Rakuten page"


def test_accent_color_is_only_used_by_cta_rules():
    css = (ROOT / "src/styles/global.css").read_text(encoding="utf-8")
    for color in ("#C2410C", "#9A3412", "#F97316"):
        hits = [l for l in css.splitlines() if color.lower() in l.lower()]
        assert len(hits) == 1 and hits[0].strip().startswith("--cro-accent"), color
    for m in re.finditer(r"([^{}]+)\{([^{}]*var\(--cro-accent[^{}]*)\}", css):
        for sel in m.group(1).split(","):
            assert ".cro-cta" in sel, f"accent used outside CTA: {sel.strip()}"
    for f in (ROOT / "src").rglob("*.astro"):
        text = f.read_text(encoding="utf-8").lower()
        assert not any(c in text for c in ("#c2410c", "#9a3412", "#f97316", "--cro-accent")), f


def test_gauge_percent_formula():
    out = subprocess.run(
        ["node", "--input-type=module", "-e",
         "import {gaugePercent as g} from './src/lib/croGauge.js';"
         "console.log(JSON.stringify([g(40,40),g(10,40),g(5,40),g(12.42,24),g(-1,40),g(80,40),g(1,0),g(NaN,40),g(1,Infinity)]))"],
        cwd=ROOT, capture_output=True, text=True, check=True)
    assert json.loads(out.stdout) == [100, 25, 13, 52, 0, 100, 0, 0, 0]
