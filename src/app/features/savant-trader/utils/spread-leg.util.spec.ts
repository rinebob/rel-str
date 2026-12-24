/**
 * Spread leg structure validation (Topic #942 / task #2032) — every rule
 * produces a named message; the CDS/PDS strike-ordering checks only run
 * once the draft is structurally a spread.
 */
import {
  emptyLegDraft,
  emptySpreadLegs,
  OptionLegDraft,
  PARAM_DELTA_OPTIONS,
  PARAM_DTE_OPTIONS,
  snapToOptions,
  spreadKind,
  spreadStructureErrors,
} from './spread-leg.util';

function leg(over: Partial<OptionLegDraft> = {}): OptionLegDraft {
  return {
    side: 'buy',
    optionType: 'call',
    expiration: '2026-03-20',
    strike: 500,
    positionEffect: 'open',
    contract: null,
    source: 'manual',
    ...over,
  };
}

describe('emptySpreadLegs', () => {
  it('mints two to-open slots ordered [long, short]', () => {
    const legs = emptySpreadLegs();

    expect(legs).toHaveLength(2);
    expect(legs.map((l) => l.side)).toEqual(['buy', 'sell']);
    expect(legs.every((l) => l.positionEffect === 'open')).toBe(true);
  });
});

describe('spreadKind', () => {
  it('is cds for an opposed call pair', () => {
    expect(spreadKind([leg(), leg({ side: 'sell' })])).toBe('cds');
  });

  it('is pds for an opposed put pair', () => {
    expect(
      spreadKind([
        leg({ optionType: 'put' }),
        leg({ optionType: 'put', side: 'sell' }),
      ]),
    ).toBe('pds');
  });

  it('is null on same-side legs', () => {
    expect(spreadKind([leg(), leg({ strike: 510 })])).toBeNull();
  });

  it('is null on mixed types', () => {
    expect(
      spreadKind([leg(), leg({ side: 'sell', optionType: 'put' })]),
    ).toBeNull();
  });
});

describe('spreadStructureErrors', () => {
  const pair = (over1: Partial<OptionLegDraft> = {}, over2: Partial<OptionLegDraft> = {}) => [
    leg(over1),
    leg({ side: 'sell', strike: 520, ...over2 }),
  ];

  it('passes a valid call debit spread', () => {
    expect(spreadStructureErrors(pair())).toEqual([]);
  });

  it('names the wrong leg count', () => {
    expect(spreadStructureErrors([leg()])).toEqual([
      'A spread order needs exactly two legs',
    ]);
  });

  it('names each missing pick per leg', () => {
    const errors = spreadStructureErrors([
      emptyLegDraft('buy'),
      emptyLegDraft('sell'),
    ]);

    expect(errors).toContain('Leg 1: pick call or put');
    expect(errors).toContain('Leg 1: pick an expiration');
    expect(errors).toContain('Leg 1: pick a strike');
    expect(errors).toContain('Leg 2: pick call or put');
  });

  it('names the to-open rule', () => {
    const errors = spreadStructureErrors(
      pair({ positionEffect: 'close' }),
    );

    expect(errors).toContain('Leg 1: spread legs must be to-open');
  });

  it('names mixed option types', () => {
    const errors = spreadStructureErrors(pair({}, { optionType: 'put' }));

    expect(errors).toContain('Both legs must be the same option type (call or put)');
  });

  it('names mismatched expirations', () => {
    const errors = spreadStructureErrors(pair({}, { expiration: '2026-04-17' }));

    expect(errors).toContain('Both legs must share the same expiration');
  });

  it('names same-side legs', () => {
    const errors = spreadStructureErrors([leg(), leg({ strike: 520 })]);

    expect(errors).toContain('The legs must be opposite sides — one buy, one sell');
  });

  it('names inverted CDS strikes', () => {
    // Long strike above short — a call CREDIT spread shape.
    const errors = spreadStructureErrors(
      pair({ strike: 520 }, { strike: 500 }),
    );

    expect(errors).toContain(
      'Call debit spread: the long strike must be below the short strike',
    );
  });

  it('names inverted PDS strikes', () => {
    // Put debit spread wants long strike ABOVE short — 500 < 520 inverts it.
    const errors = spreadStructureErrors(
      pair({ optionType: 'put', strike: 500 }, { optionType: 'put', strike: 520 }),
    );

    expect(errors).toContain(
      'Put debit spread: the long strike must be above the short strike',
    );
  });

  it('passes a valid put debit spread', () => {
    expect(
      spreadStructureErrors(
        pair({ optionType: 'put', strike: 520 }, { optionType: 'put', strike: 500 }),
      ),
    ).toEqual([]);
  });

  it('skips strike-ordering checks on an incoherent draft', () => {
    // Same side — the only error is the side rule; a CDS ordering
    // complaint on a same-side pair would be noise.
    const errors = spreadStructureErrors([leg({ strike: 500 }), leg({ strike: 520 })]);

    expect(errors).toEqual([
      'The legs must be opposite sides — one buy, one sell',
    ]);
  });
});

describe('snapToOptions', () => {
  it('snaps an actual value onto the nearest offered grid cell (#2033 QA)', () => {
    expect(snapToOptions(388, PARAM_DTE_OPTIONS)).toBe(365);
    expect(snapToOptions(28, PARAM_DTE_OPTIONS)).toBe(30);
    expect(snapToOptions(0.52, PARAM_DELTA_OPTIONS)).toBe(0.5);
    expect(snapToOptions(0.53, PARAM_DELTA_OPTIONS)).toBe(0.55);
  });

  it('clamps to the grid edges instead of overshooting', () => {
    expect(snapToOptions(2, PARAM_DTE_OPTIONS)).toBe(7);
    expect(snapToOptions(999, PARAM_DTE_OPTIONS)).toBe(365);
    expect(snapToOptions(0.01, PARAM_DELTA_OPTIONS)).toBe(0.05);
    expect(snapToOptions(0.99, PARAM_DELTA_OPTIONS)).toBe(0.95);
  });
});
