import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';
import {
  latestHtfWindowStatus,
  type IndicatorIntervalData,
  type IndicatorDataPoint,
} from '../../functions/src/st-cloud-function/indicator-computation';
import {
  computeZoneWindowStatuses,
  writeZoneWindowStatuses,
} from '../../functions/src/st-cloud-function/zone-window-status';
import type { OhlcBar } from '../../functions/src/common/market-data-types';

// Per-symbol zone-window status: the sign of the latest HTF zoneV2 that the
// FE "Zone window" virtual lists derive their membership from. Write path is
// dep-injected so tests never touch prod (#1855 guard backstops the seam).

function point(d: string, zoneV2: number | null): IndicatorDataPoint {
  return {
    d, zoneV1: null, zoneV2, diPlus: null, diMinus: null, diHist: null,
    htfDiHist: null, adx: null, bands: [], htfZoneV2: null,
  };
}

function bar(d: string): OhlcBar {
  return { d, o: 1, h: 1, l: 1, c: 1, v: 1 };
}

describe('latestHtfWindowStatus', () => {
  it('maps positive/negative/zero zoneV2 to long/short/neutral', () => {
    const data: IndicatorIntervalData = [
      point('2026-01-02', 4), point('2026-01-09', -2), point('2026-01-16', 0),
    ];
    assert.equal(latestHtfWindowStatus(data, '2026-01-03')?.status, 'long');
    assert.equal(latestHtfWindowStatus(data, '2026-01-10')?.status, 'short');
    assert.equal(latestHtfWindowStatus(data, '2026-01-17')?.status, 'neutral');
  });

  it('returns the HTF bar date that supplied the status', () => {
    const data = [point('2026-01-02', 4), point('2026-01-09', -2)];
    const res = latestHtfWindowStatus(data, '2026-01-10');
    assert.equal(res?.barDate, '2026-01-09');
  });

  it('ignores null zoneV2 entries — the most recent finite zone wins', () => {
    const data = [point('2026-01-02', 4), point('2026-01-09', null)];
    const res = latestHtfWindowStatus(data, '2026-01-16');
    assert.equal(res?.status, 'long');
    assert.equal(res?.barDate, '2026-01-02');
  });

  it('returns null before the first HTF bar and on empty data', () => {
    const data = [point('2026-01-09', 4)];
    assert.equal(latestHtfWindowStatus(data, '2026-01-05'), null);
    assert.equal(latestHtfWindowStatus([], '2026-01-05'), null);
  });
});

describe('computeZoneWindowStatuses', () => {
  const canned = (zoneV2: number | null) => (bars: OhlcBar[]): IndicatorIntervalData =>
    bars.map((b) => point(b.d, zoneV2));

  it('anchors weekly on the last daily bar, monthly on the last weekly bar', () => {
    const statuses = computeZoneWindowStatuses(
      [bar('2026-01-02'), bar('2026-01-03')],   // daily  → asOf 2026-01-03
      [bar('2026-01-02')],                       // weekly → asOf 2026-01-02
      [bar('2025-12-01'), bar('2026-01-05')],    // monthly: 01-05 is past the asOf
      canned(-1),
    );
    // Weekly interval is the single 2026-01-02 bar — inside the asOf window.
    assert.equal(statuses.weekly?.status, 'short');
    assert.equal(statuses.weekly?.barDate, '2026-01-02');
    // Monthly interval has 2026-01-05 (> lastWeekly 2026-01-02) — the status
    // must fall back to the prior 2025-12-01 bar, proving the weekly anchor.
    assert.equal(statuses.monthly?.status, 'short');
    assert.equal(statuses.monthly?.barDate, '2025-12-01');
  });

  it('yields null for a timeframe with no LTF anchor; computes the other independently', () => {
    const statuses = computeZoneWindowStatuses(
      [],
      [bar('2026-01-02')],
      [bar('2026-01-01')],
      canned(1),
    );
    assert.equal(statuses.weekly, null);   // no daily anchor
    assert.equal(statuses.monthly?.status, 'long');
  });
});

describe('writeZoneWindowStatuses', () => {
  const KEYS = ['K_SERVICE', 'FIRESTORE_EMULATOR_HOST', 'ALLOW_PROD_WRITES'] as const;
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  });
  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  });

  function fakeDb() {
    const calls: { docId: string; patch: Record<string, unknown> }[] = [];
    const db = {
      collection: () => ({
        doc: (id: string) => ({
          set: async (patch: Record<string, unknown>) => { calls.push({ docId: id, patch }); },
        }),
      }),
    } as unknown as FirebaseFirestore.Firestore;
    return { db, calls };
  }

  it('merges computed statuses onto st-symbols/{symbol} (uppercased id)', async () => {
    const { db, calls } = fakeDb();
    await writeZoneWindowStatuses('aapl', {
      weekly: { status: 'long', barDate: '2026-01-02' },
      monthly: { status: 'short', barDate: '2025-12-01' },
    }, { db, fieldValue: { serverTimestamp: () => 'TS' } });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].docId, 'AAPL');
    assert.deepEqual(calls[0].patch, {
      zoneWindowComputedAt: 'TS',
      weeklyZoneWindow: 'long',
      weeklyZoneWindowBarDate: '2026-01-02',
      monthlyZoneWindow: 'short',
      monthlyZoneWindowBarDate: '2025-12-01',
    });
  });

  it('writes only the computed timeframe — a null status is not touched', async () => {
    const { db, calls } = fakeDb();
    await writeZoneWindowStatuses('MSFT', {
      weekly: { status: 'neutral', barDate: '2026-01-02' },
      monthly: null,
    }, { db, fieldValue: { serverTimestamp: () => 'TS' } });

    assert.deepEqual(calls[0].patch, {
      zoneWindowComputedAt: 'TS',
      weeklyZoneWindow: 'neutral',
      weeklyZoneWindowBarDate: '2026-01-02',
    });
  });

  it('no-ops when both statuses are null', async () => {
    const { db, calls } = fakeDb();
    await writeZoneWindowStatuses('MSFT', { weekly: null, monthly: null }, { db });
    assert.equal(calls.length, 0);
  });

  it('refuses a prod write outside Cloud Run when the dep seam is not injected', async () => {
    await assert.rejects(
      () => writeZoneWindowStatuses('MSFT', {
        weekly: { status: 'long', barDate: '2026-01-02' },
        monthly: null,
      }),
      /writeZoneWindowStatuses.*prod Firestore write/s,
    );
  });
});
