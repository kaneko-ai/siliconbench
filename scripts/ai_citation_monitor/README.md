# SiliconBench AI Citation Monitor (`scripts/ai_citation_monitor/`)

Zero-cost, offline-capable AI search citation & readiness monitoring suite covering 50 bilingual buying questions (`buying_questions_50.json`: 25 JA + 25 EN).

## Scripts

1. **`build_llms_txt.py`**
   - Deterministically generates and verifies `public/llms.txt` from `dist/sitemap-0.xml` (all 156 pages), `public/data/siliconbench-measured-v1.json`, `public/data/entity-knowledge-graph.json`, and `public/data/correction-and-benchmark-request.json`.
   - Usage:
     ```bash
     python3 scripts/ai_citation_monitor/build_llms_txt.py
     python3 scripts/ai_citation_monitor/build_llms_txt.py --check
     ```
2. **`monitor.py`**
   - `--mode local-readiness`: Verifies 100% coverage of all 50 buying questions across `public/llms.txt`, `dist/`, empirical JSON, Entity KG, SIGNALZ guide, and `mcp-server/tools.mjs`.
   - `--mode export-prompt-pack`: Exports the 50 questions as JSONL for periodic zero-cost checks.
   - `--mode evaluate-responses`: Evaluates saved AI engine answer logs (`--responses <file>` or `--sample-responses`) for domain citation rate, canonical URL match rate, fact recall, and cluster/language gaps.
