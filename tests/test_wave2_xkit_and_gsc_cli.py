"""Pytest bridge executing Node unit tests for Wave 2 X-kit linter and GSC/Bing/GA4 diagnosis CLI."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_lint_x_drafts_node_suite() -> None:
    proc = subprocess.run(
        ["node", "--test", str(ROOT / "tests" / "lint_x_drafts.test.mjs")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert "# fail 0" in proc.stdout


def test_diagnose_gsc_0click_node_suite_has_15_plus_passing_tests() -> None:
    proc = subprocess.run(
        ["node", "--test", str(ROOT / "tests" / "diagnose_gsc_0click.test.mjs")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    m_pass = re.search(r"# pass\s+(\d+)", proc.stdout)
    assert m_pass is not None, proc.stdout
    assert int(m_pass.group(1)) >= 15, f"Expected >= 15 passing tests, got {m_pass.group(1)}"
    assert "# fail 0" in proc.stdout
    assert "# skipped 0" in proc.stdout
