/**
 * SignalService doc mapping (#1827) — the strict `st-signals` doc parser must
 * ACCEPT the '2D' timeframe: 2D nightly emission (#1823) writes records with
 * `timeframe: '2D'`, and a strict throw would kill the whole read stream for
 * any surface that queries across timeframes (gallery cards, review panes).
 */
import { stSignalDocToItem } from './signal.service';
import { SignalDirection, SignalStatus, SignalTimeframe } from '../common/constants';

const doc = (over: Record<string, unknown> = {}) => ({
  barDate: '2026-12-15',
  signalType: '2D_ST_TREND_RIDER_V1_LONG',
  symbol: 'AAPL',
  marketDate: '2026-12-15',
  timeframe: '2D',
  direction: 'long',
  status: 'CONFIRMED',
  indicators: {},
  ...over,
});

describe('stSignalDocToItem — 2D timeframe acceptance (#1827)', () => {
  it("maps a '2D' timeframe doc to SignalTimeframe.TWO_DAY", () => {
    const item = stSignalDocToItem('doc1', doc(), 'run-1');
    expect(item.timeframe).toBe(SignalTimeframe.TWO_DAY);
    expect(item.barDate).toBe('2026-12-15');
    expect(item.direction).toBe(SignalDirection.LONG);
    expect(item.status).toBe(SignalStatus.CONFIRMED);
  });

  it('still accepts the canonical D and W timeframes', () => {
    expect(stSignalDocToItem('d', doc({ timeframe: 'D' }), 'r').timeframe).toBe(SignalTimeframe.DAILY);
    expect(stSignalDocToItem('w', doc({ timeframe: 'W' }), 'r').timeframe).toBe(SignalTimeframe.WEEKLY);
  });

  it('still throws on an unknown timeframe — the strict contract holds', () => {
    expect(() => stSignalDocToItem('x', doc({ timeframe: 'M' }), 'r')).toThrow(/invalid "timeframe"/);
  });
});
