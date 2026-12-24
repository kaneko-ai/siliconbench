/**
 * Apple Silicon 推論速度（tok/s）・KV キャッシュシミュレーターのブラウザ UI コントローラ。
 * 日本語版 (JPY) と英語版 (USD) で共通の DOM / SVG / URL 共有ロジックを利用する。
 */
import { sanitizeNumber, memoryPressureState } from './numericInput.js';
import {
  CHIPS,
  CONTEXTS,
  MEASURED_M4_16GB_REFERENCE,
  QUANTS,
  compareChips,
  computeSpeedKv,
  contextCurve,
} from './llmSpeedKv.js';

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

function fmtMoney(amount, currency) {
  if (currency === 'USD') {
    return `$${amount.toFixed(2)}`;
  }
  return `¥${Math.round(amount).toLocaleString('ja-JP')}`;
}

function statusMeta(status, isEn) {
  switch (status) {
    case 'comfortable':
      return {
        label: isEn ? 'Comfortable (fast real-time)' : '快適（実読以上の高速）',
        badgeClass: 'kv-badge-ok',
        calloutClass: 'callout callout-success',
      };
    case 'usable':
      return {
        label: isEn ? 'Usable (steady interactive)' : '実用（対話・自動化に安定）',
        badgeClass: 'kv-badge-ok',
        calloutClass: 'callout callout-info',
      };
    case 'slow':
      return {
        label: isEn ? 'Slow (batch / overnight)' : '低速（バッチ・夜間向け）',
        badgeClass: 'kv-badge-warn',
        calloutClass: 'callout callout-warn',
      };
    case 'swap_risk':
      return {
        label: isEn ? 'Metal Limit Exceeded (swap risk)' : 'Metal上限超過（スワップ警戒）',
        badgeClass: 'kv-badge-warn',
        calloutClass: 'callout callout-warn',
      };
    case 'oom':
    default:
      return {
        label: isEn ? 'Out of Memory (won’t fit RAM)' : 'RAM容量超過（起動不可・SSD逃避）',
        badgeClass: 'kv-badge-err',
        calloutClass: 'callout callout-warn',
      };
  }
}

function copyText(text, statusEl, okMessage, failMessage) {
  const finish = (ok) => {
    if (statusEl) {
      statusEl.textContent = ok ? okMessage : failMessage;
    }
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(
      () => finish(true),
      () => fallbackCopy(),
    );
    return;
  }
  fallbackCopy();

  function fallbackCopy() {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      finish(ok);
    } catch {
      finish(false);
    }
  }
}

export function initSpeedKvCalculator(cfg) {
  const { prefix, lang, currency, pageUrl } = cfg;
  const isEn = lang === 'en';
  const byId = (suffix) => document.getElementById(`${prefix}-${suffix}`);

  const elChip = byId('chip');
  const elRam = byId('ram');
  const elModel = byId('model');
  const elQuant = byId('quant');
  const elContext = byId('context');
  const elHours = byId('hours');
  const elHoursVal = byId('hours-val');
  const elRate = byId('rate');

  const kpiTok = byId('kpi-tok');
  const kpiTokSub = byId('kpi-tok-sub');
  const kpiMem = byId('kpi-mem');
  const kpiMemSub = byId('kpi-mem-sub');
  const kpiVerdict = byId('kpi-verdict');
  const kpiVerdictSub = byId('kpi-verdict-sub');
  const kpiPower = byId('kpi-power');
  const kpiPowerSub = byId('kpi-power-sub');

  const elVerdictBox = byId('verdict-box');
  const elVerdictTitle = byId('verdict-title');
  const elVerdictBody = byId('verdict-body');
  const elTruthNote = byId('truth-note');

  const elChipChart = byId('chip-chart');
  const elCtxChart = byId('ctx-chart');
  const elChipBody = byId('chip-table-body');
  const elCtxBody = byId('ctx-table-body');

  const elShareUrl = byId('share-url');
  const elCopyUrl = byId('copy-url');
  const elShareMd = byId('share-md');
  const elCopyMd = byId('copy-md');
  const elCopyStatus = byId('copy-status');

  if (!elChip || !elRam || !elModel || !elQuant || !elContext) return;

  function populateRamOptions(chipId, preferredRam) {
    const chip = CHIPS.find((c) => c.id === chipId) || CHIPS[3];
    const currentVal = Number(preferredRam || elRam.value || chip.ramOptions[0]);
    while (elRam.firstChild) {
      elRam.removeChild(elRam.firstChild);
    }
    for (const r of chip.ramOptions) {
      const opt = document.createElement('option');
      opt.value = String(r);
      opt.textContent = `${r} GB`;
      elRam.appendChild(opt);
    }
    elRam.value = chip.ramOptions.includes(currentVal)
      ? String(currentVal)
      : String(chip.ramOptions[0]);
  }

  function applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    if (params.has('chip') && CHIPS.some((c) => c.id === params.get('chip'))) {
      elChip.value = params.get('chip');
    }
    populateRamOptions(elChip.value, params.get('ram'));
    if (params.has('model')) elModel.value = params.get('model');
    if (params.has('quant') && QUANTS.some((q) => q.id === params.get('quant'))) {
      elQuant.value = params.get('quant');
    }
    if (params.has('ctx') && CONTEXTS.includes(Number(params.get('ctx')))) {
      elContext.value = params.get('ctx');
    }
    if (params.has('hours')) {
      const h = sanitizeNumber(params.get('hours'), { min: 0, max: 24, fallback: 4 });
      if (Number.isFinite(h) && h >= 0 && h <= 24 && elHours) elHours.value = String(h);
    }
    if (params.has('rate')) {
      const r = sanitizeNumber(params.get('rate'), { min: 0, max: 100, fallback: isEn ? 0.17 : 31 });
      if (Number.isFinite(r) && r >= 0 && elRate) elRate.value = String(r);
    }
  }

  function currentInput() {
    return {
      chipId: elChip.value,
      ramGb: sanitizeNumber(elRam.value, { min: 8, max: 512, fallback: 16 }),
      modelB: elModel.value,
      quantId: elQuant.value,
      contextK: sanitizeNumber(elContext.value, { min: 1, max: 1024, fallback: 4 }),
      hoursPerDay: elHours ? sanitizeNumber(elHours.value, { min: 0, max: 24, fallback: 4 }) : 4,
      rate: elRate ? sanitizeNumber(elRate.value, { min: 0, max: 100, fallback: isEn ? 0.17 : 31 }) : isEn ? 0.17 : 31,
      currency,
    };
  }

  function estW(text) {
    let w = 4;
    for (const ch of String(text || '')) w += ch.charCodeAt(0) > 127 ? 13.8 : 8.2;
    return w;
  }

  function renderChipChart(rows, selectedChipId) {
    if (!elChipChart) return;
    while (elChipChart.firstChild) elChipChart.removeChild(elChipChart.firstChild);

    const width = 360;
    const padL = 14;
    const padR = 14;
    const innerW = width - padL - padR;
    const maxTok = Math.max(25, ...rows.map((r) => r.tokPerSec)) * 1.12;

    let cursorY = 20;
    const laid = rows.map((row) => {
      const name = `${row.chipName} (${row.ramGb}G)`;
      const labelSuffix = row.status === 'oom' ? (isEn ? ' (OOM)' : ' (超過)') : '';
      const valLabel = `${row.tokPerSec} tok/s${labelSuffix}`;
      const twoLine = estW(name) + estW(valLabel) + 10 > innerW;
      const labelY = cursorY;
      const valY = twoLine ? cursorY + 17 : cursorY;
      const valX = twoLine ? padL : width - padR;
      const valAnchor = twoLine ? 'start' : 'end';
      const barY = valY + 6;
      const barH = 13;
      const w = Math.max(4, Number(((row.tokPerSec / maxTok) * innerW).toFixed(1)));
      const isSelected = row.chipId === selectedChipId;
      const isOom = row.status === 'oom' || row.status === 'swap_risk';
      const barClass = isOom ? 'kv-bar-oom' : isSelected ? 'kv-bar-selected' : 'kv-bar';
      cursorY = barY + barH + 21;
      return { name, valLabel, labelY, valY, valX, valAnchor, barY, barH, w, barClass };
    });

    const axisY = Math.max(40, cursorY - 12);
    const height = axisY + 24;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: 'img',
      'aria-label': isEn
        ? 'Theoretical token generation speed comparison across Apple Silicon chips'
        : 'Apple Silicon 各チップの理論推論速度 (tok/s) 比較グラフ',
    });

    svg.appendChild(svgEl('rect', { x: 0, y: 0, width, height, fill: '#ffffff' }));

    const ticks = [
      { x: padL, anchor: 'start', label: '0' },
      { x: padL + innerW * 0.5, anchor: 'middle', label: String(Math.round(maxTok * 0.5)) },
      { x: width - padR, anchor: 'end', label: `${Math.round(maxTok)} tok/s` },
    ];
    ticks.forEach((tk) => {
      svg.appendChild(svgEl('line', { x1: tk.x, y1: 12, x2: tk.x, y2: axisY, class: 'kv-grid-line' }));
      svg.appendChild(
        svgEl('text', { x: tk.x, y: height - 6, 'text-anchor': tk.anchor, class: 'kv-axis-label' }, tk.label),
      );
    });
    svg.appendChild(svgEl('line', { x1: padL, y1: axisY, x2: width - padR, y2: axisY, stroke: '#52525b', 'stroke-width': 1.1 }));

    laid.forEach((b) => {
      svg.appendChild(
        svgEl('text', { x: padL, y: b.labelY, 'text-anchor': 'start', class: 'kv-axis-label' }, b.name),
      );
      svg.appendChild(
        svgEl('text', { x: b.valX, y: b.valY, 'text-anchor': b.valAnchor, class: 'kv-bar-label' }, b.valLabel),
      );
      svg.appendChild(svgEl('rect', { x: padL, y: b.barY, width: innerW, height: b.barH, rx: 2, fill: '#f1f5f9' }));
      svg.appendChild(svgEl('rect', { x: padL, y: b.barY, width: b.w, height: b.barH, rx: 2, class: b.barClass }));
    });

    elChipChart.appendChild(svg);
  }

  function renderContextChart(curve, metalLimitGb) {
    if (!elCtxChart) return;
    while (elCtxChart.firstChild) elCtxChart.removeChild(elCtxChart.firstChild);

    const width = 360;
    const height = 236;
    const padL = 48;
    const padR = 54;
    const padT = 22;
    const padB = 32;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;

    const maxMem = Math.max(metalLimitGb * 1.18, ...curve.map((p) => p.totalRequiredGb), 16);
    const maxTok = Math.max(20, ...curve.map((p) => p.theoreticalTokPerSec)) * 1.15;

    const xOf = (idx) => padL + (idx / Math.max(1, curve.length - 1)) * innerW;
    const yMem = (gb) => padT + innerH - (gb / maxMem) * innerH;
    const yTok = (t) => padT + innerH - (t / maxTok) * innerH;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: 'img',
      'aria-label': isEn
        ? 'Required memory and tok/s across context lengths from 4k to 128k'
        : 'コンテキスト長 4k〜128k での必要メモリと推論速度推移グラフ',
    });

    svg.appendChild(svgEl('rect', { x: 0, y: 0, width, height, fill: '#ffffff' }));

    // 横グリッド線
    for (let i = 0; i <= 4; i += 1) {
      const y = padT + (innerH / 4) * i;
      const gbTick = (maxMem * (4 - i)) / 4;
      const tokTick = (maxTok * (4 - i)) / 4;
      svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: width - padR, y2: y, class: 'kv-grid-line' }));
      svg.appendChild(
        svgEl('text', { x: padL - 6, y: y + 5, 'text-anchor': 'end', class: 'kv-axis-label' }, `${gbTick.toFixed(0)}G`),
      );
      svg.appendChild(
        svgEl('text', { x: width - padR + 6, y: y + 5, class: 'kv-axis-label' }, `${tokTick.toFixed(0)}/s`),
      );
    }

    // Metal 作業メモリ上限ライン
    if (metalLimitGb <= maxMem) {
      const limY = yMem(metalLimitGb);
      const labelY = Math.max(padT + 14, Math.min(padT + innerH - 6, limY - 5));
      const first = curve[0];
      const last = curve[curve.length - 1];
      const clearL = first
        ? Math.min(Math.abs(yMem(first.totalRequiredGb) - labelY), Math.abs(yTok(first.theoreticalTokPerSec) - labelY))
        : 0;
      const clearR = last
        ? Math.min(Math.abs(yMem(last.totalRequiredGb) - labelY), Math.abs(yTok(last.theoreticalTokPerSec) - labelY))
        : 0;
      const placeRight = clearR > clearL + 2;
      svg.appendChild(
        svgEl('line', { x1: padL, y1: limY, x2: width - padR, y2: limY, class: 'kv-limit-line' }),
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x: placeRight ? width - padR - 4 : padL + 4,
            y: labelY,
            'text-anchor': placeRight ? 'end' : 'start',
            class: 'kv-limit-label',
          },
          `Metal (${metalLimitGb}G)`,
        ),
      );
    }

    // メモリ線・速度線
    const memPts = curve.map((p, idx) => `${xOf(idx).toFixed(1)},${yMem(p.totalRequiredGb).toFixed(1)}`).join(' ');
    const tokPts = curve.map((p, idx) => `${xOf(idx).toFixed(1)},${yTok(p.theoreticalTokPerSec).toFixed(1)}`).join(' ');

    svg.appendChild(svgEl('polyline', { points: memPts, class: 'kv-line-mem' }));
    svg.appendChild(svgEl('polyline', { points: tokPts, class: 'kv-line-tok' }));

    curve.forEach((p, idx) => {
      const x = xOf(idx);
      svg.appendChild(
        svgEl('text', { x, y: height - 8, 'text-anchor': 'middle', class: 'kv-axis-label' }, `${p.contextK}k`),
      );
      svg.appendChild(svgEl('circle', { cx: x, cy: yMem(p.totalRequiredGb), r: 3.5, fill: 'var(--accent-dark)' }));
      svg.appendChild(svgEl('circle', { cx: x, cy: yTok(p.theoreticalTokPerSec), r: 3.5, fill: 'var(--emerald)' }));
    });

    elCtxChart.appendChild(svg);
  }

  function renderTables(chipRows, curveRows, activeChipId, activeCtx) {
    if (elChipBody) {
      while (elChipBody.firstChild) elChipBody.removeChild(elChipBody.firstChild);
      for (const row of chipRows) {
        const tr = document.createElement('tr');
        if (row.chipId === activeChipId) tr.className = 'highlight-row';
        const meta = statusMeta(row.status, isEn);

        const cells = [
          row.chipName + (row.measured ? (isEn ? ' (Measured ref)' : '（実測基点）') : ''),
          `${row.bandwidthGBs} GB/s`,
          `${row.ramGb} GB (${row.metalLimitGb} GiB)`,
          `${row.totalRequiredGb.toFixed(1)} GB`,
          `${row.tokPerSec} tok/s`,
        ];
        cells.forEach((txt, idx) => {
          const td = document.createElement('td');
          if (idx >= 1) td.className = 'num';
          td.textContent = txt;
          tr.appendChild(td);
        });
        const tdBadge = document.createElement('td');
        const span = document.createElement('span');
        span.className = meta.badgeClass;
        span.textContent = meta.label;
        tdBadge.appendChild(span);
        tr.appendChild(tdBadge);
        elChipBody.appendChild(tr);
      }
    }

    if (elCtxBody) {
      while (elCtxBody.firstChild) elCtxBody.removeChild(elCtxBody.firstChild);
      for (const row of curveRows) {
        const tr = document.createElement('tr');
        if (row.contextK === activeCtx) tr.className = 'highlight-row';
        const meta = statusMeta(row.status, isEn);

        const cells = [
          `${row.contextK}k`,
          `${row.kvCacheGb.toFixed(2)} GB`,
          `${row.totalRequiredGb.toFixed(2)} GB`,
          `${row.tokPerSec} tok/s`,
        ];
        cells.forEach((txt, idx) => {
          const td = document.createElement('td');
          if (idx >= 1) td.className = 'num';
          td.textContent = txt;
          tr.appendChild(td);
        });
        const tdBadge = document.createElement('td');
        const span = document.createElement('span');
        span.className = meta.badgeClass;
        span.textContent = meta.label;
        tdBadge.appendChild(span);
        tr.appendChild(tdBadge);
        elCtxBody.appendChild(tr);
      }
    }
  }

  function updateSharePanel(res) {
    const query = new URLSearchParams({
      chip: res.chipId,
      ram: String(res.ramGb),
      model: res.modelB,
      quant: res.quantId,
      ctx: String(res.contextK),
      hours: String(res.hoursPerDay),
      rate: String(res.rate),
    });
    const fullUrl = `${pageUrl}?${query.toString()}`;
    if (elShareUrl) elShareUrl.value = fullUrl;

    if (elShareMd) {
      const md = isEn
        ? `Local LLM Estimate (${res.chipName} ${res.ramGb}GB, ${res.modelB}B ${res.quantLabel}, ${res.contextK}k ctx): **${res.tokPerSec} tok/s**, **${res.totalRequiredGb} GB** RAM incl. FP16 KV cache (${res.dailyElectricityCost} ${currency}/day) — [SiliconBench Speed & KV Simulator](${fullUrl})`
        : `Apple Silicon 推論試算（${res.chipName} ${res.ramGb}GB / ${res.modelB}B ${res.quantLabel} / ${res.contextK}k ctx）：理論速度 **${res.tokPerSec} tok/s**、KVキャッシュ込み必要メモリ **${res.totalRequiredGb} GB**、1日電気代目安 **${fmtMoney(res.dailyElectricityCost, currency)}** — [SiliconBench 速度・KVシミュレーター](${fullUrl})`;
      elShareMd.value = md;
    }

    const nextRel = `${window.location.pathname}?${query.toString()}`;
    window.history.replaceState(null, '', nextRel);
  }

  function render() {
    const input = currentInput();
    if (elHoursVal) {
      elHoursVal.textContent = isEn ? `${input.hoursPerDay} h/day` : `${input.hoursPerDay} 時間/日`;
    }

    const res = computeSpeedKv(input);
    const chipRows = compareChips(input);
    const curveRows = contextCurve(input);
    const meta = statusMeta(res.status, isEn);

    if (kpiTok) kpiTok.textContent = `${res.tokPerSec} tok/s`;
    if (kpiTokSub) {
      kpiTokSub.textContent = isEn
        ? `Bandwidth ${res.bandwidthGBs} GB/s (${res.isMeasuredConfig ? 'measured ref chip' : 'theoretical estimate'})`
        : `帯域 ${res.bandwidthGBs} GB/s（${res.isMeasuredConfig ? '実測基点チップ' : '帯域ベース理論値'}）`;
    }
    if (kpiMem) kpiMem.textContent = `${res.totalRequiredGb.toFixed(1)} GB`;
    if (kpiMemSub) {
      kpiMemSub.textContent = isEn
        ? `Weights ${res.weightsGb}G + KV ${res.kvCacheGb}G + Overhead ${res.runtimeOverheadGb}G (Metal limit ${res.metalLimitGb} GiB)`
        : `重み ${res.weightsGb}G + KV ${res.kvCacheGb}G + 基盤 ${res.runtimeOverheadGb}G（Metal上限 ${res.metalLimitGb} GiB）`;
    }
    if (kpiVerdict) kpiVerdict.textContent = meta.label;
    if (kpiVerdictSub) {
      kpiVerdictSub.textContent =
        res.memoryHeadroomGb >= 0
          ? isEn
            ? `Headroom before Metal limit: +${res.memoryHeadroomGb.toFixed(1)} GiB`
            : `Metal上限まで余裕: +${res.memoryHeadroomGb.toFixed(1)} GiB`
          : isEn
            ? `Over Metal limit by ${Math.abs(res.memoryHeadroomGb).toFixed(1)} GiB`
            : `Metal上限を ${Math.abs(res.memoryHeadroomGb).toFixed(1)} GiB 超過`;
    }
    if (kpiPower) {
      kpiPower.textContent = `${fmtMoney(res.dailyElectricityCost, currency)} / ${isEn ? 'day' : '日'}`;
    }
    if (kpiPowerSub) {
      kpiPowerSub.textContent = isEn
        ? `${res.dailyKwh} kWh/day (${res.loadWatts}W load, ${fmtMoney(res.monthlyElectricityCost, currency)}/mo)`
        : `${res.dailyKwh} kWh/日（負荷 ${res.loadWatts}W・月約 ${fmtMoney(res.monthlyElectricityCost, currency)}）`;
    }

    if (elVerdictBox) elVerdictBox.className = meta.calloutClass;
    if (elVerdictTitle) {
      elVerdictTitle.textContent = isEn
        ? `${res.chipName} (${res.ramGb}GB) + ${res.modelB}B ${res.quantLabel} @ ${res.contextK}k: ${meta.label}`
        : `${res.chipName} (${res.ramGb}GB) × ${res.modelB}B ${res.quantLabel}（${res.contextK}k）：${meta.label}`;
    }
    if (elVerdictBox) {
      elVerdictBox.dataset.memoryState = memoryPressureState(res.totalRequiredGb, res.metalLimitGb);
    }
    if (elVerdictBody) {
      if (res.status === 'oom') {
        elVerdictBody.textContent = isEn
          ? `Required memory (${res.totalRequiredGb} GB) exceeds physical unified RAM (${res.ramGb} GB). Lower quantization (e.g. Q4_K_M), shorten context length, upgrade to a higher-RAM Mac mini / M4 Pro / Max, or offload heavy 24/7 tasks to a VPS.`
          : `必要メモリ（${res.totalRequiredGb} GB）が搭載 RAM（${res.ramGb} GB）を超えています。量子化を下げる・コンテキストを 4k〜16k に抑えるか、上位 RAM の Mac（M4 24GB / M4 Pro 48GB 等）または VPS API 連携への逃がしをおすすめします。`;
      } else if (res.status === 'swap_risk') {
        elVerdictBody.textContent = isEn
          ? `Total footprint (${res.totalRequiredGb} GB) exceeds macOS Metal recommended limit (${res.metalLimitGb} GiB), risking compressed memory and speed drops. Keep KV cache smaller or consider 24GB+ RAM.`
          : `必要メモリ（${res.totalRequiredGb} GB）が macOS の Metal 推奨上限（${res.metalLimitGb} GiB）を超えており、スワップ・速度低下の危険域です。KV キャッシュを短くするか、1 つ上のメモリ容量を検討してください。`;
      } else {
        elVerdictBody.textContent = isEn
          ? `Fits inside Metal working-set limit with ${res.tokPerSec} tok/s estimated speed (~${res.estimatedDailyTokens.toLocaleString('en-US')} generated tokens/day at 35% duty cycle across ${res.hoursPerDay} active hours).`
          : `Metal 推奨上限内に収まり、推定 ${res.tokPerSec} tok/s で安定動作します（稼働 ${res.hoursPerDay} 時間・実効 35% 稼働で 1 日あたり約 ${res.estimatedDailyTokens.toLocaleString('ja-JP')} トークン処理可能）。`;
      }
    }

    if (elTruthNote) {
      const m4Ref = MEASURED_M4_16GB_REFERENCE.notes[0];
      elTruthNote.textContent = res.isMeasuredConfig
        ? isEn
          ? `Measured M4 Mac mini (16GB) reference note: On our physical testbench (Metal limit ${MEASURED_M4_16GB_REFERENCE.metalLimitGb} GiB), ${m4Ref.labelEn} reached ${m4Ref.tokPerSec} tok/s (${m4Ref.ctx1kTokPerSec} tok/s at 1K, ${m4Ref.ctx8kTokPerSec} tok/s at 8K). Figures for other models/quants are bandwidth-based estimates.`
          : `M4 Mac mini（16GB）実測対比注記：実機ベンチ（Metal上限 ${MEASURED_M4_16GB_REFERENCE.metalLimitGb} GiB）では ${m4Ref.labelJa} が平均 ${m4Ref.tokPerSec} tok/s（1K時 ${m4Ref.ctx1kTokPerSec} / 8K時 ${m4Ref.ctx8kTokPerSec} tok/s）を記録しています。選択条件の数値はメモリ帯域幅からの理論推定値です。`
        : isEn
          ? `Note on unmeasured specs: ${res.chipName} (${res.ramGb}GB) figures are theoretical estimates derived from memory bandwidth (${res.bandwidthGBs} GB/s), unlike our physically measured M4 Mac mini (16GB) baseline (${m4Ref.tokPerSec} tok/s on 27B Q2_0).`
          : `理論推定値に関する注記：${res.chipName}（${res.ramGb}GB）の値はメモリ帯域幅（${res.bandwidthGBs} GB/s）に基づく理論推定値です（当ラボ実測基点は M4 Mac mini 16GB の 27B Q2_0 = ${m4Ref.tokPerSec} tok/s・Metal上限 12.42 GiB）。`;
    }

    renderChipChart(chipRows, res.chipId);
    renderContextChart(curveRows, res.metalLimitGb);
    renderTables(chipRows, curveRows, res.chipId, res.contextK);
    updateSharePanel(res);
  }

  applyQueryParams();
  elChip.addEventListener('change', () => {
    populateRamOptions(elChip.value);
    render();
  });
  [elRam, elModel, elQuant, elContext, elHours, elRate].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });

  if (elCopyUrl && elShareUrl) {
    elCopyUrl.addEventListener('click', () => {
      copyText(
        elShareUrl.value,
        elCopyStatus,
        isEn ? 'Share URL copied to clipboard.' : '共有 URL をクリップボードにコピーしました。',
        isEn ? 'Copy failed — select and copy manually.' : 'コピーに失敗しました。URL 欄を手動選択してください。',
      );
    });
  }
  if (elCopyMd && elShareMd) {
    elCopyMd.addEventListener('click', () => {
      copyText(
        elShareMd.value,
        elCopyStatus,
        isEn ? 'Markdown citation copied to clipboard.' : 'Markdown 引用文をコピーしました。',
        isEn ? 'Copy failed — select and copy manually.' : 'コピーに失敗しました。引用欄を手動選択してください。',
      );
    });
  }

  render();
}
