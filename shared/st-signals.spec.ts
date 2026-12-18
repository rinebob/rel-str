/**
 * @topic #984 — ST Firestore Reorg (tasks #998/#999)
 *
 * Pins the canonical StSignal shape (st-signals/{SYM}_{barDate}_{signalType})
 * both BE and FE consume via `@st/signals`.
 */
import {
  ST_SIGNAL_STATUSES,
  ST_SIGNAL_TIMEFRAMES,
  normalizeStSignalDirection,
  stSignalPeriodClosed,
  stSignalStatusFromBarStatus,
  StSignal,
} from './st-signals';
import { TradeSide } from './common';

const SIGNAL: StSignal = {
  symbol: 'ADPT',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  barDate: '2026-10-14',
  marketDate: '2026-10-14',
  direction: TradeSide.LONG,
  timeframe: 'D',
  indicators: { close: 17.42, sma50: 16.9 },
  status: 'INTERIM',
  sourceRunId: 'run-abc',
  runIds: ['run-abc'],
  ticketIds: [],
  positionGroupIds: [],
  createdAt: '2026-10-14T21:00:00Z',
  updatedAt: '2026-10-14T21:00:00Z',
};

describe('StSignal', () => {
  it('carries the canonical identity + lineage fields', () => {
    for (const key of [
      'symbol', 'signalType', 'barDate', 'marketDate', 'direction', 'timeframe',
      'indicators', 'status', 'sourceRunId', 'runIds', 'ticketIds',
      'positionGroupIds', 'createdAt', 'updatedAt',
    ]) {
      expect(SIGNAL).toHaveProperty(key);
    }
  });

  it('pins the status + timeframe value sets', () => {
    expect(ST_SIGNAL_STATUSES).toEqual(['INTERIM', 'CONFIRMED']);
    expect(ST_SIGNAL_TIMEFRAMES).toEqual(['D', '2D', 'W', 'M']);
  });

  it('serializes to JSON and round-trips intact', () => {
    expect(JSON.parse(JSON.stringify(SIGNAL))).toEqual(SIGNAL);
  });

  it('direction reuses the shared TradeSide values', () => {
    const short: StSignal = { ...SIGNAL, direction: TradeSide.SHORT };
    expect(short.direction).toBe('short');
  });
});

describe('normalizeStSignalDirection', () => {
  it('maps legacy uppercase entries to TradeSide', () => {
    expect(normalizeStSignalDirection('LONG')).toBe(TradeSide.LONG);
    expect(normalizeStSignalDirection('SHORT')).toBe(TradeSide.SHORT);
    expect(normalizeStSignalDirection('long')).toBe(TradeSide.LONG);
  });

  it('rejects unknown directions', () => {
    expect(normalizeStSignalDirection('sideways')).toBeNull();
    expect(normalizeStSignalDirection(null)).toBeNull();
    expect(normalizeStSignalDirection(undefined)).toBeNull();
  });
});

describe('stSignalStatusFromBarStatus', () => {
  it('barStatus 1 → CONFIRMED; -1/0/undefined → INTERIM', () => {
    expect(stSignalStatusFromBarStatus(1)).toBe('CONFIRMED');
    expect(stSignalStatusFromBarStatus(-1)).toBe('INTERIM');
    expect(stSignalStatusFromBarStatus(0)).toBe('INTERIM');
    expect(stSignalStatusFromBarStatus(undefined)).toBe('INTERIM');
  });
});

describe('stSignalPeriodClosed (#1754)', () => {
  it('D/2D: closed only when barDate is strictly before the run date', () => {
    expect(stSignalPeriodClosed('2026-12-15', 'D', '2026-12-16')).toBe(true);
    expect(stSignalPeriodClosed('2026-12-16', 'D', '2026-12-16')).toBe(false);
    expect(stSignalPeriodClosed('2026-12-17', 'D', '2026-12-16')).toBe(false);
    expect(stSignalPeriodClosed('2026-12-15', '2D', '2026-12-16')).toBe(true);
  });

  it('W: closed when barDate\'s Mon–Sun week ended before the run\'s week', () => {
    // barDate Wed 12-16 (week of Mon 12-14) — same-week Friday/Saturday
    // runs leave it open; Monday 12-21 closes it.
    expect(stSignalPeriodClosed('2026-12-16', 'W', '2026-12-18')).toBe(false);
    expect(stSignalPeriodClosed('2026-12-16', 'W', '2026-12-19')).toBe(false);
    expect(stSignalPeriodClosed('2026-12-16', 'W', '2026-12-21')).toBe(true);
    // barDate Mon 12-14 itself — same rule.
    expect(stSignalPeriodClosed('2026-12-14', 'W', '2026-12-21')).toBe(true);
    expect(stSignalPeriodClosed('2026-12-14', 'W', '2026-12-20')).toBe(false);
  });

  it('M: closed when barDate\'s calendar month ended', () => {
    expect(stSignalPeriodClosed('2026-11-30', 'M', '2026-12-01')).toBe(true);
    expect(stSignalPeriodClosed('2026-11-15', 'M', '2026-11-30')).toBe(false);
    expect(stSignalPeriodClosed('2026-12-01', 'M', '2026-12-31')).toBe(false);
    expect(stSignalPeriodClosed('2026-12-31', 'M', '2027-01-02')).toBe(true);
  });

  it('malformed dates are undecidable — never closed, never throws', () => {
    for (const tf of ['D', '2D', 'W', 'M'] as const) {
      expect(stSignalPeriodClosed('not-a-date', tf, '2026-12-16')).toBe(false);
      expect(stSignalPeriodClosed('2026-13-40', tf, '2026-12-16')).toBe(false);
      expect(stSignalPeriodClosed('2026-12-15', tf, 'garbage')).toBe(false);
    }
  });
});
