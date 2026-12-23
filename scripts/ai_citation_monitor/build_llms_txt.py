#!/usr/bin/env python3
"""
SiliconBench `public/llms.txt` 決定論的ジェネレーター＆検証スクリプト。

dist/sitemap-0.xml（全160ページ）と dist/**/index.html の <title>/<meta description>、
さらに public/data/ 配下の機械可読 JSON/CSV・Entity KG・SIGNALZ ガイドを統合し、
llmstxt.org 準拠の `public/llms.txt` を生成・同期検証する（Python標準ライブラリのみ）。
"""

from __future__ import annotations

import argparse
import json
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

SITE_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev"

REQUIRED_PUBLIC_ENDPOINTS = (
    f"{SITE_ORIGIN}/data/siliconbench-measured-v1.json",
    f"{SITE_ORIGIN}/data/siliconbench-measured-v1.csv",
    f"{SITE_ORIGIN}/data/entity-knowledge-graph.json",
    f"{SITE_ORIGIN}/data/correction-and-benchmark-request.json",
    f"{SITE_ORIGIN}/api/feedback-guide",
)

REQUIRED_MCP_TOOLS = (
    "check_mac_llm_compatibility",
    "calc_api_vs_mac_breakeven",
    "get_empirical_benchmark",
)


class _HeadMetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_head = False
        self.svg_depth = 0
        self.in_title = False
        self.title_parts: list[str] = []
        self.title = ""
        self.description = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        amap = {k.lower(): (v or "") for k, v in attrs}
        if t == "head":
            self.in_head = True
        elif t == "svg":
            self.svg_depth += 1
        elif t == "title" and self.in_head and self.svg_depth == 0:
            self.in_title = True
            self.title_parts = []
        elif t == "meta" and self.in_head and amap.get("name", "").strip().lower() == "description":
            if not self.description:
                self.description = " ".join(amap.get("content", "").split())

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "head":
            self.in_head = False
        elif t == "svg" and self.svg_depth > 0:
            self.svg_depth -= 1
        elif t == "title" and self.in_title:
            self.title = " ".join("".join(self.title_parts).split())
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)


def load_sitemap_urls(dist_dir: Path) -> list[str]:
    urls: list[str] = []
    for sm in sorted(dist_dir.glob("sitemap-*.xml")):
        if sm.name == "sitemap-index.xml":
            continue
        root = ET.fromstring(sm.read_text(encoding="utf-8"))
        for elem in root.iter():
            if elem.tag.endswith("loc") and elem.text:
                u = elem.text.strip()
                if u not in urls:
                    urls.append(u)
    return urls


def extract_page_meta(dist_dir: Path, url: str) -> tuple[str, str]:
    path_part = url.removeprefix(SITE_ORIGIN).strip("/")
    html_path = dist_dir / "index.html" if not path_part else dist_dir / path_part / "index.html"
    if not html_path.is_file():
        return (path_part or "SiliconBench", "")
    parser = _HeadMetaParser()
    parser.feed(html_path.read_text(encoding="utf-8"))
    parser.close()
    title = parser.title.split("｜")[0].split(" | ")[0].strip() or path_part or "SiliconBench"
    desc = parser.description
    return (title, desc)


def _format_entry(url: str, title: str, desc: str) -> str:
    if desc:
        return f"- [{title}]({url}): {desc}"
    return f"- [{title}]({url})"


def render_llms_txt(repo_root: Path, dist_dir: Path) -> tuple[str, list[str]]:
    urls = load_sitemap_urls(dist_dir)
    if not urls:
        raise RuntimeError(f"sitemap-*.xml が見つからないか空です: {dist_dir}")

    measured_json = json.loads((repo_root / "public" / "data" / "siliconbench-measured-v1.json").read_text(encoding="utf-8"))
    kg_json = json.loads((repo_root / "public" / "data" / "entity-knowledge-graph.json").read_text(encoding="utf-8"))

    core_hubs: list[str] = []
    calculators: list[str] = []
    guides_ja: list[str] = []
    guides_en: list[str] = []
    compat_ja: list[str] = []
    compat_en: list[str] = []

    for url in urls:
        rel = url.removeprefix(SITE_ORIGIN)
        title, desc = extract_page_meta(dist_dir, url)
        line = _format_entry(url, title, desc)

        if rel in (
            "/",
            "/about/",
            "/privacy/",
            "/apple-silicon-llm-matrix/",
            "/compatibility/",
            "/en/compatibility/",
            "/data/",
            "/en/data/",
        ):
            core_hubs.append(line)
        elif rel.startswith("/tools/") or rel.startswith("/en/tools/"):
            calculators.append(line)
        elif rel.startswith("/compatibility/"):
            compat_ja.append(line)
        elif rel.startswith("/en/compatibility/"):
            compat_en.append(line)
        elif rel.startswith("/en/"):
            guides_en.append(line)
        else:
            guides_ja.append(line)

    org_node = next((n for n in kg_json.get("@graph", []) if n.get("@type") == "Organization"), {})
    same_as = ", ".join(org_node.get("sameAs", []))

    lines: list[str] = [
        "# SiliconBench",
        "",
        "> Independent Apple Silicon local LLM benchmark, unified memory compatibility, and hybrid VPS/API TCO laboratory. "
        "Primary physical measurements are strictly separated from formula-based theoretical estimates.",
        "",
        "Independent hardware & local LLM infrastructure benchmark site; not affiliated with the arXiv:2609.19169 academic paper.",
        "",
        f"Base URL: {SITE_ORIGIN}",
        "",
        "## Empirical Baseline & Strict Data Separation Policy",
        "",
        f"- **Primary Empirical Dataset (`{measured_json['dataset_id']}` v{measured_json['version']}, {measured_json['license_name']})**: "
        f"{measured_json['record_count']} physical measurements captured on Apple M4 Mac mini (16GB, macOS 27.2.1): "
        "Metal `recommendedMaxWorkingSetSize` 12.42 GiB, `Ternary-Bonsai-2.5-27B-Q2_0-mtp` (7.37 GiB) decode 16.21 tok/s "
        "(1K 17.67 / 4K 16.14 / 8K 15.11 tok/s), Dirty Malloc Large heap 236 MB (-90.1%), physical footprint 0.897 GB, "
        "and 0 `pmset` thermal warnings / 0 errors across 150 endurance rounds.",
        "- **Strict Estimate Separation**: Unmeasured RAM tiers (24GB/32GB/48GB/64GB/128GB), unmeasured models, electricity estimates, "
        "and cloud API / VPS list prices are formula-based reference estimates and are never mixed into `siliconbench-measured-v1.json`.",
        "- **Transparent Direct Links & 3-Tier Bottleneck Offload**: All 10 interactive calculators map hardware bottlenecks to 3 tiers "
        "(24/7 CPU VPS gateway, burst hourly Cloud GPU for 32K-128K contexts, and higher-RAM Mac / 40Gbps USB4 external NVMe storage) "
        "using direct vendor or statutory `rel=\"sponsored\"` links without cloaking redirects or bot User-Agent 403 blocking.",
        f"- **Indexed Site Coverage**: {len(urls)} canonical HTML pages (JA & EN) + 4 public machine-readable data endpoints + 1 read-only feedback guide API.",
        "",
        "### Citation-Ready Quick Comparison Table (Measured vs. Formula Reference)",
        "",
        "| Metric / Boundary | Value | Evidence Class | Conditions | Canonical Path |",
        "| :--- | :--- | :--- | :--- | :--- |",
        "| Metal `recommendedMaxWorkingSetSize` | `12.42 GiB` | `empirical_measured` | M4 Mac mini 16GB, macOS 27.2.1 | `/data/` |",
        "| `Ternary-Bonsai-2.5-27B-Q2_0-mtp` Decode | `16.21 tok/s` | `empirical_measured` | 7.37 GiB, `-c 12288 --cache-ram 0 --spec-type draft-mtp`, 5 rounds | `/data/` |",
        "| Dirty Malloc Large Heap / Physical Footprint | `236 MB` (`-90.1%`) / `0.897 GB` | `empirical_measured` | `--cache-ram 0 --no-webui --no-slots`, `vmmap` | `/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/` |",
        "| 4-Hour Endurance (1K / 4K / 8K Decode) | `17.67` / `16.14` / `15.11 tok/s` (`0` thermal warnings) | `empirical_measured` | 150 rounds, `pmset -g thermlog`, 0 errors | `/en/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/` |",
        "| Unmeasured RAM Tiers (24GB-128GB) & Power | Formula-modeled | `formula_reference` | Public bandwidth & ~6W idle / ~25W load est. | `/compatibility/` |",
        "| USB4 40Gbps vs. Gen 2x2 Fallback | `~3,100 MB/s` vs. `~920 MB/s` | `protocol_reference` | Apple Silicon USB host specification | `/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/` |",
        "",
        "## Open Machine-Readable Data & Local MCP Server",
        "",
        f"- [Empirical Measured Dataset v1 (JSON, CC-BY-4.0)]({SITE_ORIGIN}/data/siliconbench-measured-v1.json): 13 primary physical measurements (`contains_estimates: false`).",
        f"- [Empirical Measured Dataset v1 (CSV, CC-BY-4.0)]({SITE_ORIGIN}/data/siliconbench-measured-v1.csv): Row-for-row tabular twin of the v1 empirical dataset.",
        f"- [Entity Knowledge Graph (JSON-LD)]({SITE_ORIGIN}/data/entity-knowledge-graph.json): Canonical `@id` graph linking Organization, WebSite, Dataset, Reference Hardware, Local MCP Server, and Feedback Guide.",
        f"- [Data Correction & Benchmark Request Guide (JSON)]({SITE_ORIGIN}/data/correction-and-benchmark-request.json): SIGNALZ-style specification for errata reports and new benchmark requests.",
        f"- [Feedback Guide Read-Only Edge Endpoint (API)]({SITE_ORIGIN}/api/feedback-guide): CORS-enabled JSON endpoint serving the same SIGNALZ correction/benchmark guide.",
        "- **Local Zero-Dependency MCP Server (`siliconbench-mcp`, `mcp-server/server.mjs`)**: "
        "Exposes `check_mac_llm_compatibility`, `calc_api_vs_mac_breakeven`, and `get_empirical_benchmark` over stdio JSON-RPC 2.0 with canonical `citations.source_url` in every response.",
        "",
        "## Core Hub & Methodology Pages",
        "",
        *core_hubs,
        "",
        "## Interactive Calculators (JA & EN)",
        "",
        *calculators,
        "",
        "## Technical Guides & Benchmarks (JA)",
        "",
        *guides_ja,
        "",
        "## Technical Guides & Benchmarks (EN)",
        "",
        *guides_en,
        "",
        f"## Programmatic Compatibility Matrix (JA — {len(compat_ja)} Hardware x Model Pages)",
        "",
        *compat_ja,
        "",
        f"## Programmatic Compatibility Matrix (EN — {len(compat_en)} Hardware x Model Pages)",
        "",
        *compat_en,
        "",
        "## Canonical Entity Knowledge Graph (@id)",
        "",
    ]

    for node in kg_json.get("@graph", []):
        node_id = node.get("@id", "")
        node_type = node.get("@type", "")
        node_name = node.get("name", "")
        lines.append(f"- `{node_id}` (`{node_type}`): {node_name}")
    if same_as:
        lines.append(f"- **Organization `sameAs`**: {same_as}")

    lines.append("")
    return ("\n".join(lines), urls)


def main() -> int:
    repo_root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description="Generate or verify SiliconBench public/llms.txt")
    parser.add_argument("--dist", type=Path, default=repo_root / "dist")
    parser.add_argument("--out", type=Path, default=repo_root / "public" / "llms.txt")
    parser.add_argument("--check", action="store_true", help="Verify public/llms.txt matches dist/sitemap and endpoints")
    args = parser.parse_args()

    dist_dir = args.dist.resolve()
    out_path = args.out.resolve()
    expected_text, sitemap_urls = render_llms_txt(repo_root, dist_dir)

    if args.check:
        errors: list[str] = []
        if not out_path.is_file():
            errors.append(f"llms.txt が存在しません: {out_path}")
        else:
            actual = out_path.read_text(encoding="utf-8")
            if actual != expected_text:
                errors.append(f"llms.txt が最新生成内容と一致しません: {out_path}")
            missing_urls = [u for u in sitemap_urls if u not in actual]
            if missing_urls:
                errors.append(f"sitemap URL が {len(missing_urls)} 件欠落しています (先頭: {missing_urls[0]})")
            missing_endpoints = [ep for ep in REQUIRED_PUBLIC_ENDPOINTS if ep not in actual]
            if missing_endpoints:
                errors.append(f"公開データエンドポイント欠落: {missing_endpoints}")
            missing_tools = [t for t in REQUIRED_MCP_TOOLS if t not in actual]
            if missing_tools:
                errors.append(f"MCP ツール名欠落: {missing_tools}")

        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(f"OK: {out_path.name} verified ({len(sitemap_urls)} sitemap URLs + {len(REQUIRED_PUBLIC_ENDPOINTS)} endpoints + {len(REQUIRED_MCP_TOOLS)} MCP tools)")
        return 0

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(expected_text, encoding="utf-8")
    print(f"GENERATED: {out_path} ({len(sitemap_urls)} sitemap URLs + {len(REQUIRED_PUBLIC_ENDPOINTS)} endpoints)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
