import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildNetSeries,
  positionExitRecord,
  runManageExitScan,
  scanPosition,
} from '../../../functions/src/options-strategy-engine/passes/manage-exit-scan-pass';
import type {
  ManageExitScanDeps,
  ManagePosition,
} from '../../../functions/src/options-strategy-engine/passes/manage-exit-scan-pass';
import type { RunnableManageInstance } from '../../../functions/src/options-strategy-engine/manage-instance-reader';
import { OptionType } from '../../../shared/options-common';
import { TradeSide } from '../../../shared/common';
import { PositionStatus } from '../../../functions/src/options-strategy-engine/types';
import type { PositionLeg } from '../../../functions/src/options-strategy-engine/types';
import type { ManageVariant } from '../../../shared/manage-variant-contracts';
import type { ExitStrategyDef } from '../../../shared/options-analysis-registry';
import { EXIT_STRATEGIES, EXIT_REGISTRY_VERSION } from '../../../shared/options-analysis-registry';
import type { AnalysisResultDoc } from '../../../shared/options-analysis-contracts';
import type { PartnerHistoricalOptionsContractV2Response } from '../../../shared/options-contract-contracts';

// ── Fixtures ────────────────────────────────────────────────────────────────

const MARKET_DATE = '2026-02-06'; // Friday — a week after open
const OPEN_DATE = '2026-01-30'; // Friday
const EXPIRY = '2026-02-27'; // 28 DTE at open

function pscVariant(): ManageVariant {
  return {
    id: 'pcs-28-30-15',
    name: 'put credit spread 30-15 28',
    templateId: 'pcs',
    dte: 28,
    legs: [
      { kind: 'option', type: OptionType.PUT, targetDelta: 0.3, dte: 28, side: TradeSide.SHORT },
      { kind: 'option', type: OptionType.PUT, targetDelta: 0.15, dte: 28, side: TradeSide.LONG },
    ],
  };
}

function makeInstance(overrides: Partial<RunnableManageInstance> = {}): RunnableManageInstance {
  return {
    id: 'QQQ-PCS-28-30-15-ALL',
    variantRef: 'pcs-28-30-15',
    variant: pscVariant(),
    symbol: 'QQQ',
    mode: 'paper',
    trigger: 'daily',
    stopType: 'ALL',
    runState: 'ACTIVE',
    userId: 'test-user',
    paperAccountId: 'acct-1',
    createdAt: '2026-01-15T00:00:00Z',
    updatedAt: '2026-01-15T00:00:00Z',
    ...overrides,
  };
}

const SHORT_LEG: PositionLeg = {
  id: 'leg-short',
  type: OptionType.PUT,
  side: TradeSide.SHORT,
  strike: 480,
  expiration: EXPIRY,
  openDate: OPEN_DATE,
  contractID: 'QQQ260227P00480000',
  premium: 2.5,
};
const LONG_LEG: PositionLeg = {
  id: 'leg-long',
  type: OptionType.PUT,
  side: TradeSide.LONG,
  strike: 470,
  expiration: EXPIRY,
  openDate: OPEN_DATE,
  contractID: 'QQQ260227P00470000',
  premium: 1.0,
};

function makePosition(overrides: Partial<ManagePosition> = {}): ManagePosition {
  return {
    id: 'QQQ-PCS-28-30-15-ALL-2026-01-30',
    instanceId: 'QQQ-PCS-28-30-15-ALL',
    symbol: 'QQQ',
    status: PositionStatus.OPEN,
    premiumCollected: 150,
    capitalRequired: 850,
    openDate: OPEN_DATE,
    currentValue: 100,
    currentValueAsOf: MARKET_DATE,
    unrealizedPnl: 50,
    legs: [SHORT_LEG, LONG_LEG],
    ...overrides,
  };
}

/** Decaying short-put-spread marks — net cost-to-close falls from the
 *  1.50 entry credit toward ~0.20 (fires target-90 & price-50; 1.00
 *  exactly hits price-100 on day 3). */
function legSeries(shortMarks: number[], longMarks: number[], dates: string[]) {
  return { shortMarks, longMarks, dates };
}

const DATES = [
  OPEN_DATE,
  '2026-02-02',
  '2026-02-03',
  '2026-02-04',
  '2026-02-05',
  MARKET_DATE,
];
const DECAY = legSeries(
  [2.5, 2.25, 1.875, 1.625, 1.25, 0.75],
  [1.0, 0.875, 0.75, 0.625, 0.5, 0.625],
  DATES,
);
// Net (binary-exact): 1.50, 1.375, 1.125, 1.00, 0.75, 0.125

function seriesResp(marks: number[], dates: string[]): PartnerHistoricalOptionsContractV2Response {
  return {
    symbol: 'QQQ',
    contractID: 'X',
    series: dates.map((date, i) => ({ date, mark: String(marks[i]) })),
  } as PartnerHistoricalOptionsContractV2Response;
}

/** fetchSeries dep — routes by contractID to short/long mark lists. */
function fetcher(data = DECAY) {
  const calls: string[] = [];
  const fn: NonNullable<ManageExitScanDeps['fetchSeries']> = async ({ contractID }) => {
    calls.push(contractID);
    if (contractID === SHORT_LEG.contractID) return seriesResp(data.shortMarks, data.dates);
    if (contractID === LONG_LEG.contractID) return seriesResp(data.longMarks, data.dates);
    throw new Error(`unexpected contract ${contractID}`);
  };
  return { calls, fn };
}

const TARGET90 = EXIT_STRATEGIES.find((r) => r.exitId === 'target-90') as ExitStrategyDef;
const PRICE100 = EXIT_STRATEGIES.find((r) => r.exitId === 'price-100') as ExitStrategyDef;

// ── buildNetSeries ──────────────────────────────────────────────────────────

describe('buildNetSeries', () => {
  it('computes signed cost-to-close across legs (short +, long −)', () => {
    const bars = buildNetSeries(
      [SHORT_LEG, LONG_LEG],
      [
        [{ date: '2026-01-30', mark: 2.5 }],
        [{ date: '2026-01-30', mark: 1.0 }],
      ],
    );
    assert.deepEqual(bars, [{ date: '2026-01-30', mark: 1.5 }]);
  });

  it('inner-joins dates — a date missing from any leg drops out', () => {
    const bars = buildNetSeries(
      [SHORT_LEG, LONG_LEG],
      [
        [
          { date: '2026-01-30', mark: 2.5 },
          { date: '2026-02-02', mark: 2.2 },
        ],
        [{ date: '2026-01-30', mark: 1.0 }],
      ],
    );
    assert.equal(bars.length, 1);
    assert.equal(bars[0].date, '2026-01-30');
  });

  it('returns [] when leg/bar counts mismatch', () => {
    assert.deepEqual(buildNetSeries([SHORT_LEG, LONG_LEG], [[]]), []);
    assert.deepEqual(buildNetSeries([], []), []);
  });
});

// ── positionExitRecord ──────────────────────────────────────────────────────

describe('positionExitRecord', () => {
  const pos = makePosition();
  const inst = makeInstance();
  const net = buildNetSeries(
    [SHORT_LEG, LONG_LEG],
    [DECAY.dates.map((d, i) => ({ date: d, mark: DECAY.shortMarks[i] })), DECAY.dates.map((d, i) => ({ date: d, mark: DECAY.longMarks[i] }))],
  );
  const close = new Map([[EXPIRY, 500]]);

  it('fires a target exit with entry/exit marks + daysHeld', () => {
    const rec = positionExitRecord(pos, inst, 'target-90', TARGET90, net, EXPIRY, close, MARKET_DATE);
    assert.equal(rec.outcome, 'exit');
    if (rec.outcome !== 'exit') return;
    assert.equal(rec.contractId, pos.id); // position-level traceability
    assert.equal(rec.entryMark, 1.5);
    assert.equal(rec.exitDate, '2026-02-06');
    assert.equal(rec.exitPrice, 0.125);
    assert.equal(rec.daysHeld, 7);
    assert.equal(rec.mae.date >= rec.pickDate, true);
    assert.equal(rec.mfe.date >= rec.pickDate, true);
  });

  it('absolute-price fires on the first bar at/below the level', () => {
    const rec = positionExitRecord(pos, inst, 'price-100', PRICE100, net, EXPIRY, close, MARKET_DATE);
    assert.equal(rec.outcome, 'exit');
    if (rec.outcome !== 'exit') return;
    assert.equal(rec.exitDate, '2026-02-04'); // net 1.00 exactly
  });

  it('hold-to-expiry with a future expiry yields open', () => {
    const expiry = EXIT_STRATEGIES.find((r) => r.exitId === 'expiry') as ExitStrategyDef;
    const rec = positionExitRecord(pos, inst, 'expiry', expiry, net, EXPIRY, close, MARKET_DATE);
    assert.equal(rec.outcome, 'open');
    if (rec.outcome !== 'open') return;
    assert.equal(rec.lastBarDate, MARKET_DATE);
    assert.equal(rec.terminalMark, 0.125);
  });

  it('reaching the expiry bar yields expired with net intrinsic', () => {
    const expiry = EXIT_STRATEGIES.find((r) => r.exitId === 'expiry') as ExitStrategyDef;
    const past = '2026-03-02'; // after EXPIRY
    // Extend the net series to expiry — OTM expiry (underlying 500 > 480):
    const long = [
      ...net,
      { date: '2026-02-09', mark: 0.1 },
      { date: EXPIRY, mark: 0.0 },
    ];
    const rec = positionExitRecord(pos, inst, 'expiry', expiry, long, EXPIRY, close, past);
    assert.equal(rec.outcome, 'expired');
    if (rec.outcome !== 'expired') return;
    assert.equal(rec.expiredItm, false);
    assert.equal(rec.intrinsicAtExpiry, 0);
    assert.equal(rec.terminalMark, 0); // intrinsic, not last mark
    assert.equal(rec.daysHeld, 28);
  });

  it('net intrinsic at ITM expiry is the signed cost-to-close', () => {
    const expiry = EXIT_STRATEGIES.find((r) => r.exitId === 'expiry') as ExitStrategyDef;
    const itm = new Map([[EXPIRY, 460]]); // below both strikes
    const long = [...net, { date: EXPIRY, mark: 9.5 }];
    const rec = positionExitRecord(pos, inst, 'expiry', expiry, long, EXPIRY, itm, '2026-03-02');
    assert.equal(rec.outcome, 'expired');
    if (rec.outcome !== 'expired') return;
    // short 480p intrinsic 20, long 470p intrinsic 10 → net cost 10
    assert.equal(rec.intrinsicAtExpiry, 10);
    assert.equal(rec.terminalMark, 10); // intrinsic ≠ 9.5 last mark
    assert.equal(rec.expiredItm, true);
    assert.equal(rec.assignmentDistancePct, 20 / 460 * 100);
  });

  it('empty series → error record', () => {
    const rec = positionExitRecord(pos, inst, 'target-90', TARGET90, [], EXPIRY, close, MARKET_DATE);
    assert.equal(rec.outcome, 'error');
    if (rec.outcome !== 'error') return;
    assert.match(rec.error, /no net series/);
  });

  it('missing entry-day bar → error record', () => {
    const rec = positionExitRecord(
      pos, inst, 'target-90', TARGET90,
      [{ date: '2026-02-02', mark: 1.3 }],
      EXPIRY, close, MARKET_DATE,
    );
    assert.equal(rec.outcome, 'error');
    if (rec.outcome !== 'error') return;
    assert.match(rec.error, /entry-day bar/);
  });

  it('truncated series past expiry → error record', () => {
    const rec = positionExitRecord(
      pos, inst, 'target-90', TARGET90,
      [{ date: OPEN_DATE, mark: 1.5 }, { date: '2026-02-02', mark: 1.3 }],
      EXPIRY, close, '2026-03-05', // expiry already past
    );
    assert.equal(rec.outcome, 'error');
    if (rec.outcome !== 'error') return;
    assert.match(rec.error, /truncated/);
  });
});

// ── scanPosition ────────────────────────────────────────────────────────────

describe('scanPosition', () => {
  const inst = makeInstance();

  it('produces one record per rule', async () => {
    const { fn } = fetcher();
    const out = await scanPosition(makePosition(), inst, [TARGET90, PRICE100], MARKET_DATE,
      new Map([[EXPIRY, 500]]), { fetchSeries: fn });
    assert.ok(out);
    assert.deepEqual([...out.keys()].sort(), ['price-100', 'target-90']);
    assert.equal(out.get('target-90')?.outcome, 'exit');
    assert.equal(out.get('price-100')?.outcome, 'exit');
  });

  it('leg fetch failure → error record per rule (never throws)', async () => {
    const out = await scanPosition(makePosition(), inst, [TARGET90, PRICE100], MARKET_DATE,
      new Map(), {
        fetchSeries: async () => {
          throw new Error('upstream 500');
        },
      });
    assert.ok(out);
    for (const rec of out.values()) {
      assert.equal(rec.outcome, 'error');
      if (rec.outcome === 'error') assert.match(rec.error, /fetch failed/);
    }
  });

  it('missing leg contractID → null (caller skips)', async () => {
    const out = await scanPosition(
      makePosition({ legs: [{ ...SHORT_LEG, contractID: undefined }, LONG_LEG] }),
      inst, [TARGET90], MARKET_DATE, new Map(), { fetchSeries: fetcher().fn },
    );
    assert.equal(out, null);
  });

  it('opened today → null (EOD corpus cannot carry an entry-day bar yet)', async () => {
    const out = await scanPosition(
      makePosition({ openDate: MARKET_DATE }),
      inst, [TARGET90], MARKET_DATE, new Map(), { fetchSeries: fetcher().fn },
    );
    assert.equal(out, null);
  });

  it('resp ok:false → error record per rule', async () => {
    const out = await scanPosition(makePosition(), inst, [TARGET90], MARKET_DATE, new Map(), {
      fetchSeries: async () =>
        ({ ok: false, symbol: 'QQQ', contractID: 'X', series: [] }) as never,
    });
    assert.equal(out?.get('target-90')?.outcome, 'error');
  });
});

// ── runManageExitScan ───────────────────────────────────────────────────────

describe('runManageExitScan', () => {
  function makeDeps(overrides: Partial<ManageExitScanDeps> = {}) {
    const docs = new Map<string, AnalysisResultDoc>();
    const results: { instanceId: string; result: unknown }[] = [];
    const { fn } = fetcher();
    const d: ManageExitScanDeps = {
      listActiveInstances: async () => ({ daily: [makeInstance()], signal: [] }),
      listPositions: async () => [makePosition()],
      fetchSeries: fn,
      loadUnderlyingClose: async () => new Map([[EXPIRY, 500]]),
      readResultDoc: async (id) => docs.get(id) ?? null,
      writeResultDoc: async (id, doc) => {
        docs.set(id, doc);
      },
      writeResult: async (instanceId, result) => {
        results.push({ instanceId, result });
      },
      now: () => new Date('2026-02-06T21:30:00Z'),
      ...overrides,
    };
    return { docs, results, deps: d };
  }

  it('writes one result doc per registry exit under {instanceId}_{exitId}', async () => {
    const { docs, deps } = makeDeps();
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(docs.size, EXIT_STRATEGIES.length);
    for (const rule of EXIT_STRATEGIES) {
      const doc = docs.get(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`);
      assert.ok(doc, `missing doc for ${rule.exitId}`);
      assert.equal(doc.contractListDocId, 'QQQ-PCS-28-30-15-ALL');
      assert.equal(doc.exitId, rule.exitId);
      assert.equal(doc.status, 'success');
      assert.equal(doc.trades.length, 1);
    }
    // target-90 fired on the decaying series; expiry stayed open.
    assert.equal(docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0].outcome, 'exit');
    assert.equal(docs.get('QQQ-PCS-28-30-15-ALL_expiry')?.trades[0].outcome, 'open');
  });

  it('stamps the observability result on daily-analysis/latest', async () => {
    const { results, deps } = makeDeps();
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(results.length, 1);
    const r = results[0].result as { positionsScanned: number; exitsEvaluated: number; resultDocIds: string[] };
    assert.equal(r.positionsScanned, 1);
    assert.equal(r.exitsEvaluated, EXIT_STRATEGIES.length);
    assert.equal(r.resultDocIds.length, EXIT_STRATEGIES.length);
  });

  it('skips positions with no usable series (missing contractID)', async () => {
    const { docs, results, deps } = makeDeps({
      listPositions: async () => [
        makePosition({ legs: [{ ...SHORT_LEG, contractID: undefined }] }),
      ],
    });
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(docs.size, EXIT_STRATEGIES.length);
    for (const doc of docs.values()) assert.equal(doc.trades.length, 0);
    const r = results[0].result as { positionsSkipped: number };
    assert.equal(r.positionsSkipped, 1);
  });

  it('non-paper instances evaluate nothing (v2 real-mode seam)', async () => {
    const { docs, results, deps } = makeDeps({
      listActiveInstances: async () => ({
        daily: [makeInstance({ mode: 'real' })],
        signal: [],
      }),
    });
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(docs.size, 0);
    assert.equal(results.length, 0);
  });

  it('one instance failure does not abort later instances', async () => {
    const good = makeInstance({ id: 'GOOD-PCS-28-30-15-ALL' });
    const docs = new Map<string, AnalysisResultDoc>();
    const { fn } = fetcher();
    await runManageExitScan(MARKET_DATE, {
      listActiveInstances: async () => ({
        daily: [makeInstance(), good],
        signal: [],
      }),
      listPositions: async (id) =>
        id === good.id ? [makePosition({ instanceId: good.id })] : [],
      fetchSeries: fn,
      loadUnderlyingClose: async () => new Map([[EXPIRY, 500]]),
      writeResultDoc: async (id, doc) => {
        if (id.startsWith('QQQ-')) throw new Error('firestore unavailable');
        docs.set(id, doc);
      },
      writeResult: async () => {},
      now: () => new Date('2026-02-06T21:30:00Z'),
    });
    // First instance's doc writes threw — the second still completed.
    assert.equal(docs.size, EXIT_STRATEGIES.length);
    for (const id of docs.keys()) assert.ok(id.startsWith('GOOD-'));
  });

  it('carries tick-eval first-fire fields forward when rebuilding records (#1713)', async () => {
    const { docs, deps } = makeDeps();
    const docId = 'QQQ-PCS-28-30-15-ALL_target-90';
    const positionId = makePosition().id;
    // Prior doc from the tick-eval — firstFiredAt intraday evidence the
    // scan's rebuilt record must preserve, not erase.
    docs.set(docId, {
      contractListDocId: 'QQQ-PCS-28-30-15-ALL',
      runId: 'QQQ-PCS-28-30-15-ALL',
      symbol: 'QQQ',
      templateId: 'pcs',
      exitId: 'target-90',
      registryVersion: EXIT_REGISTRY_VERSION,
      status: 'success',
      generatedAt: '2026-02-05T18:20:00Z',
      trades: [
        {
          runId: 'QQQ-PCS-28-30-15-ALL',
          symbol: 'QQQ',
          templateId: 'pcs',
          contractListDocId: 'QQQ-PCS-28-30-15-ALL',
          exitId: 'target-90',
          pickDate: '2026-01-30',
          contractId: positionId,
          entryMark: 1.5,
          outcome: 'exit',
          exitDate: '2026-02-05',
          exitPrice: 0.14,
          terminalMark: 0.14,
          daysHeld: 6,
          mae: { value: 1.5, date: '2026-01-30' },
          mfe: { value: 0.14, date: '2026-02-05' },
          firstFiredAt: '2026-02-05T18:20:00Z',
          firstFiredMark: 0.14,
        },
      ],
      aggregate: {
        exitId: 'target-90',
        contractCount: 1,
        exitedCount: 1,
        expiredCount: 0,
        openCount: 0,
        errorCount: 0,
      },
    });

    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get(docId)?.trades.find((t) => t.contractId === positionId);
    // #1715: a terminal prior is carried verbatim — the intraday
    // first-fire evidence the tick wrote survives untouched.
    assert.equal(rec?.outcome, 'exit');
    assert.equal(rec?.firstFiredAt, '2026-02-05T18:20:00Z');
    assert.equal(rec?.firstFiredMark, 0.14);
  });

  it('empty instance still writes one success doc per rule', async () => {
    const { docs, deps } = makeDeps({
      listPositions: async () => [],
    });
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(docs.size, EXIT_STRATEGIES.length);
    for (const doc of docs.values()) {
      assert.equal(doc.trades.length, 0);
      assert.equal(doc.status, 'success');
    }
  });
});

// ── EOD finalizer reconcile (#1715) ─────────────────────────────────────────

describe('runManageExitScan — EOD finalizer reconcile (#1715)', () => {
  /** Settled fixture — legs already past expiry (settled last night). */
  const SETTLED_EXPIRY = '2026-02-05';
  const settledPosition = (overrides: Partial<ManagePosition> = {}) =>
    makePosition({
      status: PositionStatus.EXPIRED_WORTHLESS,
      legs: [
        { ...SHORT_LEG, expiration: SETTLED_EXPIRY },
        { ...LONG_LEG, expiration: SETTLED_EXPIRY },
      ],
      ...overrides,
    });

  function makeDeps(overrides: Partial<ManageExitScanDeps> = {}) {
    const docs = new Map<string, AnalysisResultDoc>();
    const results: { instanceId: string; result: unknown }[] = [];
    const f = fetcher();
    const d: ManageExitScanDeps = {
      listActiveInstances: async () => ({ daily: [makeInstance()], signal: [] }),
      listPositions: async () => [makePosition()],
      fetchSeries: f.fn,
      loadUnderlyingClose: async () => new Map([[EXPIRY, 500]]),
      readResultDoc: async (id) => docs.get(id) ?? null,
      writeResultDoc: async (id, doc) => {
        docs.set(id, doc);
      },
      writeResult: async (instanceId, result) => {
        results.push({ instanceId, result });
      },
      now: () => new Date('2026-02-06T21:30:00Z'),
      ...overrides,
    };
    return { docs, results, deps: d, fetchCalls: f.calls };
  }

  /** Prior doc record factory — an 'open' tick-eval record for the fixture
   *  position, stamped fresh today. */
  function openPrior(outcomeOverrides: Record<string, unknown> = {}) {
    return {
      runId: 'QQQ-PCS-28-30-15-ALL',
      symbol: 'QQQ',
      templateId: 'pcs',
      contractListDocId: 'QQQ-PCS-28-30-15-ALL',
      exitId: 'target-90',
      pickDate: OPEN_DATE,
      contractId: makePosition().id,
      entryMark: 1.5,
      outcome: 'open',
      lastBarDate: MARKET_DATE,
      terminalMark: 0.3,
      daysHeld: 7,
      mae: { value: 1.5, date: OPEN_DATE },
      mfe: { value: 0.3, date: MARKET_DATE },
      ...outcomeOverrides,
    } as AnalysisResultDoc['trades'][number];
  }

  function priorDoc(exitId: string, trades: AnalysisResultDoc['trades']): AnalysisResultDoc {
    return {
      contractListDocId: 'QQQ-PCS-28-30-15-ALL',
      runId: 'QQQ-PCS-28-30-15-ALL',
      symbol: 'QQQ',
      templateId: 'pcs',
      exitId,
      registryVersion: EXIT_REGISTRY_VERSION,
      status: 'success',
      generatedAt: `${MARKET_DATE}T18:20:00Z`,
      trades,
      aggregate: {
        exitId,
        contractCount: trades.length,
        exitedCount: 0,
        expiredCount: 0,
        openCount: trades.length,
        errorCount: 0,
      },
    };
  }

  it('a fresh tick-eval open record carries verbatim — no series fetch (#1715 AC3)', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    const prior = openPrior();
    // Seed one prior doc so every rule except target-90 still misses → the
    // position would still need eval. Seed ALL rules to isolate the carry.
    for (const rule of EXIT_STRATEGIES) {
      docs.set(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`, priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId })]));
    }
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 0, 'fresh tick records must not be re-evaluated');
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.deepEqual(rec, prior);
  });

  it('a terminal prior carries verbatim — frozen, no re-eval (#1715 AC3)', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    const exitPrior = openPrior({
      outcome: 'exit',
      exitDate: '2026-02-05',
      exitPrice: 0.14,
      firstFiredAt: '2026-02-05T18:20:00Z',
      firstFiredMark: 0.14,
    });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`, priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId })]));
    }
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [exitPrior]));
    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.deepEqual(rec, exitPrior); // verbatim — even the intraday exitDate survives
  });

  it('mixed staleness — fresh rule carries, missing rule rebuilds, one fetch', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    // Only target-90 has a fresh prior; every other rule misses → eval.
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [openPrior()]));
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 2, 'one position fetched once per leg');
    const fresh = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.equal(fresh?.outcome, 'open'); // carried, not the rebuilt 'exit'
    assert.equal((fresh as { lastBarDate?: string })?.lastBarDate, MARKET_DATE);
    const rebuilt = docs.get('QQQ-PCS-28-30-15-ALL_price-100')?.trades[0];
    assert.equal(rebuilt?.outcome, 'exit'); // decaying series fired price-100
  });

  it('same-day expiry still evaluates — a fresh open prior does not skip finalization', async () => {
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [makePosition({
        legs: [
          { ...SHORT_LEG, expiration: MARKET_DATE },
          { ...LONG_LEG, expiration: MARKET_DATE },
        ],
      })],
      loadUnderlyingClose: async () => new Map([[MARKET_DATE, 500]]),
    });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`, priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId })]));
    }
    await runManageExitScan(MARKET_DATE, deps);
    assert.ok(fetchCalls.length > 0, 'expiry-day positions finalize on the close');
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_expiry')?.trades[0];
    assert.equal(rec?.outcome, 'expired');
    assert.equal((rec as { expiredItm?: boolean })?.expiredItm, false); // close 500 > 480
  });

  it('a settled position is finalized via the series — not dropped from the matrix', async () => {
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [settledPosition()],
      loadUnderlyingClose: async () => new Map([[SETTLED_EXPIRY, 500]]),
    });
    await runManageExitScan(MARKET_DATE, deps);
    assert.ok(fetchCalls.length > 0, 'settled positions still get a verdict');
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_expiry')?.trades[0];
    // The series reaches the settled expiry bar → an 'expired' verdict
    // lands in the matrix instead of the row silently vanishing.
    assert.ok(rec, 'settled position must appear in the matrix');
    assert.equal(rec?.outcome, 'expired');
    assert.equal((rec as { expiredItm?: boolean })?.expiredItm, false);
  });

  it('a settled position missing contractIDs finalizes on intrinsic — no fetch', async () => {
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [settledPosition({
        legs: [
          { ...SHORT_LEG, contractID: undefined, expiration: SETTLED_EXPIRY },
          { ...LONG_LEG, contractID: undefined, expiration: SETTLED_EXPIRY },
        ],
      })],
      loadUnderlyingClose: async () => new Map([[SETTLED_EXPIRY, 500]]),
    });
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 0, 'intrinsic finalize needs no series');
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_expiry')?.trades[0];
    assert.equal(rec?.outcome, 'expired');
    assert.equal((rec as { intrinsicAtExpiry?: number })?.intrinsicAtExpiry, 0);
    assert.equal((rec as { terminalMark?: number })?.terminalMark, 0);
  });

  it('a settled ITM position finalizes with net intrinsic at own-leg expiry closes', async () => {
    const { docs, deps } = makeDeps({
      listPositions: async () => [settledPosition({
        status: PositionStatus.ASSIGNED_HOLDING_SHARES,
        legs: [
          { ...SHORT_LEG, contractID: undefined, expiration: SETTLED_EXPIRY },
          { ...LONG_LEG, contractID: undefined, expiration: SETTLED_EXPIRY },
        ],
      })],
      loadUnderlyingClose: async () => new Map([[SETTLED_EXPIRY, 460]]),
    });
    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_expiry')?.trades[0];
    assert.equal(rec?.outcome, 'expired');
    // short 480p → 20, long 470p → 10 → net cost-to-close 10
    assert.equal((rec as { intrinsicAtExpiry?: number })?.intrinsicAtExpiry, 10);
    assert.equal((rec as { expiredItm?: boolean })?.expiredItm, true);
  });

  it('a settled position with a terminal prior carries it while other rules still eval', async () => {
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [settledPosition()],
      loadUnderlyingClose: async () => new Map([[SETTLED_EXPIRY, 500]]),
    });
    const exitPrior = openPrior({ outcome: 'exit', exitDate: '2026-02-03', exitPrice: 0.5 });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`, priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId })]));
    }
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [exitPrior]));
    // Settled at expiry → every non-terminal rule needs a verdict (fetch
    // runs); the terminal target-90 record carries verbatim.
    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.deepEqual(rec, exitPrior);
    assert.ok(fetchCalls.length > 0);
  });

  it('an orphan prior record (position gone from the repo) carries verbatim', async () => {
    const { docs, deps } = makeDeps({ listPositions: async () => [] });
    const orphan = openPrior({ contractId: 'GHOST-POSITION-1' });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`, priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId, contractId: 'GHOST-POSITION-1' })]));
    }
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [orphan]));
    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.deepEqual(rec, orphan);
  });

  it('an RH-outage day (no fresh priors) falls back to full SA-series eval', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 2); // every position × every leg fetched
    assert.equal(docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0].outcome, 'exit');
  });

  it('a fetch failure keeps fresh priors — errors only where eval was needed', async () => {
    const { docs, deps } = makeDeps({
      fetchSeries: async () => {
        throw new Error('SA upstream 500');
      },
    });
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [openPrior()]));
    await runManageExitScan(MARKET_DATE, deps);
    const fresh = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.equal(fresh?.outcome, 'open'); // carried — error must not clobber
    const stale = docs.get('QQQ-PCS-28-30-15-ALL_price-100')?.trades[0];
    assert.equal(stale?.outcome, 'error'); // no prior, fetch failed → error
  });

  it('a second run on the same day is a pure carry — idempotent', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    await runManageExitScan(MARKET_DATE, deps);
    const firstFetchCount = fetchCalls.length;
    assert.ok(firstFetchCount > 0);
    await runManageExitScan(MARKET_DATE, deps); // priors now exist in `docs`
    assert.equal(fetchCalls.length, firstFetchCount, 're-run must not refetch');
  });

  it('a stale open prior (lastBarDate = yesterday) re-evaluates — the common reconcile case', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    for (const rule of EXIT_STRATEGIES) {
      docs.set(
        `QQQ-PCS-28-30-15-ALL_${rule.exitId}`,
        priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId, lastBarDate: '2026-02-05' })]),
      );
    }
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 2, 'stale open records re-eval via the series');
    // target-90's verdict is now the series-derived 'exit', not the stale 'open'.
    assert.equal(docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0].outcome, 'exit');
  });

  it('an error prior re-evaluates — self-heals once the series is back', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    const errorPrior = openPrior({
      outcome: 'error',
      error: 'leg series fetch failed',
      lastBarDate: undefined,
      terminalMark: undefined,
    });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(
        `QQQ-PCS-28-30-15-ALL_${rule.exitId}`,
        priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId, outcome: 'error', error: 'x', lastBarDate: undefined, terminalMark: undefined })]),
      );
    }
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [errorPrior]));
    await runManageExitScan(MARKET_DATE, deps);
    assert.ok(fetchCalls.length > 0);
    assert.equal(docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0].outcome, 'exit');
  });

  it('an early-CLOSED position (settled, future expiry) carries its last record — no fetch', async () => {
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [makePosition({ status: PositionStatus.EXPIRED_WORTHLESS })],
    });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(
        `QQQ-PCS-28-30-15-ALL_${rule.exitId}`,
        priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId, lastBarDate: '2026-02-05' })]),
      );
    }
    await runManageExitScan(MARKET_DATE, deps);
    // Expiry is still future — the frozen last tick record stands until
    // expiry day finalizes it.
    assert.equal(fetchCalls.length, 0);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.equal(rec?.outcome, 'open');
    assert.equal((rec as { lastBarDate?: string })?.lastBarDate, '2026-02-05');
  });

  it('an OPEN position the series cannot cover carries its prior rather than dropping the row', async () => {
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [
        makePosition({ legs: [{ ...SHORT_LEG, contractID: undefined }, LONG_LEG] }),
      ],
    });
    const stalePrior = openPrior({ lastBarDate: '2026-02-05' });
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [stalePrior]));
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 0, 'no contractID → nothing to fetch');
    assert.deepEqual(docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0], stalePrior);
  });

  it('a share/mixed-leg position (expiration \'\' marker) skips outright — no daily error rows', async () => {
    const shareLeg = { ...SHORT_LEG, contractID: undefined, expiration: '', strike: 0 };
    const { docs, deps, fetchCalls } = makeDeps({
      listPositions: async () => [makePosition({ legs: [shareLeg, LONG_LEG] })],
    });
    await runManageExitScan(MARKET_DATE, deps);
    assert.equal(fetchCalls.length, 0);
    for (const doc of docs.values()) {
      assert.equal(doc.trades.length, 0, 'non-option legs never enter the matrix');
    }
  });

  it('an unreadable prior doc skips that rule\'s write — the existing doc stands', async () => {
    const { docs, deps } = makeDeps({
      readResultDoc: async (id) => {
        if (id.endsWith('_target-90')) throw new Error('transient firestore error');
        return docs.get(id) ?? null;
      },
    });
    // Snapshot the seeded doc to prove it is not overwritten.
    const seeded = priorDoc('target-90', [openPrior()]);
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', seeded);
    const before = JSON.stringify(seeded);
    await runManageExitScan(MARKET_DATE, deps);
    // The unreadable doc is untouched — a blind rebuild + set() would
    // have erased its firstFired*/sticky evidence on a transient error.
    assert.equal(JSON.stringify(docs.get('QQQ-PCS-28-30-15-ALL_target-90')), before);
    // Other rules still wrote normally.
    assert.equal(docs.size, EXIT_STRATEGIES.length);
  });

  it('a registryVersion mismatch re-evaluates every record — including fresh priors', async () => {
    const { docs, deps, fetchCalls } = makeDeps();
    for (const rule of EXIT_STRATEGIES) {
      docs.set(
        `QQQ-PCS-28-30-15-ALL_${rule.exitId}`,
        { ...priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId })]), registryVersion: EXIT_REGISTRY_VERSION - 1 },
      );
    }
    await runManageExitScan(MARKET_DATE, deps);
    assert.ok(fetchCalls.length > 0, 'stale-registry records re-derive under current rules');
    for (const rule of EXIT_STRATEGIES) {
      assert.equal(
        docs.get(`QQQ-PCS-28-30-15-ALL_${rule.exitId}`)?.registryVersion,
        EXIT_REGISTRY_VERSION,
      );
    }
  });

  it('a registry mismatch on an early-CLOSED position re-evals via the series — never finalizes early', async () => {
    const { docs, deps } = makeDeps({
      listPositions: async () => [makePosition({ status: PositionStatus.EXPIRED_WORTHLESS })],
    });
    for (const rule of EXIT_STRATEGIES) {
      docs.set(
        `QQQ-PCS-28-30-15-ALL_${rule.exitId}`,
        { ...priorDoc(rule.exitId, [openPrior({ exitId: rule.exitId })]), registryVersion: EXIT_REGISTRY_VERSION - 1 },
      );
    }
    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_expiry')?.trades[0];
    // Series re-eval (expiry still future) — intrinsic finalize must NOT
    // stamp 'expired' on a position whose expiry hasn't arrived.
    assert.equal(rec?.outcome, 'open');
    assert.equal((rec as { lastBarDate?: string })?.lastBarDate, MARKET_DATE);
  });

  it('a fetch-failure error record keeps the prior\'s excursion evidence', async () => {
    const { docs, deps } = makeDeps({
      fetchSeries: async () => {
        throw new Error('SA upstream 500');
      },
    });
    const stalePrior = openPrior({
      lastBarDate: '2026-02-05',
      mae: { value: 2.2, date: '2026-02-02' },
      mfe: { value: 0.4, date: '2026-02-04' },
    });
    docs.set('QQQ-PCS-28-30-15-ALL_target-90', priorDoc('target-90', [stalePrior]));
    await runManageExitScan(MARKET_DATE, deps);
    const rec = docs.get('QQQ-PCS-28-30-15-ALL_target-90')?.trades[0];
    assert.equal(rec?.outcome, 'error');
    assert.deepEqual(rec?.mae, { value: 2.2, date: '2026-02-02' });
    assert.deepEqual(rec?.mfe, { value: 0.4, date: '2026-02-04' });
  });
});
