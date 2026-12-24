"""CRO-01 compact first CTA: SSOT rules for compactCta.json and placement in the built pages."""

import json
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
AFFILIATES = json.loads((ROOT / "src/data/affiliates.json").read_text(encoding="utf-8"))
CONFIG = json.loads((ROOT / "src/data/compactCta.json").read_text(encoding="utf-8"))
PAGES = CONFIG["pages"]
CSS = (ROOT / "src/styles/global.css").read_text(encoding="utf-8")

EXPECTED_KINDS = {
    "/articles/ai-bot-crawler-traffic-vps-cloudflare-defense-guide/": "vps",
    "/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/": "vps",
    "/articles/selfhosted-git-low-latency-cli-iac-guide/": "vps",
    "/articles/quixiai-nvdriver-rust-nvidia-vs-apple-silicon-llm-guide/": "mac",
    "/articles/m4-mac-mini-16gb-hybrid-llm-guide/": "mac",
    "/articles/m4-mac-mini-24x7-always-on-power-launchd-guide/": "mac",
    "/articles/ai-agent-cache-billing-sandbox-guide/": "tool",
    "/articles/rtk-rust-token-killer-m4-benchmark-guide/": "tool",
    "/articles/m4-mac-mini-16gb-autonomous-agent-troubleshooting-hub/": "tool",
    "/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/": "tool",
}
ALLOWED_ASP = {"vps": {"a8"}, "mac": {"moshimo-amazon", "moshimo-rakuten"}}
BANNED = ("最安", "確実", "絶対", "必ず", "No.1", "100%")
REL_MIN, REL_MAX = 0.20, 0.35
CTA_CLASSES = {"compact-cta-btn", "affiliate-btn", "cro-cta", "cro-outline-btn"}
SKIPPED = {"nav", "footer", "script", "style", "template", "noscript"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class MainScanner(HTMLParser):
    """Text offsets inside <main> (nav/footer/script/style excluded) and the CTA links found there."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_main = False
        self.skip = 0
        self.chars = 0
        self.ctas = []
        self.compact = []
        self.pr_badges = []
        self.top_pr_badge = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = set((a.get("class") or "").split())
        if tag == "main":
            self.in_main = True
            return
        if not self.in_main:
            # The page-top PR bar is rendered above <main> on every page (same position as the home page).
            if "site-pr-badge" in classes and not self.chars:
                self.top_pr_badge = True
            return
        if tag in SKIPPED:
            self.skip += 1
        if self.skip or tag in VOID:
            return
        if "site-pr-badge" in classes:
            self.pr_badges.append(self.chars)
        if tag == "a" and (classes & CTA_CLASSES or "data-sb-slug" in a or "sponsored" in (a.get("rel") or "").split()):
            self.ctas.append((self.chars, a, classes))
            if "compact-cta-btn" in classes:
                self.compact.append((self.chars, a))

    def handle_endtag(self, tag):
        if tag == "main":
            self.in_main = False
        elif self.in_main and tag in SKIPPED and self.skip:
            self.skip -= 1

    def handle_data(self, data):
        if self.in_main and not self.skip:
            self.chars += len(re.sub(r"\s+", "", data))


@pytest.fixture(scope="module")
def dist():
    subprocess.run(["npm", "run", "build"], cwd=ROOT, check=True, capture_output=True)
    return ROOT / "dist"


def scan(dist, path):
    scanner = MainScanner()
    scanner.feed((dist / path.strip("/") / "index.html").read_text(encoding="utf-8"))
    return scanner


def test_mapping_covers_the_ten_target_articles():
    assert {p: c["kind"] for p, c in PAGES.items()} == EXPECTED_KINDS


@pytest.mark.parametrize("path", sorted(EXPECTED_KINDS))
def test_copy_rules(path):
    cfg = PAGES[path]
    assert 1 <= len(cfg["button"]) <= 12
    assert 1 <= len(cfg["lead"]) <= 40
    for word in BANNED:
        assert word not in cfg["lead"] + cfg["button"], f"{path}: banned wording {word}"


def test_copy_is_unique_per_article():
    assert len({c["lead"] for c in PAGES.values()}) == len(PAGES)
    assert len({c["button"] for c in PAGES.values()}) >= len(PAGES) - 1


@pytest.mark.parametrize("path", sorted(EXPECTED_KINDS))
def test_targets_exist_in_repo(path):
    cfg = PAGES[path]
    if cfg["kind"] == "tool":
        assert "offer" not in cfg
        tool = cfg["tool"]
        assert re.fullmatch(r"/tools/[a-z0-9-]+/", tool)
        assert (ROOT / "src/pages" / f"{tool.strip('/')}.astro").is_file()
    else:
        assert "tool" not in cfg
        entry = AFFILIATES[cfg["offer"]]
        assert entry["isAffiliate"] is True
        assert entry["asp"] in ALLOWED_ASP[cfg["kind"]]


def test_button_css_contract():
    block = re.search(r"\.compact-cta-btn \{([^}]*)\}", CSS).group(1)
    assert "height: 44px" in block
    assert "white-space: nowrap" in block


@pytest.mark.parametrize("path", sorted(EXPECTED_KINDS))
def test_first_cta_position_and_disclosure(dist, path):
    cfg = PAGES[path]
    s = scan(dist, path)
    assert len(s.compact) == 1
    pos, attrs = s.compact[0]
    assert s.ctas[0][0] == pos, "compact CTA must be the first CTA in <main>"
    first_cta_rel_pos = pos / s.chars
    assert REL_MIN <= first_cta_rel_pos <= REL_MAX, f"{path}: first_cta_rel_pos={first_cta_rel_pos:.4f}"
    assert s.top_pr_badge, "page-top PR disclosure missing"
    if cfg["kind"] == "tool":
        assert attrs["href"] == cfg["tool"]
        assert "rel" not in attrs
    else:
        entry = AFFILIATES[cfg["offer"]]
        assert attrs["href"] == entry["url"]
        assert {"sponsored", "nofollow"} <= set(attrs["rel"].split())
        assert attrs["data-sb-slug"] == cfg["offer"]
        lead_len = len(re.sub(r"\s+", "", cfg["lead"]))
        assert pos - lead_len - len("PR") in s.pr_badges, "PR badge must sit directly before the sponsored CTA"


def test_only_mapped_pages_get_a_compact_cta(dist):
    built = {
        "/" + str(p.parent.relative_to(dist)).replace("\\", "/") + "/"
        for p in dist.rglob("index.html")
        if 'class="compact-cta"' in p.read_text(encoding="utf-8")
    }
    assert built == set(PAGES)
