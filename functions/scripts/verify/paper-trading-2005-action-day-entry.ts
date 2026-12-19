/**
 * @topic #743 — Gallery Order Ticket View (task #2005)
 *
 * Verification for the action-day entry basis in the signal-cohort mint:
 * `SignalPick.entryAsOf === 'action-day'` resolves the entry to the last
 * stored bar on/before the action day's market date — a weekend click
 * enters at Friday's close — instead of backdating to `signalBarDate`.
 * Provenance (signalId, trade.signalBarDate, ticket signalContext) keeps
 * the signal's date; `entryAsOf` is in no id/dedupe key.
 *
 * Legs:
 *   1. seam replay (no env) — `backfillSignalTrade` over the in-memory
 *      ledger: weekend `now()` enters at Friday's close with a
 *      marks-from-entry map and an inline expression drain; a
 *      trading-day `now()` enters at today's bar and leaves the staged
 *      tickets for the noon-PT pass; absent `entryAsOf` mints backdated
 *      with back-marks (regression pin).
 *   2. static wiring pin — `signal-trade-callables.ts` propagates
 *      `entryAsOf` through pick normalization (a dropped field would
 *      silently revert every action-day pick), `backfill-signal-trade.ts`
 *      reads `item.entryAsOf`, and `auto-paper-ingest-pass.ts` never
 *      constructs a SignalPick (the whitelist path stays on the default
 *      branch — IMPL risk pin).
 *
 * Read-only — nothing is written to prod; no env required.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/paper-trading-2005-action-day-entry.ts
 *
 * PASS: every check prints ✓ and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TradeSide } from '../../../shared/common';
import { OptionQuoteSource } from '../../../shared/options-common';
import {
  type PaperAccount,
  type PaperTrade,
  type SignalPick,
} from '../../../shared/paper-trading-contracts';
import {
  buildAccountId,
  buildTradeId,
  signalTradeDesc,
} from '../../../shared/paper-trading-ids';
import type { StSignal } from '../../../shared/st-signals';
import type { OhlcBar } from '../../src/common/market-data-types';
import {
  applyEntryFill,
  applyExitFill,
  type EntryFillInput,
  type ExitFillInput,
} from '../../src/paper-trading/ledger';
import type { CommitBackfilledTradeUpdate } from '../../src/paper-trading/repository';
import {
  backfillSignalTrade,
  type BackfillSignalTradeDeps,
} from '../../src/paper-trading/passes/backfill-signal-trade';

const __dirname = dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// ── Leg 1: seam replay (no env) ─────────────────────────────────────────────

// Signal fired Wed 12-09; corpus stored through Fri 12-11; the weekend
// click lands Sat 12-12 (PT) — the action day has no bar of its own.
const SYM = 'ZZVERIFY';
const SIG_BAR = '2026-12-09';
const FRI = '2026-12-11';
const SIG_TYPE = 'D_ST_TREND_RIDER_V2_LONG';
const SAT_NOW = '2026-12-12T20:00:00Z'; // PT marketDate = 2026-12-12
const ACTION_PICK: SignalPick = {
  symbol: SYM,
  signalBarDate: SIG_BAR,
  signalType: SIG_TYPE,
  entryAsOf: 'action-day',
};
const TAPE = [bar(SIG_BAR, 100), bar('2026-12-10', 102), bar(FRI, 106)];

function bar(d: string, c: number): OhlcBar {
  return { d, o: c, h: c, l: c, c };
}

function makeDeps(nowIso: string) {
  const trades = new Map<string, PaperTrade>();
  const accounts = new Map<string, PaperAccount>();
  const fillCalls: { ticketIds: string[]; marketDate: string }[] = [];
  const signal: StSignal = {
    symbol: SYM,
    signalType: SIG_TYPE,
    barDate: SIG_BAR,
    marketDate: SIG_BAR,
    direction: TradeSide.LONG,
    timeframe: 'D' as StSignal['timeframe'],
    indicators: {},
    status: 'CONFIRMED' as StSignal['status'],
    sourceRunId: 'run-verify',
    runIds: ['run-verify'],
    ticketIds: [],
    positionGroupIds: [],
    createdAt: '2026-12-09T00:00:00Z',
    updatedAt: '2026-12-09T00:00:00Z',
  };
  // Faithful in-memory ledger — the REAL applyEntryFill/applyExitFill
  // over a Map-backed txn, same seam the unit specs use (the mint walks
  // variantRuns/marks off the minted trade, so a shape-shrunk stub
  // breaks the walk).
  const txn = {
    getTrade: async (id: string) => trades.get(id) ?? null,
    getAccount: async (uid: string) => accounts.get(buildAccountId(uid)) ?? null,
    write: async (plan: {
      accountId: string;
      account: PaperAccount;
      tradeId: string;
      trade: PaperTrade;
    }) => {
      accounts.set(plan.accountId, plan.account);
      trades.set(plan.tradeId, plan.trade);
    },
  };
  const ledger = { transact: async <T>(cb: (t: typeof txn) => Promise<T>) => cb(txn) };
  const deps: BackfillSignalTradeDeps = {
    getSignal: async () => signal,
    getBars: async () => TAPE,
    getTrade: async (id) => trades.get(id) ?? null,
    applyEntryFill: async (input: EntryFillInput) => applyEntryFill(input, ledger),
    applyExitFill: async (input: ExitFillInput) => applyExitFill(input, ledger),
    commitBackfill: async (tradeId: string, update: CommitBackfilledTradeUpdate) => {
      trades.set(tradeId, { ...trades.get(tradeId)!, ...update });
    },
    tickets: {
      emit: async (input: { idSeed: string }) => `pap_${input.idSeed}`,
      markFilled: async (ticketId: string) => ({ applied: true, ticketId, to: 'filled' as const }),
      markFailed: async (ticketId: string) => ({ applied: true, ticketId, to: 'failed' as const }),
    } satisfies NonNullable<BackfillSignalTradeDeps['tickets']>,
    fillSignalExpressionTickets: async (ticketIds: string[], marketDate: string) => {
      fillCalls.push({ ticketIds, marketDate });
    },
    now: () => new Date(nowIso),
  };
  return { deps, fillCalls, trades };
}

const tradeId = buildTradeId(
  new Date(`${SIG_BAR}T12:00:00Z`),
  'sig',
  SYM,
  signalTradeDesc(SIG_TYPE),
);

console.log('\n▶ Leg 1 — seam replay (no env)');

{
  const { deps, fillCalls, trades } = makeDeps(SAT_NOW);
  const res = await backfillSignalTrade(ACTION_PICK, deps);
  const minted = trades.get(tradeId);
  const entry = minted?.fills.find((f) => f.role === 'entry');
  check('weekend click → created', res.status === 'created', `got ${res.status}`);
  check(
    'weekend click → entry at Friday close (SDS_BARS)',
    entry?.date === FRI && entry?.price === 106 && entry?.quoteSource === OptionQuoteSource.SDS_BARS,
    `got ${entry?.date}@${entry?.price}`,
  );
  check(
    'weekend click → marks begin at entry (no back-marks)',
    minted !== undefined && Object.keys(minted.marks).join(',') === FRI,
    `got ${Object.keys(minted?.marks ?? {}).join(',')}`,
  );
  check(
    'weekend click → provenance keeps the signal date',
    minted?.signalBarDate === SIG_BAR,
    `got ${minted?.signalBarDate}`,
  );
  check(
    'weekend click → staged tickets drain inline (entry < marketDate)',
    fillCalls.length === 1 && fillCalls[0].marketDate === '2026-12-12',
    `${fillCalls.length} calls`,
  );
}

{
  const { deps, fillCalls, trades } = makeDeps(`${FRI}T20:00:00Z`);
  const res = await backfillSignalTrade(ACTION_PICK, deps);
  const entry = trades.get(tradeId)?.fills.find((f) => f.role === 'entry');
  check('trading-day click → created', res.status === 'created', `got ${res.status}`);
  check(
    'trading-day click → entry at today\'s stored bar',
    entry?.date === FRI,
    `got ${entry?.date}`,
  );
  check(
    'trading-day click → tickets stay staged for the noon-PT pass',
    fillCalls.length === 0,
    `${fillCalls.length} calls`,
  );
}

{
  const sigPick: SignalPick = { symbol: SYM, signalBarDate: SIG_BAR, signalType: SIG_TYPE };
  const { deps, trades } = makeDeps(SAT_NOW);
  const res = await backfillSignalTrade(sigPick, deps);
  const minted = trades.get(tradeId);
  const entry = minted?.fills.find((f) => f.role === 'entry');
  check(
    'absent entryAsOf → backdated entry at the signal bar',
    res.status === 'created' && entry?.date === SIG_BAR,
    `got ${res.status}/${entry?.date}`,
  );
  check(
    'absent entryAsOf → back-marks minted (prior behavior byte-identical)',
    minted !== undefined && minted.marks['2026-12-10'] !== undefined,
  );
}

// ── Leg 2: static wiring pin ────────────────────────────────────────────────

console.log('\n▶ Leg 2 — static wiring pin');

const callablesSrc = readFileSync(
  resolve(__dirname, '../../src/paper-trading/signal-trade-callables.ts'),
  'utf8',
);
const mintSrc = readFileSync(
  resolve(__dirname, '../../src/paper-trading/passes/backfill-signal-trade.ts'),
  'utf8',
);
const ingestSrc = readFileSync(
  resolve(__dirname, '../../src/paper-trading/passes/auto-paper-ingest-pass.ts'),
  'utf8',
);

// A normalization that drops the field silently reverts every action-day
// pick to a backdated mint — the exact #2004 review-in-gate bug shape.
// Pin the actual propagation line, not an incidental mention.
check(
  'callable normalization propagates entryAsOf',
  /entryAsOf: it\.entryAsOf/.test(callablesSrc),
);
check(
  'mint reads item.entryAsOf for entry-date resolution',
  mintSrc.includes("item.entryAsOf === 'action-day'"),
);
check(
  'auto-paper ingest never constructs entryAsOf (whitelist path stays default)',
  !ingestSrc.includes('entryAsOf'),
);

console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} checks, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
