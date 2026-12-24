/**
 * Strategy-instance positions → contract-list session adapter
 * (Thread #1963 / #2046, IMPL-FE §1).
 *
 * The chooser's instance pick carries no `st-options-contract-lists`
 * doc — positions the instance minted in the paper/OSM ledger are the
 * rows. `mintedPositionToRow` maps each `Position` to a
 * `ContractListPositionRow` whose legs are `MintedOptionLeg`s (ledger
 * fields only — the PickDocDay snapshot fields pick-doc legs carry are
 * never fabricated). `positionsToListUi` wraps them in the session's
 * `OptionsContractListUi` shape with `source: 'strategy-instance'` so
 * every downstream surface (validation, picker, emit) can branch
 * honestly instead of inferring from absent pickDocMeta.
 */
import { parseOccContractId } from '@options/common';
import { TradeSide } from '@common';
import type { ManageInstance } from '@manage/instance-contracts';
import type { ContractListPositionRow, MintedOptionLeg } from '@options-replay/contracts';
import type { OptionsContractListUi } from '../backtest/common/options-replay.types';
import type {
  Position,
  PositionLeg as LedgerLeg,
  StrategyPositionsResponse,
} from '../services/options-strategy.types';

/** The ledger stores `side` as plain `string` — narrow it, don't cast:
 *  a bogus value is data loss, not a type assertion. */
const isTradeSide = (s: string): s is TradeSide =>
  s === TradeSide.LONG || s === TradeSide.SHORT;

/** Ledger leg → minted union member. `optionType` derives from the OCC
 *  contractID (authoritative — a stored `type` that disagrees must not
 *  leak, IMPL-FE §1 / #2044 review). Legs with an unparseable
 *  `contractID` or a non-`TradeSide` `side` can't mint — the caller
 *  drops them (a position left legless rejects `missing-leg-data` at
 *  emit rather than fabricating). */
const mintedLeg = (l: LedgerLeg): MintedOptionLeg | null => {
  const occ = l.contractID ? parseOccContractId(l.contractID) : null;
  if (!occ || !isTradeSide(l.side)) return null;
  return {
    kind: 'option',
    minted: true,
    contractId: occ.contractID,
    optionType: occ.optionType,
    side: l.side,
    strike: l.strike,
    expiration: l.expiration,
    openDate: l.openDate,
    ...(l.closeDate ? { closeDate: l.closeDate } : {}),
    ...(l.quantity != null ? { quantity: l.quantity } : {}),
    ...(l.premium != null ? { premium: l.premium } : {}),
    ...(l.outcome ? { outcome: l.outcome } : {}),
  };
};

/** One position → one row. `entryDate` is the position's `openDate`
 *  (the pick-day analog); `positionId` rides for the composite
 *  selection key (#2047); `positionStatus` + `closeDate` (the latest
 *  leg close — the position's close event) drive the picker's status
 *  chip (#2048). A position with no usable legs keeps an empty-legs
 *  row — emit names it `missing-leg-data`, never dropped silently
 *  (IMPL-FE §1). */
export const mintedPositionToRow = (p: Position): ContractListPositionRow => {
  const closed = (p.legs ?? [])
    .map((l) => l.closeDate)
    .filter((d): d is string => d != null)
    .sort()
    .pop();
  return {
    kind: 'position',
    entryDate: p.openDate,
    positionId: p.id,
    positionStatus: p.status,
    ...(closed ? { closeDate: closed } : {}),
    ...(p.netCost != null ? { netCost: p.netCost } : {}),
    ...(p.capitalRequired != null ? { capitalRequired: p.capitalRequired } : {}),
    legs: (p.legs ?? [])
      .map(mintedLeg)
      .filter((l): l is MintedOptionLeg => l != null),
    repeatsPrevious: false,
  };
};

/** Instance + positions response → the session's list-ui shape. No
 *  fabricated `pickDocMeta`/`legMetas` — minted lists carry neither;
 *  the session's source-branched validation and row-derived timeline
 *  handle the absence (#2047). `templateId` is the variant name so the
 *  spread label reads `{openDate} {variant}`; `runId` is the instance
 *  id (the instance is the producing unit — no replay run backs it). */
export const positionsToListUi = (
  instance: ManageInstance,
  res: StrategyPositionsResponse,
): OptionsContractListUi => ({
  listId: instance.id,
  runId: instance.id,
  symbol: instance.symbol,
  templateId: instance.variant.name,
  status: 'success',
  source: 'strategy-instance',
  rows: [...res.openPositions, ...res.closedPositions]
    .map(mintedPositionToRow)
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate)),
  legMetas: [],
  generatedAtIso: instance.createdAt,
});
