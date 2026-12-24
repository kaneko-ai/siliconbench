/**
 * API 課金 vs Mac mini 月額損益分岐点計算機の UI・SVG・URL 共有コントローラ（日英共通）。
 */
import { sanitizeNumber } from './numericInput.js';
import {
  API_PRESETS,
  API_TIERS,
  computeApiVsMac,
  parseApiVsMacParams,
  serializeApiVsMacParams,
} from './apiVsMac.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

export function fmtApiMoney(val, currency) {
  if (currency === 'USD') {
    const abs = Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return val < 0 ? `-$${abs}` : `$${abs}`;
  }
  const abs = Math.round(Math.abs(val)).toLocaleString('ja-JP');
  return val < 0 ? `-¥${abs}` : `¥${abs}`;
}

function copyText(text, statusEl, okMessage, failMessage) {
  const done = (ok) => {
    if (statusEl) statusEl.textContent = ok ? okMessage : failMessage;
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(
      () => done(true),
      () => fallback(),
    );
    return;
  }
  fallback();

  function fallback() {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      done(ok);
    } catch {
      done(false);
    }
  }
}

export function initApiVsMacCalculator(cfg) {
  const { prefix, lang, currency, pageUrl } = cfg;
  const isEn = lang === 'en';
  const byId = (suffix) => document.getElementById(`${prefix}-${suffix}`);

  const elTier = byId('tier');
  const elInPrice = byId('in-price');
  const elOutPrice = byId('out-price');
  const elInM = byId('in-m');
  const elOutM = byId('out-m');
  const elCache = byId('cache');
  const elCacheOut = byId('cache-val');
  const elOffload = byId('offload');
  const elOffloadOut = byId('offload-val');
  const elMac = byId('mac');
  const elHours = byId('hours');
  const elHoursOut = byId('hours-val');
  const elMonths = byId('months');
  const elMonthsOut = byId('months-val');
  const elRate = byId('rate');

  const kpiCloud = byId('kpi-cloud');
  const kpiCloudSub = byId('kpi-cloud-sub');
  const kpiHybrid = byId('kpi-hybrid');
  const kpiHybridSub = byId('kpi-hybrid-sub');
  const kpiBe = byId('kpi-be');
  const kpiBeSub = byId('kpi-be-sub');
  const kpiDiff = byId('kpi-diff');
  const kpiDiffSub = byId('kpi-diff-sub');

  const verdictBox = byId('verdict-box');
  const verdictTitle = byId('verdict-title');
  const verdictBody = byId('verdict-body');
  const ctaTriage = byId('cta-triage');
  const ctaTriageTitle = byId('cta-triage-title');
  const ctaTriageBody = byId('cta-triage-body');
  const elChart = byId('chart');
  const elTableBody = byId('tier-table-body');

  const elShareUrl = byId('share-url');
  const elCopyUrl = byId('copy-url');
  const elShareMd = byId('share-md');
  const elCopyMd = byId('copy-md');
  const elCopyStatus = byId('copy-status');
  const presetBtns = Array.from(document.querySelectorAll(`[data-${prefix}-preset]`));

  if (!elTier || !elInM || !elOutM || !elMac) return;

  function applyParsed(parsed) {
    elTier.value = parsed.tierId;
    if (elInPrice) elInPrice.value = String(parsed.inputUsdPer1M);
    if (elOutPrice) elOutPrice.value = String(parsed.outputUsdPer1M);
    elInM.value = String(parsed.inputMPerMonth);
    elOutM.value = String(parsed.outputMPerMonth);
    if (elCache) elCache.value = String(parsed.cacheHitPct);
    if (elOffload) elOffload.value = String(parsed.offloadPct);
    elMac.value = parsed.macId;
    if (elHours) elHours.value = String(parsed.hoursPerDay);
    if (elMonths) elMonths.value = String(parsed.months);
    if (elRate) elRate.value = String(parsed.rate);
  }

  function readInput() {
    return {
      tierId: elTier.value,
      inputUsdPer1M: elInPrice ? sanitizeNumber(elInPrice.value, { min: 0, max: 200, fallback: 3.0 }) : 3.0,
      outputUsdPer1M: elOutPrice ? sanitizeNumber(elOutPrice.value, { min: 0, max: 500, fallback: 15.0 }) : 15.0,
      inputMPerMonth: sanitizeNumber(elInM.value, { min: 0, max: 2000, fallback: 0 }),
      outputMPerMonth: sanitizeNumber(elOutM.value, { min: 0, max: 500, fallback: 0 }),
      cacheHitPct: elCache ? sanitizeNumber(elCache.value, { min: 0, max: 100, fallback: 40 }) : 40,
      offloadPct: elOffload ? sanitizeNumber(elOffload.value, { min: 0, max: 100, fallback: 70 }) : 70,
      macId: elMac.value,
      hoursPerDay: elHours ? sanitizeNumber(elHours.value, { min: 0, max: 24, fallback: 6 }) : 6,
      months: elMonths ? sanitizeNumber(elMonths.value, { min: 1, max: 120, fallback: 24 }) : 24,
      rate: elRate ? sanitizeNumber(elRate.value, { min: 0, max: 120, fallback: isEn ? 0.17 : 31 }) : (isEn ? 0.17 : 31),
      currency,
    };
  }

  function renderChart(res) {
    if (!elChart) return;
    while (elChart.firstChild) elChart.removeChild(elChart.firstChild);

    const w = 360;
    const h = 236;
    const maxY = Math.max(1, ...res.series.map((p) => Math.max(p.cloudCum, p.hybridCum))) * 1.1;
    const fmtTick = (val) =>
      currency === 'USD'
        ? `$${Math.round(val).toLocaleString('en-US')}`
        : `¥${Math.round(val).toLocaleString('ja-JP')}`;
    let estTopW = 4;
    for (const ch of fmtTick(maxY)) estTopW += ch.charCodeAt(0) > 127 ? 13.8 : 8.2;
    const padL = Math.max(86, Math.min(116, Math.ceil(estTopW + 12)));
    const padR = 14;
    const padT = 22;
    const padB = 32;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const months = res.input.months;
    const xOf = (m) => padL + (m / Math.max(1, months)) * innerW;
    const yOf = (v) => padT + innerH - (v / maxY) * innerH;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${w} ${h}`,
      width: w,
      height: h,
      role: 'img',
      'aria-label': isEn
        ? 'Cumulative cost comparison between Cloud API only and Mac mini hybrid'
        : 'クラウド API 単独と Mac mini ハイブリッドの累積コスト推移グラフ',
    });

    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: '#ffffff' }));

    for (let i = 0; i <= 4; i += 1) {
      const val = (maxY * i) / 4;
      const y = yOf(val);
      svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: w - padR, y2: y, class: 'tco-grid-line' }));
      svg.appendChild(
        svgEl('text', { x: padL - 6, y: y + 5, 'text-anchor': 'end', class: 'tco-axis-label' }, fmtTick(val)),
      );
    }

    const tickStep = months <= 12 ? 4 : months <= 24 ? 8 : months <= 48 ? 12 : months <= 96 ? 24 : 30;
    const ticks = [];
    for (let m = 0; m <= months; m += tickStep) ticks.push(m);
    if (ticks[ticks.length - 1] !== months) {
      if (months - ticks[ticks.length - 1] < tickStep * 0.5) ticks.pop();
      ticks.push(months);
    }
    ticks.forEach((m, idx) => {
      const isLast = idx === ticks.length - 1;
      const anchor = idx === 0 ? 'start' : isLast ? 'end' : 'middle';
      const tx = isLast ? Math.min(w - 6, xOf(m)) : xOf(m);
      svg.appendChild(
        svgEl(
          'text',
          { x: tx, y: h - 8, 'text-anchor': anchor, class: 'tco-axis-label' },
          isEn ? `${m}mo` : `${m}ヶ月`,
        ),
      );
    });

    const hybridPts = res.series.map((p) => `${xOf(p.month).toFixed(1)},${yOf(p.hybridCum).toFixed(1)}`).join(' ');
    const cloudPts = res.series.map((p) => `${xOf(p.month).toFixed(1)},${yOf(p.cloudCum).toFixed(1)}`).join(' ');
    svg.appendChild(svgEl('polyline', { points: hybridPts, class: 'tco-line-mac' }));
    svg.appendChild(svgEl('polyline', { points: cloudPts, class: 'tco-line-vps' }));

    if (res.breakEvenMonth !== null && res.breakEvenMonth <= months) {
      const bx = xOf(res.breakEvenMonth);
      const isRightEdge = bx > 205;
      svg.appendChild(svgEl('line', { x1: bx, y1: padT, x2: bx, y2: h - padB, class: 'tco-be-line' }));
      svg.appendChild(
        svgEl(
          'text',
          {
            x: isRightEdge ? bx - 6 : bx + 6,
            y: padT + 13,
            'text-anchor': isRightEdge ? 'end' : 'start',
            class: 'tco-be-label',
          },
          isEn ? `Payback: mo ${res.breakEvenMonth}` : `分岐: ${res.breakEvenMonth}ヶ月`,
        ),
      );
    }

    elChart.appendChild(svg);
  }

  function renderTable(res) {
    if (!elTableBody) return;
    while (elTableBody.firstChild) elTableBody.removeChild(elTableBody.firstChild);

    for (const row of res.tierMatrix) {
      const tr = document.createElement('tr');
      if (row.tierId === res.input.tierId) tr.className = 'highlight-row';
      const cols = [
        isEn ? row.labelEn : row.labelJa,
        fmtApiMoney(row.cloudMonthly, currency),
        fmtApiMoney(row.hybridMonthly, currency),
        fmtApiMoney(row.monthlySavings, currency),
        row.breakEvenMonth === null
          ? (isEn ? 'Never' : '回収不可')
          : (isEn ? `Month ${row.breakEvenMonth}` : `${row.breakEvenMonth}ヶ月目`),
        fmtApiMoney(row.netHorizon, currency),
      ];
      cols.forEach((txt, idx) => {
        const td = document.createElement('td');
        if (idx >= 1) td.className = 'num';
        td.textContent = txt;
        tr.appendChild(td);
      });
      elTableBody.appendChild(tr);
    }
  }

  function render() {
    const res = computeApiVsMac(readInput(), currency);
    if (elCacheOut) elCacheOut.textContent = `${res.input.cacheHitPct}%`;
    if (elOffloadOut) elOffloadOut.textContent = `${res.input.offloadPct}%`;
    if (elHoursOut) elHoursOut.textContent = isEn ? `${res.input.hoursPerDay} h/day` : `${res.input.hoursPerDay} 時間/日`;
    if (elMonthsOut) elMonthsOut.textContent = isEn ? `${res.input.months} mo` : `${res.input.months} ヶ月`;

    if (kpiCloud) kpiCloud.textContent = `${fmtApiMoney(res.cloudMonthly, currency)}/${isEn ? 'mo' : '月'}`;
    if (kpiCloudSub) {
      kpiCloudSub.textContent = isEn
        ? `${res.input.inputMPerMonth}M in / ${res.input.outputMPerMonth}M out (${res.input.cacheHitPct}% cache hit)`
        : `月間 In ${res.input.inputMPerMonth}M / Out ${res.input.outputMPerMonth}M（キャッシュ ${res.input.cacheHitPct}%）`;
    }
    if (kpiHybrid) kpiHybrid.textContent = `${fmtApiMoney(res.hybridMonthly, currency)}/${isEn ? 'mo' : '月'}`;
    if (kpiHybridSub) {
      kpiHybridSub.textContent = isEn
        ? `Residual API ${fmtApiMoney(res.residualApiMonthly, currency)} + Power ${fmtApiMoney(res.macPowerMonthly, currency)} (${res.macMonthlyKwh} kWh)`
        : `残クラウドAPI ${fmtApiMoney(res.residualApiMonthly, currency)} + 電気代 ${fmtApiMoney(res.macPowerMonthly, currency)}（${res.macMonthlyKwh} kWh）`;
    }
    if (kpiBe) {
      kpiBe.textContent =
        res.breakEvenMonth === null
          ? (isEn ? 'No Payback' : '回収不可')
          : (isEn ? `Month ${res.breakEvenMonth}` : `${res.breakEvenMonth} ヶ月目`);
    }
    if (kpiBeSub) {
      if (res.monthlySavings > 0) {
        kpiBeSub.textContent = isEn
          ? `Mac baseline ${fmtApiMoney(res.macHardwareCost, currency)} vs save ${fmtApiMoney(res.monthlySavings, currency)}/mo`
          : `本体参考 ${fmtApiMoney(res.macHardwareCost, currency)} ÷ 月間節約 ${fmtApiMoney(res.monthlySavings, currency)}`;
      } else {
        kpiBeSub.textContent = isEn
          ? 'No positive monthly savings under current usage'
          : '現状条件では月額差額が出ないため回収不可';
      }
    }
    if (kpiDiff) {
      kpiDiff.textContent = fmtApiMoney(res.horizonNetSavings, currency);
    }
    if (kpiDiffSub) {
      kpiDiffSub.textContent = isEn
        ? `${res.input.months}-month net savings (Cloud ${fmtApiMoney(res.horizonCloudTotal, currency)} vs Hybrid ${fmtApiMoney(res.horizonHybridTotal, currency)})`
        : `${res.input.months}ヶ月累計差額（Cloud ${fmtApiMoney(res.horizonCloudTotal, currency)} vs Hybrid ${fmtApiMoney(res.horizonHybridTotal, currency)}）`;
    }

    if (verdictBox) {
      verdictBox.className = res.macWinsWithinHorizon ? 'callout callout-success' : 'callout callout-info';
    }
    if (verdictTitle) {
      verdictTitle.textContent = res.macWinsWithinHorizon
        ? (isEn
            ? `Hybrid Local Mac wins in ${res.breakEvenMonth} months (+${fmtApiMoney(res.horizonNetSavings, currency)} net)`
            : `${res.breakEvenMonth}ヶ月目で Mac mini 本体を回収（期間累計 ${fmtApiMoney(res.horizonNetSavings, currency)} 得）`)
        : (isEn
            ? 'Cloud API remains cheaper within this timeframe'
            : `この期間・単価ではクラウド API 継続の方が低コスト`);
    }
    if (verdictBody) {
      const measuredLineJa =
        res.mac.measured
          ? '当ラボの M4 16GB 実測（Metal上限 12.42 GiB・27B Q2_0 16.21 tok/s）を踏まえると、7B〜14B 帯（容量試算参考）も収まりやすい範囲です。難解タスクだけ残クラウド API に残すハイブリッド運用が堅実です。'
          : `${res.mac.shortName} は当ラボ未実測の参考構成（Metal上限目安約 ${res.mac.metalLimitGiB} GiB）です。`;
      const measuredLineEn =
        res.mac.measured
          ? 'On our measured 16GB M4 baseline (12.42 GiB Metal limit, 16.21 tok/s on 27B Q2_0), 7B–14B models (estimated fit) and 27B Q2_0 handle routine offload while hard tasks stay on Cloud API.'
          : `${res.mac.shortName} pricing and headroom (~${res.mac.metalLimitGiB} GiB limit) are unmeasured reference estimates.`;

      verdictBody.textContent = res.macWinsWithinHorizon
        ? (isEn
            ? `Offloading ${res.input.offloadPct}% of tokens to ${res.mac.shortName} saves ${fmtApiMoney(res.monthlySavings, currency)}/month. ${measuredLineEn}`
            : `${res.input.offloadPct}% の処理を ${res.mac.shortName} に逃がすことで毎月 ${fmtApiMoney(res.monthlySavings, currency)} 削減できます。${measuredLineJa}`)
        : (isEn
            ? `At current token volume or API tier, payback takes longer than ${res.input.months} months (${res.breakEvenMonth === null ? 'no net monthly savings' : `month ${res.breakEvenMonth}`}). Keep lightweight Cloud API usage or consider a 2GB VPS for 24/7 jobs.`
            : `現在の利用トークン量・API単価では ${res.input.months}ヶ月以内に本体代を回収できません（${res.breakEvenMonth === null ? '月間純節約がプラスにならない' : `回収目安 ${res.breakEvenMonth}ヶ月目`}）。API のまま運用するか、常駐用途中心なら 2GB 帯 VPS との併用をご検討ください。`);
    }

    if (ctaTriage) {
      ctaTriage.className = res.macWinsWithinHorizon ? 'callout callout-success' : 'callout callout-info';
    }
    if (ctaTriageTitle && ctaTriageBody) {
      if (res.macWinsWithinHorizon) {
        ctaTriageTitle.textContent = isEn
          ? `Recommended Next Step: Local ${res.mac.shortName} Build`
          : `判定に合う推奨ルート：自宅 ${res.mac.shortName} ハイブリッド構築`;
        ctaTriageBody.textContent = res.mac.measured
          ? (isEn
              ? 'Your workload pays back the hardware within the horizon. Start with the benchmarked M4 16GB generation and monitor real outlet draw.'
              : '選択期間内に本体代を回収できます。まず実測同世代 M4 (16GB) とワット計測プラグから始めるのが最小リスクです。')
          : (isEn
              ? `Note: ${res.mac.shortName} is unmeasured on our bench—compare refurbished/new M4 tiers below carefully.`
              : `ご注意：選択中の ${res.mac.shortName} の価格・稼働域は当ラボ未実測の参考値です。整備済み・新品ラインナップを比較してください。`);
      } else {
        ctaTriageTitle.textContent = isEn
          ? 'Recommended Next Step: Stay Lightweight (Cloud API + Optional 2GB VPS)'
          : '判定に合う推奨ルート：クラウド API 継続 ＋ 軽量 2GB VPS 分離';
        ctaTriageBody.textContent = isEn
          ? 'Hardware capex does not pay back yet—keep API tokens lean and use a low-cost 2GB VPS if you need 24/7 webhooks or bots.'
          : '現トークン量では Mac 購入の回収に時間がかかるため、API 利用を維持しつつ 24時間常駐 Bot だけ下の 2GB 帯 VPS へ置く構成が合理的です。';
      }
    }

    renderChart(res);
    renderTable(res);

    const qs = serializeApiVsMacParams(res.input, currency);
    const fullUrl = `${pageUrl}?${qs}`;
    if (elShareUrl) elShareUrl.value = fullUrl;
    if (elShareMd) {
      const beLabelEn = res.breakEvenMonth ? `Month ${res.breakEvenMonth}` : 'No payback within horizon';
      const beLabelJa = res.breakEvenMonth ? `${res.breakEvenMonth}ヶ月目` : '回収不可';
      elShareMd.value = isEn
        ? `Cloud API vs Local Mac mini Hybrid Break-Even (${res.mac.shortName}, ${res.input.offloadPct}% local offload, ${res.input.inputMPerMonth}M in / ${res.input.outputMPerMonth}M out per mo): Cloud **${fmtApiMoney(res.cloudMonthly, currency)}/mo** vs Hybrid **${fmtApiMoney(res.hybridMonthly, currency)}/mo**, payback: **${beLabelEn}** — [SiliconBench API vs Mac Simulator](${fullUrl})`
        : `LLM API課金 vs Mac mini ハイブリッド損益分岐試算（${res.mac.shortName} / ローカル逃がし率 ${res.input.offloadPct}% / 月間 In ${res.input.inputMPerMonth}M・Out ${res.input.outputMPerMonth}M）：API単体 **${fmtApiMoney(res.cloudMonthly, currency)}/月** vs ハイブリッド **${fmtApiMoney(res.hybridMonthly, currency)}/月**（回収目安 **${beLabelJa}**） — [SiliconBench API vs Mac 計算機](${fullUrl})`;
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${qs}`);
  }

  function syncPresetButtons(activeKey = '') {
    presetBtns.forEach((b) => {
      const match = activeKey !== '' && b.getAttribute(`data-${prefix}-preset`) === activeKey;
      b.setAttribute('aria-pressed', match ? 'true' : 'false');
    });
  }

  applyParsed(parseApiVsMacParams(window.location.search, currency));
  syncPresetButtons(window.location.search ? '' : 'agent');

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute(`data-${prefix}-preset`);
      const p = API_PRESETS[key];
      if (!p) return;
      applyParsed({ ...p, rate: isEn ? 0.17 : 31, currency });
      syncPresetButtons(key || '');
      render();
    });
  });

  elTier.addEventListener('change', () => {
    const picked = API_TIERS.find((t) => t.id === elTier.value);
    if (picked && picked.id !== 'custom') {
      if (elInPrice) elInPrice.value = String(picked.inputUsdPer1M);
      if (elOutPrice) elOutPrice.value = String(picked.outputUsdPer1M);
    }
    syncPresetButtons('');
    render();
  });

  [elInPrice, elOutPrice].forEach((el) => {
    if (!el) return;
    const onPriceUpdate = () => {
      if (el.value.trim() === '') return;
      elTier.value = 'custom';
      syncPresetButtons('');
      render();
    };
    el.addEventListener('input', onPriceUpdate);
    el.addEventListener('change', () => {
      elTier.value = 'custom';
      syncPresetButtons('');
      render();
    });
  });

  [elInM, elOutM, elCache, elOffload, elMac, elHours, elMonths, elRate].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', () => {
      if (el.type === 'number' && el.value.trim() === '') return;
      syncPresetButtons('');
      render();
    });
    el.addEventListener('change', () => {
      syncPresetButtons('');
      render();
    });
  });

  if (elCopyUrl && elShareUrl) {
    elCopyUrl.addEventListener('click', () => {
      copyText(
        elShareUrl.value,
        elCopyStatus,
        isEn ? 'Share URL copied.' : '共有 URL をコピーしました。',
        isEn ? 'Copy failed.' : 'コピーに失敗しました。',
      );
    });
  }
  if (elCopyMd && elShareMd) {
    elCopyMd.addEventListener('click', () => {
      copyText(
        elShareMd.value,
        elCopyStatus,
        isEn ? 'Markdown snippet copied.' : 'Markdown 引用文をコピーしました。',
        isEn ? 'Copy failed.' : 'コピーに失敗しました。',
      );
    });
  }

  render();
}
