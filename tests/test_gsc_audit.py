"""SiliconBench GSC 160ページ診断スクリプト＆112ページ静的プレトリアージのユニットテスト（完全オフライン・モック通信）。"""

from __future__ import annotations

import base64
import datetime as dt
import json
import subprocess
import sys
import urllib.parse
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import gsc_audit  # noqa: E402
import pretriage_compat_112 as pretriage  # noqa: E402
import seo_audit  # noqa: E402


def _generate_test_rsa_keypair(tmp_path: Path) -> tuple[str, Path]:
    """OpenSSL で一時的なテスト用 RSA-2048 秘密鍵 PEM と公開鍵 PEM パスを生成する。"""
    priv_path = tmp_path / "test_rsa_priv.pem"
    pub_path = tmp_path / "test_rsa_pub.pem"
    p1 = subprocess.run(
        ["openssl", "genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", str(priv_path)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert p1.returncode == 0, p1.stderr
    p2 = subprocess.run(
        ["openssl", "pkey", "-in", str(priv_path), "-pubout", "-out", str(pub_path)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert p2.returncode == 0, p2.stderr
    return priv_path.read_text(encoding="utf-8"), pub_path


def test_pure_python_rs256_jwt_signature_verifies_with_openssl(tmp_path: Path) -> None:
    """標準ライブラリ製 RS256 署名が OpenSSL 公開鍵検証をバイト単位で通過し、readonly スコープのみ要求すること。"""
    pem_priv, pub_path = _generate_test_rsa_keypair(tmp_path)
    sa_info = {
        "client_email": "gsc-reader@example-project.iam.gserviceaccount.com",
        "private_key": pem_priv,
        "private_key_id": "test-kid-001",
        "token_uri": gsc_audit.DEFAULT_TOKEN_URI,
    }
    captured_requests: list[tuple[str, str, bytes]] = []

    def fake_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> tuple[int, bytes]:
        captured_requests.append((method, url, body or b""))
        return 200, json.dumps({"access_token": "mock-token-readonly-123"}).encode("utf-8")

    token = gsc_audit.fetch_access_token(sa_info, transport=fake_transport, now_epoch=1796700000)
    assert token == "mock-token-readonly-123"
    assert len(captured_requests) == 1
    method, url, raw_body = captured_requests[0]
    assert method == "POST"
    assert url == gsc_audit.DEFAULT_TOKEN_URI

    form = urllib.parse.parse_qs(raw_body.decode("utf-8"))
    jwt_token = form["assertion"][0]
    hdr_b64, claims_b64, sig_b64 = jwt_token.split(".")

    def _b64url_decode(s: str) -> bytes:
        pad = "=" * (-len(s) % 4)
        return base64.urlsafe_b64decode(s + pad)

    header = json.loads(_b64url_decode(hdr_b64).decode("utf-8"))
    claims = json.loads(_b64url_decode(claims_b64).decode("utf-8"))
    assert header["alg"] == "RS256"
    assert header["kid"] == "test-kid-001"
    assert claims["scope"] == gsc_audit.READONLY_SCOPE
    assert claims["exp"] - claims["iat"] == 3600

    # OpenSSL で RSASSA-PKCS1-v1_5 SHA-256 署名を外部クロス検証
    msg_file = tmp_path / "jwt_signing_input.bin"
    sig_file = tmp_path / "jwt_sig.bin"
    msg_file.write_bytes(f"{hdr_b64}.{claims_b64}".encode("ascii"))
    sig_file.write_bytes(_b64url_decode(sig_b64))
    verify = subprocess.run(
        ["openssl", "dgst", "-sha256", "-verify", str(pub_path), "-signature", str(sig_file), str(msg_file)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert verify.returncode == 0, verify.stdout + verify.stderr
    assert "Verified OK" in verify.stdout


def test_gitignore_protects_credentials_and_gsc_reports_while_allowing_pretriage() -> None:
    """認証JSONおよび GSC 出力レポートが .gitignore で除外され、静的プレトリアージMDは追跡可能であること。"""
    must_ignore = [
        "gsc-service-account.json",
        "my_service_account_key.json",
        "credentials.json",
        "client_secret_123.json",
        "reports/gsc_audit_report.json",
        "reports/gsc_audit_report.md",
    ]
    for candidate in must_ignore:
        proc = subprocess.run(
            ["git", "check-ignore", "-q", candidate],
            cwd=str(ROOT),
            check=False,
        )
        assert proc.returncode == 0, f".gitignore で除外されていません: {candidate}"

    proc_keep = subprocess.run(
        ["git", "check-ignore", "-q", "reports/compat_112_pretriage.md"],
        cwd=str(ROOT),
        check=False,
    )
    assert proc_keep.returncode != 0, "reports/compat_112_pretriage.md は追跡対象である必要があります"


def test_credential_resolution_env_cli_and_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """認証 JSON パスの環境変数・CLI 引数解決と未指定時エラー終了を検証する。"""
    outside_key = tmp_path / "outside-gsc-key.json"
    outside_key.write_text(
        json.dumps({"client_email": "reader@example.iam.gserviceaccount.com", "private_key": "dummy"}),
        encoding="utf-8",
    )
    monkeypatch.setenv("GSC_SERVICE_ACCOUNT_JSON", str(outside_key))
    resolved = gsc_audit.resolve_credentials_path(None, ROOT)
    assert resolved == outside_key.resolve()

    monkeypatch.delenv("GSC_SERVICE_ACCOUNT_JSON", raising=False)
    monkeypatch.delenv("GSC_ACCESS_TOKEN", raising=False)
    assert gsc_audit.resolve_credentials_path(None, ROOT) is None
    assert gsc_audit.main(["--dist", str(ROOT / "dist")]) == 1


def test_dry_run_and_full_mocked_gsc_audit_pipeline(tmp_path: Path) -> None:
    """dist/ 全160 URL 収集・モック URL Inspection・直近90日 8〜20位未収録クエリ抽出・OPSEC ゼロを検証する。"""
    dist_dir = ROOT / "dist"
    urls = gsc_audit.collect_target_urls(dist_dir)
    assert len(urls) == 160
    assert sum(1 for u in urls if gsc_audit.classify_url_group(u) == "core_48") == 48
    assert sum(1 for u in urls if gsc_audit.classify_url_group(u) == "compat_112") == 112

    # --dry-run がオフラインで成功すること
    assert gsc_audit.main(["--dist", str(dist_dir), "--dry-run"]) == 0

    # 本文最初の <h2> がサイドバーの <h2>（「この記事に合う計算機」等）に汚染されないこと
    headings_map = gsc_audit.extract_page_headings_map(dist_dir, urls)
    calc_url = f"{gsc_audit.SITE_ORIGIN}/tools/apple-silicon-llm-calculator/"
    assert "この記事に合う計算機" not in headings_map[calc_url]["first_h2"]
    assert "1. 構成パラメーターを選択" in headings_map[calc_url]["first_h2"]

    guide_url = f"{gsc_audit.SITE_ORIGIN}/articles/m4-mac-mini-16gb-hybrid-llm-guide/"
    compat_url = f"{gsc_audit.SITE_ORIGIN}/compatibility/m4-max-128gb-qwen25-7b-q4-k-m/"
    inspected_urls: list[str] = []

    def fake_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> tuple[int, bytes]:
        assert headers.get("Authorization") == "Bearer mock-token"
        req_json = json.loads((body or b"{}").decode("utf-8"))
        if url == gsc_audit.INSPECT_ENDPOINT:
            target = req_json["inspectionUrl"]
            inspected_urls.append(target)
            if target == compat_url:
                return 200, json.dumps(
                    {
                        "inspectionResult": {
                            "indexStatusResult": {
                                "verdict": "NEUTRAL",
                                "coverageState": "Crawled - currently not indexed",
                                "indexingState": "INDEXING_ALLOWED",
                                "pageFetchState": "SUCCESSFUL",
                                "robotsTxtState": "ALLOWED",
                                "lastCrawlTime": "2026-12-07T01:00:00Z",
                            }
                        }
                    }
                ).encode("utf-8")
            if target.endswith("/en/compatibility/m4-max-128gb-qwen25-7b-q4-k-m/"):
                # 1件のみ HTTP 429 を返してもバッチ全体が完走することを検証
                return 429, b'{"error": {"code": 429}}'
            return 200, json.dumps(
                {
                    "inspectionResult": {
                        "indexStatusResult": {
                            "verdict": "PASS",
                            "coverageState": "Submitted and indexed",
                            "indexingState": "INDEXING_ALLOWED",
                            "pageFetchState": "SUCCESSFUL",
                            "robotsTxtState": "ALLOWED",
                            "lastCrawlTime": "2026-12-08T00:00:00Z",
                        }
                    }
                }
            ).encode("utf-8")

        if "searchAnalytics/query" in url:
            dims = req_json["dimensions"]
            assert req_json["startDate"] == "2026-09-07"
            assert req_json["endDate"] == "2026-12-05"
            if dims == ["page"]:
                return 200, json.dumps(
                    {
                        "rows": [
                            {"keys": [calc_url], "clicks": 12, "impressions": 420, "ctr": 0.0286, "position": 11.4},
                            {"keys": [guide_url], "clicks": 3, "impressions": 180, "ctr": 0.0167, "position": 16.8},
                            {"keys": [compat_url], "clicks": 20, "impressions": 900, "ctr": 0.0222, "position": 4.2},
                        ]
                    }
                ).encode("utf-8")
            if dims == ["page", "query"]:
                return 200, json.dumps(
                    {
                        "rows": [
                            # タイトル収録済みクエリ（除外されるべき）
                            {"keys": [calc_url, "Apple Silicon LLM"], "clicks": 5, "impressions": 500, "ctr": 0.01, "position": 10.5},
                            # 未収録クエリ（高表示・最上位に来るべき）
                            {"keys": [calc_url, "mac mini vram 計算機 llama.cpp"], "clicks": 4, "impressions": 310, "ctr": 0.0129, "position": 12.2},
                            # 未収録クエリ（2番目）
                            {"keys": [guide_url, "m4 16gb スワップ 対策"], "clicks": 1, "impressions": 140, "ctr": 0.0071, "position": 15.6},
                            # 順位 25 位かつページも対象外（除外されるべき）
                            {"keys": [compat_url, "m4 max 128gb qwen 7b"], "clicks": 0, "impressions": 50, "ctr": 0.0, "position": 25.4},
                        ]
                    }
                ).encode("utf-8")
        raise AssertionError(f"予期しない API 呼び出し: {method} {url}")

    out_json = tmp_path / "gsc_audit_report.json"
    out_md = tmp_path / "gsc_audit_report.md"
    report = gsc_audit.run_gsc_audit(
        repo_root=ROOT,
        dist_dir=dist_dir,
        site_url=gsc_audit.DEFAULT_SITE_URL,
        access_token="mock-token",
        out_json=out_json,
        out_md=out_md,
        throttle_sec=0.0,
        today=dt.date(2026, 12, 8),
        transport=fake_transport,
    )

    assert len(inspected_urls) == 160
    summary = report["inspection"]["summary"]
    assert summary["total_urls"] == 160
    assert summary["indexed_total"] == 158
    assert summary["core_48_indexed"] == 48
    assert summary["compat_112_indexed"] == 110
    assert summary["error_count"] == 1

    sa = report["search_analytics"]
    assert [p["path"] for p in sa["rank_8_20_pages"]] == [
        "/tools/apple-silicon-llm-calculator/",
        "/articles/m4-mac-mini-16gb-hybrid-llm-guide/",
    ]
    missing = sa["missing_query_opportunities"]
    assert [q["query"] for q in missing] == [
        "mac mini vram 計算機 llama.cpp",
        "m4 16gb スワップ 対策",
    ]
    assert missing[0]["impressions"] > missing[1]["impressions"]

    md_text = out_md.read_text(encoding="utf-8")
    json_text = out_json.read_text(encoding="utf-8")
    assert "mac mini vram 計算機 llama.cpp" in md_text
    assert "Crawled - currently not indexed" in md_text
    assert seo_audit.find_forbidden_terms(md_text) == []
    assert seo_audit.find_forbidden_terms(json_text) == []


def test_compat_112_pretriage_report_and_scripts_opsec_clean() -> None:
    """112ページ静的プレトリアージの整合性と、新規スクリプト・レポートの OPSEC ゼロを検証する。"""
    result = pretriage.analyze_compat_112(ROOT / "dist")
    s = result["summary"]
    assert s["total_compat_pages"] == 112
    assert s["ja_pages"] == 56 and s["en_pages"] == 56
    assert s["tier_counts"]["Protected"] == 2
    assert s["tier_counts"]["P1"] >= 10
    assert s["max_sibling_similarity_overall"] < seo_audit.SAMENESS_THRESHOLD

    report_path = ROOT / "reports" / "compat_112_pretriage.md"
    assert report_path.is_file(), "reports/compat_112_pretriage.md が未生成です"
    report_txt = report_path.read_text(encoding="utf-8")
    assert "112 ページ" in report_txt
    assert "/compatibility/m4-16gb-bonsai-25-27b-q2-0-mtp/" in report_txt

    for path in (
        ROOT / "scripts" / "gsc_audit.py",
        ROOT / "scripts" / "pretriage_compat_112.py",
        ROOT / "tests" / "test_gsc_audit.py",
        report_path,
    ):
        txt = path.read_text(encoding="utf-8")
        assert seo_audit.find_forbidden_terms(txt) == [], f"禁止ワード検出: {path.name}"
        assert "/ho" + "me/" not in txt, f"ローカル絶対パス検出: {path.name}"
