/**
 * Contract mirror of the shipped FE `aggregateDailyToTwoDay`
 * (flex-chart-sandbox/two-day-bars.spec.ts) onto the BE `OhlcBar` shape
 * ({d,o,h,l,c,v?}) — same pairing/fold/volume semantics so FE and BE
 * never drift. #1088 / Thread #1086.
 */
import { describe, expect, it } from '@jest/globals';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';
import type { OhlcLike } from '@st/two-day-bars';

const bar = (
  d: string,
  o = 100,
  h = 105,
  l = 95,
  c = 102,
  v?: number,
): OhlcLike => ({ d, o, h, l, c, ...(v === undefined ? {} : { v }) });

describe('aggregateDailyToTwoDay (OhlcBar)', () => {
  it('returns empty for empty input', () => {
    expect(aggregateDailyToTwoDay([])).toEqual([]);
  });

  it('pairs consecutive bars from the series start: [0,1], [2,3], …', () => {
    const bars = aggregateDailyToTwoDay([
      bar('2026-10-05'), bar('2026-10-06'), bar('2026-10-07'), bar('2026-10-08'),
    ]);
    expect(bars).toHaveLength(2);
    expect(bars[0].d).toBe('2026-10-06'); // end-dated to the pair's 2nd day
    expect(bars[1].d).toBe('2026-10-08');
  });

  it('folds OHLCV: open=first, high=max, low=min, close=last, volume=sum', () => {
    const bars = aggregateDailyToTwoDay([
      bar('2026-10-05', 100, 110, 90, 105, 1000),
      bar('2026-10-06', 106, 115, 99, 112, 2000),
    ]);
    expect(bars[0]).toMatchObject({ d: '2026-10-06', o: 100, h: 115, l: 90, c: 112, v: 3000 });
  });

  it('extends the Friday bar to Tuesday when Monday is a holiday', () => {
    // Mon 10/12 removed → holiday week has Tue–Fri; Fri 10/09 pairs with
    // Tue 10/13 across the long weekend (mirrors the FE spec fixture).
    const bars = aggregateDailyToTwoDay([
      bar('2026-10-05'), bar('2026-10-06'), bar('2026-10-07'),
      bar('2026-10-08'), bar('2026-10-09'), bar('2026-10-13'),
      bar('2026-10-14'), bar('2026-10-15'), bar('2026-10-16'),
    ]);
    expect(bars.map((b) => b.d)).toEqual([
      '2026-10-06', // Mon–Tue
      '2026-10-08', // Wed–Thu
      '2026-10-13', // Fri 10/09 + Tue 10/13
      '2026-10-15', // Wed–Thu
      '2026-10-16', // trailing odd bar
    ]);
  });

  it('is index-anchored across a mid-series halt (calendar-agnostic)', () => {
    // A 10-trading-day gap mid-series silently bridges into one pair —
    // "consecutive trading days" means consecutive array entries.
    const bars = aggregateDailyToTwoDay([
      bar('2026-10-05'), bar('2026-10-20'),
    ]);
    expect(bars).toHaveLength(1);
    expect(bars[0].d).toBe('2026-10-20');
  });

  it('keeps a trailing odd bar as-is (in-progress pair), copied not aliased', () => {
    const last = bar('2026-10-07', 1, 2, 0.5, 1.5, 500);
    const bars = aggregateDailyToTwoDay([bar('2026-10-05'), bar('2026-10-06'), last]);
    expect(bars).toHaveLength(2);
    expect(bars[1]).toEqual(last);
    expect(bars[1]).not.toBe(last); // store-owned input — copied
  });

  it('a single-bar input returns one unfolded bar', () => {
    const only = bar('2026-10-05', 1, 2, 0.5, 1.5, 500);
    expect(aggregateDailyToTwoDay([only])).toEqual([only]);
  });

  it('omits volume when neither bar carries it', () => {
    const bars = aggregateDailyToTwoDay([bar('2026-10-05'), bar('2026-10-06')]);
    expect(bars[0].v).toBeUndefined();
  });

  it('sums volume across a partial pair — one bar without volume still reports the other', () => {
    const bars = aggregateDailyToTwoDay([bar('2026-10-05', 0, 0, 0, 0, 1000), bar('2026-10-06')]);
    expect(bars[0].v).toBe(1000);
  });

  it('keeps an explicit 0 + 0 volume pair as 0, not absent', () => {
    const bars = aggregateDailyToTwoDay([bar('2026-10-05', 0, 0, 0, 0, 0), bar('2026-10-06', 0, 0, 0, 0, 0)]);
    expect(bars[0].v).toBe(0);
  });

  it('takes non-OHLCV fields (e.g. barStatus) from the SECOND bar of the pair', () => {
    // A 2D bar end-dated to day 2 must not carry day 1's interim flag.
    interface OhlcStatus extends OhlcLike { barStatus?: -1 | 0 | 1 }
    const a: OhlcStatus = { ...bar('2026-10-05'), barStatus: 1 };
    const b: OhlcStatus = { ...bar('2026-10-06'), barStatus: -1 };
    const bars = aggregateDailyToTwoDay<OhlcStatus>([a, b]);
    expect(bars[0].barStatus).toBe(-1);
  });
});
