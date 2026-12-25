#!/usr/bin/env python3
"""Deterministic audit script for all 147 "3-second conclusion summary cards" in dist/.

Checks:
1. Total count of `data-ui="3sec-summary-card"` pages (expected 147).
2. Card character length (> 120 chars flagged) and estimated rendered line count at 375px (> 4 lines flagged).
3. Masked sentence skeleton duplication: replaces product/hardware/model/provider/tool names with `<NAME>`
   and numeric quantities/units/currencies/quantization tokens with `<NUM>`, collapsing adjacent placeholders.

Exit code:
  - Default mode: always 0 (prints summary + writes JSON if `--json-out` given).
  - `--strict`: exits 1 if count != 147, over_120_count > 0, over_4_lines_count > 0, or max_cluster_size > 1.
"""
from __future__ import annotations

import argparse
import html as html_lib
import json
import math
import re
import unicodedata
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]

# Product / hardware / model / provider / tool names to mask into <NAME>
NAME_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"(?:"
        r"Apple\s+M[1-6](?:\s+(?:Pro|Max|Ultra))?(?:\s+Mac\s+(?:mini|Studio))?(?:\s*\([^)]*\))?"
        r"|Mac\s+(?:mini|Studio)(?:\s*\([^)]*\))?"
        r"|Apple\s+Silicon"
        r"|M[1-6]\s+(?:Pro|Max|Ultra)(?:\s+\d+\s*GB)?"
        r"|M[1-6](?:\s+\d+\s*GB|\s*無印)"
        r"|Ternary-Bonsai-2\.5-27B|Bonsai\s*2\.5\s*27B|Bonsai\s*27B|bonsai-2\.5-27b"
        r"|DeepSeek-R1-Distill\s*(?:14B|32B)|DeepSeek\s+V4\.1(?:\s+Flash)?|R1-Distill\s*(?:14B|32B)|R1\s*(?:14B|32B)"
        r"|Qwen\s*2\.5(?:\s*-?\s*Coder)?\s*(?:7B|14B|32B)(?:\s+Instruct)?|Qwen2\.5(?:\s*-?\s*Coder)?\s*(?:7B|14B|32B)|Qwen3\.8(?:\s+Flash\s+Next)?|Qwen3\.6\s*35B-A3B"
        r"|Gemma\s*3\s*27B(?:\s+Instruct)?|Gemma3\s*27B|Gemma\s*4\s*12B"
        r"|Llama\s*3\.3\s*70B(?:\s+Instruct)?|Llama3\.3\s*70B"
        r"|Inkling\s*2\s*Mini|Muse(?:\s+Glimmer)?\s*30B|Strata|YASAKANI"
        r"|RTX\s*5090|QuixiAI\s+nvdriver|nvdriver|NVIDIA"
        r"|XServer\s+VPS(?:\s+クラウド|\s+Cloud)?|ABLENET\s+VPS|ABLENET|KAGOYA(?:\s+CLOUD\s+VPS)?|さくらのVPS|ConoHa(?:\s+VPS)?|さくら"
        r"|Cloudflare(?:\s+Radar)?|Claude\s*Code|GitHub|Docker|Forgejo|AWS\s+CDK|Nginx|SQLite"
        r"|llama\.cpp|llama-server|Ollama|MLX|mlx-lm|rtk|launchd|caffeinate|pmset|tmux|SSH"
        r"|Tapo\s*P110M|OWC|UGREEN|Thunderbolt\s*4|USB4|USB\s*3\.2(?:\s+Gen\s*2x2|\s+Gen\s*2)?|NVMe|APFS|Metal"
        r"|Laravel(?:\s+for\s+Rust)?|PHP|Rust|macOS"
        r")",
        flags=re.I,
    ),
)

# Quantization tokens, currencies, numbers with units, and standalone numbers -> <NUM>
NUM_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:Q[2-8]_[0K](?:_[MS])?(?:-mtp)?|FP16|FP8|BF16|INT[48]|q[48]_0|1\.58bit|1-bit|2bit|4-bit|8-bit)\b", flags=re.I),
    re.compile(r"[+-]?[¥￥$]\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:円|万|億円|/月|/mo|/yr|k))?", flags=re.I),
    re.compile(
        r"[+-]?\d[\d,]*(?:\.\d+)?\s*(?:GiB|GB/s|GB|MiB|MB/s|MB|TB|KB|B|Gbps|tok/s|t/s|%|K|k|W|VA|円|万円|ヶ月目|ヶ月|時間|分|秒|回|ラウンド|件|社|選|本|層|段|台|種|通り|構成|日|mo|yr|ms|s|h|x|倍)(?![A-Za-z])",
        flags=re.I,
    ),
    re.compile(r"\b\d{4}-\d{2}-\d{2}\b"),
    re.compile(r"[+-]?\d[\d,]*(?:\.\d+)?"),
)


def norm_ws(text: str) -> str:
    return re.sub(r"\s+", " ", html_lib.unescape(text)).strip()


class VerdictCardParser(HTMLParser):
    """Depth-aware extractor for `[data-ui="3sec-summary-card"]`."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.found = False
        self._card_depth = 0
        self._in_badge = 0
        self._in_summary = 0
        self._in_li = 0
        self.card_parts: list[str] = []
        self.badge_parts: list[str] = []
        self.summary_parts: list[str] = []
        self.bullets: list[str] = []
        self._cur_li: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        cls_tokens = set(attr_map.get("class", "").split())
        if self._card_depth == 0:
            if attr_map.get("data-ui") == "3sec-summary-card":
                self.found = True
                self._card_depth = 1
            return
        self._card_depth += 1
        if "sb-quick-verdict-badge" in cls_tokens:
            self._in_badge += 1
        if "sb-page-summary" in cls_tokens:
            self._in_summary += 1
        if tag.lower() == "li":
            self._in_li += 1
            if self._in_li == 1:
                self._cur_li = []

    def handle_endtag(self, tag: str) -> None:
        if self._card_depth == 0:
            return
        if tag.lower() == "li" and self._in_li > 0:
            if self._in_li == 1:
                b = norm_ws("".join(self._cur_li))
                if b:
                    self.bullets.append(b)
                self._cur_li = []
            self._in_li -= 1
        if self._in_badge > 0 and tag.lower() == "span":
            self._in_badge -= 1
        if self._in_summary > 0 and tag.lower() == "p":
            self._in_summary -= 1
        self._card_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._card_depth == 0:
            return
        self.card_parts.append(data)
        if self._in_badge > 0:
            self.badge_parts.append(data)
        elif self._in_summary > 0:
            self.summary_parts.append(data)
        if self._in_li > 0:
            self._cur_li.append(data)


def visual_width(text: str) -> float:
    """Approximate visual character columns (full-width CJK = 2.0, ASCII = 1.0)."""
    w = 0.0
    for ch in text:
        ea = unicodedata.east_asian_width(ch)
        w += 2.0 if ea in ("W", "F") else 1.0
    return w


def estimate_lines_375(summary_text: str, badge_text: str, bullets: list[str], is_en: bool) -> int:
    """Conservative line-count estimate inside .sb-quick-verdict-card at 375px viewport.

    At 375px viewport, card inner content width is ~316px (~22.5 CJK chars = 45 ASCII cols
    at 14.08px font-size).
    """
    cols_per_line = 44.0 if is_en else 43.0
    if bullets:
        head_lines = 1 if badge_text else 0
        sum_lines = max(1, math.ceil(visual_width(summary_text) / cols_per_line))
        bullet_lines = sum(max(1, math.ceil(visual_width(b) / (cols_per_line - 3.0))) for b in bullets)
        return head_lines + sum_lines + bullet_lines
    combined = f"{badge_text}  {summary_text}".strip() if badge_text else summary_text
    return max(1, math.ceil(visual_width(combined) / cols_per_line))


def mask_skeleton(text: str) -> str:
    s = text
    # Strip fixed card badge prefixes so skeleton measures actual conclusion prose
    s = re.sub(r"^(?:3秒結論サマリー|3秒結論|3-SEC VERDICT|3-SEC)\s*", "", s)
    s = re.sub(r"^(?:結論|Bottom line)\s*[:：]\s*", "", s, flags=re.I)
    for pat in NAME_PATTERNS:
        s = pat.sub("<NAME>", s)
    for pat in NUM_PATTERNS:
        s = pat.sub("<NUM>", s)
    # Collapse repeated / punctuation-separated placeholders for strict structural grouping
    s = re.sub(r"(?:<NAME>\s*[/×・\-—–~〜,、]?\s*)+", "<NAME> ", s)
    s = re.sub(r"(?:<NUM>\s*[/×・\-—–~〜,、]?\s*)+", "<NUM> ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def audit_dist(dist_dir: Path) -> dict[str, Any]:
    pages: list[dict[str, Any]] = []
    skel_map: dict[str, list[str]] = defaultdict(list)

    for p in sorted(dist_dir.rglob("index.html")):
        if p.name.startswith("google"):
            continue
        raw = p.read_text(encoding="utf-8")
        if 'data-ui="3sec-summary-card"' not in raw:
            continue
        parser = VerdictCardParser()
        parser.feed(raw)
        if not parser.found:
            continue
        rel = p.relative_to(dist_dir).as_posix()
        url = "/" if rel == "index.html" else f"/{rel.removesuffix('index.html')}"
        is_en = url.startswith("/en/")

        badge_text = norm_ws(" ".join(parser.badge_parts))
        summary_text = norm_ws(" ".join(parser.summary_parts))
        card_text = norm_ws(" ".join(parser.card_parts))
        bullets = parser.bullets

        char_count = len(card_text)
        summary_char_count = len(summary_text)
        est_lines = estimate_lines_375(summary_text, badge_text, bullets, is_en)
        skeleton = mask_skeleton(summary_text)
        skel_map[skeleton].append(url)

        pages.append({
            "url": url,
            "lang": "en" if is_en else "ja",
            "char_count": char_count,
            "summary_char_count": summary_char_count,
            "bullet_count": len(bullets),
            "est_lines_375": est_lines,
            "over_120_chars": char_count > 120,
            "over_4_lines": est_lines > 4,
            "card_text": card_text,
            "summary_text": summary_text,
            "skeleton": skeleton,
        })

    dup_clusters = [
        {"count": len(urls), "skeleton": skel, "urls": urls}
        for skel, urls in sorted(skel_map.items(), key=lambda kv: (-len(kv[1]), kv[0]))
        if len(urls) >= 2
    ]
    max_cluster_size = max((len(urls) for urls in skel_map.values()), default=0)
    over_120 = [x for x in pages if x["over_120_chars"]]
    over_4 = [x for x in pages if x["over_4_lines"]]
    char_counts = [x["char_count"] for x in pages]
    line_counts = [x["est_lines_375"] for x in pages]

    summary = {
        "card_count": len(pages),
        "over_120_count": len(over_120),
        "over_4_lines_count": len(over_4),
        "max_char_count": max(char_counts) if char_counts else 0,
        "avg_char_count": round(sum(char_counts) / len(char_counts), 1) if char_counts else 0.0,
        "max_est_lines_375": max(line_counts) if line_counts else 0,
        "unique_skeleton_count": len(skel_map),
        "duplicate_cluster_count": len(dup_clusters),
        "duplicate_page_count": sum(c["count"] for c in dup_clusters),
        "max_cluster_size": max_cluster_size,
    }
    return {
        "summary": summary,
        "duplicate_clusters": dup_clusters,
        "over_120_pages": [{"url": x["url"], "char_count": x["char_count"], "est_lines_375": x["est_lines_375"]} for x in over_120],
        "over_4_lines_pages": [{"url": x["url"], "char_count": x["char_count"], "est_lines_375": x["est_lines_375"]} for x in over_4],
        "pages": pages,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Audit all 147 3-second verdict cards in dist/")
    ap.add_argument("--dist", default="dist", help="Path to built dist directory")
    ap.add_argument("--json-out", default="", help="Optional JSON report output path")
    ap.add_argument("--strict", action="store_true", help="Exit 1 on any violation")
    args = ap.parse_args()

    dist_dir = (ROOT / args.dist).resolve() if not Path(args.dist).is_absolute() else Path(args.dist)
    report = audit_dist(dist_dir)
    if args.json_out:
        out_p = Path(args.json_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    s = report["summary"]
    print(
        f"VERDICT_AUDIT: cards={s['card_count']} over_120={s['over_120_count']} "
        f"over_4_lines={s['over_4_lines_count']} max_chars={s['max_char_count']} "
        f"avg_chars={s['avg_char_count']} max_lines={s['max_est_lines_375']} "
        f"unique_skeletons={s['unique_skeleton_count']}/{s['card_count']} "
        f"dup_clusters={s['duplicate_cluster_count']} max_cluster={s['max_cluster_size']}"
    )
    for cl in report["duplicate_clusters"][:10]:
        print(f"  [DUP x{cl['count']}] {cl['skeleton'][:110]} (e.g. {cl['urls'][0]})")

    if args.strict:
        ok = (
            s["card_count"] == 147
            and s["over_120_count"] == 0
            and s["over_4_lines_count"] == 0
            and s["max_cluster_size"] <= 1
        )
        return 0 if ok else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
