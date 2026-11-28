#!/usr/bin/env python3
"""
Cloudflare Radar API v4 から最新の公開実測データを取得し、
src/data/radarSnapshot.json に保存するスクリプト（標準ライブラリのみ使用）。

認証トークンは環境変数 CF_RADAR_TOKEN またはリポジトリ直下の .env から読み込み、
出力 JSON にトークン文字列を一切含めないことを書き出し前に検証する。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# 取得対象の Cloudflare Radar API v4 エンドポイント（HTTP 200 実在確認済み）
RADAR_ENDPOINTS: dict[str, str] = {
    "bot_class_global": "https://api.cloudflare.com/client/v4/radar/http/summary/bot_class?dateRange=28d",
    "bot_class_jp": "https://api.cloudflare.com/client/v4/radar/http/summary/bot_class?dateRange=28d&location=JP",
    "ai_bots_ua_global": "https://api.cloudflare.com/client/v4/radar/ai/bots/summary/user_agent?dateRange=28d",
    "ai_bots_ua_jp": "https://api.cloudflare.com/client/v4/radar/ai/bots/summary/user_agent?dateRange=28d&location=JP",
    "ai_bots_crawl_purpose": "https://api.cloudflare.com/client/v4/radar/ai/bots/summary/crawl_purpose?dateRange=28d",
    "bot_category_global": "https://api.cloudflare.com/client/v4/radar/bots/summary/bot_category?dateRange=28d",
    "outages_28d": "https://api.cloudflare.com/client/v4/radar/annotations/outages?dateRange=28d&limit=100",
}


def load_radar_token(env_path: Path) -> str:
    """環境変数または .env ファイルから CF_RADAR_TOKEN を取得する。"""
    token = os.environ.get("CF_RADAR_TOKEN", "").strip()
    if token:
        return token

    if env_path.exists():
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            if key.strip() == "CF_RADAR_TOKEN":
                cleaned = value.strip().strip('"').strip("'")
                if cleaned:
                    return cleaned

    raise RuntimeError(
        "CF_RADAR_TOKEN が見つかりません。環境変数または .env に設定してください。"
    )


def fetch_json(url: str, token: str, timeout: int = 20) -> dict[str, Any]:
    """Cloudflare Radar API へ GET リクエストを送り、検証済み JSON を返す。"""
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
            "User-Agent": "SiliconBench-RadarFetcher/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                raise RuntimeError(f"HTTP {resp.status} が返りました: {url}")
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300]
        raise RuntimeError(f"HTTP {exc.code} エラー ({url}): {body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"通信エラー ({url}): {exc.reason}") from exc

    if not payload.get("success"):
        raise RuntimeError(f"API success=false ({url}): {payload.get('errors')}")
    return payload


def sort_summary_items(
    summary: dict[str, str], *, other_last: bool = True
) -> list[dict[str, Any]]:
    """summary_0 の文字列パーセント値を丸め、降順リストへ整形する。"""
    items: list[dict[str, Any]] = []
    other_item: dict[str, Any] | None = None

    for name, raw_val in summary.items():
        entry = {"name": name, "pct": round(float(raw_val), 2)}
        if other_last and name.lower() == "other":
            other_item = entry
        else:
            items.append(entry)

    items.sort(key=lambda x: x["pct"], reverse=True)
    if other_item is not None:
        items.append(other_item)
    return items


def format_bot_class(payload: dict[str, Any]) -> dict[str, Any]:
    """Human / Bot トラフィック比率を整形する。"""
    summary = payload["result"]["summary_0"]
    return {
        "human": round(float(summary["human"]), 2),
        "bot": round(float(summary["bot"]), 2),
        "raw": summary,
    }


def format_outages(payload: dict[str, Any]) -> dict[str, Any]:
    """障害アノテーションの総件数・原因別内訳・直近イベントを整形する。"""
    annotations = payload["result"].get("annotations", [])
    cause_counter: Counter[str] = Counter()
    type_counter: Counter[str] = Counter()
    recent_events: list[dict[str, Any]] = []

    for idx, ann in enumerate(annotations):
        outage_info = ann.get("outage") or {}
        cause = outage_info.get("outageCause") or "UNKNOWN"
        outage_type = outage_info.get("outageType") or "UNKNOWN"
        cause_counter[cause] += 1
        type_counter[outage_type] += 1

        if idx < 8:
            entities: list[str] = []
            for ent in ann.get("entities") or []:
                ent_name = ent.get("entityName") or ent.get("entityValue") or ""
                ent_loc = ent.get("entityLocation") or ""
                if ent_name:
                    entities.append(f"{ent_name} ({ent_loc})" if ent_loc else ent_name)

            recent_events.append(
                {
                    "id": str(ann.get("id", "")),
                    "startDate": ann.get("startDate"),
                    "endDate": ann.get("endDate"),
                    "description": (ann.get("description") or "").strip(),
                    "cause": cause,
                    "type": outage_type,
                    "entities": entities,
                    "linkedUrl": ann.get("linkedUrl") or "",
                }
            )

    by_cause = [
        {"cause": cause, "count": count}
        for cause, count in cause_counter.most_common()
    ]
    by_type = [
        {"type": outage_type, "count": count}
        for outage_type, count in type_counter.most_common()
    ]

    return {
        "totalCount": len(annotations),
        "byCause": by_cause,
        "byType": by_type,
        "recentEvents": recent_events,
    }


def build_snapshot(raw_responses: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """取得済みレスポンス群から radarSnapshot.json 用データを構築する。"""
    global_meta = raw_responses["bot_class_global"]["result"]["meta"]
    date_ranges = global_meta.get("dateRange") or [{}]
    period = {
        "startTime": date_ranges[0].get("startTime"),
        "endTime": date_ranges[0].get("endTime"),
        "lastUpdated": global_meta.get("lastUpdated"),
    }

    return {
        "source": "Cloudflare Radar API v4",
        "fetchedAt": datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z"),
        "dateRangeParam": "28d",
        "period": period,
        "endpoints": RADAR_ENDPOINTS,
        "botClass": {
            "global": format_bot_class(raw_responses["bot_class_global"]),
            "jp": format_bot_class(raw_responses["bot_class_jp"]),
        },
        "aiBotsUserAgent": {
            "global": sort_summary_items(
                raw_responses["ai_bots_ua_global"]["result"]["summary_0"]
            ),
            "jp": sort_summary_items(
                raw_responses["ai_bots_ua_jp"]["result"]["summary_0"]
            ),
        },
        "aiBotsCrawlPurpose": sort_summary_items(
            raw_responses["ai_bots_crawl_purpose"]["result"]["summary_0"],
            other_last=False,
        ),
        "botCategory": sort_summary_items(
            raw_responses["bot_category_global"]["result"]["summary_0"]
        ),
        "outages": format_outages(raw_responses["outages_28d"]),
    }


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Cloudflare Radar API v4 の実測データを取得し JSON 保存する"
    )
    parser.add_argument("--env", type=Path, default=repo_root / ".env")
    parser.add_argument(
        "--out",
        type=Path,
        default=repo_root / "src" / "data" / "radarSnapshot.json",
    )
    args = parser.parse_args()

    try:
        token = load_radar_token(args.env.resolve())
        raw_responses = {
            key: fetch_json(url, token) for key, url in RADAR_ENDPOINTS.items()
        }
        snapshot = build_snapshot(raw_responses)
        serialized = json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n"

        # 安全アサーション: トークン文字列が絶対に出力へ混入しないこと
        if token in serialized or "cfut_" in serialized:
            raise AssertionError("出力 JSON に API トークンが含まれています。")

        out_path = args.out.resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(serialized, encoding="utf-8")

        print(f"OK: Cloudflare Radar スナップショットを保存しました → {out_path}")
        print(
            f"  Global Bot: {snapshot['botClass']['global']['bot']}% | "
            f"Japan Bot: {snapshot['botClass']['jp']['bot']}% | "
            f"Outages (28d): {snapshot['outages']['totalCount']}件"
        )
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
