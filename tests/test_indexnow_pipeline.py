"""Bing IndexNow 自動送信パイプラインの単体・統合テスト。"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import ping_indexnow  # noqa: E402


def test_real_public_key_and_dist_sitemap_urls() -> None:
    """実 public/ の IndexNow キーファイルとビルド済み dist/ の全 40 URL 抽出を検証する。"""
    key, key_path = ping_indexnow.discover_indexnow_key(ROOT / "public")
    assert len(key) == 32
    dist_key = ROOT / "dist" / key_path.name
    assert dist_key.is_file()
    assert dist_key.read_text(encoding="utf-8").strip() == key

    urls = ping_indexnow.extract_sitemap_urls(ROOT / "dist")
    assert len(urls) >= 140
    assert len(urls) == 156
    assert "https://siliconbench.kanekiti1125.workers.dev/" in urls
    assert "https://siliconbench.kanekiti1125.workers.dev/compatibility/" in urls
    assert "https://siliconbench.kanekiti1125.workers.dev/data/" in urls
    assert "https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/" in urls
    assert "https://siliconbench.kanekiti1125.workers.dev/tools/llm-api-vs-mac-mini-breakeven-calculator/" in urls
    assert "https://siliconbench.kanekiti1125.workers.dev/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/" in urls
    assert not any("/go/" in u or "siliconbench.pages.dev" in u for u in urls)


def test_ping_indexnow_dry_run_cli(capsys: pytest.CaptureFixture[str]) -> None:
    """--dry-run 実行が終了コード 0 で正しい JSON ペイロードを出力することを確認する。"""
    rc = ping_indexnow.main(["--dry-run"])
    assert rc == 0
    out = capsys.readouterr().out
    assert "DRY-RUN IndexNow OK:" in out
    payload_str = out.split("\n", 1)[1]
    payload = json.loads(payload_str)
    assert payload["host"] == "siliconbench.kanekiti1125.workers.dev"
    assert payload["keyLocation"].endswith(f"/{payload['key']}.txt")
    assert len(payload["urlList"]) >= 140
    assert len(payload["urlList"]) == 156


def test_extract_sitemap_urls_rejects_go_and_old_domain(tmp_path: Path) -> None:
    """/go/ パスや旧ドメインがサイトマップに混入した場合に ValueError で拒否されることを確認する。"""
    bad_sm = tmp_path / "sitemap-0.xml"
    bad_sm.write_text(
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        "<url><loc>https://siliconbench.kanekiti1125.workers.dev/go/xserver-vps</loc></url>"
        "</urlset>",
        encoding="utf-8",
    )
    (tmp_path / "sitemap-index.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        "<sitemap><loc>https://siliconbench.kanekiti1125.workers.dev/sitemap-0.xml</loc></sitemap>"
        "</sitemapindex>",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="/go/"):
        ping_indexnow.extract_sitemap_urls(tmp_path)

    bad_sm.write_text(
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        "<url><loc>https://siliconbench.pages.dev/</loc></url>"
        "</urlset>",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="旧ドメイン"):
        ping_indexnow.extract_sitemap_urls(tmp_path)


def test_submit_indexnow_mocked_http(monkeypatch: pytest.MonkeyPatch) -> None:
    """urllib.request.urlopen モックで HTTP 202 応答と送信 JSON ヘッダを検証する。"""
    captured: dict[str, object] = {}

    class FakeResp(io.BytesIO):
        status = 202

        def __enter__(self) -> "FakeResp":
            return self

        def __exit__(self, *args: object) -> None:
            return None

    def fake_urlopen(req: object, timeout: int = 20) -> FakeResp:
        captured["url"] = req.full_url  # type: ignore[attr-defined]
        captured["data"] = json.loads(req.data.decode("utf-8"))  # type: ignore[attr-defined]
        captured["timeout"] = timeout
        return FakeResp(b"")

    monkeypatch.setattr(ping_indexnow.urllib.request, "urlopen", fake_urlopen)
    payload = ping_indexnow.build_indexnow_payload(
        host="siliconbench.kanekiti1125.workers.dev",
        key="7f9c4a2e8d104b6f3a9e5c1d7b2a48e1",
        key_location="https://siliconbench.kanekiti1125.workers.dev/7f9c4a2e8d104b6f3a9e5c1d7b2a48e1.txt",
        url_list=["https://siliconbench.kanekiti1125.workers.dev/"],
    )
    status, body = ping_indexnow.submit_indexnow("https://api.indexnow.org/indexnow", payload)
    assert status == 202
    assert body == ""
    assert captured["url"] == "https://api.indexnow.org/indexnow"
    assert captured["data"] == payload
