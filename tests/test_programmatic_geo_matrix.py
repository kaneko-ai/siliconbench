"""Tests for SiliconBench programmatic GEO matrix (112+ pages), thin-content guard, and empirical v1 dataset."""

from __future__ import annotations

import csv
import hashlib
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
sys.path.insert(0, str(ROOT / "scripts"))

import build_measured_dataset  # noqa: E402
import seo_audit  # noqa: E402

LD_PATTERN = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.DOTALL)


def _extract_jsonld(html: str) -> list[dict]:
    items: list[dict] = []
    for block in LD_PATTERN.findall(html):
        parsed = json.loads(block)
        if isinstance(parsed, list):
            items.extend(parsed)
        elif isinstance(parsed, dict):
            items.append(parsed)
    return items


def _strip_main_body_text(html: str) -> str:
    m = re.search(r"<main\b[^>]*>(.*?)</main>", html, re.S)
    body = m.group(1) if m else html
    body = re.sub(r"<script.*?</script>", "", body, flags=re.S)
    body = re.sub(r"<style.*?</style>", "", body, flags=re.S)
    body = re.sub(r"<[^>]+>", " ", body)
    return re.sub(r"\s+", " ", body).strip()


def test_total_site_and_programmatic_page_counts_and_sitemap() -> None:
    """サイト全体156ページ以上・日英プログラマティック詳細112ページ以上が生成されサイトマップへ全収載されること。"""
    all_html = sorted(DIST.rglob("index.html"))
    assert len(all_html) >= 140, f"全体ページ数が 140 未満: {len(all_html)}"
    assert len(all_html) == 160, f"期待ページ数(160)と不一致: {len(all_html)}"

    ja_compat = sorted((DIST / "compatibility").glob("*/index.html"))
    en_compat = sorted((DIST / "en" / "compatibility").glob("*/index.html"))
    assert len(ja_compat) == 56
    assert len(en_compat) == 56
    assert len(ja_compat) + len(en_compat) >= 100

    sitemap_locs: set[str] = set()
    for sm in sorted(DIST.glob("sitemap-*.xml")):
        root = ET.fromstring(sm.read_text(encoding="utf-8"))
        for elem in root.iter():
            if elem.tag.endswith("loc") and elem.text:
                sitemap_locs.add(elem.text.strip())

    for p in ja_compat + en_compat:
        rel_url = "https://siliconbench.kanekiti1125.workers.dev/" + p.parent.relative_to(DIST).as_posix() + "/"
        assert rel_url in sitemap_locs, f"サイトマップ欠落: {rel_url}"


def test_zero_broken_internal_links_across_entire_dist() -> None:
    """全156ページの全内部リンク（/data/*.json/.csv含む）がリンク切れ0件であること。"""
    facts_path = Path("/tmp/siliconbench_seo_facts.json")
    subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "seo_audit.py"), "--dist", str(DIST), "--facts-out", str(facts_path)],
        cwd=str(ROOT),
        check=True,
        capture_output=True,
        text=True,
    )
    facts = json.loads(facts_path.read_text(encoding="utf-8"))
    assert facts["summary"]["broken_internal_link_count"] == 0
    assert facts["internal_links"]["checked_links"] > 500


def test_thin_content_uniqueness_and_verdict_diversity_ja() -> None:
    """JA互換性56ページすべてでtitle・H1・description・本文・FAQが重複せず、4判定クラスすべてが網羅されること。"""
    ja_dirs = sorted((DIST / "compatibility").glob("*/index.html"))
    titles: set[str] = set()
    h1s: set[str] = set()
    descs: set[str] = set()
    body_hashes: set[str] = set()
    faq_signatures: set[str] = set()
    verdicts_seen: set[str] = set()

    for html_path in ja_dirs:
        html = html_path.read_text(encoding="utf-8")
        p = seo_audit.PageAuditParser()
        p.feed(html)
        p.close()

        titles.add(p.titles[0])
        h1s.add(p.h1_texts[0])
        descs.add(p.descriptions[0])

        text = _strip_main_body_text(html)
        assert len(text) >= 1200, f"本文密度不足 ({len(text)} chars): {html_path}"
        body_hashes.add(hashlib.sha256(text.encode("utf-8")).hexdigest())

        items = _extract_jsonld(html)
        faq = next(x for x in items if x.get("@type") == "FAQPage")
        assert len(faq["mainEntity"]) == 4
        faq_sig = "|".join(q["acceptedAnswer"]["text"] for q in faq["mainEntity"])
        faq_signatures.add(faq_sig)

        for cls_name in ("verdict-comfortable", "verdict-tight", "verdict-swap", "verdict-oom"):
            if cls_name in html:
                verdicts_seen.add(cls_name)

    assert len(titles) == 56
    assert len(h1s) == 56
    assert len(descs) == 56
    assert len(body_hashes) == 56
    assert len(faq_signatures) == 56
    assert verdicts_seen == {"verdict-comfortable", "verdict-tight", "verdict-swap", "verdict-oom"}


def test_thin_content_uniqueness_en() -> None:
    """EN互換性56ページすべてでtitle・H1・description・本文・FAQが重複せず十分な密度を持つこと。"""
    en_dirs = sorted((DIST / "en" / "compatibility").glob("*/index.html"))
    titles: set[str] = set()
    h1s: set[str] = set()
    body_hashes: set[str] = set()
    faq_signatures: set[str] = set()

    for html_path in en_dirs:
        html = html_path.read_text(encoding="utf-8")
        p = seo_audit.PageAuditParser()
        p.feed(html)
        p.close()
        titles.add(p.titles[0])
        h1s.add(p.h1_texts[0])
        text = _strip_main_body_text(html)
        assert len(text) >= 1200, f"EN body too thin: {html_path}"
        body_hashes.add(hashlib.sha256(text.encode("utf-8")).hexdigest())
        items = _extract_jsonld(html)
        faq = next(x for x in items if x.get("@type") == "FAQPage")
        faq_signatures.add("|".join(q["acceptedAnswer"]["text"] for q in faq["mainEntity"]))

    assert len(titles) == 56
    assert len(h1s) == 56
    assert len(body_hashes) == 56
    assert len(faq_signatures) == 56


def test_strict_measured_vs_estimated_separation_on_every_page() -> None:
    """M4 16GB Bonsai のみが実測済み表示を持ち、その他55構成（日英）は推算区別表示を徹底していること。"""
    measured_slug = "m4-16gb-bonsai-25-27b-q2-0-mtp"
    for prefix in ("compatibility", "en/compatibility"):
        for page in sorted((DIST / prefix).glob("*/index.html")):
            slug = page.parent.name
            html = page.read_text(encoding="utf-8")
            if slug == measured_slug:
                assert "badge-measured" in html
                assert "16.21" in html and "12.42" in html and "236" in html
            else:
                assert "badge-estimated" in html, f"{page}: 推算バッジが欠落"
                assert "一次実測済み構成" not in html
                assert "Empirically Measured (M4 16GB Physical Host)" not in html


def test_jsonld_dataset_faq_breadcrumb_on_all_programmatic_and_data_pages() -> None:
    """全116新規ページ（互換112 + ハブ2 + データ2）に Dataset + FAQPage + BreadcrumbList + Organization が揃うこと。"""
    targets = (
        sorted((DIST / "compatibility").glob("*/index.html"))
        + sorted((DIST / "en" / "compatibility").glob("*/index.html"))
        + [
            DIST / "compatibility" / "index.html",
            DIST / "en" / "compatibility" / "index.html",
            DIST / "data" / "index.html",
            DIST / "en" / "data" / "index.html",
        ]
    )
    assert len(targets) == 116
    for html_path in targets:
        items = _extract_jsonld(html_path.read_text(encoding="utf-8"))
        types = {x.get("@type") for x in items}
        assert {"Organization", "Dataset", "FAQPage", "BreadcrumbList"}.issubset(types), (
            f"{html_path}: missing JSON-LD types in {types}"
        )


def test_bidirectional_hreflang_for_all_compatibility_and_data_pages() -> None:
    """互換性56ペア・ハブ・データ公開ページのすべてで日英双方向 hreflang が正しく設定されていること。"""
    pairs = [
        (DIST / "data" / "index.html", DIST / "en" / "data" / "index.html", "/data/", "/en/data/"),
        (
            DIST / "compatibility" / "index.html",
            DIST / "en" / "compatibility" / "index.html",
            "/compatibility/",
            "/en/compatibility/",
        ),
    ]
    for ja_p in sorted((DIST / "compatibility").glob("*/index.html")):
        slug = ja_p.parent.name
        pairs.append((ja_p, DIST / "en" / "compatibility" / slug / "index.html", f"/compatibility/{slug}/", f"/en/compatibility/{slug}/"))

    for ja_file, en_file, ja_path, en_path in pairs:
        ja_html = ja_file.read_text(encoding="utf-8")
        en_html = en_file.read_text(encoding="utf-8")
        assert f'hreflang="en" href="https://siliconbench.kanekiti1125.workers.dev{en_path}"' in ja_html
        assert f'hreflang="ja" href="https://siliconbench.kanekiti1125.workers.dev{ja_path}"' in en_html


def test_no_raw_affiliates_or_forbidden_brand_terms_anywhere_in_156_pages() -> None:
    """全156HTMLおよびJSON/CSVデータに生アフィリエイトURL・禁止ブランド語が0件であること。"""
    for html_path in sorted(DIST.rglob("*.html")):
        raw = html_path.read_text(encoding="utf-8")
        assert 'href="https://px.a8.net' not in raw, f"Raw A8 link in {html_path}"
        assert 'href="https://af.moshimo.com' not in raw, f"Raw Moshimo link in {html_path}"
        assert seo_audit.find_forbidden_terms(raw) == [], f"Forbidden term in {html_path}"


def test_compatibility_engine_monotonicity_and_properties() -> None:
    """Node 上で compatibilityEngine.js の計算不変条件（メモリ余裕単調性・判定整合・56構成）を検証する。"""
    probe = """
import assert from 'node:assert/strict';
import { buildAllCompatibilityEntries, getCompatibilityEntry } from './src/lib/compatibilityEngine.js';

const entries = buildAllCompatibilityEntries();
assert.equal(entries.length, 56);

const slugs = new Set(entries.map((e) => e.slug));
assert.equal(slugs.size, 56);

const measured = getCompatibilityEntry('m4-16gb-bonsai-25-27b-q2-0-mtp');
assert.equal(measured.isMeasuredFull, true);
assert.equal(measured.headlineTokPerSec, 16.21);
assert.equal(measured.hw.metalLimitGb, 12.42);
assert.equal(measured.ctx4k.measuredTokPerSec, 16.14);
assert.equal(measured.ctx8k.measuredTokPerSec, 15.11);

// 70B on M4 16GB must trigger oom_vps and route to VPS /go/ slugs
const oomCase = getCompatibilityEntry('m4-16gb-llama-33-70b-q4-k-m');
assert.equal(oomCase.verdict, 'oom_vps');
assert.ok(oomCase.goKeys.includes('xserver-vps'));
assert.ok(oomCase.alternatives.recommendedUpgradeHwSlug.includes('m4-max'));

// Same model across M4 Max 64GB vs 128GB: higher RAM yields strictly larger headroom
const max64 = getCompatibilityEntry('m4-max-64gb-llama-33-70b-q4-k-m');
const max128 = getCompatibilityEntry('m4-max-128gb-llama-33-70b-q4-k-m');
assert.ok(max128.ctx8k.headroomGb > max64.ctx8k.headroomGb);
const max64Bonsai = getCompatibilityEntry('m4-max-64gb-bonsai-25-27b-q2-0-mtp');
assert.ok(max64Bonsai.headlineTokPerSec > measured.headlineTokPerSec);

// Unmeasured entries must never set isMeasuredFull
const others = entries.filter((e) => e.slug !== 'm4-16gb-bonsai-25-27b-q2-0-mtp');
assert.ok(others.every((e) => e.isMeasuredFull === false));
console.log('COMPAT_ENGINE_OK');
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", probe],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert "COMPAT_ENGINE_OK" in proc.stdout


def test_measured_dataset_json_only_empirical_and_zero_estimates() -> None:
    """public/data/siliconbench-measured-v1.json が一次実測のみを収録し推算値を混ぜていないこと。"""
    json_path = ROOT / "public" / "data" / "siliconbench-measured-v1.json"
    data = json.loads(json_path.read_text(encoding="utf-8"))
    assert data["dataset_id"] == "siliconbench-measured-v1"
    assert data["strict_separation_policy"]["contains_estimates"] is False
    assert data["record_count"] == len(data["records"]) == 13
    for rec in data["records"]:
        assert rec["data_class"] == "empirical_measured"
        assert rec["hardware_id"] == "m4-16gb"


def test_measured_dataset_csv_matches_json_row_for_row() -> None:
    """public/data/siliconbench-measured-v1.csv が JSON の全13レコード・全数値と完全一致すること。"""
    json_data = json.loads((ROOT / "public" / "data" / "siliconbench-measured-v1.json").read_text(encoding="utf-8"))
    with (ROOT / "public" / "data" / "siliconbench-measured-v1.csv").open("r", encoding="utf-8") as fp:
        csv_rows = list(csv.DictReader(fp))
    assert len(csv_rows) == len(json_data["records"])
    for jrow, crow in zip(json_data["records"], csv_rows):
        assert jrow["record_id"] == crow["record_id"]
        assert jrow["metric_name"] == crow["metric_name"]
        assert float(jrow["metric_value"]) == float(crow["metric_value"])
        assert jrow["unit"] == crow["unit"]
        assert crow["data_class"] == "empirical_measured"


def test_build_measured_dataset_check_cli_is_deterministic() -> None:
    """scripts/build_measured_dataset.py --check が終了コード 0 で同期検証を通過すること。"""
    proc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_measured_dataset.py"), "--check"],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert "verified" in proc.stdout


def test_data_spec_pages_and_headers_expose_public_endpoints() -> None:
    """/data/・/en/data/ 仕様ページおよび _headers が JSON/CSV ダウンロードと CORS * を公開していること。"""
    for rel in ("data/index.html", "en/data/index.html"):
        html = (DIST / rel).read_text(encoding="utf-8")
        assert 'href="/data/siliconbench-measured-v1.json"' in html
        assert 'href="/data/siliconbench-measured-v1.csv"' in html
        assert "CC-BY-4.0" in html
        assert (DIST / "data" / "siliconbench-measured-v1.json").is_file()
        assert (DIST / "data" / "siliconbench-measured-v1.csv").is_file()

    headers_text = (DIST / "_headers").read_text(encoding="utf-8")
    assert "/data/*" in headers_text
    assert "Access-Control-Allow-Origin: *" in headers_text


def test_compatibility_internal_cross_links_cover_neighbors_and_calculators() -> None:
    """互換性詳細ページが前後スラッグ・同ハード/同モデル・計算機・/data/ への網羅的リンクを持つこと。"""
    sample = (DIST / "compatibility" / "m4-16gb-bonsai-25-27b-q2-0-mtp" / "index.html").read_text(encoding="utf-8")
    assert 'href="/compatibility/"' in sample
    assert 'href="/data/"' in sample
    assert 'href="/tools/apple-silicon-llm-speed-kv-calculator/"' in sample
    assert 'href="/compatibility/m4-16gb-qwen25-7b-q4-k-m/"' in sample
