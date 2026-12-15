/**
 * indicator-lib-1824-twoday-response.ts — verify the `twoDay` response block
 * on live symbol-data (task #1824, Blueprint #1818, Thread #1086).
 *
 * `computeSymbolIndicatorSeries` now folds the loaded daily series
 * (shared `aggregateDailyToTwoDay`, start-anchored, end-dated pairs) and
 * emits a `twoDay` block beside `daily`/`weekly`/`monthly`. This script
 * checks the live shape on real bars:
 *
 *   - `intervals.twoDay` exists; every indicator family's point list is
 *     index-aligned to a locally re-folded series and every `d` is a pair
 *     END date (the conformance contract FE mirrors).
 *   - Zone attach gate honoured: ≥45 folded bars + ≥30 weekly bars ⇒
 *     dotMarkers.zoneV{1,2} present as {emitted, suppressed}; every marker
 *     carries a `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` signalType and a
 *     `d` matching its folded bar.
 *   - Opt-in at source AND disclosure: `includeTwoDay=false` emits no
 *     `twoDay` block at all (the callable's hot path pays nothing);
 *     `filterResponse` surfaces the block only when the request lists
 *     `ChartInterval.TWO_DAY`.
 *
 * Usage:
 *   npx tsx scripts/verify/indicator-lib-1824-twoday-response.ts
 *     run from functions/ — needs ADC (prod Firestore), READ-ONLY.
 *   SYMBOLS=SPY,QQQ,MSFT   override the default slice.
 *   PROJECT=rel-str        Firebase project override.
 *
 * PASS: every check prints PASS and the summary shows 0 failures.
 */

import 'dotenv/config';
import { initializeApp, getApps } from 'firebase-admin/app';

import { getCachedBarsFromSymbolData } from '../../src/st-cloud-function/data-loader';
import {
  computeSymbolIndicatorSeries,
  ChartInterval,
} from '../../src/st-cloud-function/indicator-computation';
import {
  filterResponse,
  DEFAULT_INTERVALS,
  DEFAULT_INDICATORS,
  DEFAULT_STRATEGIES,
} from '../../src/st-cloud-function/indicator-series-filter';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';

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

  console.log(`#1824 twoDay response audit — symbols: ${SYMBOLS.join(', ')} (project ${PROJECT_ID})\n`);

  for (const symbol of SYMBOLS) {
    const { dailyBars, weeklyBars, monthlyBars } = await getCachedBarsFromSymbolData(symbol, FULL_HISTORY);
    check(`${symbol}: series loaded`, dailyBars.length >= 90 && weeklyBars.length >= 30,
      `${dailyBars.length} daily / ${weeklyBars.length} weekly — need ≥90 daily for the ≥45-folded zone gate`);
    if (dailyBars.length < 90) continue;

    const folded = aggregateDailyToTwoDay(dailyBars);
    const res = computeSymbolIndicatorSeries(symbol, dailyBars, weeklyBars, monthlyBars);
    const twoDay = res.intervals.twoDay;

    check(`${symbol}: intervals.twoDay present`, !!twoDay);
    if (!twoDay) continue;

    const endDates = new Set(folded.map((b) => b.d));
    const zone = twoDay.indicators.zoneV1 ?? [];
    check(`${symbol}: indicator points == folded length`, zone.length === folded.length,
      `${zone.length} vs ${folded.length}`);
    check(`${symbol}: every point date is a pair end-date`,
      zone.every((p, i) => p.d === folded[i]?.d && endDates.has(p.d)),
      `first bad: ${zone.find((p, i) => p.d !== folded[i]?.d)?.d ?? 'none'}`);
    check(`${symbol}: all five families index-aligned`,
      ['zoneV2', 'trendStrength', 'trendBands', 'triggerBands']
        .every((k) => (twoDay.indicators as Record<string, unknown[]>)[k]?.length === folded.length));

    const zv1 = twoDay.dotMarkers?.zoneV1;
    const zv2 = twoDay.dotMarkers?.zoneV2;
    check(`${symbol}: zone attach gate ⇒ partitioned dotMarkers present`,
      !!zv1 && !!zv2 && Array.isArray(zv1.emitted) && Array.isArray(zv1.suppressed),
      `folded ${folded.length} bars, weekly ${weeklyBars.length}`);
    check(`${symbol}: weekly HTF window attached`, Array.isArray(twoDay.htfWindows?.weekly));

    const markers = [...(zv1?.emitted ?? []), ...(zv1?.suppressed ?? []), ...(zv2?.emitted ?? []), ...(zv2?.suppressed ?? [])];
    check(`${symbol}: zone marker set non-empty`, markers.length > 0,
      'zero candidates on real data — the type/date legs below would pass vacuously');
    check(`${symbol}: every zone marker is a 2D_* type on a pair end-date`,
      markers.every((m) => TWO_DAY_TYPE.test(m.signalType) && folded[m.index]?.d === m.d),
      `${markers.length} markers; bad: ${markers.find((m) => !TWO_DAY_TYPE.test(m.signalType) || folded[m.index]?.d !== m.d)?.signalType ?? 'none'}`);

    const skipped = computeSymbolIndicatorSeries(symbol, dailyBars, weeklyBars, monthlyBars, undefined, false);
    check(`${symbol}: includeTwoDay=false emits no block`, skipped.intervals.twoDay === undefined);
    const defaults = filterResponse(res, DEFAULT_INTERVALS, DEFAULT_INDICATORS, DEFAULT_STRATEGIES);
    check(`${symbol}: DEFAULT_INTERVALS strips twoDay`, defaults.intervals.twoDay === undefined);
    const opted = filterResponse(res, [ChartInterval.DAILY, ChartInterval.TWO_DAY], DEFAULT_INDICATORS, DEFAULT_STRATEGIES);
    check(`${symbol}: ChartInterval.TWO_DAY request surfaces the block`, !!opted.intervals.twoDay);

    console.log(`  ····  ${symbol}: ${dailyBars.length} daily → ${folded.length} 2D bars, ${zv1?.emitted.length ?? 0} V1 + ${zv2?.emitted.length ?? 0} V2 emitted dots\n`);
  }

  console.log(`${pass} passed, ${fail} failed`);
  return fail === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error(e);
  process.exit(1);
});
