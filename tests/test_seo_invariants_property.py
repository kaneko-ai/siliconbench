"""Property tests for SiliconBench Invariant E & FL-04 (brand isolation, hreflang, CSS, old URLs)."""

from __future__ import annotations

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
    """Live built dist/ (20 pages) must pass seo_audit with 0 brand/old-url/hreflang/CSS violations."""
    rc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "seo_audit.py"), "--dist", str(ROOT / "dist")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert rc.returncode == 0, rc.stdout + "\n" + rc.stderr


def test_invariant_e_adversarial_injection_detection():
    """Injecting forbidden brand strings, old URLs, bad hreflang, or undefined CSS must always fail."""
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
