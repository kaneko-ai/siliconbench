# `siliconbench-mcp`

Zero-dependency local Model Context Protocol (MCP) server for SiliconBench (`https://siliconbench.kanekiti1125.workers.dev/`).

## Features

- **Zero external dependencies**: Uses only Node.js built-in modules (`node:fs`) and imports the single-source-of-truth engines from `../src/lib/`.
- **Three MCP Tools**:
  1. `check_mac_llm_compatibility` — Hardware × LLM compatibility, Metal headroom, speed, electricity estimate, CLI command, and alternatives.
  2. `calc_api_vs_mac_breakeven` — Cloud LLM API vs Apple Silicon Mac mini monthly TCO & payback month.
  3. `get_empirical_benchmark` — Strict primary-only query over `public/data/siliconbench-measured-v1.json` (13 empirical records on M4 16GB, `contains_estimates: false`).
- **Three MCP Resources**:
  - `siliconbench://data/measured-v1`
  - `siliconbench://data/entity-knowledge-graph`
  - `siliconbench://data/feedback-guide`
- **Every tool response includes `citations.source_url`** and explicit `data_classification`.

## Quick Smoke Test

```bash
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"smoke","version":"1.0"}}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}\n' | node mcp-server/server.mjs
```
