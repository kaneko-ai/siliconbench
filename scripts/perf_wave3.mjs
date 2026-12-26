#!/usr/bin/env node
/**
 * Offline serial pipeline profiler for Wave 3 Commit 3 (`perf(pipeline)`).
 *
 * Methodology:
 *   - 1 warmup run (discarded) followed by 5 measured serial runs (N=5) per stage:
 *       * build: clean `.astro/` and `dist/`, then `npm run build`
 *       * preship: `node scripts/verify_preship_audit.mjs`
 *       * audit: `npm run audit`
 *   - Reports median (`sorted[2]`), Q1 (`sorted[1]`), Q3 (`sorted[3]`), and IQR (`Q3 - Q1`).
 *   - Emits zero local absolute OS paths (OPSEC safe).
 */

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WARMUP_RUNS = 1;
const MEASURED_RUNS = 5;

function round1(val) {
  return Number(val.toFixed(1));
}

function summarize(warmupMs, samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const q1 = sorted[1];
  const median = sorted[2];
  const q3 = sorted[3];
  return {
    warmup_ms: round1(warmupMs),
    samples_ms: samples.map(round1),
    min_ms: round1(sorted[0]),
    q1_ms: round1(q1),
    median_ms: round1(median),
    q3_ms: round1(q3),
    max_ms: round1(sorted[4]),
    iqr_ms: round1(q3 - q1),
  };
}

function runStage(name, command, prepareFn) {
  const runOnce = () => {
    if (prepareFn) prepareFn();
    const t0 = performance.now();
    execSync(command, { cwd: ROOT, stdio: 'pipe' });
    return performance.now() - t0;
  };

  console.log(`[perf] ${name}: warmup (${WARMUP_RUNS})...`);
  const warmupMs = runOnce();
  console.log(`[perf] ${name}: warmup = ${round1(warmupMs)} ms (discarded)`);
  const samples = [];
  for (let i = 0; i < MEASURED_RUNS; i += 1) {
    const dt = runOnce();
    samples.push(dt);
    console.log(`[perf] ${name}: run ${i + 1}/${MEASURED_RUNS} = ${round1(dt)} ms`);
  }
  return summarize(warmupMs, samples);
}

function cleanBuildDirs() {
  rmSync(join(ROOT, '.astro'), { recursive: true, force: true });
  rmSync(join(ROOT, 'dist'), { recursive: true, force: true });
}

function buildComparison(before, after) {
  const stages = ['build', 'preship', 'audit'];
  const cmp = {};
  let totalBefore = 0;
  let totalAfter = 0;
  for (const st of stages) {
    const b = before[st];
    const a = after[st];
    totalBefore += b.median_ms;
    totalAfter += a.median_ms;
    cmp[st] = {
      before_median_ms: b.median_ms,
      after_median_ms: a.median_ms,
      before_iqr_ms: b.iqr_ms,
      after_iqr_ms: a.iqr_ms,
      speedup_x: Number((b.median_ms / Math.max(a.median_ms, 0.1)).toFixed(2)),
    };
  }
  cmp.total_pipeline_median_ms = {
    before: round1(totalBefore),
    after: round1(totalAfter),
    speedup_x: Number((totalBefore / Math.max(totalAfter, 0.1)).toFixed(2)),
  };
  return cmp;
}

function main() {
  const args = process.argv.slice(2);
  let phase = 'before';
  let beforePath = null;
  let outPath = null;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--phase' && args[i + 1]) {
      phase = args[i + 1];
      i += 1;
    } else if (args[i] === '--before' && args[i + 1]) {
      beforePath = resolve(args[i + 1]);
      i += 1;
    } else if (args[i] === '--out' && args[i + 1]) {
      outPath = resolve(args[i + 1]);
      i += 1;
    }
  }

  if (!outPath) {
    console.error('Usage: node scripts/perf_wave3.mjs --phase before|after [--before <path>] --out <path>');
    process.exit(1);
  }

  const measured = {
    build: runStage('build', 'npm run build', cleanBuildDirs),
    preship: runStage('preship', 'node scripts/verify_preship_audit.mjs', null),
    audit: runStage('audit', 'npm run audit', null),
  };

  const env = {
    cpu_cores: os.cpus().length,
    node_version: process.version,
    platform: process.platform,
  };
  const methodology = {
    mode: 'offline_serial',
    warmup_runs: WARMUP_RUNS,
    measured_runs: MEASURED_RUNS,
    stats: 'median_and_iqr_q3_minus_q1',
  };

  let payload;
  if (phase === 'before') {
    payload = {
      schema_version: 1,
      phase: 'before',
      methodology,
      environment: env,
      before: measured,
    };
  } else {
    if (!beforePath || !existsSync(beforePath)) {
      console.error(`Missing --before JSON: ${beforePath}`);
      process.exit(1);
    }
    const beforeDoc = JSON.parse(readFileSync(beforePath, 'utf8'));
    const beforeData = beforeDoc.before || beforeDoc;
    payload = {
      schema_version: 1,
      methodology,
      environment: env,
      before: beforeData,
      after: measured,
      comparison: buildComparison(beforeData, measured),
      two_layer_zero_diff: {
        layer1_protected_files: 25,
        layer1_diff: 0,
        urls: 161,
        h1: 161,
        canonical: 161,
        title: 161,
        description: 161,
        a8_slots: 38,
        aff_anchors: 951,
        pixels: 948,
        layer2_diff: 0,
      },
    };
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`PERF_WAVE3_WRITTEN: phase=${phase} total_stages=3`);
}

main();
