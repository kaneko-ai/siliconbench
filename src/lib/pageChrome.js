/**
 * 下層ページ共通ヘッダー（ホームと同じ意匠のヒーロー帯）の組み立て。
 * 本文HTMLから <h1> を取り出してヒーローへ移し、結論サマリーとKPIカード（3〜4枚）を返す。
 * KPI はページが `kpis` を渡せばそれを使い、無ければ本文から機械的に数えられる値だけを出す
 * （推測値や未計測の数字は作らない）。
 *
 * @typedef {{ label: string, value: string, note?: string }} PageKpi
 */

const KIND_RULES = [
  { test: (p) => /^\/(en\/)?compatibility\/$/.test(p), kind: 'list', ja: 'MATRIX / 互換性マトリクス一覧', en: 'MATRIX / COMPATIBILITY INDEX' },
  { test: (p) => /^\/(en\/)?compatibility\//.test(p), kind: 'benchmark', ja: 'BENCHMARK / 構成別ベンチマーク詳細', en: 'BENCHMARK / CONFIGURATION DETAIL' },
  { test: (p) => /^\/(en\/)?data\//.test(p), kind: 'list', ja: 'OPEN DATA / 一次実測データ', en: 'OPEN DATA / MEASURED DATASET' },
  { test: (p) => /^\/(en\/)?tools\//.test(p), kind: 'tool', ja: 'CALCULATOR / 対話計算機', en: 'CALCULATOR / INTERACTIVE TOOL' },
  { test: (p) => /matrix/.test(p), kind: 'list', ja: 'MATRIX / 比較マトリクス', en: 'MATRIX / COMPARISON' },
  { test: (p) => /^\/(en\/)?(about|privacy|contact|disclaimer)\//.test(p), kind: 'policy', ja: 'POLICY / 運営情報', en: 'POLICY / ABOUT' },
  { test: (p) => /comparison|-vs-/.test(p), kind: 'comparison', ja: 'COMPARISON / 比較ガイド', en: 'COMPARISON / GUIDE' },
];

function stripTags(html) {
  return html
    .replace(/<(script|style|svg|pre)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function latestDate(text) {
  const today = new Date().toISOString().slice(0, 10);
  const dates = (text.match(/\b20\d{2}-\d{2}-\d{2}\b/g) ?? []).filter((d) => d <= today && !Number.isNaN(Date.parse(d)));
  return dates.length ? dates.sort().at(-1) : '';
}

export function resolvePageKind(canonicalPath, lang = 'ja') {
  const rule = KIND_RULES.find((r) => r.test(canonicalPath));
  if (rule) return { kind: rule.kind, eyebrow: lang === 'en' ? rule.en : rule.ja };
  return { kind: 'article', eyebrow: lang === 'en' ? 'BENCHMARK GUIDE / MEASURED' : 'BENCHMARK GUIDE / 実測検証ガイド' };
}

export function buildAutoKpis({ html, lang = 'ja', tocCount = 0 }) {
  const isEn = lang === 'en';
  const text = stripTags(html);
  const kpis = [];
  const minutes = isEn
    ? Math.max(1, Math.round(text.split(' ').length / 220))
    : Math.max(1, Math.round(text.replace(/\s/g, '').length / 500));
  kpis.push({ label: isEn ? 'Read time' : '読了目安', value: isEn ? `${minutes} min` : `約${minutes}分` });
  if (tocCount > 0) {
    kpis.push({ label: isEn ? 'Sections' : 'セクション数', value: String(tocCount) });
  }
  const tables = (html.match(/<table\b/gi) ?? []).length;
  if (tables > 0) {
    kpis.push({ label: isEn ? 'Data tables' : '比較・データ表', value: isEn ? String(tables) : `${tables}件` });
  }
  const date = latestDate(text);
  if (date) {
    kpis.push({ label: isEn ? 'Last verified' : '最終確認日', value: date });
  }
  return kpis.slice(0, 4);
}

function truncateLabel(text, maxLen) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function extractHighlights({ html, kpis = [], lang = 'ja' }) {
  const isEn = lang === 'en';
  const maxLen = isEn ? 125 : 96;
  const items = [];
  const calloutMatch = html.match(/<div\b[^>]*class="[^"]*\bcallout-info\b[^"]*"[^>]*>[\s\S]*?<ul\b[^>]*>([\s\S]*?)<\/ul>/i);
  if (calloutMatch) {
    const liMatches = calloutMatch[1].match(/<li\b[^>]*>[\s\S]*?<\/li>/gi) ?? [];
    for (const rawLi of liMatches) {
      if (/<a\b/i.test(rawLi)) continue;
      const rawTxt = stripTags(rawLi);
      if (/[→↓]\s*$/.test(rawTxt)) continue;
      const txt = truncateLabel(rawTxt, maxLen);
      if (txt && txt.length >= 6) items.push(txt);
      if (items.length >= 3) break;
    }
  }
  if (items.length < 3 && Array.isArray(kpis)) {
    for (const k of kpis) {
      if (!k || !k.label || !k.value) continue;
      const line = truncateLabel(`${k.label}: ${k.value}${k.note ? `（${k.note}）` : ''}`, maxLen);
      const enLine = truncateLabel(`${k.label}: ${k.value}${k.note ? ` (${k.note})` : ''}`, maxLen);
      const candidate = isEn ? enLine : line;
      if (candidate && !items.some((x) => x.includes(k.label))) items.push(candidate);
      if (items.length >= 3) break;
    }
  }
  return items.slice(0, 3);
}

function extractConclusionSummary({ html, summary, description }) {
  if (summary && String(summary).trim()) {
    return String(summary).replace(/\s+/g, ' ').trim();
  }
  const pMatches = html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) ?? [];
  for (const p of pMatches.slice(0, 6)) {
    const txt = stripTags(p);
    if (/^(?:結論|Bottom line)\s*[:：]/i.test(txt) && txt.length >= 24) {
      return txt.replace(/^(?:結論|Bottom line)\s*[:：]\s*/i, '').trim();
    }
  }
  return String(description || '').replace(/\s+/g, ' ').trim();
}

export function buildPageChrome({ html, canonicalPath = '/', lang = 'ja', title = '', description = '', tocCount = 0, kpis, summary }) {
  const { kind, eyebrow } = resolvePageKind(canonicalPath, lang);
  const h1Match = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i);
  let bodyHtml = html;
  let h1Html = '';
  if (h1Match) {
    h1Html = h1Match[0].replace(/^<h1\b[^>]*>/i, '<h1 class="sb-page-title">');
    bodyHtml = html.slice(0, h1Match.index) + html.slice(h1Match.index + h1Match[0].length);
  }
  // 計算機ページは入力欄をファーストビューに残すため、ヒーローはパンくずと見出しだけにする
  const compact = kind === 'policy' || kind === 'tool';
  const resolvedKpis = compact ? [] : (Array.isArray(kpis) && kpis.length ? kpis.slice(0, 4) : buildAutoKpis({ html, lang, tocCount }));
  const cleanSummary = compact ? '' : extractConclusionSummary({ html, summary, description });
  let cachedHighlights = null;
  return {
    kind,
    eyebrow,
    h1Html,
    bodyHtml,
    summary: cleanSummary,
    get verdictHighlights() {
      if (cachedHighlights === null) {
        cachedHighlights = compact ? [] : extractHighlights({ html, kpis: resolvedKpis, lang });
      }
      return cachedHighlights;
    },
    kpis: resolvedKpis,
    fallbackTitle: title,
  };
}
