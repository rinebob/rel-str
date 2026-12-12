/**
 * data-pipeline-1941-weekly-dedup.ts — verification for task #1941, the SDS
 * weekly/monthly period-dedup fix (Topic #1937).
 *
 * Bug: `sds-worker-core.ts` `writeMergedFlatDoc` merged weekly/monthly bars
 * keyed by calendar date only — no `dedupByPeriod` — so SA's daily re-dating
 * of the same incomplete weekly/monthly bar accumulated one stored bar per
 * trading day per period (~915/928 weekly docs showed the duplicate-tail
 * pattern at triage). Fix applies `dedupByPeriod(merged, isoWeekKey|monthKey)`
 * exactly as the older `writeWeeklyMonthlyBars` path already did.
 *
 * Note on the audit count: the intraday W/M refresh writer
 * (`writeWeeklyMonthlyBars`) already dedups, so it sweeps the SDS worker's
 * accumulation on its next run — leg 2's dup count can legitimately read 0
 * depending on which writer ran last. The SDS gap still let dup bars live
 * between the SDS write and the next intraday sweep; both writers now
 * enforce the same invariant.
 *
 * Unit seam is pinned by tests/functions/sds-worker-core.test.ts — this
 * script confirms the REAL doc the fix will next write: it reads actual prod
 * `symbol-data/{SYM}/weekly|monthly/all` docs and replays the new write
 * sequence (merge → dedupByPeriod) in memory, asserting the result has one
 * bar per period with the latest-dated survivor. Read-only — nothing is
 * written to prod; the accumulation itself heals on the next real SDS run.
 *
 * Legs:
 *   1. seam self-test (no env) — mergeBars + dedupByPeriod on a synthetic
 *      replica of the accumulated bug (two stale same-week bars + one
 *      incoming bar) yields exactly one bar per period, survivor carries the
 *      latest date's values; monthly variant; a deliberately-wrong
 *      expectation proves FAIL-loud.
 *   2. prod audit + replay (ADC, read-only) — count weekly/monthly docs with
 *      duplicate period bars (the accumulated damage), then replay
 *      merge+dedup on each stored doc and FAIL if the result does not have
 *      exactly one bar per period or the survivor is not the latest-dated.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-1941-weekly-dedup.ts [--all] [--sample N]
 *     default: ~50-symbol sample incl. known-dup symbols (run-all friendly)
 *     --all: scan every symbol-data doc (~5 min)
 *     needs ADC for leg 2 (prod Firestore reads only).
 *   SKIP_LIVE=true   run only the no-env seam leg.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import assert from 'node:assert/strict';
import { db } from '../../src/firebase-admin-init';
import {
  mergeBars,
  dedupByPeriod,
  isoWeekKey,
  monthKey,
} from '../../src/symbol-data-sync/symbol-data-bar-helpers';
import type { OhlcBar } from '../../src/common/market-data-types';

const SKIP_LIVE = process.env.SKIP_LIVE === 'true';
const ALL = process.argv.includes('--all');
const sampleIdx = process.argv.indexOf('--sample');
const SAMPLE_N = sampleIdx >= 0 ? Number(process.argv[sampleIdx + 1]) : 50;

const b = (d: string, c: number): OhlcBar => ({ d, o: c - 1, h: c + 2, l: c - 2, c });

function leg1() {
  console.log('--- leg 1: seam self-test (merge + dedupByPeriod) ---');

  // Replicates the prod accumulation: two stale same-ISO-week bars plus an
  // incoming bar re-dated forward — the new write path must keep one bar
  // per period with the latest-dated survivor.
  const existing = [b('2026-01-16', 98), b('2026-01-20', 103), b('2026-01-22', 109)];
  const incoming = [b('2026-01-23', 111)];
  const out = dedupByPeriod(mergeBars(existing, incoming), isoWeekKey);
  assert.deepEqual(out.map((x) => x.d), ['2026-01-16', '2026-01-23']);
  assert.equal(out[1].c, 111);
  console.log('  OK weekly: same-ISO-week bars collapse to latest-dated');

  const mOut = dedupByPeriod(mergeBars([b('2025-12-31', 94), b('2026-01-15', 103), b('2026-01-22', 109)], [b('2026-01-30', 111)]), monthKey);
  assert.deepEqual(mOut.map((x) => x.d), ['2025-12-31', '2026-01-30']);
  console.log('  OK monthly: same-month bars collapse to latest-dated');

  // FAIL-loud proof: an intentionally wrong expectation throws.
  assert.throws(() => assert.deepEqual(out.map((x) => x.d), ['2026-01-16', '2026-01-20', '2026-01-23']));
  console.log('  OK fail-loud: wrong expectation throws');
}

function countDupPeriods(bars: OhlcBar[], key: (d: string) => string): number {
  const seen = new Map<string, number>();
  for (const x of bars) seen.set(key(x.d), (seen.get(key(x.d)) ?? 0) + 1);
  let dup = 0;
  for (const n of seen.values()) if (n > 1) dup++;
  return dup;
}

function replayCheck(sym: string, interval: 'weekly' | 'monthly', bars: OhlcBar[], key: (d: string) => string): string | null {
  const out = dedupByPeriod(mergeBars(bars, []), key);
  const groups = new Map<string, OhlcBar>();
  for (const x of out) {
    const k = key(x.d);
    if (groups.has(k)) return `${sym}/${interval}: period ${k} still has >1 bar after dedup`;
    groups.set(k, x);
  }
  for (const x of bars) {
    const k = key(x.d);
    const survivor = groups.get(k);
    if (survivor && x.d > survivor.d) return `${sym}/${interval}: survivor ${survivor.d} is not latest-dated in period ${k} (saw ${x.d})`;
  }
  return null;
}

async function leg2() {
  console.log('--- leg 2: prod audit + in-memory replay (read-only) ---');
  const col = db.collection('symbol-data');
  const all = (await col.select().get()).docs.map((d) => d.id);
  const known = ['GOOG', 'QQQ', 'AAPL', 'TSLA', 'MSFT'];
  const rest = all.filter((s) => !known.includes(s));
  const syms = ALL ? all : [...known, ...rest.slice(0, Math.max(0, SAMPLE_N - known.length))];
  console.log(`  scanning ${syms.length} symbol-data docs${ALL ? ' (all)' : ` (sample; --all for full)`}...`);

  let docsWithDups = 0;
  let barsDropped = 0;
  const examples: string[] = [];
  const failures: string[] = [];
  const CHUNK = 40;

  for (let i = 0; i < syms.length; i += CHUNK) {
    await Promise.all(syms.slice(i, i + CHUNK).map(async (sym) => {
      try {
        const root = col.doc(sym);
        const [wSnap, mSnap] = await Promise.all([
          root.collection('weekly').doc('all').get(),
          root.collection('monthly').doc('all').get(),
        ]);
        for (const [snap, interval, key] of [
          [wSnap, 'weekly', isoWeekKey],
          [mSnap, 'monthly', monthKey],
        ] as const) {
          const bars: OhlcBar[] = snap.exists ? (snap.data()?.bars ?? []) : [];
          const dupPeriods = countDupPeriods(bars, key);
          if (dupPeriods > 0) {
            docsWithDups++;
            barsDropped += bars.length - dedupByPeriod(bars, key).length;
            if (examples.length < 8) {
              const dups = bars.filter((x) => bars.some((y) => y !== x && key(y.d) === key(x.d)));
              examples.push(`${sym}/${interval}: ${dupPeriods} dup period(s), e.g. [${dups.slice(-3).map((x) => x.d).join(', ')}]`);
            }
          }
          const err = replayCheck(sym, interval, bars, key);
          if (err) failures.push(err);
        }
      } catch (e: any) {
        failures.push(`${sym}: read error ${e?.message?.slice(0, 120)}`);
      }
    }));
  }

  console.log(`  doc/interval pairs with duplicate period bars: ${docsWithDups} (bars the next write will drop: ${barsDropped})`);
  examples.forEach((e) => console.log(`    ${e}`));

  if (failures.length) {
    failures.slice(0, 10).forEach((f) => console.log(`  FAIL ${f}`));
    console.log(`FAIL — ${failures.length} replay/read failure(s)`);
    process.exit(1);
  }
  console.log('  OK replay: every stored doc dedups to exactly one bar per period, latest-dated survivor');
}

async function main() {
  leg1();
  if (SKIP_LIVE) {
    console.log('SKIP_LIVE=true — skipping leg 2');
  } else {
    await leg2();
  }
  console.log('PASS');
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
