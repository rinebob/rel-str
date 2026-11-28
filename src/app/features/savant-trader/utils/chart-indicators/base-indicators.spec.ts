import { ChartIntervalKey, StIndicator } from '../../../shared/components/flex-chart/flex-chart.types';
import {
  addChartExtras,
  addReviewMarkers,
  buildBaseIndicators,
  buildConfigForId,
  REVIEW_OCCURRENCE_DOTS_ID,
  type ChartScatterPoint,
} from './base-indicators';
import {
  ST_ZONE_V1_UPTICK_DOTS_INDICATOR,
  ST_ZONE_V2_UPTICK_DOTS_INDICATOR,
} from '../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import { ST_SUPPRESSED_DOT_COLORS, ST_SUPPRESSED_DOT_MARKER_SHAPE, ST_UPTICK_DOT_COLORS } from '@flex-chart/indicator-visuals';
import { buildDefaultConfig } from '../../../shared/components/flex-chart/indicators/indicator-registry';

describe('base-indicators — ST Anchored VWAP is opt-in only', () => {
  it.each([ChartIntervalKey.DAILY, ChartIntervalKey.WEEKLY, ChartIntervalKey.MONTHLY])(
    'does not auto-enable it on the %s base indicator set',
    (interval) => {
      expect(buildBaseIndicators(interval).some((i) => i.type === StIndicator.ST_ANCHORED_VWAP)).toBe(false);
    },
  );

  it('is still resolvable by id for the indicator menu', () => {
    expect(buildConfigForId('st-anchored-vwap')?.type).toBe(StIndicator.ST_ANCHORED_VWAP);
  });
});

describe('addChartExtras — IBS-suppressed dots series (#1679)', () => {
  const dots: ChartScatterPoint[] = [
    { x: new Date('2026-11-18T00:00:00Z'), y: 95, color: ST_UPTICK_DOT_COLORS.v1Long },
    { x: new Date('2026-11-19T00:00:00Z'), y: 96, color: ST_UPTICK_DOT_COLORS.v1Short },
  ];
  const base = [buildDefaultConfig(ST_ZONE_V1_UPTICK_DOTS_INDICATOR)];
  // #1680 — these pins exercise the suppressed-series machinery, so they opt
  // into the 'both' visibility state; the emitted default gates ghosts off
  // (the zoneVisibility describe below pins the gating itself).
  const vis = 'both' as const;

  it('appends a `-suppressed` sibling series: plus glyph, brightened family hue', () => {
    const out = addChartExtras(base, { uptickDotsV1Suppressed: dots, zoneVisibility: vis });
    const supp = out.find(c => c.id === 'st-zone-v1-uptick-dots-default-suppressed');
    expect(supp).toBeTruthy();
    expect(supp!.pane).toBe('overlay');
    expect(supp!.options.name).toBe('ST Trend Rider V1 (suppressed)');
    // Ghost distinction is glyph + brightened hue, not alpha (QA #1770 legibility).
    expect(supp!.options.markerShape).toBe(ST_SUPPRESSED_DOT_MARKER_SHAPE);
    // stroke weight: Syncfusion strokes Plus glyphs with series.width
    expect(supp!.options.lineWidth).toBeGreaterThan(1);
    const colors = (supp!.data as ChartScatterPoint[]).map(p => p.color);
    expect(colors).toEqual([
      ST_SUPPRESSED_DOT_COLORS[ST_UPTICK_DOT_COLORS.v1Long],
      ST_SUPPRESSED_DOT_COLORS[ST_UPTICK_DOT_COLORS.v1Short],
    ]);
    // placement preserved verbatim
    const xs = (supp!.data as ChartScatterPoint[]).map(p => p.x.getTime());
    expect(xs).toEqual(dots.map(d => d.x.getTime()));
  });

  it('no suppressed series when the field is absent or empty — emitted path untouched', () => {
    const emittedDots: ChartScatterPoint[] = [
      { x: new Date('2026-11-18T00:00:00Z'), y: 95, color: ST_UPTICK_DOT_COLORS.v2Long },
    ];
    const out = addChartExtras(base, { uptickDotsV2: emittedDots, uptickDotsV2Suppressed: [], zoneVisibility: vis });
    expect(out.some(c => c.id.endsWith('-suppressed'))).toBe(false);
    expect(out.find(c => c.id === ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id + '-default')?.data).toEqual(emittedDots);
  });

  it('V1 + V2 suppressed series coexist under their own ids', () => {
    const out = addChartExtras(base, {
      uptickDotsV1Suppressed: dots,
      uptickDotsV2Suppressed: [{ x: new Date('2026-11-19T00:00:00Z'), y: 96, color: ST_UPTICK_DOT_COLORS.v2Long }],
      zoneVisibility: vis,
    });
    expect(out.some(c => c.id === 'st-zone-v1-uptick-dots-default-suppressed')).toBe(true);
    expect(out.some(c => c.id === 'st-zone-v2-uptick-dots-default-suppressed')).toBe(true);
  });
});

describe('addReviewMarkers — symbol-review occurrence dots (#1655)', () => {
  const dots: ChartScatterPoint[] = [
    { x: new Date('2026-11-14T00:00:00Z'), y: 350.69, color: ST_UPTICK_DOT_COLORS.v2Long },
    { x: new Date('2026-11-09T00:00:00Z'), y: 341.0, color: ST_UPTICK_DOT_COLORS.v1Long + '59' },
describe('addChartExtras — zoneVisibility gating (#1680)', () => {
  const emittedV1: ChartScatterPoint[] = [
    { x: new Date('2026-11-18T00:00:00Z'), y: 95, color: ST_UPTICK_DOT_COLORS.v1Long },
  ];
  const suppressedV1: ChartScatterPoint[] = [
    { x: new Date('2026-11-19T00:00:00Z'), y: 96, color: ST_UPTICK_DOT_COLORS.v1Short },
  ];
  const emittedV2: ChartScatterPoint[] = [
    { x: new Date('2026-11-18T00:00:00Z'), y: 95, color: ST_UPTICK_DOT_COLORS.v2Long },
  ];
  const suppressedV2: ChartScatterPoint[] = [
    { x: new Date('2026-11-19T00:00:00Z'), y: 96, color: ST_UPTICK_DOT_COLORS.v2Short },
  ];
  const extras = {
    uptickDotsV1: emittedV1,
    uptickDotsV1Suppressed: suppressedV1,
    uptickDotsV2: emittedV2,
    uptickDotsV2Suppressed: suppressedV2,
  };
  const SUPP_V1 = 'st-zone-v1-uptick-dots-default-suppressed';
  const SUPP_V2 = 'st-zone-v2-uptick-dots-default-suppressed';
  const EMIT_V1 = ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id + '-default';
  const EMIT_V2 = ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id + '-default';
  const both = () => [
    buildDefaultConfig(ST_ZONE_V1_UPTICK_DOTS_INDICATOR),
    buildDefaultConfig(ST_ZONE_V2_UPTICK_DOTS_INDICATOR),
  ];
  const base = [buildDefaultConfig(ST_ZONE_V1_UPTICK_DOTS_INDICATOR)];

  it('appends one overlay series under its own id with the points verbatim', () => {
    const out = addReviewMarkers(base, dots);
    const cfg = out.find(c => c.id === REVIEW_OCCURRENCE_DOTS_ID);
    expect(cfg).toBeTruthy();
    expect(cfg!.pane).toBe('overlay');
    expect(cfg!.data).toEqual(dots);
    // Same scatter type as the uptick-dots family — the renderer draws
    // dots; the distinct id keeps it a sibling, never a merge.
    expect(cfg!.type).toBe(StIndicator.ZONE_UPTICK_DOTS);
  it('emitted (default): emitted series carry data, no suppressed siblings', () => {
    for (const vis of [undefined, 'emitted'] as const) {
      const out = addChartExtras(both(), vis === undefined ? extras : { ...extras, zoneVisibility: vis });
      expect(out.find(c => c.id === EMIT_V1)?.data).toEqual(emittedV1);
      expect(out.find(c => c.id === EMIT_V2)?.data).toEqual(emittedV2);
      expect(out.some(c => c.id.endsWith('-suppressed'))).toBe(false);
    }
  });

  it('returns the list unchanged when the marker set is empty', () => {
    expect(addReviewMarkers(base, [])).toBe(base);
  it('suppressed: emitted series stay in config but carry no data; ghost series render the suppressed set', () => {
    const out = addChartExtras(both(), { ...extras, zoneVisibility: 'suppressed' });
    expect(out.find(c => c.id === EMIT_V1)).toBeTruthy();
    expect(out.find(c => c.id === EMIT_V1)?.data ?? []).toHaveLength(0);
    expect(out.find(c => c.id === EMIT_V2)?.data ?? []).toHaveLength(0);
    expect(out.find(c => c.id === SUPP_V1)?.data).toHaveLength(1);
    expect(out.find(c => c.id === SUPP_V2)?.data).toHaveLength(1);
  });

  it('upserts by id — a second call replaces the series, never duplicates', () => {
    const once = addReviewMarkers(base, dots);
    const twice = addReviewMarkers(once, [{ x: new Date('2026-11-20T00:00:00Z'), y: 360 }]);
    const series = twice.filter(c => c.id === REVIEW_OCCURRENCE_DOTS_ID);
    expect(series).toHaveLength(1);
    expect(series[0].data).toHaveLength(1);
  it('both: emitted and ghost series all carry data', () => {
    const out = addChartExtras(both(), { ...extras, zoneVisibility: 'both' });
    expect(out.find(c => c.id === EMIT_V1)?.data).toEqual(emittedV1);
    expect(out.find(c => c.id === SUPP_V1)?.data).toHaveLength(1);
    expect(out.find(c => c.id === EMIT_V2)?.data).toEqual(emittedV2);
    expect(out.find(c => c.id === SUPP_V2)?.data).toHaveLength(1);
  });

  it('leaves the sibling uptick-dots series untouched', () => {
    const out = addReviewMarkers(base, dots);
    expect(out.find(c => c.id === ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id + '-default')).toBe(base[0]);
  it('per-version form: v1 and v2 gate independently', () => {
    const out = addChartExtras(both(), {
      ...extras,
      zoneVisibility: { v1: 'suppressed', v2: 'emitted' },
    });
    expect(out.find(c => c.id === EMIT_V1)?.data ?? []).toHaveLength(0);
    expect(out.find(c => c.id === SUPP_V1)?.data).toHaveLength(1);
    expect(out.find(c => c.id === EMIT_V2)?.data).toEqual(emittedV2);
    expect(out.some(c => c.id === SUPP_V2)).toBe(false);
  });
});

