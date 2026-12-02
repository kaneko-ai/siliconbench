#!/usr/bin/env python3
"""
SiliconBench Bing IndexNow 自動送信スクリプト（Python 3 標準ライブラリのみ）。

ビルド済みの dist/sitemap-index.xml（および配下の sitemap-*.xml）から全 URL を抽出し、
public/<key>.txt の整合性を検証したうえで IndexNow API へ送信ペイロードを送る。
--dry-run 指定時は HTTP 送信を行わず、検証結果と JSON ペイロードのみ出力する。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

DEFAULT_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev/"
DEFAULT_ENDPOINT = "https://api.indexnow.org/indexnow"
KEY_FILENAME_RE = re.compile(r"^[0-9a-f]{32}$")
OLD_DOMAIN = "siliconbench.pages.dev"


def discover_indexnow_key(public_dir: Path) -> tuple[str, Path]:
    """public/ 配下の 32 桁 hex IndexNow キーファイルを検出し、ファイル名と中身の一致を検証する。"""
    if not public_dir.is_dir():
        raise FileNotFoundError(f"public ディレクトリが見つかりません: {public_dir}")

    candidates = [
        p
        for p in sorted(public_dir.glob("*.txt"))
        if p.name != "robots.txt" and KEY_FILENAME_RE.match(p.stem)
    ]
    if not candidates:
        raise FileNotFoundError(f"IndexNow キーファイル（32桁 hex .txt）が見つかりません: {public_dir}")
    if len(candidates) > 1:
        raise ValueError(f"IndexNow キーファイルが複数存在します: {[c.name for c in candidates]}")

    key_path = candidates[0]
    content = key_path.read_text(encoding="utf-8").strip()
    if content != key_path.stem:
        raise ValueError(f"キーファイル名と内容が一致しません: {key_path.name} vs {content!r}")
    return content, key_path


def _parse_xml_locs(xml_path: Path) -> list[str]:
    """XML ファイル内のすべての <loc> 要素テキストを抽出する。"""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    locs: list[str] = []
    for elem in root.iter():
        if elem.tag.endswith("loc") and elem.text:
            locs.append(elem.text.strip())
    return locs


def extract_sitemap_urls(dist_dir: Path, expected_origin: str = DEFAULT_ORIGIN) -> list[str]:
    """dist/sitemap-index.xml 配下のサイトマップから全公開 URL を安全に抽出する。"""
    if not dist_dir.is_dir():
        raise FileNotFoundError(f"dist ディレクトリが見つかりません: {dist_dir}")

    origin_norm = expected_origin.rstrip("/") + "/"
    expected_host = urllib.parse.urlparse(origin_norm).netloc
    index_path = dist_dir / "sitemap-index.xml"
    if index_path.is_file():
        sitemap_locs = _parse_xml_locs(index_path)
        xml_files: list[Path] = []
        for sm_url in sitemap_locs:
            parsed = urllib.parse.urlparse(sm_url)
            if parsed.netloc != expected_host:
                raise ValueError(f"sitemap-index.xml に不正なホストが含まれています: {sm_url}")
            rel_name = Path(parsed.path).name
            sm_path = dist_dir / rel_name
            if not sm_path.is_file():
                raise FileNotFoundError(f"参照先のサイトマップが存在しません: {sm_path}")
            xml_files.append(sm_path)
    else:
        xml_files = sorted(dist_dir.glob("sitemap-*.xml"))

    if not xml_files:
        raise FileNotFoundError(f"サイトマップ XML が見つかりません: {dist_dir}")

    urls: list[str] = []
    seen: set[str] = set()
    for xml_path in xml_files:
        for url in _parse_xml_locs(xml_path):
            if OLD_DOMAIN in url.lower():
                raise ValueError(f"旧ドメイン URL が含まれています: {url}")
            if not url.startswith(origin_norm):
                raise ValueError(f"許可オリジン外の URL が含まれています: {url}")
            parsed = urllib.parse.urlparse(url)
            if parsed.path.startswith("/go/"):
                raise ValueError(f"アフィリエイト用 /go/ パスは送信対象外です: {url}")
            if url not in seen:
                seen.add(url)
                urls.append(url)

    if not urls:
        raise ValueError(f"サイトマップから有効な URL が 1 件も抽出できませんでした: {dist_dir}")
    return sorted(urls)


def build_indexnow_payload(
    *,
    host: str,
    key: str,
    key_location: str,
    url_list: list[str],
) -> dict[str, Any]:
    """IndexNow API（JSON POST）用の送信ペイロードを構築する。"""
    return {
        "host": host,
        "key": key,
        "keyLocation": key_location,
        "urlList": url_list,
    }


def submit_indexnow(endpoint: str, payload: dict[str, Any], timeout: int = 20) -> tuple[int, str]:
    """IndexNow API エンドポイントへ JSON ペイロードを POST 送信する。"""
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=data,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status if hasattr(resp, "status") else resp.getcode()
            body = resp.read().decode("utf-8", errors="replace").strip()
            return int(status), body
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"IndexNow HTTP {exc.code}: {err_body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"IndexNow 通信失敗: {exc}") from exc


def main(argv: list[str] | None = None) -> int:
    """CLI エントリポイント。"""
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=repo_root / "dist", help="ビルド済み dist ディレクトリ")
    parser.add_argument("--public", type=Path, default=repo_root / "public", help="静的公開 public ディレクトリ")
    parser.add_argument("--origin", default=DEFAULT_ORIGIN, help="サイト正規オリジン URL")
    parser.add_argument("--endpoint", default=DEFAULT_ENDPOINT, help="IndexNow API エンドポイント")
    parser.add_argument("--dry-run", action="store_true", help="送信せず検証とペイロード出力のみ行う")
    args = parser.parse_args(argv)

    key, key_path = discover_indexnow_key(args.public)
    dist_key_path = args.dist / key_path.name
    if not dist_key_path.is_file() or dist_key_path.read_text(encoding="utf-8").strip() != key:
        raise FileNotFoundError(f"ビルド済み dist に一致するキーファイルがありません: {dist_key_path}")

    origin_norm = args.origin.rstrip("/") + "/"
    host = urllib.parse.urlparse(origin_norm).netloc
    key_location = f"{origin_norm}{key_path.name}"
    urls = extract_sitemap_urls(args.dist, expected_origin=origin_norm)
    payload = build_indexnow_payload(host=host, key=key, key_location=key_location, url_list=urls)

    if args.dry_run:
        print(f"DRY-RUN IndexNow OK: host={host} key_file={key_path.name} urls={len(urls)}")
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    status, body = submit_indexnow(args.endpoint, payload)
    print(f"IndexNow SUBMITTED: status={status} urls={len(urls)} body={body or '<empty>'}")
    return 0 if status in (200, 202) else 1


if __name__ == "__main__":
    raise SystemExit(main())
