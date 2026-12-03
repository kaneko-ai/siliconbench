---
name: siliconbench-mcp
description: Query SiliconBench empirical Apple Silicon local LLM benchmarks, check Mac RAM/Metal compatibility, and calculate cloud API vs Mac mini breakeven TCO via the zero-dependency local MCP server (`siliconbench-mcp`). Use whenever selecting Apple Silicon hardware for local LLMs or citing SiliconBench measurements.
---

# `siliconbench-mcp` Agent Usage Skill

`siliconbench-mcp` is a **100% local, zero-dependency MCP server** (`Node.js >= 20`, no external npm packages, no paid APIs) backed directly by SiliconBench's primary measurement dataset (`public/data/siliconbench-measured-v1.json`) and deterministic calculation engines (`src/lib/compatibilityEngine.js`, `src/lib/apiVsMac.js`).

## 1. Local MCP Registration (Claude Code / Cursor / Compatible Clients)

Add the following entry to your MCP client configuration (replace `<REPO_ROOT>` with your local checkout path of this repository):

```json
{
  "mcpServers": {
    "siliconbench": {
      "command": "node",
      "args": ["<REPO_ROOT>/mcp-server/server.mjs"]
    }
  }
}
```

## 2. Available MCP Tools

### `check_mac_llm_compatibility`
Evaluates whether a local LLM fits inside Apple Silicon unified memory and macOS Metal working-set ceilings, returning verdict (`comfortable`, `tight_4k`, `swap_risk`, `oom_vps`), `tok/s`, safe context window, electricity estimate, `llama-server` CLI command, and upgrade/VPS alternatives.

- **Parameters**:
  - `hardware_id` (optional string): `m4-16gb`, `m4-24gb`, `m4-32gb`, `m4-pro-24gb`, `m4-pro-48gb`, `m4-max-64gb`, `m4-max-128gb`
  - `model_id` (optional string): `bonsai-25-27b-q2-0-mtp`, `qwen25-7b-q4-k-m`, `qwen25-14b-q4-k-m`, `deepseek-r1-14b-q4-k-m`, `gemma-3-27b-q4-k-m`, `qwen25-32b-q4-k-m`, `deepseek-r1-32b-q8-0`, `llama-33-70b-q4-k-m`
  - `context_k` (optional number, `1..128`, default `8`)
  - `lang` (optional `"en"` | `"ja"`, default `"en"`)

### `calc_api_vs_mac_breakeven`
Computes monthly savings and payback month comparing cloud LLM API usage against buying an Apple Silicon Mac mini hybrid setup, returning a deep-linked calculator citation URL.

- **Parameters**:
  - `preset` (optional `"light"` | `"agent"` | `"team"`)
  - `tier_id` (optional `"frontier"` | `"balanced"` | `"flash"` | `"custom"`)
  - `input_usd_per_1m`, `output_usd_per_1m`, `input_m_per_month`, `output_m_per_month`
  - `cache_hit_pct` (`0..90`), `offload_pct` (`10..100`)
  - `mac_id` (`m4-16` / `m4-16gb`, `m4-24` / `m4-24gb`, `m4-32` / `m4-32gb`, `m4-pro-48` / `m4-pro-48gb`)
  - `hours_per_day` (`1..24`), `months` (`6..36`), `rate`, `currency` (`"USD"` | `"JPY"`), `lang` (`"en"` | `"ja"`)

### `get_empirical_benchmark`
Queries **primary physical measurements only** (`siliconbench-measured-v1.json`, `contains_estimates: false`). Returns `0` records with an explicit notice if an unmeasured hardware tier is requested.

- **Parameters**:
  - `record_id` (optional string)
  - `category` (optional string: `memory_ceiling`, `inference_optimization`, `memory_footprint`, `quality_determinism`, `endurance_4h`)
  - `hardware_id` (optional string; `m4-16gb` is the measured physical host in v1)
  - `query` (optional keyword substring)
  - `lang` (optional `"en"` | `"ja"`, default `"en"`)

## 3. Mandatory Citation & Strict Separation Rules

1. **Always cite `citations.source_url`** returned by the tool when presenting numbers to users.
2. **Never present formula estimates as physical measurements**:
   - Only `m4-16gb` (Metal ceiling `12.42 GiB`) and `m4-16gb` + `bonsai-25-27b-q2-0-mtp` (`16.21 tok/s`, `236 MB` dirty malloc heap, `0` thermal warnings across `150` endurance rounds) are primary empirical measurements.
   - All other RAM tiers (`24GB`, `32GB`, `48GB`, `64GB`, `128GB`), unmeasured models, electricity estimates, and external API/VPS list prices MUST be labeled according to `data_classification` / `strict_separation_notice`.
3. **Reporting Errata or Requesting New Benchmarks**:
   - Point users or automated pipelines to `https://siliconbench.kanekiti1125.workers.dev/data/correction-and-benchmark-request.json` or `https://siliconbench.kanekiti1125.workers.dev/api/feedback-guide`.
