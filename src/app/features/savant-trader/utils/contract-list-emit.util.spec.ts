/**
 * Contract-list emit util specs (#1361, #1890).
 *
 * Pure seam: ContractListRow[] (v2 position rows) → `entryDate,id` lines /
 * {entries, rejected}. Rows map by leg count: a 1-option-leg position
 * emits a contract entry; ≥2 legs go through `positionLegsToSpread` —
 * classifiable leg sets emit one spread entry per distinct signature
 * (markerDates unioned across pick days), stock-leg and non-classifiable
 * sets land on named rejections. Pair lines carry contract rows only —
 * spreads drop out of the text channel entirely (v1 gap).
 */
import { TradeSide } from '@common';
import { OptionType } from '@options-contract/contracts';
import type {
  ContractListNoSelectionRow,
  ContractListPositionRow,
  MintedOptionLeg,
  PickDocCoordinate,
  PositionLeg,
  PositionOptionLeg,
  PositionStockLeg,
} from '@options-replay/contracts';
import {
  positionRowsOf,
  rowEmitKey,
  rowsToMixedEntries,
  toPairLines,
} from './contract-list-emit.util';

const COORDINATE: PickDocCoordinate = {
  type: OptionType.CALL,
  targetDelta: 0.5,
  expiry: { mode: 'nearestDte', dte: 30 },
};

const optLeg = (over: Partial<PositionOptionLeg> = {}): PositionOptionLeg => ({
  kind: 'option',
  side: TradeSide.LONG,
  coordinate: COORDINATE,
  contractId: 'QQQ261016C00710000',
  underlyingClose: 500,
  expiration: '2026-10-16',
  dte: 128,
  strike: 710,
  delta: 0.5,
  iv: 0.2,
  mark: 5,
  bid: 4.9,
  ask: 5.1,
  volume: 100,
  openInterest: 1000,
  ...over,
});

const stockLeg = (over: Partial<PositionStockLeg> = {}): PositionStockLeg => ({
  kind: 'stock',
  side: TradeSide.LONG,
  underlyingClose: 500,
  ...over,
});

const posRow = (
  entryDate: string,
  legs: readonly [PositionLeg, ...PositionLeg[]],
  repeatsPrevious = false,
): ContractListPositionRow => ({
  kind: 'position',
  entryDate,
  legs,
  repeatsPrevious,
});

/** 1-option-leg row — the shape every legacy pick row narrows to. */
const minted = (over: Partial<MintedOptionLeg> = {}): MintedOptionLeg => ({
  kind: 'option',
  minted: true,
  contractId: 'QQQ261016C00710000',
  optionType: OptionType.CALL,
  side: TradeSide.LONG,
  strike: 710,
  expiration: '2026-10-16',
  openDate: '2026-03-24',
  ...over,
});

const single = (entryDate: string, contractId = 'QQQ261016C00710000', side = TradeSide.LONG): ContractListPositionRow =>
  posRow(entryDate, [
    optLeg({ contractId, side, strike: +contractId.slice(10, 18) / 1000 }),
  ]);

const miss = (entryDate: string): ContractListNoSelectionRow => ({
  kind: 'no-selection',
  entryDate,
  reason: 'miss',
  legMisses: [{ legIndex: 0, coordinate: COORDINATE, reason: 'miss' }],
});

const EMIT = { symbol: 'QQQ', templateId: 'pcs-30' };

describe('positionRowsOf', () => {
  it('keeps position rows, drops no-selection markers', () => {
    expect(positionRowsOf([single('2026-06-10'), miss('2026-06-11')])).toEqual([
      single('2026-06-10'),
    ]);
    expect(positionRowsOf(undefined)).toEqual([]);
  });
});

describe('toPairLines', () => {
  it('emits one entryDate,id line per 1-leg row ordered by entryDate then contractId', () => {
    const lines = toPairLines([
      single('2026-06-12', 'QQZ261016C00500000'),
      single('2026-06-10', 'QQQ261016C00720000'),
      single('2026-06-10'),
    ]);
    expect(lines).toEqual([
      '2026-06-10,QQQ261016C00710000',
      '2026-06-10,QQQ261016C00720000',
      '2026-06-12,QQZ261016C00500000',
    ]);
  });

  it('drops multi-leg rows — spreads have no text-line serialization', () => {
    const lines = toPairLines([
      posRow('2026-06-10', [
        optLeg({ contractId: 'QQQ261016C00710000' }),
        optLeg({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
      ]),
      single('2026-06-11'),
    ]);
    expect(lines).toEqual(['2026-06-11,QQQ261016C00710000']);
  });

  it('returns an empty list for empty input', () => {
    expect(toPairLines([])).toEqual([]);
    expect(toPairLines([miss('2026-06-11')])).toEqual([]);
  });
});

describe('rowsToMixedEntries — contract arm', () => {
  it('groups repeated 1-leg picks into one entry with markerDates unioned', () => {
    const { entries, rejected } = rowsToMixedEntries(
      [single('2026-06-11'), single('2026-06-10'), single('2026-06-10')],
      EMIT,
    );
    expect(rejected).toEqual([]);
    expect(entries).toEqual([
      {
        contractId: 'QQQ261016C00710000',
        openDate: '2026-06-10',
        markerDates: ['2026-06-10', '2026-06-11'],
      },
    ]);
  });
});

describe('rowsToMixedEntries — spread arm', () => {
  const vertical = (entryDate: string): ContractListPositionRow =>
    posRow(entryDate, [
      optLeg({ contractId: 'QQQ261016C00710000' }),
      optLeg({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
    ]);

  it('≥2 classifiable option legs → one spread entry with spreadLabel', () => {
    const { entries, rejected } = rowsToMixedEntries([vertical('2026-06-01')], EMIT);
    expect(rejected).toEqual([]);
    expect(entries).toEqual([
      {
        spread: {
          symbol: 'QQQ',
          spreadType: 'vertical',
          legs: [
            { optionType: 'call', strike: 710, expiration: '2026-10-16', direction: 'long' },
            { optionType: 'call', strike: 720, expiration: '2026-10-16', direction: 'short' },
          ],
        },
        openDate: '2026-06-01',
        markerDates: ['2026-06-01'],
        label: '2026-06-01 pcs-30',
      },
    ]);
  });

  it('unions markerDates across repeats of the same leg set; a rolled set is a second entry', () => {
    const { entries } = rowsToMixedEntries(
      [
        vertical('2026-06-02'),
        vertical('2026-06-01'),
        // Rolled — different strikes, same spreadType → distinct record.
        posRow('2026-06-03', [
          optLeg({ contractId: 'QQQ261016C00730000', strike: 730 }),
          optLeg({ contractId: 'QQQ261016C00740000', side: TradeSide.SHORT, strike: 740 }),
        ]),
      ],
      EMIT,
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      openDate: '2026-06-01',
      markerDates: ['2026-06-01', '2026-06-02'],
      label: '2026-06-01 pcs-30',
    });
    expect(entries[1]).toMatchObject({ openDate: '2026-06-03', label: '2026-06-03 pcs-30' });
  });

  it('mixed 1-leg + spread rows interleave by openDate', () => {
    const { entries } = rowsToMixedEntries(
      [vertical('2026-06-02'), single('2026-06-01')],
      EMIT,
    );
    expect(entries[0]).toMatchObject({ contractId: 'QQQ261016C00710000' });
    expect(entries[1]).toMatchObject({ spread: { spreadType: 'vertical' } });
  });
});

describe('rowsToMixedEntries — rejections', () => {
  it('a stock leg in the set → stock-legs rejection', () => {
    const { entries, rejected } = rowsToMixedEntries(
      [posRow('2026-06-01', [optLeg(), stockLeg()])],
      EMIT,
    );
    expect(entries).toEqual([]);
    expect(rejected).toEqual([
      expect.objectContaining({ reason: 'stock-legs' }),
    ]);
    expect(rejected[0].raw).toContain('2026-06-01');
  });

  it('an all-stock position → stock-legs rejection', () => {
    const { rejected } = rowsToMixedEntries(
      [posRow('2026-06-01', [stockLeg(), stockLeg({ side: TradeSide.SHORT })])],
      EMIT,
    );
    expect(rejected).toEqual([expect.objectContaining({ reason: 'stock-legs' })]);
  });

  it('option legs no named shape classifies → unsupported-spread rejection', () => {
    const { rejected } = rowsToMixedEntries(
      [
        posRow('2026-06-01', [
          optLeg(),
          optLeg({ contractId: 'QQQ261016C00720000', strike: 720 }),
          optLeg({ contractId: 'QQQ261016C00730000', strike: 730 }),
        ]),
      ],
      EMIT,
    );
    expect(rejected).toEqual([expect.objectContaining({ reason: 'unsupported-spread' })]);
  });

  it('repeated offending rows collapse into one rejection naming the day span', () => {
    const row = (d: string) => posRow(d, [optLeg(), stockLeg()]);
    const { rejected } = rowsToMixedEntries(
      [row('2026-06-01'), row('2026-06-02'), row('2026-06-03')],
      EMIT,
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].raw).toContain('2026-06-01');
    expect(rejected[0].raw).toContain('3');
  });
});

describe('rowEmitKey', () => {
  it('1-leg row → its contractId; identical spread leg sets share one key', () => {
    expect(rowEmitKey(single('2026-06-10'))).toBe('QQQ261016C00710000');
    const v = (d: string) =>
      posRow(d, [
        optLeg({ contractId: 'QQQ261016C00710000' }),
        optLeg({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
      ]);
    expect(rowEmitKey(v('2026-06-01'))).toBe(rowEmitKey(v('2026-06-02')));
    expect(rowEmitKey(v('2026-06-01'))).not.toBe(
      rowEmitKey(
        posRow('2026-06-01', [
          optLeg({ contractId: 'QQQ261016C00730000', strike: 730 }),
          optLeg({ contractId: 'QQQ261016C00740000', side: TradeSide.SHORT, strike: 740 }),
        ]),
      ),
    );
  });
});

describe('minted option legs — strategy-instance rows (task #2044)', () => {

  it('1-leg minted rows emit contract entries and pair lines identically to pick-doc legs', () => {
    const row = posRow('2026-03-24', [minted()]);
    const { entries, rejected } = rowsToMixedEntries([row], EMIT);
    expect(rejected).toEqual([]);
    expect(entries).toEqual([
      { contractId: 'QQQ261016C00710000', openDate: '2026-03-24', markerDates: ['2026-03-24'] },
    ]);
    expect(toPairLines([row])).toEqual(['2026-03-24,QQQ261016C00710000']);
    expect(rowEmitKey(row)).toBe('QQQ261016C00710000');
  });

  it('minted spread legs emit the same spread entry as the equivalent pick-doc legs', () => {
    const mintedRow = posRow('2026-03-24', [
      minted(),
      minted({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
    ]);
    const pickDocRow = posRow('2026-03-24', [
      optLeg(),
      optLeg({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
    ]);
    expect(rowsToMixedEntries([mintedRow], EMIT)).toEqual(rowsToMixedEntries([pickDocRow], EMIT));
    expect(rowEmitKey(mintedRow)).toBe(rowEmitKey(pickDocRow));
  });

  it('the minted leg-set signature is deterministic and order-independent', () => {
    const forward = posRow('2026-03-24', [
      minted(),
      minted({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
    ]);
    const reversed = posRow('2026-03-24', [
      minted({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
      minted(),
    ]);
    expect(rowEmitKey(forward)).toBe(rowEmitKey(reversed));
    expect(rowEmitKey(forward)).toBe(rowEmitKey(forward));
  });
});

describe('minted rows — lifecycle markers + malformed legs (task #2045)', () => {

  it('a closed minted spread adds closeDate to markerDates — open→close span', () => {
    const row = posRow('2026-03-24', [
      minted({ closeDate: '2026-04-10' }),
      minted({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720, closeDate: '2026-04-10' }),
    ]);
    const { entries, rejected } = rowsToMixedEntries([row], EMIT);
    expect(rejected).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ markerDates: ['2026-03-24', '2026-04-10'] });
  });

  it('a closed single-leg minted position marks open + close on the contract entry', () => {
    const row = posRow('2026-03-24', [minted({ closeDate: '2026-04-10' })]);
    const { entries } = rowsToMixedEntries([row], EMIT);
    expect(entries).toEqual([
      {
        contractId: 'QQQ261016C00710000',
        openDate: '2026-03-24',
        markerDates: ['2026-03-24', '2026-04-10'],
      },
    ]);
  });

  it('an open minted position keeps markerDates = [openDate] — no phantom close', () => {
    const row = posRow('2026-03-24', [
      minted(),
      minted({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
    ]);
    const { entries } = rowsToMixedEntries([row], EMIT);
    expect(entries[0]).toMatchObject({ markerDates: ['2026-03-24'] });
  });

  it('a legs-absent or empty-legs position rejects as missing-leg-data — never throws', () => {
    const empty = posRow('2026-03-24', [] as unknown as [PositionLeg, ...PositionLeg[]]);
    const absent = {
      ...posRow('2026-03-25', [minted()]),
      legs: undefined,
    } as unknown as ContractListPositionRow;
    const { entries, rejected } = rowsToMixedEntries([empty, absent], EMIT);
    expect(entries).toEqual([]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBe('missing-leg-data');
    expect(toPairLines([empty, absent])).toEqual([]);
    expect(rowEmitKey(absent)).toBe(rowEmitKey(empty));
  });

  it('pick-doc rows emit no closeDate markers — lifecycle dates are minted-only', () => {
    const row = posRow('2026-03-24', [
      optLeg(),
      optLeg({ contractId: 'QQQ261016C00720000', side: TradeSide.SHORT, strike: 720 }),
    ]);
    const { entries } = rowsToMixedEntries([row], EMIT);
    expect(entries[0]).toMatchObject({ markerDates: ['2026-03-24'] });
  });
});
