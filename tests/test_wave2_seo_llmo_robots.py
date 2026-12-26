"""Regression tests for Wave 2 SEO/LLMO strict thresholds, EN 57-59 char titles, and robots.txt crawler access."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
sys.path.insert(0, str(ROOT / "scripts"))
import seo_audit  # noqa: E402

MAJOR_SEARCH_AND_AI_BOTS = (
    "Googlebot",
    "Bingbot",
    "Applebot",
    "Applebot-Extended",
    "OAI-SearchBot",
    "ChatGPT-User",
    "GPTBot",
    "Claude-SearchBot",
    "Claude-User",
    "ClaudeBot",
    "PerplexityBot",
    "Perplexity-User",
    "Google-Extended",
    "DuckAssistBot",
    "Amazonbot",
)

KEY_ALLOWED_PATHS = (
    "/",
    "/data/",
    "/data/siliconbench-measured-v1.json",
    "/llms.txt",
    "/compatibility/",
    "/en/compatibility/",
    "/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/",
    "/en/tools/apple-silicon-llm-calculator/",
    "/sitemap-index.xml",
)


def _parse_robots_groups(robots_text: str) -> dict[str, list[tuple[str, str]]]:
    groups: dict[str, list[tuple[str, str]]] = {}
    current_agents: list[str] = []
    saw_rule = False
    for raw_line in robots_text.splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        key, val = line.split(":", 1)
        k = key.strip().lower()
        v = val.strip()
        if k == "user-agent":
            if saw_rule:
                current_agents = []
                saw_rule = False
            ua = v.lower()
            current_agents.append(ua)
            groups.setdefault(ua, [])
        elif k in ("allow", "disallow") and current_agents:
            saw_rule = True
            for ua in current_agents:
                groups.setdefault(ua, []).append((k, v))
    return groups


def _robots_match_len(pattern: str, path: str) -> int:
    if not pattern:
        return -1
    anchored_end = pattern.endswith("$")
    core = pattern[:-1] if anchored_end else pattern
    rx_parts = [re.escape(part) for part in core.split("*")]
    rx = "^" + ".*".join(rx_parts) + ("$" if anchored_end else "")
    if re.match(rx, path):
        return len(core.replace("*", ""))
    return -1


def _is_allowed_rfc9309(robots_text: str, user_agent: str, path: str) -> bool:
    groups = _parse_robots_groups(robots_text)
    ua_low = user_agent.lower()
    matched_rules: list[tuple[str, str]] = []
    best_ua_len = -1
    for group_ua, rules in groups.items():
        if group_ua != "*" and group_ua in ua_low and len(group_ua) > best_ua_len:
            best_ua_len = len(group_ua)
            matched_rules = rules
    if not matched_rules:
        matched_rules = groups.get("*", [])

    best_len = -1
    best_allow = True
    for directive, pattern in matched_rules:
        mlen = _robots_match_len(pattern, path)
        if mlen < 0:
            continue
        if mlen > best_len or (mlen == best_len and directive == "allow"):
            best_len = mlen
            best_allow = directive == "allow"
    return best_allow


def test_robots_txt_allows_major_search_and_ai_crawlers_and_blocks_go() -> None:
    for robots_path in (ROOT / "public" / "robots.txt", DIST / "robots.txt"):
        assert robots_path.is_file(), f"missing {robots_path}"
        text = robots_path.read_text(encoding="utf-8")
        for bot in MAJOR_SEARCH_AND_AI_BOTS:
            for url_path in KEY_ALLOWED_PATHS:
                assert _is_allowed_rfc9309(text, bot, url_path), (
                    f"{robots_path.name} accidentally blocks {bot} on {url_path}"
                )
            assert not _is_allowed_rfc9309(text, bot, "/go/xserver-vps-cloud"), (
                f"{robots_path.name} must disallow /go/ for {bot}"
            )

    # Negative check: parser MUST catch accidental Disallow: / blocks for search/AI bots.
    broken_robots = "User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /\nDisallow: /go/\n"
    assert not _is_allowed_rfc9309(broken_robots, "GPTBot", "/data/")
    assert _is_allowed_rfc9309(broken_robots, "Googlebot", "/data/")


class _HeadTitleParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_head = False
        self.svg_depth = 0
        self.in_title = False
        self.parts: list[str] = []
        self.title = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "head":
            self.in_head = True
        elif t == "svg":
            self.svg_depth += 1
        elif t == "title" and self.in_head and self.svg_depth == 0:
            self.in_title = True
            self.parts = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "head":
            self.in_head = False
        elif t == "svg" and self.svg_depth > 0:
            self.svg_depth -= 1
        elif t == "title" and self.in_title:
            self.title = "".join(self.parts).strip()
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.parts.append(data)


def test_wave2_strict_title_and_llmo_jaccard_and_en_57_59_lengths(tmp_path: Path) -> None:
    report_path = tmp_path / "seo_llmo_wave2.json"
    proc = subprocess.run(
        ["node", str(ROOT / "scripts" / "audit-seo-llmo.mjs"), "--dist", str(DIST), "--json-out", str(report_path)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    report = json.loads(report_path.read_text(encoding="utf-8"))
    assert report["status"] == "PASS"
    assert report["maxTitle2gramJaccard"] < 0.50, report["maxTitle2gramJaccard"]
    assert report["maxLlmo3gramJaccard"] <= 0.15, report["maxLlmo3gramJaccard"]

    # Verify tightened seo_audit.py threshold (0.50) produces 0 cannibalization warnings.
    assert seo_audit.TITLE_CANNIBALIZATION_WARN_THRESHOLD == 0.50
    facts_path = tmp_path / "seo_facts_wave2.json"
    p_seo = subprocess.run(
        ["python3", str(ROOT / "scripts" / "seo_audit.py"), "--dist", str(DIST), "--facts-out", str(facts_path)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert p_seo.returncode == 0, p_seo.stdout + "\n" + p_seo.stderr
    facts = json.loads(facts_path.read_text(encoding="utf-8"))
    assert facts["summary"]["cannibalization_warning_count"] == 0, facts["cannibalization_warnings"]

    # Verify all 18 EN static content pages (excluding /en/privacy/ and 56 /en/compatibility/<slug>/) fit [57, 59] chars.
    checked_en = 0
    for hp in sorted((DIST / "en").rglob("index.html")):
        rel = hp.relative_to(DIST).as_posix()
        if rel == "en/privacy/index.html":
            continue
        if rel.startswith("en/compatibility/") and rel != "en/compatibility/index.html":
            continue
        parser = _HeadTitleParser()
        parser.feed(hp.read_text(encoding="utf-8"))
        parser.close()
        assert 57 <= len(parser.title) <= 59, f"{rel}: len={len(parser.title)} -> {parser.title!r}"
        checked_en += 1
    assert checked_en == 18, f"Expected 18 EN static content pages, got {checked_en}"
