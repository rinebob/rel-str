/**
 * computedOccurrences — detector candidates → review rows. Seam pins:
 * every family enumerated, emitted/suppressed partition + opt-in,
 * shape tolerance across the #1728 deploy window, occurrenceId layout,
 * mintable flag, newest-first ordering.
 */
import { computedOccurrences } from './computed-occurrences';
import type { DotMarker, IntervalData } from '../../common/indicator.types';

const marker = (over: Partial<DotMarker> = {}): DotMarker => ({
  d: '2026-11-14',
  index: 10,
  direction: 'long',
  y: 100,
  version: 'V1',
  signalType: 'D_ST_TREND_RIDER_V1_LONG',
  ibs: 0.42,
  ...over,
});

const dm = (over: Partial<NonNullable<IntervalData['dotMarkers']>> = {}): IntervalData['dotMarkers'] => ({
  ...over,
});

describe('computedOccurrences', () => {
  it('undefined dotMarkers → no rows', () => {
    expect(computedOccurrences(undefined, 'AAPL', false)).toEqual([]);
  });

  it('maps emitted zone candidates to rows with the derived occurrenceId', () => {
    const rows = computedOccurrences(
      dm({ zoneV1: { emitted: [marker()], suppressed: [] } }),
      'AAPL', false,
    );
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r.occurrenceId).toBe('AAPL_2026-11-14_D_ST_TREND_RIDER_V1_LONG');
    expect(r.symbol).toBe('AAPL');
    expect(r.signalType).toBe('D_ST_TREND_RIDER_V1_LONG');
    expect(r.signalBarDate).toBe('2026-11-14');
    expect(r.direction).toBe('long');
    expect(r.version).toBe('V1');
    expect(r.ibs).toBe(0.42);
    expect(r.suppressed).toBe(false);
    expect(r.mintable).toBe(true);
  });

  it('enumerates zone families only — trendStrength/triggerBands stay out', () => {
    // TS crossings + TB breakouts are chart annotations, not trade-signal
    // candidates — QA #1769 flagged them surprising in the list.
    const rows = computedOccurrences(
      dm({
        zoneV1: { emitted: [marker({ signalType: 'D_ST_TREND_RIDER_V1_LONG' })], suppressed: [] },
        zoneV2: { emitted: [marker({ signalType: 'D_ST_TREND_RIDER_V2_SHORT', version: 'V2', direction: 'short' })], suppressed: [] },
        trendStrength: [marker({ signalType: 'D_ST_TREND_STRENGTH_X', version: 'TS' })],
        triggerBands: [marker({ signalType: 'D_ST_TRIGGER_BANDS_X', version: 'TB' })],
      }),
      'AAPL', false,
    );
    expect(rows.map((r) => r.version).sort()).toEqual(['V1', 'V2']);
  });

  it('non-trend-rider zone types list with mintable:false — no mint affordance', () => {
    const rows = computedOccurrences(
      dm({ zoneV1: { emitted: [marker({ signalType: 'W_ST_TREND_RIDER_V1_LONG' })], suppressed: [] } }),
      'AAPL', false,
    );
    expect(rows[0].mintable).toBe(false);
  });

  it('suppressed set is opt-in — absent by default, flagged when enabled', () => {
    const withSupp = dm({
      zoneV1: {
        emitted: [marker({ signalType: 'D_ST_TREND_RIDER_V1_LONG' })],
        suppressed: [marker({ signalType: 'D_ST_TREND_RIDER_V1_SHORT', direction: 'short' })],
      },
    });
    expect(computedOccurrences(withSupp, 'AAPL', false)).toHaveLength(1);
    const rows = computedOccurrences(withSupp, 'AAPL', true);
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.suppressed)).toHaveLength(1);
    // Suppressed rows can't mint — the IBS filter rejected the
    // candidate; minting would paper a signal that never emitted.
    expect(rows.find((r) => r.suppressed)!.mintable).toBe(false);
  });

  it('legacy flat-array zone sets read as emitted (deploy-window tolerance)', () => {
    // Pre-#1728 payloads carry a flat DotMarker[] — the deploy-window
    // seam the util must tolerate. Typed-`unknown` cast marks the seam.
    const legacy = dm({ zoneV1: [marker()] as unknown as NonNullable<IntervalData['dotMarkers']>['zoneV1'] });
    const rows = computedOccurrences(legacy, 'AAPL', true);
    expect(rows).toHaveLength(1);
    expect(rows[0].suppressed).toBe(false);
  });

  it('a malformed marker skips — one bad row never aborts the set', () => {
    const rows = computedOccurrences(
      dm({
        zoneV1: {
          emitted: [
            marker(),
            marker({ d: 'not-a-date', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
            marker({ signalType: '' }),
          ],
          suppressed: [],
        },
      }),
      'AAPL', false,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].occurrenceId).toBe('AAPL_2026-11-14_D_ST_TREND_RIDER_V1_LONG');
  });

  it('rows sort newest-first by signalBarDate', () => {
    const rows = computedOccurrences(
      dm({
        zoneV1: {
          emitted: [
            marker({ d: '2026-11-10', signalType: 'D_ST_TREND_RIDER_V1_LONG' }),
            marker({ d: '2026-11-14', signalType: 'D_ST_TREND_RIDER_V2_LONG', version: 'V2' }),
          ],
          suppressed: [],
        },
      }),
      'AAPL', false,
    );
    expect(rows.map((r) => r.signalBarDate)).toEqual(['2026-11-14', '2026-11-10']);
  });
});
