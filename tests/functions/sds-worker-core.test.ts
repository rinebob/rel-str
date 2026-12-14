/**
 * Unit tests for SDS task worker — per-interval fetch and Firestore write paths.
 */

import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';

import { processSymbolInterval, type SdsWorkerDeps } from '../../functions/src/symbol-data-sync/sds-worker-core';
import { normalizeBar } from '../../functions/src/symbol-data-sync/symbol-data-bar-helpers';
import type { OhlcBar } from '../../functions/src/common/market-data-types';

// ── Mock infrastructure ──────────────────────────────────────────────

interface MockDb {
  docs: Map<string, Record<string, unknown>>;
  collection(name: string): { doc(id: string): any };
  batch(): any;
}

function createMockDb(): MockDb {
  const docs = new Map<string, Record<string, unknown>>();
  function makeDocRef(path: string): any {
    return {
      _path: path,
      async get() {
        const existing = docs.get(path);
        return { data: () => existing, exists: !!existing };
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        const merge = opts?.merge ?? false;
        if (merge) {
          docs.set(path, { ...docs.get(path) ?? {}, ...data });
        } else {
          docs.set(path, { ...data });
        }
      },
      collection(sub: string) {
        return { doc(id: string) { return makeDocRef(`${path}/${sub}/${id}`); } };
      },
    };
  }
  return {
    docs,
    collection(name: string) { return { doc(id: string) { return makeDocRef(`${name}/${id}`); } }; },
    batch() {
      const ops: Array<any> = [];
      return {
        set(ref: any, data: any, opts?: any) { ops.push({ ref, data, merge: opts?.merge ?? false }); },
        async commit() {
          for (const op of ops) {
            const path = op.ref._path;
            if (op.merge) {
              docs.set(path, { ...docs.get(path) ?? {}, ...op.data });
            } else {
              docs.set(path, { ...op.data });
            }
          }
        },
      };
    },
  };
}

const SAMPLE_BARS: OhlcBar[] = [
  { d: '2026-01-20', o: 100, h: 105, l: 99, c: 103, v: 1000 },
  { d: '2026-01-21', o: 103, h: 108, l: 102, c: 107, v: 1200 },
  { d: '2026-01-22', o: 107, h: 110, l: 106, c: 109, v: 900 },
  { d: '2026-01-23', o: 109, h: 112, l: 108, c: 111, v: 1100 },
  { d: '2026-01-24', o: 111, h: 115, l: 110, c: 114, v: 800 },
];

// One bar per ISO week — weekly docs dedup by period, so same-week
// fixtures would collapse to a single bar.
const WEEKLY_BARS: OhlcBar[] = [
  { d: '2025-12-26', o: 90, h: 95, l: 89, c: 94, v: 900 },
  { d: '2026-01-02', o: 94, h: 99, l: 93, c: 98, v: 950 },
  { d: '2026-01-09', o: 98, h: 103, l: 97, c: 102, v: 1000 },
  { d: '2026-01-16', o: 102, h: 107, l: 101, c: 106, v: 1050 },
  { d: '2026-01-24', o: 111, h: 115, l: 110, c: 114, v: 800 },
];

// One bar per calendar month — same period-dedup reasoning as weekly.
const MONTHLY_BARS: OhlcBar[] = [
  { d: '2025-09-30', o: 80, h: 85, l: 79, c: 84, v: 900 },
  { d: '2025-10-31', o: 84, h: 89, l: 83, c: 88, v: 950 },
  { d: '2025-11-28', o: 88, h: 93, l: 87, c: 92, v: 1000 },
  { d: '2025-12-31', o: 92, h: 97, l: 91, c: 96, v: 1050 },
  { d: '2026-01-24', o: 111, h: 115, l: 110, c: 114, v: 800 },
];

function createWorkerDeps(db: MockDb, barsByInterval: Record<string, OhlcBar[]>): SdsWorkerDeps {
  return {
    db: db as any,
    async fetchBars(symbol: string, interval: string) {
      return barsByInterval[interval] ?? [];
    },
  };
}

// ── Tests ────────────────────────────────────────────────────────────

describe('processSymbolInterval — POST DAILY', () => {
  let db: MockDb;
  let deps: SdsWorkerDeps;

  beforeEach(() => {
    db = createMockDb();
    deps = createWorkerDeps(db, { DAILY: SAMPLE_BARS });
  });

  it('writes daily year shard and currentPrice', async () => {
    const result = await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'DAILY',
      runId: '2026-01-24-FRI-A-DAILY-LIVE-POST-1335',
      sequenceRunId: '2026-01-24-POST-A',
      sequence: 'A',
      marketDate: '2026-01-24',
    }, deps);

    assert.equal(result.status, 'ok');

    // Daily shard should exist for 2026
    const shard = db.docs.get('symbol-data/AAPL/daily/2026') as { interval: string; bars: OhlcBar[] } | undefined;
    assert.ok(shard);
    assert.equal(shard.interval, 'daily');
    assert.equal(shard.bars.length, 5);

    // currentPrice should be written from latest bar close
    const root = db.docs.get('symbol-data/AAPL') as {
      currentPrice?: { price: number; date: string };
      lastDailyBarDate?: string;
      lastBarSyncedAt?: unknown;
    } | undefined;
    assert.ok(root?.currentPrice);
    assert.equal(root.currentPrice.price, 114);
    assert.equal(root.currentPrice.date, '2026-01-24');

    // SDS worker must update root metadata so the frontend indicator cache invalidates
    assert.equal(root.lastDailyBarDate, '2026-01-24');
    assert.ok(root.lastBarSyncedAt);
  });

  it('does NOT write weekly or monthly docs', async () => {
    await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'DAILY',
      runId: '2026-01-24-FRI-A-DAILY-LIVE-POST-1335',
      sequenceRunId: '2026-01-24-POST-A',
      sequence: 'A',
      marketDate: '2026-01-24',
    }, deps);

    assert.ok(!db.docs.has('symbol-data/AAPL/weekly/all'));
    assert.ok(!db.docs.has('symbol-data/AAPL/monthly/all'));
  });
});

describe('processSymbolInterval — POST WEEKLY', () => {
  it('writes weekly doc only, no currentPrice', async () => {
    const db = createMockDb();
    const deps = createWorkerDeps(db, { WEEKLY: WEEKLY_BARS });

    const result = await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'WEEKLY',
      runId: '2026-01-24-FRI-A-WEEKLY-LIVE-POST-1335',
      sequenceRunId: '2026-01-24-POST-A',
      sequence: 'A',
      marketDate: '2026-01-24',
    }, deps);

    assert.equal(result.status, 'ok');

    const weekly = db.docs.get('symbol-data/AAPL/weekly/all') as { interval: string; bars: OhlcBar[] } | undefined;
    assert.ok(weekly);
    assert.equal(weekly.interval, 'weekly');
    assert.equal(weekly.bars.length, 5);

    // No currentPrice
    const root = db.docs.get('symbol-data/AAPL') as {
      currentPrice?: { price: number; date: string };
      lastWeeklyBarDate?: string;
      lastBarSyncedAt?: unknown;
    } | undefined;
    assert.ok(!root?.currentPrice);
    assert.equal(root?.lastWeeklyBarDate, '2026-01-24');
    assert.ok(root?.lastBarSyncedAt);

    // No daily shard
    assert.ok(!db.docs.has('symbol-data/AAPL/daily/2026'));
  });
});

describe('processSymbolInterval — POST MONTHLY', () => {
  it('writes monthly doc only, no currentPrice', async () => {
    const db = createMockDb();
    const deps = createWorkerDeps(db, { MONTHLY: MONTHLY_BARS });

    const result = await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'MONTHLY',
      runId: '2026-01-24-FRI-A-MONTHLY-LIVE-POST-1335',
      sequenceRunId: '2026-01-24-POST-A',
      sequence: 'A',
      marketDate: '2026-01-24',
    }, deps);

    assert.equal(result.status, 'ok');

    const monthly = db.docs.get('symbol-data/AAPL/monthly/all') as { interval: string; bars: OhlcBar[] } | undefined;
    assert.ok(monthly);
    assert.equal(monthly.interval, 'monthly');
    assert.equal(monthly.bars.length, 5);

    const root = db.docs.get('symbol-data/AAPL') as {
      currentPrice?: { price: number; date: string };
      lastMonthlyBarDate?: string;
      lastBarSyncedAt?: unknown;
    } | undefined;
    assert.ok(!root?.currentPrice);
    assert.equal(root?.lastMonthlyBarDate, '2026-01-24');
    assert.ok(root?.lastBarSyncedAt);
  });
});

describe('processSymbolInterval — period dedup (#1941)', () => {
  it('WEEKLY collapses same-ISO-week bars, keeping the latest-dated bar', async () => {
    const db = createMockDb();
    // Stale accumulation from the bug: two bars in the same ISO week (Jan 19–25),
    // plus an older bar in the prior week that must be preserved.
    db.docs.set('symbol-data/AAPL/weekly/all', {
      interval: 'weekly',
      bars: [
        { d: '2026-01-16', o: 95, h: 99, l: 94, c: 98 },
        { d: '2026-01-20', o: 100, h: 105, l: 99, c: 103 },
        { d: '2026-01-22', o: 107, h: 110, l: 106, c: 109 },
      ],
    });
    const deps = createWorkerDeps(db, {
      WEEKLY: [{ d: '2026-01-23', o: 109, h: 112, l: 108, c: 111, v: 1100 }],
    });

    const result = await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'WEEKLY',
      runId: '2026-01-23-FRI-A-WEEKLY-LIVE-POST-1335',
      sequenceRunId: '2026-01-23-POST-A',
      sequence: 'A',
      marketDate: '2026-01-23',
    }, deps);

    assert.equal(result.status, 'ok');
    const weekly = db.docs.get('symbol-data/AAPL/weekly/all') as { bars: OhlcBar[] };
    assert.deepEqual(weekly.bars.map((b) => b.d), ['2026-01-16', '2026-01-23']);
    // The surviving same-week bar carries the incoming bar's values
    assert.equal(weekly.bars[1].c, 111);
  });

  it('MONTHLY collapses same-month bars, keeping the latest-dated bar', async () => {
    const db = createMockDb();
    db.docs.set('symbol-data/AAPL/monthly/all', {
      interval: 'monthly',
      bars: [
        { d: '2025-12-31', o: 90, h: 95, l: 89, c: 94 },
        { d: '2026-01-15', o: 100, h: 105, l: 99, c: 103 },
        { d: '2026-01-22', o: 107, h: 110, l: 106, c: 109 },
      ],
    });
    const deps = createWorkerDeps(db, {
      MONTHLY: [{ d: '2026-01-30', o: 109, h: 112, l: 108, c: 111, v: 1100 }],
    });

    const result = await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'MONTHLY',
      runId: '2026-01-30-FRI-A-MONTHLY-LIVE-POST-1335',
      sequenceRunId: '2026-01-30-POST-A',
      sequence: 'A',
      marketDate: '2026-01-30',
    }, deps);

    assert.equal(result.status, 'ok');
    const monthly = db.docs.get('symbol-data/AAPL/monthly/all') as { bars: OhlcBar[] };
    assert.deepEqual(monthly.bars.map((b) => b.d), ['2025-12-31', '2026-01-30']);
    const root = db.docs.get('symbol-data/AAPL') as { lastMonthlyBarDate?: string };
    assert.equal(root?.lastMonthlyBarDate, '2026-01-30');
  });
});

describe('processSymbolInterval — edge cases', () => {
  it('returns skipped when no bars fetched', async () => {
    const db = createMockDb();
    const deps = createWorkerDeps(db, {});

    const result = await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'DAILY',
      runId: '2026-01-24-FRI-A-DAILY-LIVE-POST-1335',
      sequenceRunId: '2026-01-24-POST-A',
      sequence: 'A',
      marketDate: '2026-01-24',
    }, deps);

    assert.equal(result.status, 'skipped');
  });

  it('writes to multiple year shards when bars span year boundary', async () => {
    const db = createMockDb();
    const bars: OhlcBar[] = [
      { d: '2025-12-30', o: 100, h: 105, l: 99, c: 103, v: 1000 },
      { d: '2026-01-02', o: 103, h: 108, l: 102, c: 107, v: 1200 },
    ];
    const deps = createWorkerDeps(db, { DAILY: bars });

    await processSymbolInterval({
      symbol: 'AAPL',
      interval: 'DAILY',
      runId: '2026-01-02-FRI-A-DAILY-LIVE-POST-1335',
      sequenceRunId: '2026-01-02-POST-A',
      sequence: 'A',
      marketDate: '2026-01-02',
    }, deps);

    assert.ok(db.docs.has('symbol-data/AAPL/daily/2025'));
    assert.ok(db.docs.has('symbol-data/AAPL/daily/2026'));
  });
});

describe('normalizeBar — zero-value reject (#1955)', () => {
  it('drops SA 0.0001 placeholder bars — they are markers, not prices', () => {
    assert.equal(normalizeBar({ d: '2026-03-31', o: 0.0001, h: 0.0001, l: 0.0001, c: 0.0001 }), null);
  });

  it('drops non-positive and sub-penny closes', () => {
    assert.equal(normalizeBar({ d: '2026-03-31', c: 0 }), null);
    assert.equal(normalizeBar({ d: '2026-03-31', c: -5 }), null);
    assert.equal(normalizeBar({ d: '2026-03-31', c: 0.009 }), null);
  });

  it('drops a placeholder arriving via the adjusted-close field', () => {
    assert.equal(normalizeBar({ d: '2026-03-31', ac: 0.0001 }), null);
  });

  it('falls back to `ac` when `c` is present but not a real price', () => {
    const bar = normalizeBar({ d: '2026-03-31', o: 52, h: 53, l: 51, c: 0, ac: 52.34 });
    assert.equal(bar!.c, 52.34);
  });

  it('prefers `c` over `ac` when both are real prices — keeps o/h/l basis', () => {
    const bar = normalizeBar({ d: '2026-03-31', o: 52, h: 53, l: 51, c: 52.30, ac: 52.34 });
    assert.equal(bar!.c, 52.30);
  });

  it('substitutes the close for partial-placeholder o/h/l fields', () => {
    const bar = normalizeBar({ d: '2026-03-31', o: 0.0001, h: 0.0001, l: 0.0001, c: 100 });
    assert.deepEqual(
      { o: bar!.o, h: bar!.h, l: bar!.l, c: bar!.c },
      { o: 100, h: 100, l: 100, c: 100 },
    );
  });

  it('keeps bars at the penny boundary and above', () => {
    assert.ok(normalizeBar({ d: '2026-03-31', o: 0.01, h: 0.02, l: 0.01, c: 0.01 }));
    assert.ok(normalizeBar({ d: '2026-03-31', o: 100, h: 105, l: 99, c: 103 }));
  });
});

