import { toDatePt } from '../../utils/utils';
import type { PriceBar } from '../../../shared/components/flex-chart/flex-chart.types';
import { StIndicator } from '../../../shared/components/flex-chart/flex-chart.types';
import type { IvMetricsRow } from '@iv-metrics/contracts';
import {
  buildIvOverlayConfig,
  buildIvOverlayPoints,
  computeIvAxisViewport,
  IV30_AXIS_DESCRIPTOR,
  iv30Points,
  IV30_AXIS_NAME,
  ST_IV30_OVERLAY_INDICATOR,
} from './iv-overlay';
import type { IvOverlayPoint } from './iv-overlay';

function bar(d: string): PriceBar {
  return { date: d, x: toDatePt(d), open: 1, high: 1, low: 1, close: 1, volume: 0 };
}

function row(d: string, iv30?: number): IvMetricsRow {
  return { date: d, ...(iv30 !== undefined ? { iv30 } : {}) };
}

describe('ST_IV30_OVERLAY_INDICATOR option (#1799)', () => {
  it('is a calculator-less main-pane overlay — data arrives externally like signal dots', () => {
    expect(ST_IV30_OVERLAY_INDICATOR.defaultPane).toBe('overlay');
    expect(ST_IV30_OVERLAY_INDICATOR.type).toBe(StIndicator.IV30_OVERLAY);
    expect(ST_IV30_OVERLAY_INDICATOR.params).toEqual([]);
  });
});

describe('iv30Points — wire rows to date-space points', () => {
  it('maps rows to {x, y} sorted by date', () => {
    const pts = iv30Points([row('2026-01-03', 0.4), row('2026-01-01', 0.2), row('2026-01-02', 0.3)]);
    expect(pts).toEqual([
      { x: toDatePt('2026-01-01'), y: 0.2 },
      { x: toDatePt('2026-01-02'), y: 0.3 },
      { x: toDatePt('2026-01-03'), y: 0.4 },
    ]);
  });

  it('drops rows without an iv30 value', () => {
    const pts = iv30Points([row('2026-01-01', 0.2), row('2026-01-02'), row('2026-01-03', 0.4)]);
    expect(pts.map((p) => p.y)).toEqual([0.2, 0.4]);
  });
});

describe('buildIvOverlayPoints — bar join + gap semantics', () => {
  const bars = [
    bar('2026-01-01'), bar('2026-01-02'), bar('2026-01-03'), bar('2026-01-04'), bar('2026-01-05'),
  ];
  // The adapter memoizes this map (`computeTriggerBandLines` parity) —
  // the spec builds it the same way.
  const d2i = new Map<number, number>();
  bars.forEach((b, i) => d2i.set(b.x.getTime(), i));

  it('emits one point per bar index inside the covered span', () => {
    const pts = buildIvOverlayPoints(bars, iv30Points([row('2026-01-02', 0.3), row('2026-01-03', 0.4)]), d2i);
    expect(pts).toEqual([
      { index: 1, y: 0.3, date: bars[1].x },
      { index: 2, y: 0.4, date: bars[2].x },
    ]);
  });

  it('renders absent iv30 days as gaps (y null), never zeros', () => {
    const pts = buildIvOverlayPoints(bars, iv30Points([row('2026-01-02', 0.3), row('2026-01-04', 0.5)]), d2i);
    expect(pts).toEqual([
      { index: 1, y: 0.3, date: bars[1].x },
      { index: 2, y: null, date: bars[2].x },
      { index: 3, y: 0.5, date: bars[3].x },
    ]);
  });

  it('does not emit leading/trailing points outside the iv coverage window', () => {
    const pts = buildIvOverlayPoints(bars, iv30Points([row('2026-01-03', 0.4)]), d2i);
    expect(pts).toEqual([{ index: 2, y: 0.4, date: bars[2].x }]);
  });

  it('drops iv dates that are not bars (holiday artifacts) without breaking the join', () => {
    const pts = buildIvOverlayPoints(
      bars,
      iv30Points([row('2025-12-31', 0.9), row('2026-01-02', 0.3), row('2026-01-04', 0.5)]),
      d2i,
    );
    expect(pts.map((p) => p.index)).toEqual([1, 2, 3]);
    expect(pts[1].y).toBeNull();
  });

  it('returns an empty series when there is no iv data', () => {
    expect(buildIvOverlayPoints(bars, [], d2i)).toEqual([]);
  });
});

describe('IV30_AXIS_DESCRIPTOR — the left-side axis entry', () => {
  it('names the dedicated axis and sits on the default (left) side', () => {
    expect(IV30_AXIS_DESCRIPTOR.name).toBe(IV30_AXIS_NAME);
    // Left side — the right is the price axis's (its opposedPosition:true).
    expect(IV30_AXIS_DESCRIPTOR.opposedPosition).toBe(false);
  });
});

describe('computeIvAxisViewport — visible-window fit for the IV axis (#1799 QA)', () => {
  const pt = (index: number, y: number | null): IvOverlayPoint =>
    ({ index, y, date: new Date(2026, 0, index + 1) });

  it('bounds the axis to the points inside the window, padded 3%', () => {
    const vp = computeIvAxisViewport(
      [pt(0, 0.9), pt(1, 0.2), pt(2, 0.4), pt(3, 0.5)],
      1, 2,
    );
    // window covers 0.2–0.4 → pad 0.006 each side
    expect(vp).toEqual({ min: 0.194, max: 0.406 });
  });

  it('ignores points outside the window and null gaps inside it', () => {
    const vp = computeIvAxisViewport(
      [pt(0, 0.9), pt(1, null), pt(2, 0.3), pt(5, 0.01)],
      1, 4,
    );
    expect(vp).toEqual({ min: 0.291, max: 0.309 });
  });

  it('clamps the padded floor at zero — IV cannot go negative', () => {
    const vp = computeIvAxisViewport([pt(1, 0), pt(2, 0.01)], 0, 5);
    expect(vp!.min).toBe(0);
    expect(vp!.max).toBeCloseTo(0.0103, 5);
  });

  it('returns null when the window holds no covered points', () => {
    expect(computeIvAxisViewport([pt(0, 0.3)], 5, 9)).toBeNull();
    expect(computeIvAxisViewport([pt(2, null)], 0, 9)).toBeNull();
    expect(computeIvAxisViewport([], 0, 9)).toBeNull();
  });

  it('a flat window still yields a nonzero span', () => {
    const vp = computeIvAxisViewport([pt(1, 0.4), pt(2, 0.4)], 0, 5);
    expect(vp!.max).toBeGreaterThan(vp!.min);
    expect(vp!.min).toBeLessThan(0.4);
    expect(vp!.max).toBeGreaterThan(0.4);
  });
});

describe('buildIvOverlayConfig — the line-series config bound to the named axis', () => {
  it('builds an overlay-pane config carrying the wire-derived points', () => {
    const cfg = buildIvOverlayConfig(iv30Points([row('2026-01-02', 0.3)]));
    expect(cfg.type).toBe(StIndicator.IV30_OVERLAY);
    expect(cfg.pane).toBe('overlay');
    expect(cfg.seriesType).toBe('line');
    expect(cfg.iv30Data).toEqual([{ x: toDatePt('2026-01-02'), y: 0.3 }]);
  });

  it('keeps the option id so menu selection state and the config stay joined', () => {
    const cfg = buildIvOverlayConfig([]);
    expect(cfg.id).toContain(ST_IV30_OVERLAY_INDICATOR.id);
  });
});
