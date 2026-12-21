"""
SiliconBench 跨ページ同質化（Sameness Test）・孤立ページ・Title/H1品質・収益サイドバー回帰テスト。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import seo_audit  # noqa: E402

DIST_DIR = ROOT / "dist"


def _wrap_page(title: str, h1: str, body_inner: str, extra_nav: str = "") -> str:
    return (
        f"<!doctype html><html><head><title>{title}</title></head>"
        f"<body><header><a href='/'>Home</a></header>"
        f"<main>{extra_nav}<h1>{h1}</h1>{body_inner}</main>"
        f"<footer>Footer</footer></body></html>"
    )


def test_audit_sameness_catches_template_clones_and_passes_differentiated() -> None:
    """モデル名や数値だけ差し替えたテンプレート複製HTMLを FAIL_TEMPLATE_RISK として検出し、差別化HTMLはPASSすること。"""
    clone_a = _wrap_page(
        "M4 16GB × ModelAlpha 互換性｜SiliconBench",
        "M4 Mac mini (16GB) × ModelAlpha",
        """
        <h2>1. コンテキスト長別のメモリ消費</h2>
        <p>この組み合わせではモデル重み 7.3 GiB とランタイム 0.8 GiB を合計した容量が基準上限を下回るためローカル推論が安定稼働します。</p>
        <h2>2. 推奨起動コマンドと代替候補</h2>
        <p>システム全体の空きメモリを確保した状態で規定フラグを設定し、必要に応じて別モデルや国内VPSへ逃がす運用を推奨します。</p>
        <h2>3. 36ヶ月コスト比較と電気代</h2>
        <p>本体価格と月額電気代を国内VPSの16GB帯プランと比較すると長期的には手元購入の方が総支出を抑えられる計算結果になります。</p>
        """,
    )
    clone_b = _wrap_page(
        "M4 Pro 48GB × ModelBeta 互換性｜SiliconBench",
        "M4 Pro Mac mini (48GB) × ModelBeta",
        """
        <h2>1. コンテキスト長別のメモリ消費</h2>
        <p>この組み合わせではモデル重み 19.8 GiB とランタイム 0.8 GiB を合計した容量が基準上限を下回るためローカル推論が安定稼働します。</p>
        <h2>2. 推奨起動コマンドと代替候補</h2>
        <p>システム全体の空きメモリを確保した状態で規定フラグを設定し、必要に応じて別モデルや国内VPSへ逃がす運用を推奨します。</p>
        <h2>3. 36ヶ月コスト比較と電気代</h2>
        <p>本体価格と月額電気代を国内VPSの16GB帯プランと比較すると長期的には手元購入の方が総支出を抑えられる計算結果になります。</p>
        """,
    )
    res_clone, errs_clone = seo_audit.audit_sameness(
        {
            "compatibility/clone-a/index.html": clone_a,
            "compatibility/clone-b/index.html": clone_b,
        }
    )
    assert res_clone["fail_count"] >= 1
    assert any("[FAIL_TEMPLATE_RISK]" in e for e in errs_clone)

    diff_a = _wrap_page(
        "M4 16GB × Bonsai Q2_0｜SiliconBench",
        "M4 16GB × Bonsai Q2_0",
        """
        <h2>量子化構造の特性：3値MTPによる投機デコード</h2>
        <p>重み圧縮と同時に補助予測ヘッドが働くため、エントリー帯域でも会話のテンポを落とさずに済むのが特徴的です。</p>
        <h2>常駐ヒープ膨張の防ぎ方</h2>
        <p>標準のブラウザUIと並列スロットを切っておくだけで不要なヒープ予約が消え、長期セッションでもスワップ領域へ逃げにくくなります。</p>
        """,
    )
    diff_b = _wrap_page(
        "M4 Max 128GB × Llama 70B｜SiliconBench",
        "M4 Max 128GB × Llama 70B",
        """
        <h2>大規模ワークステーション帯域の投資判断</h2>
        <p>研究チームや設計事務所で機密データを外部へ送れない事情がある場合、大型筐体への設備投資は定額APIより予測可能性に優れます。</p>
        <h2>ストレージ隔離と電源保護の要件</h2>
        <p>チェックポイント単体が数十ギガに達するため、外付けフラッシュの放熱設計と瞬停時の正常シャットダウン手順を整えておく必要があります。</p>
        """,
    )
    res_diff, errs_diff = seo_audit.audit_sameness(
        {
            "compatibility/diff-a/index.html": diff_a,
            "compatibility/diff-b/index.html": diff_b,
        }
    )
    assert res_diff["fail_count"] == 0
    assert errs_diff == []


def test_orphan_h1_title_and_todo_audit_detectors() -> None:
    """孤立ページ判定（TopicClusterNav除外）・H1重複・Title幅超過・TODO残存を正しく検出すること。"""
    cluster_nav = '<section class="card" aria-label="関連ツール・ガイド導線"><a href="/articles/target/">Target</a></section>'
    page_hub = _wrap_page(
        "Hub｜SiliconBench",
        "Hub Page",
        f'<p>本文リンクは <a href="/articles/good/">Good</a> だけ。</p>{cluster_nav}',
    )
    page_target = _wrap_page("Target｜SiliconBench", "Target", '<p><a href="/articles/good/">Good</a></p>')
    page_good = _wrap_page(
        "Good｜SiliconBench",
        "Good",
        '<p><a href="/about/">About</a></p>',
    )
    orphan_res, orphan_errs = seo_audit.audit_orphan_pages(
        {
            "index.html": page_hub,
            "articles/target/index.html": page_target,
            "articles/good/index.html": page_good,
        }
    )
    # articles/target/ は TopicClusterNav からしか貼られていないため contextual_inlinks=0 として検出される
    assert orphan_res["orphan_count"] >= 1
    assert any("articles/target/index.html" in e for e in orphan_errs)

    dup_h1_errs = seo_audit.check_h1_duplicates(
        [
            {"path": "a/index.html", "h1_texts": ["同じ見出し"]},
            {"path": "b/index.html", "h1_texts": ["同じ見出し"]},
        ]
    )
    assert len(dup_h1_errs) == 1 and "[dup_h1]" in dup_h1_errs[0]

    assert seo_audit.calc_title_width("あいうえおABC") == 13
    assert seo_audit.TODO_MARKER_RE.search("本文に [TODO] が残っています") is not None
    assert seo_audit.TODO_MARKER_RE.search("本文に [CHECK] 要確認") is not None


def test_live_dist_sameness_zero_and_all_156_pages_preserved(tmp_path: Path) -> None:
    """ビルド済み dist/ 全160ページで Sameness違反0・孤立0・Title超過0・H1重複0・禁止語0 を満たすこと。"""
    import subprocess

    assert DIST_DIR.exists()
    all_html = sorted(DIST_DIR.rglob("index.html"))
    assert len(all_html) == 161, f"既存ページ数不変条件違反: {len(all_html)} != 161"

    facts_out = tmp_path / "seo_facts.json"
    proc = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts" / "seo_audit.py"),
            "--dist",
            str(DIST_DIR),
            "--facts-out",
            str(facts_out),
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"seo_audit 失敗:\n{proc.stdout}\n{proc.stderr}"
    report = json.loads(facts_out.read_text(encoding="utf-8"))
    summary = report["summary"]
    assert summary["violation_count"] == 0, f"seo_audit 違反が残っています: {report['violations']}"
    assert summary["sameness_fail_count"] == 0
    assert summary["sameness_max_similarity"] < 0.72
    assert summary["orphan_page_count"] == 0
    assert summary["min_contextual_inlinks"] >= 2
    assert summary["dup_h1_count"] == 0
    assert summary["title_too_long_count"] == 0
    assert summary["todo_marker_count"] == 0


def test_sameness_extractor_strips_header_footer_aside_and_cluster_nav() -> None:
    """SamenessBodyExtractor が header/footer/aside/TopicClusterNav を確実に除外すること。"""
    shared_chrome = "<p>共通ナビゲーション文言と共通サイドバー広告と共通フッター</p>"
    cluster = '<section class="card" aria-label="関連ツール・ガイド導線"><p>全記事で同一のクラスターリンク群</p></section>'
    html_a = (
        f"<!doctype html><html><head><title>A｜SiliconBench</title></head>"
        f"<body><header>{shared_chrome * 8}</header>"
        f"<main><h1>固有見出しA</h1><p>量子化設計によりエントリ帯域での投機デコード速度と電力回収が大きく変わる点を詳述する。</p>{cluster}</main>"
        f"<aside class='sidebar-col'>{shared_chrome * 8}</aside>"
        f"<footer>{shared_chrome * 8}</footer></body></html>"
    )
    html_b = (
        f"<!doctype html><html><head><title>B｜SiliconBench</title></head>"
        f"<body><header>{shared_chrome * 8}</header>"
        f"<main><h1>固有見出しB</h1><p>大規模ワークステーション構成で機密データを外部へ送らず大量コンテキストを捌く場合の投資回収を比較する。</p>{cluster}</main>"
        f"<aside class='sidebar-col'>{shared_chrome * 8}</aside>"
        f"<footer>{shared_chrome * 8}</footer></body></html>"
    )
    res, _errs = seo_audit.audit_sameness(
        {
            "articles/a/index.html": html_a,
            "articles/b/index.html": html_b,
        }
    )
    assert res["fail_count"] == 0
    assert res["max_similarity"] < 0.35


def test_live_dist_revenue_sidebar_and_static_toc_invariants() -> None:
    """全160ページのPC右サイドバー（計算機・公式ASP比較・SSR目次・重複なし）と法定表記・CSS変数整合性を検証する。"""
    affiliate_data = json.loads((ROOT / "src" / "data" / "affiliates.json").read_text(encoding="utf-8"))
    url_to_slug = {
        v["url"].strip(): k
        for k, v in affiliate_data.items()
        if v.get("isAffiliate") and v.get("url")
    }
    legal_rels = {"about/index.html", "privacy/index.html", "en/privacy/index.html"}

    all_pages = sorted(DIST_DIR.rglob("index.html"))
    assert len(all_pages) == 161

    for path in all_pages:
        rel = path.relative_to(DIST_DIR).as_posix()
        html = path.read_text(encoding="utf-8")
        assert 'href="/go/' not in html, f"{rel}: 廃止済み /go/ リンクが残存"
        assert 'class="site-pr-disclosure"' in html, f"{rel}: ファーストビューPR表記がありません"
        expected_amazon = (
            "As an Amazon Associate I earn from qualifying purchases."
            if rel.startswith("en/")
            else "Amazonのアソシエイトとして、SiliconBenchは適格販売により収入を得ています。"
        )
        assert expected_amazon in html, f"{rel}: フッターAmazon第5条表記がありません"

        if rel in legal_rels:
            assert '<aside class="sidebar-col"' not in html, f"{rel}: 法務ページにサイドバーが出ています"
            assert 'class="container"' in html
            continue

        if rel == "index.html":
            assert 'class="sb-home-2d"' in html, "index.html: .sb-home-2d ルートクラスがありません"
            for slug in ("xserver-vps", "ablenet-vps", "sakura-vps"):
                exp_url = affiliate_data[slug]["url"]
                assert exp_url in html or exp_url.replace("&", "&amp;") in html, f"index.html: A8 {slug} URL欠落"
                exp_pix = affiliate_data[slug]["trackingPixelUrl"]
                assert exp_pix in html or exp_pix.replace("&", "&amp;") in html, f"index.html: A8 {slug} ピクセル欠落"
            assert "noreferrer" not in html, "index.html: noreferrer が混入しています"
            continue

        assert 'class="page-shell"' in html, f"{rel}: .page-shell がありません"
        assert '<aside class="sidebar-col"' in html, f"{rel}: .sidebar-col サイドバーがありません"
        assert 'class="sb-calc-link"' in html, f"{rel}: 計算機ショートカットがありません"
        assert 'class="sb-offer-btn"' in html, f"{rel}: 高単価比較ボタンがありません"

        aside_match = re.search(r'<aside class="sidebar-col"[^>]*>(.*?)</aside>', html, re.S)
        assert aside_match is not None
        aside_html = aside_match.group(1)
        offer_links = re.findall(
            r'<a[^>]*class="sb-offer-btn"[^>]*href="([^"]+)"[^>]*rel="([^"]+)"[^>]*data-sb-slug="([^"]+)"',
            aside_html,
        )
        assert len(offer_links) == 2, f"{rel}: サイドバー公式アフィリエイト導線が2件ではありません: {offer_links}"
        for raw_href, rel_attr, slug in offer_links:
            unescaped_href = raw_href.replace("&amp;", "&")
            assert unescaped_href == affiliate_data[slug]["url"], f"{rel}: サイドバーURL不一致: {slug}"
            assert url_to_slug.get(unescaped_href) == slug
            rel_tokens = set(rel_attr.split())
            assert {"nofollow", "sponsored", "noopener"}.issubset(rel_tokens)
            assert "noreferrer" not in rel_tokens
            pixel = affiliate_data[slug].get("trackingPixelUrl", "")
            if pixel:
                assert pixel in aside_html or pixel.replace("&", "&amp;") in aside_html

        lower_aside = aside_html.lower()
        assert "modal" not in lower_aside and "popup" not in lower_aside

        toc_hrefs = re.findall(r'class="sb-toc-link" href="#([^"]+)"', aside_html)
        if rel != "index.html" and not rel.startswith("compatibility/") and not rel.startswith("en/compatibility/"):
            pass
        h2_ids = set(re.findall(r'<h2\b[^>]*\bid="([^"]+)"', html))
        for tid in toc_hrefs:
            assert tid in h2_ids, f"{rel}: 目次アンカー #{tid} に対応する <h2 id> がありません"

        # 互換性個別ページ（56 JA + 56 EN）固有: AffiliateBox 重複なし & 不自然省略文字列なし
        is_compat_entry = (
            (rel.startswith("compatibility/") or rel.startswith("en/compatibility/"))
            and rel not in ("compatibility/index.html", "en/compatibility/index.html")
        )
        if is_compat_entry:
            assert len(toc_hrefs) >= 6, f"{rel}: 互換性ページのSSR目次項目が不足"
            article_match = re.search(r"<article>(.*?)</article>", html, re.S)
            assert article_match is not None
            article_html = article_match.group(1)
            box_hrefs = re.findall(r'<aside class="affiliate-box">.*?href="([^"]+)"', article_html, re.S)
            assert len(box_hrefs) == len(set(box_hrefs)), f"{rel}: 重複 AffiliateBox: {box_hrefs}"
            assert "via Base internal storage" not in article_html
            assert "via Archiving hundreds" not in article_html
            assert "via Switching between coding" not in article_html

    # CSS にポップアップ/オーバーレイがなく、すべての var(--...) が定義されていること
    css = (ROOT / "src" / "styles" / "global.css").read_text(encoding="utf-8")
    assert "@media (min-width: 1080px)" in css
    assert "position: sticky;" in css
    defined_vars = set(re.findall(r"(--[a-zA-Z0-9_-]+)\s*:", css))
    used_vars = set(re.findall(r"var\(\s*(--[a-zA-Z0-9_-]+)\s*[),]", css))
    assert used_vars - defined_vars == set(), f"未定義 CSS 変数: {used_vars - defined_vars}"
