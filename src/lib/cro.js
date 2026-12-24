/**
 * CRO page config resolver. Everything rendered by CroBlock.astro comes from
 * croPages.json + affiliates.json + evidence.json (see docs/cro_playbook.md).
 */
import croPages from '../data/croPages.json';
import affiliates from '../data/affiliates.json';
import evidence from '../data/evidence.json';
import { getLocalizedAffiliateMeta } from './affiliateI18n.js';
import { gaugePercent } from './croGauge.js';
import { isPendingOffer } from './a8Slots.js';

export { gaugePercent };

export const CRO_LIMITS = {
  ja: { microcopy: 28, pratfall: 35, faqAnswer: 80 },
  en: { microcopy: 55, pratfall: 70, faqAnswer: 160 },
  maxFaqs: 3,
  maxPratfall: 2,
};

function resolveOffer(slug, lang) {
  if (!slug) return null;
  const entry = affiliates[slug];
  if (!entry || !entry.isAffiliate) {
    throw new Error(`[cro] ${slug} is not an affiliate entry in affiliates.json`);
  }
  const localized = getLocalizedAffiliateMeta(slug, entry, lang);
  return {
    slug,
    name: localized.name,
    buttonText: localized.buttonText,
    url: entry.url,
    rel: entry.rel,
    trackingPixelUrl: entry.trackingPixelUrl,
    pending: isPendingOffer(entry),
    a8Slot: entry.a8Slot ?? null,
  };
}

function resolveEvidence(id, lang) {
  const rec = evidence.records[id];
  if (!rec) throw new Error(`[cro] unknown evidence id: ${id}`);
  return {
    id,
    type: rec.evidence_type,
    label: rec.label[lang],
    display: rec.display,
    value: rec.value,
    confirmedAt: rec.confirmedAt,
    method: rec.evidence_type === 'measured' ? rec.reproduce : rec.formula,
  };
}

export function getCroPage(canonicalPath) {
  const cfg = croPages.pages[canonicalPath];
  if (!cfg) return null;
  const lang = cfg.lang;
  const gaugeRows = cfg.gauge.rows.map((id) => resolveEvidence(id, lang));
  const gaugeMax = Math.max(...gaugeRows.map((r) => r.value));
  return {
    ...cfg,
    primary: resolveOffer(cfg.primary, lang),
    support: resolveOffer(cfg.support, lang),
    outline: resolveOffer(cfg.outline, lang),
    text: resolveOffer(cfg.text, lang),
    evidence: cfg.evidence.map((id) => resolveEvidence(id, lang)),
    gauge: {
      ...cfg.gauge,
      rows: gaugeRows.map((r) => ({ ...r, pct: gaugePercent(r.value, gaugeMax), winner: r.id === cfg.gauge.winner })),
    },
    faqs: cfg.faqs.slice(0, CRO_LIMITS.maxFaqs),
    pratfall: cfg.pratfall.slice(0, CRO_LIMITS.maxPratfall),
  };
}
