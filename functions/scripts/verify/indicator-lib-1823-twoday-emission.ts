/**
 * indicator-lib-1823-twoday-emission.ts — verify the nightly 2D emission
 * arm on live symbol-data (task #1823, Blueprint #1818, Thread #1086).
 *
 * `st-trend-rider.strategy` `execute()` — the exact function the Cloud
 * Task worker calls per symbol — now folds the loaded daily series
 * (shared `aggregateDailyToTwoDay`, start-anchored, end-dated pairs) and
 * runs V1/V2 last-bar detection on it with timeframe '2D'. This script
 * drives that real entry point on real prod bars and checks:
 *
 *   - SELF-TEST (offline, FAIL-loud): a synthetic firing fixture must
 *     emit `2D_ST_TREND_RIDER_V1_LONG` — the real-data legs pass
 *     vacuously on zero-signal nights, so without this leg a dead 2D
 *     arm would print all-PASS.
 *   - The 2D arm is gated on ≥45 FOLDED bars (≈90 daily — the #1088
 *     honest-zones precondition): when the folded count falls short,
 *     zero `2D_*` outputs are possible.
 *   - Every `2D_*` output carries a `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`
 *     signalType, `deriveTimeframe` resolves '2D' (the persisted record's
 *     `timeframe` field), `action` ∈ {LONG, SHORT}, and `barDate` is a
 *     real pair END date of the independently re-folded series.
 *   - Every emitted `2D_*` is a member of the unfiltered
 *     `detectAllStTrendRiderSignals` set restricted to the last index —
 *     the nightly arm is last-bar-only, not a full-series replay.
 *   - POST-DEPLOY leg (informational until the nightly runs): query
 *     `st-signals` for `timeframe == '2D'` docs; when present, every
 *     `barDate` must land on a pair end-date and every `signalType` on
 *     the 2D_* pattern. Zero docs pre-deploy is expected — reports
 *     informational, does not FAIL.
 *
 * Usage:
 *   npx tsx scripts/verify/indicator-lib-1823-twoday-emission.ts
 *     run from functions/ — needs ADC (prod Firestore), READ-ONLY.
 *   SYMBOLS=SPY,QQQ,MSFT   override the default slice.
 *   PROJECT=rel-str        Firebase project override.
 *
 * PASS: every check prints PASS and the summary shows 0 failures.
 */

import 'dotenv/config';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { getCachedBarsFromSymbolData } from '../../src/st-cloud-function/data-loader';
import { execute } from '../../src/st-cloud-function/strategies/st-trend-rider/st-trend-rider.strategy';
import { detectAllStTrendRiderSignals } from '../../src/st-cloud-function/strategies/signal-detection';
import { deriveTimeframe } from '../../src/st-cloud-function/signal-persister';
import { computeStTrendBands, type OHLCV } from '@st/trend-bands';
import { computeStZone } from '@st/zone';
import { computeStZoneV2 } from '@st/zone-v2';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';
import { ST_SIGNALS_ROOT } from '../../src/common/st-collections';

const PROJECT_ID = process.env.PROJECT || 'rel-str';
const SYMBOLS = (process.env.SYMBOLS || 'SPY,QQQ,MSFT')
  .split(',')
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const FULL_HISTORY = '9999-12-31';
const TWO_DAY_TYPE = /^2D_ST_TREND_RIDER_(V1|V2)_(LONG|SHORT)$/;

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function main(): Promise<number> {
  if (getApps().length === 0) initializeApp({ projectId: PROJECT_ID });
  // data-loader resolves its own Firestore via firebase-admin-init — the
  // app above satisfies its import-time init. Read-only: no writes.

  console.log(`#1823 nightly 2D emission audit — symbols: ${SYMBOLS.join(', ')} (project ${PROJECT_ID})\n`);

  // ── Self-test leg (offline, FAIL-loud) ──────────────────────────────────
  // Real-data legs below pass vacuously on zero-signal nights — the normal
  // case for last-bar-only emission. Drive execute() on a synthetic series
  // with a proven firing shape (spec fixture: 84-bar +1% drift, 8-bar −1%
  // pull, 4-bar +1% recovery → last folded pair upticks) so a dead 2D arm
  // can never print all-PASS.
  {
    let p = 100;
    const synthetic = Array.from({ length: 96 }, (_, i) => {
      const c = p * (i < 84 || i >= 92 ? 1.01 : 0.99);
      const bar = { open: p, high: Math.max(p, c) * 1.004, low: Math.min(p, c) * 0.996, close: c, volume: 0, date: `2026-01-0${(i % 9) + 1}` };
      p = c;
      return bar;
    });
    // Monotonic past dates so IBS is defined — same generator the spec uses.
    synthetic.forEach((b, i) => { b.date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10); });
    const selfTest = execute({ symbol: 'SELFTEST', marketDate: FULL_HISTORY, bars: synthetic }, { ibsThreshold: 0.5 });
    const fired = selfTest.filter((s) => s.signalType === '2D_ST_TREND_RIDER_V1_LONG');
    check('self-test: firing fixture emits 2D_ST_TREND_RIDER_V1_LONG (non-vacuous arm check)',
      fired.length === 1, `got: ${selfTest.filter((s) => s.signalType?.startsWith('2D_')).map((s) => s.signalType).join(', ') || 'nothing'}`);
  }
  console.log('');

  const pairDatesBySymbol = new Map<string, Set<string>>();
  for (const symbol of SYMBOLS) {
    const { dailyBars, weeklyBars, monthlyBars } = await getCachedBarsFromSymbolData(symbol, FULL_HISTORY);
    check(`${symbol}: series loaded`, dailyBars.length >= 90,
      `${dailyBars.length} daily — need ≥90 for the ≥45-folded gate`);
    if (dailyBars.length < 90) continue;

    // Independent re-fold for the date pins — execute() folds the same
    // raw series field-mapped (count-preserving → identical pairing).
    const folded = aggregateDailyToTwoDay(dailyBars);
    const pairDates = new Set(folded.map((b) => b.d));
    pairDatesBySymbol.set(symbol, pairDates);
    check(`${symbol}: ≥45 folded bars`, folded.length >= 45, `${folded.length}`);

    // The real nightly entry point — same shape the worker builds.
    const out = execute({
      symbol,
      marketDate: FULL_HISTORY,
      bars: dailyBars,
      weeklyBars,
      monthlyBars,
    }, {});
    const twoDay = out.filter((s) => s.signalType?.startsWith('2D_'));

    check(`${symbol}: every 2D_* output is a V1/V2 long/short type`,
      twoDay.every((s) => TWO_DAY_TYPE.test(s.signalType ?? '')),
      `bad: ${twoDay.find((s) => !TWO_DAY_TYPE.test(s.signalType ?? ''))?.signalType ?? 'none'}`);
    check(`${symbol}: deriveTimeframe maps 2D_* → '2D' (persisted timeframe field)`,
      twoDay.every((s) => deriveTimeframe(s.signalType ?? '') === '2D'));
    check(`${symbol}: every 2D_* barDate is a pair end-date`,
      twoDay.every((s) => pairDates.has(s.barDate)),
      `bad: ${twoDay.find((s) => !pairDates.has(s.barDate))?.barDate ?? 'none'}`);
    check(`${symbol}: every 2D_* has a LONG/SHORT action`,
      twoDay.every((s) => s.action === 'LONG' || s.action === 'SHORT'));

    // Last-bar-only pin: emitted 2D_* ⊆ detectAll set restricted to the
    // last folded index (normalized, folded — mirrors execute() internals).
    const ohlcv: OHLCV[] = folded.map((b) => ({
      open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v ?? 0, date: b.d,
    }));
    const bands = computeStTrendBands(ohlcv);
    const z1 = computeStZone(ohlcv, bands);
    const z2 = computeStZoneV2(ohlcv, bands);
    const lastIdx = ohlcv.length - 1;
    const possible = new Set([
      ...detectAllStTrendRiderSignals(z1.zone, z1.zone, ohlcv, 'V1', '2D', { threshold: 0.5 }),
      ...detectAllStTrendRiderSignals(z2.zone, z2.zone, ohlcv, 'V2', '2D', { threshold: 0.5 }),
    ].filter((s) => s.index === lastIdx).map((s) => s.signalType));
    check(`${symbol}: emitted 2D_* ⊆ last-pair detectable set`,
      twoDay.every((s) => possible.has(s.signalType ?? '')),
      `unexpected: ${twoDay.filter((s) => !possible.has(s.signalType ?? '')).map((s) => s.signalType)}`);
    console.log(`  ····  ${symbol}: ${dailyBars.length} daily → ${folded.length} 2D bars, ` +
      `${twoDay.length} 2D_* signal(s): ${twoDay.map((s) => s.signalType).join(', ') || 'none tonight'}`);
    if (twoDay.length === 0) {
      console.log(`        (no 2D signal on last pair — normal; last-bar-only nightly emission)\n`);
    } else {
      console.log('');
    }
  }

  // ── Post-deploy leg: persisted 2D_* records (informational pre-deploy) ──
  const db = getFirestore();
  let recordCount = 0;
  for (const symbol of SYMBOLS) {
    const snap = await db
      .collection(ST_SIGNALS_ROOT)
      .where('symbol', '==', symbol)
      .where('timeframe', '==', '2D')
      .get();
    recordCount += snap.size;
    if (snap.size === 0) continue;

    const pairDates = pairDatesBySymbol.get(symbol)
      ?? new Set(aggregateDailyToTwoDay(
        (await getCachedBarsFromSymbolData(symbol, FULL_HISTORY)).dailyBars
      ).map((b) => b.d));
    const docs = snap.docs.map((d) => d.data() as { signalType?: string; barDate?: string });
    check(`${symbol}: persisted 2D records carry valid types + pair end-dates`,
      docs.every((d) => TWO_DAY_TYPE.test(d.signalType ?? '') && pairDates.has(d.barDate ?? '')),
      `${snap.size} docs; bad: ${JSON.stringify(docs.find((d) => !TWO_DAY_TYPE.test(d.signalType ?? '') || !pairDates.has(d.barDate ?? ''))) ?? 'none'}`);
  }
  console.log(`  ····  st-signals timeframe='2D' docs: ${recordCount} (0 expected until first post-deploy nightly)\n`);

  console.log(`${pass} passed, ${fail} failed`);
  return fail === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error(e);
  process.exit(1);
});
