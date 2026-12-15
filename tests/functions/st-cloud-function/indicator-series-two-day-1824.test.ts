/**
 * @task #1824 — BE: generateSymbolSignals twoDay response block + 2D dotMarkers
 *               (Blueprint #1818, Thread #1086, Topic #261)
 *
 * The 2D production interval's BE half: `computeSymbolIndicatorSeries` folds
 * the loaded daily series (shared `aggregateDailyToTwoDay`, start-anchored,
 * end-dated pairs) and emits a `twoDay` block beside `daily`/`weekly`/
 * `monthly` — indicators, signals, dotMarkers, and a weekly HTF window.
 * Zone detection runs the same shared pipeline with timeframe '2D', so
 * emitted/suppressed signalTypes carry the `2D_ST_TREND_RIDER_*` prefix and
 * every marker's `d` lands on a pair END date.
 *
 * Contract pinned here:
 *   - `generateZoneSignals(..., '2D')` emits `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`
 *     through the same IBS partition as 'D'/'W'
 *   - a folded-bar marker's `d` is the pair's END date (the second daily's `d`)
 *   - `computeSymbolIndicatorSeries` response carries `intervals.twoDay`
 *     index-aligned to the folded series (length = ceil(daily/2))
 *   - zone attach gate: ≥45 folded bars AND ≥30 weekly bars (mirrors the
 *     D path's ≥45/≥30) — below it the block exists with indicators but
 *     no zone signals / dotMarkers / htfWindows
 *   - `filterResponse` surfaces `twoDay` only when the request's intervals
 *     include `ChartInterval.TWO_DAY` (opt-in — DEFAULT_INTERVALS unchanged)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeSymbolIndicatorSeries,
  generateZoneSignals,
  type IndicatorDataPoint,
} from '../../../functions/src/st-cloud-function/indicator-computation';
import {
  filterResponse,
  DEFAULT_INTERVALS,
  DEFAULT_INDICATORS,
  DEFAULT_STRATEGIES,
} from '../../../functions/src/st-cloud-function/indicator-series-filter';
import { ChartInterval } from '@screenshot-capture/contracts';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';
import type { OhlcBar } from '../../../functions/src/common/market-data-types';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Fabricate indicator points carrying a hand-written zone sequence — same
 *  helper shape as the #1728 suite; only `d`, `zoneV1`, `zoneV2` participate. */
function points(zones: (number | null)[], dates?: string[]): IndicatorDataPoint[] {
  return zones.map((z, i) => ({
    d: dates?.[i] ?? `2026-01-${String(i + 1).padStart(2, '0')}`,
    zoneV1: z,
    zoneV2: z,
    diPlus: null,
    diMinus: null,
    diHist: null,
    htfDiHist: null,
    adx: null,
    bands: [],
    htfZoneV2: null,
  }));
}

/** Bars at the requested per-bar IBS: range [0,10], close = ibs * 10. */
function bars(ibsValues: number[], dates?: string[]): OhlcBar[] {
  return ibsValues.map((ibs, i) => ({
    d: dates?.[i] ?? `2026-01-${String(i + 1).padStart(2, '0')}`,
    o: 5,
    h: 10,
    l: 0,
    c: ibs * 10,
    v: 1000,
  }));
}

/** Deterministic price walk — alternating trends so bands/zones get real
 *  exercise; `n` consecutive days from `start`. */
function priceSeries(n: number, start = '2026-01-01', amp = 10): OhlcBar[] {
  const out: OhlcBar[] = [];
  const t0 = new Date(`${start}T00:00:00Z`).getTime();
  for (let i = 0; i < n; i++) {
    const c = 100 + amp * Math.sin(i / 8);
    out.push({
      d: new Date(t0 + i * 86400000).toISOString().slice(0, 10),
      o: c - 0.4,
      h: c + 1,
      l: c - 1,
      c,
      v: 1000 + i,
    });
  }
  return out;
}

/** The pair end-dates a full fold of `daily` produces — every odd index. */
function foldEndDates(daily: OhlcBar[]): string[] {
  return aggregateDailyToTwoDay(daily).map(b => b.d);
}

// Long uptick at i=2 (zone +1→+2 in positive window); re-arm + second uptick at i=4.
const UPTICK_ZONES = [1, 1, 2, 1, 2];
// Zero cross at i=2 (−1→+2).
const CROSS_ZONES = [-1, -1, 2, 2, 1];

// ─── '2D' detector arm — signalTypes + IBS partition ───────────────────────

describe("generateZoneSignals '2D' arm", () => {
  it("uptick emits '2D_ST_TREND_RIDER_{V1,V2}_LONG' on the firing bar", () => {
    const b = bars([0.5, 0.5, 0.8, 0.5, 0.8]);
    for (const version of ['V1', 'V2'] as const) {
      const { emitted } = generateZoneSignals(points(UPTICK_ZONES), b, version, '2D');
      const types = emitted.map(m => m.signalType);
      assert.ok(types.includes(`2D_ST_TREND_RIDER_${version}_LONG`), `expected 2D long for ${version}, got ${types}`);
      for (const m of emitted) {
        assert.match(m.signalType, /^2D_ST_TREND_RIDER_(V1|V2)_(LONG|SHORT)$/);
      }
    }
  });

  it("zero cross emits '2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}'", () => {
    const b = bars([0.5, 0.5, 0.8, 0.5, 0.5]);
    const longs = generateZoneSignals(points(CROSS_ZONES), b, 'V1', '2D').emitted;
    assert.ok(longs.some(m => m.signalType === '2D_ST_TREND_RIDER_V1_LONG'), `${longs.map(m => m.signalType)}`);
    const shortZones = [1, 1, -2, -2, -1];
    const shorts = generateZoneSignals(points(shortZones), bars([0.5, 0.5, 0.2, 0.5, 0.5]), 'V2', '2D').emitted;
    assert.ok(shorts.some(m => m.signalType === '2D_ST_TREND_RIDER_V2_SHORT'), `${shorts.map(m => m.signalType)}`);
  });

  it('IBS partition applies on 2D — a failing bar suppresses, never emits', () => {
    const b = bars([0.5, 0.5, 0.3, 0.5, 0.5]); // failing IBS on the cross bar
    const { emitted, suppressed } = generateZoneSignals(points(CROSS_ZONES), b, 'V2', '2D');
    assert.equal(emitted.length, 0);
    assert.equal(suppressed.length, 1);
    assert.equal(suppressed[0].signalType, '2D_ST_TREND_RIDER_V2_LONG');
    assert.equal(suppressed[0].index, 2);
  });

  it('a folded-bar marker date lands on the pair END date', () => {
    // 6 daily bars fold to 3 pairs end-dated at daily idx 1, 3, 5.
    const daily = bars([0.5, 0.5, 0.5, 0.5, 0.5, 0.5], ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10']);
    const folded = aggregateDailyToTwoDay(daily);
    assert.deepEqual(folded.map(b => b.d), ['2026-01-06', '2026-01-08', '2026-01-10']);
    // Cross on the LAST folded bar (in-progress pair's end date). The
    // points carry the folded bars' dates — a marker's `d` is `data[i].d`,
    // which upstream is always index-aligned 1:1 with `bars[i].d`.
    const pts = points([-1, -1, 2], folded.map(b => b.d));
    const { emitted } = generateZoneSignals(pts, folded, 'V1', '2D');
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].d, '2026-01-10');
    assert.equal(emitted[0].index, 2);
  });

  it('trailing ODD bar: the singleton in-progress pair can emit (pinned intent — mirrors D)', () => {
    // 7 daily bars → pairs (0,1) (2,3) (4,5) + a 1-day in-progress pair
    // end-dated on its own first day. Emission on it is allowed — the
    // detectors scan all bars; IBS availability governs pass-through.
    const daily = bars([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.8],
      ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11']);
    const folded = aggregateDailyToTwoDay(daily);
    assert.deepEqual(folded.map(b => b.d), ['2026-01-06', '2026-01-08', '2026-01-10', '2026-01-11']);
    const pts = points([-1, -1, -1, 2], folded.map(b => b.d));
    const { emitted } = generateZoneSignals(pts, folded, 'V2', '2D');
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].d, '2026-01-11');
    assert.equal(emitted[0].signalType, '2D_ST_TREND_RIDER_V2_LONG');
  });

  it('developing pair pre-activation: emits with ibs null (availability pass-through)', () => {
    // Same cross-on-last-pair fixture; `now` set BEFORE the end-dated bar's
    // 12:00-ET activation — the '2D' IBS arm rides the D-grain rule
    // (st-ibs.spec.ts #1820), so IBS is uncomputable and the candidate
    // passes through emitted with ibs: null — exactly like a developing D bar.
    const daily = bars([0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
      ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10']);
    const folded = aggregateDailyToTwoDay(daily);
    const pts = points([-1, -1, 2], folded.map(b => b.d));
    const { emitted } = generateZoneSignals(pts, folded, 'V1', '2D',
      { now: new Date('2026-01-10T16:00:00Z') }); // 11:00 ET — pre-activation
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].ibs, null);
  });
});

// ─── computeSymbolIndicatorSeries — the twoDay response block ─────────────

describe('computeSymbolIndicatorSeries — intervals.twoDay', () => {
  const daily = priceSeries(150);
  const weekly = priceSeries(40, '2025-06-01', 20);
  const monthly = priceSeries(30, '2024-01-01', 30);
  const result = computeSymbolIndicatorSeries('TEST', daily, weekly, monthly);
  const twoDay = result.intervals.twoDay!;
  const expectedFold = aggregateDailyToTwoDay(daily);

  it('emits a twoDay block beside daily/weekly/monthly', () => {
    assert.ok(twoDay, 'intervals.twoDay missing');
    assert.ok(result.intervals.daily && result.intervals.weekly && result.intervals.monthly);
  });

  it('indicators are index-aligned to the folded series (ceil(150/2)=75)', () => {
    assert.equal(twoDay.indicators.zoneV1!.length, expectedFold.length);
    assert.equal(twoDay.indicators.zoneV2!.length, expectedFold.length);
    assert.equal(twoDay.indicators.trendStrength!.length, expectedFold.length);
    assert.equal(twoDay.indicators.trendBands!.length, expectedFold.length);
    assert.equal(twoDay.indicators.triggerBands!.length, expectedFold.length);
  });

  it('every indicator point date is a pair end-date', () => {
    const endDates = new Set(expectedFold.map(b => b.d));
    for (const p of twoDay.indicators.zoneV1!) {
      assert.ok(endDates.has(p.d), `point date ${p.d} not a pair end-date`);
    }
  });

  it('dotMarkers carries the partitioned zone shape + TS + TB families', () => {
    assert.ok(Array.isArray(twoDay.dotMarkers!.zoneV1!.emitted));
    assert.ok(Array.isArray(twoDay.dotMarkers!.zoneV1!.suppressed));
    assert.ok(Array.isArray(twoDay.dotMarkers!.zoneV2!.emitted));
    assert.ok(Array.isArray(twoDay.dotMarkers!.zoneV2!.suppressed));
    assert.ok(Array.isArray(twoDay.dotMarkers!.trendStrength));
    assert.ok(Array.isArray(twoDay.dotMarkers!.triggerBands));
  });

  it('the folded series produces a NON-EMPTY 2D marker set', () => {
    // Vacuous-truth guard — the legs below iterate marker arrays; this pin
    // proves the sine-wave fixture actually produces candidates, so those
    // loops can never pass on an empty set. Counts are fixture-locked.
    const v1 = twoDay.dotMarkers!.zoneV1!;
    const v2 = twoDay.dotMarkers!.zoneV2!;
    assert.ok(v1.emitted.length + v1.suppressed.length > 0, 'zoneV1 marker set empty — fixture regressed');
    assert.ok(v2.emitted.length + v2.suppressed.length > 0, 'zoneV2 marker set empty — fixture regressed');
    assert.ok(twoDay.indicators.zoneV1!.some(p => p.zone !== null), 'all zoneV1 points null');
  });

  it('any zone markers carry 2D_ signalTypes on folded index space', () => {
    for (const set of [twoDay.dotMarkers!.zoneV1!, twoDay.dotMarkers!.zoneV2!]) {
      for (const m of [...set.emitted, ...set.suppressed]) {
        assert.match(m.signalType, /^2D_ST_TREND_RIDER_(V1|V2)_(LONG|SHORT)$/);
        assert.ok(m.index < expectedFold.length);
        assert.equal(m.d, expectedFold[m.index].d);
      }
    }
    for (const m of [...(twoDay.signals.zoneV1 ?? []), ...(twoDay.signals.zoneV2 ?? [])]) {
      assert.match(m.signalType, /^2D_ST_TREND_RIDER_(V1|V2)_(LONG|SHORT)$/);
    }
  });

  it('weekly HTF window is attached (folded ≥45, weekly ≥30)', () => {
    assert.ok(Array.isArray(twoDay.htfWindows!.weekly));
  });

  it('signals.trendStrength exists (ungated, mirrors daily)', () => {
    assert.ok(Array.isArray(twoDay.signals.trendStrength));
  });
});

// ─── Gate: ≥45 folded bars required for zone attach ────────────────────────

describe('twoDay zone-attach gate', () => {
  it('44 folded bars (88 daily) → block exists, no zone signals/dots/htfWindows', () => {
    const daily = priceSeries(88);
    const weekly = priceSeries(40, '2025-06-01', 20);
    const monthly = priceSeries(30, '2024-01-01', 30);
    const res = computeSymbolIndicatorSeries('TEST', daily, weekly, monthly);
    const twoDay = res.intervals.twoDay!;
    assert.ok(twoDay, 'twoDay block missing');
    assert.equal(twoDay.indicators.zoneV1!.length, 44);
    assert.equal(twoDay.signals.zoneV1, undefined);
    assert.equal(twoDay.signals.zoneV2, undefined);
    assert.equal(twoDay.dotMarkers?.zoneV1, undefined);
    assert.equal(twoDay.htfWindows, undefined);
    assert.ok(Array.isArray(twoDay.signals.trendStrength));
  });

  it('45 folded bars (90 daily) → zone attach fires', () => {
    const daily = priceSeries(90);
    const weekly = priceSeries(40, '2025-06-01', 20);
    const monthly = priceSeries(30, '2024-01-01', 30);
    const res = computeSymbolIndicatorSeries('TEST', daily, weekly, monthly);
    const twoDay = res.intervals.twoDay!;
    assert.ok(twoDay.dotMarkers?.zoneV1, 'zone dotMarkers missing at exactly 45 folded bars');
    assert.ok(twoDay.htfWindows?.weekly);
  });

  it('weekly <30 bars blocks the zone attach even with ≥45 folded', () => {
    const daily = priceSeries(100);
    const weekly = priceSeries(20, '2025-06-01', 20);
    const monthly = priceSeries(30, '2024-01-01', 30);
    const res = computeSymbolIndicatorSeries('TEST', daily, weekly, monthly);
    assert.equal(res.intervals.twoDay!.dotMarkers?.zoneV1, undefined);
  });
});

// ─── filterResponse — opt-in via ChartInterval.TWO_DAY ─────────────────────

describe('filterResponse — twoDay visibility', () => {
  const daily = priceSeries(150);
  const weekly = priceSeries(40, '2025-06-01', 20);
  const monthly = priceSeries(30, '2024-01-01', 30);
  const result = computeSymbolIndicatorSeries('TEST', daily, weekly, monthly);

  it('default intervals strip the twoDay block', () => {
    const filtered = filterResponse(result, DEFAULT_INTERVALS, DEFAULT_INDICATORS, DEFAULT_STRATEGIES);
    assert.equal(filtered.intervals.twoDay, undefined);
    assert.ok(filtered.intervals.daily);
  });

  it('ChartInterval.TWO_DAY in the request surfaces the block', () => {
    const filtered = filterResponse(
      result,
      [ChartInterval.DAILY, ChartInterval.TWO_DAY],
      DEFAULT_INDICATORS,
      DEFAULT_STRATEGIES,
    );
    assert.ok(filtered.intervals.twoDay);
    assert.ok(filtered.intervals.daily);
    assert.equal(filtered.intervals.weekly, undefined);
  });

  it('includeTwoDay=false skips the block entirely (compute opt-in at source)', () => {
    // The callable passes `requestedIntervals.includes(TWO_DAY)` — when
    // false, no fold runs and `intervals.twoDay` is absent (not empty) so
    // filterResponse can never disclose it.
    const excluded = computeSymbolIndicatorSeries('TEST', daily, weekly, monthly, undefined, false);
    assert.equal(excluded.intervals.twoDay, undefined);
    assert.ok(excluded.intervals.daily && excluded.intervals.weekly && excluded.intervals.monthly);
    const filtered = filterResponse(excluded, [ChartInterval.DAILY, ChartInterval.TWO_DAY], DEFAULT_INDICATORS, DEFAULT_STRATEGIES);
    assert.equal(filtered.intervals.twoDay, undefined);
  });
});
