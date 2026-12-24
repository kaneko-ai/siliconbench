/**
 * 必要 SSD 容量＆USB 3.2 vs USB4 転送時間計算機のブラウザ UI コントローラ（日英共通）。
 */
import { sanitizeNumber } from './numericInput.js';
import {
  SSD_PRESETS,
  computeSsdTransfer,
  parseSsdTransferParams,
  serializeSsdTransferParams,
} from './ssdTransfer.js';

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

export function initSsdTransferCalculator(cfg) {
  const { prefix, lang, pageUrl } = cfg;
  const isEn = lang === 'en';
  const byId = (suffix) => document.getElementById(`${prefix}-${suffix}`);

  const elM7 = byId('m7');
  const elM14 = byId('m14');
  const elM27 = byId('m27');
  const elM70 = byId('m70');
  const elQuant = byId('quant');
  const elCache = byId('cache');
  const elInternalSsd = byId('internal-ssd');
  const elSync = byId('sync');

  const kpiCap = byId('kpi-cap');
  const kpiCapSub = byId('kpi-cap-sub');
  const kpiShortfall = byId('kpi-shortfall');
  const kpiShortfallSub = byId('kpi-shortfall-sub');
  const kpiTime = byId('kpi-time');
  const kpiTimeSub = byId('kpi-time-sub');
  const kpiRec = byId('kpi-rec');
  const kpiRecSub = byId('kpi-rec-sub');

  const verdictBox = byId('verdict-box');
  const verdictTitle = byId('verdict-title');
  const verdictBody = byId('verdict-body');
  const ctaTriage = byId('cta-triage');
  const ctaTriageTitle = byId('cta-triage-title');
  const ctaTriageBody = byId('cta-triage-body');
  const elChart = byId('chart');
  const elTableBody = byId('speed-table-body');

  const elShareUrl = byId('share-url');
  const elCopyUrl = byId('copy-url');
  const elShareMd = byId('share-md');
  const elCopyMd = byId('copy-md');
  const elCopyStatus = byId('copy-status');
  const presetBtns = Array.from(document.querySelectorAll(`[data-${prefix}-preset]`));

  if (!elM7 || !elM14 || !elM27 || !elM70 || !elQuant || !elInternalSsd) return;

  function applyParsed(p) {
    elM7.value = String(p.count7b);
    elM14.value = String(p.count14b);
    elM27.value = String(p.count27b);
    elM70.value = String(p.count70b);
    elQuant.value = p.quantId;
    if (elCache) elCache.value = String(p.extraCacheGb);
    elInternalSsd.value = String(p.internalSsdGb);
    if (elSync) elSync.value = String(p.syncCountPerMonth);
  }

  function readInput() {
    return {
      count7b: sanitizeNumber(elM7.value, { min: 0, max: 50, fallback: 0 }),
      count14b: sanitizeNumber(elM14.value, { min: 0, max: 50, fallback: 0 }),
      count27b: sanitizeNumber(elM27.value, { min: 0, max: 30, fallback: 0 }),
      count70b: sanitizeNumber(elM70.value, { min: 0, max: 20, fallback: 0 }),
      quantId: elQuant.value,
      extraCacheGb: elCache ? sanitizeNumber(elCache.value, { min: 0, max: 2000, fallback: 0 }) : 0,
      internalSsdGb: sanitizeNumber(elInternalSsd.value, { min: 1, max: 8192, fallback: 256 }),
      syncCountPerMonth: elSync ? sanitizeNumber(elSync.value, { min: 1, max: 60, fallback: 1 }) : 1,
    };
  }

  function renderChart(res) {
    if (!elChart) return;
    while (elChart.firstChild) elChart.removeChild(elChart.firstChild);

    const rows = res.speedComparisons;
    const width = 360;
    const padL = 14;
    const padR = 14;
    const innerW = width - padL - padR;
    const maxSec = Math.max(10, ...rows.map((r) => r.libraryTransferSec)) * 1.12;

    let cursorY = 20;
    const laid = rows.map((row) => {
      const w = Math.max(4, Number(((row.libraryTransferSec / maxSec) * innerW).toFixed(1)));
      const barClass =
        row.id === 'usb32_mac_fallback'
          ? 'kv-bar-oom'
          : row.id === 'usb4_40gbps'
            ? 'kv-bar-selected'
            : 'kv-bar';
      const shortLbl =
        row.id === 'usb32_mac_fallback'
          ? (isEn ? 'USB 3.2 2x2 (10Gbps fallback)' : 'USB3.2 2x2 (10Gbps落ち)')
          : row.id === 'usb4_40gbps'
            ? 'USB4 / TB4 (40Gbps)'
            : (isEn ? 'Internal Apple SSD' : '内蔵 Apple SSD 参考');
      const labelY = cursorY;
      const valY = cursorY + 17;
      const barY = valY + 6;
      const barH = 14;
      cursorY = barY + barH + 22;
      return {
        shortLbl,
        valLabel: `${row.libraryTransferMin} min (${row.libraryTransferSec}s)`,
        labelY,
        valY,
        barY,
        barH,
        w,
        barClass,
      };
    });

    const axisY = Math.max(40, cursorY - 11);
    const height = Math.max(226, axisY + 24);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: 'img',
      'aria-label': isEn
        ? 'Full library transfer time comparison across USB 3.2 Gen 2x2 (10Gbps fallback), USB4 (40Gbps), and internal SSD'
        : 'USB 3.2 Gen 2x2（Mac 10Gbps 落ち）と USB4（40Gbps）の一括転送時間比較グラフ',
    });

    svg.appendChild(svgEl('rect', { x: 0, y: 0, width, height, fill: '#ffffff' }));

    const ticks = [
      { x: padL, anchor: 'start', label: '0s' },
      { x: padL + innerW * 0.5, anchor: 'middle', label: `${Math.round(maxSec * 0.5)}s` },
      { x: width - padR, anchor: 'end', label: `${Math.round(maxSec)}s` },
    ];
    ticks.forEach((tk) => {
      svg.appendChild(svgEl('line', { x1: tk.x, y1: 12, x2: tk.x, y2: axisY, class: 'kv-grid-line' }));
      svg.appendChild(
        svgEl('text', { x: tk.x, y: height - 6, 'text-anchor': tk.anchor, class: 'kv-axis-label' }, tk.label),
      );
    });
    svg.appendChild(svgEl('line', { x1: padL, y1: axisY, x2: width - padR, y2: axisY, stroke: '#52525b', 'stroke-width': 1.1 }));

    laid.forEach((b) => {
      svg.appendChild(svgEl('text', { x: padL, y: b.labelY, 'text-anchor': 'start', class: 'kv-axis-label' }, b.shortLbl));
      svg.appendChild(svgEl('text', { x: padL, y: b.valY, 'text-anchor': 'start', class: 'kv-bar-label' }, b.valLabel));
      svg.appendChild(svgEl('rect', { x: padL, y: b.barY, width: innerW, height: b.barH, rx: 2, fill: '#f1f5f9' }));
      svg.appendChild(svgEl('rect', { x: padL, y: b.barY, width: b.w, height: b.barH, rx: 2, class: b.barClass }));
    });

    elChart.appendChild(svg);
  }

  function renderTable(res) {
    if (!elTableBody) return;
    while (elTableBody.firstChild) elTableBody.removeChild(elTableBody.firstChild);

    for (const row of res.speedComparisons) {
      const tr = document.createElement('tr');
      if (row.id === 'usb4_40gbps') tr.className = 'highlight-row';
      const cols = [
        isEn ? row.nameEn : row.nameJa,
        `${row.mbPerSec.toLocaleString('en-US')} MB/s`,
        `${row.largestLoadSec}s`,
        `${row.libraryTransferMin} min (${row.libraryTransferSec}s)`,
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
    const res = computeSsdTransfer(readInput());

    if (kpiCap) kpiCap.textContent = `${res.totalRequiredGb}\u00A0GB`;
    if (kpiCapSub) {
      kpiCapSub.textContent = isEn
        ? `${res.totalModelsCount} models (${res.modelsTotalGb} GB) + ${res.input.extraCacheGb} GB HF_HOME/cache`
        : `モデル ${res.totalModelsCount}本 (${res.modelsTotalGb} GB) + キャッシュ等 ${res.input.extraCacheGb} GB`;
    }

    if (kpiShortfall) {
      kpiShortfall.textContent = res.fitsInternal
        ? `+${res.internalHeadroomGb}\u00A0GB`
        : `-${res.internalShortfallGb}\u00A0GB`;
    }
    if (kpiShortfallSub) {
      kpiShortfallSub.textContent = isEn
        ? `${res.usableInternalGb} GB usable inside ${res.input.internalSsdGb} GB SSD (120 GB OS reserve)`
        : `${res.input.internalSsdGb} GB内蔵からOS予約120GBを除いた ${res.usableInternalGb} GB比`;
    }

    if (kpiTime) kpiTime.textContent = `${res.usb4Minutes}\u00A0min vs ${res.usb32Minutes}\u00A0min`;
    if (kpiTimeSub) {
      kpiTimeSub.textContent = isEn
        ? `USB4 is ~${res.speedupRatio}x faster than USB 3.2 10Gbps fallback (${res.monthlySavedMinutes} min saved/mo)`
        : `USB4 は USB 3.2 (10Gbps落ち) 比で約 ${res.speedupRatio} 倍高速（月間約 ${res.monthlySavedMinutes} 分節約）`;
    }

    if (kpiRec) {
      kpiRec.textContent = res.fitsInternal
        ? (isEn ? 'Optional (fits internal)' : '不要（内蔵で完結）')
        : `${res.recommendedExternalTb}\u00A0TB NVMe (USB4)`;
    }
    if (kpiRecSub) {
      kpiRecSub.textContent = res.fitsInternal
        ? (isEn ? 'External SSD optional unless library grows further' : '今後モデル数を増やす場合のみ外付けをご検討ください')
        : (isEn ? 'Includes 25% free margin to protect TLC/SLC write cache' : 'SLC キャッシュ維持用の 25% 空き余白込みの推奨外付け容量');
    }

    if (verdictBox) {
      verdictBox.className = res.fitsInternal ? 'callout callout-info' : 'callout callout-warn';
    }
    if (verdictTitle) {
      if (res.fitsInternal) {
        verdictTitle.textContent = res.internalHeadroomGb >= 50
          ? (isEn
              ? `Fits comfortably inside ${res.input.internalSsdGb} GB internal SSD (+${res.internalHeadroomGb} GB margin)`
              : `${res.input.internalSsdGb} GB 内蔵 SSD に余裕で収まります（残余 +${res.internalHeadroomGb} GB）`)
          : (isEn
              ? `Fits tightly inside ${res.input.internalSsdGb} GB internal SSD (+${res.internalHeadroomGb} GB margin)`
              : `${res.input.internalSsdGb} GB 内蔵 SSD にギリギリ収まります（残余 +${res.internalHeadroomGb} GB）`);
      } else {
        verdictTitle.textContent = isEn
          ? `Overflows ${res.input.internalSsdGb} GB internal SSD by ${res.internalShortfallGb} GB — use USB4 ${res.recommendedExternalTb}TB NVMe`
          : `${res.input.internalSsdGb} GB 内蔵 SSD を ${res.internalShortfallGb} GB 超過 → USB4 ${res.recommendedExternalTb}TB 外付け SSD 推奨`;
      }
    }
    if (verdictBody) {
      verdictBody.textContent = isEn
        ? `Because Apple Silicon Macs do not support USB 3.2 Gen 2x2 (20Gbps) and fall back to 10Gbps (~920 MB/s ref), picking a true USB4 (40Gbps, ~3,100 MB/s ref) enclosure saves ${res.monthlySavedMinutes} minutes/month across ${res.input.syncCountPerMonth} library syncs while preserving macOS swap headroom.`
        : `Apple Silicon Mac は USB 3.2 Gen 2x2（20Gbps）に非対応で 10Gbps へ速度低下するため、USB4（40Gbps）ケースを選ぶことで月 ${res.input.syncCountPerMonth} 回のモデル入替あたり約 ${res.monthlySavedMinutes} 分短縮でき、内蔵 SSD の Swap 空き領域も安全に保てます（速度は公称帯域ベースの参考目安です）。`;
    }

    if (ctaTriage) {
      ctaTriage.className = res.fitsInternal ? 'callout callout-info' : 'callout callout-warn';
    }
    if (ctaTriageTitle && ctaTriageBody) {
      if (res.fitsInternal) {
        ctaTriageTitle.textContent = isEn
          ? 'Guidance: Internal Storage Sufficient Today (512GB M4 or 1TB USB4 for Future Growth)'
          : '判定ガイド：現構成は内蔵完結（拡張するなら 1TB USB4 または M4 512GB 母艦）';
        ctaTriageBody.textContent = isEn
          ? 'Your selected models fit internally. If planning additional 27B/70B weights later, a ready-to-run 1TB USB4 drive keeps internal flash unburdened.'
          : '現在は内蔵内に収まるため急いで外付けを増やす必要はありません。今後のモデル追加に備える場合のみ 1TB USB4 モデルが身軽です。';
      } else if (res.recommendedExternalTb === 1) {
        ctaTriageTitle.textContent = isEn
          ? 'Best Match for 1TB Overflow: Ready-to-Run 1TB USB4 SSD or Stackable Mac mini Dock'
          : '1TB 推奨マッチ：すぐ使える Nextorage 1TB USB4 または UGREEN ドック';
        ctaTriageBody.textContent = isEn
          ? 'At 1TB scale, Nextorage NX-P4SE 1TB avoids assembly entirely, while UGREEN Dock hides extra storage neatly under your Mac mini.'
          : '1TB 帯なら組み立て不要の Nextorage NX-P4SE 1TB、または本体下にすっきり収まる UGREEN ドック＋1TB M.2 構成が最適です。';
      } else {
        ctaTriageTitle.textContent = isEn
          ? `Best Match for ${res.recommendedExternalTb}TB+: USB4 40Gbps Enclosure (UGREEN / OWC) + 2TB+ NVMe`
          : `${res.recommendedExternalTb}TB 推奨マッチ：UGREEN / OWC USB4 ケース ＋ 大容量 M.2 NVMe SSD`;
        ctaTriageBody.textContent = isEn
          ? 'For 2TB+ multi-quant libraries, pairing an aluminum USB4 40Gbps enclosure (UGREEN or OWC Express 1M2) with a high-capacity PCIe Gen4 NVMe lowers cost per TB cleanly.'
          : '2TB 以上の大容量ライブラリでは、放熱性とコスト効率に優れる UGREEN 40Gbps ケース / OWC Express 1M2 ＋ 2TB〜4TB 単体 M.2 SSD の組み合わせが最も合理的です。';
      }
    }

    renderChart(res);
    renderTable(res);

    const qs = serializeSsdTransferParams(res.input);
    const fullUrl = `${pageUrl}?${qs}`;
    if (elShareUrl) elShareUrl.value = fullUrl;
    if (elShareMd) {
      elShareMd.value = isEn
        ? `Mac mini Local LLM Storage Estimate (${res.totalModelsCount} models, ${res.quant.labelEn}): **${res.totalRequiredGb} GB** needed (${res.fitsInternal ? `fits ${res.input.internalSsdGb}GB internal` : `-${res.internalShortfallGb}GB overflow -> ${res.recommendedExternalTb}TB USB4`}); USB4 **${res.usb4Minutes} min** vs USB 3.2 fallback **${res.usb32Minutes} min** — [SiliconBench SSD & USB4 Calculator](${fullUrl})`
        : `Mac mini ローカルLLM SSD容量・転送試算（計 ${res.totalModelsCount} 本 / ${res.quant.labelJa}）：必要 **${res.totalRequiredGb} GB**（${res.fitsInternal ? `${res.input.internalSsdGb}GB内蔵内に収納可` : `内蔵${res.internalShortfallGb}GB不足→外付け ${res.recommendedExternalTb}TB USB4推奨`}）、一括転送 USB4 **${res.usb4Minutes}分** vs USB3.2落ち **${res.usb32Minutes}分** — [SiliconBench SSD＆USB4計算機](${fullUrl})`;
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${qs}`);
  }

  function syncPresetButtons(activeKey = '') {
    presetBtns.forEach((b) => {
      const match = activeKey !== '' && b.getAttribute(`data-${prefix}-preset`) === activeKey;
      b.setAttribute('aria-pressed', match ? 'true' : 'false');
    });
  }

  applyParsed(parseSsdTransferParams(window.location.search));
  syncPresetButtons(window.location.search ? '' : 'entry256');

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute(`data-${prefix}-preset`);
      const p = SSD_PRESETS[key];
      if (!p) return;
      applyParsed(p);
      syncPresetButtons(key || '');
      render();
    });
  });

  [elM7, elM14, elM27, elM70, elQuant, elCache, elInternalSsd, elSync].forEach((el) => {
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
