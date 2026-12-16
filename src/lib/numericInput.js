/**
 * Boundary-value guard shared by every calculator.
 *
 * createNumeric() is deliberately self-contained (no outer references) so the
 * same source can be serialized into `is:inline` page scripts via
 * inlineNumericRuntime().
 */
export function createNumeric() {
  const METAL_LIMIT_GIB = 12.42;

  function normalizeNumericText(raw) {
    if (raw === null || raw === undefined) return '';
    return String(raw)
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[．。]/g, '.')
      .replace(/[－ー−‐]/g, '-')
      .replace(/＋/g, '+')
      .replace(/[,，、\s\u3000]/g, '');
  }

  /**
   * Returns a finite number inside [min, max]. Empty, NaN and ±Infinity input
   * falls back; out-of-range input is clamped.
   */
  function sanitizeNumber(raw, opts) {
    const o = opts || {};
    const min = typeof o.min === 'number' ? o.min : 0;
    const max = typeof o.max === 'number' ? o.max : Number.MAX_SAFE_INTEGER;
    const fallback = typeof o.fallback === 'number' && Number.isFinite(o.fallback) ? o.fallback : min;
    let n;
    if (typeof raw === 'number') {
      n = raw;
    } else {
      const text = normalizeNumericText(raw);
      n = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
    }
    if (!Number.isFinite(n)) n = fallback;
    return Math.min(max, Math.max(min, n));
  }

  /** Division that never yields NaN/Infinity. */
  function safeDivide(numerator, denominator, fallback) {
    const fb = typeof fallback === 'number' ? fallback : 0;
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return fb;
    const q = numerator / denominator;
    return Number.isFinite(q) ? q : fb;
  }

  /** 'swap' strictly above the limit (default: measured 12.42 GiB), else 'fit'. */
  function memoryPressureState(neededGiB, limitGiB) {
    const limit = typeof limitGiB === 'number' && Number.isFinite(limitGiB) && limitGiB > 0 ? limitGiB : METAL_LIMIT_GIB;
    const needed = sanitizeNumber(neededGiB, { min: 0, fallback: 0 });
    return needed > limit ? 'swap' : 'fit';
  }

  return { METAL_LIMIT_GIB, normalizeNumericText, sanitizeNumber, safeDivide, memoryPressureState };
}

const api = createNumeric();
export const METAL_LIMIT_GIB = api.METAL_LIMIT_GIB;
export const normalizeNumericText = api.normalizeNumericText;
export const sanitizeNumber = api.sanitizeNumber;
export const safeDivide = api.safeDivide;
export const memoryPressureState = api.memoryPressureState;

/** Source for `<script is:inline set:html={...}>` on pages that cannot import modules. */
export function inlineNumericRuntime() {
  return `window.SBNumeric=(${createNumeric.toString()})();`;
}
