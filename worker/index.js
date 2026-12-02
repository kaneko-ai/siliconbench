// Cloudflare Workers エッジルーター：/go/<slug> ボット防御リダイレクト＋静的アセット配信
import { REDIRECT_MAP } from './redirects.js';

const SLUG_RE = /^\/go\/([a-z0-9-]+)\/?$/;

// クローラー・スクレイパー・CLI・ヘッドレスブラウザをエッジで遮断するパターン
const BOT_UA_RE =
  /bot|crawler|spider|scrapy|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|headlesschrome|puppeteer|playwright|selenium|gptbot|claudebot|anthropic-ai|bytespider|ccbot|amazonbot|petalbot|semrush|ahrefs|mj12bot|dotbot|facebookexternalhit|bingpreview|yandex|baidu/i;

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

function handleGoRequest(request, url) {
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
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/go' || url.pathname.startsWith('/go/')) {
      return handleGoRequest(request, url);
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }
    return new Response('Assets binding unavailable', { status: 500 });
  },
};
