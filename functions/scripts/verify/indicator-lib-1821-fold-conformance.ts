/**
 * indicator-lib-1821-fold-conformance.ts — same-series fold conformance
 * audit for the 2D promotion (task #1821, Blueprint #1817, Thread #1086).
 *
 * The contract (pinned in shared/st-two-day-bars.ts): every surface folds
 * its FULL daily series from the first bar — never a truncated slice. A
 * surface that folds a window starting mid-history lands on the opposite
 * parity phase and produces a completely different set of pair bars, so a
 * 2D signal would fire on different dates BE-vs-FE. This audit proves the
 * two live fold inputs are the same series:
 *
 *   FE fold input — chart.service.ts fetchSymbolBars: every
 *     `symbol-data/{symbol}/daily` year shard, concat, sort by `d`
 *     (replicated literally below — if the FE ever adds a bound or filter
 *     this replica must be updated, and that update IS the audit point).
 *   BE fold input — getCachedBarsFromSymbolData(symbol, '9999-12-31'):
 *     the nightly emitter's source; the far-future marketDate disables
 *     the `b.d <= marketDate` trim so it is the full-history series.
 *
 * Checks per symbol: non-empty series, identical first daily bar date,
 * identical series length, and an identical folded pair end-date set.
 * A self-test leg additionally proves the comparator FAILS on a
 * phase-shifted and a tail-truncated series — a conformance check that
 * can't fail is not a check (AC: mismatched parity FAILS loud).
 *
 * Usage:
 *   npx tsx scripts/verify/indicator-lib-1821-fold-conformance.ts
 *     run from functions/ — needs ADC (prod Firestore), read-only.
 *   SYMBOLS=SPY,QQQ,MSFT   override the default slice.
 *   PROJECT=rel-str        Firebase project override.
 *
 * PASS: every check prints PASS and the summary shows 0 failures.
 * FAIL: prints the divergence (which contract + first mismatched pair)
 *   and exits 1 — mismatched parity is a contract break, not a warning.
 */

import 'dotenv/config';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

import { getCachedBarsFromSymbolData } from '../../src/st-cloud-function/data-loader';
import { aggregateDailyToTwoDay, type OhlcLike } from '@st/two-day-bars';

const PROJECT_ID = process.env.PROJECT || 'rel-str';
const SYMBOLS = (process.env.SYMBOLS || 'SPY,QQQ,MSFT')
  .split(',')
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const FULL_HISTORY = '9999-12-31';

export interface FoldConformanceDiff {
  readonly name: string;
  readonly detail: string;
}

/**
 * Compare the FE-loaded and BE-loaded daily series end-to-end through the
 * fold. Returns every violation; an empty array means the two surfaces
 * fold the same series. Exported for the node:test pin (AC3 FAILS loud)
 * — importing this module does not run main().
 */
export function diffFoldedSeries(feDaily: readonly OhlcLike[], beDaily: readonly OhlcLike[]): FoldConformanceDiff[] {
  const diffs: FoldConformanceDiff[] = [];
  if (feDaily.length !== beDaily.length) {
    diffs.push({ name: 'daily-count', detail: `FE ${feDaily.length} vs BE ${beDaily.length}` });
  }
  if ((feDaily[0]?.d ?? null) !== (beDaily[0]?.d ?? null)) {
    diffs.push({ name: 'first-bar-date', detail: `FE ${feDaily[0]?.d} vs BE ${beDaily[0]?.d}` });
  }
  const fePairs = aggregateDailyToTwoDay([...feDaily]).map((b) => b.d);
  const bePairs = aggregateDailyToTwoDay([...beDaily]).map((b) => b.d);
  const firstBad = fePairs.findIndex((d, i) => d !== bePairs[i]);
  if (fePairs.length !== bePairs.length || firstBad !== -1) {
    diffs.push({
      name: 'pair-end-dates',
      detail: firstBad === -1
        ? `lengths diverge — FE ${fePairs.length} pairs vs BE ${bePairs.length} pairs`
        : `first divergence at pair ${firstBad}: FE ${fePairs[firstBad]} vs BE ${bePairs[firstBad]} (FE ${fePairs.length} pairs, BE ${bePairs.length} pairs)`,
    });
  }
  return diffs;
}

/**
 * Literal replica of the FE fold input — chart.service.ts fetchSymbolBars:
 * every `symbol-data/{symbol}/daily` year-shard doc, concat `bars`, sort
 * by `d`. If the FE query ever changes (bound, filter, different source),
 * update this replica — the audit exists to catch that drift.
 */
export async function fetchChartStoreDailySeries(db: Firestore, symbol: string): Promise<OhlcLike[]> {
  const yearShards = await db.collection('symbol-data').doc(symbol).collection('daily').get();
  const allDaily: OhlcLike[] = [];
  for (const shardDoc of yearShards.docs) {
    allDaily.push(...((shardDoc.data() as { bars?: OhlcLike[] }).bars ?? []));
  }
  allDaily.sort((a, b) => a.d.localeCompare(b.d));
  return allDaily;
}

async function main(): Promise<number> {
  if (getApps().length === 0) initializeApp({ projectId: PROJECT_ID });
  const db = getFirestore();

  let pass = 0;
  let fail = 0;
  const check = (name: string, ok: boolean, detail = ''): void => {
    if (ok) {
      pass++;
      console.log(`  PASS  ${name}`);
    } else {
      fail++;
      console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
    }
  };

  console.log(`fold-conformance audit — symbols: ${SYMBOLS.join(', ')} (project ${PROJECT_ID})\n`);

  for (const symbol of SYMBOLS) {
    const feDaily = await fetchChartStoreDailySeries(db, symbol);
    const { dailyBars: beDaily } = await getCachedBarsFromSymbolData(symbol, FULL_HISTORY);

    check(`${symbol}: both series non-empty`, feDaily.length > 0 && beDaily.length > 0,
      `FE ${feDaily.length} bars, BE ${beDaily.length} bars`);
    if (feDaily.length === 0 || beDaily.length === 0) continue;

    check(`${symbol}: identical first daily bar`, feDaily[0].d === beDaily[0].d,
      `FE ${feDaily[0].d} vs BE ${beDaily[0].d}`);
    check(`${symbol}: identical series length`, feDaily.length === beDaily.length,
      `FE ${feDaily.length} vs BE ${beDaily.length}`);
    const diffs = diffFoldedSeries(feDaily, beDaily);
    check(`${symbol}: identical folded pair end-date set`,
      !diffs.some((d) => d.name === 'pair-end-dates'),
      diffs.find((d) => d.name === 'pair-end-dates')?.detail ?? '');

    // Fail-loud self-test once per run — the comparator must reject a
    // phase-shifted series and a tail-truncated series, or the whole
    // audit silently reports PASS on a mismatch it can no longer see.
    if (symbol === SYMBOLS[0]) {
      check('SELF-TEST: offset-by-one fold input is rejected',
        diffFoldedSeries(feDaily.slice(1), feDaily).length > 0);
      check('SELF-TEST: tail-truncated fold input is rejected',
        diffFoldedSeries(feDaily.slice(0, -1), feDaily).length > 0);
    }
  }

  console.log(`\n${pass} PASS / ${fail} FAIL`);
  return fail > 0 ? 1 : 0;
}

const invokedDirectly =
  typeof process.argv[1] === 'string' &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedDirectly) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
