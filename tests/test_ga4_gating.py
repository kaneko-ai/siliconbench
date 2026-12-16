"""GA4 (gtag.js) is emitted only when PUBLIC_GA_ID is set at build time."""
import os
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
GA_MARKERS = re.compile(r"googletagmanager\.com|gtag\(|\bG-[A-Z0-9]{6,}\b")


def _build(tmp_path, ga_id):
    out = tmp_path / "dist"
    env = {k: v for k, v in os.environ.items() if k != "PUBLIC_GA_ID"}
    if ga_id is not None:
        env["PUBLIC_GA_ID"] = ga_id
    subprocess.run(
        ["npx", "astro", "build", "--outDir", str(out)],
        cwd=ROOT, env=env, check=True, capture_output=True, timeout=300,
    )
    pages = [p for p in out.rglob("*.html") if "<html" in p.read_text(encoding="utf-8")]
    assert len(pages) >= 160
    return pages


@pytest.mark.parametrize("ga_id", [None, "", "not-an-id", "G-TEST\"><script>"])
def test_no_ga_output_without_valid_id(tmp_path, ga_id):
    for page in _build(tmp_path, ga_id):
        assert not GA_MARKERS.search(page.read_text(encoding="utf-8")), page


def test_ga_output_on_every_page_when_id_set(tmp_path):
    ga_id = "G-TESTID1234"
    for page in _build(tmp_path, ga_id):
        html = page.read_text(encoding="utf-8")
        assert html.count(f"https://www.googletagmanager.com/gtag/js?id={ga_id}") == 1, page
        assert "gtag('config', gaId)" in html and f'"{ga_id}"' in html, page
        head = html.split("</head>", 1)[0]
        assert "googletagmanager.com/gtag/js" in head, page
