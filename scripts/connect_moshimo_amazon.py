#!/usr/bin/env python3
"""
SiliconBench もしもアフィリエイト（Amazon）公式タグ直接リンク一括接続・状態確認ヘルパー。

Python 3 標準ライブラリのみで動作し、以下の2機能を提供する：
1. `--status`（既定・完全読み取り専用）:
   `affiliates.json`・`worker/redirects.js`・`dist/` の接続状況と参照ページ数（JA/EN）を一覧表示する。
2. 4商品接続モード（`--m4-mac-mini` / `--nvme-ssd-2tb` / `--external-nvme-ssd` / `--watt-power-strip` / `--set`）:
   もしもアフィリエイト管理画面「どこでもリンク」（Amazon.co.jp `a_id=5931195`）で発行した確定URLのみを受け付け、
   プレースホルダや未承認URLを厳格に拒否したうえで、
   `src/data/affiliates.json`・`worker/redirects.js`・`src/lib/affiliateI18n.js`
   （および `--promote-primary` 指定時はサイドバー・互換性マトリクス）を安全に1対1同期する。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
from pathlib import Path
from typing import Any

# 承認済み もしもアフィリエイト（Amazon.co.jp）共通パラメータ（affiliates.json と一致）
EXPECTED_MOSHIMO_HOST = "af.moshimo.com"
EXPECTED_MOSHIMO_PATH = "/af/c/click"
EXPECTED_AMAZON_PARAMS = {
    "a_id": "5931195",
    "p_id": "170",
    "pc_id": "185",
    "pl_id": "4062",
}
MOSHIMO_AMAZON_PIXEL = (
    "https://i.moshimo.com/af/i/impression?a_id=5931195&p_id=170&pc_id=185&pl_id=4062"
)

# affiliates.json (SSOT) が全アフィリエイト項目に要求する ASP 種別・計測パラメータ・rel
MOSHIMO_AMAZON_SSOT_FIELDS: dict[str, Any] = {
    "asp": "moshimo-amazon",
    "params": {
        "a_id": "5931195",
        "promotion_id": "170",
        "pc_id": "185",
        "pl_id": "4062",
        "shop_site_id": "702363",
    },
    "rel": "nofollow sponsored noopener",
}

# プレースホルダ・ダミーURL誤投入を防ぐ拒否パターン
FORBIDDEN_URL_TOKENS = (
    "<",
    ">",
    "{",
    "}",
    "TODO",
    "PLACEHOLDER",
    "EXAMPLE",
    "XXXX",
    "DUMMY",
    "0000000000",
    "B000000000",
    "YOUR_URL",
    "REPLACE_ME",
)

# 対象4商品の既定メタデータ定義（既存キー更新または新規キー追加用）
TARGET_PRESETS: dict[str, dict[str, str]] = {
    "m4-mac-mini": {
        "name": "Apple M4 Mac mini (16GB / 24GB / 32GB)",
        "buttonText": "Apple M4 Mac mini を Amazon で見る",
        "en_name": "Apple M4 Mac mini (16GB / 24GB / 32GB)",
        "en_button": "View Apple M4 Mac mini on Amazon Japan",
    },
    "nvme-ssd-2tb": {
        "name": "M.2 NVMe SSD 2TB（PCIe Gen4）",
        "buttonText": "M.2 NVMe SSD 2TB を Amazon で見る",
        "en_name": "2TB PCIe Gen4 M.2 NVMe SSD",
        "en_button": "View 2TB NVMe SSD on Amazon Japan",
    },
    "external-nvme-ssd": {
        "name": "外付けNVMe SSD (USB4 / Thunderbolt 4対応)",
        "buttonText": "USB4 / ポータブルSSD を Amazon で見る",
        "en_name": "External NVMe SSD (USB4 / Thunderbolt 4)",
        "en_button": "View Portable NVMe SSD on Amazon Japan",
    },
    "watt-checker-power-strip": {
        "name": "ワットチェッカー・雷ガード付き電源タップ",
        "buttonText": "雷ガード電源タップを Amazon で見る",
        "en_name": "Wall Outlet Watt Meter & Surge Strip",
        "en_button": "View Surge Power Strip on Amazon Japan",
    },
}


def _import_seo_audit(repo_root: Path) -> Any:
    """同一リポジトリ（または親スクリプト位置）の seo_audit モジュールを読み込む。"""
    candidates = [repo_root / "scripts", Path(__file__).resolve().parent]
    for cand in candidates:
        if (cand / "seo_audit.py").is_file() and str(cand) not in sys.path:
            sys.path.insert(0, str(cand))
            break
    import seo_audit  # type: ignore[import-not-found]

    return seo_audit


def validate_moshimo_amazon_url(raw_url: str) -> str:
    """承認済みもしもAmazon「どこでもリンク」URLの形式と安全性を厳格に検証する。"""
    url = raw_url.strip()
    if not url:
        raise ValueError("URL が空です。")
    if any(ch.isspace() for ch in url) or "'" in url or '"' in url:
        raise ValueError("URL に空白またはクォート文字が含まれています。")

    upper = url.upper()
    for token in FORBIDDEN_URL_TOKENS:
        if token in upper:
            raise ValueError(f"プレースホルダまたはダミー文字列 '{token}' が含まれているため拒否しました。")

    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != EXPECTED_MOSHIMO_HOST or parsed.path != EXPECTED_MOSHIMO_PATH:
        raise ValueError(
            "もしもアフィリエイト公式クリックURL (https://af.moshimo.com/af/c/click?...) ではありません。"
        )

    qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=False)
    for key, expected_val in EXPECTED_AMAZON_PARAMS.items():
        vals = qs.get(key)
        if not vals or vals[0] != expected_val:
            raise ValueError(
                f"もしも Amazon 承認済みパラメータ {key}={expected_val} が一致しません (got={vals})。"
            )

    dest_vals = qs.get("url")
    if not dest_vals or not dest_vals[0]:
        raise ValueError("遷移先 `url=` パラメータが不足しています。")

    dest_url = dest_vals[0]
    dest_parsed = urllib.parse.urlparse(dest_url)
    if dest_parsed.scheme != "https" or dest_parsed.netloc not in ("www.amazon.co.jp", "amazon.co.jp"):
        raise ValueError(f"遷移先が Amazon.co.jp ではありません: {dest_url}")

    # 商品ページ (/dp/<ASIN> または /gp/product/<ASIN>) もしくは検索結果などの有効パスを要求
    if not dest_parsed.path or dest_parsed.path == "/":
        raise ValueError(f"遷移先の Amazon 商品パスが指定されていません: {dest_url}")

    dp_match = re.search(r"/(?:dp|gp/product)/([A-Za-z0-9]{10})(?:/|$|\?)", dest_parsed.path)
    if dp_match:
        asin = dp_match.group(1).upper()
        if asin in ("0000000000", "B000000000", "XXXXXXXXXX"):
            raise ValueError(f"ダミー ASIN '{asin}' は登録できません。")

    return url


def classify_entry(entry: dict[str, Any]) -> str:
    """affiliates.json の各エントリを種別分類する。"""
    url = str(entry.get("url", ""))
    is_go = bool(entry.get("isAffiliate") or entry.get("useGoRedirect"))
    if not is_go:
        return "direct_non_affiliate"
    if entry.get("status") == "pending_url":
        return "a8_slot_pending"
    if "px.a8.net" in url:
        return "a8_vps_domain"
    if "a_id=5931195" in url and "p_id=170" in url:
        return "moshimo_amazon"
    if "a_id=5931194" in url and "p_id=54" in url:
        return "moshimo_rakuten"
    return "other_go"


def collect_status(repo_root: Path) -> dict[str, Any]:
    """現在の公式アフィリエイトリンク接続状態・worker許可リスト同期状態・dist参照ページ数（JA/EN）を読み取り専用で集計する。"""
    aff_path = repo_root / "src" / "data" / "affiliates.json"
    redir_path = repo_root / "worker" / "redirects.js"
    dist_dir = repo_root / "dist"

    aff: dict[str, dict[str, Any]] = json.loads(aff_path.read_text(encoding="utf-8"))
    redir_text = redir_path.read_text(encoding="utf-8")
    redir_map = dict(re.findall(r"""['"]([a-z0-9-]+)['"]\s*:\s*['"](https?://[^'"]+)['"]""", redir_text))

    ja_counts: dict[str, int] = {k: 0 for k in aff}
    en_counts: dict[str, int] = {k: 0 for k in aff}

    if dist_dir.is_dir():
        html_files = sorted(dist_dir.rglob("index.html"))
        for hf in html_files:
            rel = "/" + hf.relative_to(dist_dir).as_posix().replace("index.html", "")
            is_en = rel.startswith("/en/")
            txt = hf.read_text(encoding="utf-8", errors="replace")
            for k, meta in aff.items():
                raw_url = str(meta.get("url", "")).strip()
                if not raw_url:
                    continue
                esc_url = raw_url.replace("&", "&amp;")
                if f'href="{raw_url}"' in txt or f'href="{esc_url}"' in txt:
                    (en_counts if is_en else ja_counts)[k] += 1

    counts_by_kind: dict[str, int] = {}
    rows: list[dict[str, Any]] = []
    for k, meta in aff.items():
        kind = classify_entry(meta)
        counts_by_kind[kind] = counts_by_kind.get(kind, 0) + 1
        rows.append(
            {
                "slug": k,
                "kind": kind,
                "is_go": bool(meta.get("isAffiliate") or meta.get("useGoRedirect")),
                "in_worker": k in redir_map,
                "url_synced": (redir_map.get(k) == meta.get("url")) if (k in redir_map) else False,
                "ja_pages": ja_counts.get(k, 0),
                "en_pages": en_counts.get(k, 0),
                "name": meta.get("name", ""),
                "url": meta.get("url", ""),
            }
        )

    seo_audit = _import_seo_audit(repo_root)
    worker_violations = seo_audit.audit_worker_redirects(redir_path, aff_path)

    return {
        "total_keys": len(aff),
        "active_go_keys": len(redir_map),
        "counts_by_kind": counts_by_kind,
        "worker_violations": worker_violations,
        "rows": rows,
    }


def render_worker_redirects_js(aff: dict[str, dict[str, Any]]) -> str:
    """affiliates.json から worker/redirects.js を決定論的に生成する。"""
    a8_items: list[tuple[str, str]] = []
    rakuten_items: list[tuple[str, str]] = []
    amazon_items: list[tuple[str, str]] = []
    other_items: list[tuple[str, str]] = []

    for slug, meta in aff.items():
        if not (meta.get("isAffiliate") or meta.get("useGoRedirect")):
            continue
        url = str(meta["url"]).strip()
        kind = classify_entry(meta)
        if kind == "a8_vps_domain":
            a8_items.append((slug, url))
        elif kind == "moshimo_rakuten":
            rakuten_items.append((slug, url))
        elif kind == "moshimo_amazon":
            amazon_items.append((slug, url))
        else:
            other_items.append((slug, url))

    lines = [
        "// 受動クリック計測用アフィリエイト許可リスト（src/data/affiliates.json と同期管理）",
        "export const REDIRECT_MAP = Object.freeze({",
    ]
    if a8_items:
        lines.append("  // 承認済み A8.net VPS・ドメインリンク")
        for slug, url in a8_items:
            lines.append(f"  '{slug}': '{url}',")
    if rakuten_items:
        lines.append("  // 承認済み もしもアフィリエイト（楽天市場）")
        for slug, url in rakuten_items:
            lines.append(f"  '{slug}': '{url}',")
    if amazon_items:
        lines.append("  // 承認済み もしもアフィリエイト（Amazon.co.jp）")
        for slug, url in amazon_items:
            lines.append(f"  '{slug}': '{url}',")
    if other_items:
        lines.append("  // その他アフィリエイトリンク")
        for slug, url in other_items:
            lines.append(f"  '{slug}': '{url}',")
    lines.append("});")
    return "\n".join(lines) + "\n"


def update_affiliate_i18n_js(i18n_text: str, updated_slugs: list[str]) -> str:
    """src/lib/affiliateI18n.js の英語ボタン文言・新規スラグ定義を安全に同期する。"""
    text = i18n_text
    for slug in updated_slugs:
        preset = TARGET_PRESETS.get(slug)
        if not preset:
            continue
        block_pat = re.compile(
            rf"('{re.escape(slug)}'\s*:\s*\{{[^}}]*?buttonText\s*:\s*')([^']*)(')",
            re.DOTALL,
        )
        if block_pat.search(text):
            text = block_pat.sub(
                lambda m, btn=preset["en_button"]: f"{m.group(1)}{btn}{m.group(3)}",
                text,
                count=1,
            )
        else:
            # 未登録スラグ（例: nvme-ssd-2tb）を EN_AFFILIATE_COPY 末尾に追加
            insert_block = (
                f"  '{slug}': {{\n"
                f"    name: '{preset['en_name']}',\n"
                f"    buttonText: '{preset['en_button']}',\n"
                f"  }},\n"
                "};"
            )
            text = re.sub(r"\n\};\n\n/\*\*", f"\n{insert_block}\n\n/**", text, count=1)
    return text


def promote_primary_in_sidebar_js(sidebar_text: str) -> str:
    """src/lib/sidebarConfig.js の既定主力オファーを rakuten-m4-mac-mini から m4-mac-mini へ昇格する。"""
    text = sidebar_text
    if "'m4-mac-mini':" not in text:
        m4_meta_block = (
            "  'm4-mac-mini': {\n"
            "    ja: { badge: 'ハードウェア本命', summary: 'M4 16GB基準の実測（27B Q2_0 16.21 tok/s）を軸に比較できる主力機。' },\n"
            "    en: { badge: 'Primary Host', summary: 'Compare M4 hardware pricing around our 16.21 tok/s 16GB empirical baseline.' },\n"
            "  },\n"
        )
        text = text.replace("  'rakuten-m4-mac-mini': {", m4_meta_block + "  'rakuten-m4-mac-mini': {", 1)

    fn_pat = re.compile(r"(function selectOfferKeys\(canonicalPath\)\s*\{.*?\n\})", re.DOTALL)
    m = fn_pat.search(text)
    if m:
        replaced_fn = m.group(1).replace("'rakuten-m4-mac-mini'", "'m4-mac-mini'")
        text = text[: m.start(1)] + replaced_fn + text[m.end(1) :]
    return text


def promote_primary_in_compat_engine_js(engine_text: str) -> str:
    """src/lib/compatibilityEngine.js の pickGoKeys 内の主力 Mac 枠を m4-mac-mini へ昇格する。"""
    fn_pat = re.compile(r"(function pickGoKeys\(hw,\s*verdict\)\s*\{.*?\n\})", re.DOTALL)
    m = fn_pat.search(engine_text)
    if not m:
        return engine_text
    replaced_fn = m.group(1).replace("'rakuten-m4-mac-mini'", "'m4-mac-mini'")
    return engine_text[: m.start(1)] + replaced_fn + engine_text[m.end(1) :]


def apply_updates(
    repo_root: Path,
    updates: dict[str, str],
    *,
    promote_primary: bool = False,
    dry_run: bool = False,
) -> dict[str, Any]:
    """検証済みもしもAmazon URLを設定ファイル群へ安全に適用する。"""
    # 1. 全入力URLを事前検証（1件でも不正なら一切書き込まない）
    validated: dict[str, str] = {}
    for slug, raw_url in updates.items():
        if not re.fullmatch(r"[a-z0-9-]+", slug):
            raise ValueError(f"不正なスラグ形式です: {slug}")
        validated[slug] = validate_moshimo_amazon_url(raw_url)

    aff_path = repo_root / "src" / "data" / "affiliates.json"
    redir_path = repo_root / "worker" / "redirects.js"
    i18n_path = repo_root / "src" / "lib" / "affiliateI18n.js"
    sidebar_path = repo_root / "src" / "lib" / "sidebarConfig.js"
    matrix_path = repo_root / "src" / "data" / "compatibilityMatrix.json"
    engine_path = repo_root / "src" / "lib" / "compatibilityEngine.js"

    aff: dict[str, dict[str, Any]] = json.loads(aff_path.read_text(encoding="utf-8"))
    for slug, url in validated.items():
        preset = TARGET_PRESETS.get(slug)
        if slug in aff:
            entry = aff[slug]
            entry["url"] = url
            entry["trackingPixelUrl"] = MOSHIMO_AMAZON_PIXEL
            if preset:
                entry["buttonText"] = preset["buttonText"]
            entry["isAffiliate"] = True
            entry["useGoRedirect"] = False
            entry.update(MOSHIMO_AMAZON_SSOT_FIELDS)
        elif preset:
            aff[slug] = {
                "name": preset["name"],
                "url": url,
                "trackingPixelUrl": MOSHIMO_AMAZON_PIXEL,
                "buttonText": preset["buttonText"],
                "isAffiliate": True,
                "useGoRedirect": False,
                **MOSHIMO_AMAZON_SSOT_FIELDS,
            }
        else:
            raise ValueError(
                f"未知のスラグ '{slug}' です。既存スラグまたはプリセット ({', '.join(TARGET_PRESETS)}) を指定してください。"
            )

    planned_writes: dict[Path, str] = {
        aff_path: json.dumps(aff, ensure_ascii=False, indent=2) + "\n",
        redir_path: render_worker_redirects_js(aff),
    }

    if i18n_path.is_file():
        old_i18n = i18n_path.read_text(encoding="utf-8")
        new_i18n = update_affiliate_i18n_js(old_i18n, list(validated.keys()))
        if new_i18n != old_i18n:
            planned_writes[i18n_path] = new_i18n

    # nvme-ssd-2tb 接続時または promote_primary 指定時は compatibilityMatrix.json を更新
    if matrix_path.is_file() and ("nvme-ssd-2tb" in validated or promote_primary):
        matrix_obj = json.loads(matrix_path.read_text(encoding="utf-8"))
        matrix_changed = False
        for hw in matrix_obj.get("hardware", []):
            if "nvme-ssd-2tb" in validated and hw.get("primaryGoKey") == "rakuten-nvme-ssd-2tb":
                hw["primaryGoKey"] = "nvme-ssd-2tb"
                matrix_changed = True
            if promote_primary and aff.get("m4-mac-mini", {}).get("isAffiliate") and hw.get("primaryGoKey") == "rakuten-m4-mac-mini":
                hw["primaryGoKey"] = "m4-mac-mini"
                matrix_changed = True
        if matrix_changed:
            planned_writes[matrix_path] = json.dumps(matrix_obj, ensure_ascii=False, indent=2) + "\n"

    if promote_primary and aff.get("m4-mac-mini", {}).get("isAffiliate"):
        if sidebar_path.is_file():
            old_sb = sidebar_path.read_text(encoding="utf-8")
            new_sb = promote_primary_in_sidebar_js(old_sb)
            if new_sb != old_sb:
                planned_writes[sidebar_path] = new_sb
        if engine_path.is_file():
            old_eng = engine_path.read_text(encoding="utf-8")
            new_eng = promote_primary_in_compat_engine_js(old_eng)
            if new_eng != old_eng:
                planned_writes[engine_path] = new_eng

    # 書き込み前に全出力テキストの禁止ブランド語をチェック
    seo_audit = _import_seo_audit(repo_root)
    for target_path, content in planned_writes.items():
        hits = seo_audit.find_forbidden_terms(content)
        if hits:
            raise ValueError(f"{target_path.name} に禁止ワードが含まれるため中断しました: {', '.join(hits)}")

    if not dry_run:
        for target_path, content in planned_writes.items():
            target_path.write_text(content, encoding="utf-8")
        violations = seo_audit.audit_worker_redirects(redir_path, aff_path)
        if violations:
            raise RuntimeError(f"同期後の整合性チェックで違反を検出: {violations}")

    return {
        "updated_slugs": sorted(validated.keys()),
        "promote_primary": promote_primary,
        "dry_run": dry_run,
        "written_files": [str(p.relative_to(repo_root)) for p in planned_writes],
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """CLI 引数を解析する。"""
    parser = argparse.ArgumentParser(
        description="SiliconBench もしもアフィリエイト（Amazon）公式直接リンク状態確認・1分安全接続ツール"
    )
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="SiliconBench リポジトリルートパス（既定: このスクリプトの親ディレクトリ）",
    )
    parser.add_argument(
        "--status",
        action="store_true",
        help="現在のアフィリエイト接続状況・同期整合・JA/EN参照ページ数を読み取り専用で表示する",
    )
    parser.add_argument("--m4-mac-mini", dest="m4_mac_mini", help="新品 Apple M4 Mac mini のもしも Amazon どこでもリンク URL")
    parser.add_argument("--nvme-ssd-2tb", dest="nvme_ssd_2tb", help="内蔵 M.2 NVMe SSD 2TB (PCIe Gen4) のもしも Amazon どこでもリンク URL")
    parser.add_argument("--external-nvme-ssd", dest="external_nvme_ssd", help="外付け USB4 / ポータブル NVMe SSD のもしも Amazon どこでもリンク URL")
    parser.add_argument("--watt-power-strip", dest="watt_power_strip", help="雷ガード付き電源タップ / ワットチェッカーのもしも Amazon どこでもリンク URL")
    parser.add_argument(
        "--set",
        action="append",
        default=[],
        metavar="SLUG=URL",
        help="任意スラグのもしも Amazon URL を設定（複数回指定可）",
    )
    parser.add_argument(
        "--promote-primary",
        action="store_true",
        help="m4-mac-mini 接続時、右サイドバーおよび互換性マトリクスの主力枠を楽天検索から m4-mac-mini 公式リンクへ昇格する",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="ファイルを書き換えずにバリデーションと変更予定一覧のみ確認する",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """CLI エントリーポイント。"""
    args = parse_args(argv)
    repo_root = args.repo_root.resolve()

    updates: dict[str, str] = {}
    if args.m4_mac_mini is not None:
        updates["m4-mac-mini"] = args.m4_mac_mini
    if args.nvme_ssd_2tb is not None:
        updates["nvme-ssd-2tb"] = args.nvme_ssd_2tb
    if args.external_nvme_ssd is not None:
        updates["external-nvme-ssd"] = args.external_nvme_ssd
    if args.watt_power_strip is not None:
        updates["watt-checker-power-strip"] = args.watt_power_strip
    for pair in args.set:
        if "=" not in pair:
            print(f"ERROR: --set は SLUG=URL 形式で指定してください: {pair}", file=sys.stderr)
            return 1
        slug, url = pair.split("=", 1)
        updates[slug.strip()] = url.strip()

    if args.status or not updates:
        st = collect_status(repo_root)
        print(
            f"SiliconBench アフィリエイト接続監査: 全 {st['total_keys']} キー / "
            f"有効アフィリエイト {st['active_go_keys']} 件 / Worker整合違反 {len(st['worker_violations'])} 件"
        )
        print(f"内訳: {json.dumps(st['counts_by_kind'], ensure_ascii=False)}")
        print(f"{'SLUG':26s} | {'KIND':20s} | {'WORKER':6s} | {'JA':>3s} | {'EN':>3s} | NAME")
        print("-" * 96)
        for row in st["rows"]:
            w_flag = "SYNC" if row["url_synced"] else ("DIFF" if row["in_worker"] else "NONE")
            print(
                f"{row['slug']:26s} | {row['kind']:20s} | {w_flag:6s} | "
                f"{row['ja_pages']:3d} | {row['en_pages']:3d} | {row['name']}"
            )
        if st["worker_violations"]:
            for v in st["worker_violations"]:
                print(f"VIOLATION: {v}", file=sys.stderr)
            return 1
        return 0

    try:
        result = apply_updates(
            repo_root,
            updates,
            promote_primary=args.promote_primary,
            dry_run=args.dry_run,
        )
    except (ValueError, RuntimeError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    mode_label = "DRY-RUN" if result["dry_run"] else "APPLIED"
    print(f"[{mode_label}] 更新スラグ: {', '.join(result['updated_slugs'])}")
    print(f"[{mode_label}] 対象ファイル: {', '.join(result['written_files'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
