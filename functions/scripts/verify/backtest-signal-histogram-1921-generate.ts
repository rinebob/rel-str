/**
 * backtest-signal-histogram-1921-generate.ts — verification for task
 * #1921, the histogram generator + committed artifact
 * (Topic #1900, Blueprint #1917, Thread #1901).
 *
 * The helper halves are pinned by
 * scripts/analysis/signal-histogram-universe.spec.ts — this script proves
 * the REAL deliverable: `src/assets/data/signal-histogram.json` written by
 * the actual generator run, checked for contract shape and then
 * ground-truthed against live `st-signals` emission records.
 *
 * Legs:
 *   1. artifact shape — parses, version/generatedAt/signalTypes/universe/
 *      symbols/signals fields, every row's t a sorted non-empty set of
 *      registered type ids, registry snapshot matches the code registry,
 *      co-fire census counted, rows sorted by (d,s), every signaled symbol
 *      keyed in the attr table, attrs well-formed.
 *   2. ground truth — for 2 symbols (SPY + a second, default QQQ;
 *      override via SYMBOLS=), generated rows are compared to real
 *      `st-signals` docs (symbol, timeframe D, signalType contains
 *      ST_TREND_RIDER) inside the overlap window. Exact equality is NOT
 *      the contract: prod emits on the run-day PARTIAL bar each day
 *      (detectLastBarSignals, uptick detector only) while this artifact
 *      is a completed-bar recompute that also emits zero-cross rows —
 *      partial-bar evals and later bar revisions (dividend/split
 *      adjustments, repairs) shift or erase real-vs-generated dates.
 *      Gate: each CONFIRMED real doc must sit within ±5 calendar days of
 *      a same-direction generated row for ≥40% of a symbol's CONFIRMED
 *      docs (symbols with ≥3), and ≥50% overall — a broken pipeline
 *      scores ~0, healthy drift runs ~50–100%. INTERIM-doc misses and
 *      generated-only rows are INFO (structural). Today's developing
 *      bar is excluded (IBS wall-clock caveat).
 *   3. universe counts sanity — resolved ≤ union, signals non-empty.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts
 *     needs ADC (prod reads only). ART=<path> overrides the artifact
 *     path; SYMBOLS=SPY,QQQ overrides the spot-check pair.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending check + detail, exits 1.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGNAL_HISTOGRAM_ARTIFACT_VERSION, SIGNAL_HISTOGRAM_TYPES } from '@st/histogram-artifact';
import type { SignalHistogramArtifact, SignalHistogramRow } from '@st/histogram-artifact';
import { db } from '../../src/firebase-admin-init';
import { ST_SIGNALS_ROOT } from '../../src/common/st-collections';

let failures = 0;
const ok = (name: string) => console.log(`  OK  ${name}`);
const fail = (name: string, detail: string) => {
  failures++;
  console.log(`  FAIL ${name}\n${detail}`);
};

const ART = process.env.ART || '../src/assets/data/signal-histogram.json';
const SPOT = (process.env.SYMBOLS || 'SPY,QQQ').split(',').map((s) => s.trim().toUpperCase());
const TODAY = new Date().toISOString().slice(0, 10);

async function main() {
  console.log('— leg 1: committed artifact shape —');

  const artifact = JSON.parse(readFileSync(ART, 'utf-8')) as SignalHistogramArtifact;
  try {
    assert.equal(artifact.version, SIGNAL_HISTOGRAM_ARTIFACT_VERSION);
    assert.ok(!Number.isNaN(Date.parse(artifact.generatedAt)), 'generatedAt not ISO');
    assert.ok(artifact.universe.resolved > 0, 'resolved=0');
    assert.ok(artifact.signals.length > 0, 'signals empty');
    for (const r of artifact.signals) {
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(r.d), `bad date ${r.d}`);
      assert.ok(r.dir === 'long' || r.dir === 'short', `bad dir ${r.dir}`);
      assert.ok(artifact.symbols[r.s], `row symbol ${r.s} not in attr table`);
      // v2 (#1980/#1981): every row carries a sorted, non-empty co-fire set.
      assert.ok(Array.isArray(r.t) && r.t.length >= 1, `row ${r.s}|${r.d}|${r.dir} missing t`);
      assert.deepEqual([...r.t].sort(), r.t, `row ${r.s}|${r.d}|${r.dir} t not sorted`);
    }
    for (const [s, a] of Object.entries(artifact.symbols)) {
      assert.ok(typeof a.sector === 'string', `${s} sector`);
      assert.ok(typeof a.industry === 'string', `${s} industry`);
      assert.ok(typeof a.marketCapTier === 'string', `${s} marketCapTier`);
      assert.ok(Array.isArray(a.lists), `${s} lists`);
    }
    ok(`contract shape — ${artifact.signals.length} rows, ${Object.keys(artifact.symbols).length} symbols`);
  } catch (e) { fail('artifact contract', String(e)); }

  try {
    // v2 (#1980/#1981): registry snapshot on the artifact; co-fire rows exist.
    assert.deepEqual(artifact.signalTypes, [...SIGNAL_HISTOGRAM_TYPES],
      'signalTypes snapshot != registry');
    const registered = new Set(SIGNAL_HISTOGRAM_TYPES.map((t) => t.id));
    const coFired = artifact.signals.filter((r) => r.t.length > 1);
    const unregistered = artifact.signals.filter((r) => r.t.some((id) => !registered.has(id)));
    assert.ok(coFired.length > 0, 'no co-fired (t.length>1) rows — merge never exercised');
    assert.equal(unregistered.length, 0,
      `rows carry unregistered type ids: ${[...new Set(unregistered.flatMap((r) => r.t.filter((id) => !registered.has(id))))].join(',')}`);
    ok(`signalTypes registry snapshot + ${coFired.length} co-fired rows, all ids registered`);
  } catch (e) { fail('v2 signalTypes/co-fire', String(e)); }

  try {
    const sorted = [...artifact.signals].sort((a, b) => a.d.localeCompare(b.d) || a.s.localeCompare(b.s));
    assert.deepEqual(artifact.signals.map((r) => `${r.d}|${r.s}|${r.dir}`),
                     sorted.map((r) => `${r.d}|${r.s}|${r.dir}`));
    const keys = artifact.signals.map((r) => `${r.s}|${r.d}|${r.dir}`);
    assert.equal(new Set(keys).size, keys.length, 'duplicate rows');
    ok('rows sorted by (d, s), fully deduped');
  } catch (e) { fail('sort/dedupe', String(e)); }

  console.log(`  universe: ${JSON.stringify(artifact.universe)} | date range: ${artifact.signals[0]?.d} → ${artifact.signals[artifact.signals.length - 1]?.d}`);

  console.log(`— leg 2: ground truth vs st-signals (${SPOT.join(', ')}) —`);

  const daysBetween = (a: string, b: string) =>
    Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
  const NEAR_DAYS = 5;
  let confTotal = 0;
  let confCovered = 0;

  for (const symbol of SPOT) {
    const genRows: SignalHistogramRow[] = artifact.signals
      .filter((r) => r.s === symbol && r.d < TODAY);
    const snap = await db.collection(ST_SIGNALS_ROOT).where('symbol', '==', symbol).get();
    // (barDate|dir) → status; a key with any CONFIRMED doc counts CONFIRMED.
    const real = new Map<string, 'CONFIRMED' | 'INTERIM'>();
    for (const d of snap.docs) {
      const data = d.data() as { signalType?: string; timeframe?: string; barDate?: string; direction?: string; status?: string };
      if (!(data.signalType ?? '').includes('ST_TREND_RIDER')) continue;
      if (data.timeframe !== 'D') continue;
      if (!data.barDate || data.barDate >= TODAY) continue;
      const key = `${data.barDate}|${(data.direction ?? '').toLowerCase()}`;
      if (data.status === 'CONFIRMED' || !real.has(key)) {
        real.set(key, data.status === 'CONFIRMED' ? 'CONFIRMED' : 'INTERIM');
      }
    }
    if (real.size === 0) { console.log(`  ${symbol}: no real st-signals docs — skipped`); continue; }

    const windowStart = [...real.keys()].map((k) => k.split('|')[0]).sort()[0];
    const genInWindow = genRows.filter((r) => r.d >= windowStart);
    const nearest = (date: string, dir: string) => {
      const dists = genRows.filter((g) => g.dir === dir).map((g) => Math.abs(daysBetween(g.d, date)));
      return dists.length ? Math.min(...dists) : Infinity;
    };
    const genKeys = new Set(genInWindow.map((r) => `${r.d}|${r.dir}`));
    const extra = [...genKeys].filter((k) => !real.has(k));
    const nearForKey = (k: string) => {
      const [date, dir] = k.split('|');
      return nearest(date, dir);
    };

    const conf = [...real.entries()].filter(([, st]) => st === 'CONFIRMED');
    const interimMisses = [...real.entries()]
      .filter(([k, st]) => st === 'INTERIM' && nearForKey(k) > NEAR_DAYS);
    const confMisses = conf.filter(([k]) => nearForKey(k) > NEAR_DAYS);
    const confExact = conf.filter(([k]) => nearForKey(k) === 0).length;
    const cov = conf.length ? Math.round((100 * (conf.length - confMisses.length)) / conf.length) : 0;
    confTotal += conf.length;
    confCovered += conf.length - confMisses.length;

    console.log(`  ${symbol}: real=${real.size} keys (≥${windowStart}) | CONFIRMED ${conf.length}: exact=${confExact} near±${NEAR_DAYS}d=${conf.length - confExact - confMisses.length} miss=${confMisses.length} → ${cov}% covered | INTERIM keys=${real.size - conf.length} missed=${interimMisses.length} | gen-extra=${extra.length}`);
    if (conf.length >= 3 && cov < 40) {
      fail(`${symbol} CONFIRMED coverage ${cov}% < 40%`,
        `CONFIRMED real docs with no same-direction generated row within ±${NEAR_DAYS}d:\n${confMisses.slice(0, 10).map(([k]) => `    ${k}`).join('\n')}`);
    } else {
      ok(`${symbol} CONFIRMED coverage ${cov}% (n=${conf.length})`);
    }
    if (confMisses.length) {
      console.log(`  ${symbol} INFO: ${confMisses.length} CONFIRMED keys unmatched (partial-bar eval / bar-revision drift): ${confMisses.slice(0, 8).map(([k]) => k).join(', ')}`);
    }
    if (interimMisses.length) {
      console.log(`  ${symbol} INFO: ${interimMisses.length} INTERIM keys unmatched (expected — fired intraday on a developing bar): ${interimMisses.slice(0, 8).map(([k]) => k).join(', ')}`);
    }
    if (extra.length) {
      console.log(`  ${symbol} INFO: ${extra.length} generated rows with no real doc (zero-cross rows + prod partial-bar skips): ${extra.slice(0, 5).join(', ')}`);
    }
  }

  try {
    const cov = confTotal ? Math.round((100 * confCovered) / confTotal) : 0;
    assert.ok(confTotal === 0 || cov >= 50,
      `overall CONFIRMED coverage ${cov}% (${confCovered}/${confTotal}) < 50% — generated dates do not track the real emission record`);
    ok(`overall CONFIRMED coverage ${cov}% (${confCovered}/${confTotal}) within ±${NEAR_DAYS}d`);
  } catch (e) { fail('overall CONFIRMED coverage', String(e)); }

  console.log('— leg 3: universe counts sanity —');

  try {
    assert.ok(artifact.universe.resolved <= artifact.universe.primary + artifact.universe.secondary + artifact.universe.optionsEnabled,
      'resolved > source sum');
    assert.ok(Object.keys(artifact.symbols).length >= artifact.universe.resolved,
      'attr table smaller than resolved count');
    ok('resolved ≤ union; attr table covers universe');
  } catch (e) { fail('universe counts', String(e)); }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
