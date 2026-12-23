/**
 * Unit tests for the corruption-detection gaps fix (#2057).
 *   1. *_bars_repaired warn-logs must carry run attribution (runId /
 *      sequenceRunId / sequence / triggeredBy) so a corruption burst can
 *      be traced to the SA run that served it.
 *   2. The symbol-fetch (rs-symbol-cache) ingest path must emit
 *      symbol_fetch_bars_repaired with normalizeBar-equivalent wick flags —
 *      the m7 gap left by #1938.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';

import { wickFlagEntries, normalizeBar } from '../../functions/src/symbol-data-sync/symbol-data-bar-helpers';
import { fetchDailyBarsRange } from '../../functions/src/webhooks/symbol-fetch';
import { makeFetchBars } from '../../functions/src/symbol-data-sync/sds-worker';
import { barsRepairedPayload } from '../../functions/src/symbol-data-sync/symbol-data-backfill';

const requireFns = createRequire(new URL('../../functions/package.json', import.meta.url));
const { logger: loggerV2 } = requireFns('firebase-functions/v2');

describe('wickFlagEntries — shared wick-flag math (#2057)', () => {
  it('flags an implausible upper wick', () => {
    // h=300 vs body 100 → 3.0x
    assert.deepEqual(wickFlagEntries('2026-01-05', 100, 300, 100, 100), ['2026-01-05:h-flag@3.0x']);
  });

  it('flags an implausible lower wick', () => {
    assert.deepEqual(wickFlagEntries('2026-01-05', 100, 110, 40, 100), ['2026-01-05:l-flag@2.5x']);
  });

  it('keeps real wicks under the bound silent', () => {
    assert.deepEqual(wickFlagEntries('2026-01-05', 100, 140, 90, 105), []);
  });

  it('does not flag a structurally impossible h — repair precedes flag', () => {
    // h=90 below bodyMax=100 would be repaired to 100 → ratio 1 → no flag
    assert.deepEqual(wickFlagEntries('2026-01-05', 100, 90, 100, 100), []);
  });

  it('produces the same flag entries as normalizeBar on the same bar', () => {
    const repairs: string[] = [];
    const raw = { d: '2026-01-05', o: 100, h: 260, l: 100, c: 101 };
    normalizeBar(raw, repairs);
    const flags = repairs.filter((r) => r.includes('-flag@'));
    assert.deepEqual(flags, wickFlagEntries('2026-01-05', 100, 260, 100, 101));
  });
});

describe('symbol_fetch_bars_repaired — wick flag on rs-cache ingest (#2057 m7)', () => {
  const opts = { from: '2026-01-01', to: '2026-01-31', interval: 'DAILY' as const };
  const captureWarns = (t: any) => {
    const warns: Array<[string, any]> = [];
    t.mock.method(loggerV2, 'warn', (tag: string, payload: any) => { warns.push([tag, payload]); });
    return warns;
  };

  it('warn-logs a wick flag when a fetched bar carries an implausible high', async (t) => {
    const warns = captureWarns(t);
    await fetchDailyBarsRange('TEST', { ...opts, runId: 'RUN-9' }, {
      fetcher: async () => ({
        bars: [{ d: '2026-01-05', o: 100, h: 300, l: 100, c: 100, ac: 100 }],
      }),
      warn: async () => {},
    });
    const hit = warns.find(([tag]) => tag === 'symbol_fetch_bars_repaired');
    assert.ok(hit, 'expected symbol_fetch_bars_repaired warn');
    assert.equal(hit[1].symbol, 'TEST');
    assert.ok(hit[1].entries.includes('2026-01-05:h-flag@3.0x'));
    assert.equal(hit[1].flagged, 1);
    assert.equal(hit[1].structural, 0);
    assert.equal(hit[1].runId, 'RUN-9');
  });

  it('emits :h/:l structural entries for impossible bars — same convention as normalizeBar', async (t) => {
    const warns = captureWarns(t);
    await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({
        bars: [{ d: '2026-01-05', o: 100, h: 90, l: 100, c: 100, ac: 100 }],
      }),
      warn: async () => {},
    });
    const hit = warns.find(([tag]) => tag === 'symbol_fetch_bars_repaired');
    assert.ok(hit, 'structural impossibility must surface — it is the strongest corruption signature');
    assert.ok(hit[1].entries.includes('2026-01-05:h'));
    assert.equal(hit[1].structural, 1);
    assert.equal(hit[1].flagged, 0);
  });

  it('anchors the body on raw c — a divergent ac cannot drive a false entry', async (t) => {
    const warns = captureWarns(t);
    // ac=200 diverges from o/h/l's basis (#1955 class). ac-preferred close →
    // body 100-200 → h=110 < 200 → spurious ':h' structural entry.
    // normalizeBar's c-preferred basis → body 100-100 → clean bar, no warn.
    await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({
        bars: [{ d: '2026-01-05', o: 100, h: 110, l: 95, c: 100, ac: 200 }],
      }),
      warn: async () => {},
    });
    const hit = warns.find(([tag]) => tag === 'symbol_fetch_bars_repaired');
    assert.ok(!hit, `ac diverging from o/h/l basis must not drive entries: ${JSON.stringify(hit?.[1])}`);
  });

  it('derives the entry date from t when d is absent', async (t) => {
    const warns = captureWarns(t);
    const tMs = Date.UTC(2026, 0, 5);
    await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({
        bars: [{ t: tMs, o: 100, h: 300, l: 100, c: 100, ac: 100 }],
      }),
      warn: async () => {},
    });
    const hit = warns.find(([tag]) => tag === 'symbol_fetch_bars_repaired');
    assert.ok(hit?.[1].entries.includes('2026-01-05:h-flag@3.0x'));
  });

  it('stays silent on clean bars', async (t) => {
    const warns = captureWarns(t);
    await fetchDailyBarsRange('TEST', opts, {
      fetcher: async () => ({
        bars: [{ d: '2026-01-05', o: 100, h: 105, l: 98, c: 102, ac: 102 }],
      }),
      warn: async () => {},
    });
    assert.ok(!warns.some(([tag]) => tag === 'symbol_fetch_bars_repaired'));
  });
});

describe('sds_worker_bars_repaired — run attribution (#2057)', () => {
  const payload = {
    symbol: 'TEST',
    interval: 'DAILY',
    runId: 'RUN-1',
    sequenceRunId: 'SEQ-9',
    sequence: 'B',
    marketDate: '2026-01-05',
  };

  it('includes runId/sequenceRunId/sequence in the warn payload', async () => {
    const warns: Array<[string, any]> = [];
    const fakeLog = { warn: (tag: string, p: any) => { warns.push([tag, p]); } };
    const fetchBars = makeFetchBars(payload, {
      fetcher: async () => ({ bars: [{ d: '2026-01-05', o: 100, h: 90, l: 100, c: 100 }] }) as any,
      log: fakeLog,
    });
    await fetchBars('TEST', 'DAILY');
    const hit = warns.find(([tag]) => tag === 'sds_worker_bars_repaired');
    assert.ok(hit, 'expected sds_worker_bars_repaired warn (h < bodyMax triggers :h repair)');
    assert.equal(hit[1].runId, 'RUN-1');
    assert.equal(hit[1].sequenceRunId, 'SEQ-9');
    assert.equal(hit[1].sequence, 'B');
  });
});

describe('symbol_data_backfill_bars_repaired — trigger context (#2057)', () => {
  it('carries runId and triggeredBy when provided', () => {
    const p = barsRepairedPayload('TEST', ['2026-01-05:h'], { runId: 'RUN-7', triggeredBy: 'st_worker' });
    assert.equal(p.symbol, 'TEST');
    assert.deepEqual(p.entries, ['2026-01-05:h']);
    assert.equal(p.runId, 'RUN-7');
    assert.equal(p.triggeredBy, 'st_worker');
  });

  it('labels the path when no ctx is passed', () => {
    const p = barsRepairedPayload('TEST', ['2026-01-05:l']);
    assert.equal(p.triggeredBy, 'backfill');
  });
});
