/**
 * @topic #137 — Strategy Manager (task #1715 — 2 PM scan → EOD finalizer)
 *
 * Verifies the #1715 reconcile/finalizer against REAL prod surfaces:
 *   1. Seeds scratch TRADE docs (source=STRATEGY, scratch instanceId) — the
 *      pass's real `listAllPositions` path reads them back:
 *        a) T1 OPEN — fresh tick 'open' priors on ALL rules → pure carry,
 *           zero series fetches (AC3: no duplicate eval)
 *        b) T2 OPEN — no priors → SA-series eval writes new records
 *           (exit for decaying marks, open for hold-to-expiry)
 *        c) T3 EXPIRED (settled) — contractIDs present → series path
 *           reaches the expiry bar → 'expired' verdict, not a dropped row
 *        d) T4 EXPIRED missing contractID → intrinsic-at-own-expiry
 *           finalize on the REAL SDS underlying close
 *        e) ORPHAN prior (position no longer in the repo) → carried
 *           verbatim — the matrix never shrinks
 *   2. Prior AnalysisResultDocs are REAL docs under
 *      st-options-analysis-results/{scratch}_{exitId} — real reads,
 *      real merge writes, real daily-analysis/latest observability.
 *   3. fetchSeries is a counting canned stub (deterministic verdicts);
 *      a separate probe hits the REAL SA partner endpoint to prove the
 *      fallback's data source is live.
 *   4. A second run on the same day must be a pure carry (idempotent).
 *
 * Usage (from functions/ dir):
 *   npx tsx scripts/verify/strat-manage-exit-scan-1715.ts
 *
 * Requires: ADC (rel-str). No RH MCP needed.
 */

import { db } from '../../src/firebase-admin-init';
import { OptionType } from '../../../shared/options-common';
import { TradeSide } from '../../../shared/common';
import {
  PaperTradingKind,
  PaperTradeSource,
  PaperTradeStatus,
} from '../../../shared/paper-trading-contracts';
import type { PaperTrade, PaperTradeLeg } from '../../../shared/paper-trading-contracts';
import { paperDocRef } from '../../src/paper-trading/collections';
import { getMarketDatePT } from '../../src/common/pt-date-utils';
import { runManageExitScan } from '../../src/paper-trading/engine/passes/manage-exit-scan-pass';
import type {
  ManageExitScanDeps,
  ManageExitScanResult,
} from '../../src/paper-trading/engine/passes/manage-exit-scan-pass';
import {
  ST_OPTIONS_ANALYSIS_RESULTS_ROOT,
  stOptionsAnalysisResultDocId,
} from '../../../shared/st-collections';
import { strategyInstanceDailyAnalysisRef } from '../../src/paper-trading/engine/strategy-instance-repository';
import { EXIT_REGISTRY_VERSION, EXIT_STRATEGIES } from '../../../shared/options-analysis-registry';
import type { AnalysisResultDoc } from '../../../shared/options-analysis-contracts';
import type { RunnableManageInstance } from '../../src/paper-trading/engine/manage-instance-reader';
import { callPartnerHistoricalOptionsContractV2 } from '../../src/options-contract-proxy';
import { getUnderlyingCloseForDate } from '../../src/paper-trading/engine/options-strategy-market-data';
import { SHARES_PER_CONTRACT, PositionStatus } from '../../src/paper-trading/engine/types';

const INSTANCE_ID = 'verify-1715-inst';
const T1 = 'verify-1715-open-fresh';
const T2 = 'verify-1715-open-new';
const T3 = 'verify-1715-settled';
const T4 = 'verify-1715-settled-noid';
const GHOST = 'verify-1715-ghost';
const FUTURE_EXPIRY = '2026-12-18'; // > today — T1/T2 legs stay open
const OPEN_DATE = '2026-11-02';
const SETTLED_EXPIRY = '2026-11-25'; // past trading day — SDS bar exists

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    passed++;
    console.log(`OK   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}`, detail ?? '');
  }
}

function leg(
  side: TradeSide,
  strike: number,
  expiration: string,
  contractID: string,
  premium: number,
): PaperTradeLeg {
  return {
    kind: 'option',
    id: `leg-${side}-${strike}-${expiration}`,
    contractID,
    type: OptionType.PUT,
    strike,
    expiration,
    openDate: OPEN_DATE,
    side,
    quantity: 1,
    multiplier: SHARES_PER_CONTRACT,
    entryMark: premium,
    lastMark: premium,
  };
}

function scratchTrade(
  id: string,
  legs: PaperTradeLeg[],
  overrides: Partial<PaperTrade> = {},
): PaperTrade {
  return {
    kind: PaperTradingKind.TRADE,
    id,
    status: PaperTradeStatus.OPEN,
    userId: 'verify-1715-user',
    source: PaperTradeSource.STRATEGY,
    strategyInstanceId: INSTANCE_ID,
    symbol: 'QQQM',
    expression: 'BPS',
    governingVariant: 'pcs',
    order: { side: TradeSide.SHORT, type: 'MARKET', quantity: 1 },
    fills: [
      {
        fillId: 'entry-1',
        role: 'entry',
        date: OPEN_DATE,
        price: 1.5,
        quantity: 1,
        quoteSource: 'SA' as never,
      },
    ],
    legs,
    marks: {},
    variantRuns: [
      { variantKey: 'pcs', governing: true, state: 'ACTIVE', workingState: {} },
    ],
    variantKeys: ['pcs'],
    realizedPnl: 0,
    unrealizedPnl: 0,
    createdAt: `${OPEN_DATE}T12:00:00Z`,
    updatedAt: `${OPEN_DATE}T12:00:00Z`,
    ...overrides,
  };
}

function scratchInstance(): RunnableManageInstance {
  return {
    id: INSTANCE_ID,
    variantRef: 'pcs-28-30-15',
    variant: {
      id: 'pcs-28-30-15',
      name: 'put credit spread 30-15 28',
      templateId: 'pcs',
      dte: 28,
      legs: [
        { kind: 'option', type: OptionType.PUT, targetDelta: 0.3, dte: 28, side: TradeSide.SHORT },
        { kind: 'option', type: OptionType.PUT, targetDelta: 0.15, dte: 28, side: TradeSide.LONG },
      ],
    },
    symbol: 'QQQM',
    mode: 'paper',
    trigger: 'daily',
    stopType: 'ALL',
    runState: 'ACTIVE',
    userId: 'verify-1715-user',
    paperAccountId: 'verify-1715-acct',
    createdAt: `${OPEN_DATE}T00:00:00Z`,
    updatedAt: `${OPEN_DATE}T00:00:00Z`,
  } as RunnableManageInstance;
}

/** A fresh tick-eval 'open' prior record (stamped today). */
function freshOpenPrior(
  exitId: string,
  contractId: string,
  today: string,
  extra: Record<string, unknown> = {},
): AnalysisResultDoc['trades'][number] {
  return {
    runId: INSTANCE_ID,
    symbol: 'QQQM',
    templateId: 'pcs',
    contractListDocId: INSTANCE_ID,
    exitId,
    pickDate: OPEN_DATE,
    contractId,
    entryMark: 1.5,
    outcome: 'open',
    lastBarDate: today,
    terminalMark: 0.3,
    daysHeld: 24,
    mae: { value: 1.5, date: OPEN_DATE },
    mfe: { value: 0.3, date: today },
    ...extra,
  } as AnalysisResultDoc['trades'][number];
}

async function readDoc(docId: string): Promise<AnalysisResultDoc | null> {
  const snap = await db.collection(ST_OPTIONS_ANALYSIS_RESULTS_ROOT).doc(docId).get();
  return snap.exists ? (snap.data() as AnalysisResultDoc) : null;
}

async function cleanup(): Promise<void> {
  for (const id of [T1, T2, T3, T4]) {
    await paperDocRef(db, PaperTradingKind.TRADE, id).delete();
  }
  for (const rule of EXIT_STRATEGIES) {
    await db
      .collection(ST_OPTIONS_ANALYSIS_RESULTS_ROOT)
      .doc(stOptionsAnalysisResultDocId(INSTANCE_ID, rule.exitId))
      .delete();
  }
  await strategyInstanceDailyAnalysisRef(INSTANCE_ID, db).doc('latest').delete();
}

async function main(): Promise<void> {
  const marketDate = getMarketDatePT();
  const settleClose = await getUnderlyingCloseForDate('QQQM', SETTLED_EXPIRY);
  check('SDS bar exists for the settled expiry', settleClose !== null, { SETTLED_EXPIRY });
  if (settleClose === null) {
    await cleanup();
    return;
  }
  const itmStrike = Math.ceil(settleClose) + 20; // short put ITM at expiry

  // ── Real SA endpoint probe (the fallback's data source is live) ────────
  let saOk = false;
  try {
    const probe = await callPartnerHistoricalOptionsContractV2({
      symbol: 'QQQ',
      contractID: 'QQQ261016C00710000',
      startDate: '2026-03-24',
      endDate: '2026-04-01',
    });
    saOk = probe.ok !== false && (probe.series?.length ?? 0) > 0;
  } catch {
    saOk = false;
  }
  check('real SA historical endpoint returns a series', saOk);

  await cleanup(); // clear leftovers from a prior run

  // ── Seed scratch trades ────────────────────────────────────────────────
  const t1 = scratchTrade(T1, [
    leg(TradeSide.SHORT, itmStrike, FUTURE_EXPIRY, 'QQQM261218P99900001', 2.5),
    leg(TradeSide.LONG, itmStrike - 10, FUTURE_EXPIRY, 'QQQM261218P99900002', 1.0),
  ]);
  const t2 = scratchTrade(T2, [
    leg(TradeSide.SHORT, itmStrike, FUTURE_EXPIRY, 'QQQM261218P99900003', 2.5),
    leg(TradeSide.LONG, itmStrike - 10, FUTURE_EXPIRY, 'QQQM261218P99900004', 1.0),
  ]);
  const t3 = scratchTrade(
    T3,
    [leg(TradeSide.SHORT, itmStrike, SETTLED_EXPIRY, 'QQQM261125P99900005', 2.5)],
    { status: PaperTradeStatus.EXPIRED, legacyStatus: PositionStatus.EXPIRED_WORTHLESS },
  );
  // T4's leg carries no contractID (legacy/malformed-doc shape) — the
  // series path can't cover it, so the intrinsic finalize must deliver.
  const t4leg = leg(TradeSide.SHORT, itmStrike, SETTLED_EXPIRY, 'QQQM261125P99900006', 2.5);
  delete (t4leg as { contractID?: string }).contractID;
  const t4 = scratchTrade(
    T4,
    [t4leg],
    { status: PaperTradeStatus.EXPIRED, legacyStatus: PositionStatus.EXPIRED_WORTHLESS },
  );
  for (const t of [t1, t2, t3, t4]) {
    await paperDocRef(db, PaperTradingKind.TRADE, t.id).set(
      (({ id: _id, ...d }) => d)(t),
    );
  }
  const seeded = await paperDocRef(db, PaperTradingKind.TRADE, T1).get();
  check('scratch trade docs seeded', seeded.exists);

  // ── Seed prior docs: T1 fresh on every rule; GHOST record on target-90 ──
  for (const rule of EXIT_STRATEGIES) {
    const trades = [freshOpenPrior(rule.exitId, T1, marketDate)];
    if (rule.exitId === 'target-90') {
      trades.push(freshOpenPrior(rule.exitId, GHOST, '2026-11-20'));
    }
    await db
      .collection(ST_OPTIONS_ANALYSIS_RESULTS_ROOT)
      .doc(stOptionsAnalysisResultDocId(INSTANCE_ID, rule.exitId))
      .set({
        contractListDocId: INSTANCE_ID,
        runId: INSTANCE_ID,
        symbol: 'QQQM',
        templateId: 'pcs',
        exitId: rule.exitId,
        registryVersion: EXIT_REGISTRY_VERSION,
        status: 'success',
        trades,
        aggregate: {
          exitId: rule.exitId,
          contractCount: trades.length,
          exitedCount: 0,
          expiredCount: 0,
          openCount: trades.length,
          errorCount: 0,
        },
        generatedAt: `${marketDate}T18:20:00Z`,
      } satisfies Partial<AnalysisResultDoc> as AnalysisResultDoc);
  }
  check('prior result docs seeded',
    (await readDoc(stOptionsAnalysisResultDocId(INSTANCE_ID, 'target-90')))?.trades.length === 2);

  // ── Canned series: T2's legs decay → target rules fire ────────────────
  const fetchCount = new Map<string, number>();
  const openDates = ['2026-11-02', '2026-11-05', '2026-11-10', '2026-11-18', marketDate];
  const settledDates = ['2026-11-02', '2026-11-05', '2026-11-10', '2026-11-18', SETTLED_EXPIRY];
  const canned: Record<string, { dates: string[]; marks: number[] }> = {
    'QQQM261218P99900003': { dates: openDates, marks: [2.5, 2.0, 1.5, 1.0, 0.5] },
    'QQQM261218P99900004': { dates: openDates, marks: [1.0, 0.9, 0.8, 0.7, 0.45] },
    // Held ITM to expiry — last bar lands ON the settled expiration so the
    // series path (not the intrinsic fallback) delivers the verdict.
    'QQQM261125P99900005': { dates: settledDates, marks: [2.5, 2.6, 2.7, 2.8, 19.0] },
  };
  const fetchSeries: ManageExitScanDeps['fetchSeries'] = async ({ contractID }) => {
    fetchCount.set(contractID, (fetchCount.get(contractID) ?? 0) + 1);
    const entry = canned[contractID];
    if (!entry) throw new Error(`unexpected contract ${contractID}`);
    return {
      symbol: 'QQQM',
      contractID,
      series: entry.dates.map((date, i) => ({ date, mark: String(entry.marks[i]) })),
    } as never;
  };

  const deps: ManageExitScanDeps = {
    listActiveInstances: async () => ({ daily: [scratchInstance()], signal: [] }),
    fetchSeries,
  };

  await runManageExitScan(marketDate, deps);

  // ── Assertions ─────────────────────────────────────────────────────────
  const t90 = await readDoc(stOptionsAnalysisResultDocId(INSTANCE_ID, 'target-90'));
  const expiryDoc = await readDoc(stOptionsAnalysisResultDocId(INSTANCE_ID, 'expiry'));

  const t1rec = t90?.trades.find((r) => r.contractId === T1);
  check('T1 fresh tick prior carried verbatim (terminalMark preserved)',
    t1rec?.outcome === 'open' && (t1rec as { terminalMark?: number })?.terminalMark === 0.3,
    t1rec);
  check('T1 fetched zero times (no duplicate eval)',
    (fetchCount.get('QQQM261218P99900001') ?? 0) === 0
      && (fetchCount.get('QQQM261218P99900002') ?? 0) === 0,
    Object.fromEntries(fetchCount));

  const t2rec = t90?.trades.find((r) => r.contractId === T2);
  check('T2 evaluated via series — target-90 fired',
    t2rec?.outcome === 'exit', t2rec);
  check('T2 fetched exactly once per leg',
    fetchCount.get('QQQM261218P99900003') === 1
      && fetchCount.get('QQQM261218P99900004') === 1,
    Object.fromEntries(fetchCount));

  const itmIntrinsic = itmStrike - settleClose;
  const t3rec = expiryDoc?.trades.find((r) => r.contractId === T3);
  check('T3 settled position finalized to expired via the series',
    t3rec?.outcome === 'expired', t3rec);
  check('T3 intrinsic uses the real SDS close (ITM short put)',
    (t3rec as { intrinsicAtExpiry?: number })?.intrinsicAtExpiry === itmIntrinsic,
    { t3rec, itmIntrinsic });

  const t4rec = expiryDoc?.trades.find((r) => r.contractId === T4);
  check('T4 settled missing contractID finalized on intrinsic — no fetch',
    t4rec?.outcome === 'expired'
      && (t4rec as { intrinsicAtExpiry?: number })?.intrinsicAtExpiry === itmIntrinsic,
    { t4rec, itmIntrinsic });

  const ghost = t90?.trades.find((r) => r.contractId === GHOST);
  check('orphan prior record carried — matrix never shrinks',
    ghost?.outcome === 'open' && (ghost as { lastBarDate?: string })?.lastBarDate === '2026-11-20',
    ghost);

  check(`all ${EXIT_STRATEGIES.length} rule docs written`,
    (await Promise.all(
      EXIT_STRATEGIES.map((r) => readDoc(stOptionsAnalysisResultDocId(INSTANCE_ID, r.exitId))),
    )).every((d) => d !== null));

  const latest = await strategyInstanceDailyAnalysisRef(INSTANCE_ID, db).doc('latest').get();
  const obs = latest.data()?.manageExitScanResult as ManageExitScanResult | undefined;
  check('observability: scanned=1 carried=1 finalized=2 skipped=0',
    obs?.positionsScanned === 1 && obs?.positionsCarried === 1
      && obs?.positionsFinalized === 2 && obs?.positionsSkipped === 0,
    obs);

  // ── Idempotent rerun ───────────────────────────────────────────────────
  const fetchesBefore = [...fetchCount.values()].reduce((a, b) => a + b, 0);
  await runManageExitScan(marketDate, deps);
  const fetchesAfter = [...fetchCount.values()].reduce((a, b) => a + b, 0);
  check('second run is a pure carry — zero new fetches', fetchesAfter === fetchesBefore,
    { fetchesBefore, fetchesAfter });

  await cleanup();
  const gone = await readDoc(stOptionsAnalysisResultDocId(INSTANCE_ID, 'target-90'));
  const tradesGone = await Promise.all(
    [T1, T2, T3, T4].map(async (id) => (await paperDocRef(db, PaperTradingKind.TRADE, id).get()).exists),
  );
  check('cleanup removed scratch docs', gone === null && tradesGone.every((e) => !e));
}

main()
  .then(() => {
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  })
  .catch((e) => {
    console.error('verify crashed:', e);
    process.exit(1);
  });
