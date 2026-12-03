// Cloudflare Workers エッジルーター：/go/<slug> ボット防御リダイレクト＋Temporal日次バケットクリック計測＋/api/feedback-guide＋静的アセット配信
import { REDIRECT_MAP } from './redirects.js';
import { FEEDBACK_GUIDE_SPEC } from './feedbackGuide.js';

const SLUG_RE = /^\/go\/([a-z0-9-]+)\/?$/;
const SAFE_PATH_RE = /^\/[a-zA-Z0-9/_-]{0,119}$/;
const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLICK_KV_TTL_SECONDS = 60 * 60 * 24 * 90; // 90日間保持（無料枠KV容量節約）

// クローラー・スクレイパー・CLI・ヘッドレスブラウザをエッジで遮断するパターン
const BOT_UA_RE =
  /bot|crawler|spider|scrapy|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|headlesschrome|puppeteer|playwright|selenium|gptbot|claudebot|anthropic-ai|bytespider|ccbot|amazonbot|petalbot|semrush|ahrefs|mj12bot|dotbot|facebookexternalhit|bingpreview|yandex|baidu/i;

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

const FEEDBACK_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

/**
 * Date フォールバック用 UTC 日付フォーマット（YYYY-MM-DD）を生成する。
 */
function formatDateFallback(nowInput) {
  let d;
  if (nowInput instanceof Date && Number.isFinite(nowInput.getTime())) {
    d = nowInput;
  } else if (typeof nowInput === 'number' && Number.isFinite(nowInput)) {
    d = new Date(nowInput);
  } else if (typeof nowInput === 'string') {
    const parsed = new Date(nowInput);
    d = Number.isFinite(parsed.getTime()) ? parsed : new Date();
  } else if (nowInput && typeof nowInput.epochMilliseconds === 'number') {
    d = new Date(nowInput.epochMilliseconds);
  } else {
    d = new Date();
  }
  const yyyy = String(d.getUTCFullYear()).padStart(4, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return {
    ts: d.toISOString(),
    date: `${yyyy}-${mm}-${dd}`,
    clockSource: 'date_fallback',
  };
}

/**
 * Cloudflare Workers (compatibility_date >= 2026-12-01) 標準の Temporal API を優先使用し、
 * 未実装環境や例外発生時は安全に Date API へフォールバックして UTC 日付バケット (YYYY-MM-DD) を返す。
 */
export function resolveUtcDateBucket(nowInput = null, temporalApi = globalThis.Temporal) {
  try {
    if (
      temporalApi &&
      typeof temporalApi.Now?.instant === 'function' &&
      typeof temporalApi.Instant?.fromEpochMilliseconds === 'function'
    ) {
      let instant = null;
      if (nowInput === null || nowInput === undefined) {
        instant = temporalApi.Now.instant();
      } else if (nowInput instanceof Date) {
        const ms = nowInput.getTime();
        if (!Number.isFinite(ms)) {
          return formatDateFallback(null);
        }
        instant = temporalApi.Instant.fromEpochMilliseconds(ms);
      } else if (typeof nowInput === 'number' && Number.isFinite(nowInput)) {
        instant = temporalApi.Instant.fromEpochMilliseconds(nowInput);
      } else if (typeof nowInput === 'string' && typeof temporalApi.Instant?.from === 'function') {
        instant = temporalApi.Instant.from(nowInput);
      } else if (
        nowInput &&
        typeof nowInput.toZonedDateTimeISO === 'function' &&
        typeof nowInput.toString === 'function'
      ) {
        instant = nowInput;
      }

      if (instant && typeof instant.toZonedDateTimeISO === 'function') {
        const ts = String(instant.toString());
        const date = String(instant.toZonedDateTimeISO('UTC').toPlainDate().toString());
        if (UTC_DATE_RE.test(date)) {
          return { ts, date, clockSource: 'temporal' };
        }
      }
    }
  } catch {
    // Temporal API 未対応または異常時は下段の Date フォールバックへ安全に退避する
  }
  return formatDateFallback(nowInput);
}

/**
 * 参照元パスをゼロPII（クエリ・フラグメント・外部URL除去）で正規化する。
 */
export function sanitizeRefPath(request, url) {
  const queryRef = url.searchParams.get('ref');
  if (queryRef) {
    const clean = queryRef.split('#')[0].split('?')[0].trim();
    if (clean.startsWith('/') && !clean.startsWith('//') && SAFE_PATH_RE.test(clean)) {
      return clean;
    }
    return 'invalid';
  }

  const refererHeader = (request.headers.get('Referer') || '').trim();
  if (!refererHeader) {
    return 'direct';
  }

  try {
    const refUrl = new URL(refererHeader);
    if (refUrl.origin !== url.origin) {
      return 'external';
    }
    const cleanPath = (refUrl.pathname || '/').trim();
    return SAFE_PATH_RE.test(cleanPath) ? cleanPath : '/invalid';
  } catch {
    return 'invalid';
  }
}

/**
 * リクエストと参照元パスから記事言語（ja / en）を判定する。
 */
export function detectLang(url, refPath) {
  const queryLang = (url.searchParams.get('lang') || '').trim().toLowerCase();
  if (queryLang === 'en') return 'en';
  if (queryLang === 'ja') return 'ja';
  if (refPath === '/en' || refPath.startsWith('/en/')) return 'en';
  return 'ja';
}

/**
 * IP・User-Agent・Cookie を一切含まないクリック計測イベントを構築する。
 */
export function buildClickEvent(slug, request, url, now = null, temporalApi = globalThis.Temporal) {
  const { ts, date } = resolveUtcDateBucket(now, temporalApi);
  const ref = sanitizeRefPath(request, url);
  const lang = detectLang(url, ref);
  return {
    type: 'sb_click',
    v: 1,
    ts,
    date,
    slug,
    ref,
    lang,
  };
}

/**
 * 構造化 JSON ログ出力に加え、CLICK_METRICS_KV がバインドされている場合のみ日次集計を加算する。
 * 失敗しても 302 リダイレクトを絶対に阻害しない fail-open 設計。
 */
export function recordClickEvent(event, env, ctx) {
  // KV 未設定時のフォールバック：wrangler tail / Logpush で収集できる構造化 1 行 JSON ログ
  console.log(JSON.stringify(event));

  const kv = env && env.CLICK_METRICS_KV;
  if (!kv || typeof kv.get !== 'function' || typeof kv.put !== 'function') {
    return Promise.resolve(false);
  }

  const kvKey = `clicks:${event.date}|${event.slug}|${event.lang}|${event.ref}`;
  const writePromise = (async () => {
    try {
      const currentRaw = await kv.get(kvKey);
      const currentCount = Number.parseInt(currentRaw || '0', 10);
      const nextCount = Number.isFinite(currentCount) && currentCount >= 0 ? currentCount + 1 : 1;
      await kv.put(kvKey, String(nextCount), { expirationTtl: CLICK_KV_TTL_SECONDS });
      return true;
    } catch (err) {
      console.warn(JSON.stringify({ type: 'sb_click_kv_warn', message: String(err?.message || err) }));
      return false;
    }
  })();

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(writePromise);
  }
  return writePromise;
}

/**
 * SIGNALZ式「データ誤り指摘・実測リクエスト」ガイドエンドポイント (`/api/feedback-guide`)。
 * 外部AIエージェントからも直接参照できるようボット遮断を行わず、読み取り専用(GET/HEAD/OPTIONS)で応答する。
 */
export function handleFeedbackGuideRequest(request, now = null, temporalApi = globalThis.Temporal) {
  const method = (request.method || 'GET').toUpperCase();
  const { date } = resolveUtcDateBucket(now, temporalApi);

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...FEEDBACK_CORS_HEADERS,
        'X-Content-Type-Options': 'nosniff',
        'X-SiliconBench-Date-UTC': date,
      },
    });
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed', allow: ['GET', 'HEAD', 'OPTIONS'] }), {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'GET, HEAD, OPTIONS',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'X-SiliconBench-Date-UTC': date,
      },
    });
  }

  const headers = {
    ...FEEDBACK_CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'X-SiliconBench-Date-UTC': date,
  };

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return new Response(`${JSON.stringify(FEEDBACK_GUIDE_SPEC, null, 2)}\n`, {
    status: 200,
    headers,
  });
}

function handleGoRequest(request, url, env, ctx) {
  // 1. GET / HEAD 以外の不正メソッドを遮断
  const method = (request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: {
        ...NOINDEX_HEADERS,
        Allow: 'GET, HEAD',
      },
    });
  }

  // 2. 空 UA またはボット系 User-Agent を 403 遮断
  const ua = (request.headers.get('User-Agent') || '').trim();
  if (!ua || BOT_UA_RE.test(ua)) {
    return new Response('Forbidden', {
      status: 403,
      headers: {
        ...NOINDEX_HEADERS,
        Vary: 'User-Agent',
      },
    });
  }

  // 3. 許可リスト方式で厳格にスラッグ照合（パストラバーサル・未登録遷移を拒否）
  const match = SLUG_RE.exec(url.pathname);
  if (!match) {
    return new Response('Not Found', {
      status: 404,
      headers: NOINDEX_HEADERS,
    });
  }

  const slug = match[1];
  if (!Object.prototype.hasOwnProperty.call(REDIRECT_MAP, slug)) {
    return new Response('Not Found', {
      status: 404,
      headers: NOINDEX_HEADERS,
    });
  }

  // 4. 人間ブラウザからの GET /go/<slug> 遷移のみゼロPIIクリック計測を記録（HEAD プリフェッチ重複を除外）
  if (method === 'GET') {
    const clickEvent = buildClickEvent(slug, request, url);
    recordClickEvent(clickEvent, env, ctx);
  }

  const target = REDIRECT_MAP[slug];
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'private, no-store, max-age=0',
      'Referrer-Policy': 'no-referrer-when-downgrade',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'User-Agent',
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/feedback-guide' || url.pathname === '/api/feedback-guide/') {
      return handleFeedbackGuideRequest(request);
    }
    if (url.pathname === '/go' || url.pathname.startsWith('/go/')) {
      return handleGoRequest(request, url, env, ctx);
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }
    return new Response('Assets binding unavailable', { status: 500 });
  },
};
