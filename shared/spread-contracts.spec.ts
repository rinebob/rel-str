/**
 * Spec pins for the spread-batch / plotted-entry shared contracts (#1852,
 * task #1885). These pin the SA wire shapes (verified against
 * av-proxy-api spread-request.types.ts) and the PlottedEntry union the
 * chart pipeline consumes.
 */
import {
  type SpreadObservation,
  type SpreadTimeSeriesResponse,
  type SpreadBatchRequest,
  type SpreadBatchResponse,
  type SpreadBatchItem,
  type SpreadBatchItemSuccess,
  type SpreadBatchItemFailure,
  SpreadErrorCode,
  SpreadType,
  DebitOrCredit,
  type SpreadLegResponse,
  type SpreadDefinition,
} from './spread-contracts';
import {
  type PlottedEntry,
  type PlottedSeriesResponse,
  type PartnerHistoricalOptionsContractV2Response,
  isSpreadEntry,
} from './options-contract-contracts';
import { OptionType } from './options-common';

describe('spread-contracts — SA wire shapes', () => {
  const legs = [
    { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'long' as const },
    { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'short' as const },
  ];

  it('SpreadObservation carries mark/bid/ask strings + optional OHLC strings (no numeric price)', () => {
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
    expect(obs.mark).toBe('-1.24');
    expect(obs.open).toBe('-1.30');
    // `price` is a deprecated legacy field — SA v2 never emits it.
    expect(obs.price).toBeUndefined();
  });

  it('batch request is {spreads[], startDate?, endDate?}; spread legs are expiration/strike/optionType/direction', () => {
    const def: SpreadDefinition = {
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      legs,
      entryDate: '2026-06-01',
    };
    const req: SpreadBatchRequest = { spreads: [def], startDate: '2026-06-01' };
    expect(req.spreads).toHaveLength(1);
    expect(req.spreads[0].legs[0].optionType).toBe(OptionType.CALL);
  });

  it('batch response distributes per-index success and failure items', () => {
    const okItem: SpreadBatchItemSuccess = {
      ok: true,
      index: 0,
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      debitOrCredit: DebitOrCredit.DEBIT,
      ohlcMethod: 'interpolated',
      ohlcDisclaimer: 'modeled values',
      contractLength: '6M',
      startDate: '2026-06-01',
      endDate: '2026-10-16',
      gaps: [],
      series: [{ date: '2026-06-01', mark: '-1.24', delta: '-0.31', gamma: '0.02', theta: '-0.01', vega: '0.4', rho: '0.05' }],
    };
    const badItem: SpreadBatchItemFailure = {
      ok: false,
      index: 1,
      error: 'no chain',
      code: SpreadErrorCode.BAD_REQUEST,
    };
    const res: SpreadBatchResponse = { ok: true, total: 2, succeeded: 1, failed: 1, results: [okItem, badItem] };
    const items: SpreadBatchItem[] = res.results;
    expect(items[0].ok).toBe(true);
    expect(items[1].ok).toBe(false);
    // success items carry no per-leg series (SA omits legs in batch mode)
    expect('legs' in okItem).toBe(false);
  });

  it('single-spread response keeps legs + envelope', () => {
    const legRes: SpreadLegResponse = {
      contractID: 'QQQ261016C00710000',
      expiration: '2026-10-16',
      strike: 710,
      optionType: OptionType.CALL,
      direction: 'long',
      firstObserved: '2026-03-24',
      lastObserved: '2026-10-16',
      series: [{ date: '2026-06-01', mark: '12.4' }],
    };
    const res: SpreadTimeSeriesResponse = {
      ok: true,
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      debitOrCredit: DebitOrCredit.DEBIT,
      startDate: '2026-06-01',
      endDate: '2026-10-16',
      gaps: [],
      legs: [legRes],
      series: [],
      ohlcMethod: 'interpolated',
      ohlcDisclaimer: 'modeled',
      contractLength: '6M',
    };
    expect(res.legs[0].contractID).toBe('QQQ261016C00710000');
  });
});

describe('PlottedEntry union + isSpreadEntry', () => {
  it('contract entries are plain {contractId, openDate}', () => {
    const e: PlottedEntry = { contractId: 'QQQ261016C00710000', openDate: '2026-06-01' };
    expect(isSpreadEntry(e)).toBe(false);
  });

  it('spread entries carry a spread payload + label; no contractId (record key is derived)', () => {
    const e: PlottedEntry = {
      openDate: '2026-06-01',
      markerDates: ['2026-06-01'],
      label: '2026-06-01 QQQ-CDS',
      spread: {
        symbol: 'QQQ',
        spreadType: SpreadType.VERTICAL,
        legs: [
          { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'long' },
          { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'short' },
        ],
      },
    };
    expect(isSpreadEntry(e)).toBe(true);
    if (isSpreadEntry(e)) {
      expect(e.spread.symbol).toBe('QQQ');
      expect(e.spread.legs).toHaveLength(2);
      expect(e.label).toContain('2026-06-01');
      // spread arm is a distinct interface — no contractId field exists
      expect('contractId' in e).toBe(false);
    }
  });
});

describe('PlottedSeriesResponse', () => {
  it('contract V2 responses are assignable to the common plotted shape', () => {
    const contract: PartnerHistoricalOptionsContractV2Response = {
      ok: true,
      symbol: 'QQQ',
      contractID: 'QQQ261016C00710000',
      expiration: '2026-10-16',
      type: 'call',
      strike: '710.0',
      startDate: '2026-03-24',
      endDate: '2026-10-16',
      series: [{ date: '2026-06-01', mark: '12.4', open: '12.0', high: '12.9', low: '11.8' }],
      ohlcMethod: 'interpolated',
      ohlcDisclaimer: 'modeled',
      contractLength: '6M',
    };
    const plotted: PlottedSeriesResponse = contract;
    expect(plotted.series[0].open).toBe('12.0');
  });
});
