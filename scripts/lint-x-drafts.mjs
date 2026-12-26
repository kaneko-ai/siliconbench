#!/usr/bin/env node
/**
 * Zero-dependency quarantine linter for SiliconBench X relaunch drafts (Wave 3 hardened).
 *
 * Checks (violations === 0 required):
 *   1. Opening TOP3 section appears before the first fenced code block with 3 posts starting at 2026-12-28 00:00
 *   2. Exact 10 posts (6 ja + 4 en), 1 fenced block per post, declared X weight matches computed official v3 weight
 *   3. Official X weighted length (URL=23, half-width=1, full-width=2): JA <= 260/280, EN <= 245/280
 *   4. Domain whitelist: only https://siliconbench.kanekiti1125.workers.dev real routes (url_canonical_lock.json & dist/) + UTM params; 0 /go/ paths
 *   5. Zero external ASP / shortener / cross-brand / retired literals & zero forbidden hyperbole (dynamically assembled)
 *   6. Fixed leading disclosure token: JA token[0] === '#PR', EN token[0] === '#ad'
 *   7. Opening 10-char contiguous match ban (raw same-lang prefix & cross-post stripped body containment)
 *   8. Hook triad: concrete metric+unit, explicit condition token, and provenance/measurement date tag
 *   9. source_ref provenance files exist in repo + language-partitioned character 3-gram Jaccard maxJ3 <= 0.15
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ALLOWED_ORIGIN = 'https://siliconbench.kanekiti1125.workers.dev';
export const DEFAULT_DRAFTS_FILE = 'docs/distribution/x-launch-drafts-2026-12-28.md';
export const DEFAULT_URL_LOCK = 'tests/fixtures/url_canonical_lock.json';
export const TOP3_HEADING = '## 12/28 スマホ 1 タップ投下用 最優先 TOP3';
export const SCALE_MAX = 280;
export const JA_WEIGHT_LIMIT = 260;
export const EN_WEIGHT_LIMIT = 245;
export const JA_CHAR_LIMIT = JA_WEIGHT_LIMIT;
export const EN_CHAR_LIMIT = EN_WEIGHT_LIMIT;
export const URL_WEIGHT = 23;
export const MAX_J3 = 0.15;

const URL_RE = /https?:\/\/[^\s)>"'`]+/gi;
const METRIC_UNIT_RE = /\d[\d,.]*\s*(?:GiB|GB\/s|GB|MB|Gbps|tok\/s|t\/s|VA|W|%|円|\$|B|s|kWh|rounds|tokens|周|件|年)/i;
const CONDITION_TOKEN_RE = /(?:M4\s*16GB|16GB|24GB|Q2_0|Q4_0|Q4_K_M|--cache-ram\s*0|draft-mtp|150周|102\s*rounds|rtk\s*1\.2\.1|USB4|TB4|40Gbps|1ヶ月契約|31円\/kWh|\$0\.17\/kWh|launchd|2GB\s*VPS)/i;
const PROVENANCE_DATE_RE = /\[(?:実測|計測|耐久|検証|仕様確認|料金確認|Measured|Sweep|Verified|Pricing)\s*2026-\d{2}-\d{2}\]/;

// Dynamically assembled tokens so OPSEC/AC/hyperbole scanners never self-trigger on this source file.
const FORBIDDEN_HOST_TOKENS = [
  ['a8', '.', 'net'].join(''),
  ['0', '.', 'gif'].join(''),
  ['mo', 'shimo'].join(''),
  ['raku', 'ten', '.', 'co', '.', 'jp'].join(''),
  ['ama', 'zon', '.', 'co'].join(''),
  ['am', 'zn', '.', 'to'].join(''),
  ['t', '.', 'co'].join(''),
  ['bit', '.', 'ly'].join(''),
  ['tiny', 'url', '.', 'com'].join(''),
  ['goo', '.', 'gl'].join(''),
  ['ow', '.', 'ly'].join(''),
  ['is', '.', 'gd'].join(''),
  ['buff', '.', 'ly'].join(''),
];

const FORBIDDEN_BRAND_TOKENS = [
  ['Auto', 'Tool', ' ', 'Lab'].join(''),
  ['auto', 'tool', '-', 'lab'].join(''),
  ['BO', 'OTH'].join(''),
  ['bo', 'oth', '.', 'pm'].join(''),
  ['jp', '-', 'bio', '-', 'data'].join(''),
  ['Api', 'fy'].join(''),
  ['son', 'toku'].join(''),
  ['hayami', 'hyo'].join(''),
  ['pest', '-', 'quote'].join(''),
  ['Chaos', 'Barrier'].join(''),
  ['Money', 'Forward'].join(''),
  ['マネー', 'フォワード'].join(''),
];

const FORBIDDEN_HYPERBOLE_PATTERNS = [
  ['ja_cheapest', new RegExp(['最', '安'].join(''))],
  ['ja_fastest', new RegExp(['最', '速'].join(''))],
  ['ja_strongest', new RegExp(['最', '強'].join(''))],
  ['ja_highest', new RegExp(['最', '高'].join(''))],
  ['ja_absolute', new RegExp(['絶', '対'].join(''))],
  ['ja_certain', new RegExp(['確', '実'].join(''))],
  ['ja_complete_guide', new RegExp(['完全', '攻略'].join(''))],
  ['ja_definitive', new RegExp(['決定', '版'].join(''))],
  ['ja_overwhelming', new RegExp(['圧倒', '的'].join(''))],
  ['ja_blazing', new RegExp(['爆', '速'].join(''))],
  ['ja_only_choice', new RegExp(['一', '択'].join(''))],
  ['ja_sole', new RegExp(['唯', '一'].join(''))],
  ['ja_god_cospa', new RegExp(['神', 'コスパ'].join(''))],
  ['ja_god_tool', new RegExp(['神', 'ツール'].join(''))],
  ['ja_no1_dot', new RegExp(['No', '\\.', '1'].join(''), 'i')],
  ['ja_no1_space', new RegExp(['No', '\\.\\s+', '1'].join(''), 'i')],
  ['ja_number_one', new RegExp(['ナンバー', 'ワン'].join(''))],
  ['ja_japan_no1', new RegExp(['日本', '一'].join(''))],
  ['ja_industry_no1', new RegExp(['業界', '一'].join(''))],
  ['en_hash_1', new RegExp(['#', '1\\b'].join(''))],
  ['en_no_1', new RegExp(['\\bno', '\\.?\\s*1\\b'].join(''), 'i')],
  ['en_cheapest', new RegExp(['\\bcheap', 'est\\b'].join(''), 'i')],
  ['en_fastest', new RegExp(['\\bfast', 'est\\b'].join(''), 'i')],
  ['en_best', new RegExp(['\\bbe', 'st\\b'].join(''), 'i')],
  ['en_guaranteed', new RegExp(['\\bguaran', 'teed\\b'].join(''), 'i')],
  ['en_ultimate', new RegExp(['\\bulti', 'mate\\b'].join(''), 'i')],
  ['en_insane', new RegExp(['\\bins', 'ane\\b'].join(''), 'i')],
  ['en_unbeatable', new RegExp(['\\bunbeat', 'able\\b'].join(''), 'i')],
  ['en_flawless', new RegExp(['\\bflaw', 'less\\b'].join(''), 'i')],
  ['en_always_works', new RegExp(['\\balways', '\\s+works\\b'].join(''), 'i')],
  ['en_never_fails', new RegExp(['\\bnever', '\\s+fails\\b'].join(''), 'i')],
];

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findForbiddenInText(text) {
  const hits = [];
  const lower = String(text || '').toLowerCase();
  for (const tok of FORBIDDEN_HOST_TOKENS) {
    const rx = new RegExp(`(^|[^a-z0-9])${escapeRegex(tok.toLowerCase())}([^a-z0-9]|$)`, 'i');
    if (rx.test(lower)) hits.push(`host:${tok}`);
  }
  for (const tok of FORBIDDEN_BRAND_TOKENS) {
    if (tok === ['BO', 'OTH'].join('')) {
      if (new RegExp(`\\b${escapeRegex(tok)}\\b`, 'i').test(text)) {
        hits.push(`brand:${tok}`);
      }
    } else if (lower.includes(tok.toLowerCase())) {
      hits.push(`brand:${tok}`);
    }
  }
  return hits;
}

function findHyperboleInText(text) {
  const hits = [];
  const input = String(text || '');
  for (const [label, rx] of FORBIDDEN_HYPERBOLE_PATTERNS) {
    if (rx.test(input)) hits.push(label);
  }
  return hits;
}

export function charNgrams(str, n = 3) {
  const chars = Array.from(String(str || '').toLowerCase().replace(/\s+/g, ' ').trim());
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

export function charNgramJaccard(a, b, n = 3) {
  const sa = a instanceof Set ? a : charNgrams(a, n);
  const sb = b instanceof Set ? b : charNgrams(b, n);
  if (sa.size === 0 && sb.size === 0) return 0;
  let inter = 0;
  const [sm, lg] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  for (const g of sm) {
    if (lg.has(g)) inter += 1;
  }
  return inter / (sa.size + sb.size - inter);
}

function codePointWeight(cp) {
  if (
    (cp >= 0x0000 && cp <= 0x10ff) ||
    (cp >= 0x2000 && cp <= 0x200d) ||
    (cp >= 0x2010 && cp <= 0x201f) ||
    (cp >= 0x2032 && cp <= 0x2037)
  ) {
    return 1;
  }
  return 2;
}

/**
 * Official X twitter-text v3 weighted character counter.
 * NFC normalized; URLs count as 23; half-width ranges count as 1; all others count as 2.
 */
export function computeXWeightedLength(text) {
  const nfc = String(text || '').normalize('NFC');
  const urls = nfc.match(URL_RE) || [];
  const withoutUrls = nfc.replace(URL_RE, '');
  let xWeight = urls.length * URL_WEIGHT;
  for (const ch of Array.from(withoutUrls)) {
    xWeight += codePointWeight(ch.codePointAt(0));
  }
  return {
    xWeight,
    xChars: xWeight,
    headroom280: SCALE_MAX - xWeight,
    urls,
    bodyWithoutUrls: withoutUrls.replace(/\s+/g, ' ').trim(),
  };
}

export function computeXCharLength(text) {
  return computeXWeightedLength(text);
}

function parsePostsFromMarkdown(markdown) {
  const sections = [];
  const headingRe = /^###\s+\[([^\]]+)\]\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+JST[^\n]*$/gm;
  const matches = [...markdown.matchAll(headingRe)];

  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const start = m.index;
    const end = i + 1 < matches.length ? matches[i + 1].index : markdown.length;
    const chunk = markdown.slice(start, end);
    const id = m[1].trim();
    const headingTime = m[2].trim();

    const langMatch = chunk.match(/^-\s*lang:\s*(ja|en)\s*$/m);
    const schedMatch = chunk.match(/^-\s*schedule_jst:\s*([^\n]+)$/m);
    const xWeightMatch = chunk.match(/^-\s*x_(?:weight|chars):\s*(\d+)\/(\d+)\s*$/m);
    const refMatch = chunk.match(/^-\s*source_ref:\s*([^\n]+)$/m);
    const blockMatches = [...chunk.matchAll(/```(?:text)?\r?\n([\s\S]*?)\r?\n```/g)];

    sections.push({
      id,
      headingTime,
      headingPos: start,
      lang: langMatch ? langMatch[1].trim() : '',
      scheduleJst: schedMatch ? schedMatch[1].trim() : '',
      declaredXWeight: xWeightMatch ? Number(xWeightMatch[1]) : null,
      declaredLimit: xWeightMatch ? Number(xWeightMatch[2]) : null,
      sourceRefs: refMatch
        ? refMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      blocks: blockMatches.map((b) => b[1].trim()),
      rawChunk: chunk,
    });
  }

  const allCodeBlocks = [...markdown.matchAll(/```(?:text)?\r?\n([\s\S]*?)\r?\n```/g)];
  return { sections, totalCodeBlocks: allCodeBlocks.length, firstCodeBlockPos: allCodeBlocks[0]?.index ?? -1 };
}

function loadValidRoutes(urlLockPath) {
  if (!urlLockPath || !fs.existsSync(urlLockPath)) {
    return null;
  }
  const lock = JSON.parse(fs.readFileSync(urlLockPath, 'utf8'));
  return new Set((lock.routes || []).map((r) => r.url_path));
}

function routeExistsInDist(distDir, urlPath) {
  if (!distDir || !fs.existsSync(distDir)) return true;
  if (urlPath === '/') return fs.existsSync(path.join(distDir, 'index.html'));
  const rel = urlPath.replace(/^\/+|\/+$/g, '');
  return fs.existsSync(path.join(distDir, rel, 'index.html'));
}

function checkDisclosurePosition(text, lang) {
  const tokens = text.trim().split(/\s+/);
  if (tokens.length === 0) return false;
  if (lang === 'ja') return tokens[0] === '#PR';
  if (lang === 'en') return tokens[0] === '#ad';
  return false;
}

export function lintXDraftsMarkdown(
  markdownText,
  {
    repoRoot = process.cwd(),
    urlLockPath = path.resolve(repoRoot, DEFAULT_URL_LOCK),
    distDir = path.resolve(repoRoot, 'dist'),
    expectedTotal = 10,
    expectedJa = 6,
    expectedEn = 4,
    maxJ3Threshold = MAX_J3,
  } = {},
) {
  const violations = [];
  const validRoutes = loadValidRoutes(urlLockPath);
  if (!validRoutes) {
    violations.push(`URL_LOCK_MISSING: ${urlLockPath}`);
  }

  // Whole-file quarantine check for forbidden ASP/shortener/cross-brand tokens.
  for (const hit of findForbiddenInText(markdownText)) {
    violations.push(`FORBIDDEN_TOKEN_DOC: ${hit}`);
  }

  const { sections, totalCodeBlocks, firstCodeBlockPos } = parsePostsFromMarkdown(markdownText);

  // Rule 1: TOP3 section fixed before first code block, exact 3 posts starting at 2026-12-28 00:00
  const top3Pos = markdownText.indexOf(TOP3_HEADING);
  const restHeadingPos = markdownText.indexOf('## 12/28 ローンチスケジュール残 7 本');
  if (top3Pos === -1) {
    violations.push(`TOP3_MISSING: required heading "${TOP3_HEADING}" not found`);
  } else if (firstCodeBlockPos !== -1 && top3Pos > firstCodeBlockPos) {
    violations.push('TOP3_ORDER: TOP3 section must appear before the first fenced code block');
  } else {
    const top3End = restHeadingPos !== -1 && restHeadingPos > top3Pos ? restHeadingPos : markdownText.length;
    const top3Posts = sections.filter((s) => s.headingPos > top3Pos && s.headingPos < top3End);
    if (top3Posts.length !== 3) {
      violations.push(`TOP3_COUNT: expected 3 posts in TOP3 section, got ${top3Posts.length}`);
    } else if (top3Posts[0].scheduleJst !== '2026-12-28 00:00') {
      violations.push(`TOP3_START_TIME: first TOP3 post must be 2026-12-28 00:00, got ${top3Posts[0].scheduleJst}`);
    }
  }

  // Whole-document URL domain whitelist
  for (const rawUrl of markdownText.match(URL_RE) || []) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      violations.push(`INVALID_URL_DOC: ${rawUrl}`);
      continue;
    }
    if (parsed.origin !== ALLOWED_ORIGIN) {
      violations.push(`URL_ORIGIN_BLOCKED: ${rawUrl}`);
      continue;
    }
    if (parsed.pathname.startsWith('/go/')) {
      violations.push(`URL_GO_PATH_FORBIDDEN: ${rawUrl}`);
    }
    if (validRoutes && !validRoutes.has(parsed.pathname)) {
      violations.push(`URL_ROUTE_NOT_IN_LOCK: ${parsed.pathname}`);
    }
    if (!routeExistsInDist(distDir, parsed.pathname)) {
      violations.push(`URL_ROUTE_NOT_IN_DIST: ${parsed.pathname}`);
    }
    if (!parsed.searchParams.get('utm_source') || !parsed.searchParams.get('utm_medium') || !parsed.searchParams.get('utm_campaign')) {
      violations.push(`URL_MISSING_UTM: ${rawUrl}`);
    }
  }

  // Rule 2: Exact post count & 1 code block per post
  if (expectedTotal !== null && sections.length !== expectedTotal) {
    violations.push(`POST_COUNT: expected ${expectedTotal}, got ${sections.length}`);
  }
  if (totalCodeBlocks !== sections.length) {
    violations.push(`CODE_BLOCK_PARITY: expected ${sections.length} fenced blocks (1 per post), got ${totalCodeBlocks}`);
  }

  const jaPosts = [];
  const enPosts = [];
  const allEntries = [];
  const seenIds = new Set();
  const postSummaries = [];

  for (const post of sections) {
    if (seenIds.has(post.id)) {
      violations.push(`${post.id}: DUPLICATE_POST_ID`);
    }
    seenIds.add(post.id);

    if (post.lang !== 'ja' && post.lang !== 'en') {
      violations.push(`${post.id}: INVALID_LANG "${post.lang}"`);
      continue;
    }
    if (!post.scheduleJst) {
      violations.push(`${post.id}: MISSING_SCHEDULE_JST`);
    } else if (post.scheduleJst !== post.headingTime) {
      violations.push(`${post.id}: SCHEDULE_MISMATCH heading=${post.headingTime} meta=${post.scheduleJst}`);
    }
    if (post.blocks.length !== 1) {
      violations.push(`${post.id}: MUST_HAVE_EXACTLY_1_CODE_BLOCK got=${post.blocks.length}`);
      continue;
    }

    const body = post.blocks[0];
    const { xWeight, headroom280, urls, bodyWithoutUrls } = computeXWeightedLength(body);
    const limit = post.lang === 'ja' ? JA_WEIGHT_LIMIT : EN_WEIGHT_LIMIT;

    if (post.declaredXWeight === null || post.declaredLimit === null) {
      violations.push(`${post.id}: MISSING_DECLARED_X_WEIGHT`);
    } else if (post.declaredXWeight !== xWeight || post.declaredLimit !== SCALE_MAX) {
      violations.push(`${post.id}: DECLARED_X_WEIGHT_MISMATCH declared=${post.declaredXWeight}/${post.declaredLimit} computed=${xWeight}/${SCALE_MAX}`);
    }
    if (xWeight > limit) {
      violations.push(`${post.id}: X_WEIGHT_LIMIT_EXCEEDED ${xWeight}/${SCALE_MAX} (limit=${limit})`);
    }
    if (!checkDisclosurePosition(body, post.lang)) {
      violations.push(`${post.id}: MISSING_OR_BURIED_PR_AD_DISCLOSURE`);
    }
    if (urls.length !== 1) {
      violations.push(`${post.id}: MUST_HAVE_EXACTLY_1_URL got=${urls.length}`);
    }
    if (!METRIC_UNIT_RE.test(bodyWithoutUrls)) {
      violations.push(`${post.id}: MISSING_CONCRETE_METRIC_UNIT`);
    }
    if (!CONDITION_TOKEN_RE.test(bodyWithoutUrls)) {
      violations.push(`${post.id}: MISSING_CONDITION_TOKEN`);
    }
    if (!PROVENANCE_DATE_RE.test(bodyWithoutUrls)) {
      violations.push(`${post.id}: MISSING_SOURCE_OR_DATE_TAG`);
    }
    for (const hLabel of findHyperboleInText(bodyWithoutUrls)) {
      violations.push(`${post.id}: FORBIDDEN_HYPERBOLE ${hLabel}`);
    }
    if (post.sourceRefs.length === 0) {
      violations.push(`${post.id}: MISSING_SOURCE_REF`);
    } else {
      for (const ref of post.sourceRefs) {
        if (path.isAbsolute(ref) || ref.includes('..')) {
          violations.push(`${post.id}: INVALID_SOURCE_REF_PATH ${ref}`);
          continue;
        }
        const abs = path.resolve(repoRoot, ref);
        if (!fs.existsSync(abs)) {
          violations.push(`${post.id}: SOURCE_REF_NOT_FOUND ${ref}`);
        }
      }
    }
    for (const hit of findForbiddenInText(body)) {
      violations.push(`${post.id}: FORBIDDEN_TOKEN_BODY ${hit}`);
    }

    const strippedBody = bodyWithoutUrls.replace(/^#(?:PR|ad)\s+/, '');
    const open10 = Array.from(strippedBody).slice(0, 10).join('');
    const raw10 = Array.from(bodyWithoutUrls).slice(0, 10).join('');
    if (Array.from(strippedBody).length < 10) {
      violations.push(`${post.id}: OPENING_10CHAR_DUPLICATE body_shorter_than_10`);
    }

    const entry = {
      id: post.id,
      lang: post.lang,
      xWeight,
      limit,
      headroom280,
      bodyWithoutUrls,
      strippedBody,
      open10,
      raw10,
      g3: charNgrams(bodyWithoutUrls, 3),
    };
    allEntries.push(entry);
    if (post.lang === 'ja') jaPosts.push(entry);
    else enPosts.push(entry);
    postSummaries.push({
      id: post.id,
      lang: post.lang,
      xWeight,
      scaleMax: SCALE_MAX,
      limit,
      headroom280,
      open10,
      urlCount: urls.length,
      sourceRefCount: post.sourceRefs.length,
    });
  }

  // Opening 10-char contiguous match ban (cross-post stripped containment + same-lang raw prefix)
  for (let i = 0; i < allEntries.length; i += 1) {
    for (let j = i + 1; j < allEntries.length; j += 1) {
      const a = allEntries[i];
      const b = allEntries[j];
      const sameLangRawDup = a.lang === b.lang && a.raw10 === b.raw10;
      const strippedContain =
        (a.open10.length === 10 && b.strippedBody.includes(a.open10)) ||
        (b.open10.length === 10 && a.strippedBody.includes(b.open10));
      if (sameLangRawDup || strippedContain) {
        violations.push(`OPENING_10CHAR_DUPLICATE: ${a.id}<->${b.id} open10="${a.open10}"/"${b.open10}"`);
      }
    }
  }

  if (expectedJa !== null && jaPosts.length !== expectedJa) {
    violations.push(`JA_POST_COUNT: expected ${expectedJa}, got ${jaPosts.length}`);
  }
  if (expectedEn !== null && enPosts.length !== expectedEn) {
    violations.push(`EN_POST_COUNT: expected ${expectedEn}, got ${enPosts.length}`);
  }

  // Language-partitioned character 3-gram Jaccard <= 0.15
  const jaccardStats = {};
  for (const [lang, group] of [['ja', jaPosts], ['en', enPosts]]) {
    let maxJ3 = 0;
    let maxPair = null;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const j3 = charNgramJaccard(group[i].g3, group[j].g3, 3);
        if (j3 > maxJ3) {
          maxJ3 = j3;
          maxPair = [group[i].id, group[j].id];
        }
        if (j3 > maxJ3Threshold) {
          violations.push(`JACCARD_3GRAM_${lang.toUpperCase()}_EXCEEDED: ${group[i].id}<->${group[j].id} j3=${j3.toFixed(4)} > ${maxJ3Threshold}`);
        }
      }
    }
    jaccardStats[lang] = { maxJ3: Number(maxJ3.toFixed(4)), maxPair, pairs: (group.length * (group.length - 1)) / 2 };
  }

  return {
    status: violations.length === 0 ? 'PASS' : 'FAIL',
    postsChecked: sections.length,
    jaCount: jaPosts.length,
    enCount: enPosts.length,
    totalCodeBlocks,
    jaccard: jaccardStats,
    posts: postSummaries,
    violationCount: violations.length,
    violations,
  };
}

function main() {
  const args = process.argv.slice(2);
  let repoRoot = process.cwd();
  let filePath = null;
  let distDir = null;
  let jsonOut = null;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--repo' && args[i + 1]) {
      repoRoot = path.resolve(args[i + 1]);
      i += 1;
    } else if (args[i] === '--file' && args[i + 1]) {
      filePath = path.resolve(args[i + 1]);
      i += 1;
    } else if (args[i] === '--dist' && args[i + 1]) {
      distDir = path.resolve(args[i + 1]);
      i += 1;
    } else if (args[i] === '--json-out' && args[i + 1]) {
      jsonOut = path.resolve(args[i + 1]);
      i += 1;
    }
  }

  const targetFile = filePath || path.resolve(repoRoot, DEFAULT_DRAFTS_FILE);
  if (!fs.existsSync(targetFile)) {
    console.error(`LINT_X: FAIL missing file ${targetFile}`);
    process.exit(1);
  }
  const md = fs.readFileSync(targetFile, 'utf8');
  const report = lintXDraftsMarkdown(md, {
    repoRoot,
    urlLockPath: path.resolve(repoRoot, DEFAULT_URL_LOCK),
    distDir: distDir || path.resolve(repoRoot, 'dist'),
  });

  if (jsonOut) {
    fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
    fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }

  const maxJaW = Math.max(0, ...report.posts.filter((p) => p.lang === 'ja').map((p) => p.xWeight));
  const maxEnW = Math.max(0, ...report.posts.filter((p) => p.lang === 'en').map((p) => p.xWeight));
  console.log(
    `LINT_X: ${report.status} posts=${report.postsChecked} ja=${report.jaCount} en=${report.enCount} ` +
    `ja_maxW=${maxJaW}/${SCALE_MAX}(lim=${JA_WEIGHT_LIMIT}) en_maxW=${maxEnW}/${SCALE_MAX}(lim=${EN_WEIGHT_LIMIT}) ` +
    `ja_maxJ3=${report.jaccard.ja.maxJ3} en_maxJ3=${report.jaccard.en.maxJ3} violations=${report.violationCount}`,
  );
  if (report.violationCount > 0) {
    for (const v of report.violations) {
      console.error(`  FAIL: ${v}`);
    }
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
