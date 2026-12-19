/**
 * @topic #942 — Options Trading Support
 * @thread #2020 — Option spread orders (task #2031 — SHARED Blueprint S2)
 *
 * Dry verify for the shared live leg-resolution orchestrator —
 * `resolveOptionLegsLive` run against a RECORDED live-chain fixture.
 * The fixture mirrors `signal-expression-fill.test.ts`'s LIVE_* payload
 * blocks (same chain, instruments, quote marks/deltas — bid/ask added
 * here for shape realism), so the script also proves the BE fill
 * path's recorded expectations through the shared module.
 *
 *   npx tsx scripts/verify/options-spread-live-resolution-2031.ts
 *     DRY ONLY — no credentials, no Firestore, no network, no prod
 *     writes. `ALLOW_PROD_WRITES` is never needed; this script performs
 *     no writes at all (the #1855 guardrail is untriggered).
 *
 * Scenario — the PRD's CDS example set: marketDate 2026-12-17, symbol
 * QQQ, two call legs at DTE 30 — long 50Δ + short 40Δ. The recorded
 * chain offers deltas 0.41 / 0.31 / 0.16 on 2027-01-16 (=30 DTE), so:
 *   - leg 1 (50Δ) resolves to the 560 call (Δ0.41, nearest to 0.50)
 *   - leg 2 (40Δ) would also want 0.41 — but contract dedup excludes
 *     it, so it resolves to the 580 call (Δ0.31)
 *   - a put leg at the same coordinate yields no_contract (the fixture
 *     carries calls only) — per-leg outcome without masking siblings.
 *
 * Legs: fetch-round accounting asserts the per-{type|dte} chain cache —
 * both call legs share ONE expirations/instruments/quotes round.
 */

import {
  resolveOptionLegsLive,
  type LiveInstrumentRow,
  type LiveLegResolution,
  type LiveOptionFetchers,
  type LiveQuoteRow,
} from '@options/live-resolution';
import { OptionType } from '@options/common';
import { parseNum, TradeSide } from '@common';
import type { OptionLeg } from '@options-replay/contracts';

// ── Recorded fixture (mirrors signal-expression-fill.test.ts LIVE_*) ─────

const MARKET_DATE = '2026-12-17';
const SYMBOL = 'QQQ';

/** Wire shape — `get_option_chains` data block. */
const CHAIN = {
  id: 'chain-1',
  symbol: 'QQQ',
  expiration_dates: ['2026-12-19', '2027-01-16'],
};

/** Wire shape — `get_option_instruments` rows (calls only). */
const INSTRUMENTS = [
  { id: 'inst-560c', chain_symbol: 'QQQ', expiration_date: '2027-01-16', strike_price: '560', type: 'call' },
  { id: 'inst-580c', chain_symbol: 'QQQ', expiration_date: '2027-01-16', strike_price: '580', type: 'call' },
  { id: 'inst-600c', chain_symbol: 'QQQ', expiration_date: '2027-01-16', strike_price: '600', type: 'call' },
];

/** Wire shape — `get_option_quotes` rows. */
const QUOTES = [
  { instrument_id: 'inst-560c', quote: { adjusted_mark_price: '6.00', delta: '0.41', bid_price: '5.90', ask_price: '6.10' } },
  { instrument_id: 'inst-580c', quote: { adjusted_mark_price: '4.00', delta: '0.31', bid_price: '3.90', ask_price: '4.10' } },
  { instrument_id: 'inst-600c', quote: { adjusted_mark_price: '2.50', delta: '0.16', bid_price: '2.40', ask_price: '2.60' } },
];

// ── Fetcher stub over the fixture (mirrors liveOptionFetchers' parse) ────

interface FetchCalls {
  expirations: string[];
  instruments: { symbol: string; expiration: string; type: string }[];
  quotes: string[][];
}

function fixtureFetchers(): { fetchers: LiveOptionFetchers; calls: FetchCalls } {
  const calls: FetchCalls = { expirations: [], instruments: [], quotes: [] };
  const quoteById = new Map(
    QUOTES.map((q) => [
      q.instrument_id,
      {
        mark: parseNum(q.quote.adjusted_mark_price),
        delta: parseNum(q.quote.delta),
        bid: parseNum(q.quote.bid_price),
        ask: parseNum(q.quote.ask_price),
      } satisfies LiveQuoteRow,
    ]),
  );
  return {
    calls,
    fetchers: {
      fetchExpirations: async (symbol) => {
        calls.expirations.push(symbol);
        return CHAIN.expiration_dates;
      },
      fetchInstruments: async (symbol, expiration, type) => {
        calls.instruments.push({ symbol, expiration, type });
        const rows: LiveInstrumentRow[] = INSTRUMENTS.filter(
          (i) => i.type === type && i.expiration_date === expiration,
        );
        return rows;
      },
      fetchQuotes: async (ids) => {
        calls.quotes.push(ids);
        return new Map(
          ids.flatMap((id) => {
            const q = quoteById.get(id);
            return q ? [[id, q] as const] : [];
          }),
        );
      },
    },
  };
}

// ── Checks ───────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed++;
    console.log(`OK   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function leg(targetDelta: number, side: TradeSide, type = OptionType.CALL): OptionLeg {
  return { kind: 'option', type, targetDelta, dte: 30, side };
}

function describe(res: LiveLegResolution): string {
  if (res.kind === 'no_contract') return `no_contract (${res.reason})`;
  return (
    `${res.leg.side === TradeSide.LONG ? 'LONG' : 'SHORT'} ` +
    `${res.contractId}  optionId=${res.optionId}  strike=${res.strike}  ` +
    `exp=${res.expiration}  mark=${res.mark}  delta=${res.delta}`
  );
}

async function main(): Promise<void> {
  const { fetchers, calls } = fixtureFetchers();
  const legs = [
    leg(0.5, TradeSide.LONG),
    leg(0.4, TradeSide.SHORT),
    leg(-0.4, TradeSide.SHORT, OptionType.PUT),
  ];
  const results = await resolveOptionLegsLive(fetchers, MARKET_DATE, SYMBOL, legs);

  console.log('\nResolved legs:');
  results.forEach((r, i) => console.log(`  leg ${i + 1}: ${describe(r)}`));
  console.log('');

  const [long50, short40, putMiss] = results;

  check('leg 1 (long 50Δ call) resolved', long50?.kind === 'resolved', describe(long50));
  if (long50?.kind === 'resolved') {
    check('leg 1 contractId', long50.contractId === 'QQQ270116C00560000', long50.contractId);
    check('leg 1 optionId', long50.optionId === 'inst-560c', long50.optionId);
    check('leg 1 strike/expiration', long50.strike === 560 && long50.expiration === '2027-01-16', `${long50.strike} @ ${long50.expiration}`);
    check('leg 1 mark/delta', long50.mark === 6 && long50.delta === 0.41, `mark=${long50.mark} delta=${long50.delta}`);
  }

  check('leg 2 (short 40Δ call) resolved', short40?.kind === 'resolved', describe(short40));
  if (short40?.kind === 'resolved') {
    check('leg 2 deduped to 580c', short40.contractId === 'QQQ270116C00580000' && short40.optionId === 'inst-580c', `${short40.contractId} / ${short40.optionId}`);
    check('leg 2 mark/delta', short40.mark === 4 && short40.delta === 0.31, `mark=${short40.mark} delta=${short40.delta}`);
    if (long50?.kind === 'resolved') {
      check('no contract reused across legs', long50.contractId !== short40.contractId, `${long50.contractId} vs ${short40.contractId}`);
    }
  }

  check('leg 3 (put, same coord) is no_contract', putMiss?.kind === 'no_contract', describe(putMiss));

  check('expirations fetched once per coordinate', calls.expirations.length === 2, `calls=${calls.expirations.length} (call|30 + put|30)`);
  check(
    'put coordinate fetched instruments with type=put',
    calls.instruments.some((c) => c.type === 'put'),
    JSON.stringify(calls.instruments.map((c) => c.type)),
  );
  const callInstFetches = calls.instruments.filter((c) => c.type === 'call');
  check(
    'call instruments fetched once for each listed expiration, nearest-DTE first',
    callInstFetches.length === 2 &&
      callInstFetches[0].expiration === '2027-01-16' &&
      callInstFetches[1].expiration === '2026-12-19',
    JSON.stringify(callInstFetches),
  );
  check(
    'every fetched expiration is a listed fixture expiration',
    calls.instruments.every((c) => CHAIN.expiration_dates.includes(c.expiration)),
    JSON.stringify(calls.instruments),
  );
  check('one quotes round per coordinate', calls.quotes.length === 2, `rounds=${calls.quotes.length}`);

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

void main();
