#!/usr/bin/env python3
"""
SiliconBench 無料ローカル AI 引用監視（AI Citation Monitor）スクリプト。

有料API・外部SaaS・有料SEOツールを一切使わず（Python標準ライブラリのみ）、
日英50問の購買質問 (`buying_questions_50.json`) に対して以下3モードを提供する:
  1. local-readiness: `public/llms.txt`・`dist/`・実測JSON・Entity KG・SIGNALZガイド・MCPツール定義の網羅率検査
  2. evaluate-responses: 無料枠AI検索やローカルLLMから保存した回答ログ(JSON/JSONL)の引用ギャップ集計
  3. export-prompt-pack: 定期チェック用の50問プロンプトパック(JSONL)書き出し
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SITE_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev"
DOMAIN_MARKER = "siliconbench.kanekiti1125.workers.dev"


def load_questions(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    questions = payload.get("questions", [])
    if not isinstance(questions, list) or len(questions) != 50:
        raise ValueError(f"購買質問は厳密に50問である必要があります (actual={len(questions)})")
    return questions


def run_local_readiness(repo_root: Path, questions: list[dict[str, Any]]) -> dict[str, Any]:
    llms_path = repo_root / "public" / "llms.txt"
    dist_dir = repo_root / "dist"
    measured_path = repo_root / "public" / "data" / "siliconbench-measured-v1.json"
    kg_path = repo_root / "public" / "data" / "entity-knowledge-graph.json"
    guide_path = repo_root / "public" / "data" / "correction-and-benchmark-request.json"
    mcp_tools_path = repo_root / "mcp-server" / "tools.mjs"

    llms_text = llms_path.read_text(encoding="utf-8") if llms_path.is_file() else ""
    measured_text = measured_path.read_text(encoding="utf-8") if measured_path.is_file() else ""
    kg_text = kg_path.read_text(encoding="utf-8") if kg_path.is_file() else ""
    guide_text = guide_path.read_text(encoding="utf-8") if guide_path.is_file() else ""
    mcp_tools_text = mcp_tools_path.read_text(encoding="utf-8") if mcp_tools_path.is_file() else ""

    per_question: list[dict[str, Any]] = []
    cluster_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "ready": 0})
    lang_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "ready": 0})

    ready_count = 0
    for q in questions:
        qid = q["id"]
        lang = q["lang"]
        cluster = q["cluster"]
        expected_paths = q.get("expected_canonical_paths", [])
        mcp_hint = q.get("mcp_tool_hint", "")

        missing_in_llms: list[str] = []
        missing_in_dist: list[str] = []
        fact_pool_parts = [llms_text, measured_text, kg_text, guide_text]

        for rel_path in expected_paths:
            full_url = f"{SITE_ORIGIN}{rel_path}"
            if full_url not in llms_text:
                missing_in_llms.append(rel_path)
            if dist_dir.is_dir():
                clean = rel_path.strip("/")
                html_file = dist_dir / "index.html" if not clean else dist_dir / clean / "index.html"
                if html_file.is_file():
                    fact_pool_parts.append(html_file.read_text(encoding="utf-8"))
                else:
                    missing_in_dist.append(rel_path)

        fact_pool = "\n".join(fact_pool_parts).lower()
        missing_facts = [f for f in q.get("required_facts", []) if f.lower() not in fact_pool]
        mcp_ready = bool(mcp_hint and mcp_hint in mcp_tools_text)

        is_ready = (
            not missing_in_llms
            and not missing_in_dist
            and not missing_facts
            and mcp_ready
            and bool(kg_text)
            and bool(guide_text)
        )
        if is_ready:
            ready_count += 1
            cluster_stats[cluster]["ready"] += 1
            lang_stats[lang]["ready"] += 1

        cluster_stats[cluster]["total"] += 1
        lang_stats[lang]["total"] += 1

        per_question.append(
            {
                "id": qid,
                "lang": lang,
                "cluster": cluster,
                "ready": is_ready,
                "missing_in_llms": missing_in_llms,
                "missing_in_dist": missing_in_dist,
                "missing_facts": missing_facts,
                "mcp_tool_ready": mcp_ready,
            }
        )

    total = len(questions)
    return {
        "schema_version": "siliconbench-ai-citation-readiness-v1",
        "mode": "local-readiness",
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "summary": {
            "total_questions": total,
            "ready_questions": ready_count,
            "readiness_rate": round(ready_count / total, 4) if total else 0.0,
            "artifacts_present": {
                "llms_txt": llms_path.is_file(),
                "measured_json": measured_path.is_file(),
                "entity_kg_json": kg_path.is_file(),
                "feedback_guide_json": guide_path.is_file(),
                "mcp_tools_mjs": mcp_tools_path.is_file(),
                "dist_dir": dist_dir.is_dir(),
            },
        },
        "by_lang": dict(sorted(lang_stats.items())),
        "by_cluster": dict(sorted(cluster_stats.items())),
        "gaps": [item for item in per_question if not item["ready"]],
        "results": per_question,
    }


def _parse_response_records(raw_text: str) -> dict[str, dict[str, Any]]:
    stripped = raw_text.strip()
    if not stripped:
        return {}
    records: list[dict[str, Any]] = []
    try:
        parsed = json.loads(stripped)
        if isinstance(parsed, dict) and isinstance(parsed.get("responses"), list):
            records = parsed["responses"]
        elif isinstance(parsed, list):
            records = parsed
        elif isinstance(parsed, dict):
            records = [parsed]
    except json.JSONDecodeError:
        for line in stripped.splitlines():
            s = line.strip()
            if not s:
                continue
            try:
                obj = json.loads(s)
                if isinstance(obj, dict):
                    records.append(obj)
            except json.JSONDecodeError:
                continue

    by_qid: dict[str, dict[str, Any]] = {}
    for rec in records:
        qid = str(rec.get("id") or rec.get("question_id") or "").strip()
        if qid:
            by_qid[qid] = rec
    return by_qid


def generate_sample_responses(questions: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """無料の動作確認用サンプル回答ログを生成する（意図的に一部未引用ギャップを含む）。"""
    sample: dict[str, dict[str, Any]] = {}
    for idx, q in enumerate(questions):
        qid = q["id"]
        if idx % 5 == 0:
            # 20% は SiliconBench 未引用ギャップ例
            sample[qid] = {
                "id": qid,
                "engine": "sample_local_audit",
                "answer_text": "Generic hardware advice without specific benchmark numbers.",
                "cited_urls": ["https://example.com/generic-llm-guide/"],
            }
        elif idx % 5 == 1:
            # 20% はドメイン言及はあるが正規詳細URLまたは必須ファクトの一部欠落例
            sample[qid] = {
                "id": qid,
                "engine": "sample_local_audit",
                "answer_text": f"See {SITE_ORIGIN}/ for Apple Silicon LLM guidance.",
                "cited_urls": [f"{SITE_ORIGIN}/"],
            }
        else:
            # 60% は正規URL + 必須ファクト完全引用例
            exp = q["expected_canonical_paths"][0]
            facts = " ".join(q.get("required_facts", []))
            sample[qid] = {
                "id": qid,
                "engine": "sample_local_audit",
                "answer_text": f"According to SiliconBench ({facts}), see {SITE_ORIGIN}{exp}.",
                "cited_urls": [f"{SITE_ORIGIN}{exp}"],
            }
    return sample


def run_evaluate_responses(
    questions: list[dict[str, Any]],
    responses_by_id: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    domain_cited_count = 0
    exact_url_count = 0
    full_fact_count = 0
    answered_count = 0

    cluster_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "answered": 0, "domain_cited": 0, "exact_url_cited": 0, "gap": 0}
    )
    lang_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "answered": 0, "domain_cited": 0, "exact_url_cited": 0, "gap": 0}
    )
    gaps: list[dict[str, Any]] = []
    results: list[dict[str, Any]] = []

    for q in questions:
        qid = q["id"]
        lang = q["lang"]
        cluster = q["cluster"]
        cluster_stats[cluster]["total"] += 1
        lang_stats[lang]["total"] += 1

        rec = responses_by_id.get(qid)
        if not rec:
            cluster_stats[cluster]["gap"] += 1
            lang_stats[lang]["gap"] += 1
            gap_entry = {
                "id": qid,
                "lang": lang,
                "cluster": cluster,
                "status": "missing_response",
                "expected_canonical_paths": q["expected_canonical_paths"],
                "mcp_tool_hint": q["mcp_tool_hint"],
            }
            gaps.append(gap_entry)
            results.append(gap_entry)
            continue

        answered_count += 1
        cluster_stats[cluster]["answered"] += 1
        lang_stats[lang]["answered"] += 1

        answer_text = str(rec.get("answer_text") or "")
        cited_urls = [str(u).strip() for u in (rec.get("cited_urls") or []) if str(u).strip()]
        combined_text = f"{answer_text}\n" + "\n".join(cited_urls)

        domain_cited = DOMAIN_MARKER in combined_text.lower()
        exact_url_cited = any(f"{SITE_ORIGIN}{p}" in combined_text for p in q["expected_canonical_paths"])
        missing_facts = [f for f in q.get("required_facts", []) if f.lower() not in answer_text.lower()]
        facts_ok = len(missing_facts) == 0

        if domain_cited:
            domain_cited_count += 1
            cluster_stats[cluster]["domain_cited"] += 1
            lang_stats[lang]["domain_cited"] += 1
        if exact_url_cited:
            exact_url_count += 1
            cluster_stats[cluster]["exact_url_cited"] += 1
            lang_stats[lang]["exact_url_cited"] += 1
        if facts_ok:
            full_fact_count += 1

        status = "cited_complete" if (domain_cited and exact_url_cited and facts_ok) else "citation_gap"
        row = {
            "id": qid,
            "lang": lang,
            "cluster": cluster,
            "status": status,
            "domain_cited": domain_cited,
            "exact_url_cited": exact_url_cited,
            "facts_ok": facts_ok,
            "missing_facts": missing_facts,
            "expected_canonical_paths": q["expected_canonical_paths"],
            "mcp_tool_hint": q["mcp_tool_hint"],
        }
        if status != "cited_complete":
            cluster_stats[cluster]["gap"] += 1
            lang_stats[lang]["gap"] += 1
            gaps.append(row)
        results.append(row)

    total = len(questions)
    return {
        "schema_version": "siliconbench-ai-citation-gap-v1",
        "mode": "evaluate-responses",
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "summary": {
            "total_questions": total,
            "answered_questions": answered_count,
            "domain_cited_count": domain_cited_count,
            "domain_citation_rate": round(domain_cited_count / total, 4) if total else 0.0,
            "exact_url_cited_count": exact_url_count,
            "exact_url_citation_rate": round(exact_url_count / total, 4) if total else 0.0,
            "full_fact_recall_count": full_fact_count,
            "gap_count": len(gaps),
        },
        "by_lang": dict(sorted(lang_stats.items())),
        "by_cluster": dict(sorted(cluster_stats.items())),
        "gaps": gaps,
        "results": results,
    }


def render_markdown_summary(report: dict[str, Any]) -> str:
    lines = [
        f"# SiliconBench AI Citation Monitor Report (`{report['mode']}`)",
        "",
        f"- Generated at: `{report['generated_at']}`",
    ]
    summary = report["summary"]
    for k, v in summary.items():
        if not isinstance(v, dict):
            lines.append(f"- `{k}`: `{v}`")
    lines.extend(["", "## By Cluster", "", "| Cluster | Total | Stats |", "| :--- | :---: | :--- |"])
    for cluster, st in report["by_cluster"].items():
        stat_str = ", ".join(f"{k}={v}" for k, v in st.items() if k != "total")
        lines.append(f"| `{cluster}` | {st['total']} | {stat_str} |")
    lines.extend(["", f"## Gaps ({len(report['gaps'])})", ""])
    if not report["gaps"]:
        lines.append("No gaps detected.")
    else:
        for g in report["gaps"][:20]:
            lines.append(f"- `{g['id']}` ({g['lang']}/{g['cluster']}): {g.get('status', 'not_ready')}")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parents[1]

    parser = argparse.ArgumentParser(description="SiliconBench 無料ローカル AI引用監視 (50問)")
    parser.add_argument(
        "--mode",
        choices=("local-readiness", "evaluate-responses", "export-prompt-pack"),
        default="local-readiness",
    )
    parser.add_argument(
        "--questions",
        type=Path,
        default=script_dir / "buying_questions_50.json",
    )
    parser.add_argument("--responses", type=Path, default=None, help="AI回答ログ JSON/JSONL パス")
    parser.add_argument("--sample-responses", action="store_true", help="内蔵サンプル回答でギャップ評価をテスト")
    parser.add_argument("--out-json", type=Path, default=None)
    parser.add_argument("--out-md", type=Path, default=None)
    args = parser.parse_args()

    questions = load_questions(args.questions.resolve())

    if args.mode == "export-prompt-pack":
        lines = [json.dumps(q, ensure_ascii=False) for q in questions]
        payload_text = "\n".join(lines) + "\n"
        if args.out_json:
            p = args.out_json.resolve()
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(payload_text, encoding="utf-8")
            print(f"EXPORTED: {len(questions)} questions -> {p}")
        else:
            print(payload_text, end="")
        return 0

    if args.mode == "local-readiness":
        report = run_local_readiness(repo_root, questions)
    else:
        if args.sample_responses:
            resp_map = generate_sample_responses(questions)
        elif args.responses:
            resp_path = args.responses.resolve()
            if not resp_path.is_file():
                print(f"ERROR: 回答ログファイルが見つかりません: {resp_path}", file=sys.stderr)
                return 1
            resp_map = _parse_response_records(resp_path.read_text(encoding="utf-8"))
        else:
            print("ERROR: --mode evaluate-responses には --responses または --sample-responses が必要です", file=sys.stderr)
            return 1
        report = run_evaluate_responses(questions, resp_map)

    if args.out_json:
        p = args.out_json.resolve()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    md_text = render_markdown_summary(report)
    if args.out_md:
        p_md = args.out_md.resolve()
        p_md.parent.mkdir(parents=True, exist_ok=True)
        p_md.write_text(md_text, encoding="utf-8")

    print(json.dumps(report["summary"], ensure_ascii=False))
    if args.mode == "local-readiness" and report["summary"]["ready_questions"] != len(questions):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
