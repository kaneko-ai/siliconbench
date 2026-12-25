#!/usr/bin/env node
/**
 * Deterministic data-driven editorial SVG + 2x Retina PNG diagram generator
 * for SiliconBench Dec 2026 Model Spec DB.
 *
 * Reads:
 *   - src/data/modelSpecsDec2026.json
 *   - public/data/siliconbench-measured-v1.json
 *
 * Outputs (under public/assets/diagrams/):
 *   - dec2026-quant-size-vs-metal-cap-{ja,en}.svg & @2x.png
 *   - dec2026-moe-active-vs-total-params-{ja,en}.svg & @2x.png
 *
 * Enforces:
 *   - Explicit width/height/viewBox, font-size >= 13 (WebKit >= 10px at 375px)
 *   - Zero <metadata>, zero XML comments, zero gradients, zero purple neon
 *   - WCAG >= 4.5:1 editorial palette on #ffffff
 *   - 2x PNG chunks strictly stripped to {IHDR, IDAT, IEND} only
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SPECS_PATH = join(ROOT, 'src', 'data', 'modelSpecsDec2026.json');
const MEASURED_PATH = join(ROOT, 'public', 'data', 'siliconbench-measured-v1.json');
const OUT_DIR = join(ROOT, 'public', 'assets', 'diagrams');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEEP_PNG_CHUNKS = new Set(['IHDR', 'IDAT', 'IEND']);

function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function stripPngMetadata(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG buffer signature');
  }
  const kept = [PNG_SIG];
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > buf.length) throw new Error(`Corrupt PNG chunk ${type}`);
    if (KEEP_PNG_CHUNKS.has(type)) {
      kept.push(buf.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
    if (type === 'IEND') break;
  }
  return Buffer.concat(kept);
}

function buildQuantSizeSvg({ lang, specs, metalCapGib, measuredModelGb, measuredTokS }) {
  const isEn = lang === 'en';
  const W = 360;
  const H = 308;
  const padL = 12;
  const padR = 348;
  const trackW = padR - padL;
  const maxGb = 20.0;

  const byId = Object.fromEntries(specs.entries.map((e) => [e.id, e]));
  const qwen = byId['qwen3-5-9b'];
  const minicpm = byId['minicpm5-15b-a2-5b'];
  const glm = byId['glm-4-7-flash'];

  const rows = [
    {
      label: 'Qwen3.5-9B Q4_K_M',
      valText: `${qwen.specs.official_quantization_size_gb.value.toFixed(2)} GB`,
      gb: qwen.specs.official_quantization_size_gb.value,
      color: '#065f46',
    },
    {
      label: isEn ? `Bonsai 27B Q2 (${measuredTokS} t/s)` : `Bonsai 27B Q2 (実測${measuredTokS})`,
      valText: `${measuredModelGb.toFixed(2)} GiB`,
      gb: measuredModelGb,
      color: '#0369a1',
    },
    {
      label: 'MiniCPM5-15B-A2.5B',
      valText: `${minicpm.specs.official_quantization_size_gb.value.toFixed(2)} GB`,
      gb: minicpm.specs.official_quantization_size_gb.value,
      color: '#065f46',
    },
    {
      label: 'GLM-4.7-Flash Q4_K_M',
      valText: `${glm.specs.official_quantization_size_gb.value.toFixed(2)} GB`,
      gb: glm.specs.official_quantization_size_gb.value,
      color: '#991b1b',
    },
  ];

  const capX = Number((padL + (metalCapGib / maxGb) * trackW).toFixed(1));
  const title = isEn ? 'Quant Size vs M4 16GB Metal Cap' : '量子化容量(GB) vs M4 16GB上限';
  const subtitle = isEn
    ? `Red line: ${metalCapGib} GiB M4 16GB Metal cap`
    : `赤破線: M4 16GB実測上限 ${metalCapGib} GiB`;
  const aria = isEn
    ? `Comparison of official Dec 2026 quantized model sizes against the measured ${metalCapGib} GiB M4 16GB Metal cap`
    : `2026年12月モデル公式量子化容量とM4 16GB実測Metal上限${metalCapGib}GiBの比較図`;
  const footer = `tok/s: ${specs.unmeasured_display_label}`;

  const rowMarkup = rows
    .map((r, idx) => {
      const yText = 68 + idx * 50;
      const yBar = yText + 8;
      const barW = Math.max(8, Number(((r.gb / maxGb) * trackW).toFixed(1)));
      return [
        `<text x="${padL}" y="${yText}" fill="#0a0a0b" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(r.label)}</text>`,
        `<text x="${padR}" y="${yText}" text-anchor="end" fill="${r.color}" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(r.valText)}</text>`,
        `<rect x="${padL}" y="${yBar}" width="${trackW}" height="15" rx="2" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>`,
        `<rect x="${padL}" y="${yBar}" width="${barW}" height="15" rx="2" fill="${r.color}"/>`,
      ].join('');
    })
    .join('');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(aria)}">` +
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="2" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>` +
    `<text x="${padL}" y="22" fill="#0a0a0b" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(title)}</text>` +
    `<text x="${padL}" y="40" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeXml(subtitle)}</text>` +
    `<line x1="${padL}" y1="49" x2="${padR}" y2="49" stroke="#cbd5e1" stroke-width="1"/>` +
    rowMarkup +
    `<line x1="${capX}" y1="53" x2="${capX}" y2="246" stroke="#991b1b" stroke-width="2" stroke-dasharray="4 3"/>` +
    `<text x="${padL}" y="268" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">0 GB</text>` +
    `<text x="${capX}" y="268" text-anchor="middle" fill="#991b1b" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${metalCapGib} GiB</text>` +
    `<text x="${padR}" y="268" text-anchor="end" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">20 GB</text>` +
    `<text x="${padL}" y="294" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeXml(footer)}</text>` +
    `</svg>`
  );
}

function buildMoeParamsSvg({ lang, specs }) {
  const isEn = lang === 'en';
  const W = 360;
  const H = 290;
  const padL = 12;
  const padR = 348;
  const trackW = padR - padL;
  const maxB = 32.0;

  const byId = Object.fromEntries(specs.entries.map((e) => [e.id, e]));
  const qwen = byId['qwen3-5-9b'];
  const minicpm = byId['minicpm5-15b-a2-5b'];
  const glm = byId['glm-4-7-flash'];
  const dflash = byId['dflash-mlx'];

  const rows = [
    {
      label: 'Qwen3.5-9B (Dense)',
      valText: `${qwen.specs.active_params_b.value.toFixed(1)}B / ${qwen.specs.total_params_b.value.toFixed(1)}B`,
      activeB: qwen.specs.active_params_b.value,
      totalB: qwen.specs.total_params_b.value,
      color: '#0369a1',
    },
    {
      label: 'MiniCPM5-15B-A2.5B',
      valText: `${minicpm.specs.active_params_b.value.toFixed(1)}B / ${minicpm.specs.total_params_b.value.toFixed(1)}B`,
      activeB: minicpm.specs.active_params_b.value,
      totalB: minicpm.specs.total_params_b.value,
      color: '#065f46',
    },
    {
      label: 'GLM-4.7-Flash (MoE)',
      valText: `${glm.specs.active_params_b.value.toFixed(1)}B / ${glm.specs.total_params_b.value.toFixed(1)}B`,
      activeB: glm.specs.active_params_b.value,
      totalB: glm.specs.total_params_b.value,
      color: '#0a0a0b',
    },
    {
      label: 'dflash-mlx (Drafter)',
      valText: `${dflash.specs.active_params_b.value.toFixed(2)}B (${dflash.specs.official_quantization_size_gb.value.toFixed(2)}GB)`,
      activeB: dflash.specs.active_params_b.value,
      totalB: dflash.specs.total_params_b.value,
      color: '#334155',
    },
  ];

  const title = isEn ? 'Active vs Total Parameters (Dec 2026)' : '活性パラメータ vs 総パラメータ (B)';
  const subtitle = isEn ? 'Dark = Active B / Light = Total B' : '濃色=活性(Active) / 薄色=総数(Total)';
  const aria = isEn
    ? 'Comparison of active versus total parameters in billions for Dec 2026 verified models and dflash-mlx drafter'
    : '2026年12月検証済みモデルとdflash-mlxの活性パラメータ対総パラメータ比較図';
  const footer = `tok/s: ${specs.unmeasured_display_label}`;

  const rowMarkup = rows
    .map((r, idx) => {
      const yText = 68 + idx * 46;
      const yBar = yText + 7;
      const totW = Math.max(10, Number(((r.totalB / maxB) * trackW).toFixed(1)));
      const actW = Math.max(6, Number(((r.activeB / maxB) * trackW).toFixed(1)));
      return [
        `<text x="${padL}" y="${yText}" fill="#0a0a0b" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(r.label)}</text>`,
        `<text x="${padR}" y="${yText}" text-anchor="end" fill="${r.color}" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(r.valText)}</text>`,
        `<rect x="${padL}" y="${yBar}" width="${trackW}" height="14" rx="2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>`,
        `<rect x="${padL}" y="${yBar}" width="${totW}" height="14" rx="2" fill="#cbd5e1" stroke="#475569" stroke-width="1"/>`,
        `<rect x="${padL}" y="${yBar}" width="${actW}" height="14" rx="2" fill="${r.color}"/>`,
      ].join('');
    })
    .join('');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(aria)}">` +
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="2" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>` +
    `<text x="${padL}" y="22" fill="#0a0a0b" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(title)}</text>` +
    `<text x="${padL}" y="40" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeXml(subtitle)}</text>` +
    `<line x1="${padL}" y1="49" x2="${padR}" y2="49" stroke="#cbd5e1" stroke-width="1"/>` +
    rowMarkup +
    `<text x="${padL}" y="252" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">0B</text>` +
    `<text x="${Number((padL + (15 / maxB) * trackW).toFixed(1))}" y="252" text-anchor="middle" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">15B</text>` +
    `<text x="${padR}" y="252" text-anchor="end" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">32B</text>` +
    `<text x="${padL}" y="276" fill="#334155" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeXml(footer)}</text>` +
    `</svg>`
  );
}

async function main() {
  const specs = JSON.parse(readFileSync(SPECS_PATH, 'utf8'));
  const measured = JSON.parse(readFileSync(MEASURED_PATH, 'utf8'));
  const recMap = Object.fromEntries(measured.records.map((r) => [r.record_id, r]));

  const metalCapGib = Number(recMap['m4_16gb_metal_working_set'].metric_value);
  const measuredModelGb = 7.37;
  const measuredTokS = Number(recMap['m4_16gb_bonsai27b_opt_decode'].metric_value);

  mkdirSync(OUT_DIR, { recursive: true });

  const targets = [
    {
      base: 'dec2026-quant-size-vs-metal-cap-ja',
      width: 360,
      height: 308,
      svg: buildQuantSizeSvg({ lang: 'ja', specs, metalCapGib, measuredModelGb, measuredTokS }),
    },
    {
      base: 'dec2026-quant-size-vs-metal-cap-en',
      width: 360,
      height: 308,
      svg: buildQuantSizeSvg({ lang: 'en', specs, metalCapGib, measuredModelGb, measuredTokS }),
    },
    {
      base: 'dec2026-moe-active-vs-total-params-ja',
      width: 360,
      height: 290,
      svg: buildMoeParamsSvg({ lang: 'ja', specs }),
    },
    {
      base: 'dec2026-moe-active-vs-total-params-en',
      width: 360,
      height: 290,
      svg: buildMoeParamsSvg({ lang: 'en', specs }),
    },
  ];

  const browser = await chromium.launch();
  try {
    for (const item of targets) {
      const svgPath = join(OUT_DIR, `${item.base}.svg`);
      const pngPath = join(OUT_DIR, `${item.base}@2x.png`);
      writeFileSync(svgPath, item.svg + '\n', 'utf8');

      const ctx = await browser.newContext({
        viewport: { width: item.width, height: item.height },
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      await page.setContent(
        `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#ffffff;overflow:hidden;}svg{display:block;}</style></head><body>${item.svg}</body></html>`,
        { waitUntil: 'load' },
      );
      const rawPng = await page.screenshot({
        type: 'png',
        clip: { x: 0, y: 0, width: item.width, height: item.height },
      });
      const stripped = stripPngMetadata(rawPng);
      writeFileSync(pngPath, stripped);
      await ctx.close();
      console.log(`GENERATED: ${item.base}.svg & ${item.base}@2x.png (${item.width * 2}x${item.height * 2}, ${stripped.length} bytes)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
