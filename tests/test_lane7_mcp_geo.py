"""Tests for Lane 7: siliconbench-mcp, Entity KG, llms.txt, brief.md, AI citation monitor, and Worker Temporal API."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "scripts" / "ai_citation_monitor"))

import build_llms_txt  # noqa: E402
import monitor  # noqa: E402
import seo_audit  # noqa: E402


def _strip_jsonc_comments(text: str) -> str:
    # 文字列リテラル内の // を誤削除しないようトークン単位で // コメントを除去する
    pattern = re.compile(r'"(?:\\.|[^"\\])*"|//[^\n]*')
    return pattern.sub(lambda m: m.group(0) if m.group(0).startswith('"') else "", text)


def test_node_mcp_worker_and_kg_suite_passes() -> None:
    """Node.js テストスイート (Temporal API / /api/feedback-guide / Entity KG / MCP stdio E2E) が全件 PASS すること。"""
    proc = subprocess.run(
        ["node", "--test", "tests/lane7_mcp_and_worker.test.mjs"],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    assert "fail 0" in proc.stdout


def test_wrangler_jsonc_has_temporal_compatibility_date_and_routes() -> None:
    """wrangler.jsonc の compatibility_date が 2026-12-01 以降かつ /api/feedback-guide と /api/click-event を Worker 優先ルーティングし /go/* を撤廃していること。"""
    raw = (ROOT / "wrangler.jsonc").read_text(encoding="utf-8")
    cfg = json.loads(_strip_jsonc_comments(raw))
    assert cfg["compatibility_date"] >= "2026-12-01"
    run_first = cfg["assets"]["run_worker_first"]
    assert "/go/*" not in run_first
    assert "/api/feedback-guide" in run_first
    assert "/api/click-event" in run_first


def test_wrangler_jsonc_click_metrics_kv_and_previews_safe_config() -> None:
    """wrangler.jsonc が本番 CLICK_METRICS_KV を維持しつつ、PR プレビュー用の previews ブロックをプレースホルダ無しで定義していること。"""
    raw = (ROOT / "wrangler.jsonc").read_text(encoding="utf-8")
    cfg = json.loads(_strip_jsonc_comments(raw))
    kv_list = cfg.get("kv_namespaces", [])
    click_kv = [item for item in kv_list if item.get("binding") == "CLICK_METRICS_KV"]
    assert len(click_kv) == 1
    assert click_kv[0]["id"] == "f188763ec9644803bf516a68a9ada72f"
    assert isinstance(cfg.get("previews"), dict)
    assert "<REPLACE_ME>" not in json.dumps(cfg["previews"])


def test_llms_txt_covers_all_156_sitemap_urls_and_data_endpoints() -> None:
    """public/llms.txt と dist/llms.txt が全160ページ・公開データ・MCPツールを網羅し決定論チェックを通過すること。"""
    proc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "ai_citation_monitor" / "build_llms_txt.py"), "--check"],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr

    llms_public = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
    llms_dist = (DIST / "llms.txt").read_text(encoding="utf-8")
    assert llms_public == llms_dist

    sitemap_urls: list[str] = []
    for sm in sorted(DIST.glob("sitemap-*.xml")):
        if sm.name == "sitemap-index.xml":
            continue
        root = ET.fromstring(sm.read_text(encoding="utf-8"))
        for elem in root.iter():
            if elem.tag.endswith("loc") and elem.text:
                sitemap_urls.append(elem.text.strip())
    assert len(sitemap_urls) == 161
    for url in sitemap_urls:
        assert url in llms_public, f"llms.txt に URL が欠落しています: {url}"

    for ep in build_llms_txt.REQUIRED_PUBLIC_ENDPOINTS:
        assert ep in llms_public
    for tool_name in build_llms_txt.REQUIRED_MCP_TOOLS:
        assert tool_name in llms_public


def test_brief_md_contains_all_empirical_records_entity_ids_and_60day_freeze() -> None:
    """brief.md に全13一次実測 record_id・正規 Entity @id・60日凍結リスト (2026-12-03〜2027-02-01) が揃っていること。"""
    brief_text = (ROOT / "brief.md").read_text(encoding="utf-8")
    measured = json.loads((ROOT / "public" / "data" / "siliconbench-measured-v1.json").read_text(encoding="utf-8"))
    kg = json.loads((ROOT / "public" / "data" / "entity-knowledge-graph.json").read_text(encoding="utf-8"))

    for rec in measured["records"]:
        assert rec["record_id"] in brief_text, f"brief.md に record_id 欠落: {rec['record_id']}"

    for node in kg["@graph"]:
        assert node["@id"] in brief_text, f"brief.md に Entity @id 欠落: {node['@id']}"

    assert "2026-12-03" in brief_text
    assert "2027-02-01" in brief_text
    assert "60日凍結" in brief_text


def test_buying_questions_50_schema_sitemap_validity_and_monitor_modes(tmp_path: Path) -> None:
    """購買質問50問 (日25+英25) の構造・正規パス実在・monitor.py 3モード動作を検証する。"""
    q_path = ROOT / "scripts" / "ai_citation_monitor" / "buying_questions_50.json"
    questions = monitor.load_questions(q_path)
    assert len(questions) == 50
    assert [q["id"] for q in questions] == [f"Q{i:02d}" for i in range(1, 51)]
    assert sum(1 for q in questions if q["lang"] == "ja") == 25
    assert sum(1 for q in questions if q["lang"] == "en") == 25

    sitemap_paths: set[str] = set()
    for sm in sorted(DIST.glob("sitemap-*.xml")):
        if sm.name == "sitemap-index.xml":
            continue
        root = ET.fromstring(sm.read_text(encoding="utf-8"))
        for elem in root.iter():
            if elem.tag.endswith("loc") and elem.text:
                sitemap_paths.add(elem.text.strip().removeprefix(monitor.SITE_ORIGIN))

    valid_tools = set(build_llms_txt.REQUIRED_MCP_TOOLS)
    for q in questions:
        assert q["mcp_tool_hint"] in valid_tools
        assert q["expected_canonical_paths"], f"{q['id']}: expected_canonical_paths が空です"
        for p in q["expected_canonical_paths"]:
            assert p in sitemap_paths, f"{q['id']}: 存在しない正規パス: {p}"

    # Mode 1: local-readiness -> 50/50 (100%)
    out_ready = tmp_path / "readiness.json"
    proc_r = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "ai_citation_monitor" / "monitor.py"),
            "--mode",
            "local-readiness",
            "--out-json",
            str(out_ready),
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_r.returncode == 0, proc_r.stdout + "\n" + proc_r.stderr
    ready_payload = json.loads(out_ready.read_text(encoding="utf-8"))
    assert ready_payload["summary"]["ready_questions"] == 50
    assert ready_payload["summary"]["readiness_rate"] == 1.0

    # Mode 2: evaluate-responses --sample-responses
    out_gap = tmp_path / "gaps.json"
    out_md = tmp_path / "gaps.md"
    proc_g = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "ai_citation_monitor" / "monitor.py"),
            "--mode",
            "evaluate-responses",
            "--sample-responses",
            "--out-json",
            str(out_gap),
            "--out-md",
            str(out_md),
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_g.returncode == 0, proc_g.stdout + "\n" + proc_g.stderr
    gap_payload = json.loads(out_gap.read_text(encoding="utf-8"))
    assert gap_payload["summary"]["total_questions"] == 50
    assert gap_payload["summary"]["gap_count"] == 20
    assert out_md.is_file()

    # Mode 3: export-prompt-pack
    out_pack = tmp_path / "prompts.jsonl"
    proc_p = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "ai_citation_monitor" / "monitor.py"),
            "--mode",
            "export-prompt-pack",
            "--out-json",
            str(out_pack),
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_p.returncode == 0
    assert len(out_pack.read_text(encoding="utf-8").strip().splitlines()) == 50


def test_mcp_server_zero_dependencies_and_skill_doc() -> None:
    """mcp-server がゼロ依存であり、SKILL.md に全3ツールと出典・分離ルールが明記されていること。"""
    pkg = json.loads((ROOT / "mcp-server" / "package.json").read_text(encoding="utf-8"))
    assert pkg.get("dependencies", {}) == {}
    skill_text = (ROOT / "mcp-server" / "SKILL.md").read_text(encoding="utf-8")
    for tool_name in build_llms_txt.REQUIRED_MCP_TOOLS:
        assert tool_name in skill_text
    assert "citations.source_url" in skill_text
    assert "correction-and-benchmark-request.json" in skill_text


def test_lane7_files_have_zero_forbidden_terms_old_urls_or_raw_affiliates() -> None:
    """Lane 7 の全成果物に禁止ワード・旧URL・生アフィリエイトURLが一切含まれないこと。"""
    targets = [
        ROOT / "brief.md",
        ROOT / "LANE7_REPORT.md",
        ROOT / "wrangler.jsonc",
        ROOT / "public" / "llms.txt",
        ROOT / "public" / "data" / "correction-and-benchmark-request.json",
        ROOT / "public" / "data" / "entity-knowledge-graph.json",
        ROOT / "src" / "lib" / "geoSchema.js",
        ROOT / "worker" / "index.js",
        ROOT / "worker" / "feedbackGuide.js",
        *sorted((ROOT / "mcp-server").rglob("*")),
        *sorted((ROOT / "scripts" / "ai_citation_monitor").rglob("*")),
    ]
    for path in targets:
        if not path.is_file() or "__pycache__" in path.parts:
            continue
        text = path.read_text(encoding="utf-8")
        assert seo_audit.find_forbidden_terms(text) == [], f"禁止ワード混入: {path}"
        assert seo_audit.OLD_URL_SUBSTRING not in text.lower(), f"旧URL残存: {path}"
        for marker in seo_audit.AFFILIATE_HOST_MARKERS:
            assert marker not in text, f"生アフィリエイトURL混入 ({marker}): {path}"
