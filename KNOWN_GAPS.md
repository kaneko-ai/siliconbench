# SiliconBench Known Gaps & Human-Gated Items

> Scope: Wave 3 (`feat/wave3-pixel-svg-10x-launch`)  
> Last Updated: 2026-12-26 (UTC)

## 1. Deliberate Design Exemptions (Non-Defects)
- **3 Statutory Policy Pages Omit Commercial FV CTAs**: `/about/`, `/privacy/`, and `/en/privacy/` are exempt from the above-the-fold commercial CTA requirement by design. All **158/158 (100%)** non-policy pages expose a visible, unobstructed primary FV CTA (`>= 44px`) at both `375x812` and `1280x800`.
- **Byte-Locked A8 Issued Markup (`.a8-slot-code`)**: The 38 active `xserver-vps-cloud` A8 slots (`text: 14`, `cta: 17`, `banner: 3`, `rectangle: 4`) inside `.a8-slot-code` are contractually locked byte-for-byte. Automated pixel/contrast audits never alter or click these issued tags, and external requests to ASP/analytics origins are strictly aborted via Playwright `route.abort()` (`external_live_requests: 0`, `cta_real_clicks: 0`).

## 2. Human-Gated / Unverified in Automated Sandbox
- **Physical iOS Hardware Safari Visual Check**: Headless Chromium (`375x812`, `1280x800`) and headless Playwright WebKit (`375x667`, `390x844`, `deviceScaleFactor: 2`) passed `322/322` each, but real-device iOS Safari rubber-band scrolling, dynamic toolbar height, and hardware color rendering remain unverified until human review.
- **Production Cloudflare Workers Deployment**: No `wrangler deploy` / `wrangler pages deploy` was executed (human confirmation gate).
- **Live External A8 / Analytics HTTP Traffic**: Zero live HTTP calls or clicks were made to `px.a8.net`, `0.gif`, `google-analytics.com`, or `clarity.ms`. Live attribution parity and CSP Report-Only collection (CF-006) require post-deploy production verification.
- **Live X Posting (2026-12-28 00:00 JST)**: Drafts in `docs/distribution/x-launch-drafts-2026-12-28.md` are linted locally only; no automated X posting is performed.
- **Live GSC / Bing / GA4 CSV Exports**: Production search console CSV exports were not ingested in this sandbox (`scripts/diagnose-gsc-0click.mjs` is verified on deterministic mock fixtures only).

## 3. Residual 161p Pixel Audit Status
- **Round 1 -> Round 2 (`audit/pixel-161p-report.json`)**:
  - Passed runs: `2/322` -> `322/322` (100%)
  - Horizontal overflow pages: `0` -> `0`
  - CLS `> 0.01` pages: `0` (`max=0.000003`) -> `0` (`max=0`)
  - Interactive / CTA `< 44px` items: `0` -> `0`
  - Visible text `< 12px` items: `2,221` (320 page-viewports) -> `0`
  - Unrounded WCAG contrast `< 4.5:1` items: `2` (`4.471397:1`) -> `0`
  - Non-policy FV CTA reachability: `158/158 (100%)` at `375x812` and `1280x800`
  - Residual automated pixel violations: **0**
