/**
 * Spec for spread-definition.utils — leg→SpreadDefinition mapping,
 * SpreadType classification (mirrors SA's spread-time-series validation
 * table), leg-set record key, interim label, and batch-item →
 * PlottedSeriesResponse normalization.
 *
 * Fixture contract ids use the real OCC shape: {SYMBOL}{YYMMDD}{C|P}{strike×1000
 * padded 8} — e.g. QQQ261016C00710000 = QQQ call, strike 710, exp 2026-10-16.
 */
import { TradeSide } from './common';
import { OptionType } from './options-common';
import type {
  MintedOptionLeg,
  PositionLeg,
  PositionOptionLeg,
  PositionStockLeg,
} from './options-replay-contracts';
import { SpreadType } from './spread-contracts';
import type {
  SpreadBatchItemSuccess,
  SpreadLeg,
} from './spread-contracts';
import type { PlottedSeriesResponse } from './options-contract-contracts';
import {
  classifySpreadType,
  positionLegsToSpread,
  spreadLabel,
  spreadRecordKey,
  spreadResultToPlottedData,
} from './spread-definition.utils';

const EXP = '2026-10-16';
const EXP2 = '2026-11-20';

const leg = (
  optionType: OptionType,
  strike: number,
  direction: 'long' | 'short',
  expiration = EXP,
): SpreadLeg => ({ optionType, strike, expiration, direction });

const posLeg = (
  contractId: string,
  side: TradeSide,
  strike: number,
  type: OptionType,
  expiration = EXP,
): PositionOptionLeg => ({
  kind: 'option',
  side,
  underlyingClose: 600,
  contractId,
  expiration,
  dte: 30,
  strike,
  delta: 0.3,
  iv: 0.2,
  mark: 1,
  bid: 1,
  ask: 1,
  volume: 0,
  openInterest: 0,
  coordinate: { type, targetDelta: 0.3, expiry: { mode: 'nearestDte', dte: 30 } },
});

const stockLeg = (): PositionStockLeg => ({
  kind: 'stock',
  side: TradeSide.LONG,
  underlyingClose: 600,
});

/** Minted (ledger) option leg — snapshot-free strategy-instance shape
 *  (task #2044). `optionType` is carried verbatim; emit helpers read only
 *  the fields every option leg shares. */
const mintedLeg = (
  contractId: string,
  side: TradeSide,
  strike: number,
  type: OptionType,
  expiration = EXP,
): MintedOptionLeg => ({
  kind: 'option',
  minted: true,
  contractId,
  optionType: type,
  side,
  strike,
  expiration,
  openDate: '2026-03-24',
});

describe('classifySpreadType — SA validation truth table', () => {
  it('vertical — 2 legs, same type+exp, different strikes, one long + one short', () => {
    const legs = [leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'short')];
    expect(classifySpreadType(legs)).toBe(SpreadType.VERTICAL);
  });

  it('vertical — order-independent and works for puts', () => {
    const legs = [leg(OptionType.PUT, 690, 'short'), leg(OptionType.PUT, 695, 'long')];
    expect(classifySpreadType(legs)).toBe(SpreadType.VERTICAL);
  });

  it('straddle — call+put, same strike+exp, same direction (long or short)', () => {
    const longLegs = [leg(OptionType.CALL, 710, 'long'), leg(OptionType.PUT, 710, 'long')];
    const shortLegs = [leg(OptionType.PUT, 710, 'short'), leg(OptionType.CALL, 710, 'short')];
    expect(classifySpreadType(longLegs)).toBe(SpreadType.STRADDLE);
    expect(classifySpreadType(shortLegs)).toBe(SpreadType.STRADDLE);
  });

  it('strangle — call+put, different strikes, same exp+direction', () => {
    const legs = [leg(OptionType.PUT, 700, 'long'), leg(OptionType.CALL, 720, 'long')];
    expect(classifySpreadType(legs)).toBe(SpreadType.STRANGLE);
  });

  it('iron_condor — 4 legs, same exp, 2 calls + 2 puts, 2 long + 2 short, all strikes distinct', () => {
    const legs = [
      leg(OptionType.PUT, 690, 'long'),
      leg(OptionType.PUT, 695, 'short'),
      leg(OptionType.CALL, 705, 'short'),
      leg(OptionType.CALL, 710, 'long'),
    ];
    expect(classifySpreadType(legs)).toBe(SpreadType.IRON_CONDOR);
  });

  it('rejects — vertical shape with same-direction legs is not a SA vertical', () => {
    const legs = [leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'long')];
    expect(classifySpreadType(legs)).toBeNull();
  });

  it('rejects — straddle/strangle legs with mismatched directions', () => {
    expect(
      classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.PUT, 710, 'short')]),
    ).toBeNull();
    expect(
      classifySpreadType([leg(OptionType.CALL, 720, 'long'), leg(OptionType.PUT, 700, 'short')]),
    ).toBeNull();
  });

  it('rejects — mixed expirations', () => {
    expect(
      classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'short', EXP2)]),
    ).toBeNull();
    expect(
      classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.PUT, 710, 'long', EXP2)]),
    ).toBeNull();
  });

  it('rejects — wrong leg counts (0, 1, 3, 5+)', () => {
    expect(classifySpreadType([])).toBeNull();
    expect(classifySpreadType([leg(OptionType.CALL, 710, 'long')])).toBeNull();
    expect(
      classifySpreadType([
        leg(OptionType.CALL, 710, 'long'),
        leg(OptionType.CALL, 720, 'short'),
        leg(OptionType.CALL, 730, 'short'),
      ]),
    ).toBeNull();
    expect(
      classifySpreadType([
        leg(OptionType.PUT, 690, 'long'),
        leg(OptionType.PUT, 695, 'short'),
        leg(OptionType.CALL, 705, 'short'),
        leg(OptionType.CALL, 710, 'long'),
        leg(OptionType.CALL, 715, 'long'),
      ]),
    ).toBeNull();
  });

  it('rejects — iron condor with repeated strike or lopsided directions', () => {
    const repeat = [
      leg(OptionType.PUT, 690, 'long'),
      leg(OptionType.PUT, 695, 'short'),
      leg(OptionType.CALL, 695, 'short'),
      leg(OptionType.CALL, 710, 'long'),
    ];
    expect(classifySpreadType(repeat)).toBeNull();
    const lopsided = [
      leg(OptionType.PUT, 690, 'long'),
      leg(OptionType.PUT, 695, 'short'),
      leg(OptionType.CALL, 705, 'long'),
      leg(OptionType.CALL, 710, 'long'),
    ];
    expect(classifySpreadType(lopsided)).toBeNull();
  });

  it('rejects — duplicate identical legs', () => {
    expect(classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 710, 'long')])).toBeNull();
  });
});

describe('positionLegsToSpread', () => {
  it('maps option legs verbatim — optionType from contractId, strike/expiration from the row, side→direction', () => {
    const legs: PositionLeg[] = [
      posLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      posLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    const r = positionLegsToSpread(legs, 'QQQ');
    expect('definition' in r && r.definition).toEqual({
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      legs: [
        { optionType: OptionType.CALL, strike: 710, expiration: EXP, direction: 'long' },
        { optionType: OptionType.CALL, strike: 720, expiration: EXP, direction: 'short' },
      ],
    });
  });

  it('rejects an empty set and a stock-only set with no-option-legs', () => {
    expect(positionLegsToSpread([], 'QQQ')).toEqual({ reject: 'no-option-legs' });
    expect(positionLegsToSpread([stockLeg()], 'QQQ')).toEqual({ reject: 'no-option-legs' });
  });

  it('rejects a mixed set containing a stock leg with contains-stock-leg', () => {
    const legs: PositionLeg[] = [
      posLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      stockLeg(),
    ];
    expect(positionLegsToSpread(legs, 'QQQ')).toEqual({ reject: 'contains-stock-leg' });
  });

  it('rejects an unclassifiable option-leg set with non-classifiable', () => {
    const legs: PositionLeg[] = [
      posLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      posLeg('QQQ261016C00720000', TradeSide.LONG, 720, OptionType.CALL),
      posLeg('QQQ261016C00730000', TradeSide.SHORT, 730, OptionType.CALL),
    ];
    expect(positionLegsToSpread(legs, 'QQQ')).toEqual({ reject: 'non-classifiable' });
  });

  it('rejects a leg whose contractId does not parse', () => {
    const legs: PositionLeg[] = [
      posLeg('NOT-A-REAL-OCC-ID', TradeSide.LONG, 710, OptionType.CALL),
      posLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    expect(positionLegsToSpread(legs, 'QQQ')).toEqual({ reject: 'non-classifiable' });
  });

  it('propagates optional date fields into the definition', () => {
    const legs: PositionLeg[] = [
      posLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      posLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    const r = positionLegsToSpread(legs, 'QQQ', {
      entryDate: '2026-06-01',
      startDate: '2026-06-01',
      endDate: '2026-10-16',
    });
    expect('definition' in r && r.definition.entryDate).toBe('2026-06-01');
    expect('definition' in r && r.definition.startDate).toBe('2026-06-01');
    expect('definition' in r && r.definition.endDate).toBe('2026-10-16');
  });
});

describe('positionLegsToSpread — minted option legs (task #2044)', () => {
  it('classifies a minted vertical identically to the equivalent pick-doc legs', () => {
    const minted: PositionLeg[] = [
      mintedLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      mintedLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    const pickDoc: PositionLeg[] = [
      posLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      posLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    expect(positionLegsToSpread(minted, 'QQQ')).toEqual(positionLegsToSpread(pickDoc, 'QQQ'));
    const r = positionLegsToSpread(minted, 'QQQ');
    expect('definition' in r && r.definition.spreadType).toBe(SpreadType.VERTICAL);
  });

  it('a single minted leg rejects non-classifiable — same as a pick-doc leg', () => {
    const r = positionLegsToSpread(
      [mintedLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL)],
      'QQQ',
    );
    expect(r).toEqual({ reject: 'non-classifiable' });
  });

  it('rejects a minted leg whose contractId does not parse', () => {
    const legs: PositionLeg[] = [
      mintedLeg('NOT-A-REAL-OCC-ID', TradeSide.LONG, 710, OptionType.CALL),
      mintedLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    expect(positionLegsToSpread(legs, 'QQQ')).toEqual({ reject: 'non-classifiable' });
  });

  it('mixed minted + pick-doc option legs classify — the emit filter admits both', () => {
    const legs: PositionLeg[] = [
      mintedLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      posLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    const r = positionLegsToSpread(legs, 'QQQ');
    expect('definition' in r && r.definition.legs).toEqual([
      { optionType: OptionType.CALL, strike: 710, expiration: EXP, direction: 'long' },
      { optionType: OptionType.CALL, strike: 720, expiration: EXP, direction: 'short' },
    ]);
  });

  it('quantity>1 on a minted leg does not break classification — emission is per-unit', () => {
    const legs: PositionLeg[] = [
      mintedLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      { ...mintedLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL), quantity: 3 },
    ];
    const r = positionLegsToSpread(legs, 'QQQ');
    expect('definition' in r && r.definition.spreadType).toBe(SpreadType.VERTICAL);
  });

  it('dates propagate onto minted-leg definitions — openDate anchors the series', () => {
    const legs: PositionLeg[] = [
      mintedLeg('QQQ261016C00710000', TradeSide.LONG, 710, OptionType.CALL),
      mintedLeg('QQQ261016C00720000', TradeSide.SHORT, 720, OptionType.CALL),
    ];
    const r = positionLegsToSpread(legs, 'QQQ', { entryDate: '2026-03-24', startDate: '2026-03-24' });
    expect('definition' in r && r.definition.startDate).toBe('2026-03-24');
  });
});

describe('spreadRecordKey', () => {
  const a = [leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'short')];

  it('is order-independent and stable across calls', () => {
    const reversed = [...a].reverse();
    expect(spreadRecordKey(a)).toBe(spreadRecordKey(reversed));
    expect(spreadRecordKey(a)).toBe(spreadRecordKey(a));
  });

  it('changes on any leg field change — side, strike, expiration, type', () => {
    const key = spreadRecordKey(a);
    expect(spreadRecordKey([leg(OptionType.CALL, 710, 'short'), leg(OptionType.CALL, 720, 'short')])).not.toBe(key);
    expect(spreadRecordKey([leg(OptionType.CALL, 711, 'long'), leg(OptionType.CALL, 720, 'short')])).not.toBe(key);
    expect(spreadRecordKey([leg(OptionType.CALL, 710, 'long', EXP2), leg(OptionType.CALL, 720, 'short')])).not.toBe(key);
    expect(spreadRecordKey([leg(OptionType.PUT, 710, 'long'), leg(OptionType.CALL, 720, 'short')])).not.toBe(key);
  });

  it('is deterministic for the empty set', () => {
    expect(spreadRecordKey([])).toBe(spreadRecordKey([]));
  });
});

describe('spreadLabel', () => {
  it("produces '{openDate} {templateId}'", () => {
    expect(spreadLabel('2026-06-01', 'QQQ-CDS-30-50')).toBe('2026-06-01 QQQ-CDS-30-50');
  });

  it('degrades sanely on missing parts', () => {
    expect(spreadLabel(null, 'QQQ-CDS')).toBe('QQQ-CDS');
    expect(spreadLabel('2026-06-01')).toBe('2026-06-01');
    expect(spreadLabel(null)).toBe('');
  });
});

describe('spreadResultToPlottedData', () => {
  const item: SpreadBatchItemSuccess = {
    ok: true,
    index: 0,
    spreadType: SpreadType.VERTICAL,
    symbol: 'QQQ',
    debitOrCredit: 'debit' as SpreadBatchItemSuccess['debitOrCredit'],
    startDate: '2026-06-01',
    endDate: '2026-10-16',
    gaps: ['2026-06-15'],
    ohlcMethod: 'interpolated',
    ohlcDisclaimer: 'OHLC values are BSM-interpolated model values.',
    contractLength: '6M',
    series: [
      {
        date: '2026-06-01',
        mark: '-1.24',
        bid: '-1.40',
        ask: '-1.10',
        open: '-1.30',
        high: '-1.10',
        low: '-1.45',
        delta: '-0.31',
        gamma: '0.02',
        theta: '0.01',
        vega: '0.12',
        rho: '-0.05',
      },
      { date: '2026-06-02', mark: '0.00', delta: '0', gamma: '0', theta: '0', vega: '0', rho: '0' },
    ],
  };

  it('normalizes to PlottedSeriesResponse with envelope passthrough', () => {
    const out: PlottedSeriesResponse = spreadResultToPlottedData(item);
    expect(out.ok).toBe(true);
    expect(out.symbol).toBe('QQQ');
    expect(out.startDate).toBe('2026-06-01');
    expect(out.endDate).toBe('2026-10-16');
    expect(out.ohlcMethod).toBe('interpolated');
    expect(out.ohlcDisclaimer).toBe('OHLC values are BSM-interpolated model values.');
    expect(out.contractLength).toBe('6M');
    expect(out.series).toHaveLength(2);
  });

  it('passes string marks/OHLC/bid-ask through verbatim — negatives and zeros survive', () => {
    const out = spreadResultToPlottedData(item);
    const [d1, d2] = out.series;
    expect(d1.mark).toBe('-1.24');
    expect(d1.open).toBe('-1.30');
    expect(d1.high).toBe('-1.10');
    expect(d1.low).toBe('-1.45');
    expect(d1.bid).toBe('-1.40');
    expect(d1.ask).toBe('-1.10');
    expect(d1.delta).toBe('-0.31');
    expect(d1.rho).toBe('-0.05');
    expect(d2.mark).toBe('0.00');
  });

  it('leaves OHLC/bid/ask absent on rows where SA omitted them (never zeroed)', () => {
    const out = spreadResultToPlottedData(item);
    const d2 = out.series[1];
    expect(d2.open).toBeUndefined();
    expect(d2.high).toBeUndefined();
    expect(d2.low).toBeUndefined();
    expect(d2.bid).toBeUndefined();
    expect(d2.ask).toBeUndefined();
  });

  it('does not leak batch/meta fields — no legs/gaps/spreadType/debitOrCredit/index on rows or result', () => {
    const out = spreadResultToPlottedData(item) as unknown as Record<string, unknown>;
    for (const k of ['spreadType', 'debitOrCredit', 'legs', 'gaps', 'index', 'price']) {
      expect(out).not.toHaveProperty(k);
    }
    for (const row of out.series as unknown as Record<string, unknown>[]) {
      for (const k of ['legs', 'gaps', 'spreadType', 'debitOrCredit', 'price', 'iv', 'volume', 'openInterest']) {
        expect(row).not.toHaveProperty(k);
      }
    }
  });

  it('a real PartnerHistoricalOptionsContractV2Response still assigns to PlottedSeriesResponse', () => {
    const contractShaped: PlottedSeriesResponse = {
      ok: true,
      symbol: 'QQQ',
      series: [{ date: '2026-06-01', mark: '1.25' }],
      startDate: '2026-06-01',
      endDate: '2026-10-16',
    };
    expect(contractShaped.series[0].mark).toBe('1.25');
  });
});
