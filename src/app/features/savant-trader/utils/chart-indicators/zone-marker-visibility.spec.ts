/**
 * zone-marker-visibility (#1680) — 3-state zone-dot series selector
 *
 * The marker path ships `dotMarkers.zoneV* = {emitted, suppressed}`;
 * every chart surface picks which sets to render from a shared
 * `ZoneMarkerVisibility` tri-state:
 *   emitted    → solid dots only (today's behavior — prod-identical)
 *   suppressed → ghost dots only (what the IBS filter rejected)
 *   both       → solids + ghosts
 * A persisted `showSuppressedSignals:true` is migrated to
 * `markerVisibility:'both'` inside the settings loader
 * (sandbox-settings.spec.ts pins that migration).
 */
import {
  convertZoneDotMarkers,
  zoneMarkerVisibilityFromParams,
} from './signal-marker-converters';
import { zoneMarkerSets } from './base-indicators';
import type { DotMarker, IntervalData, ZoneDotMarkers } from '../../common/indicator.types';
import { ST_UPTICK_DOT_COLORS } from '@flex-chart/indicator-visuals';

const marker = (d: string, direction: 'long' | 'short' = 'long'): DotMarker => ({
  d, index: 0, y: 10, direction, version: 'V1', signalType: 'V1',
});

/** Builds IntervalData with a zoneV1 set of either shape — the declared
 *  type is post-#1728 only, so the legacy flat-array fixture goes through
 *  one deliberate cast (that roll-window tolerance is what's under test). */
const data = (zoneV1: ZoneDotMarkers | DotMarker[] | undefined): IntervalData => ({
  dotMarkers: { zoneV1: zoneV1 as ZoneDotMarkers },
  indicators: {},
  signals: {},
});

describe('convertZoneDotMarkers — suppressed set (#1680)', () => {
  it('reads .suppressed on the post-#1728 {emitted,suppressed} shape', () => {
    const d = data({
      emitted: [marker('2026-01-04')],
      suppressed: [marker('2026-01-05'), marker('2026-01-06', 'short')],
    });

    const points = convertZoneDotMarkers(d, true, 'suppressed');

    expect(points).toHaveLength(2);
    expect(points[0].x).toEqual(new Date(2026, 0, 5));
    // Suppressed points keep the SOLID family hue — addSuppressedDots
    // remaps to the ghost color by series, keyed on the solid value.
    expect(points[0].color).toBe(ST_UPTICK_DOT_COLORS.v1Long);
    expect(points[1].color).toBe(ST_UPTICK_DOT_COLORS.v1Short);
  });

  it('reads .emitted by default (set arg omitted)', () => {
    const d = data({ emitted: [marker('2026-01-04')], suppressed: [marker('2026-01-05')] });
    expect(convertZoneDotMarkers(d, true)).toHaveLength(1);
  });

  it('legacy flat DotMarker[] reads as emitted and carries no suppressed', () => {
    const d = data([marker('2026-01-04')]);
    expect(convertZoneDotMarkers(d, true)).toHaveLength(1);
    expect(convertZoneDotMarkers(d, true, 'suppressed')).toHaveLength(0);
  });

  it('missing/undefined interval data yields no points on either set', () => {
    expect(convertZoneDotMarkers(undefined, true, 'suppressed')).toHaveLength(0);
    expect(convertZoneDotMarkers(data(undefined), false, 'suppressed')).toHaveLength(0);
  });

  it('carries the marker identity (d + signalType) on every point — click resolution (#1802)', () => {
    const d = data({
      emitted: [{ ...marker('2026-01-04'), signalType: 'D_ST_TR_ZONE_V1_UPTICK' }],
      suppressed: [{ ...marker('2026-01-05'), signalType: 'D_ST_TR_ZC_V1_UPTICK' }],
    });
    expect(convertZoneDotMarkers(d, true)[0]).toMatchObject({ d: '2026-01-04', signalType: 'D_ST_TR_ZONE_V1_UPTICK' });
    expect(convertZoneDotMarkers(d, true, 'suppressed')[0]).toMatchObject({ d: '2026-01-05', signalType: 'D_ST_TR_ZC_V1_UPTICK' });
  });
});

describe('zoneMarkerSets (#1680)', () => {
  it("'emitted' renders solids only", () => {
    expect(zoneMarkerSets('emitted')).toEqual({ emitted: true, suppressed: false });
  });
  it("'suppressed' renders ghosts only", () => {
    expect(zoneMarkerSets('suppressed')).toEqual({ emitted: false, suppressed: true });
  });
  it("'both' renders solids + ghosts", () => {
    expect(zoneMarkerSets('both')).toEqual({ emitted: true, suppressed: true });
  });
});

describe('zoneMarkerVisibilityFromParams (#1680)', () => {
  it('missing overrides resolve to emitted (default)', () => {
    expect(zoneMarkerVisibilityFromParams(undefined)).toBe('emitted');
    expect(zoneMarkerVisibilityFromParams({})).toBe('emitted');
  });

  it('a stored markerVisibility string wins', () => {
    expect(zoneMarkerVisibilityFromParams({ markerVisibility: 'suppressed' })).toBe('suppressed');
    expect(zoneMarkerVisibilityFromParams({ markerVisibility: 'both' })).toBe('both');
    expect(zoneMarkerVisibilityFromParams({ markerVisibility: 'emitted' })).toBe('emitted');
  });

  it('a retired showSuppressedSignals key is inert here — migration happens in the settings loader', () => {
    // The sanitizer remaps it to markerVisibility before this resolver
    // runs; reaching this function, the unknown key is simply ignored.
    expect(zoneMarkerVisibilityFromParams({ showSuppressedSignals: true })).toBe('emitted');
  });

  it('an unrecognized markerVisibility string falls back to emitted', () => {
    expect(zoneMarkerVisibilityFromParams({ markerVisibility: 'garbage' })).toBe('emitted');
  });
});
