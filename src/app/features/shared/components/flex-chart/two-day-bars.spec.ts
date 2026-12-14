/**
 * PriceBar-shaped entry point to the shared 2-day fold (@st/two-day-bars).
 *
 * The shared fold speaks the BE `OhlcLike` shape ({d,o,h,l,c,v}); prod FE
 * surfaces carry `PriceBar` ({date,x,open,…}). This adapter maps the shape
 * around the ONE fold implementation — the pair contract (start-anchored
 * sequential pairs, end-dated) is pinned upstream; these specs pin the
 * adapter's own semantics: field mapping, end-bar passthrough of extras,
 * and input hygiene.
 */
import { aggregateDailyPriceBarsToTwoDay } from './two-day-bars';
import type { PriceBar } from './flex-chart.types';

function bar(d: string, o: number, h: number, l: number, c: number, v?: number): PriceBar {
  return { date: d, x: new Date(`${d}T00:00:00.000Z`), open: o, high: h, low: l, close: c, volume: v };
}

describe('aggregateDailyPriceBarsToTwoDay', () => {
  it('folds consecutive pairs: open=first, high=max, low=min, close=last, date/x=end bar', () => {
    const out = aggregateDailyPriceBarsToTwoDay([
      bar('2026-10-05', 100, 110, 90, 105, 1000),
      bar('2026-10-06', 105, 115, 95, 112, 2000),
      bar('2026-10-07', 112, 118, 108, 116, 1500),
      bar('2026-10-08', 116, 120, 110, 119, 2500),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      date: '2026-10-06', open: 100, high: 115, low: 90, close: 112, volume: 3000,
    });
    expect(out[1]).toMatchObject({
      date: '2026-10-08', open: 112, high: 120, low: 108, close: 119, volume: 4000,
    });
    // x is the end bar's own Date instance, not a re-derived one.
    expect(out[0].x.getTime()).toBe(new Date('2026-10-06T00:00:00.000Z').getTime());
  });

  it('a trailing odd bar stays a 1-day bar — the in-progress pair', () => {
    const out = aggregateDailyPriceBarsToTwoDay([
      bar('2026-10-05', 100, 110, 90, 105, 1000),
      bar('2026-10-06', 105, 115, 95, 112, 2000),
      bar('2026-10-07', 112, 118, 108, 116, 1500),
    ]);
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ date: '2026-10-07', open: 112, close: 116, volume: 1500 });
  });

  it('volume is undefined only when NEITHER bar carries it; a partial sum reports what it has', () => {
    const none = aggregateDailyPriceBarsToTwoDay([
      bar('2026-10-05', 100, 110, 90, 105),
      bar('2026-10-06', 105, 115, 95, 112),
    ]);
    expect(none[0].volume).toBeUndefined();

    const partial = aggregateDailyPriceBarsToTwoDay([
      bar('2026-10-05', 100, 110, 90, 105),
      bar('2026-10-06', 105, 115, 95, 112, 700),
    ]);
    expect(partial[0].volume).toBe(700);
  });

  it('returns new bar objects — input array and bars are never aliased or mutated', () => {
    const a = bar('2026-10-05', 100, 110, 90, 105, 1000);
    const b = bar('2026-10-06', 105, 115, 95, 112, 2000);
    const input = [a, b];
    const out = aggregateDailyPriceBarsToTwoDay(input);
    expect(input).toEqual([a, b]);
    expect(out[0]).not.toBe(a);
    expect(out[0]).not.toBe(b);
  });

  it('empty input → empty output', () => {
    expect(aggregateDailyPriceBarsToTwoDay([])).toEqual([]);
  });
});
