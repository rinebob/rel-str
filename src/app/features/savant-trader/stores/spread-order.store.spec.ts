/**
 * SpreadOrderStore (Topic #942 / task #2032) — the two-slot leg list is
 * the convergence point for every input mode. Covers the TEST-FE unit
 * items: editLeg marks the slot manual-sourced, applyResolved
 * overwrites manual edits, param edits invalidate resolved legs.
 */
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { SpreadOrderStore } from './spread-order.store';
import { emptySpreadLegs, OptionLegDraft } from '../utils/spread-leg.util';

function resolvedLeg(over: Partial<OptionLegDraft> = {}): OptionLegDraft {
  return {
    side: 'buy',
    optionType: 'call',
    expiration: '2027-01-15',
    strike: 560,
    positionEffect: 'open',
    contract: { occSymbol: 'QQQ270115C00560000', optionId: 'inst-560c' },
    source: 'resolved',
    ...over,
  };
}

const resolvedPair = () => [
  resolvedLeg(),
  resolvedLeg({
    side: 'sell',
    strike: 580,
    contract: { occSymbol: 'QQQ270115C00580000', optionId: 'inst-580c' },
  }),
];

function createStore() {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), SpreadOrderStore],
  });
  return TestBed.inject(SpreadOrderStore);
}

describe('SpreadOrderStore', () => {
  it('starts with two empty manual to-open slots ordered [long, short]', () => {
    const store = createStore();

    expect(store.legs().map((l) => l.side)).toEqual(['buy', 'sell']);
    expect(store.legs().every((l) => l.contract === null)).toBe(true);
    expect(store.stageable()).toBe(false);
  });

  it('names incomplete picks in structureErrors', () => {
    const store = createStore();

    expect(store.structureErrors()).toContain('Leg 1: pick call or put');
    expect(store.structureErrors()).toContain('Leg 2: pick a strike');
  });

  it('editLeg marks the slot manual-sourced', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());

    store.editLeg(1, { strike: 590 });

    expect(store.legs()[1].source).toBe('manual');
    expect(store.legs()[0].source).toBe('resolved');
  });

  it('editLeg on a contract-identity field drops the resolved contract', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());

    store.editLeg(0, { strike: 555 });

    expect(store.legs()[0].contract).toBeNull();
    expect(store.stageable()).toBe(false);
  });

  it('editLeg on side keeps the resolved contract (side is not contract identity)', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());

    store.editLeg(0, { side: 'sell' });

    expect(store.legs()[0].contract).not.toBeNull();
  });

  it('applyResolved overwrites manual edits and clears stale', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());
    store.setParam({ dte: 45 }); // resolved legs → stale
    expect(store.stale()).toBe(true);
    store.editLeg(0, { strike: 999 }); // manual edit rides on the stale list

    store.applyResolved(resolvedPair(), 1.85);

    expect(store.legs()[0].strike).toBe(560);
    expect(store.legs().every((l) => l.source === 'resolved')).toBe(true);
    expect(store.netDebitEstimate()).toBe(1.85);
    expect(store.stale()).toBe(false);
    expect(store.stageable()).toBe(true);
  });

  it('setParam marks resolved legs stale until re-resolved', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());
    expect(store.stageable()).toBe(true);

    store.setParam({ longDelta: 0.45 });

    expect(store.stale()).toBe(true);
    expect(store.stageable()).toBe(false);
    expect(store.paramInputs()).toEqual({
      type: 'call', dte: 30, longDelta: 0.45, shortDelta: 0.4,
    });
  });

  it('setParam on a manual list does not flag stale', () => {
    const store = createStore();
    store.editLeg(0, { optionType: 'call' });

    store.setParam({ dte: 60 });

    expect(store.stale()).toBe(false);
  });

  it('syncParamInputs mirrors legs into params without flagging stale (#2033 QA)', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());
    expect(store.stale()).toBe(false);

    store.syncParamInputs({ type: 'put', dte: 45 });

    expect(store.paramInputs()).toEqual({
      type: 'put', dte: 45, longDelta: 0.5, shortDelta: 0.4,
    });
    expect(store.stale()).toBe(false);
  });

  it('selectTemplate records the id and invalidates resolved legs', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());

    store.selectTemplate('cds-30-50-40');

    expect(store.templateId()).toBe('cds-30-50-40');
    expect(store.stale()).toBe(true);
  });

  it('applyResolved stamps template provenance when a template round lands', () => {
    const store = createStore();
    store.applyResolved(resolvedPair(), null, 'cds-30-50-40');
    expect(store.templateId()).toBe('cds-30-50-40');
    // ...and clears it when a non-template round lands.
    store.applyResolved(resolvedPair());
    expect(store.templateId()).toBeNull();
  });

  it.each(['setParam', 'editLeg', 'setLegContract', 'swapLegSides'] as const)(
    '%s clears template provenance — a user mutation moves the legs off the pick',
    (mutator) => {
      const store = createStore();
      store.applyResolved(resolvedPair(), null, 'cds-30-50-40');

      if (mutator === 'setParam') store.setParam({ dte: 45 });
      if (mutator === 'editLeg') store.editLeg(0, { strike: 705 });
      if (mutator === 'setLegContract') store.setLegContract(1, null);
      if (mutator === 'swapLegSides') store.swapLegSides();

      expect(store.templateId()).toBeNull();
    },
  );

  it('syncParamInputs does NOT clear provenance — the mirror tracks the landed legs', () => {
    const store = createStore();
    store.applyResolved(resolvedPair(), null, 'cds-30-50-40');

    store.syncParamInputs({ dte: 45 });

    expect(store.templateId()).toBe('cds-30-50-40');
  });

  it('swapLegSides flips both rows', () => {
    const store = createStore();
    store.applyResolved(resolvedPair());

    store.swapLegSides();

    expect(store.legs().map((l) => l.side)).toEqual(['sell', 'buy']);
    // Buy 580 / sell 560 inverts the CDS ordering — the structure
    // error names it, and stageable goes false.
    expect(store.structureErrors()).toContain(
      'Call debit spread: the long strike must be below the short strike',
    );
  });

  it('setLegContract lands resolution without flipping source', () => {
    const store = createStore();
    store.editLeg(0, { optionType: 'call', expiration: '2027-01-15', strike: 560 });

    store.setLegContract(0, { occSymbol: 'QQQ270115C00560000', optionId: 'inst-560c' });

    expect(store.legs()[0].contract).toEqual({
      occSymbol: 'QQQ270115C00560000', optionId: 'inst-560c',
    });
    expect(store.legs()[0].source).toBe('manual');
  });

  it('kind reflects the draft structure', () => {
    const store = createStore();

    expect(store.kind()).toBeNull();
    store.editLeg(0, { optionType: 'put' });
    store.editLeg(1, { optionType: 'put' });
    expect(store.kind()).toBe('pds');
  });
});
