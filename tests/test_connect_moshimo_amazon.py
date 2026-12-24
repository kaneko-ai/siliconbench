"""SiliconBench もしもAmazon 公式直接リンク 1分接続ヘルパーのユニットテスト（本番ファイル無変更・tmp_path隔離）。"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import connect_moshimo_amazon as cma  # noqa: E402
import seo_audit  # noqa: E402


def _stage_isolated_repo(tmp_path: Path) -> Path:
    """本番ファイルへ一切触れずに tmp_path へ設定ファイル群を複製する。"""
    files = [
        "src/data/affiliates.json",
        "src/data/compatibilityMatrix.json",
        "src/lib/affiliateI18n.js",
        "src/lib/sidebarConfig.js",
        "src/lib/compatibilityEngine.js",
        "worker/redirects.js",
    ]
    for rel in files:
        dst = tmp_path / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, dst)
    return tmp_path


def test_status_mode_is_readonly_and_matches_live_counts() -> None:
    """--status が読み取り専用で現在の全24キー・Worker許可リスト17件（A8注入枠 pending_url は除外）・違反0件を正確に集計すること。"""
    st = cma.collect_status(ROOT)
    assert st["total_keys"] == 24
    assert st["active_go_keys"] == 17
    assert st["worker_violations"] == []
    assert st["counts_by_kind"] == {
        "direct_non_affiliate": 6,
        "a8_vps_domain": 4,
        "a8_slot_pending": 1,
        "moshimo_rakuten": 4,
        "moshimo_amazon": 9,
    }
    rc = cma.main(["--repo-root", str(ROOT), "--status"])
    assert rc == 0


def test_rejects_placeholder_raw_amazon_and_wrong_affiliate_ids(tmp_path: Path) -> None:
    """プレースホルダ・生Amazon URL・別a_id・非Amazon URLを拒否し、ファイルを無変更のまま保つこと。"""
    staged = _stage_isolated_repo(tmp_path)
    before_aff = (staged / "src/data/affiliates.json").read_text(encoding="utf-8")
    before_redir = (staged / "worker/redirects.js").read_text(encoding="utf-8")

    bad_urls = [
        "",
        "https://www.amazon.co.jp/dp/B0FKH188LN",  # もしも未経由の生URL
        "https://af.moshimo.com/af/c/click?a_id=5931194&p_id=54&pc_id=54&pl_id=616&url=https%3A%2F%2Fwww.amazon.co.jp%2Fdp%2FB0FKH188LN",  # 楽天ID
        "https://af.moshimo.com/af/c/click?a_id=5931195&p_id=170&pc_id=185&pl_id=4062&url=https%3A%2F%2Fsearch.rakuten.co.jp%2Fsearch%2Fmall%2FM4%2F",  # 非Amazon
        "https://af.moshimo.com/af/c/click?a_id=5931195&p_id=170&pc_id=185&pl_id=4062&url=https%3A%2F%2Fwww.amazon.co.jp%2Fdp%2FB000000000",  # ダミーASIN
        "https://af.moshimo.com/af/c/click?a_id=5931195&p_id=170&pc_id=185&pl_id=4062&url=<PLACEHOLDER>",
    ]
    for bad in bad_urls:
        rc = cma.main(["--repo-root", str(staged), "--m4-mac-mini", bad])
        assert rc == 1, f"不正URLが通過しました: {bad}"

    assert (staged / "src/data/affiliates.json").read_text(encoding="utf-8") == before_aff
    assert (staged / "worker/redirects.js").read_text(encoding="utf-8") == before_redir


def test_apply_four_products_and_promote_primary_in_isolated_tmp_path(tmp_path: Path) -> None:
    """既存の実在承認済みもしもURLを用いて tmp_path で4商品接続＋主力昇格の同期・JS構文・規約監査を検証する。"""
    staged = _stage_isolated_repo(tmp_path)
    live_aff = json.loads((ROOT / "src/data/affiliates.json").read_text(encoding="utf-8"))

    # 架空ASINを使わず、既存リポジトリ内の承認済みもしもAmazon URLのみをテスト入力に流用する
    u1 = live_aff["mac-mini-m4-refurb"]["url"]
    u2 = live_aff["owc-express-1m2"]["url"]
    u3 = live_aff["nextorage-nx-p4se-1tb"]["url"]
    u4 = live_aff["tapo-p110m-plug"]["url"]

    # dry-run はファイル無変更
    before_aff = (staged / "src/data/affiliates.json").read_text(encoding="utf-8")
    rc_dry = cma.main(
        [
            "--repo-root",
            str(staged),
            "--m4-mac-mini",
            u1,
            "--nvme-ssd-2tb",
            u2,
            "--external-nvme-ssd",
            u3,
            "--watt-power-strip",
            u4,
            "--promote-primary",
            "--dry-run",
        ]
    )
    assert rc_dry == 0
    assert (staged / "src/data/affiliates.json").read_text(encoding="utf-8") == before_aff

    # 本適用（tmp_path内）
    rc_apply = cma.main(
        [
            "--repo-root",
            str(staged),
            "--m4-mac-mini",
            u1,
            "--nvme-ssd-2tb",
            u2,
            "--external-nvme-ssd",
            u3,
            "--watt-power-strip",
            u4,
            "--promote-primary",
        ]
    )
    assert rc_apply == 0

    aff_after = json.loads((staged / "src/data/affiliates.json").read_text(encoding="utf-8"))
    assert len(aff_after) == 25
    for slug, exp_url in [
        ("m4-mac-mini", u1),
        ("nvme-ssd-2tb", u2),
        ("external-nvme-ssd", u3),
        ("watt-checker-power-strip", u4),
    ]:
        assert aff_after[slug]["isAffiliate"] is True
        assert aff_after[slug]["useGoRedirect"] is False
        assert aff_after[slug]["url"] == exp_url
        assert aff_after[slug]["trackingPixelUrl"] == cma.MOSHIMO_AMAZON_PIXEL
        assert aff_after[slug]["asp"] == "moshimo-amazon"
        assert aff_after[slug]["params"] == live_aff["mac-mini-m4-refurb"]["params"]
        assert aff_after[slug]["rel"] == "nofollow sponsored noopener"

    # worker/redirects.js 1対1整合チェック
    violations = seo_audit.audit_worker_redirects(
        staged / "worker/redirects.js",
        staged / "src/data/affiliates.json",
    )
    assert violations == []

    # サイドバー・互換性マトリクス・エンジンが主力昇格しつつ既存楽天スラグも保持
    sidebar_txt = (staged / "src/lib/sidebarConfig.js").read_text(encoding="utf-8")
    assert "'m4-mac-mini':" in sidebar_txt
    assert "return ['m4-mac-mini', 'ablenet-vps'];" in sidebar_txt

    matrix_after = json.loads((staged / "src/data/compatibilityMatrix.json").read_text(encoding="utf-8"))
    hw_by_id = {h["id"]: h for h in matrix_after["hardware"]}
    assert hw_by_id["m4-24gb"]["primaryGoKey"] == "m4-mac-mini"
    assert hw_by_id["m4-max-64gb"]["primaryGoKey"] == "nvme-ssd-2tb"

    # 更新した全JSファイルの構文を node --check で検証
    for js_rel in (
        "worker/redirects.js",
        "src/lib/affiliateI18n.js",
        "src/lib/sidebarConfig.js",
        "src/lib/compatibilityEngine.js",
    ):
        proc = subprocess.run(
            ["node", "--check", str(staged / js_rel)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, f"node --check 失敗 ({js_rel}): {proc.stderr}"


def test_helper_script_and_test_contain_zero_forbidden_brand_terms() -> None:
    """新規スクリプトとテスト自身に禁止ブランド語・ローカル絶対パスが含まれないこと。"""
    for p in (
        ROOT / "scripts/connect_moshimo_amazon.py",
        ROOT / "tests/test_connect_moshimo_amazon.py",
    ):
        hits = seo_audit.find_forbidden_terms(p.read_text(encoding="utf-8"))
        assert hits == [], f"{p.name} に禁止ワードを検出: {hits}"
