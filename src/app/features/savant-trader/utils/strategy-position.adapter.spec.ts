/**
 * Strategy-instance → contract-list session adapter specs (#2046).
 *
 * `mintedPositionToRow` maps a ledger `Position` to a
 * `ContractListPositionRow` carrying `MintedOptionLeg`s — optionType
 * parse-derived from the OCC contractID (authoritative), the rest of
 * the ledger fields verbatim. `positionsToListUi` wraps instance +
 * positions into the session's `OptionsContractListUi` shape with
 * `source: 'strategy-instance'` and no fabricated pick metadata.
 */
import { isMintedOptionLeg } from '@options-replay/contracts';
import { OptionType } from '@options/common';
import { TradeSide } from '@common';
import type { ManageInstance } from '@manage/instance-contracts';
import {
  OptionsPositionStatus,
  type Position,
  type PositionLeg as LedgerLeg,
  type StrategyPositionsResponse,
} from '../services/options-strategy.types';
import { mintedPositionToRow, positionsToListUi } from './strategy-position.adapter';

const leg = (over: Partial<LedgerLeg> = {}): LedgerLeg => ({
  id: 'CALL-560.00-2027-01-15',
  type: 'CALL',
  side: 'long',
  strike: 560,
  expiration: '2027-01-15',
  openDate: '2026-03-24',
  contractID: 'QQQ270115C00560000',
  premium: 12.5,
  ...over,
});

const position = (over: Partial<Position> = {}): Position => ({
  id: 'pos-1',
  instanceId: 'QQQ-CDS-30-50-40-ALL',
  symbol: 'QQQ',
  status: OptionsPositionStatus.OPEN,
  premiumCollected: 250,
  capitalRequired: 5000,
  openDate: '2026-03-24',
  currentValue: 0,
  currentValueAsOf: '2026-06-16',
  unrealizedPnl: 0,
  legs: [leg()],
  ...over,
});

const instance = (over: Partial<ManageInstance> = {}): ManageInstance =>
  ({
    id: 'QQQ-CDS-30-50-40-ALL',
    variantRef: 'v-cds',
    variant: { name: 'CDS 30/50 40DTE' },
    symbol: 'QQQ',
    runState: 'ACTIVE',
    userId: 'u1',
    createdAt: '2026-06-16T10:00:00Z',
    updatedAt: '2026-06-16T10:00:00Z',
    ...over,
  }) as ManageInstance;

describe('mintedPositionToRow', () => {
  it('maps entryDate/positionId/repeatsPrevious and mints ledger legs', () => {
    const row = mintedPositionToRow(position());
    expect(row.kind).toBe('position');
    expect(row.entryDate).toBe('2026-03-24');
    expect(row.positionId).toBe('pos-1');
    expect(row.repeatsPrevious).toBe(false);
    expect(row.legs).toHaveLength(1);
    const l = row.legs[0];
    expect(isMintedOptionLeg(l)).toBe(true);
    if (isMintedOptionLeg(l)) {
      expect(l).toMatchObject({
        contractId: 'QQQ270115C00560000',
        optionType: OptionType.CALL,
        side: TradeSide.LONG,
        strike: 560,
        expiration: '2027-01-15',
        openDate: '2026-03-24',
        premium: 12.5,
      });
    }
  });

  it('derives optionType from the OCC contractID — a disagreeing stored type cannot leak', () => {
    const row = mintedPositionToRow(
      position({ legs: [leg({ type: 'PUT', contractID: 'QQQ270115C00560000' })] }),
    );
    const l = row.legs[0];
    expect(isMintedOptionLeg(l) && l.optionType).toBe(OptionType.CALL);
  });

  it('carries closeDate/quantity/outcome only when the ledger has them', () => {
    const bare = mintedPositionToRow(position()).legs[0];
    if (isMintedOptionLeg(bare)) {
      expect(bare.closeDate).toBeUndefined();
      expect(bare.quantity).toBeUndefined();
      expect(bare.outcome).toBeUndefined();
    }
    const closed = mintedPositionToRow(
      position({
        legs: [leg({ closeDate: '2026-04-10', quantity: 3, outcome: 'EXPIRED_WORTHLESS' })],
      }),
    ).legs[0];
    if (isMintedOptionLeg(closed)) {
      expect(closed).toMatchObject({
        closeDate: '2026-04-10',
        quantity: 3,
        outcome: 'EXPIRED_WORTHLESS',
      });
    }
  });

  it('drops legs with no parseable contractID — never mints a bogus contract', () => {
    const row = mintedPositionToRow(
      position({
        legs: [leg({ contractID: undefined }), leg({ contractID: 'not-an-occ-id' })],
      }),
    );
    expect(row.legs).toHaveLength(0);
  });

  it('drops legs whose stored side is not a TradeSide — gated, not cast', () => {
    const row = mintedPositionToRow(
      position({ legs: [leg({ side: 'LONG' }), leg({ side: 'buy' })] }),
    );
    expect(row.legs).toHaveLength(0);
  });

  it('a legs-absent position still rows — emit names it missing-leg-data, never dropped', () => {
    const row = mintedPositionToRow(position({ legs: undefined }));
    expect(row.kind).toBe('position');
    expect(row.legs).toHaveLength(0);
  });

  it('mints positionStatus + the latest leg closeDate onto the row (#2048)', () => {
    const row = mintedPositionToRow(
      position({
        status: OptionsPositionStatus.CLOSED,
        legs: [
          leg({ closeDate: '2026-04-08' }),
          leg({ id: 'PUT-540.00-2027-01-15', contractID: 'QQQ270115P00540000', closeDate: '2026-04-10' }),
        ],
      }),
    );
    expect(row.positionStatus).toBe('CLOSED');
    expect(row.closeDate).toBe('2026-04-10');
  });

  it('open positions mint status with no closeDate — the chip reads honestly (#2048)', () => {
    const row = mintedPositionToRow(position());
    expect(row.positionStatus).toBe('OPEN');
    expect(row.closeDate).toBeUndefined();
  });

  it('mints netCost only when the ledger carries it — signed dollars at open (#2048 QA)', () => {
    expect(mintedPositionToRow(position({ netCost: 180 })).netCost).toBe(180);
    expect(mintedPositionToRow(position({ netCost: -45.5 })).netCost).toBe(-45.5);
    expect(mintedPositionToRow(position({ netCost: undefined })).netCost).toBeUndefined();
  });

  it('mints capitalRequired only when the ledger carries it — reserved margin/collateral (#2048 QA)', () => {
    expect(mintedPositionToRow(position()).capitalRequired).toBe(5000);
    expect(mintedPositionToRow(position({ capitalRequired: 0 })).capitalRequired).toBe(0);
    expect(mintedPositionToRow(position({ capitalRequired: undefined })).capitalRequired).toBeUndefined();
  });
});

describe('positionsToListUi', () => {
  const res = (open: Position[] = [], closed: Position[] = []): StrategyPositionsResponse => ({
    openPositions: open,
    closedPositions: closed,
  });

  it('synthesizes the session list shape with source=strategy-instance', () => {
    const ui = positionsToListUi(instance(), res([position()]));
    expect(ui).toMatchObject({
      listId: 'QQQ-CDS-30-50-40-ALL',
      runId: 'QQQ-CDS-30-50-40-ALL',
      symbol: 'QQQ',
      templateId: 'CDS 30/50 40DTE',
      status: 'success',
      source: 'strategy-instance',
      generatedAtIso: '2026-06-16T10:00:00Z',
    });
    expect(ui.legMetas).toEqual([]);
    expect(ui.pickDocMeta).toBeUndefined();
  });

  it('merges open + closed positions sorted openDate asc', () => {
    const ui = positionsToListUi(
      instance(),
      res(
        [position({ id: 'p3', openDate: '2026-05-01' })],
        [
          position({ id: 'p1', openDate: '2026-03-24', status: OptionsPositionStatus.CLOSED }),
          position({ id: 'p2', openDate: '2026-04-10', status: OptionsPositionStatus.CLOSED }),
        ],
      ),
    );
    expect(ui.rows.map((r) => (r.kind === 'position' ? r.positionId : '?'))).toEqual([
      'p1',
      'p2',
      'p3',
    ]);
  });
});
