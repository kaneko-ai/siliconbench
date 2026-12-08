#!/usr/bin/env python3
"""
SiliconBench 自動生成互換表 112 ページ（56 JA + 56 EN）の静的プレトリアージ解析スクリプト。

GSC（URL Inspection / Search Analytics）の実測データが揃った瞬間に、
「親ハブ・計算機へ統合 / noindex すべき薄いページ」と「恒久保護・内部リンク強化すべきページ」を
迷わず判定できるよう、dist/ の全 160 ページから以下を静的に計測・優先順位付けする（Python 3 標準ライブラリのみ）:
  1. 本文文字数・トークン数（<main> 内・aside/nav 除外）
  2. 独自データ密度（一次実測区分・同一言語内 4-gram 独自率・数値スペック密度）
  3. 内部リンク構造（主力 48 ページからの被リンク数・全 160 ページからの被リンク数・発内部リンク数）
  4. テンプレート重複傾向（seo_audit.py と同一の Sameness 複合類似度・最近傍兄弟ページ）
  5. 実務検索需要・判定区分（極端な OOM 構成や 128GB×7B 過剰構成 vs 境界線構成）
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import seo_audit  # noqa: E402

NUMERIC_FACT_RE = re.compile(
    r"(?:[¥$±+\-]?\d[\d,]*(?:\.\d+)?\s*(?:GiB|GB/s|GB|MB|tok/s|t/s|W|kWh|K|B|%|円|ヶ月|mo))"
    r"|\b\d+(?:\.\d+)?(?:B|K|GB|GiB)\b",
    re.IGNORECASE,
)


def _is_compat_entry_rel(rel_path: str) -> bool:
    """dist 相対パスが自動生成 112 ページ（日56 + 英56）に該当するか判定する。"""
    if rel_path in ("compatibility/index.html", "en/compatibility/index.html"):
        return False
    return (
        rel_path.startswith("compatibility/") or rel_path.startswith("en/compatibility/")
    ) and rel_path.endswith("/index.html")


def _rel_to_url_path(rel_path: str) -> str:
    if rel_path == "index.html":
        return "/"
    return "/" + rel_path.removesuffix("index.html")


def _detect_verdict_and_measured_tier(slug: str, raw_html: str) -> tuple[str, str]:
    """互換性スラグと HTML クラスから実測区分と動作判定を特定する。"""
    if slug == "m4-16gb-bonsai-25-27b-q2-0-mtp":
        measured_tier = "full_measured"
    elif slug.startswith("m4-16gb-"):
        measured_tier = "metal_limit_measured"
    else:
        measured_tier = "formula_only"

    if "verdict-oom" in raw_html:
        verdict = "oom_vps"
    elif "verdict-swap" in raw_html:
        verdict = "swap_risk"
    elif "verdict-tight" in raw_html:
        verdict = "tight_4k"
    else:
        verdict = "comfortable"
    return measured_tier, verdict


def _detect_low_utility_reason(slug: str, verdict: str) -> str:
    """実用上の検索需要・意思決定価値が低い極端組み合わせにタグ付けする。"""
    if verdict == "oom_vps" and (
        slug.endswith("-llama-33-70b-q4-k-m") or slug.endswith("-deepseek-r1-32b-q8-0")
    ) and not slug.startswith("m4-16gb-"):
        return "極端容量超過(未実測機×大型モデル)"
    if slug.startswith("m4-max-128gb-") and (
        slug.endswith("-qwen25-7b-q4-k-m")
        or slug.endswith("-qwen25-14b-q4-k-m")
        or slug.endswith("-deepseek-r1-14b-q4-k-m")
        or slug.endswith("-bonsai-25-27b-q2-0-mtp")
    ):
        return "極端オーバースペック(128GB機×小中型モデル)"
    if slug.startswith("m4-max-64gb-") and slug.endswith("-qwen25-7b-q4-k-m"):
        return "オーバースペック(64GB機×7Bモデル)"
    return ""


def _sameness_pair_score(a: dict[str, Any], b: dict[str, Any]) -> float:
    """seo_audit.analyze_sameness_records と同一の複合類似度を算出する。"""
    sim3 = seo_audit._cosine_sim(a["ng3"], b["ng3"])
    sim4 = seo_audit._jaccard_sim(a["ng4"], b["ng4"])
    if a["headings"] or b["headings"]:
        h_jacc = seo_audit._jaccard_sim(a["headings_set"], b["headings_set"])
        h_seq = SequenceMatcher(None, a["headings"], b["headings"]).ratio()
        simh = 0.5 * h_jacc + 0.5 * h_seq
    else:
        simh = 0.0
    return 0.40 * sim3 + 0.35 * sim4 + 0.25 * simh


def analyze_compat_112(dist_dir: Path) -> dict[str, Any]:
    """dist/ 内の全 160 HTML を読み込み、自動生成互換表 112 ページの静的プレトリアージ結果を返す。"""
    html_files = sorted(dist_dir.rglob("index.html"))
    if not html_files:
        raise RuntimeError(f"dist/ にビルド済み HTML が見つかりません: {dist_dir}")

    in_links_all: Counter[str] = Counter()
    in_links_core: Counter[str] = Counter()
    out_links_map: dict[str, int] = {}
    compat_raw: dict[str, str] = {}

    for hf in html_files:
        rel = hf.relative_to(dist_dir).as_posix()
        raw = hf.read_text(encoding="utf-8")
        is_compat = _is_compat_entry_rel(rel)
        if is_compat:
            compat_raw[rel] = raw

        parser = seo_audit.PageAuditParser()
        parser.feed(raw)
        parser.close()
        out_paths = seo_audit.extract_unique_internal_paths(rel, parser.main_links)
        out_links_map[rel] = len(out_paths)

        for target_path in out_paths:
            in_links_all[target_path] += 1
            if not is_compat:
                in_links_core[target_path] += 1

    # 112 ページ分の本文・Sameness 特徴量・4-gram 出現文書頻度を計算
    features_by_rel: dict[str, dict[str, Any]] = {}
    body_meta_by_rel: dict[str, dict[str, Any]] = {}
    df_ng4_by_lang: dict[str, Counter[tuple[str, ...]]] = {"ja": Counter(), "en": Counter()}

    for rel, raw in sorted(compat_raw.items()):
        lang = "en" if rel.startswith("en/") else "ja"
        feat = seo_audit.compute_sameness_features(rel, raw)
        features_by_rel[rel] = feat
        for ng in feat["ng4"]:
            df_ng4_by_lang[lang][ng] += 1

        ex = seo_audit.SamenessBodyExtractor()
        ex.feed(raw)
        ex.close()
        plain_body = " ".join(" ".join(ex.text_parts).split())
        char_count = len(plain_body)
        word_tokens = (
            re.findall(r"[a-zA-Z0-9]+", plain_body)
            if lang == "en"
            else re.findall(r"[一-龥ぁ-んァ-ヶーa-zA-Z0-9]+", plain_body)
        )
        numeric_hits = set(m.group(0).strip().lower() for m in NUMERIC_FACT_RE.finditer(plain_body))
        numeric_density = round(len(numeric_hits) / max(char_count / 1000.0, 0.1), 2)
        body_meta_by_rel[rel] = {
            "body_chars": char_count,
            "token_count": len(word_tokens),
            "unique_numeric_facts": len(numeric_hits),
            "numeric_density_per_1k": numeric_density,
        }

    # 同一言語内の兄弟ページ間類似度・独自 4-gram 比率を算出してスコア化
    rows: list[dict[str, Any]] = []
    compat_rels_by_lang: dict[str, list[str]] = {
        "ja": [r for r in sorted(compat_raw) if not r.startswith("en/")],
        "en": [r for r in sorted(compat_raw) if r.startswith("en/")],
    }

    for lang in ("ja", "en"):
        lang_rels = compat_rels_by_lang[lang]
        for rel in lang_rels:
            feat = features_by_rel[rel]
            url_path = _rel_to_url_path(rel)
            slug = url_path.strip("/").split("/")[-1]
            measured_tier, verdict = _detect_verdict_and_measured_tier(slug, compat_raw[rel])
            low_utility_reason = _detect_low_utility_reason(slug, verdict)

            # 兄弟間類似度（同一言語55ページとの総当たり）
            sims: list[tuple[float, str]] = []
            for other_rel in lang_rels:
                if other_rel == rel:
                    continue
                sims.append((_sameness_pair_score(feat, features_by_rel[other_rel]), _rel_to_url_path(other_rel)))
            sims.sort(key=lambda x: (-x[0], x[1]))
            max_sim, nearest_sibling = sims[0] if sims else (0.0, "")
            top3_mean_sim = sum(s for s, _ in sims[:3]) / min(len(sims), 3) if sims else 0.0

            # 同一言語内で 2 ページ以下にしか現れない独自 4-gram の割合
            ng4_set = feat["ng4"]
            unique_ng4 = sum(1 for ng in ng4_set if df_ng4_by_lang[lang][ng] <= 2)
            unique_shingle_ratio = round(unique_ng4 / len(ng4_set), 4) if ng4_set else 0.0

            in_core = in_links_core.get(url_path, 0)
            in_total = in_links_all.get(url_path, 0)
            out_internal = out_links_map.get(rel, 0)
            bmeta = body_meta_by_rel[rel]

            # 決定論的プレトリアージ優先スコア（高いほど GSC 未インデックス時に noindex / 統合候補）
            if measured_tier == "full_measured":
                score = 0.0
                tier = "Protected"
                action = "恒久インデックス保護（実機一次実測ペア）"
            else:
                score = 0.0
                score += 30.0 if measured_tier == "formula_only" else 10.0
                if in_core == 0:
                    score += 24.0
                elif in_core == 1:
                    score += 10.0
                # 類似度寄与（0.45〜0.70 を 0〜26点へ線形写像）
                sim_norm = max(0.0, min(1.0, (max_sim - 0.45) / 0.25))
                score += 26.0 * sim_norm
                # 独自4-gram不足寄与（最大14点）
                score += 14.0 * max(0.0, min(1.0, 1.0 - unique_shingle_ratio))
                # 検索需要・境界線補正
                if low_utility_reason:
                    score += 12.0
                elif verdict in ("swap_risk", "tight_4k"):
                    score -= 8.0
                score = round(max(0.0, min(100.0, score)), 1)

                if measured_tier == "formula_only" and in_core <= 1 and (score >= 68.0 or bool(low_utility_reason)):
                    tier = "P1"
                    action = "最優先統合/noindex候補（GSC未インデックス時は親ハブ・計算機へ統合）"
                elif measured_tier == "formula_only" and in_core <= 1 and score >= 54.0:
                    tier = "P2"
                    action = "準優先トリアージ候補（14日後のGSC表示回数0なら統合/noindex）"
                else:
                    tier = "Keep-Watch"
                    action = "維持・経過観察（実測基盤/境界線構成/主力被リンクあり）"

            rows.append(
                {
                    "path": url_path,
                    "rel_path": rel,
                    "lang": lang,
                    "slug": slug,
                    "tier": tier,
                    "pretriage_score": score,
                    "measured_tier": measured_tier,
                    "verdict": verdict,
                    "body_chars": bmeta["body_chars"],
                    "token_count": bmeta["token_count"],
                    "unique_shingle_ratio": unique_shingle_ratio,
                    "numeric_density_per_1k": bmeta["numeric_density_per_1k"],
                    "in_links_from_core_48": in_core,
                    "in_links_total": in_total,
                    "out_internal_links": out_internal,
                    "max_sibling_similarity": round(max_sim, 4),
                    "top3_mean_similarity": round(top3_mean_sim, 4),
                    "nearest_sibling": nearest_sibling,
                    "low_utility_reason": low_utility_reason,
                    "recommended_action": action,
                }
            )

    tier_rank = {"P1": 0, "P2": 1, "Keep-Watch": 2, "Protected": 3}
    rows.sort(
        key=lambda r: (
            tier_rank[r["tier"]],
            -r["pretriage_score"],
            -r["max_sibling_similarity"],
            r["path"],
        )
    )

    tier_counts = Counter(r["tier"] for r in rows)
    avg_chars_ja = round(
        sum(r["body_chars"] for r in rows if r["lang"] == "ja") / max(1, len(compat_rels_by_lang["ja"])), 1
    )
    avg_chars_en = round(
        sum(r["body_chars"] for r in rows if r["lang"] == "en") / max(1, len(compat_rels_by_lang["en"])), 1
    )

    return {
        "summary": {
            "total_compat_pages": len(rows),
            "ja_pages": len(compat_rels_by_lang["ja"]),
            "en_pages": len(compat_rels_by_lang["en"]),
            "tier_counts": {
                "P1": tier_counts.get("P1", 0),
                "P2": tier_counts.get("P2", 0),
                "Keep-Watch": tier_counts.get("Keep-Watch", 0),
                "Protected": tier_counts.get("Protected", 0),
            },
            "avg_body_chars_ja": avg_chars_ja,
            "avg_body_chars_en": avg_chars_en,
            "max_sibling_similarity_overall": max((r["max_sibling_similarity"] for r in rows), default=0.0),
        },
        "rows": rows,
    }


def render_pretriage_markdown(data: dict[str, Any]) -> str:
    """静的プレトリアージ解析結果を OPSEC ゼロの Markdown レポートへ整形する。"""
    s = data["summary"]
    rows = data["rows"]
    tc = s["tier_counts"]
    p1_rows = [r for r in rows if r["tier"] == "P1"]
    protected_rows = [r for r in rows if r["tier"] == "Protected"]

    lines: list[str] = [
        "# SiliconBench 自動生成互換表 112 ページ 静的プレトリアージレポート",
        "",
        "> 本レポートは `dist/` のビルド済み全 160 ページを対象に、自動生成された互換表 112 ページ（日 56 + 英 56）の",
        "> 本文文字数・独自データ密度・内部リンク数・兄弟ページ間テンプレート類似度を静的に計測した事前仕分け表です。",
        "> **重要**: 本レポートのみで即時 `noindex` は行わず、`scripts/gsc_audit.py` の URL Inspection（未インデックス滞留）および",
        "> Search Analytics（直近 90 日の表示回数・クリック）結果と突合したうえで 14 日以内に最終判定してください。",
        "",
        "## 1. 全体サマリー",
        "",
        "| 項目 | 数値 |",
        "| --- | ---: |",
        f"| 分析対象（自動生成互換表） | **{s['total_compat_pages']} ページ**（JA {s['ja_pages']} / EN {s['en_pages']}） |",
        f"| **Tier P1（最優先 `noindex` / 親ハブ・計算機統合候補）** | **{tc['P1']} ページ** |",
        f"| **Tier P2（準優先トリアージ候補：GSC 表示 0 なら統合）** | **{tc['P2']} ページ** |",
        f"| **Tier Keep-Watch（維持・内部リンク強化候補）** | **{tc['Keep-Watch']} ページ** |",
        f"| **Tier Protected（実機一次実測ペア・恒久保護）** | **{tc['Protected']} ページ** |",
        f"| 平均本文文字数（JA / EN） | {s['avg_body_chars_ja']} 文字 / {s['avg_body_chars_en']} 文字 |",
        f"| 兄弟ページ最大複合類似度（`seo_audit.py` 基準 `< 0.72`） | `{s['max_sibling_similarity_overall']:.4f}` |",
        "",
        "## 2. GSC 結果到着後の 14 日トリアージ判定ルール",
        "",
        "1. **Protected（2 ページ）**: M4 Mac mini 16GB 実機一次実測ペア（日・英）。GSC 状態にかかわらず **絶対に `noindex` しない**。",
        "2. **Tier P1 ∩ GSC 未インデックス（`Discovered/Crawled - currently not indexed`）かつ 90 日表示 0**: 最優先で `noindex`＋`sitemap` 除外し、読者導線を親ハブ（`/compatibility/`・`/en/compatibility/`）および速度・KV 計算機へ集約する。",
        "3. **Tier P2 ∩ GSC 未インデックスかつ 90 日表示 0**: P1 整理後に依然として未インデックスのまま滞留する場合、第 2 波として親ハブ統合または `noindex` 対象とする。",
        "4. **Tier Keep-Watch（M4 16GB Metal 実測群・`swap_risk`/`tight_4k` 境界線群・主力記事被リンクあり）**: 購買意思決定に直結するため原則維持し、GSC 8〜20 位クエリが見えたページから優先して実測注記・FAQ を肉付けする。",
        "",
        "## 3. 恒久保護ページ（Protected: 2 ページ）",
        "",
        "| パス | 言語 | 本文文字数 | 独自 4-gram 率 | 主力48p被リンク | 最大兄弟類似度 | 判定 |",
        "| --- | --- | ---: | ---: | ---: | ---: | --- |",
    ]
    for r in protected_rows:
        lines.append(
            f"| `{r['path']}` | {r['lang'].upper()} | {r['body_chars']} | {r['unique_shingle_ratio'] * 100:.1f}% | "
            f"{r['in_links_from_core_48']} | {r['max_sibling_similarity']:.4f} | `{r['verdict']}` |"
        )
    lines.append("")

    lines.extend(
        [
            f"## 4. 最優先トリアージ候補（Tier P1: 上位 20 件 / 全 {len(p1_rows)} 件）",
            "",
            "| 順位 | パス | スコア | 区分 | 判定 | 文字数 | 独自4g率 | 主力被リンク | 最大類似度 | 主な理由 |",
            "| ---: | --- | ---: | --- | --- | ---: | ---: | ---: | ---: | --- |",
        ]
    )
    for idx, r in enumerate(p1_rows[:20], start=1):
        reason = r["low_utility_reason"] or f"未実測推算・類似度 {r['max_sibling_similarity']:.3f} ({r['nearest_sibling']})"
        lines.append(
            f"| {idx} | `{r['path']}` | {r['pretriage_score']:.1f} | `{r['measured_tier']}` | `{r['verdict']}` | "
            f"{r['body_chars']} | {r['unique_shingle_ratio'] * 100:.1f}% | {r['in_links_from_core_48']} | "
            f"{r['max_sibling_similarity']:.4f} | {reason} |"
        )
    lines.append("")

    lines.extend(
        [
            "## 5. 全 112 ページ静的プレトリアージ一覧（優先度順）",
            "",
            "| # | Tier | スコア | パス | 区分 | 判定 | 文字数 | 独自4g率 | 数値密度/1k | 主力被リンク | 全被リンク | 発リンク | 最大兄弟類似度 | 最近傍兄弟 |",
            "| ---: | --- | ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
        ]
    )
    for idx, r in enumerate(rows, start=1):
        lines.append(
            f"| {idx} | **{r['tier']}** | {r['pretriage_score']:.1f} | `{r['path']}` | `{r['measured_tier']}` | "
            f"`{r['verdict']}` | {r['body_chars']} | {r['unique_shingle_ratio'] * 100:.1f}% | "
            f"{r['numeric_density_per_1k']:.1f} | {r['in_links_from_core_48']} | {r['in_links_total']} | "
            f"{r['out_internal_links']} | {r['max_sibling_similarity']:.4f} | `{r['nearest_sibling']}` |"
        )
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="SiliconBench 自動生成互換表 112 ページの静的プレトリアージを実行")
    parser.add_argument("--dist", type=Path, default=repo_root / "dist")
    parser.add_argument("--out-md", type=Path, default=repo_root / "reports" / "compat_112_pretriage.md")
    args = parser.parse_args(argv)

    result = analyze_compat_112(args.dist.resolve())
    md_text = render_pretriage_markdown(result)

    # OPSEC ゼロ確認
    hits = seo_audit.find_forbidden_terms(md_text)
    if hits:
        print(f"OPSECエラー: 禁止ワードを検出しました: {hits}", file=sys.stderr)
        return 1

    out_path = args.out_md.resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(md_text, encoding="utf-8")

    s = result["summary"]
    tc = s["tier_counts"]
    print(
        f"PRETRIAGE_OK: total={s['total_compat_pages']} "
        f"(P1={tc['P1']}, P2={tc['P2']}, Keep-Watch={tc['Keep-Watch']}, Protected={tc['Protected']}) "
        f"max_sim={s['max_sibling_similarity_overall']:.4f}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
