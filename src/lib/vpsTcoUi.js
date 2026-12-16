// VPS vs ローカル Mac mini TCO 計算機のブラウザ側コントローラー（日英共通）
// 各ページの <script> から initTcoCalculator() を呼び出して使う。
import { sanitizeNumber } from './numericInput.js';
import {
  MAC_MODELS,
  USE_CASES,
  VPS_PROVIDERS,
  computeTco,
  cumulativeSeries,
} from './vpsTco.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SHARE_ORIGIN = 'https://siliconbench.kanekiti1125.workers.dev';

/**
 * @param {{prefix:string, currency:'JPY'|'USD', locale:string, t:Record<string, Function|string>, rateMin:number, rateMax:number}} cfg
 */
export function initTcoCalculator(cfg) {
  const { prefix, currency, locale, t } = cfg;
  const $ = (id) => document.getElementById(`${prefix}-${id}`);

  const elMonths = $('months');
  const elHours = $('hours');
  const elRate = $('rate');
  const elMac = $('mac');
  const elPrice = $('price');
  const elVps = $('vps');
  const useRadios = Array.from(document.querySelectorAll(`input[name="${prefix}-use"]`));
  if (!elMonths || !elHours || !elRate || !elMac || !elPrice || !elVps) return;

  // 通貨表記フォーマッタ
  const fmt = (v) =>
    currency === 'USD'
      ? '$' + v.toLocaleString(locale, { minimumFractionDigits: v < 100 ? 2 : 0, maximumFractionDigits: v < 100 ? 2 : 0 })
      : Math.round(v).toLocaleString(locale) + t.yen;

  // グラフ目盛り用（小数点なしの簡潔表記）
  const fmtAxis = (v) =>
    currency === 'USD' ? '$' + Math.round(v).toLocaleString(locale) : Math.round(v).toLocaleString(locale) + t.yen;

  const providerName = (slug) => {
    const p = VPS_PROVIDERS.find((x) => x.slug === slug);
    return currency === 'USD' ? p.nameEn ?? p.name : p.name;
  };

  const getUse = () => (useRadios.find((r) => r.checked) || useRadios[0]).value;

  // 価格欄をユーザーが手で書き換えたかどうか（Mac モデル変更時の自動上書き制御）
  let priceEdited = false;

  function readInput() {
    const months = sanitizeNumber(elMonths.value, { min: 6, max: 36, fallback: 24 });
    const hoursPerDay = sanitizeNumber(elHours.value, { min: 1, max: 24, fallback: 24 });
    const rate = sanitizeNumber(elRate.value, { min: cfg.rateMin, max: cfg.rateMax, fallback: cfg.rateMin });
    const mac = elMac.value;
    const macPrice = sanitizeNumber(elPrice.value, { min: 1, fallback: MAC_MODELS[mac][currency === 'USD' ? 'usd' : 'jpy'] });
    return { months, hoursPerDay, useCase: getUse(), rate, mac, macPrice, currency, vpsSlug: elVps.value };
  }

  function drawChart(input, result) {
    const host = $('chart');
    if (!host) return;
    const series = cumulativeSeries(input.macPrice, result.macPowerMonthly, result.selected.monthly, input.months);
    const W = 640;
    const H = 260;
    const pad = { l: 92, r: 16, t: 16, b: 34 };
    const maxY = Math.max(...series.map((p) => Math.max(p.mac, p.vps))) * 1.08;
    const x = (m) => pad.l + (m / input.months) * (W - pad.l - pad.r);
    const y = (v) => H - pad.b - (v / maxY) * (H - pad.t - pad.b);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t.chartAria);

    const add = (tag, attrs, text) => {
      const el = document.createElementNS(SVG_NS, tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
      if (text) el.textContent = text;
      svg.appendChild(el);
      return el;
    };

    // 横グリッド線と金額目盛り
    for (let i = 0; i <= 4; i += 1) {
      const v = (maxY / 4) * i;
      add('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'tco-grid-line' });
      add('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'tco-axis-label' }, fmtAxis(v));
    }
    // 月目盛り（6ヶ月刻み）
    for (let m = 0; m <= input.months; m += 6) {
      add('text', { x: x(m), y: H - 12, 'text-anchor': 'middle', class: 'tco-axis-label' }, t.monthTick(m));
    }

    // 損益分岐月の縦線
    const be = result.selected.breakEven;
    if (be !== null && be <= input.months) {
      add('line', { x1: x(be), x2: x(be), y1: pad.t, y2: H - pad.b, class: 'tco-be-line' });
      add('text', { x: x(be) + 6, y: pad.t + 12, class: 'tco-be-label' }, t.beTick(be));
    }

    const path = (key) =>
      series.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.month).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
    add('path', { d: path('vps'), class: 'tco-line-vps' });
    add('path', { d: path('mac'), class: 'tco-line-mac' });

    host.replaceChildren(svg);
    const legendVps = $('legend-vps');
    if (legendVps) legendVps.textContent = providerName(result.selected.slug);
  }

  function update() {
    const input = readInput();
    const r = computeTco(input);
    const sel = r.selected;
    const selName = providerName(sel.slug);
    const macLabel = MAC_MODELS[input.mac][currency === 'USD' ? 'labelEn' : 'labelJa'];

    $('months-out').textContent = t.monthsOut(input.months);
    $('hours-out').textContent = t.hoursOut(input.hoursPerDay);

    // 判定バナー
    const box = $('verdict-box');
    const title = $('verdict-title');
    const detail = $('verdict-detail');
    if (r.verdict === 'vps') {
      box.className = 'callout callout-info';
      title.textContent = t.verdictVpsTitle(selName, input.months);
      detail.textContent = t.verdictVpsDetail(fmt(-sel.diff), sel.breakEven, fmt(r.cheapest.total), providerName(r.cheapest.slug));
    } else {
      box.className = 'callout callout-success';
      title.textContent = t.verdictMacTitle(input.months);
      detail.textContent = t.verdictMacDetail(fmt(sel.diff), sel.breakEven, selName);
    }

    // KPI カード
    $('kpi-mac-total').textContent = fmt(r.macTotal);
    $('kpi-mac-note').textContent = t.macNote(fmt(input.macPrice), fmt(r.macPowerMonthly));
    $('kpi-vps-total').textContent = fmt(sel.total);
    $('kpi-vps-note').textContent = t.vpsNote(selName, fmt(sel.monthly), r.tier.toUpperCase());
    $('kpi-breakeven').textContent = sel.breakEven === null ? t.never : t.beValue(sel.breakEven);
    $('kpi-breakeven-note').textContent =
      sel.breakEven === null ? t.beNeverNote : sel.breakEven <= input.months ? t.beInside : t.beOutside(input.months);
    $('kpi-power').textContent = fmt(r.macPowerMonthly) + t.perMonth;
    $('kpi-power-note').textContent = t.powerNote(r.kwh.toFixed(1), USE_CASES[input.useCase].loadW);

    // 5社比較テーブルとカード
    r.providers.forEach((p) => {
      const set = (suffix, text) => {
        const el = $(`row-${p.slug}-${suffix}`);
        if (el) el.textContent = text;
      };
      set('monthly', fmt(p.monthly) + t.perMonth);
      set('total', fmt(p.total));
      set('be', p.breakEven === null ? t.never : t.beValue(p.breakEven));
      set('verdict', p.vpsCheaper ? t.rowVps : t.rowMac);
      const row = $(`row-${p.slug}`);
      if (row) row.className = p.slug === sel.slug ? 'highlight-row' : '';
      const card = $(`card-${p.slug}`);
      if (card) card.className = p.vpsCheaper ? 'vps-card is-best' : 'vps-card';
      const cardPrice = $(`card-${p.slug}-price`);
      if (cardPrice) cardPrice.textContent = t.cardPrice(fmt(p.monthly), r.tier.toUpperCase(), fmt(p.total), input.months);
    });

    // VPS / Mac 案内文
    const vpsWinners = r.providers.filter((p) => p.vpsCheaper).length;
    const guideTitle = $('guide-title');
    const guideText = $('guide-text');
    if (guideTitle && guideText) {
      if (vpsWinners > 0) {
        guideTitle.textContent = t.guideVpsTitle(vpsWinners);
        guideText.textContent = t.guideVpsText(input.months);
      } else {
        guideTitle.textContent = t.guideMacTitle;
        guideText.textContent = t.guideMacText(macLabel);
      }
    }

    drawChart(input, r);

    // 共有 URL と Markdown 引用スニペット
    const u = new URL(window.location.pathname, SHARE_ORIGIN);
    u.searchParams.set('m', String(input.months));
    u.searchParams.set('h', String(input.hoursPerDay));
    u.searchParams.set('u', input.useCase);
    u.searchParams.set('r', String(input.rate));
    u.searchParams.set('mac', input.mac);
    u.searchParams.set('p', String(input.macPrice));
    u.searchParams.set('v', sel.slug);
    const shareUrl = u.toString();
    $('share-url').value = shareUrl;
    $('share-md').value = t
      .markdown({
        months: input.months,
        hours: input.hoursPerDay,
        use: USE_CASES[input.useCase][currency === 'USD' ? 'labelEn' : 'labelJa'],
        macLabel,
        macTotal: fmt(r.macTotal),
        vpsName: selName,
        vpsTotal: fmt(sel.total),
        breakEven: sel.breakEven === null ? t.never : t.beValue(sel.breakEven),
        verdict: title.textContent,
        url: shareUrl,
      })
      .join('\n');
    try {
      const qs = '?' + u.searchParams.toString();
      if (window.location.search !== qs) window.history.replaceState(null, '', window.location.pathname + qs);
    } catch (_) {
      /* 履歴 API が使えない環境では無視 */
    }
  }

  // クエリパラメータから設定を復元
  (function restore() {
    const q = new URLSearchParams(window.location.search);
    const num = (k, lo, hi) => {
      const v = Number(q.get(k));
      return q.has(k) && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
    };
    const m = num('m', 6, 36);
    if (m !== null) elMonths.value = String(Math.round(m));
    const h = num('h', 1, 24);
    if (h !== null) elHours.value = String(Math.round(h));
    const u = q.get('u');
    if (u && USE_CASES[u]) useRadios.forEach((r) => (r.checked = r.value === u));
    const rate = num('r', cfg.rateMin, cfg.rateMax);
    if (rate !== null) elRate.value = String(rate);
    const mac = q.get('mac');
    if (mac && MAC_MODELS[mac]) elMac.value = mac;
    const p = num('p', 1, 10000000);
    if (p !== null) {
      elPrice.value = String(Math.round(p));
      priceEdited = true;
    }
    const v = q.get('v');
    if (v && VPS_PROVIDERS.some((x) => x.slug === v)) elVps.value = v;
  })();

  function copyValue(el, msg) {
    const status = $('copy-status');
    const done = () => {
      if (status) status.textContent = msg;
    };
    const fallback = () => {
      el.select();
      document.execCommand('copy');
      done();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(el.value).then(done, fallback);
    } else {
      fallback();
    }
  }

  $('copy-url').addEventListener('click', () => copyValue($('share-url'), t.copiedUrl));
  $('copy-md').addEventListener('click', () => copyValue($('share-md'), t.copiedMd));

  elPrice.addEventListener('input', () => {
    priceEdited = true;
  });
  elMac.addEventListener('change', () => {
    // 価格を手入力していない場合のみ、選択モデルの参考価格へ追従させる
    if (!priceEdited) elPrice.value = String(MAC_MODELS[elMac.value][currency === 'USD' ? 'usd' : 'jpy']);
  });
  useRadios.forEach((r) => r.addEventListener('change', () => {
    // 用途に合わせて 1日の稼働時間の初期値を寄せる（常駐系は24h、LLMは8h）
    elHours.value = r.value === 'llm' ? '8' : '24';
    update();
  }));
  [elMonths, elHours, elRate, elMac, elPrice, elVps].forEach((el) => {
    el.addEventListener('input', update);
    el.addEventListener('change', update);
  });
  update();
}
