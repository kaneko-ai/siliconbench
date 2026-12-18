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


def _build(tmp_path, ga_id):
    out = tmp_path / "dist"
    env = {k: v for k, v in os.environ.items() if k != "PUBLIC_GA_ID"}
    if ga_id is not None:
        env["PUBLIC_GA_ID"] = ga_id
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


def test_default_build_emits_production_ga4_and_telemetry(tmp_path):
    for page in _build(tmp_path, None):
        html = page.read_text(encoding="utf-8")
        head = html.split("</head>", 1)[0]
        assert f"https://www.googletagmanager.com/gtag/js?id={DEFAULT_GA_ID}" in head, page
        assert f'"{DEFAULT_GA_ID}"' in head, page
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
