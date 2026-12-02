#!/usr/bin/env python3
"""
SiliconBench ゼロコスト・クリックアトリビューション集計スクリプト。

Cloudflare Worker (`worker/index.js`) が吐き出す構造化 JSON ログ
（wrangler tail --format json / JSONL）および KV 日次バケットエクスポートを
ローカルで日次集計し、DASHBOARD.html 連携用 JSON を生成する。

個人情報保護方針（Zero-PII）:
  仮に入力ログに ip / user_agent / cookie 等の余分な項目が含まれていても完全に破棄し、
  ホワイトリスト項目 (date, slug, ref, lang, count) のみを集計する。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SLUG_RE = re.compile(r"^[a-z0-9-]+$")
KV_KEY_RE = re.compile(r"^clicks:(\d{4}-\d{2}-\d{2})\|([a-z0-9-]+)\|(ja|en)\|(.+)$")

SAMPLE_EVENTS: list[dict[str, Any]] = [
    {
        "type": "sb_click",
        "v": 1,
        "ts": "2026-12-02T09:15:00.000Z",
        "date": "2026-12-02",
        "slug": "mac-mini-m4-refurb",
        "ref": "/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/",
        "lang": "ja",
    },
    {
        "type": "sb_click",
        "v": 1,
        "ts": "2026-12-02T10:30:00.000Z",
        "date": "2026-12-02",
        "slug": "xserver-vps",
        "ref": "/compatibility/m4-16gb-llama-33-70b-q4-k-m/",
        "lang": "ja",
    },
    {
        "type": "sb_click",
        "v": 1,
        "ts": "2026-12-02T12:00:00.000Z",
        "date": "2026-12-02",
        "slug": "rakuten-m4-mac-mini",
        "ref": "/en/compatibility/m4-pro-48gb-qwen25-32b-q4-k-m/",
        "lang": "en",
    },
]


def _normalize_ref(raw_ref: Any) -> str:
    ref = str(raw_ref or "direct").strip()
    if not ref:
        return "direct"
    ref = ref.split("#", 1)[0].split("?", 1)[0][:120]
    return ref or "direct"


def _normalize_event(raw: dict[str, Any], allowed_slugs: set[str] | None) -> tuple[str, str, str, str, int] | None:
    """単一 sb_click オブジェクトを検証・正規化して (date, slug, lang, ref, count) を返す。"""
    if raw.get("type") != "sb_click":
        return None
    slug = str(raw.get("slug") or "").strip()
    if not SLUG_RE.match(slug):
        return None
    if allowed_slugs is not None and slug not in allowed_slugs:
        return None

    date_str = str(raw.get("date") or "").strip()
    if not DATE_RE.match(date_str):
        ts = str(raw.get("ts") or "").strip()
        if len(ts) >= 10 and DATE_RE.match(ts[:10]):
            date_str = ts[:10]
        else:
            return None

    lang = str(raw.get("lang") or "ja").strip().lower()
    if lang not in ("ja", "en"):
        lang = "ja"

    ref = _normalize_ref(raw.get("ref"))
    count_raw = raw.get("count", 1)
    try:
        count = int(count_raw)
    except (TypeError, ValueError):
        count = 1
    if count <= 0:
        return None
    return (date_str, slug, lang, ref, count)


def _extract_events_from_object(obj: Any, allowed_slugs: set[str] | None) -> list[tuple[str, str, str, str, int]]:
    results: list[tuple[str, str, str, str, int]] = []
    if isinstance(obj, list):
        for item in obj:
            results.extend(_extract_events_from_object(item, allowed_slugs))
        return results

    if not isinstance(obj, dict):
        return results

    # パターン1: 直接 sb_click オブジェクト
    direct = _normalize_event(obj, allowed_slugs)
    if direct is not None:
        results.append(direct)
        return results

    # パターン2: wrangler tail --format json のログ構造 (logs: [{ message: ["{\"type\":\"sb_click\"...}"] }])
    logs = obj.get("logs")
    if isinstance(logs, list):
        for entry in logs:
            if not isinstance(entry, dict):
                continue
            msgs = entry.get("message")
            msg_list = msgs if isinstance(msgs, list) else [msgs]
            for msg in msg_list:
                if isinstance(msg, dict):
                    results.extend(_extract_events_from_object(msg, allowed_slugs))
                elif isinstance(msg, str):
                    try:
                        parsed = json.loads(msg)
                        results.extend(_extract_events_from_object(parsed, allowed_slugs))
                    except json.JSONDecodeError:
                        pass

    # パターン3: KV エクスポートマップ ({"clicks:2026-12-02|xserver-vps|ja|/compatibility/": "4"} 等)
    for k, v in obj.items():
        if not isinstance(k, str):
            continue
        m = KV_KEY_RE.match(k)
        if not m:
            continue
        date_str, slug, lang, raw_ref = m.groups()
        if allowed_slugs is not None and slug not in allowed_slugs:
            continue
        try:
            cnt = int(v)
        except (TypeError, ValueError):
            continue
        if cnt > 0:
            results.append((date_str, slug, lang, _normalize_ref(raw_ref), cnt))

    return results


def parse_log_text(text: str, allowed_slugs: set[str] | None = None) -> list[tuple[str, str, str, str, int]]:
    """JSON 全体・JSONL・wrangler tail 混在テキストから正規化済みクリックタプルを抽出する。"""
    stripped = text.strip()
    if not stripped:
        return []

    # まず単一 JSON ドキュメントとして解釈を試みる
    try:
        parsed_full = json.loads(stripped)
        return _extract_events_from_object(parsed_full, allowed_slugs)
    except json.JSONDecodeError:
        pass

    # JSONL（1行1オブジェクト）またはテキスト混在行から JSON 部分を抽出
    events: list[tuple[str, str, str, str, int]] = []
    for line in stripped.splitlines():
        s = line.strip()
        if not s:
            continue
        idx = s.find("{")
        if idx == -1:
            continue
        candidate = s[idx:]
        try:
            obj = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        events.extend(_extract_events_from_object(obj, allowed_slugs))
    return events


def aggregate_events(
    events: list[tuple[str, str, str, str, int]],
    generated_at: str | None = None,
) -> dict[str, Any]:
    """クリックイベント一覧を日次・slug別・参照元別・言語別へ集計する。"""
    total_clicks = 0
    by_date: dict[str, int] = defaultdict(int)
    by_slug: dict[str, int] = defaultdict(int)
    by_ref: dict[str, int] = defaultdict(int)
    by_lang: dict[str, int] = defaultdict(int)
    daily_breakdown: dict[tuple[str, str, str, str], int] = defaultdict(int)

    for date_str, slug, lang, ref, count in events:
        total_clicks += count
        by_date[date_str] += count
        by_slug[slug] += count
        by_ref[ref] += count
        by_lang[lang] += count
        daily_breakdown[(date_str, slug, lang, ref)] += count

    sorted_slugs = sorted(by_slug.items(), key=lambda kv: (-kv[1], kv[0]))
    sorted_refs = sorted(by_ref.items(), key=lambda kv: (-kv[1], kv[0]))
    sorted_dates = sorted(by_date.items(), key=lambda kv: kv[0])

    breakdown_rows = [
        {"date": d, "slug": s, "lang": l, "ref": r, "clicks": c}
        for (d, s, l, r), c in sorted(daily_breakdown.items(), key=lambda kv: (kv[0][0], -kv[1], kv[0][1]))
    ]

    latest_date = sorted_dates[-1][0] if sorted_dates else None
    latest_clicks = sorted_dates[-1][1] if sorted_dates else 0

    return {
        "schema_version": "siliconbench-clicks-v1",
        "privacy_policy": "zero-pii-no-ip-no-cookie",
        "generated_at": generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total_clicks": total_clicks,
        "unique_slugs": len(by_slug),
        "unique_refs": len(by_ref),
        "daily": [{"date": d, "clicks": c} for d, c in sorted_dates],
        "by_slug": [{"slug": s, "clicks": c} for s, c in sorted_slugs],
        "by_ref": [{"ref": r, "clicks": c} for r, c in sorted_refs],
        "by_lang": dict(sorted(by_lang.items())),
        "rows": breakdown_rows,
        "dashboard_kpis": {
            "total_clicks": total_clicks,
            "latest_date": latest_date,
            "latest_date_clicks": latest_clicks,
            "top_slug": sorted_slugs[0][0] if sorted_slugs else None,
            "top_slug_clicks": sorted_slugs[0][1] if sorted_slugs else 0,
            "top_ref": sorted_refs[0][0] if sorted_refs else None,
            "top_ref_clicks": sorted_refs[0][1] if sorted_refs else 0,
        },
    }


def load_allowed_slugs(affiliate_json: Path) -> set[str] | None:
    if not affiliate_json.is_file():
        return None
    data = json.loads(affiliate_json.read_text(encoding="utf-8"))
    return {
        k
        for k, v in data.items()
        if isinstance(v, dict) and (v.get("isAffiliate") or v.get("useGoRedirect"))
    }


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="SiliconBench ゼロPIIクリック計測ログの日次集計")
    parser.add_argument(
        "--input",
        type=Path,
        action="append",
        default=[],
        help="wrangler tail JSONL / KV エクスポート JSON ファイル（複数指定可）",
    )
    parser.add_argument(
        "--sample",
        action="store_true",
        help="内蔵サンプルイベントで動作確認用の集計を生成する",
    )
    parser.add_argument(
        "--affiliate-json",
        type=Path,
        default=repo_root / "src" / "data" / "affiliateLinks.json",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=repo_root / "reports" / "click_metrics_daily.json",
    )
    args = parser.parse_args()

    allowed_slugs = load_allowed_slugs(args.affiliate_json.resolve())
    all_events: list[tuple[str, str, str, str, int]] = []

    if args.sample:
        all_events.extend(_extract_events_from_object(SAMPLE_EVENTS, allowed_slugs))

    for inp in args.input:
        inp_path = inp.resolve()
        if not inp_path.is_file():
            print(f"ERROR: 入力ファイルが見つかりません: {inp_path}", file=sys.stderr)
            return 1
        all_events.extend(parse_log_text(inp_path.read_text(encoding="utf-8"), allowed_slugs))

    payload = aggregate_events(all_events)
    out_path: Path = args.out.resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"AGGREGATED: {payload['total_clicks']} clicks across {payload['unique_slugs']} slugs -> {out_path}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
