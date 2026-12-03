/**
 * #1088 — D-vs-2D ST Trend Rider signal-count analysis (offline).
 *
 * Decision input for Thread #1086 / #1089: does running the merged-family
 * zone detectors on 2-trading-day bars cut signal noise vs daily — and at
 * what timing cost?
 *
 * Pipeline per symbol (mirrors the nightly composition): daily bars
 * (symbol-data cache) ──► computeIndicatorInterval ──►
 * generateZoneSignals(V1,V2) = uptick + zero-cross candidates → IBS
 * partition → {emitted, suppressed} — and the same on
 * aggregateDailyToTwoDay(bars). Differences from prod worth knowing: the
 * nightly emitter also requires ≥45 daily && ≥30 weekly bars (this script
 * gates on ≥90 daily only — stricter, never looser), and the IBS
 * partition uses wall-clock now like prod, so results on today's
 * developing bar vary marginally by run time.
 *
 * Output: per-symbol counts D vs 2D, drop/new-match accounting, and the
 * per-signal day-shift (a Monday daily fire lands on the Mon-Tue pair
 * dated Tuesday → +1). 2D uses timeframe 'D' — daily-grain family; the
 * real signal types are #1089's call.
 *
 * Usage:
 *   npx tsx functions/scripts/two-day-signal-count-1088.ts
 *   SYMBOLS=SPY,QQQ,AAPL  npx tsx ...   (override the default slice)
 *   ALL=1                 npx tsx ...   (every symbol-data doc — slow)
 *   DETAIL=1              npx tsx ...   (per-signal match/drop/new lines)
 *   BACK_DAYS=4           npx tsx ...   (symmetric match window — a 2D
 *                                        fire may also PREDATE its daily
 *                                        counterpart on path-dependent
 *                                        zones; default 0 = forward-only)
 *   PROJECT=rel-str       npx tsx ...   (Firebase project override)
 */
import 'dotenv/config';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { getCachedBarsFromSymbolData } from '../src/st-cloud-function/data-loader';
import {
  computeIndicatorInterval,
  generateZoneSignals,
} from '../src/st-cloud-function/indicator-computation';
import type { IndicatorSignalMarker } from '../src/st-cloud-function/indicator-computation';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';

const PROJECT_ID = process.env.PROJECT || 'rel-str';
if (getApps().length === 0) initializeApp({ projectId: PROJECT_ID });

// Representative slice: liquid ETFs + high-beta names + a few slower movers.
const DEFAULT_SYMBOLS = [
  'SPY', 'QQQ', 'IWM', 'DIA', 'XLF', 'SMH',
  'AAPL', 'MSFT', 'NVDA', 'AMD', 'TSLA', 'AMZN', 'META', 'GOOGL',
  'JPM', 'XOM', 'GLD', 'TLT',
];
const SYMBOLS = process.env.SYMBOLS
  ? process.env.SYMBOLS.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
  : DEFAULT_SYMBOLS;
const ALL = process.env.ALL === '1';
const DETAIL = process.env.DETAIL === '1';
const MATCH_WINDOW_DAYS = 7;   // calendar days a 2D fire may lag its daily counterpart
const BACK_DAYS = Number(process.env.BACK_DAYS ?? 0); // and may precede it (sensitivity check)

type Sig = Pick<IndicatorSignalMarker, 'd' | 'direction'>;

interface MatchPair { dDate: string; tDate: string; shift: number }

interface MatchRow {
  matched: number;      // daily sig with a same dir 2D sig within window
  dropped: number;      // daily sig with no 2D counterpart (the noise cut)
  added: number;        // 2D sig with no daily counterpart (pair artifacts)
  shifts: number[];     // calendar-day deltas on matched pairs
  pairs: MatchPair[];   // matched (dDate → tDate) for DETAIL output
  addedDates: string[]; // unmatched 2D fire dates for DETAIL output
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

// Greedy nearest-match, forward-biased unless BACK_DAYS widens the window
// backward — a daily fire claims the closest unconsumed same-direction
// 2D fire within [−BACK_DAYS, +MATCH_WINDOW_DAYS].
function compareVersion(daily: Sig[], twoDay: Sig[]): MatchRow {
  const row: MatchRow = { matched: 0, dropped: 0, added: 0, shifts: [], pairs: [], addedDates: [] };
  const used = new Set<number>();
  for (const d of daily) {
    let best = -1;
    let bestDiff = MATCH_WINDOW_DAYS + 1;
    twoDay.forEach((t, i) => {
      if (used.has(i) || t.direction !== d.direction) return;
      const diff = dayDiff(d.d, t.d);
      if (diff >= -BACK_DAYS && Math.abs(diff) < Math.abs(bestDiff)) { best = i; bestDiff = diff; }
    });
    if (best >= 0) {
      used.add(best);
      row.matched++;
      row.shifts.push(bestDiff);
      row.pairs.push({ dDate: d.d, tDate: twoDay[best].d, shift: bestDiff });
    } else row.dropped++;
  }
  row.addedDates = twoDay.filter((_, i) => !used.has(i)).map((t) => t.d);
  row.added = row.addedDates.length;
  return row;
}

const stats = (xs: number[]) => {
  if (xs.length === 0) return { avg: 0, med: 0 };
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    avg: xs.reduce((s, x) => s + x, 0) / xs.length,
    med: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
  };
};

async function main(): Promise<void> {
  // UTC date is intentional — the loader trims to <= marketDate, so an
  // over-inclusive bound is safe and run-time differences stay marginal.
  const marketDate = new Date().toISOString().slice(0, 10);
  const symbols = ALL
    ? (await getFirestore().collection('symbol-data').listDocuments()).map((r) => r.id)
    : SYMBOLS;
  const windowLabel = BACK_DAYS > 0 ? `−${BACK_DAYS}/+${MATCH_WINDOW_DAYS}d` : `+${MATCH_WINDOW_DAYS}d`;
  console.log(`\nD vs 2D Trend Rider signal-count analysis — ${marketDate}`);
  console.log(`Symbols: ${symbols.length} | match window ${windowLabel} | merged family (uptick+zero-cross), IBS-partitioned\n`);

  const header = 'symbol      D_V1  2D_V1  D_V2  2D_V2  D_tot  2D_tot   Δ%    match  drop  new  shift_avg  shift_med';
  console.log(header);
  console.log('-'.repeat(header.length));

  const totals = { dV1: 0, tV1: 0, dV2: 0, tV2: 0, matched: 0, dropped: 0, added: 0, shifts: [] as number[], processed: 0, skipped: 0 };

  for (const symbol of symbols) {
    try {
      const { dailyBars } = await getCachedBarsFromSymbolData(symbol, marketDate);
      // ≥90 keeps ≥45 2D bars for honest zones — stricter than prod's
      // ≥45-daily gate, so every counted symbol is one prod would emit.
      if (dailyBars.length < 90) {
        totals.skipped++;
        console.log(`${symbol.padEnd(11)} SKIP — ${dailyBars.length === 0 ? 'no symbol-data cache' : `only ${dailyBars.length} daily bars`}`);
        continue;
      }
      const twoDayBars = aggregateDailyToTwoDay(dailyBars);

      const dData = computeIndicatorInterval(dailyBars);
      const tData = computeIndicatorInterval(twoDayBars);

      const rows: MatchRow[] = [];
      const counts = { dV1: 0, tV1: 0, dV2: 0, tV2: 0 };
      for (const version of ['V1', 'V2'] as const) {
        const dSets = generateZoneSignals(dData, dailyBars, version, 'D');
        const tSets = generateZoneSignals(tData, twoDayBars, version, 'D');
        const dSig: Sig[] = dSets.emitted.map((s) => ({ d: s.d, direction: s.direction }));
        const tSig: Sig[] = tSets.emitted.map((s) => ({ d: s.d, direction: s.direction }));
        const r = compareVersion(dSig, tSig);
        rows.push(r);
        counts[`d${version}`] = dSig.length;
        counts[`t${version}`] = tSig.length;
        if (DETAIL) {
          console.log(`  ${symbol} ${version}: ${dSig.length} D → ${tSig.length} 2D`);
          const paired = new Set(r.pairs.map((p) => p.dDate));
          for (const p of r.pairs) {
            console.log(`    ${p.dDate} → ${p.tDate} (${p.shift >= 0 ? '+' : ''}${p.shift}d)`);
          }
          for (const ds of dSig.filter((s) => !paired.has(s.d))) {
            console.log(`    ${ds.direction.padEnd(5)} ${ds.d} → DROPPED on 2D`);
          }
          for (const t of r.addedDates) console.log(`    (2D only) ${t} → NEW pair artifact`);
        }
      }

      const dTot = counts.dV1 + counts.dV2;
      const tTot = counts.tV1 + counts.tV2;
      const matched = rows.reduce((s, r) => s + r.matched, 0);
      const dropped = rows.reduce((s, r) => s + r.dropped, 0);
      const added = rows.reduce((s, r) => s + r.added, 0);
      const shifts = rows.flatMap((r) => r.shifts);
      const { avg, med } = stats(shifts);

      totals.dV1 += counts.dV1; totals.tV1 += counts.tV1;
      totals.dV2 += counts.dV2; totals.tV2 += counts.tV2;
      totals.matched += matched; totals.dropped += dropped; totals.added += added;
      totals.shifts.push(...shifts);
      totals.processed++;

      const pct = dTot === 0 ? 0 : (100 * (tTot - dTot)) / dTot;
      const shiftCell = matched === 0 ? 'n/a      n/a' : `${avg.toFixed(1).padStart(9)}  ${String(med).padStart(9)}`;
      console.log(
        `${symbol.padEnd(11)} ${String(counts.dV1).padStart(4)}  ${String(counts.tV1).padStart(5)}  ` +
        `${String(counts.dV2).padStart(4)}  ${String(counts.tV2).padStart(5)}  ${String(dTot).padStart(5)}  ` +
        `${String(tTot).padStart(6)}  ${pct.toFixed(0).padStart(5)}%  ${String(matched).padStart(5)}  ` +
        `${String(dropped).padStart(4)}  ${String(added).padStart(3)}  ${shiftCell}`,
      );
    } catch (err) {
      totals.skipped++;
      console.log(`${symbol.padEnd(11)} SKIP — ${(err as Error).message}`);
    }
  }

  console.log('-'.repeat(header.length));
  const dAll = totals.dV1 + totals.dV2;
  const tAll = totals.tV1 + totals.tV2;
  const { avg, med } = stats(totals.shifts);
  const pct = dAll === 0 ? 0 : (100 * (tAll - dAll)) / dAll;
  console.log(
    `${'TOTAL'.padEnd(11)} ${String(totals.dV1).padStart(4)}  ${String(totals.tV1).padStart(5)}  ` +
    `${String(totals.dV2).padStart(4)}  ${String(totals.tV2).padStart(5)}  ${String(dAll).padStart(5)}  ` +
    `${String(tAll).padStart(6)}  ${pct.toFixed(0).padStart(5)}%  ${String(totals.matched).padStart(5)}  ` +
    `${String(totals.dropped).padStart(4)}  ${String(totals.added).padStart(3)}  ${avg.toFixed(1).padStart(9)}  ${String(med).padStart(9)}`,
  );
  console.log(`\nProcessed ${totals.processed}, skipped ${totals.skipped} (no cache or <90 daily bars).`);
  console.log(`Reading: drop = daily signals 2D no longer fires (noise cut); new = pair-boundary artifacts;`);
  console.log(`shift = calendar days a matched 2D fire lags its daily counterpart (pair end-dates day 2).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
