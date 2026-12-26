// Cloudflare Workers エッジルーター：受動クリック計測（/api/click-event）＋/api/feedback-guide＋旧/go/*廃止(410)＋静的アセット配信
import { REDIRECT_MAP } from './redirects.js';
import { FEEDBACK_GUIDE_SPEC } from './feedbackGuide.js';

const SAFE_PATH_RE = /^\/[a-zA-Z0-9/_-]{0,119}$/;
const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLICK_KV_TTL_SECONDS = 60 * 60 * 24 * 90; // 90日間保持（無料枠KV容量節約）
export const MAX_CLICK_EVENT_BODY_BYTES = 2048;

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
 * 失敗しても画面遷移やAPI応答を阻害しない fail-open 設計。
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

export async function readBoundedUtf8Body(request, maxBytes = MAX_CLICK_EVENT_BODY_BYTES) {
  const clHeader = request.headers.get('Content-Length');
  if (clHeader !== null && clHeader.trim() !== '') {
    const declared = Number.parseInt(clHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, error: 'Invalid Payload Size' };
    }
  }
  if (!request.body || typeof request.body.getReader !== 'function') {
    const text = await request.text();
    const byteLen = new TextEncoder().encode(text).byteLength;
    if (byteLen === 0 || byteLen > maxBytes) {
      return { ok: false, error: 'Invalid Payload Size' };
    }
    return { ok: true, text };
  }
  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {}
        return { ok: false, error: 'Invalid Payload Size' };
      }
      chunks.push(chunk);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
  if (totalBytes === 0) {
    return { ok: false, error: 'Invalid Payload Size' };
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }
  return { ok: true, text: new TextDecoder('utf-8', { fatal: false }).decode(merged) };
}

/**
 * 受動ゼロPIIクリック計測エンドポイント（POST /api/click-event）。
 * ブラウザ側の navigator.sendBeacon から送信されたスラッグを許可リスト照合し、KVへ日次集計する。
 * ボットUAによる 403 遮断やリダイレクトは一切行わない。
 */
export async function handleClickEventRequest(request, url, env, ctx, now = null, temporalApi = globalThis.Temporal) {
  const method = (request.method || 'POST').toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...NOINDEX_HEADERS,
        'Access-Control-Allow-Origin': url.origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed', allow: ['POST', 'OPTIONS'] }), {
      status: 405,
      headers: {
        ...NOINDEX_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'POST, OPTIONS',
      },
    });
  }

  let bodyResult;
  try {
    bodyResult = await readBoundedUtf8Body(request, MAX_CLICK_EVENT_BODY_BYTES);
  } catch {
    return new Response(JSON.stringify({ error: 'Bad Request' }), {
      status: 400,
      headers: {
        ...NOINDEX_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  }

  if (!bodyResult.ok) {
    return new Response(JSON.stringify({ error: bodyResult.error }), {
      status: 400,
      headers: {
        ...NOINDEX_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  }
  const rawBody = bodyResult.text;

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ error: 'Malformed JSON' }), {
      status: 400,
      headers: {
        ...NOINDEX_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  }

  const slug = typeof payload?.slug === 'string' ? payload.slug.trim() : '';
  if (!slug || !Object.prototype.hasOwnProperty.call(REDIRECT_MAP, slug)) {
    return new Response(JSON.stringify({ error: 'Unknown slug' }), {
      status: 404,
      headers: {
        ...NOINDEX_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  }

  const eventUrl = new URL(url.toString());
  if (typeof payload?.ref === 'string' && payload.ref.trim()) {
    eventUrl.searchParams.set('ref', payload.ref.trim());
  }
  if (typeof payload?.lang === 'string' && payload.lang.trim()) {
    eventUrl.searchParams.set('lang', payload.lang.trim());
  }

  const clickEvent = buildClickEvent(slug, request, eventUrl, now, temporalApi);
  recordClickEvent(clickEvent, env, ctx);

  return new Response(null, {
    status: 204,
    headers: NOINDEX_HEADERS,
  });
}

/**
 * 廃止済み /go/* ルート。ASP規約順守のため 302 転送・ボット 403 遮断は全面撤廃し、全UAへ 410 Gone を返す。
 */
function handleRetiredGoRequest(request) {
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

  return new Response(method === 'HEAD' ? null : 'Gone: /go/ redirects have been retired.', {
    status: 410,
    headers: {
      ...NOINDEX_HEADERS,
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/feedback-guide' || url.pathname === '/api/feedback-guide/') {
      return handleFeedbackGuideRequest(request);
    }
    if (url.pathname === '/api/click-event' || url.pathname === '/api/click-event/') {
      return handleClickEventRequest(request, url, env, ctx);
    }
    if (url.pathname === '/go' || url.pathname.startsWith('/go/')) {
      return handleRetiredGoRequest(request);
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }
    return new Response('Assets binding unavailable', { status: 500 });
  },
};
