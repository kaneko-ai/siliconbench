/** clamp(0, round(val / max * 100), 100) with a zero-division guard. */
export function gaugePercent(value, max) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)));
}
