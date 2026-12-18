#!/usr/bin/env python3
"""
商業リポ移植用 OPSEC・法令・プラットフォーム規約 CI ゲート（opsec_legal_ci.py）
- Python 3.10+ 標準ライブラリ専用・外部依存ゼロ。
- 終了コード契約:
  - exit 0: P0違反 0件（P1/P2は警告出力のみ）
  - exit 1: P0_IMMEDIATE_FIX が1件以上検出
  - exit 2: --require-opsec-blocklist 指定時に OPSEC_BLOCKLIST が未設定/空/不正（Fail-Closed）
- 生のOPSEC禁止語・生シークレット文字列は一切標準出力・JSONへ出力しない。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

EXCL_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    ".astro",
    ".wrangler",
    ".next",
    ".pytest_cache",
    "__pycache__",
    "test-results",
}
TEXT_EXTS = {
    ".astro", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx", ".json",
    ".md", ".html", ".htm", ".css", ".py", ".yml", ".yaml", ".toml",
}
LOCK_FILES = {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "uv.lock", "poetry.lock"}

AMAZON_VERBATIM_EN = "As an Amazon Associate I earn from qualifying purchases."
AMAZON_HOST_RE = re.compile(r"(?:amazon\.co\.jp|amazon\.com|amzn\.to|moshimo-amazon)", re.IGNORECASE)
PRICE_RE = re.compile(r"(?:¥\s?[0-9,]+|[0-9,]+\s*円|\$\s?[0-9,]+(?:\.[0-9]{2})?)")

SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("SECRET_AWS", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("SECRET_API_SK", re.compile(r"\bsk-(?:ant-[A-Za-z0-9_-]{20,}|proj-[A-Za-z0-9_-]{20,}|live-[A-Za-z0-9_-]{20,}|[A-Za-z0-9]{32,})\b")),
    ("SECRET_GOOGLE", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("SECRET_GITHUB", re.compile(r"\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}|gho_[A-Za-z0-9]{36})\b")),
    ("SECRET_SLACK", re.compile(r"\bxox[baprs]-[0-9A-Za-z-]{18,}\b")),
    ("SECRET_STRIPE", re.compile(r"\b(?:sk_live|rk_live)_[0-9A-Za-z]{20,}\b")),
    ("SECRET_PEM", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----")),
]
PLACEHOLDER_RE = re.compile(
    r"(?:https?://example\.com/go/[A-Za-z0-9_-]+|\[GUMROAD_PRODUCT_URL\]|\bYOUR_[A-Z0-9_]*ID\b)"
)
HTML_TODO_RE = re.compile(r"\b(?:TODO|TBD)\b")
PR_DISCLOSURE_RE = re.compile(
    r"(?:【PR】|(?<![A-Za-z0-9_-])PR(?![A-Za-z0-9_-])|アフィリエイト広告|プロモーションを含|"
    r"affiliate\s+links?|affiliate\s+disclosure|paid\s+link|commission)",
    re.IGNORECASE,
)
AFF_LINK_RE = re.compile(
    r"(?:px\.a8\.net|af\.moshimo\.com|hb\.afl\.rakuten\.co\.jp|amazon\.co\.jp/dp/|amazon\.com/dp/|rel=[\"'][^\"']*sponsored)",
    re.IGNORECASE,
)


def _a(codes: list[int]) -> str:
    return bytes(codes).decode("ascii")


_LOCAL_USERS = _a([47, 85, 115, 101, 114, 115, 47])
_LOCAL_HOME = _a([47, 104, 111, 109, 101, 47])
_WIN_USERS = _a([92, 85, 115, 101, 114, 115, 92])


def sha8(val: str) -> str:
    return hashlib.sha256(val.encode("utf-8", errors="replace")).hexdigest()[:8]


def load_opsec_rules(require: bool) -> list[tuple[str, str]]:
    """OPSEC_BLOCKLIST または chmod 600 の OPSEC_BLOCKLIST_PATH を読み込む。"""
    raw = os.environ.get("OPSEC_BLOCKLIST", "").strip()
    path_str = os.environ.get("OPSEC_BLOCKLIST_PATH", "").strip()
    if not raw and path_str:
        p = Path(path_str)
        if not p.is_file() or p.is_symlink() or stat.S_IMODE(p.stat().st_mode) != 0o600:
            if require:
                sys.stderr.write("OPSEC_FAIL_CLOSED: invalid OPSEC_BLOCKLIST_PATH\n")
                sys.exit(2)
            return []
        raw = p.read_text(encoding="utf-8").strip()

    if not raw:
        if require:
            sys.stderr.write("OPSEC_FAIL_CLOSED: OPSEC_BLOCKLIST is unset or empty\n")
            sys.exit(2)
        return []

    rules: list[tuple[str, str]] = []
    if raw.startswith("["):
        try:
            arr = json.loads(raw)
        except Exception:
            if require:
                sys.stderr.write("OPSEC_FAIL_CLOSED: invalid JSON blocklist\n")
                sys.exit(2)
            return []
        for idx, it in enumerate(arr, start=1):
            if isinstance(it, dict) and str(it.get("token", "")).strip():
                rules.append((str(it.get("rule_id") or f"OPSEC_{idx:03d}"), str(it["token"]).strip().lower()))
            elif isinstance(it, str) and it.strip():
                rules.append((f"OPSEC_{idx:03d}", it.strip().lower()))
    else:
        for idx, part in enumerate(re.split(r"[,\n;]+", raw), start=1):
            if part.strip():
                rules.append((f"OPSEC_{idx:03d}", part.strip().lower()))

    if require and len(rules) < 5:
        sys.stderr.write("OPSEC_FAIL_CLOSED: insufficient blocklist rules\n")
        sys.exit(2)
    return rules


def check_git_tracked_sensitive(repo_root: Path, p0: list[dict[str, Any]]) -> None:
    """git追跡済みの .env*（.env.example除く）や秘密鍵ファイルを検出する。"""
    if not (repo_root / ".git").exists():
        return
    env = {**os.environ, "GIT_OPTIONAL_LOCKS": "0"}
    proc = subprocess.run(
        ["git", "--no-optional-locks", "-C", str(repo_root), "ls-files"],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    if proc.returncode != 0:
        return
    for fn in proc.stdout.splitlines():
        base = Path(fn).name
        if (base.startswith(".env") and base != ".env.example") or base.endswith((".pem", ".key", ".p12")) or base == "id_rsa":
            p0.append({"file": fn, "line": 0, "rule_id": "CI_TRACKED_SENSITIVE_FILE", "sha256_8": sha8(fn)})


def check_affiliates_json(fp: Path, rel: str, p0: list[dict[str, Any]], p1: list[dict[str, Any]]) -> None:
    """affiliates.json のプレースホルダURL・Amazon /go/ 転送・CTA価格ハードコードを検査する。"""
    try:
        data = json.loads(fp.read_text(encoding="utf-8", errors="replace"))
    except Exception:
        return

    def inspect_entry(key: str, obj: dict[str, Any]) -> None:
        url = str(obj.get("url", ""))
        enabled = obj.get("enabled", True)
        approved = obj.get("approved", True)
        asp = str(obj.get("asp", ""))
        btn = str(obj.get("buttonText", obj.get("cta", "")))

        if enabled and ("example.com/go/" in url or "YOUR_ID" in url):
            p0.append({
                "file": rel,
                "line": 0,
                "rule_id": "CI_ACTIVE_PLACEHOLDER_AFFILIATE_URL",
                "sha256_8": sha8(f"{key}:{url}"),
            })
        if AMAZON_HOST_RE.search(url) or "amazon" in asp.lower():
            if obj.get("useGoRedirect") is True or "/go/" in url or "amzn.to" in url.lower():
                p0.append({
                    "file": rel,
                    "line": 0,
                    "rule_id": "CI_AMAZON_CLOAKING_OR_GO_REDIRECT",
                    "sha256_8": sha8(f"{key}:{url}"),
                })
            if PRICE_RE.search(btn):
                p0.append({
                    "file": rel,
                    "line": 0,
                    "rule_id": "CI_AMAZON_HARDCODED_PRICE_IN_CTA",
                    "sha256_8": sha8(f"{key}:{btn}"),
                })
        if enabled and not approved and not ("example.com/go/" in url):
            p1.append({
                "file": rel,
                "line": 0,
                "rule_id": "CI_UNAPPROVED_OFFER_ENABLED",
                "sha256_8": sha8(key),
            })

    if isinstance(data, dict):
        for k, v in data.items():
            if isinstance(v, dict) and "url" in v:
                inspect_entry(k, v)
            elif isinstance(v, list):
                for idx, item in enumerate(v):
                    if isinstance(item, dict) and "url" in item:
                        inspect_entry(f"{k}[{idx}]", item)


def run_ci_gate(repo_root: Path, dist_rel: str, require_opsec: bool) -> dict[str, Any]:
    rules = load_opsec_rules(require_opsec)
    p0: list[dict[str, Any]] = []
    p1: list[dict[str, Any]] = []
    p2: list[dict[str, Any]] = []

    check_git_tracked_sensitive(repo_root, p0)

    has_en_amazon_content = False
    has_exact_amazon_verbatim = False
    files_checked = 0

    for root, dirs, files in os.walk(repo_root, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in EXCL_DIRS and not os.path.islink(os.path.join(root, d)))
        for fn in sorted(files):
            fp = Path(root) / fn
            if fp.is_symlink() or fn.startswith(".env") or fn in LOCK_FILES:
                continue
            if fp.suffix.lower() not in TEXT_EXTS:
                continue
            rel = str(fp.relative_to(repo_root))
            is_test = "/tests/" in f"/{rel}" or "/test/" in f"/{rel}" or fn.endswith((".test.ts", ".test.tsx", ".test.js", ".spec.ts"))
            is_self_ci = fn == "opsec_legal_ci.py"
            if is_self_ci:
                continue
            if fp.stat().st_size > 2 * 1024 * 1024:
                continue
            text = fp.read_text(encoding="utf-8", errors="replace")
            files_checked += 1

            if fn == "affiliates.json":
                check_affiliates_json(fp, rel, p0, p1)

            if AMAZON_VERBATIM_EN in text:
                has_exact_amazon_verbatim = True
            if not is_test and (AMAZON_HOST_RE.search(text) and ("/en/" in f"/{rel}" or "isEn" in text or "lang === 'en'" in text)):
                has_en_amazon_content = True

            # Amazon 非逐語文言検出（ENメディア 等の英語表記ドリフト防止）
            if not is_test and "As an Amazon Associate," in text and AMAZON_VERBATIM_EN not in text:
                p0.append({
                    "file": rel,
                    "line": 0,
                    "rule_id": "CI_AMAZON_NON_VERBATIM_DISCLOSURE",
                    "sha256_8": sha8(rel),
                })

            # site-factory 等の汎用 /go/ 強制チェック（Amazon判定バイパス無し）
            if not is_test and 'href={`/go/${linkId}/`}' in text and "amazon" not in text.lower():
                p0.append({
                    "file": rel,
                    "line": 0,
                    "rule_id": "CI_UNCONDITIONAL_GO_REDIRECT_RISK_FOR_AMAZON",
                    "sha256_8": sha8(rel),
                })

            for lineno, line in enumerate(text.splitlines(), start=1):
                low = line.lower()
                # 1. OPSEC ブロックリスト
                for rid, tok_low in rules:
                    if tok_low in low:
                        p0.append({"file": rel, "line": lineno, "rule_id": rid, "sha256_8": sha8(rid)})
                # 2. ローカル絶対パス（テスト除く）
                if not is_test and (_LOCAL_USERS in line or _LOCAL_HOME in line or _WIN_USERS in line):
                    p0.append({"file": rel, "line": lineno, "rule_id": "CI_LOCAL_ABSOLUTE_PATH", "sha256_8": sha8(f"{rel}:{lineno}")})
                # 3. プロバイダシークレット
                for srid, srx in SECRET_PATTERNS:
                    for m in srx.finditer(line):
                        p0.append({"file": rel, "line": lineno, "rule_id": srid, "sha256_8": sha8(m.group(0))})
                # 4. プレースホルダ（テスト・テンプレート(_template)除外）
                if not is_test and "/_template/" not in f"/{rel}" and PLACEHOLDER_RE.search(line):
                    if fn != "affiliates.json":
                        p0.append({"file": rel, "line": lineno, "rule_id": "CI_PLACEHOLDER_URL_OR_ID", "sha256_8": sha8(f"{rel}:{lineno}")})

    if has_en_amazon_content and not has_exact_amazon_verbatim:
        p0.append({
            "file": "REPO_WIDE_EN_AMAZON",
            "line": 0,
            "rule_id": "CI_AMAZON_VERBATIM_MISSING",
            "sha256_8": sha8(AMAZON_VERBATIM_EN),
        })

    # ビルド済み dist HTML が存在する場合の FV PR表記・TODO・Amazon直リンク検査
    dist_dir = repo_root / dist_rel
    html_checked = 0
    if dist_dir.is_dir():
        for hp in sorted(dist_dir.rglob("*.html")):
            if hp.is_symlink():
                continue
            html_checked += 1
            hrel = str(hp.relative_to(repo_root))
            htxt = hp.read_text(encoding="utf-8", errors="replace")
            vis = re.sub(r"<(script|style)\b[^>]*>[\s\S]*?</\1>", " ", htxt, flags=re.IGNORECASE)
            vis = re.sub(r"<[^>]+>", " ", vis)
            if HTML_TODO_RE.search(vis):
                p0.append({"file": hrel, "line": 0, "rule_id": "CI_HTML_TODO_OR_TBD", "sha256_8": sha8(hrel)})
            m_aff = AFF_LINK_RE.search(htxt)
            if m_aff:
                m_pr = PR_DISCLOSURE_RE.search(htxt)
                if not m_pr or m_pr.start() > m_aff.start():
                    p0.append({"file": hrel, "line": 0, "rule_id": "CI_MISSING_FV_PR_BEFORE_FIRST_AFF_CTA", "sha256_8": sha8(hrel)})

    return {
        "files_checked": files_checked,
        "dist_html_checked": html_checked,
        "opsec_rules_loaded": len(rules),
        "p0_count": len(p0),
        "p1_count": len(p1),
        "p2_count": len(p2),
        "p0_violations": p0,
        "p1_warnings": p1,
        "p2_advisories": p2,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Deterministic OPSEC & Legal P0 CI Gate")
    ap.add_argument("--repo", default=".", help="Target repository root")
    ap.add_argument("--dist", default="dist", help="Built HTML directory relative to repo")
    ap.add_argument("--require-opsec-blocklist", action="store_true", help="Fail-closed (exit 2) when OPSEC_BLOCKLIST is unset")
    ap.add_argument("--json-out", default="", help="Optional path to write JSON report")
    args = ap.parse_args()

    res = run_ci_gate(Path(args.repo).resolve(), args.dist, args.require_opsec_blocklist)
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"OPSEC_LEGAL_CI: files={res['files_checked']} dist_html={res['dist_html_checked']} "
        f"p0={res['p0_count']} p1={res['p1_count']} p2={res['p2_count']}"
    )
    for w in res["p1_warnings"][:20]:
        print(f"  [WARN-P1] {w['rule_id']} {w['file']}:{w['line']} ({w['sha256_8']})")
    for v in res["p0_violations"][:50]:
        print(f"  [FAIL-P0] {v['rule_id']} {v['file']}:{v['line']} ({v['sha256_8']})")

    return 1 if res["p0_count"] > 0 else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except BaseException:
        sys.stderr.write("OPSEC_LEGAL_CI_INTERNAL_ERROR\n")
        raise SystemExit(3)
