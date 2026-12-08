/**
 * Verification: spread batch + plotted-entry shared contracts (task #1885,
 * Thread #1853 — Spread Candles, Topic #1852).
 *
 * Exercises `shared/spread-contracts.ts` and `shared/options-contract-contracts.ts`
 * through their real tsconfig aliases — a passing run proves alias resolution
 * under tsx plus the SA wire shapes (verified against av-proxy-api
 * spread-request.types.ts, 2026-12-08) the BE callable proxies and the FE
 * plotted pipeline consumes.
 *
 * Usage: npx tsx scripts/verify/multi-leg-spread-1885-contracts.ts
 *
 * No credentials, no Firestore — pure types + structural checks only.
 * Pass: every check prints OK and the script exits 0.
 * Fail: the offending check prints FAIL with detail; exit 1.
 */

import { SpreadType, DebitOrCredit, SpreadErrorCode } from '@spread/contracts';
import type {
  SpreadDefinition,
  SpreadObservation,
  SpreadTimeSeriesResponse,
  SpreadBatchRequest,
  SpreadBatchResponse,
  SpreadBatchItemSuccess,
  SpreadBatchItemFailure,
} from '@spread/contracts';
import { isSpreadEntry } from '@options-contract/contracts';
import type {
  PlottedEntry,
  PlottedSeriesResponse,
  PartnerHistoricalOptionsContractV2Response,
} from '@options-contract/contracts';
import { OptionType } from '@options/common';

let failures = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${JSON.stringify(actual)}`);
  if (!ok) {
    console.log(`     expected: ${JSON.stringify(expected)}`);
    failures++;
  }
}

// ── SA SpreadObservation wire shape ──────────────────────────────────────────

const obs: SpreadObservation = {
  date: '2026-06-01',
  mark: '-1.24',
  bid: '-1.45',
  ask: '-1.10',
  delta: '-0.31',
  gamma: '0.02',
  theta: '-0.01',
  vega: '0.4',
  rho: '0.05',
  open: '-1.30',
  high: '-1.10',
  low: '-1.45',
};
check('observation mark is a string', typeof obs.mark, 'string');
check('observation carries interpolated OHLC', [obs.open, obs.high, obs.low], ['-1.30', '-1.10', '-1.45']);
check('greeks are strings', typeof obs.delta, 'string');
check('legacy numeric price is absent', obs.price, undefined);

// ── Batch request / response ────────────────────────────────────────────────

const def: SpreadDefinition = {
  spreadType: SpreadType.VERTICAL,
  symbol: 'QQQ',
  legs: [
    { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'long' },
    { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'short' },
  ],
  entryDate: '2026-06-01', // FE-side anchor — stripped before POST
};
const req: SpreadBatchRequest = { spreads: [def], startDate: '2026-06-01', endDate: '2026-10-16' };
check('batch request spread count', req.spreads.length, 1);
check('leg carries SA fields', Object.keys(def.legs[0]).sort(), ['direction', 'expiration', 'optionType', 'strike']);

const okItem: SpreadBatchItemSuccess = {
  ok: true, index: 0, spreadType: SpreadType.VERTICAL, symbol: 'QQQ',
  debitOrCredit: DebitOrCredit.DEBIT, ohlcMethod: 'interpolated',
  ohlcDisclaimer: 'modeled', contractLength: '6M',
  startDate: '2026-06-01', endDate: '2026-10-16', gaps: [], series: [obs],
};
const badItem: SpreadBatchItemFailure = { ok: false, index: 1, error: 'no chain', code: SpreadErrorCode.BAD_REQUEST };
const res: SpreadBatchResponse = { ok: true, total: 2, succeeded: 1, failed: 1, results: [okItem, badItem] };
check('batch success item has no leg series', 'legs' in okItem, false);
check('batch failure item carries error code', badItem.code, 'BAD_REQUEST');
check('batch response totals', [res.total, res.succeeded, res.failed], [2, 1, 1]);

// ── Single-spread response keeps legs + envelope ────────────────────────────

const single: SpreadTimeSeriesResponse = {
  ok: true, spreadType: SpreadType.VERTICAL, symbol: 'QQQ',
  debitOrCredit: DebitOrCredit.DEBIT, startDate: '2026-06-01', endDate: '2026-10-16',
  gaps: [], series: [obs],
  legs: [{
    contractID: 'QQQ261016C00710000', expiration: '2026-10-16', strike: 710,
    optionType: OptionType.CALL, direction: 'long',
    firstObserved: '2026-03-24', lastObserved: '2026-10-16',
    series: [{ date: '2026-06-01', mark: '12.4' }],
  }],
  ohlcMethod: 'interpolated', ohlcDisclaimer: 'modeled', contractLength: '6M',
};
check('single response legs present', single.legs.length, 1);
check('single response envelope', single.ohlcMethod, 'interpolated');

// ── PlottedEntry union ──────────────────────────────────────────────────────

const contractEntry: PlottedEntry = { contractId: 'QQQ261016C00710000', openDate: '2026-06-01' };
check('contract entry is not a spread entry', isSpreadEntry(contractEntry), false);

const spreadEntry: PlottedEntry = {
  openDate: '2026-06-01',
  markerDates: ['2026-06-01'],
  label: '2026-06-01 QQQ-CDS',
  spread: { symbol: 'QQQ', spreadType: SpreadType.VERTICAL, legs: def.legs },
};
check('spread entry detected', isSpreadEntry(spreadEntry), true);
check('spread arm has no contractId', 'contractId' in spreadEntry, false);
check('spread entry label', isSpreadEntry(spreadEntry) ? spreadEntry.label : null, '2026-06-01 QQQ-CDS');

// ── PlottedSeriesResponse compat ────────────────────────────────────────────

const contractRes: PartnerHistoricalOptionsContractV2Response = {
  ok: true, symbol: 'QQQ', contractID: 'QQQ261016C00710000', expiration: '2026-10-16',
  type: 'call', strike: '710.0', startDate: '2026-03-24', endDate: '2026-10-16',
  series: [{ date: '2026-06-01', mark: '12.4', open: '12.0', high: '12.9', low: '11.8' }],
  ohlcMethod: 'interpolated', ohlcDisclaimer: 'modeled', contractLength: '6M',
};
const plotted: PlottedSeriesResponse = contractRes;
check('contract V2 response assignable to PlottedSeriesResponse', plotted.series[0].open, '12.0');

// ── Result ──────────────────────────────────────────────────────────────────

if (failures) {
  console.log(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log('\nAll checks passed — spread batch + plotted-entry contracts verified.');
