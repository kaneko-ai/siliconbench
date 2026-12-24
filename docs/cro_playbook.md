# CRO Playbook

Project standard for conversion blocks on SiliconBench. `src/components/CroBlock.astro` implements these rules; `tests/test_cro_ssot.py` and `scripts/verify_runtime.mjs` enforce them.

Data sources (single source of truth):

| File | Holds |
| --- | --- |
| `src/data/affiliates.json` | Every ASP link, its IDs, tracking pixel and `rel` |
| `src/data/evidence.json` | Every number shown as evidence, typed `measured` or `spec_estimated` |
| `src/data/croPages.json` | Per-page copy and which offers / evidence records a page uses |

Nothing in a CRO block is written into a page file. A page gets a block by being listed in `croPages.json`.

## 1. Single-CTA rule

One page has one primary offer. Exactly one offer carries `data-cta="primary"` (the inline button and the mid-page fixed bar point at the same offer).

| Page kind | Primary CTA | Second | Third |
| --- | --- | --- | --- |
| Hardware | Amazon (accent button) | Rakuten, plain text link | none |
| VPS | ABLENET VPS (accent button) | XServer VPS Cloud A8 slot (`src/lib/a8Slots.js`; while `pending_url` it renders a notice and no link) | Sakura VPS, plain text link |

Never place: freee予約, Wiz, KAGOYA, エックスサーバー（共用）, or any retired A8 program (the full list is `BANNED_OFFERS` in `tests/test_cro_ssot.py` and `RETIRED_A8_TERMS` in `scripts/seo_audit.py`).

## 2. Von Restorff isolated accent

The accent color exists so that one element on the page looks different from everything else. It is used on CTA elements only (`.cro-cta`), through the `--cro-accent*` custom properties in `src/styles/global.css`.

| Background | Button | Text | Contrast | Hover |
| --- | --- | --- | --- | --- |
| Light | `#C2410C` | `#FFFFFF` | 5.18:1 | `#9A3412` |
| Dark | `#F97316` | `#0F172A` | 7.8:1 | none |

Using these colors for headings, badges, borders, charts or links is not allowed. Touch target: `min-height: 44px; min-width: 44px`.

## 3. Click-trigger microcopy

One short line directly under the primary button that removes the last hesitation.

- Japanese: 28 characters or fewer. English: 55 characters or fewer. The same limits apply to the button label.
- Written natively in each language. English pages contain no Japanese characters.
- For Amazon and Rakuten the only allowed price or stock statement is "最新価格・在庫は公式商品ページで確認" / "Check the latest price and stock on the product page". No fixed prices, no stock claims.

## 4. Pratfall and trust

Each block states who does not need to buy.

- At most 2 points, phrased as a use-case split ("if you do X, you do not need this"), not as a product flaw.
- Japanese: 35 characters or fewer. English: 70 characters or fewer.
- Star ratings are shown only when a sourced value exists, and only in the 4.0 to 4.7 range. A 5.0 rating or unqualified praise is not used.

## 5. Evidence box

- Every value shows a data-type badge (`measured` / `spec_estimated`) and a confirmation date.
- The reproduction command (measured) or formula (estimated) sits in a `<details>` element that is closed by default.
- `measured` is reserved for the M4 Mac mini 16GB baseline: 16.21 tok/s, 12.42 GiB, 0/150 thermal warnings. Everything else is `spec_estimated`. The test suite fails the build otherwise.
- On calculator pages the box is rendered below the calculator UI.

## 6. Anchoring and center-stage comparison

A three-column table: budget, recommended (center, highlighted), premium. The recommended option is always the middle column. Cells wrap; the table never scrolls the page sideways.

## 7. Bar gauge

- Pure CSS. Width is `clamp(0, round(value / max * 100), 100)` percent, computed at build time by `gaugePercent()` in `src/lib/cro.js`.
- Bar `#2563EB` on track `#E2E8F0`. The winning row is highlighted and labeled.
- Below 640px each row stacks: label and `tabular-nums` value on the first line, full-width bar on the second.

## 8. Visible FAQ and JSON-LD

- At most 3 questions per block. Answers: Japanese 80 characters or fewer, English 160 or fewer.
- The questions are merged into the page's single `FAQPage` JSON-LD by `enrichJsonLdWithGeo()` in `src/lib/geoSchema.js`, which drops duplicate questions. A page has at most one `FAQPage` block.
- JSON-LD question and answer text is identical to the text in the DOM.

## 9. ASP compliance

- Affiliate links use `rel="nofollow sponsored noopener"` from `affiliates.json`. `noreferrer` is not added.
- The 1x1 tracking pixel from the official ad code is rendered next to every affiliate link, unmodified.
- Tests inspect the DOM only. They never click or request a production ASP link.
