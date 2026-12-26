"""Regression tests for Wave 3 Commit 1: 161p x 375px/1280px Playwright pixel audit & KNOWN_GAPS.md."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORT_PATH = ROOT / "audit" / "pixel-161p-report.json"
KNOWN_GAPS_PATH = ROOT / "KNOWN_GAPS.md"


def test_pixel_161p_report_completeness_and_quarantine() -> None:
    assert REPORT_PATH.is_file(), "audit/pixel-161p-report.json missing"
    raw = REPORT_PATH.read_text(encoding="utf-8")
    # OPSEC: zero local OS absolute paths
    assert ("/" + "Users/") not in raw
    assert ("/" + "home/") not in raw
    assert ("\\" + "Users\\") not in raw

    data = json.loads(raw)
    assert data["batch_size"] == 25
    assert data["batch_count"] == 7
    assert data["viewports"] == ["375x812", "1280x800"]

    nq = data["network_quarantine"]
    assert nq["route_abort_enabled"] is True
    assert nq["external_live_requests"] == 0
    assert nq["cta_real_clicks"] == 0

    s = data["summary"]
    assert s["totalPages"] == 161
    assert s["totalRuns"] == 322
    assert s["external_live_requests"] == 0
    assert s["cta_real_clicks"] == 0
    assert s["passedRuns"] == 322
    assert s["failedRuns"] == 0

    t = s["totals"]
    assert t["overflowPages"] == 0
    assert t["clsFailPages"] == 0
    assert t["maxCls"] <= 0.01
    assert t["tapViolationItems"] == 0
    assert t["fontSizeViolationItems"] == 0
    assert t["contrastViolationItems"] == 0
    assert t["fvCtaFailPages"] == 0
    assert t["consoleErrorPages"] == 0
    assert t["httpErrorPages"] == 0

    for vp in ("375x812", "1280x800"):
        v = s["byViewport"][vp]
        assert v["runs"] == 161
        assert v["passedRuns"] == 161
        assert v["fvCtaTotalNonPolicy"] == 158
        assert v["fvCtaReachable"] == 158
        assert v["fvCtaReachabilityPct"] == 100.0

    # Verify before_round1 comparison exists and improved violations to 0
    assert "before_round1" in data
    assert data["before_round1"]["summary"]["totals"]["fontSizeViolationItems"] > 0
    assert data["before_round1"]["summary"]["totals"]["contrastViolationItems"] > 0

    # Verify all batches respect <= 25 pages per batch
    assert len(data["batches"]) == 14  # 7 batches x 2 viewports
    for b in data["batches"]:
        assert 1 <= b["pages"] <= 25
        assert b["failed"] == 0


def test_known_gaps_md_present_and_opsec_clean() -> None:
    assert KNOWN_GAPS_PATH.is_file(), "KNOWN_GAPS.md missing"
    text = KNOWN_GAPS_PATH.read_text(encoding="utf-8")
    assert ("/" + "Users/") not in text
    assert ("/" + "home/") not in text
    assert ("\\" + "Users\\") not in text
    assert "/about/" in text and "/privacy/" in text and "/en/privacy/" in text
    assert "158/158" in text
    assert re.search(r"a8-slot-code", text) is not None
