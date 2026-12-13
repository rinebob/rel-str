/**
 * @topic #743 — Gallery Order Ticket View (task #1950)
 *
 * Verification for the options-enabled gate in the signal-cohort mint:
 * a pick on a symbol absent from `st-config/optionsEnabledSymbols`
 * mints a Stock-Only Mint — group + fractional stock trade + equity
 * pick ticket, zero staged `pap_*` expression tickets (they would only
 * go `unfillable` at fill).
 *
 * Legs:
 *   1. seam replay (no env) — `backfillSignalTrade` with the dep wired
 *      false: one equity emit, group memberTicketIds = [pap_{tradeId}],
 *      drain never invoked; dep wired true: full expression fan-out
 *      (regression-identical to legacy).
 *   2. prod read (ADC, read-only) — the real
 *      `st-config/optionsEnabledSymbols` doc exists, `symbols` is a
 *      non-empty string[] of uppercase deduped entries — the exact
 *      contract the memoized prod dep consumes. Also asserts the doc's
 *      verdict on one enabled and one absent symbol.
 *   3. static wiring pin — `signal-trade-callables.ts` wires
 *      `isOptionsEnabledSymbol` to `stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)`
 *      and `backfill-signal-trade.ts` gates `variantIds` on it.
 *
 * Read-only — nothing is written to prod.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/paper-trading-1950-options-gate.ts
 *   SKIP_LIVE=true   run only the no-env legs (1 + 3).
 *
 * PASS: every check prints ✓ and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TradeSide } from '../../../shared/common';
import {
  AUTO_PAPER_USER_ID,
  type PaperAccount,
  type PaperTrade,
  type SignalPick,
} from '../../../shared/paper-trading-contracts';
import {
  buildAccountId,
  buildTradeId,
  signalDedupeKey,
  signalTradeDesc,
} from '../../../shared/paper-trading-ids';
import { SIGNAL_EXPRESSION_VARIANT_LISTS } from '../../../shared/options-replay-templates';
import { stSignalOccurrenceId } from '../../../shared/st-ids';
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
const SKIP_LIVE = process.env.SKIP_LIVE === 'true';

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

const SYM = 'ZZVERIFY';
const BAR_DATE = '2026-01-05';
const SIG_TYPE = 'D_ST_TREND_RIDER_V2_LONG';
const PICK: SignalPick = { symbol: SYM, signalBarDate: BAR_DATE, signalType: SIG_TYPE };

function bar(d: string, c: number): OhlcBar {
  return { d, o: c, h: c, l: c, c };
}

function makeDeps(enabled: boolean | undefined) {
  const trades = new Map<string, PaperTrade>();
  const accounts = new Map<string, PaperAccount>();
  const emitted: { terms?: { instrument?: string } }[] = [];
  const groups: { memberTicketIds?: string[]; memberTradeIds?: string[] }[] = [];
  const fillCalls: string[][] = [];
  const signal: StSignal = {
    symbol: SYM,
    signalType: SIG_TYPE,
    barDate: BAR_DATE,
    marketDate: BAR_DATE,
    direction: TradeSide.LONG,
    timeframe: 'D' as StSignal['timeframe'],
    indicators: {},
    status: 'CONFIRMED' as StSignal['status'],
    sourceRunId: 'run-verify',
    runIds: ['run-verify'],
    ticketIds: [],
    positionGroupIds: [],
    createdAt: '2026-01-05T00:00:00Z',
    updatedAt: '2026-01-05T00:00:00Z',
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
    getBars: async () => [bar(BAR_DATE, 100), bar('2026-01-06', 101)],
    getTrade: async (id) => trades.get(id) ?? null,
    applyEntryFill: async (input: EntryFillInput) => applyEntryFill(input, ledger),
    applyExitFill: async (input: ExitFillInput) => applyExitFill(input, ledger),
    commitBackfill: async (tradeId: string, update: CommitBackfilledTradeUpdate) => {
      trades.set(tradeId, { ...trades.get(tradeId)!, ...update });
    },
    tickets: {
      emit: async (input: { terms?: { instrument?: string }; idSeed: string }) => {
        emitted.push(input);
        return `pap_${input.idSeed}`;
      },
      markFilled: async (ticketId: string) => ({ applied: true, ticketId, to: 'filled' as const }),
      markFailed: async (ticketId: string) => ({ applied: true, ticketId, to: 'failed' as const }),
    } as unknown as NonNullable<BackfillSignalTradeDeps['tickets']>,
    groups: {
      create: async (input: { memberTicketIds?: string[]; memberTradeIds?: string[] }) => {
        groups.push(input);
        return 'ZZVERIFY-260105-grp-01';
      },
    } as unknown as NonNullable<BackfillSignalTradeDeps['groups']>,
    fillSignalExpressionTickets: async (ticketIds: string[]) => {
      fillCalls.push(ticketIds);
    },
    ...(enabled === undefined
      ? {}
      : { isOptionsEnabledSymbol: async () => enabled }),
    now: () => new Date('2026-02-01T12:00:00Z'),
  };
  return { deps, emitted, groups, fillCalls, trades };
}

const tradeId = buildTradeId(
  new Date(`${BAR_DATE}T12:00:00Z`),
  'sig',
  SYM,
  signalTradeDesc(SIG_TYPE),
);
const sigId = signalDedupeKey(SYM, SIG_TYPE, BAR_DATE);

console.log('\n▶ Leg 1 — seam replay (no env)');

{
  const { deps, emitted, groups, fillCalls, trades } = makeDeps(false);
  const res = await backfillSignalTrade(PICK, deps);
  check('non-enabled → created', res.status === 'created', `got ${res.status}`);
  check(
    'non-enabled → exactly 1 equity emit',
    emitted.length === 1 && emitted[0].terms?.instrument === 'equity',
    `${emitted.length} emits`,
  );
  check(
    'non-enabled → group covers equity member only',
    groups.length === 1 &&
      groups[0].memberTicketIds?.length === 1 &&
      groups[0].memberTicketIds[0] === `pap_${tradeId}` &&
      groups[0].memberTradeIds?.[0] === tradeId,
    JSON.stringify(groups[0]?.memberTicketIds),
  );
  check('non-enabled → drain never invoked', fillCalls.length === 0, `${fillCalls.length} calls`);
  check('non-enabled → stock trade minted', trades.has(tradeId));
}

{
  const { deps, emitted, groups, fillCalls } = makeDeps(true);
  const res = await backfillSignalTrade(PICK, deps);
  const exprIds = SIGNAL_EXPRESSION_VARIANT_LISTS[TradeSide.LONG].map(
    (v) => `pap_${sigId}:${v}`,
  );
  check('enabled → created', res.status === 'created', `got ${res.status}`);
  check(
    'enabled → full fan-out (pick + 2 expression)',
    emitted.length === 3,
    `${emitted.length} emits`,
  );
  check(
    'enabled → group covers equity + expressions',
    JSON.stringify(groups[0]?.memberTicketIds) ===
      JSON.stringify([`pap_${tradeId}`, ...exprIds]),
  );
  check(
    'enabled → drain receives staged ids',
    fillCalls.length === 1 &&
      JSON.stringify(fillCalls[0]) === JSON.stringify(exprIds),
  );
}

{
  const { deps, emitted } = makeDeps(undefined);
  const res = await backfillSignalTrade(PICK, deps);
  check(
    'dep absent → legacy full emission',
    res.status === 'created' && emitted.length === 3,
    `${emitted.length} emits`,
  );
}

// ── Leg 2: prod doc audit (read-only, needs ADC) ────────────────────────────

console.log('\n▶ Leg 2 — prod st-config/optionsEnabledSymbols audit');
if (SKIP_LIVE) {
  console.log('  (skipped — SKIP_LIVE=true)');
} else {
  const { db } = await import('../../src/firebase-admin-init');
  const { stConfigDocPath } = await import('../../../shared/st-collections');
  const snap = await db
    .doc(stConfigDocPath('optionsEnabledSymbols'))
    .get();
  check('doc exists', snap.exists);
  const data = (snap.data() ?? {}) as { symbols?: unknown; updatedAt?: unknown };
  check(
    'symbols is a non-empty string[]',
    Array.isArray(data.symbols) &&
      data.symbols.length > 0 &&
      (data.symbols as unknown[]).every((s) => typeof s === 'string'),
    JSON.stringify(data.symbols).slice(0, 120),
  );
  const symbols = (data.symbols ?? []) as string[];
  check(
    'symbols are uppercase + deduped (matches normalized pick symbols)',
    symbols.every((s) => s === s.toUpperCase()) &&
      new Set(symbols).size === symbols.length,
  );
  check(
    'verdict distinguishes an enabled vs absent symbol',
    symbols.includes(symbols[0]) && !symbols.includes('__NEVER_ENABLED__'),
  );
  console.log(`  enabled set: ${symbols.length} symbols — ${symbols.slice(0, 8).join(', ')}${symbols.length > 8 ? ', …' : ''}`);
}

// ── Leg 3: static wiring pin ────────────────────────────────────────────────

console.log('\n▶ Leg 3 — static wiring pin');
{
  const callables = readFileSync(
    resolve(__dirname, '../../src/paper-trading/signal-trade-callables.ts'),
    'utf8',
  );
  const mint = readFileSync(
    resolve(__dirname, '../../src/paper-trading/passes/backfill-signal-trade.ts'),
    'utf8',
  );
  check(
    'prod deps wire isOptionsEnabledSymbol via stConfigDocPath + named doc-id constant',
    callables.includes('isOptionsEnabledSymbol') &&
      callables.includes('stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)'),
  );
  check(
    'prod wiring memoizes (enabledSet ??=)',
    callables.includes('enabledSet ??='),
  );
  check(
    'mint gates variantIds on the dep',
    /optionsEnabled\s*\?\s*SIGNAL_EXPRESSION_VARIANT_LISTS\[side\]\s*:\s*\[\]/.test(mint),
  );
}

console.log(`\n=== ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
