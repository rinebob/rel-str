/**
 * Unit tests for the rs-symbol-cache / pairs zero-value guard (#1965).
 * SA's 0.0001 placeholder bars must be treated as "no data" on this
 * ingest surface exactly as normalizeBar treats them on the symbol-data
 * surface (#1955).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MIN_VALID_PRICE, isValidPrice } from '../../functions/src/common/market-data-types';
import {
  effectiveClose,
  findPrevTradingClose,
  isWeekendDay,
  lastPctWindow,
  pctByDay,
} from '../../functions/src/webhooks/rs-bars';
import { fetchDailyBarsRange } from '../../functions/src/webhooks/symbol-fetch';
import { buildPhaseSeries } from '../../functions/src/webhooks/rs-series';
import { normalizePartnerDailyBar } from '../../functions/src/rs-chart-bars.callables';
import { normalizeBars } from '../../functions/src/st-cloud-function/strategies/st-trend-rider/st-trend-rider.strategy';
import { RsPhase } from '../../functions/src/types/partner';

const silentLogger = { info() {}, warn() {}, error() {}, debug() {} };
// Far-future `from` makes inRequestedRange() false everywhere, which
// suppresses the fire-and-forget persistWarning prod writes in tests.
const noWarns = { from: '9999-01-01' };

describe('isValidPrice / MIN_VALID_PRICE (#1965)', () => {
  it('MIN_VALID_PRICE is the shared sub-penny threshold', () => {
    assert.equal(MIN_VALID_PRICE, 0.01);
  });

  it('rejects placeholder and non-positive closes', () => {
    for (const bad of [0.0001, 0, -5, NaN, undefined, null, 'x']) {
      assert.equal(isValidPrice(bad), false, `expected ${String(bad)} to be invalid`);
    }
  });

  it('accepts real prices at and above a cent', () => {
    for (const good of [0.01, 0.011, 142.55, 5000]) {
      assert.equal(isValidPrice(good), true, `expected ${good} to be valid`);
    }
  });
});

describe('effectiveClose — ac-preferred pipeline convention', () => {
  it('prefers ac and falls back to c', () => {
    assert.equal(effectiveClose({ ac: 142.55, c: 0.0001 }), 142.55);
    assert.equal(effectiveClose({ c: 100 }), 100);
    assert.equal(effectiveClose({ ac: 50 }), 50);
  });

  it('falls back to a real c when ac is the placeholder (no shadowing)', () => {
    assert.equal(effectiveClose({ ac: 0.0001, c: 142.55 }), 142.55);
    assert.equal(effectiveClose({ ac: 0, c: 50 }), 50);
  });

  it('yields NaN (invalid) when neither field carries a price', () => {
    assert.ok(!isValidPrice(effectiveClose({ c: 0.0001 })));
    assert.ok(!isValidPrice(effectiveClose({})));
    assert.ok(!isValidPrice(effectiveClose(undefined)));
  });
});

describe('isWeekendDay — unverifiable days are non-trading (#1965 review)', () => {
  it('treats missing/malformed day strings as non-trading', () => {
    assert.equal(isWeekendDay(undefined), true);
    assert.equal(isWeekendDay(''), true);
    assert.equal(isWeekendDay('garbage'), true);
  });

  it('still identifies real weekends vs weekdays', () => {
    assert.equal(isWeekendDay('2026-01-10'), true);  // Sat
    assert.equal(isWeekendDay('2026-01-12'), false); // Mon
  });
});

describe('findPrevTradingClose — placeholder = no data (#1965)', () => {
  it('returns the previous bar close for the normal case', () => {
    const bars = [{ d: '2026-01-05', ac: 100 }, { d: '2026-01-06', ac: 101 }];
    assert.equal(findPrevTradingClose(bars, 1), 100);
  });

  it('skips a sub-penny placeholder prev and reaches the last real close', () => {
    const bars = [
      { d: '2026-01-05', ac: 100 },
      { d: '2026-01-06', c: 0.0001 }, // placeholder — no usable close
      { d: '2026-01-07', ac: 110 },
    ];
    assert.equal(findPrevTradingClose(bars, 2), 100);
  });

  it('skips weekend bars as before', () => {
    const bars = [
      { d: '2026-01-09', ac: 100 }, // Fri
      { d: '2026-01-10', ac: 999 }, // Sat — never a prev close
      { d: '2026-01-12', ac: 110 }, // Mon
    ];
    assert.equal(findPrevTradingClose(bars, 2), 100);
  });

  it('returns undefined when no usable prev exists', () => {
    assert.equal(findPrevTradingClose([{ d: '2026-01-05', c: 0.0001 }], 0), undefined);
    assert.equal(findPrevTradingClose([{ d: '2026-01-05', c: 0.0001 }, { d: '2026-01-06', ac: 5 }], 1), undefined);
  });
});

describe('pctByDay — sub-penny bars treated as no data (#1965)', () => {
  it('computes percent change vs the prior close', () => {
    const m = pctByDay([{ d: '2026-01-05', ac: 100 }, { d: '2026-01-06', ac: 110 }]);
    assert.equal(m.get('2026-01-05'), 0);
    assert.equal(m.get('2026-01-06'), 10);
  });

  it('produces no entry for a placeholder day (no -99.99% phantom)', () => {
    const m = pctByDay([{ d: '2026-01-05', ac: 100 }, { d: '2026-01-06', c: 0.0001 }]);
    assert.ok(!m.has('2026-01-06'));
  });

  it('computes pct vs the last REAL close across a placeholder gap', () => {
    const m = pctByDay([
      { d: '2026-01-05', ac: 100 },
      { d: '2026-01-06', c: 0.0001 },
      { d: '2026-01-07', ac: 110 },
    ]);
    assert.equal(m.get('2026-01-07'), 10);
  });

  it('keeps a bar whose c is placeholder but ac is real (ac rescue)', () => {
    const m = pctByDay([
      { d: '2026-01-05', ac: 100 },
      { d: '2026-01-06', c: 0.0001, ac: 142.55 },
    ]);
    assert.ok(m.has('2026-01-06'));
    assert.equal(m.get('2026-01-06'), 42.55);
  });
});

describe('lastPctWindow — placeholder days skipped, not fabricated (#1965 review)', () => {
  it('skips days with no pct entry instead of counting a flat 0', () => {
    const bars = [
      { d: '2026-01-02', ac: 100 },   // Fri
      { d: '2026-01-05', ac: 101 },   // Mon
      { d: '2026-01-06', c: 0.0001 }, // placeholder — produces no pct entry
      { d: '2026-01-07', ac: 102 },   // Wed
      { d: '2026-01-08', ac: 103 },
      { d: '2026-01-09', ac: 104 },
      { d: '2026-01-12', ac: 105 },   // Mon
    ];
    const m = pctByDay(bars);
    const win = lastPctWindow(bars, bars.length - 1, m);
    assert.equal(win.length, 5);
    assert.deepEqual(win, [
      m.get('2026-01-05'),
      m.get('2026-01-07'),
      m.get('2026-01-08'),
      m.get('2026-01-09'),
      m.get('2026-01-12'),
    ]);
  });

  it('keeps a legitimately flat 0% day (it has a pct entry)', () => {
    const bars = [
      { d: '2026-01-05', ac: 100 },
      { d: '2026-01-06', ac: 100 }, // real flat day
      { d: '2026-01-07', ac: 101 },
      { d: '2026-01-08', ac: 102 },
      { d: '2026-01-09', ac: 103 },
      { d: '2026-01-12', ac: 104 },
    ];
    const m = pctByDay(bars);
    const win = lastPctWindow(bars, bars.length - 1, m);
    assert.equal(win.length, 5);
    assert.ok(win.includes(0), 'a real 0% day belongs in the window');
  });
});

describe('fetchDailyBarsRange — zero-value drop at the cache choke point (#1965)', () => {
  const opts = { from: '2026-01-01', to: '2026-01-31', interval: 'DAILY' as const };

  it('drops bars with no usable close from the returned array', async () => {
    const warns: string[] = [];
    const bars = await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({
        bars: [
          { d: '2026-01-05', c: 50, ac: 50 },
          { d: '2026-01-06', c: 0.0001 },
          { d: '2026-01-07', c: 55, ac: 55 },
        ],
      }),
      warn: async (type: string) => { warns.push(type); },
    });
    assert.deepEqual(bars.map((b) => b.d), ['2026-01-05', '2026-01-07']);
    assert.ok(warns.includes('sa_bar_anomaly'));
  });

  it('rescues a placeholder-c bar carrying a real ac', async () => {
    const bars = await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({ bars: [{ d: '2026-01-06', c: 0.0001, ac: 142.55 }] }),
      warn: async () => {},
    });
    assert.equal(bars.length, 1);
  });

  it('keeps a placeholder-close bar that still carries a real intraday price', async () => {
    const bars = await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({ bars: [{ d: '2026-01-06', c: 0.0001, ip: 50.5 }] }),
      warn: async () => {},
    });
    assert.equal(bars.length, 1);
  });

  it('returns [] rather than a placeholder-only array', async () => {
    const bars = await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({ bars: [{ d: '2026-01-06', c: 0.0001 }, { d: '2026-01-07', c: 0 }] }),
      warn: async () => {},
    });
    assert.deepEqual(bars, []);
  });
});

describe('buildPhaseSeries — sub-penny closes are missing data (#1965)', () => {
  it('skips a placeholder-close day and derives cp vs the last real close', () => {
    const baseline = [
      { d: '2026-01-05', ac: 100, cp: 0 },
      { d: '2026-01-06', c: 0.0001 },
      { d: '2026-01-07', ac: 110 }, // cp absent → derived: prev real close is 100 → +10%
    ];
    const target = [
      { d: '2026-01-05', ac: 200, cp: 0 },
      { d: '2026-01-06', ac: 201, cp: 0.5 },
      { d: '2026-01-07', ac: 202, cp: 0.5 },
    ];
    const out = buildPhaseSeries(baseline, target, RsPhase.POST, 'SPY', 'QQQ', silentLogger, noWarns);
    const days = out.map((p) => p.day);
    assert.ok(days.includes('2026-01-05'));
    assert.ok(!days.includes('2026-01-06'), 'placeholder baseline day must be skipped');
    assert.ok(days.includes('2026-01-07'));
    const day7 = out.find((p) => p.day === '2026-01-07')!;
    assert.ok(Math.abs(day7.baseCp - 10) < 0.001, `expected derived baseCp ≈10, got ${day7.baseCp}`);
  });
});

describe('normalizePartnerDailyBar — never emits a placeholder close (#1965 review)', () => {
  it('rescues close via ac and flags the rescue', () => {
    const dto = normalizePartnerDailyBar({ d: '2026-01-06', c: 0.0001, ac: 142.55 } as any);
    assert.equal(dto.close, 142.55);
    assert.ok(dto.issues?.includes('close_rescued_ac'));
  });

  it('omits close and flags when neither c nor ac is usable', () => {
    const dto = normalizePartnerDailyBar({ d: '2026-01-06', c: 0.0001, ip: 50.5, o: 0.0001, h: 0.0001, l: 0.0001 } as any);
    assert.equal(dto.close, undefined);
    assert.ok(dto.issues?.includes('close_invalid'));
    assert.equal(dto.open, undefined, 'sub-penny open must not be emitted');
  });

  it('passes a normal bar through unchanged', () => {
    const dto = normalizePartnerDailyBar({ d: '2026-01-06', o: 49, h: 51, l: 48, c: 50, v: 100 } as any);
    assert.equal(dto.close, 50);
    assert.equal(dto.open, 49);
    assert.equal(dto.issues, undefined);
  });
});

describe('st-trend-rider normalizeBars — validity filter (#1965)', () => {
  it('drops placeholder bars and rescues via ac', () => {
    const out = normalizeBars([
      { d: '2026-01-05', o: 49, h: 51, l: 48, c: 50 },
      { d: '2026-01-06', c: 0.0001, ac: 140 }, // placeholder c, real ac → rescued
      { d: '2026-01-07', c: 0.0001 },          // no usable close → dropped
    ]);
    assert.equal(out.length, 2);
    assert.equal(out[1].close, 140);
    assert.equal(out[1].date, '2026-01-06');
  });

  it('drops a bar whose close and ac are both placeholders', () => {
    assert.equal(normalizeBars([{ d: '2026-01-06', c: 0.0001, ac: 0.0001 }]).length, 0);
  });

  it('falls back to close for sub-penny o/h/l fields (normalizeBar parity)', () => {
    const out = normalizeBars([{ d: '2026-01-06', o: 0.0001, h: 0.0001, l: 0.0001, c: 140 }]);
    assert.equal(out.length, 1);
    assert.equal(out[0].open, 140);
    assert.equal(out[0].high, 140);
    assert.equal(out[0].low, 140);
  });
});
