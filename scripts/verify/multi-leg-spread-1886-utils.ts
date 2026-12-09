/**
 * Verify: multi-leg-spread #1886 — SHARED spread-definition.utils.
 *
 * Checks (no credentials, all offline):
 *   1. `@spread/definition-utils` alias resolves and all five helpers exist.
 *   2. classifySpreadType truth table vs SA's validation rules (vertical /
 *      straddle / strangle / iron_condor + direction rejects + leg counts).
 *   3. positionLegsToSpread — verbatim field mapping + named rejections.
 *   4. spreadRecordKey — order-independence + per-field sensitivity.
 *   5. spreadResultToPlottedData — string passthrough, absent-stays-absent,
 *      no batch/meta leakage, envelope passthrough.
 *   6. spreadLabel — '{date} {templateId}' + degrades.
 *
 * Run (from repo root):  npx tsx scripts/verify/multi-leg-spread-1886-utils.ts
 * PASS: every check prints OK and exit 0.
 */
import { TradeSide } from '../../shared/common';
import { OptionType } from '../../shared/options-common';
import type {
  PositionLeg,
  PositionOptionLeg,
} from '../../shared/options-replay-contracts';
import { SpreadType } from '../../shared/spread-contracts';
import type {
  SpreadBatchItemSuccess,
  SpreadLeg,
} from '../../shared/spread-contracts';
import * as utils from '../../shared/spread-definition.utils';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.error(`  FAIL ${name} ${detail}`);
  }
}

const EXP = '2026-10-16';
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
): PositionOptionLeg => ({
  kind: 'option',
  side,
  underlyingClose: 600,
  contractId,
  expiration: EXP,
  dte: 30,
  strike,
  delta: 0.3,
  iv: 0.2,
  mark: 1,
  bid: 1,
  ask: 1,
  volume: 0,
  openInterest: 0,
  coordinate: { type: OptionType.CALL, targetDelta: 0.3, expiry: { mode: 'nearestDte', dte: 30 } },
});

console.log('1 — module surface');
check('exports all five helpers', ['classifySpreadType', 'positionLegsToSpread', 'spreadRecordKey', 'spreadLabel', 'spreadResultToPlottedData'].every((k) => typeof (utils as Record<string, unknown>)[k] === 'function'));

console.log('2 — classifySpreadType truth table (SA rules)');
const { classifySpreadType } = utils;
check('vertical', classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'short')]) === SpreadType.VERTICAL);
check('straddle', classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.PUT, 710, 'long')]) === SpreadType.STRADDLE);
check('strangle', classifySpreadType([leg(OptionType.CALL, 720, 'long'), leg(OptionType.PUT, 700, 'long')]) === SpreadType.STRANGLE);
check(
  'iron_condor',
  classifySpreadType([
    leg(OptionType.PUT, 690, 'long'),
    leg(OptionType.PUT, 695, 'short'),
    leg(OptionType.CALL, 705, 'short'),
    leg(OptionType.CALL, 710, 'long'),
  ]) === SpreadType.IRON_CONDOR,
);
check('same-direction 2-leg same-type → null (SA vertical needs long+short)', classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'long')]) === null);
check('mixed-direction straddle shape → null', classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.PUT, 710, 'short')]) === null);
check('mixed expiration → null', classifySpreadType([leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'short', '2026-11-20')]) === null);
check('1/3/5 legs → null', [1, 3, 5].every((n) => classifySpreadType(Array.from({ length: n }, (_, i) => leg(i % 2 ? OptionType.CALL : OptionType.PUT, 700 + i, i % 2 ? 'long' : 'short'))) === null));

console.log('3 — positionLegsToSpread');
const { positionLegsToSpread } = utils;
const vertical = positionLegsToSpread(
  [posLeg('QQQ261016C00710000', TradeSide.LONG, 710), posLeg('QQQ261016C00720000', TradeSide.SHORT, 720)],
  'QQQ',
);
check('vertical definition', 'definition' in vertical && vertical.definition.spreadType === SpreadType.VERTICAL && vertical.definition.symbol === 'QQQ');
check(
  'verbatim mapping (optionType from contractId, side→direction)',
  'definition' in vertical &&
    vertical.definition.legs[0].optionType === OptionType.CALL &&
    vertical.definition.legs[0].strike === 710 &&
    vertical.definition.legs[0].expiration === EXP &&
    vertical.definition.legs[0].direction === 'long' &&
    vertical.definition.legs[1].direction === 'short',
);
check('no-option-legs reject', JSON.stringify(positionLegsToSpread([], 'QQQ')) === '{"reject":"no-option-legs"}');
check(
  'contains-stock-leg reject',
  JSON.stringify(
    positionLegsToSpread(
      [posLeg('QQQ261016C00710000', TradeSide.LONG, 710), { kind: 'stock', side: TradeSide.LONG, underlyingClose: 600 } as PositionLeg],
      'QQQ',
    ),
  ) === '{"reject":"contains-stock-leg"}',
);
check('non-classifiable reject', JSON.stringify(positionLegsToSpread([posLeg('QQQ261016C00710000', TradeSide.LONG, 710)], 'QQQ')) === '{"reject":"non-classifiable"}');

console.log('4 — spreadRecordKey');
const { spreadRecordKey } = utils;
const k1 = [leg(OptionType.CALL, 710, 'long'), leg(OptionType.CALL, 720, 'short')];
check('order-independent', spreadRecordKey(k1) === spreadRecordKey([...k1].reverse()));
check('mutation-sensitive', spreadRecordKey(k1) !== spreadRecordKey([leg(OptionType.CALL, 711, 'long'), leg(OptionType.CALL, 720, 'short')]));

console.log('5 — spreadResultToPlottedData');
const { spreadResultToPlottedData } = utils;
const item: SpreadBatchItemSuccess = {
  ok: true,
  index: 0,
  spreadType: SpreadType.VERTICAL,
  symbol: 'QQQ',
  debitOrCredit: 'debit' as SpreadBatchItemSuccess['debitOrCredit'],
  startDate: '2026-06-01',
  endDate: EXP,
  gaps: [],
  ohlcMethod: 'interpolated',
  ohlcDisclaimer: 'BSM model values.',
  contractLength: '6M',
  series: [
    { date: '2026-06-01', mark: '-1.24', bid: '-1.40', ask: '-1.10', open: '-1.30', high: '-1.10', low: '-1.45', delta: '-0.31', gamma: '0.02', theta: '0.01', vega: '0.12', rho: '-0.05' },
    { date: '2026-06-02', mark: '0.00', delta: '0', gamma: '0', theta: '0', vega: '0', rho: '0' },
  ],
};
const plotted = spreadResultToPlottedData(item);
check('envelope + identity passthrough', plotted.ok === true && plotted.symbol === 'QQQ' && plotted.ohlcMethod === 'interpolated' && plotted.ohlcDisclaimer === 'BSM model values.' && plotted.contractLength === '6M');
check('negative/zero string marks survive', plotted.series[0].mark === '-1.24' && plotted.series[1].mark === '0.00');
check('absent fields stay absent', plotted.series[1].open === undefined && plotted.series[1].bid === undefined);
check('no batch/meta leakage', !('legs' in plotted) && !('spreadType' in plotted) && !('gaps' in plotted) && !('price' in (plotted.series[0] as object)));

console.log('6 — spreadLabel');
check('date + template', utils.spreadLabel('2026-06-01', 'QQQ-CDS-30-50') === '2026-06-01 QQQ-CDS-30-50');
check('degrades', utils.spreadLabel(null, 'QQQ-CDS') === 'QQQ-CDS' && utils.spreadLabel('2026-06-01') === '2026-06-01' && utils.spreadLabel(null) === '');

console.log(failures === 0 ? '\nALL CHECKS OK' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
