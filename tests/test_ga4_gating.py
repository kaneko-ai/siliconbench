"""GA4 (host-gated gtag.js) + lightweight behavioral telemetry (<2KB gzipped) tests."""
import gzip
import os
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_GA_ID = "G-CFVEXTXQFZ"
GA_MARKERS = re.compile(r"googletagmanager\.com|gtag\(|G-TESTID1234")
TELEMETRY_EVENTS = (
    "section_dwell",
    "sim_start",
    "sim_complete",
    "outbound_affiliate_click",
    "scroll_depth",
)


def _build(tmp_path, ga_id, clarity_id=None):
    out = tmp_path / "dist"
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("PUBLIC_GA_ID", "PUBLIC_CLARITY_ID")
    }
    if ga_id is not None:
        env["PUBLIC_GA_ID"] = ga_id
    if clarity_id is not None:
        env["PUBLIC_CLARITY_ID"] = clarity_id
    subprocess.run(
        ["npx", "astro", "build", "--outDir", str(out)],
        cwd=ROOT,
        env=env,
        check=True,
        capture_output=True,
        timeout=300,
    )
    pages = [p for p in out.rglob("*.html") if "<html" in p.read_text(encoding="utf-8")]
    assert len(pages) >= 160
    return pages


def test_telemetry_script_is_under_2kb_gzipped_and_safe():
    proc = subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            "import { buildTelemetryInlineScript } from './src/lib/telemetry.js';"
            "console.log(buildTelemetryInlineScript({ ga4Id: 'G-CFVEXTXQFZ', clarityProjectId: '', prodHostname: 'siliconbench.kanekiti1125.workers.dev' }));",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    script = proc.stdout.strip()
    gz_len = len(gzip.compress(script.encode("utf-8")))
    assert gz_len < 2048, f"Telemetry script gzipped size {gz_len} >= 2048"
    for evt in TELEMETRY_EVENTS:
        assert evt in script, f"Missing telemetry event: {evt}"
    assert "https://www.googletagmanager.com/gtag/js?id=G-CFVEXTXQFZ" in script
    assert "clarity.ms" not in script
    assert not re.search(r"innerHTML|pushState|insertAdjacentHTML|localStorage|sessionStorage", script)


def test_telemetry_script_with_ga4_and_clarity_is_under_2kb_and_rejects_invalid_ids():
    proc = subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            "import { buildTelemetryInlineScript, resolveClarityId } from './src/lib/telemetry.js';"
            "const out = {"
            "  valid: buildTelemetryInlineScript({ ga4Id: 'G-CFVEXTXQFZ', clarityProjectId: 'p1a2b3c4d5', prodHostname: 'siliconbench.kanekiti1125.workers.dev' }),"
            "  invalid: ['', 'off', 'false', '0', 'none', 'null', 'undefined', 'disabled', 'ab', 'abc\"><script>'].map((v) => ({ v, r: resolveClarityId(v), s: buildTelemetryInlineScript({ ga4Id: 'G-CFVEXTXQFZ', clarityProjectId: v }) }))"
            "};"
            "console.log(JSON.stringify(out));",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    import json

    data = json.loads(proc.stdout)
    script = data["valid"]
    gz_len = len(gzip.compress(script.encode("utf-8")))
    assert gz_len < 2048, f"GA4+Clarity telemetry script gzipped size {gz_len} >= 2048"
    assert "if(isProd){" in script
    assert "https://www.clarity.ms/tag/p1a2b3c4d5" in script
    assert "data-clarity-mask" in script
    assert "DOMContentLoaded" in script
    assert "focusin" in script
    assert not re.search(r"innerHTML|pushState|insertAdjacentHTML|localStorage|sessionStorage", script)
    for item in data["invalid"]:
        assert item["r"] == "", f"Expected empty resolved Clarity ID for {item['v']!r}, got {item['r']!r}"
        assert "clarity.ms" not in item["s"], f"Unexpected clarity.ms for {item['v']!r}"
        assert "win.clarity" not in item["s"], f"Unexpected win.clarity for {item['v']!r}"


def test_default_build_emits_production_ga4_and_telemetry_without_clarity(tmp_path):
    for page in _build(tmp_path, None, None):
        html = page.read_text(encoding="utf-8")
        head = html.split("</head>", 1)[0]
        assert f"https://www.googletagmanager.com/gtag/js?id={DEFAULT_GA_ID}" in head, page
        assert f'"{DEFAULT_GA_ID}"' in head, page
        assert "clarity.ms" not in head, page
        assert "win.clarity" not in head, page
        for evt in TELEMETRY_EVENTS:
            assert evt in head, f"{page}: missing {evt}"


@pytest.mark.parametrize("ga_id", ["", "off", "not-an-id", 'G-TEST"><script>'])
def test_no_ga_output_when_explicitly_disabled_or_invalid(tmp_path, ga_id):
    for page in _build(tmp_path, ga_id):
        html = page.read_text(encoding="utf-8")
        head = html.split("</head>", 1)[0]
        assert not GA_MARKERS.search(head), page
        assert DEFAULT_GA_ID not in head, page


def test_ga_output_on_every_page_when_custom_id_set(tmp_path):
    ga_id = "G-TESTID1234"
    for page in _build(tmp_path, ga_id):
        html = page.read_text(encoding="utf-8")
        head = html.split("</head>", 1)[0]
        assert head.count(f"https://www.googletagmanager.com/gtag/js?id={ga_id}") == 1, page
        assert f'"{ga_id}"' in head, page
        assert "googletagmanager.com/gtag/js" in head, page


def test_clarity_output_on_every_page_when_valid_id_set(tmp_path):
    clarity_id = "p1a2b3c4d5"
    for page in _build(tmp_path, None, clarity_id):
        html = page.read_text(encoding="utf-8")
        head = html.split("</head>", 1)[0]
        assert head.count(f"https://www.clarity.ms/tag/{clarity_id}") == 1, page
        assert "data-clarity-mask" in head, page
        assert "if(isProd){" in head, page


@pytest.mark.parametrize("clarity_id", ["", "off", "false", "ab", 'abc"><script>'])
def test_no_clarity_output_when_disabled_or_invalid(tmp_path, clarity_id):
    for page in _build(tmp_path, None, clarity_id):
        html = page.read_text(encoding="utf-8")
        head = html.split("</head>", 1)[0]
        assert "clarity.ms" not in head, page
        assert "win.clarity" not in head, page
