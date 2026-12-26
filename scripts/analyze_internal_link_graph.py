#!/usr/bin/env python3
"""
SiliconBench 内部リンクグラフ静的解析スクリプト（Python 標準ライブラリのみ）。

dist/ 配下の全公開 HTML（google*.html 除外）を走査し、以下を機械検証する:
- ページ総数 (既定: 161 ページ)
- トップ (/) からの BFS クリック深度（全ページ <= 3）
- 孤立ページ（被リンク 0 件）== 0
- 到達不能ページ == 0
- 内部リンク切れ == 0
- TopicClusterNav 除外後の文脈被リンク集計
"""

from __future__ import annotations

import argparse
import json
import os
import pickle
import re
import sys
from collections import deque
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

EXPECTED_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev"
EXPECTED_PAGE_COUNT = 161
MAX_CLICK_DEPTH = 3


CLUSTER_NAV_ARIA_LABELS = frozenset({"関連ツール・ガイド導線", "Related tools and guides"})


_LINK_FAST_TOKEN_RE = re.compile(
    r"<!--.*?-->|<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>|<(/?)(main|section|a)\b([^>]*)>",
    re.S | re.I,
)
_LINK_ATTR_RE = re.compile(
    r'([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'=<>`]+))'
)


def _extract_attr_fast(attrs_str: str, name: str) -> str:
    if name not in attrs_str.lower():
        return ""
    for m in _LINK_ATTR_RE.finditer(attrs_str):
        if m.group(1).lower() == name:
            val = m.group(2) if m.group(2) is not None else (m.group(3) if m.group(3) is not None else (m.group(4) or ""))
            return html_unescape(val) if "&" in val else val
    return ""


from html import unescape as html_unescape


class LinkExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.all_links: list[str] = []
        self.in_main = False
        self.main_links: list[str] = []
        self.cluster_nav_stack: list[str] = []
        self.ctx_main_links: list[str] = []

    def feed(self, data: str) -> None:
        for m in _LINK_FAST_TOKEN_RE.finditer(data):
            tag = m.group(2)
            if tag is None:
                continue
            is_end = m.group(1) == "/"
            attrs_str = m.group(3) or ""
            t = tag.lower()
            if is_end:
                if t == "main":
                    self.in_main = False
                    self.cluster_nav_stack.clear()
                elif self.in_main and self.cluster_nav_stack and t == self.cluster_nav_stack[-1]:
                    self.cluster_nav_stack.pop()
                continue

            is_self_close = attrs_str.rstrip().endswith("/")
            if t == "main":
                if not is_self_close:
                    self.in_main = True
                continue
            if t == "section":
                if self.in_main:
                    if self.cluster_nav_stack:
                        if not is_self_close and self.cluster_nav_stack[-1] == "section":
                            self.cluster_nav_stack.append("section")
                    else:
                        label = _extract_attr_fast(attrs_str, "aria-label")
                        if label in CLUSTER_NAV_ARIA_LABELS and not is_self_close:
                            self.cluster_nav_stack.append("section")
                continue
            # t == "a"
            href = _extract_attr_fast(attrs_str, "href").strip()
            if href:
                self.all_links.append(href)
                if self.in_main:
                    self.main_links.append(href)
                    if not self.cluster_nav_stack:
                        self.ctx_main_links.append(href)

    def close(self) -> None:
        return None


def rel_to_url(rel_path: str) -> str:
    norm = rel_path.replace("\\", "/")
    if norm == "index.html":
        return "/"
    if norm.endswith("/index.html"):
        return "/" + norm[: -len("index.html")]
    return "/" + norm


def normalize_internal_href(raw_href: str, self_url: str) -> str | None:
    href = raw_href.strip()
    if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
        return None
    if href.startswith(EXPECTED_ORIGIN):
        href = href[len(EXPECTED_ORIGIN) :] or "/"
    elif href.startswith(("http://", "https://")):
        return None
    if not href.startswith("/") or href.startswith("/go/"):
        return None
    path_only = href.split("#", 1)[0].split("?", 1)[0] or "/"
    if path_only != "/" and not path_only.endswith("/") and "." not in Path(path_only).name:
        path_only += "/"
    if path_only == self_url:
        return None
    return path_only


def strip_cluster_nav(raw_html: str) -> str:
    return re.sub(
        r'<section\b[^>]*aria-label="(?:関連ツール・ガイド導線|Related tools and guides)"[^>]*>.*?</section>',
        "",
        raw_html,
        flags=re.S,
    )


def _fork_map(fn: Any, items: list[Any], max_workers: int = 4) -> list[Any]:
    n = len(items)
    nw = min(max_workers, os.cpu_count() or 1, n)
    if nw < 2 or not hasattr(os, "fork"):
        return [fn(x) for x in items]
    chunks = [items[i::nw] for i in range(nw)]
    children: list[tuple[int, int]] = []
    for chunk in chunks:
        r_fd, w_fd = os.pipe()
        pid = os.fork()
        if pid == 0:
            os.close(r_fd)
            try:
                res = [fn(x) for x in chunk]
                payload = pickle.dumps(res, protocol=pickle.HIGHEST_PROTOCOL)
                view = memoryview(payload)
                total = len(view)
                sent = 0
                while sent < total:
                    sent += os.write(w_fd, view[sent:])
            finally:
                os.close(w_fd)
                os._exit(0)
        os.close(w_fd)
        children.append((pid, r_fd))
    out: list[Any] = [None] * n
    for w_idx, (pid, r_fd) in enumerate(children):
        bufs: list[bytes] = []
        while True:
            b = os.read(r_fd, 65536)
            if not b:
                break
            bufs.append(b)
        os.close(r_fd)
        os.waitpid(pid, 0)
        chunk_res = pickle.loads(b"".join(bufs))
        for k, val in enumerate(chunk_res):
            out[w_idx + k * nw] = val
    return out


def _extract_page_links(item: tuple[str, str]) -> tuple[str, str, list[str], list[str], list[str]] | None:
    src_url, full_path = item
    fname = os.path.basename(full_path)
    with open(full_path, "r", encoding="utf-8", errors="ignore") as fh:
        raw = fh.read()
    if fname.startswith("google") and raw.lstrip().startswith("google-site-verification:"):
        return None
    p = LinkExtractor()
    p.feed(raw)
    return (src_url, full_path, p.all_links, p.main_links, p.ctx_main_links)


def analyze_graph(
    dist_dir: Path,
    expected_count: int = EXPECTED_PAGE_COUNT,
    max_depth_limit: int = MAX_CLICK_DEPTH,
    preextracted: list[tuple[str, str, list[str], list[str], list[str]]] | None = None,
) -> tuple[dict[str, Any], list[str]]:
    if preextracted is not None:
        extracted = preextracted
    else:
        dist_str = str(dist_dir)
        prefix_len = len(dist_str.rstrip(os.sep)) + 1
        page_jobs: list[tuple[str, str]] = []
        for cur_root, dirs, files in os.walk(dist_str):
            dirs.sort()
            for fn in sorted(files):
                if fn.endswith(".html"):
                    full = os.path.join(cur_root, fn)
                    rel = full[prefix_len:].replace(os.sep, "/")
                    page_jobs.append((rel_to_url(rel), full))
        page_jobs.sort(key=lambda x: x[0])

        extracted = [x for x in _fork_map(_extract_page_links, page_jobs) if x is not None]
    known_urls = {x[0] for x in extracted}
    adj_all: dict[str, set[str]] = {u: set() for u in known_urls}
    adj_main: dict[str, set[str]] = {u: set() for u in known_urls}
    inlinks_all: dict[str, set[str]] = {u: set() for u in known_urls}
    inlinks_ctx: dict[str, set[str]] = {u: set() for u in known_urls}
    broken_links: list[dict[str, str]] = []
    asset_cache: dict[str, bool] = {}

    for src_url, _full_path, all_links, main_links, ctx_main_links in extracted:
        for raw_href in all_links:
            target = normalize_internal_href(raw_href, src_url)
            if not target:
                continue
            if target in known_urls:
                adj_all[src_url].add(target)
                inlinks_all[target].add(src_url)
            else:
                ok = asset_cache.get(target)
                if ok is None:
                    trimmed = target.lstrip("/")
                    ok = (dist_dir / trimmed).is_file() or (dist_dir / trimmed / "index.html").is_file()
                    asset_cache[target] = ok
                if not ok:
                    broken_links.append({"source": src_url, "href": raw_href})

        for raw_href in main_links:
            target = normalize_internal_href(raw_href, src_url)
            if target and target in known_urls:
                adj_main[src_url].add(target)

        for raw_href in ctx_main_links:
            target = normalize_internal_href(raw_href, src_url)
            if target and target in known_urls:
                inlinks_ctx[target].add(src_url)

    # BFS click depth from "/" using full rendered links (header + main + nav + footer)
    depth: dict[str, int] = {}
    if "/" in known_urls:
        depth["/"] = 0
        q: deque[str] = deque(["/"])
        while q:
            cur = q.popleft()
            for nxt in sorted(adj_all[cur]):
                if nxt not in depth:
                    depth[nxt] = depth[cur] + 1
                    q.append(nxt)

    unreachable = sorted(u for u in known_urls if u not in depth)
    orphans = sorted(u for u in known_urls if u != "/" and len(inlinks_all[u]) == 0)
    deep_pages = sorted(
        [{"url": u, "depth": d} for u, d in depth.items() if d > max_depth_limit],
        key=lambda x: (-x["depth"], x["url"]),
    )

    depth_hist: dict[str, int] = {}
    for d in depth.values():
        key = str(d)
        depth_hist[key] = depth_hist.get(key, 0) + 1

    violations: list[str] = []
    if expected_count > 0 and len(known_urls) != expected_count:
        violations.append(f"ページ数不一致: {len(known_urls)} != {expected_count}")
    if orphans:
        violations.append(f"孤立ページ（被リンク0）検出: {len(orphans)} 件 -> {orphans[:10]}")
    if unreachable:
        violations.append(f"トップから到達不能ページ検出: {len(unreachable)} 件 -> {unreachable[:10]}")
    if deep_pages:
        violations.append(f"クリック深度 > {max_depth_limit} のページ検出: {len(deep_pages)} 件 -> {deep_pages[:10]}")
    if broken_links:
        violations.append(f"内部リンク切れ検出: {len(broken_links)} 件 -> {broken_links[:10]}")

    max_depth = max(depth.values()) if depth else -1
    report: dict[str, Any] = {
        "summary": {
            "status": "PASS" if not violations else "FAIL",
            "total_pages": len(known_urls),
            "orphan_count": len(orphans),
            "unreachable_count": len(unreachable),
            "max_click_depth": max_depth,
            "max_depth_limit": max_depth_limit,
            "deep_page_count": len(deep_pages),
            "broken_link_count": len(broken_links),
            "total_edges": sum(len(v) for v in adj_all.values()),
            "avg_inlinks": round(sum(len(v) for v in inlinks_all.values()) / max(1, len(known_urls)), 2),
            "min_inlinks_excl_home": min((len(inlinks_all[u]) for u in known_urls if u != "/"), default=0),
            "min_contextual_inlinks_excl_home": min((len(inlinks_ctx[u]) for u in known_urls if u != "/"), default=0),
        },
        "depth_histogram": depth_hist,
        "orphans": orphans,
        "unreachable": unreachable,
        "deep_pages": deep_pages,
        "broken_links": broken_links,
        "violations": violations,
    }
    return report, violations


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    ap = argparse.ArgumentParser(description="Analyze SiliconBench internal link graph and BFS click depth.")
    ap.add_argument("--dist", type=Path, default=repo_root / "dist")
    ap.add_argument("--json-out", type=Path, default=Path("/tmp/ag-artifacts/internal_link_graph.json"))
    ap.add_argument("--expected-count", type=int, default=EXPECTED_PAGE_COUNT)
    ap.add_argument("--max-depth", type=int, default=MAX_CLICK_DEPTH)
    args = ap.parse_args()

    report, violations = analyze_graph(args.dist.resolve(), args.expected_count, args.max_depth)
    args.json_out.parent.mkdir(parents=True, exist_ok=True)
    args.json_out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    s = report["summary"]
    print(
        f"LINK_GRAPH: status={s['status']} pages={s['total_pages']} edges={s['total_edges']} "
        f"orphans={s['orphan_count']} unreachable={s['unreachable_count']} "
        f"max_depth={s['max_click_depth']} (limit={s['max_depth_limit']}) "
        f"broken={s['broken_link_count']} hist={report['depth_histogram']}"
    )
    if violations:
        for v in violations:
            print(f"  [FAIL] {v}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
