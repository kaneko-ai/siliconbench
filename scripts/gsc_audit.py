#!/usr/bin/env python3
"""
SiliconBench Google Search Console (GSC) 全160ページ診断・リライト機会抽出スクリプト。

Python 3 標準ライブラリのみ（追加パッケージ不要）で Windows / macOS 両対応。
読み取り専用スコープ（webmasters.readonly）のみを使用し、以下を自動実行する:
  (a) dist/ または sitemap-*.xml から全160 URLを抽出し、URL Inspection API でインデックス状況を一括確認
  (b) Search Analytics API（直近90日）から平均順位 8〜20 位のページと、
      <title>・本文最初の <h2> に未収録の検索クエリを表示回数順に抽出
  (c) 結果をローカル専用レポート（.gitignore 対象: reports/gsc_audit_report.{md,json}）へ出力
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable

SITE_ORIGIN = "https://siliconbench.kanekiti1125.workers.dev"
DEFAULT_SITE_URL = f"{SITE_ORIGIN}/"
READONLY_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"
DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token"
INSPECT_ENDPOINT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"
SEARCH_ANALYTICS_TMPL = "https://www.googleapis.com/webmasters/v3/sites/{site}/searchAnalytics/query"

# RFC 8017 Section 9.2 EMSA-PKCS1-v1_5 SHA-256 DigestInfo プレフィックス
_SHA256_DIGEST_INFO_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")

# 本文最初の <h2> 抽出時に無視するサイドバー・装飾領域
_SKIP_HEADING_CONTAINERS = frozenset({"aside", "nav", "header", "footer", "script", "style", "svg"})

TransportFn = Callable[[str, str, dict[str, str], bytes | None], tuple[int, bytes]]


def _b64url(data: bytes) -> str:
    """パディングなしの Base64url 文字列へ変換する。"""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _read_der_element(data: bytes, offset: int) -> tuple[int, bytes, int]:
    """DER エンコード要素 (tag, value_bytes, next_offset) を 1 件読み取る。"""
    if offset >= len(data):
        raise ValueError("DER データの終端を超過しました。")
    tag = data[offset]
    offset += 1
    if offset >= len(data):
        raise ValueError("DER 長さバイトが欠損しています。")
    first_len = data[offset]
    offset += 1
    if first_len < 0x80:
        length = first_len
    else:
        num_bytes = first_len & 0x7F
        if num_bytes == 0 or offset + num_bytes > len(data):
            raise ValueError("DER 長さフィールドが不正です。")
        length = int.from_bytes(data[offset : offset + num_bytes], "big")
        offset += num_bytes
    end = offset + length
    if end > len(data):
        raise ValueError("DER 値領域がデータ長を超過しています。")
    return tag, data[offset:end], end


def _parse_rsa_private_key_pem(pem_text: str) -> tuple[int, int, int]:
    """PKCS#8 または PKCS#1 の RSA 秘密鍵 PEM から (modulus n, publicExponent e, privateExponent d) を抽出する。"""
    lines = [
        line.strip()
        for line in pem_text.strip().splitlines()
        if line.strip() and not line.strip().startswith("-----")
    ]
    if not lines:
        raise ValueError("RSA 秘密鍵 PEM が空です。")
    der = base64.b64decode("".join(lines))

    outer_tag, outer_val, _ = _read_der_element(der, 0)
    if outer_tag != 0x30:
        raise ValueError("秘密鍵のルート要素が DER SEQUENCE ではありません。")

    # 1番目の要素: version (INTEGER)
    t1, _, pos = _read_der_element(outer_val, 0)
    if t1 != 0x02:
        raise ValueError("秘密鍵バージョンが DER INTEGER ではありません。")

    # 2番目の要素が SEQUENCE なら PKCS#8、INTEGER なら PKCS#1
    t2, v2, pos2 = _read_der_element(outer_val, pos)
    if t2 == 0x30:
        # PKCS#8 PrivateKeyInfo -> 3番目の OCTET STRING 内に PKCS#1 RSAPrivateKey が格納される
        t3, pkcs1_der, _ = _read_der_element(outer_val, pos2)
        if t3 != 0x04:
            raise ValueError("PKCS#8 privateKey が OCTET STRING ではありません。")
        inner_tag, rsa_seq, _ = _read_der_element(pkcs1_der, 0)
        if inner_tag != 0x30:
            raise ValueError("PKCS#1 RSAPrivateKey が SEQUENCE ではありません。")
        _, _, p = _read_der_element(rsa_seq, 0)  # version
        tn, vn, p = _read_der_element(rsa_seq, p)
        te, ve, p = _read_der_element(rsa_seq, p)
        td, vd, _ = _read_der_element(rsa_seq, p)
    elif t2 == 0x02:
        # PKCS#1 RSAPrivateKey 直接形式
        tn, vn = t2, v2
        te, ve, p = _read_der_element(outer_val, pos2)
        td, vd, _ = _read_der_element(outer_val, p)
    else:
        raise ValueError(f"未対応の秘密鍵構造です (tag=0x{t2:02x})。")

    if tn != 0x02 or te != 0x02 or td != 0x02:
        raise ValueError("RSA パラメータ (n, e, d) の DER 型が不正です。")

    n = int.from_bytes(vn, "big")
    e = int.from_bytes(ve, "big")
    d = int.from_bytes(vd, "big")
    if n <= 0 or e <= 0 or d <= 0:
        raise ValueError("RSA パラメータ値が不正です。")
    return n, e, d


def sign_rs256_jwt(header: dict[str, Any], claims: dict[str, Any], pem_private_key: str) -> str:
    """標準ライブラリのみで RS256（RSASSA-PKCS1-v1_5 SHA-256）JWT 署名を生成・自己検証する。"""
    n, e, d = _parse_rsa_private_key_pem(pem_private_key)
    header_b64 = _b64url(json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    claims_b64 = _b64url(json.dumps(claims, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    signing_input = f"{header_b64}.{claims_b64}".encode("ascii")

    digest = hashlib.sha256(signing_input).digest()
    t_bytes = _SHA256_DIGEST_INFO_PREFIX + digest
    k = (n.bit_length() + 7) // 8
    if k < len(t_bytes) + 11:
        raise ValueError("RSA 鍵長が RS256 署名に必要な最小長を満たしていません。")

    ps = b"\xff" * (k - len(t_bytes) - 3)
    em = b"\x00\x01" + ps + b"\x00" + t_bytes
    em_int = int.from_bytes(em, "big")
    sig_int = pow(em_int, d, n)

    # 署名直後に公開指数 e で自己検証し、壊れた署名の送出を防止する
    if pow(sig_int, e, n) != em_int:
        raise ValueError("RS256 署名の自己検証に失敗しました。")

    sig_b64 = _b64url(sig_int.to_bytes(k, "big"))
    return f"{header_b64}.{claims_b64}.{sig_b64}"


def default_http_transport(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes | None = None,
    timeout: int = 30,
) -> tuple[int, bytes]:
    """urllib.request による標準 HTTP 送信関数。"""
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(resp.status), resp.read()
    except urllib.error.HTTPError as exc:
        err_body = exc.read() if hasattr(exc, "read") else b""
        return int(exc.code), err_body


def resolve_credentials_path(cli_path: Path | None, repo_root: Path) -> Path | None:
    """CLI 引数または環境変数 GSC_SERVICE_ACCOUNT_JSON から認証 JSON パスを解決し、Git 追跡混入を拒否する。"""
    raw = str(cli_path) if cli_path is not None else os.environ.get("GSC_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        return None
    resolved = Path(raw).expanduser().resolve()
    if not resolved.is_file():
        raise FileNotFoundError(f"GSC サービスアカウント JSON が見つかりません: {resolved.name}")

    # リポジトリ内への誤配置・Git 追跡を検査する
    try:
        resolved.relative_to(repo_root.resolve())
        inside_repo = True
    except ValueError:
        inside_repo = False

    if inside_repo:
        proc = subprocess.run(
            ["git", "ls-files", "--error-unmatch", str(resolved)],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode == 0:
            raise ValueError(
                "安全停止: 認証 JSON ファイルが Git 追跡対象になっています。リポジトリ外ディレクトリへ移動してください。"
            )
        print(
            "警告: 認証 JSON がリポジトリ内に配置されています（.gitignore 対象）。リポジトリ外フォルダへの隔離を推奨します。",
            file=sys.stderr,
        )
    return resolved


def load_service_account_json(key_path: Path) -> dict[str, Any]:
    """サービスアカウント JSON を読み込み、必須フィールドを検証する。"""
    data = json.loads(key_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("サービスアカウント JSON のルートがオブジェクトではありません。")
    for field in ("client_email", "private_key"):
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise ValueError(f"サービスアカウント JSON に必須フィールド '{field}' がありません。")
    return data


def fetch_access_token(
    sa_info: dict[str, Any],
    *,
    transport: TransportFn = default_http_transport,
    now_epoch: int | None = None,
) -> str:
    """サービスアカウント鍵で webmasters.readonly スコープのアクセストークンを取得する。"""
    iat = int(time.time()) if now_epoch is None else int(now_epoch)
    token_uri = str(sa_info.get("token_uri") or DEFAULT_TOKEN_URI).strip()
    header: dict[str, Any] = {"alg": "RS256", "typ": "JWT"}
    if sa_info.get("private_key_id"):
        header["kid"] = str(sa_info["private_key_id"])
    claims = {
        "iss": sa_info["client_email"].strip(),
        "scope": READONLY_SCOPE,
        "aud": token_uri,
        "iat": iat,
        "exp": iat + 3600,
    }
    assertion = sign_rs256_jwt(header, claims, sa_info["private_key"])
    form_body = urllib.parse.urlencode(
        {
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": assertion,
        }
    ).encode("utf-8")
    status, resp_bytes = transport(
        "POST",
        token_uri,
        {"Content-Type": "application/x-www-form-urlencoded"},
        form_body,
    )
    if status != 200:
        raise RuntimeError(f"Google OAuth2 トークン取得に失敗しました (HTTP {status})")
    payload = json.loads(resp_bytes.decode("utf-8"))
    token = str(payload.get("access_token") or "").strip()
    if not token:
        raise RuntimeError("OAuth2 レスポンスに access_token が含まれていません。")
    return token


def classify_url_group(url: str, site_origin: str = SITE_ORIGIN) -> str:
    """URL を自動生成互換表 112 ページ ('compat_112') と主力 48 ページ ('core_48') へ分類する。"""
    path = url.removeprefix(site_origin.rstrip("/"))
    if not path.startswith("/"):
        path = "/" + path
    if (path.startswith("/compatibility/") and path != "/compatibility/") or (
        path.startswith("/en/compatibility/") and path != "/en/compatibility/"
    ):
        return "compat_112"
    return "core_48"


def collect_target_urls(dist_dir: Path, site_origin: str = SITE_ORIGIN) -> list[str]:
    """dist/sitemap-*.xml（未存在時は dist/**/index.html）から全正規 URL を重複なく収集する。"""
    origin = site_origin.rstrip("/")
    urls: list[str] = []
    if dist_dir.is_dir():
        sitemaps = sorted(p for p in dist_dir.glob("sitemap-*.xml") if p.name != "sitemap-index.xml")
        for sm in sitemaps:
            root = ET.fromstring(sm.read_text(encoding="utf-8"))
            for elem in root.iter():
                if elem.tag.endswith("loc") and elem.text:
                    u = elem.text.strip()
                    if u and u not in urls:
                        urls.append(u)
        if not urls:
            for hf in sorted(dist_dir.rglob("index.html")):
                rel = hf.relative_to(dist_dir).as_posix()
                path = "/" if rel == "index.html" else "/" + rel.removesuffix("index.html")
                u = f"{origin}{path}"
                if u not in urls:
                    urls.append(u)
    return sorted(urls)


class _TitleAndFirstH2Parser(HTMLParser):
    """HTML から <title> と <main> 内（サイドバー・装飾除く）の最初の <h2> を抽出するパーサー。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._in_head = False
        self._in_main = False
        self._skip_depth = 0
        self._svg_depth = 0
        self._in_title = False
        self._in_first_h2 = False
        self._title_parts: list[str] = []
        self._h2_parts: list[str] = []
        self.title = ""
        self.first_h2 = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "head":
            self._in_head = True
        elif t == "main":
            self._in_main = True
        elif t == "svg":
            self._svg_depth += 1
        elif t in _SKIP_HEADING_CONTAINERS and self._in_main:
            self._skip_depth += 1
        elif t == "title" and self._in_head and self._svg_depth == 0 and not self.title:
            self._in_title = True
            self._title_parts = []
        elif t == "h2" and self._in_main and self._skip_depth == 0 and not self.first_h2:
            self._in_first_h2 = True
            self._h2_parts = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "head":
            self._in_head = False
        elif t == "main":
            self._in_main = False
        elif t == "svg" and self._svg_depth > 0:
            self._svg_depth -= 1
        elif t in _SKIP_HEADING_CONTAINERS and self._in_main and self._skip_depth > 0:
            self._skip_depth -= 1
        elif t == "title" and self._in_title:
            self.title = " ".join("".join(self._title_parts).split())
            self._in_title = False
        elif t == "h2" and self._in_first_h2:
            self.first_h2 = " ".join("".join(self._h2_parts).split())
            self._in_first_h2 = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_parts.append(data)
        elif self._in_first_h2:
            self._h2_parts.append(data)


def extract_page_headings_map(
    dist_dir: Path,
    urls: list[str],
    site_origin: str = SITE_ORIGIN,
) -> dict[str, dict[str, str]]:
    """各 URL に対応する dist HTML の <title> と本文最初の <h2> を抽出する。"""
    origin = site_origin.rstrip("/")
    result: dict[str, dict[str, str]] = {}
    for url in urls:
        rel = url.removeprefix(origin).strip("/")
        html_path = dist_dir / "index.html" if not rel else dist_dir / rel / "index.html"
        if not html_path.is_file():
            result[url] = {"title": "", "first_h2": ""}
            continue
        parser = _TitleAndFirstH2Parser()
        parser.feed(html_path.read_text(encoding="utf-8", errors="replace"))
        parser.close()
        result[url] = {"title": parser.title, "first_h2": parser.first_h2}
    return result


def normalize_match_text(text: str) -> str:
    """検索クエリ突合用に小文字化・全角スペース正規化・連続空白圧縮を行う。"""
    cleaned = text.replace("\u3000", " ").lower()
    return " ".join(cleaned.split())


def is_query_missing_from_headings(query: str, title: str, first_h2: str) -> tuple[bool, list[str]]:
    """クエリが <title>・本文最初の <h2> の双方に未収録かどうかと、未収録トークン一覧を返す。"""
    norm_q = normalize_match_text(query)
    if not norm_q:
        return False, []
    norm_title = normalize_match_text(title)
    norm_h2 = normalize_match_text(first_h2)
    combined = f"{norm_title} {norm_h2}"

    if norm_q in norm_title or norm_q in norm_h2:
        return False, []

    tokens = [tok for tok in re.split(r"[\s/・|｜,:：()（）]+", norm_q) if len(tok) >= 2]
    missing_tokens = [tok for tok in tokens if tok not in combined]
    return True, missing_tokens


def inspect_urls(
    urls: list[str],
    *,
    site_url: str,
    access_token: str,
    site_origin: str = SITE_ORIGIN,
    transport: TransportFn = default_http_transport,
    throttle_sec: float = 0.05,
) -> dict[str, Any]:
    """URL Inspection API で全 URL のインデックス状況を一括診断する。"""
    rows: list[dict[str, Any]] = []
    coverage_counts: dict[str, int] = {}

    for idx, url in enumerate(urls):
        group = classify_url_group(url, site_origin=site_origin)
        payload = json.dumps(
            {
                "inspectionUrl": url,
                "siteUrl": site_url,
                "languageCode": "ja",
            }
        ).encode("utf-8")
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json; charset=utf-8",
        }
        try:
            status, body = transport("POST", INSPECT_ENDPOINT, headers, payload)
            if status == 200:
                data = json.loads(body.decode("utf-8"))
                idx_res = (data.get("inspectionResult") or {}).get("indexStatusResult") or {}
                verdict = str(idx_res.get("verdict") or "VERDICT_UNSPECIFIED")
                coverage = str(idx_res.get("coverageState") or "UNKNOWN")
                indexing_state = str(idx_res.get("indexingState") or "")
                fetch_state = str(idx_res.get("pageFetchState") or "")
                robots_state = str(idx_res.get("robotsTxtState") or "")
                google_canonical = str(idx_res.get("googleCanonical") or "")
                last_crawl = str(idx_res.get("lastCrawlTime") or "")
                is_indexed = verdict == "PASS"
                row = {
                    "url": url,
                    "path": url.removeprefix(site_origin.rstrip("/")) or "/",
                    "group": group,
                    "verdict": verdict,
                    "is_indexed": is_indexed,
                    "coverage_state": coverage,
                    "indexing_state": indexing_state,
                    "page_fetch_state": fetch_state,
                    "robots_txt_state": robots_state,
                    "google_canonical": google_canonical,
                    "last_crawl_time": last_crawl,
                    "error": "",
                }
            else:
                coverage = f"HTTP_{status}"
                row = {
                    "url": url,
                    "path": url.removeprefix(site_origin.rstrip("/")) or "/",
                    "group": group,
                    "verdict": "ERROR",
                    "is_indexed": False,
                    "coverage_state": coverage,
                    "indexing_state": "",
                    "page_fetch_state": "",
                    "robots_txt_state": "",
                    "google_canonical": "",
                    "last_crawl_time": "",
                    "error": f"HTTP {status}",
                }
        except Exception as exc:  # noqa: BLE001
            coverage = "TRANSPORT_ERROR"
            row = {
                "url": url,
                "path": url.removeprefix(site_origin.rstrip("/")) or "/",
                "group": group,
                "verdict": "ERROR",
                "is_indexed": False,
                "coverage_state": coverage,
                "indexing_state": "",
                "page_fetch_state": "",
                "robots_txt_state": "",
                "google_canonical": "",
                "last_crawl_time": "",
                "error": type(exc).__name__,
            }

        rows.append(row)
        coverage_counts[coverage] = coverage_counts.get(coverage, 0) + 1
        if throttle_sec > 0 and idx + 1 < len(urls):
            time.sleep(throttle_sec)

    core_rows = [r for r in rows if r["group"] == "core_48"]
    compat_rows = [r for r in rows if r["group"] == "compat_112"]
    indexed_total = sum(1 for r in rows if r["is_indexed"])
    core_indexed = sum(1 for r in core_rows if r["is_indexed"])
    compat_indexed = sum(1 for r in compat_rows if r["is_indexed"])
    error_count = sum(1 for r in rows if r["verdict"] == "ERROR")

    return {
        "summary": {
            "total_urls": len(rows),
            "indexed_total": indexed_total,
            "indexed_rate": round(indexed_total / len(rows), 4) if rows else 0.0,
            "core_48_total": len(core_rows),
            "core_48_indexed": core_indexed,
            "core_48_rate": round(core_indexed / len(core_rows), 4) if core_rows else 0.0,
            "compat_112_total": len(compat_rows),
            "compat_112_indexed": compat_indexed,
            "compat_112_rate": round(compat_indexed / len(compat_rows), 4) if compat_rows else 0.0,
            "error_count": error_count,
            "coverage_counts": dict(sorted(coverage_counts.items(), key=lambda kv: (-kv[1], kv[0]))),
        },
        "unindexed_core_48": [r for r in core_rows if not r["is_indexed"]],
        "unindexed_compat_112": [r for r in compat_rows if not r["is_indexed"]],
        "rows": rows,
    }


def _query_search_analytics(
    *,
    site_url: str,
    access_token: str,
    start_date: str,
    end_date: str,
    dimensions: list[str],
    row_limit: int,
    transport: TransportFn,
) -> list[dict[str, Any]]:
    """Search Analytics API へ 1 回の読み取りクエリを送信し rows 配列を返す。"""
    encoded_site = urllib.parse.quote(site_url, safe="")
    endpoint = SEARCH_ANALYTICS_TMPL.format(site=encoded_site)
    body = json.dumps(
        {
            "startDate": start_date,
            "endDate": end_date,
            "dimensions": dimensions,
            "rowLimit": row_limit,
            "dataState": "final",
        }
    ).encode("utf-8")
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json; charset=utf-8",
    }
    status, resp_bytes = transport("POST", endpoint, headers, body)
    if status != 200:
        raise RuntimeError(f"Search Analytics API 呼び出しに失敗しました (HTTP {status})")
    payload = json.loads(resp_bytes.decode("utf-8"))
    return list(payload.get("rows") or [])


def fetch_search_analytics_opportunities(
    *,
    site_url: str,
    access_token: str,
    headings_map: dict[str, dict[str, str]],
    site_origin: str = SITE_ORIGIN,
    days: int = 90,
    min_position: float = 8.0,
    max_position: float = 20.0,
    row_limit: int = 5000,
    today: dt.date | None = None,
    transport: TransportFn = default_http_transport,
) -> dict[str, Any]:
    """直近90日の Search Analytics から 8〜20位ページとタイトル・初回H2未収録クエリを表示回数順で抽出する。"""
    ref_day = today or dt.date.today()
    end_day = ref_day - dt.timedelta(days=3)
    start_day = end_day - dt.timedelta(days=max(1, days - 1))
    start_str = start_day.isoformat()
    end_str = end_day.isoformat()

    page_rows = _query_search_analytics(
        site_url=site_url,
        access_token=access_token,
        start_date=start_str,
        end_date=end_str,
        dimensions=["page"],
        row_limit=min(row_limit, 25000),
        transport=transport,
    )
    pq_rows = _query_search_analytics(
        site_url=site_url,
        access_token=access_token,
        start_date=start_str,
        end_date=end_str,
        dimensions=["page", "query"],
        row_limit=min(row_limit, 25000),
        transport=transport,
    )

    origin = site_origin.rstrip("/")
    rank_8_20_pages: list[dict[str, Any]] = []
    rank_8_20_page_set: set[str] = set()

    for r in page_rows:
        keys = r.get("keys") or []
        if not keys:
            continue
        page_url = str(keys[0])
        pos = float(r.get("position", 0.0))
        impressions = int(round(float(r.get("impressions", 0.0))))
        clicks = int(round(float(r.get("clicks", 0.0))))
        ctr = float(r.get("ctr", 0.0))
        if min_position <= pos <= max_position:
            meta = headings_map.get(page_url, {"title": "", "first_h2": ""})
            rank_8_20_page_set.add(page_url)
            rank_8_20_pages.append(
                {
                    "page": page_url,
                    "path": page_url.removeprefix(origin) or "/",
                    "group": classify_url_group(page_url, site_origin=site_origin),
                    "position": round(pos, 2),
                    "impressions": impressions,
                    "clicks": clicks,
                    "ctr": round(ctr, 4),
                    "title": meta["title"],
                    "first_h2": meta["first_h2"],
                }
            )

    rank_8_20_pages.sort(key=lambda item: (-item["impressions"], -item["clicks"], item["position"], item["path"]))

    missing_opportunities: list[dict[str, Any]] = []
    for r in pq_rows:
        keys = r.get("keys") or []
        if len(keys) < 2:
            continue
        page_url = str(keys[0])
        query = str(keys[1]).strip()
        pos = float(r.get("position", 0.0))
        impressions = int(round(float(r.get("impressions", 0.0))))
        clicks = int(round(float(r.get("clicks", 0.0))))
        ctr = float(r.get("ctr", 0.0))

        # クエリ単位の順位が 8〜20位、またはページ平均順位が 8〜20位の対象のみ抽出する
        if not (min_position <= pos <= max_position or page_url in rank_8_20_page_set):
            continue

        meta = headings_map.get(page_url, {"title": "", "first_h2": ""})
        missing, missing_tokens = is_query_missing_from_headings(query, meta["title"], meta["first_h2"])
        if not missing:
            continue

        missing_opportunities.append(
            {
                "page": page_url,
                "path": page_url.removeprefix(origin) or "/",
                "group": classify_url_group(page_url, site_origin=site_origin),
                "query": query,
                "impressions": impressions,
                "clicks": clicks,
                "ctr": round(ctr, 4),
                "position": round(pos, 2),
                "title": meta["title"],
                "first_h2": meta["first_h2"],
                "missing_tokens": missing_tokens,
            }
        )

    missing_opportunities.sort(
        key=lambda item: (-item["impressions"], -item["clicks"], item["position"], item["path"], item["query"])
    )

    return {
        "window": {"start_date": start_str, "end_date": end_str, "days": days},
        "total_page_rows": len(page_rows),
        "total_page_query_rows": len(pq_rows),
        "rank_8_20_pages": rank_8_20_pages,
        "missing_query_opportunities": missing_opportunities,
    }


def render_gsc_markdown_report(report: dict[str, Any]) -> str:
    """診断結果 JSON から人間が即判断できる Markdown レポートを生成する。"""
    insp = report.get("inspection")
    sa = report.get("search_analytics")
    lines: list[str] = [
        "# SiliconBench GSC 全160ページ診断＆リライト機会レポート",
        "",
        f"- 生成日時 (UTC): `{report['generated_at_utc']}`",
        f"- 対象プロパティ: `{report['site_url']}`",
        f"- 対象 URL 総数: **{report['total_target_urls']}**",
        "",
    ]

    if insp:
        s = insp["summary"]
        lines.extend(
            [
                "## 1. URL Inspection インデックス状況サマリー",
                "",
                "| 区分 | 対象数 | インデックス済 (PASS) | インデックス率 | 未インデックス数 |",
                "| --- | ---: | ---: | ---: | ---: |",
                f"| 全体 | {s['total_urls']} | {s['indexed_total']} | {s['indexed_rate'] * 100:.1f}% | {s['total_urls'] - s['indexed_total']} |",
                f"| 主力48ページ (`core_48`) | {s['core_48_total']} | {s['core_48_indexed']} | {s['core_48_rate'] * 100:.1f}% | {s['core_48_total'] - s['core_48_indexed']} |",
                f"| 自動生成互換表112ページ (`compat_112`) | {s['compat_112_total']} | {s['compat_112_indexed']} | {s['compat_112_rate'] * 100:.1f}% | {s['compat_112_total'] - s['compat_112_indexed']} |",
                "",
                f"- API エラー件数: **{s['error_count']}**",
                "",
                "### カバレッジ状態別内訳",
                "",
                "| coverageState | 件数 |",
                "| --- | ---: |",
            ]
        )
        for cov, cnt in s["coverage_counts"].items():
            lines.append(f"| `{cov}` | {cnt} |")
        lines.append("")

        unindexed_core = insp.get("unindexed_core_48") or []
        if unindexed_core:
            lines.extend(
                [
                    "### 未インデックスの主力48ページ（最優先で原因確認）",
                    "",
                    "| パス | verdict | coverageState | lastCrawlTime |",
                    "| --- | --- | --- | --- |",
                ]
            )
            for r in unindexed_core:
                lines.append(f"| `{r['path']}` | `{r['verdict']}` | `{r['coverage_state']}` | `{r['last_crawl_time'] or '-'}` |")
            lines.append("")

        unindexed_compat = insp.get("unindexed_compat_112") or []
        if unindexed_compat:
            lines.extend(
                [
                    "### 未インデックスの自動生成互換表（`reports/compat_112_pretriage.md` と突合し統合 / noindex 判定）",
                    "",
                    f"- 該当件数: **{len(unindexed_compat)}** ページ（先頭30件を表示、全件は JSON を参照）",
                    "",
                    "| パス | verdict | coverageState |",
                    "| --- | --- | --- |",
                ]
            )
            for r in unindexed_compat[:30]:
                lines.append(f"| `{r['path']}` | `{r['verdict']}` | `{r['coverage_state']}` |")
            lines.append("")

    if sa:
        w = sa["window"]
        lines.extend(
            [
                f"## 2. Search Analytics（直近 {w['days']} 日: `{w['start_date']}` 〜 `{w['end_date']}`）",
                "",
                f"- 取得ページ行数: {sa['total_page_rows']} / ページ×クエリ行数: {sa['total_page_query_rows']}",
                f"- 平均掲載順位 8〜20 位ページ数: **{len(sa['rank_8_20_pages'])}**",
                f"- `<title>`・最初の `<h2>` に未収録のクエリ機会数: **{len(sa['missing_query_opportunities'])}**",
                "",
                "### 平均掲載順位 8〜20 位ページ（表示回数順・上位25件）",
                "",
                "| パス | 順位 | 表示回数 | クリック | CTR | 現在の `<title>` |",
                "| --- | ---: | ---: | ---: | ---: | --- |",
            ]
        )
        for p in sa["rank_8_20_pages"][:25]:
            title_cell = p["title"].replace("|", "\\|")
            lines.append(
                f"| `{p['path']}` | {p['position']:.1f} | {p['impressions']} | {p['clicks']} | {p['ctr'] * 100:.2f}% | {title_cell} |"
            )
        lines.append("")

        lines.extend(
            [
                "### `<title>`・最初の `<h2>` に未収録の検索クエリ機会（表示回数順・上位40件）",
                "",
                "| 表示回数 | 順位 | クリック | 未収録クエリ | 対象パス | 最初の `<h2>` |",
                "| ---: | ---: | ---: | --- | --- | --- |",
            ]
        )
        for q in sa["missing_query_opportunities"][:40]:
            q_cell = q["query"].replace("|", "\\|")
            h2_cell = (q["first_h2"] or "-").replace("|", "\\|")
            lines.append(
                f"| {q['impressions']} | {q['position']:.1f} | {q['clicks']} | `{q_cell}` | `{q['path']}` | {h2_cell} |"
            )
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def run_gsc_audit(
    *,
    repo_root: Path,
    dist_dir: Path,
    site_url: str,
    access_token: str,
    out_json: Path,
    out_md: Path,
    days: int = 90,
    min_position: float = 8.0,
    max_position: float = 20.0,
    skip_inspection: bool = False,
    max_urls: int | None = None,
    throttle_sec: float = 0.05,
    today: dt.date | None = None,
    transport: TransportFn = default_http_transport,
) -> dict[str, Any]:
    """GSC 診断パイプライン全体を実行し、JSON・Markdown レポートを保存する。"""
    urls = collect_target_urls(dist_dir, site_origin=SITE_ORIGIN)
    if not urls:
        raise RuntimeError("対象 URL が見つかりません。先に `npm run build` を実行して dist/ を生成してください。")
    if max_urls is not None and max_urls > 0:
        urls = urls[:max_urls]

    headings_map = extract_page_headings_map(dist_dir, urls, site_origin=SITE_ORIGIN)
    inspection_data = (
        None
        if skip_inspection
        else inspect_urls(
            urls,
            site_url=site_url,
            access_token=access_token,
            site_origin=SITE_ORIGIN,
            transport=transport,
            throttle_sec=throttle_sec,
        )
    )
    sa_data = fetch_search_analytics_opportunities(
        site_url=site_url,
        access_token=access_token,
        headings_map=headings_map,
        site_origin=SITE_ORIGIN,
        days=days,
        min_position=min_position,
        max_position=max_position,
        today=today,
        transport=transport,
    )

    report: dict[str, Any] = {
        "schema_version": "siliconbench-gsc-audit-v1",
        "generated_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "site_url": site_url,
        "scope": READONLY_SCOPE,
        "total_target_urls": len(urls),
        "inspection": inspection_data,
        "search_analytics": sa_data,
    }

    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_md.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    out_md.write_text(render_gsc_markdown_report(report), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(
        description="SiliconBench Google Search Console 全160ページ診断・8〜20位未収録クエリ抽出ツール（webmasters.readonly）"
    )
    parser.add_argument(
        "-k",
        "--service-account-json",
        type=Path,
        default=None,
        help="GCP サービスアカウント認証 JSON のパス（リポジトリ外推奨。未指定時は環境変数 GSC_SERVICE_ACCOUNT_JSON を参照）",
    )
    parser.add_argument(
        "--access-token",
        type=str,
        default="",
        help="事前取得済みの OAuth2 Bearer トークン（任意。未指定時は環境変数 GSC_ACCESS_TOKEN またはサービスアカウント鍵を使用）",
    )
    parser.add_argument(
        "--site-url",
        type=str,
        default=os.environ.get("GSC_SITE_URL", DEFAULT_SITE_URL),
        help=f"Search Console プロパティURL（既定: {DEFAULT_SITE_URL} / ドメインプロパティは sc-domain:...）",
    )
    parser.add_argument("--dist", type=Path, default=repo_root / "dist", help="ビルド済み dist ディレクトリ")
    parser.add_argument(
        "--out-json",
        type=Path,
        default=repo_root / "reports" / "gsc_audit_report.json",
        help="JSON レポート出力先（.gitignore 対象）",
    )
    parser.add_argument(
        "--out-md",
        type=Path,
        default=repo_root / "reports" / "gsc_audit_report.md",
        help="Markdown レポート出力先（.gitignore 対象）",
    )
    parser.add_argument("--days", type=int, default=90, help="Search Analytics 集計期間（日数・既定90）")
    parser.add_argument("--min-position", type=float, default=8.0, help="抽出対象の最小平均順位（既定8.0）")
    parser.add_argument("--max-position", type=float, default=20.0, help="抽出対象の最大平均順位（既定20.0）")
    parser.add_argument("--skip-inspection", action="store_true", help="URL Inspection API を省略し Search Analytics のみ実行")
    parser.add_argument("--max-urls", type=int, default=None, help="検査対象 URL 上限（動作確認用）")
    parser.add_argument("--throttle-sec", type=float, default=0.05, help="URL Inspection API 呼び出し間隔（秒）")
    parser.add_argument("--dry-run", action="store_true", help="API 通信せず dist/ の URL 収集と <title>/初回<h2> 抽出のみ検証")
    args = parser.parse_args(argv)

    dist_dir = args.dist.resolve()
    urls = collect_target_urls(dist_dir, site_origin=SITE_ORIGIN)
    if not urls:
        print("エラー: dist/ にサイトマップまたは HTML が見つかりません。先に `npm run build` を実行してください。", file=sys.stderr)
        return 1

    if args.dry_run:
        headings = extract_page_headings_map(dist_dir, urls, site_origin=SITE_ORIGIN)
        core_count = sum(1 for u in urls if classify_url_group(u) == "core_48")
        compat_count = sum(1 for u in urls if classify_url_group(u) == "compat_112")
        with_h2 = sum(1 for m in headings.values() if m["first_h2"])
        print(
            f"DRY_RUN_OK: urls={len(urls)} (core_48={core_count}, compat_112={compat_count}) "
            f"titles={sum(1 for m in headings.values() if m['title'])} first_h2={with_h2} scope={READONLY_SCOPE}"
        )
        return 0

    token = args.access_token.strip() or os.environ.get("GSC_ACCESS_TOKEN", "").strip()
    if not token:
        try:
            key_path = resolve_credentials_path(args.service_account_json, repo_root)
            if key_path is None:
                print(
                    "エラー: 認証 JSON が未指定です。`--service-account-json <リポジトリ外パス>` または "
                    "環境変数 `GSC_SERVICE_ACCOUNT_JSON` を指定してください。",
                    file=sys.stderr,
                )
                return 1
            sa_info = load_service_account_json(key_path)
            token = fetch_access_token(sa_info)
        except Exception as exc:  # noqa: BLE001
            print(f"認証エラー: {exc}", file=sys.stderr)
            return 1

    try:
        report = run_gsc_audit(
            repo_root=repo_root,
            dist_dir=dist_dir,
            site_url=args.site_url,
            access_token=token,
            out_json=args.out_json.resolve(),
            out_md=args.out_md.resolve(),
            days=args.days,
            min_position=args.min_position,
            max_position=args.max_position,
            skip_inspection=args.skip_inspection,
            max_urls=args.max_urls,
            throttle_sec=args.throttle_sec,
        )
    except Exception as exc:  # noqa: BLE001
        print(f"実行エラー: {exc}", file=sys.stderr)
        return 1

    sa = report["search_analytics"]
    insp = report["inspection"]
    insp_msg = (
        f"indexed={insp['summary']['indexed_total']}/{insp['summary']['total_urls']}"
        if insp
        else "inspection=skipped"
    )
    print(
        f"GSC_AUDIT_DONE: {insp_msg}, rank_8_20_pages={len(sa['rank_8_20_pages'])}, "
        f"missing_queries={len(sa['missing_query_opportunities'])}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
