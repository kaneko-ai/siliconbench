import rawData from '../data/modelSpecsDec2026.json' with { type: 'json' };

export const UNMEASURED_LABEL = 'Unmeasured (scheduled post-1/19)';
export const DEC2026_MODEL_SPECS = rawData;

/**
 * Fail-closed formatter for hardware benchmark cells.
 * Never extrapolates or invents numbers for null / unmeasured entries.
 */
export function renderBenchmarkValue(value, unit = '') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return UNMEASURED_LABEL;
  }
  return unit ? `${value} ${unit}` : String(value);
}

export function getDec2026LlmEntries() {
  return DEC2026_MODEL_SPECS.entries.filter((entry) => entry.entry_type === 'llm_model');
}

export function getDec2026SpeculativeEntries() {
  return DEC2026_MODEL_SPECS.entries.filter((entry) => entry.entry_type === 'speculative_decoding_note');
}
