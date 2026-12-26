# SiliconBench Adversarial Security & Compliance Audit Report

## Methodology
This audit follows a two-pass separated workflow across 6 stages covering edge Worker handlers, SSR templates, client DOM sinks, external transmission gating, affiliate/advertising integrity, and OPSEC/retired-program isolation:
- **Pass 1 (`audit/coverage-ledger.json`, `audit/pass1-findings.json`)**: Broad adversarial discovery producing 10 candidate findings (`CF-001` through `CF-010`).
- **Pass 2 (`audit/pass2-disproof.json`, this report)**: Independent disproof classifying every finding into `confirmed`, `needs_validation`, or `rejected`.

## 3-Value Classification Summary
| Status | Count | IDs | Action |
| --- | ---: | --- | --- |
| `confirmed` | 5 | `CF-001`, `CF-002`, `CF-003`, `CF-004`, `CF-005` | All fixed + locked by regression tests |
| `needs_validation` | 1 | `CF-006` | Requires live staging Report-Only CSP verification |
| `rejected` | 4 | `CF-007`, `CF-008`, `CF-009`, `CF-010` | Disproved via existing controls and tests |

## Findings & Remediation Table
| ID | Stage | Verdict | Summary & Resolution |
| --- | --- | --- | --- |
| `CF-001` | 2 (SSR/JSON-LD) | `confirmed` | Added `serializeJsonLdSafe(schema)` in `src/lib/geoSchema.js` escaping `<`, `U+2028`, and `U+2029`; wired into `src/layouts/BaseLayout.astro` and `src/pages/index.astro`. |
| `CF-002` | 1 (Edge Worker) | `confirmed` | Replaced unbounded `request.text()` / UTF-16 `.length` check in `worker/index.js` with `readBoundedUtf8Body()` enforcing `Content-Length` pre-check and streaming UTF-8 byte cap (`2048` B). |
| `CF-003` | 3 (Client DOM) | `confirmed` | Replaced string-concatenated `svgEl.innerHTML` updates in JA/EN calculators with `document.createElementNS` and `replaceChildren`. |
| `CF-004` | 3 (Local MCP) | `confirmed` | Added `MAX_STDIO_FRAME_BYTES` (`1 MiB`) bounds check to both `Content-Length` and NDJSON paths in `mcp-server/server.mjs`, returning JSON-RPC `-32600`. |
| `CF-005` | 5 (Ad Claims) | `confirmed` | Replaced 11 unqualified superlative expressions across 9 `src/` files with scoped contract/tax/bandwidth/price-tier wording while keeping measured figures and `src/lib/compactCta.js` intact. |
| `CF-006` | 1 (Headers) | `needs_validation` | Enforcing CSP in `public/_headers` requires staging validation in Report-Only mode against rotating A8 pixel domains, GA4, and Clarity. |
| `CF-007` | 1 (Edge Worker) | `rejected` | `sanitizeRefPath` strips queries, fragments, and external origins (`external` / `invalid`), covered by `tests/test_worker_click_attribution.py`. |
| `CF-008` | 2 (SSR/SSOT) | `rejected` | `src/lib/a8Slots.js` is a frozen build-time SSOT dictionary with zero user input, locked 0-diff against `main`. |
| `CF-009` | 1 (Routing) | `rejected` | Deprecated `/go/*` routes return `410 Gone` via Worker and `dist/` contains zero `/go/*` hrefs. |
| `CF-010` | 4 (Telemetry) | `rejected` | `src/lib/telemetry.js` gates analytics strictly on `location.hostname === prodHostname && !navigator.webdriver`. |

## Retired Program / A/C Deadline 0-Hit Proof
- Report: `audit/ac-grep-report.json` (`scripts/audit_ac_grep.py`).
- Scanned: `390` repository files and `192` built `dist/` files.
- Violations: `0` across all retired program IDs, `a8mat` tokens, legacy `affiliates.json` keys, and non-slot `href`/`src` attributes.
- Active switched `xserver-vps-cloud` slots preserved: `38`.
- Non-affiliate historical price-comparison references include signup-pause disclosures and zero retired affiliate links.

## Verification
All 5 `confirmed` findings are covered by `tests/test_kasumigaseki_security_audit.py`. Existing `pytest`, `npm run audit`, `scripts/audit_3sec_verdicts.py --strict`, `scripts/verify_zero_diff_locks.py`, and `scripts/opsec_legal_ci.py` remain green with zero skipped or weakened checks.
