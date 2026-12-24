/**
 * Compact first-CTA resolver and placement (CRO-01).
 * Copy and routing live in compactCta.json; affiliate URLs come only from affiliates.json.
 */
import compactCta from '../data/compactCta.json' with { type: 'json' };
import affiliates from '../data/affiliates.json' with { type: 'json' };
import { isPendingOffer } from './a8Slots.js';

export const COMPACT_CTA_LIMITS = { button: 12, lead: 40 };
export const COMPACT_CTA_BANNED = ['最安', '確実', '絶対', '必ず', '業界No.1', '100%'];

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const NO_TEXT_TAGS = new Set(['script', 'style', 'nav', 'template', 'noscript']);
const TOKEN = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getCompactCta(canonicalPath) {
  const cfg = compactCta.pages[canonicalPath];
  if (!cfg) return null;
  if (cfg.kind === 'tool') {
    return { ...cfg, href: cfg.tool, sponsored: false };
  }
  const entry = affiliates[cfg.offer];
  if (!entry || !entry.isAffiliate) {
    throw new Error(`[compact-cta] ${cfg.offer} is not an affiliate entry in affiliates.json`);
  }
  // A8 注入枠が未発行の間はコンパクトCTAごと出さない
  if (isPendingOffer(entry)) return null;
  return {
    ...cfg,
    href: entry.url,
    sponsored: true,
    rel: entry.rel,
    slug: cfg.offer,
    trackingPixelUrl: entry.trackingPixelUrl,
  };
}

export function renderCompactCta(cta) {
  const pr = cta.sponsored ? '<span class="site-pr-badge compact-cta-pr">PR</span>' : '';
  const linkAttrs = cta.sponsored
    ? ` target="_blank" rel="${esc(cta.rel)}" data-sb-slug="${esc(cta.slug)}"`
    : '';
  const pixel = cta.sponsored && cta.trackingPixelUrl
    ? `<img border="0" width="1" height="1" src="${esc(cta.trackingPixelUrl)}" class="affiliate-pixel" alt="" />`
    : '';
  return (
    `<aside class="compact-cta" data-compact-cta="${esc(cta.kind)}" data-cta-zone="compact_cta" aria-label="${cta.sponsored ? '広告リンク' : '関連計算ツール'}">` +
    `<p class="compact-cta-lead">${pr}<span>${esc(cta.lead)}</span></p>` +
    `<a class="compact-cta-btn" data-cta="compact" href="${esc(cta.href)}"${linkAttrs}>${esc(cta.button)}</a>${pixel}` +
    `</aside>`
  );
}

function textLength(text) {
  return text.replace(/&[a-z#0-9]+;/gi, 'x').replace(/\s+/g, '').length;
}

/**
 * Lists the boundaries between the direct children of <article> (or of the fragment itself when there is none),
 * each with the share of body text that precedes it.
 */
export function listBlockBoundaries(html) {
  const articleOpen = html.match(/<article\b[^>]*>/i);
  const baseDepth = articleOpen ? 1 : 0;
  const stack = [];
  const boundaries = [];
  let chars = 0;
  let muted = 0;
  let prevTag = null;
  TOKEN.lastIndex = 0;
  for (let t; (t = TOKEN.exec(html)); ) {
    if (t[5] !== undefined) {
      if (!muted) chars += textLength(t[5]);
      continue;
    }
    if (!t[3]) continue;
    const tag = t[3].toLowerCase();
    if (t[2]) {
      const at = stack.lastIndexOf(tag);
      if (at === -1) continue;
      muted -= stack.splice(at).filter((name) => NO_TEXT_TAGS.has(name)).length;
      if (stack.length === baseDepth) prevTag = tag;
      continue;
    }
    const inScope = !articleOpen || stack[0] === 'article';
    if (inScope && stack.length === baseDepth && !muted) {
      boundaries.push({ index: t.index, tag, prevTag, chars });
      if (VOID_TAGS.has(tag)) prevTag = tag;
    }
    if (!VOID_TAGS.has(tag) && !/\/\s*>$/.test(t[0])) {
      stack.push(tag);
      if (NO_TEXT_TAGS.has(tag)) muted += 1;
    }
  }
  return boundaries.map((b) => ({ ...b, share: chars ? b.chars / chars : 0 }));
}

/**
 * Inserts the CTA after the intro: before the first <h2> whose preceding text share is inside the placement
 * window, otherwise before the first block past the window minimum that does not directly follow a heading.
 */
export function insertCompactCta(html, ctaHtml, placement = compactCta.placement) {
  const boundaries = listBlockBoundaries(html).filter((b) => b.prevTag !== null);
  const spot =
    boundaries.find((b) => b.tag === 'h2' && b.share >= placement.min && b.share <= placement.max) ??
    boundaries.find((b) => b.share >= placement.min && !/^h[1-6]$/.test(b.prevTag));
  if (!spot) return html;
  return html.slice(0, spot.index) + ctaHtml + html.slice(spot.index);
}

export function applyCompactCta(html, canonicalPath) {
  const cta = getCompactCta(canonicalPath);
  return cta ? insertCompactCta(html, renderCompactCta(cta)) : html;
}
