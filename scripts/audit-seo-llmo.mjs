#!/usr/bin/env node
/**
 * Zero-dependency SEO / LLMO audit CLI for SiliconBench (2026-05 FAQPage deprecation ready).
 *
 * Guarantees across all 161 public built HTML pages (excluding google*.html):
 *   1. Explicitly strips/ignores all FAQPage JSON-LD nodes before validation (0 FAQPage dependency)
 *   2. Validates Organization + BreadcrumbList + route-appropriate primary entity and 0 "sameAs"
 *   3. Verifies visible DOM parity for BreadcrumbList items, primary entity headline/name,
 *      and verbatim primaryEntity.abstract <-> [data-llmo-conclusion="true"] on the 26 major pages
 *   4. Verifies pairwise char 2-gram & 3-gram Jaccard < 0.65 across all site-suffix-stripped <title>s
 *   5. Verifies all 26 bespoke 2-sentence LLMO conclusion blocks (exact 2 sentences, concrete metrics,
 *      zero banned superlatives, pairwise char 2/3-gram Jaccard < 0.65)
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LLMO_CONCLUSION_BLOCKS } from '../src/lib/llmoConclusionBlocks.js';

const TOOL_RE = /^\/(?:en\/)?tools\/[^/]+\/$/;
const SUFFIX_RE = /\s*(?:｜|\|)\s*SiliconBench\s*$/u;
const METRIC_RE = /(?:GiB|GB\/s|GB|MB|tok\/s|t\/s|W|kWh|ms|円|\$|JPY|Gbps)/u;
const BANNED_SUPERLATIVES = [
  ['最', '速'].join(''),
  ['No', '.', '1'].join(''),
  ['最', '安'].join(''),
  ['Ulti', 'mate'].join(''),
  ['In', 'sane'].join(''),
  ['決定', '版'].join(''),
  ['完全', '攻略'].join(''),
];

export function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)));
}

export function stripTags(html = '') {
  return decodeHtmlEntities(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function stripSiteSuffix(title = '') {
  return decodeHtmlEntities(String(title)).replace(SUFFIX_RE, '').trim();
}

export function charNgrams(str, n) {
  const chars = Array.from(String(str).toLowerCase().replace(/\s+/g, ' ').trim());
  const set = new Set();
  if (chars.length === 0) return set;
  if (chars.length < n) {
    set.add(chars.join(''));
    return set;
  }
  for (let i = 0; i <= chars.length - n; i += 1) {
    set.add(chars.slice(i, i + n).join(''));
  }
  return set;
}

export function charNgramJaccard(a, b, n) {
  const sa = a instanceof Set ? a : charNgrams(a, n);
  const sb = b instanceof Set ? b : charNgrams(b, n);
  if (sa.size === 0 && sb.size === 0) return 0;
  let inter = 0;
  const [sm, lg] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  for (const x of sm) {
    if (lg.has(x)) inter += 1;
  }
  return inter / (sa.size + sb.size - inter);
}

export function splitSentences(text = '', lang = 'en') {
  const clean = String(text).trim();
  if (!clean) return [];
  if (lang === 'ja') {
    const parts = clean.split('。').map((s) => s.trim()).filter(Boolean);
    if (!clean.endsWith('。')) return [...parts, '__UNTERMINATED__'];
    return parts;
  }
  return clean
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

function walkPublicHtml(distDir) {
  const out = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.name === 'index.html') {
        const rel = path.relative(distDir, full).replace(/\\/g, '/');
        if (rel.startsWith('google')) continue;
        const route = rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
        out.push({ route, file: full, rel });
      }
    }
  }
  walk(distDir);
  return out.sort((a, b) => a.route.localeCompare(b.route));
}

function extractJsonLdRaw(html) {
  const out = [];
  const re = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const parsed = JSON.parse(m[1]);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed['@graph'])) {
      for (const node of parsed['@graph']) {
        if (node && typeof node === 'object') out.push(node);
      }
    } else if (Array.isArray(parsed)) {
      for (const node of parsed) {
        if (node && typeof node === 'object') out.push(node);
      }
    } else if (parsed && typeof parsed === 'object') {
      out.push(parsed);
    }
  }
  return out;
}

function extractVisibleBreadcrumbs(html) {
  const navMatch = html.match(/<nav\b[^>]*class=["'][^"']*\bsb-breadcrumb\b[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i);
  if (!navMatch) return null;
  const items = [];
  const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = liRe.exec(navMatch[1])) !== null) {
    const inner = m[1];
    const aMatch = inner.match(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (aMatch) {
      items.push({ href: decodeHtmlEntities(aMatch[1]).trim(), text: stripTags(aMatch[2]) });
    } else {
      items.push({ href: null, text: stripTags(inner) });
    }
  }
  return items;
}

function normPath(urlOrPath) {
  if (!urlOrPath) return '';
  try {
    return new URL(urlOrPath, 'https://siliconbench.kanekiti1125.workers.dev').pathname;
  } catch {
    return String(urlOrPath);
  }
}

export function auditDistSeoLlmo(distDir, { expectedPageCount = 161, threshold = 0.50, llmo3Max = 0.15 } = {}) {
  const pages = walkPublicHtml(distDir);
  const violations = [];
  const strippedTitles = [];
  const llmoTexts = [];
  let faqNodesIgnored = 0;

  if (expectedPageCount !== null && pages.length !== expectedPageCount) {
    violations.push(`PAGE_COUNT: expected ${expectedPageCount}, got ${pages.length}`);
  }

  for (const p of pages) {
    const raw = fs.readFileSync(p.file, 'utf8');
    const isEn = p.route.startsWith('/en/');
    const lang = isEn ? 'en' : 'ja';

    if (raw.includes('"sameAs"')) {
      violations.push(`${p.route}: forbidden "sameAs" present in HTML`);
    }

    const titleMatch = raw.match(/<title>([\s\S]*?)<\/title>/i);
    if (!titleMatch) {
      violations.push(`${p.route}: missing <title>`);
      continue;
    }
    const fullTitle = decodeHtmlEntities(titleMatch[1]).trim();
    const coreTitle = stripSiteSuffix(fullTitle);
    strippedTitles.push({
      route: p.route,
      coreTitle,
      g2: charNgrams(coreTitle, 2),
      g3: charNgrams(coreTitle, 3),
    });

    const h1Match = raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    const h1Text = h1Match ? stripTags(h1Match[1]) : '';
    if (!h1Text) {
      violations.push(`${p.route}: missing visible <h1>`);
    }

    let rawSchemas = [];
    try {
      rawSchemas = extractJsonLdRaw(raw);
    } catch (err) {
      violations.push(`${p.route}: invalid JSON-LD (${err.message})`);
      continue;
    }

    // Explicitly strip/ignore FAQPage nodes (2026-05 deprecation: zero FAQPage dependency)
    const schemas = rawSchemas.filter((s) => {
      if (s['@type'] === 'FAQPage') {
        faqNodesIgnored += 1;
        return false;
      }
      return true;
    });
    const types = new Set(schemas.map((s) => s['@type']));

    if (!types.has('Organization')) violations.push(`${p.route}: missing Organization (FAQPage-free check)`);
    if (!types.has('BreadcrumbList')) violations.push(`${p.route}: missing BreadcrumbList (FAQPage-free check)`);

    let primaryTypeExpected = 'TechArticle';
    if (p.route === '/') primaryTypeExpected = 'WebSite';
    else if (p.route === '/about/') primaryTypeExpected = 'AboutPage';
    else if (p.route === '/privacy/' || p.route === '/en/privacy/') primaryTypeExpected = 'WebPage';
    else if (TOOL_RE.test(p.route)) primaryTypeExpected = 'WebApplication';
    else if (
      p.route === '/compatibility/' ||
      p.route === '/en/compatibility/' ||
      p.route === '/data/' ||
      p.route === '/en/data/' ||
      p.route.includes('/compatibility/')
    ) {
      primaryTypeExpected = 'Dataset';
    }

    if (!types.has(primaryTypeExpected)) {
      violations.push(`${p.route}: missing primary schema ${primaryTypeExpected} (found: ${[...types].join(', ')})`);
    }
    if (p.route === '/' && !types.has('Dataset')) {
      violations.push(`${p.route}: home missing Dataset schema`);
    }

    // Visible BreadcrumbList DOM parity
    const bcSchema = schemas.find((s) => s['@type'] === 'BreadcrumbList');
    const visBc = extractVisibleBreadcrumbs(raw);
    if (p.route !== '/' && bcSchema) {
      const schemaItems = Array.isArray(bcSchema.itemListElement) ? bcSchema.itemListElement : [];
      if (!visBc) {
        violations.push(`${p.route}: missing visible <nav class="sb-breadcrumb">`);
      } else if (visBc.length !== schemaItems.length) {
        violations.push(`${p.route}: breadcrumb count mismatch (DOM=${visBc.length} vs JSON-LD=${schemaItems.length})`);
      } else {
        for (let i = 0; i < schemaItems.length; i += 1) {
          const sName = String(schemaItems[i].name || '').trim();
          const dName = visBc[i].text;
          if (sName !== dName) {
            violations.push(`${p.route}: breadcrumb[${i}] name mismatch (DOM="${dName}" vs JSON-LD="${sName}")`);
          }
          if (i < schemaItems.length - 1) {
            const sPath = normPath(schemaItems[i].item);
            const dPath = normPath(visBc[i].href);
            if (sPath !== dPath) {
              violations.push(`${p.route}: breadcrumb[${i}] href mismatch (DOM="${dPath}" vs JSON-LD="${sPath}")`);
            }
          }
        }
      }
    }

    // Primary entity headline/name visible parity
    const primaryEntity =
      schemas.find((s) => s['@type'] === primaryTypeExpected) ||
      schemas.find((s) => ['TechArticle', 'Article', 'Dataset', 'WebApplication'].includes(s['@type']));
    if (primaryEntity) {
      const entityLabel = String(primaryEntity.headline || primaryEntity.name || '').trim();
      if (!entityLabel) {
        violations.push(`${p.route}: primary entity ${primaryEntity['@type']} missing headline/name`);
      } else {
        const lowerBody = stripTags(raw).toLowerCase();
        const labelCore = stripSiteSuffix(entityLabel).split('｜')[0].split(' | ')[0].trim().toLowerCase();
        const headHit = h1Text.toLowerCase().includes(labelCore.slice(0, 12)) ||
          coreTitle.toLowerCase().includes(labelCore.slice(0, 12)) ||
          lowerBody.includes(labelCore.slice(0, 16));
        if (!headHit && primaryTypeExpected !== 'Dataset') {
          violations.push(`${p.route}: primary entity label "${entityLabel.slice(0, 40)}" not grounded in visible DOM`);
        }
      }
    }

    // Check 2-sentence LLMO conclusion block on the 26 major non-compactCta pages
    if (Object.prototype.hasOwnProperty.call(LLMO_CONCLUSION_BLOCKS, p.route)) {
      const mLead = raw.match(/<p\b[^>]*data-llmo-conclusion=["']true["'][^>]*>([\s\S]*?)<\/p>/i);
      if (!mLead) {
        violations.push(`${p.route}: missing [data-llmo-conclusion="true"] block`);
      } else {
        const visLead = stripTags(mLead[1]);
        const sentences = splitSentences(visLead, lang);
        if (sentences.length !== 2) {
          violations.push(`${p.route}: LLMO conclusion must be exact 2 sentences, got ${sentences.length}: "${visLead.slice(0, 80)}"`);
        }
        if (!METRIC_RE.test(visLead)) {
          violations.push(`${p.route}: LLMO conclusion missing concrete unit/metric`);
        }
        for (const banned of BANNED_SUPERLATIVES) {
          if (visLead.toLowerCase().includes(banned.toLowerCase())) {
            violations.push(`${p.route}: LLMO conclusion contains banned superlative "${banned}"`);
          }
        }
        const absEntity = schemas.find((s) => ['TechArticle', 'Article', 'Dataset', 'WebApplication'].includes(s['@type']) && s.abstract);
        if (!absEntity) {
          violations.push(`${p.route}: missing primaryEntity.abstract parity for LLMO conclusion`);
        } else if (String(absEntity.abstract).trim() !== visLead) {
          violations.push(`${p.route}: primaryEntity.abstract != visible LLMO conclusion`);
        }
        llmoTexts.push({
          route: p.route,
          text: visLead,
          g2: charNgrams(visLead, 2),
          g3: charNgrams(visLead, 3),
        });
      }
    }
  }

  // Pairwise char 2-gram & 3-gram Jaccard across all suffix-stripped <title>s
  let maxTitle2 = 0;
  let maxTitle3 = 0;
  let maxTitle2Pair = null;
  let maxTitle3Pair = null;
  const titleOver2 = [];
  const titleOver3 = [];

  for (let i = 0; i < strippedTitles.length; i += 1) {
    for (let j = i + 1; j < strippedTitles.length; j += 1) {
      const a = strippedTitles[i];
      const b = strippedTitles[j];
      const j2 = charNgramJaccard(a.g2, b.g2, 2);
      const j3 = charNgramJaccard(a.g3, b.g3, 3);
      if (j2 > maxTitle2) {
        maxTitle2 = j2;
        maxTitle2Pair = [a.route, b.route];
      }
      if (j3 > maxTitle3) {
        maxTitle3 = j3;
        maxTitle3Pair = [a.route, b.route];
      }
      if (j2 >= threshold) {
        titleOver2.push({ sim: Number(j2.toFixed(4)), a: a.route, b: b.route });
      }
      if (j3 >= threshold) {
        titleOver3.push({ sim: Number(j3.toFixed(4)), a: a.route, b: b.route });
      }
    }
  }
  if (titleOver2.length > 0) {
    violations.push(`TITLE_2GRAM_JACCARD >= ${threshold}: ${titleOver2.length} pair(s), top=${JSON.stringify(titleOver2[0])}`);
  }
  if (titleOver3.length > 0) {
    violations.push(`TITLE_3GRAM_JACCARD >= ${threshold}: ${titleOver3.length} pair(s), top=${JSON.stringify(titleOver3[0])}`);
  }

  // Pairwise char 2-gram & 3-gram Jaccard across all 26 LLMO conclusion blocks
  let maxLlmo2 = 0;
  let maxLlmo3 = 0;
  const llmoOver2 = [];
  const llmoOver3 = [];
  for (let i = 0; i < llmoTexts.length; i += 1) {
    for (let j = i + 1; j < llmoTexts.length; j += 1) {
      const a = llmoTexts[i];
      const b = llmoTexts[j];
      const j2 = charNgramJaccard(a.g2, b.g2, 2);
      const j3 = charNgramJaccard(a.g3, b.g3, 3);
      if (j2 > maxLlmo2) maxLlmo2 = j2;
      if (j3 > maxLlmo3) maxLlmo3 = j3;
      if (j2 >= threshold) llmoOver2.push({ sim: Number(j2.toFixed(4)), a: a.route, b: b.route });
      if (Number(j3.toFixed(4)) > llmo3Max) llmoOver3.push({ sim: Number(j3.toFixed(4)), a: a.route, b: b.route });
    }
  }
  if (llmoOver2.length > 0) {
    violations.push(`LLMO_2GRAM_JACCARD >= ${threshold}: ${llmoOver2.length} pair(s)`);
  }
  if (llmoOver3.length > 0) {
    violations.push(`LLMO_3GRAM_JACCARD > ${llmo3Max}: ${llmoOver3.length} pair(s)`);
  }

  return {
    status: violations.length === 0 ? 'PASS' : 'FAIL',
    pagesChecked: pages.length,
    faqNodesIgnored,
    faqDependency: false,
    llmoConclusionCount: llmoTexts.length,
    titlePairsChecked: (strippedTitles.length * (strippedTitles.length - 1)) / 2,
    maxTitle2gramJaccard: Number(maxTitle2.toFixed(4)),
    maxTitle2gramPair: maxTitle2Pair,
    maxTitle3gramJaccard: Number(maxTitle3.toFixed(4)),
    maxTitle3gramPair: maxTitle3Pair,
    titleOver2Count: titleOver2.length,
    titleOver3Count: titleOver3.length,
    maxLlmo2gramJaccard: Number(maxLlmo2.toFixed(4)),
    maxLlmo3gramJaccard: Number(maxLlmo3.toFixed(4)),
    violationCount: violations.length,
    violations,
  };
}

function main() {
  const args = process.argv.slice(2);
  let distDir = path.resolve(process.cwd(), 'dist');
  let jsonOut = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--dist' && args[i + 1]) {
      distDir = path.resolve(args[i + 1]);
      i += 1;
    } else if (args[i] === '--json-out' && args[i + 1]) {
      jsonOut = path.resolve(args[i + 1]);
      i += 1;
    }
  }

  const report = auditDistSeoLlmo(distDir);
  if (jsonOut) {
    fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
    fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  console.log(
    `SEO_LLMO_AUDIT: ${report.status} pages=${report.pagesChecked} faq_ignored=${report.faqNodesIgnored} ` +
    `llmo_blocks=${report.llmoConclusionCount} title_j2_max=${report.maxTitle2gramJaccard} ` +
    `title_j3_max=${report.maxTitle3gramJaccard} llmo_j2_max=${report.maxLlmo2gramJaccard} ` +
    `llmo_j3_max=${report.maxLlmo3gramJaccard} violations=${report.violationCount}`,
  );
  if (report.violationCount > 0) {
    for (const v of report.violations.slice(0, 30)) {
      console.error(`  FAIL: ${v}`);
    }
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
