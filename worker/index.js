// Cloudflare Workers エッジルーター：/go/<slug> ボット防御リダイレクト＋ゼロPIIクリック計測＋静的アセット配信
import { REDIRECT_MAP } from './redirects.js';

const SLUG_RE = /^\/go\/([a-z0-9-]+)\/?$/;
const SAFE_PATH_RE = /^\/[a-zA-Z0-9/_-]{0,119}$/;
const CLICK_KV_TTL_SECONDS = 60 * 60 * 24 * 90; // 90日間保持（無料枠KV容量節約）

// クローラー・スクレイパー・CLI・ヘッドレスブラウザをエッジで遮断するパターン
const BOT_UA_RE =
  /bot|crawler|spider|scrapy|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|headlesschrome|puppeteer|playwright|selenium|gptbot|claudebot|anthropic-ai|bytespider|ccbot|amazonbot|petalbot|semrush|ahrefs|mj12bot|dotbot|facebookexternalhit|bingpreview|yandex|baidu/i;

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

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
export function buildClickEvent(slug, request, url, now = new Date()) {
  const iso = now.toISOString();
  const ref = sanitizeRefPath(request, url);
  const lang = detectLang(url, ref);
  return {
    type: 'sb_click',
    v: 1,
    ts: iso,
    date: iso.slice(0, 10),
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
    if (url.pathname === '/go' || url.pathname.startsWith('/go/')) {
      return handleGoRequest(request, url, env, ctx);
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }
    return new Response('Assets binding unavailable', { status: 500 });
  },
};
