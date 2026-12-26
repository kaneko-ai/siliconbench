/**
 * SiliconBench 向け軽量行動テレメトリ＆本番ホスト限定 GA4/Clarity ローダー。
 *
 * 設計制約:
 * - 外部 CDN 依存ゼロ・gzip 圧縮後 2KB 未満を維持する。
 * - A8.net / もしもアフィリエイトの <a> / a8mat / 1x1 <img> は一切改変せず、外側 [data-cta-zone] のクリック委譲のみで計測する。
 * - 計算機への入力数値やクエリ文字列・URLフラグメントは外部送信しない。
 * - 本番ホスト名（siliconbench.kanekiti1125.workers.dev）一致時のみ外部タグを読み込み、ローカル検証時の外部通信・エラーを防ぐ。
 */

export const DEFAULT_GA4_ID = 'G-CFVEXTXQFZ';
export const PROD_HOSTNAME = 'siliconbench.kanekiti1125.workers.dev';
const GA4_ID_RE = /^G-[A-Z0-9]{4,20}$/;
const CLARITY_ID_RE = /^[A-Za-z0-9]{6,24}$/;
const DISABLED_TOKENS = new Set(['off', 'false', '0', 'none', 'null', 'undefined', 'disabled']);

/**
 * ビルド時の GA4 測定 ID を解決する。
 * - PUBLIC_GA_ID が未定義の標準ビルドでは本番 ID (G-CFVEXTXQFZ) を返す。
 * - 明示的に空文字・無効値・"off" が渡された場合は安全側で空文字を返す。
 */
export function resolveGa4Id(rawEnvValue) {
  if (rawEnvValue === undefined || rawEnvValue === null) {
    return DEFAULT_GA4_ID;
  }
  const trimmed = String(rawEnvValue).trim();
  if (!trimmed || trimmed.toLowerCase() === 'off') {
    return '';
  }
  return GA4_ID_RE.test(trimmed) ? trimmed : '';
}

/**
 * ビルド時の Microsoft Clarity プロジェクト ID を解決する。
 * - PUBLIC_CLARITY_ID が未設定・空文字・無効値・無効化トークンの場合は必ず空文字を返しタグを出力しない。
 */
export function resolveClarityId(rawEnvValue) {
  if (rawEnvValue === undefined || rawEnvValue === null) {
    return '';
  }
  const trimmed = String(rawEnvValue).trim();
  if (!trimmed || DISABLED_TOKENS.has(trimmed.toLowerCase())) {
    return '';
  }
  return CLARITY_ID_RE.test(trimmed) ? trimmed : '';
}

/**
 * ブラウザ内で実行される軽量インラインテレメトリ IIFE 文字列を生成する。
 *
 * 計測イベント:
 * 1. section_dwell: IntersectionObserver による主要セクション滞在秒数（visibilitychange / pagehide 送信）
 * 2. sim_start / sim_complete: 計算機操作開始・結果到達ファネル（入力数値は非送信）
 * 3. outbound_affiliate_click: 外側 [data-cta-zone] 委譲による外部提携リンククリック
 * 4. scroll_depth: 25 / 50 / 75 / 90% スクロール到達マイルストーン
 */
const _telemetryCache = new Map();

export function buildTelemetryInlineScript(options = {}) {
  const ga4Id = GA4_ID_RE.test(String(options.ga4Id ?? '').trim())
    ? String(options.ga4Id).trim()
    : '';
  const clarityId = resolveClarityId(options.clarityProjectId);
  const prodHost = String(options.prodHostname ?? PROD_HOSTNAME).trim().toLowerCase();
  const cacheKey = `${ga4Id}|${clarityId}|${prodHost}`;
  const cached = _telemetryCache.get(cacheKey);
  if (cached !== undefined) return cached;

  // 正規表現検証済みの測定 ID を完全 URL リテラルとして埋め込み、生 HTML での GA4 検出と本番発火を両立する
  const ga4Url = ga4Id ? `https://www.googletagmanager.com/gtag/js?id=${ga4Id}` : '';
  const ga4Loader = ga4Id
    ? `if(isProd){win.dataLayer=win.dataLayer||[];win.gtag=win.gtag||function(){win.dataLayer.push(arguments);};var gs=doc.createElement('script');gs.async=1;gs.src=${JSON.stringify(ga4Url)};doc.head.appendChild(gs);win.gtag('js',new Date());win.gtag('config',${JSON.stringify(ga4Id)},{page_location:win.location.origin+win.location.pathname,page_referrer:(doc.referrer||'').split(/[?#]/)[0]});}`
    : '';

  const clarityUrl = clarityId ? `https://www.clarity.ms/tag/${clarityId}` : '';
  const clarityLoader = clarityId
    ? `if(isProd){var m=function(r){var ns=r.querySelectorAll('input,textarea,select,[contenteditable]');for(var i=0;i<ns.length;i++)ns[i].setAttribute('data-clarity-mask','true');};if(doc.readyState==='loading'){doc.addEventListener('DOMContentLoaded',function(){m(doc);});}else{m(doc);}doc.addEventListener('focusin',function(e){if(e.target&&e.target.setAttribute&&/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))e.target.setAttribute('data-clarity-mask','true');},true);win.clarity=win.clarity||function(){(win.clarity.q=win.clarity.q||[]).push(arguments);};var cs=doc.createElement('script');cs.async=1;cs.src=${JSON.stringify(clarityUrl)};doc.head.appendChild(cs);}`
    : '';

  const scriptOut = [
    '(function(){',
    'var win=window,doc=document;',
    `var isProd=win.location&&String(win.location.hostname||'').toLowerCase()===${JSON.stringify(prodHost)};`,
    ga4Loader,
    clarityLoader,
    'var canSend=isProd||win.__enableBehavioralTelemetry===true;',
    "var send=function(name,params){if(!canSend||typeof win.gtag!=='function')return;var p=params||{};p.page_path=win.location.pathname||'/';p.transport_type='beacon';win.gtag('event',name,p);};",
    // 1. セクション滞在秒数
    'var dwell={},enter={},now=function(){return Date.now();};',
    'var flush=function(){var t=now();for(var k in enter){if(enter[k]){dwell[k]=(dwell[k]||0)+(t-enter[k]);enter[k]=0;}}for(var s in dwell){var sec=Math.round(dwell[s]/1000);if(sec>=1){send("section_dwell",{section_id:s,dwell_seconds:sec});dwell[s]=0;}}};',
    'var bindObs=function(){if(typeof IntersectionObserver!=="function")return;var defs=[["hero","[data-telemetry-section=hero],.fv-verdict-card,.hero,article>h1"],["simulator","[data-telemetry-section=simulator],.fv-controls,.calc-grid"],["comparison_table","[data-telemetry-section=comparison_table],.cro-table-wrap,.table-wrap"],["faq","[data-telemetry-section=faq],.cro-faq,.faq-item"],["cta_zone","[data-cta-zone],.cro-cta-wrap,.affiliate-box,.compact-cta,.early-summary-cta"]];var io=new IntersectionObserver(function(es){var t=now();for(var i=0;i<es.length;i++){var id=es[i].target.getAttribute("data-sb-sec");if(!id)continue;if(es[i].isIntersecting){if(!enter[id])enter[id]=t;}else if(enter[id]){dwell[id]=(dwell[id]||0)+(t-enter[id]);enter[id]=0;}}},{threshold:0.25});for(var d=0;d<defs.length;d++){var el=doc.querySelector(defs[d][1]);if(el&&!el.getAttribute("data-sb-sec")){el.setAttribute("data-sb-sec",defs[d][0]);io.observe(el);}}};',
    'doc.addEventListener("visibilitychange",function(){if(doc.visibilityState==="hidden")flush();});',
    'win.addEventListener("pagehide",flush);',
    // 2. シミュレーター開始・完了ファネル（入力数値は非送信）
    'var simStarted=false,simTimer=0,simSel="[data-telemetry-section=simulator],.fv-controls,.calc-grid,.tool-section";',
    'var handleSim=function(ev){var t=ev.target;if(!t||!t.closest)return;var box=t.closest(simSel);if(!box)return;if(!simStarted){simStarted=true;send("sim_start",{});}clearTimeout(simTimer);simTimer=setTimeout(function(){var res=doc.querySelector("[data-calc-result],#calc-verdict-title,[id$=\\"-result-heading\\"],.kpi-grid,.cro-gauge");if(res)send("sim_complete",{});},250);};',
    'doc.addEventListener("input",handleSim,true);',
    'doc.addEventListener("change",handleSim,true);',
    'doc.addEventListener("click",function(ev){var t=ev.target;if(t&&t.closest&&t.closest(".fv-presets button,.share-actions button,[data-sim-preset]"))handleSim(ev);},true);',
    // 3. 外側 [data-cta-zone] 委譲による外部提携リンククリック計測（A8/もしもタグ完全無改変）
    'doc.addEventListener("click",function(ev){var t=ev.target;if(!t||!t.closest)return;var z=t.closest("[data-cta-zone]");if(!z)return;var a=t.closest("a[href]");if(!a)return;var href=a.getAttribute("href")||"";if(!/^https?:\\/\\//i.test(href))return;var vendor=a.getAttribute("data-sb-slug")||"";if(!vendor){try{vendor=new URL(href,win.location.origin).hostname;}catch(_e){vendor="outbound";}}send("outbound_affiliate_click",{cta_zone:z.getAttribute("data-cta-zone")||"cta",target_vendor:vendor});});',
    // 4. スクロール到達率マイルストーン（25 / 50 / 75 / 90%）
    'var marks=[25,50,75,90],sentM={},raf=0;',
    'var handleScroll=function(){if(raf)return;raf=requestAnimationFrame(function(){raf=0;if(win.scrollY<=0)return;var h=Math.max(1,doc.documentElement.scrollHeight);var pct=((win.scrollY+win.innerHeight)/h)*100;for(var i=0;i<marks.length;i++){var m=marks[i];if(pct>=m&&!sentM[m]){sentM[m]=1;send("scroll_depth",{percent_scrolled:m});}}});};',
    'win.addEventListener("scroll",handleScroll,{passive:true});',
    'if(doc.readyState==="loading"){doc.addEventListener("DOMContentLoaded",bindObs);}else{bindObs();}',
    '})();',
  ].join('');
  // Return cached string on subsequent identical calls during static build
  const result = scriptOut;
  _telemetryCache.set(cacheKey, result);
  return result;
}
