/**
 * Spread leg model + structure validation (Topic #942 / task #2032) —
 * the editable two-slot leg list every spread input mode converges on
 * (manual rows, param builder, templates). Pure functions; contract
 * resolution lives in the pane component, staging in
 * spread-ticket-staging.util.
 */
import type { OptionContractRef } from './option-ticket-staging.util';
import {
  PICK_GRID_DELTA_BAND,
  PICK_GRID_DELTA_STEP,
  PICK_GRID_DTES,
} from '@options-replay/contracts';
import type { ManageVariant } from '@manage/variant-contracts';

/** Param-picker menus — the selects only offer on-grid cells (the
 *  orchestrator's coordinate vocabulary); legs→params sync snaps
 *  actual leg values onto these (#2033 QA). */
export const PARAM_DTE_OPTIONS = PICK_GRID_DTES;
export const PARAM_DELTA_OPTIONS: number[] = (() => {
  const [lo, hi] = PICK_GRID_DELTA_BAND;
  const out: number[] = [];
  for (let d = lo; d <= hi; d += PICK_GRID_DELTA_STEP) out.push(d / 100);
  return out;
})();

/** Nearest offered value — an actual leg value (days-to-exp, observed
 *  delta) snaps onto the grid menu so the params UI can mirror the
 *  legs without inventing off-grid inputs. */
export function snapToOptions(value: number, options: readonly number[]): number {
  let best = options[0];
  for (const o of options) {
    if (Math.abs(o - value) < Math.abs(best - value)) best = o;
  }
  return best;
}

/** The two vertical-debit structures v1 supports — credit spreads and
 *  non-vertical structures are out of scope (IMPL-FE). */
export type SpreadKind = 'cds' | 'pds';

/** Variant ids of the stageable families — kept in ONE place so the
 *  template list filter and any service-side check share it
 *  (task #2034: SpreadKind naming is the same 'cds'|'pds' vocabulary). */
export const STAGEABLE_TEMPLATE_IDS: ReadonlySet<string> = new Set<SpreadKind>([
  'cds',
  'pds',
]);

/** A variant the spread pane can land as a resolved pair — stageable
 *  family + exactly two option legs (mixed-stock combos are out of
 *  scope, F3). Distinct from `SpreadOrderStore.stageable` (the
 *  spread-ready-to-stage gate). */
export function isStageableSpreadVariant(variant: ManageVariant): boolean {
  return (
    STAGEABLE_TEMPLATE_IDS.has(variant.templateId) &&
    variant.legs.length === 2 &&
    variant.legs.every((l) => l.kind === 'option')
  );
}

/** One editable leg-list row. The picks (side/type/expiration/strike)
 *  resolve to `contract` through the same contract-pick plumbing the
 *  single-leg ticket uses (#961); `source` records the last writer —
 *  param/template resolution vs a manual row edit. */
export interface OptionLegDraft {
  side: 'buy' | 'sell';
  optionType: 'call' | 'put' | null;
  /** YYYY-MM-DD. */
  expiration: string | null;
  strike: number | null;
  /** v1 spreads are always to-open; carried so the both-open rule is a
   *  real check rather than a structural tautology. */
  positionEffect: 'open' | 'close';
  /** Resolved ordering identity — null until contract resolution lands. */
  contract: OptionContractRef | null;
  /** 'resolved' = filled by param/template resolution; 'manual' = the
   *  trader edited the row (TEST-FE: editLeg marks the slot). */
  source: 'manual' | 'resolved';
}

export function emptyLegDraft(side: 'buy' | 'sell'): OptionLegDraft {
  return {
    side,
    optionType: null,
    expiration: null,
    strike: null,
    positionEffect: 'open',
    contract: null,
    source: 'manual',
  };
}

/** Fresh two-slot list — order is [long, short] always (IMPL decision:
 *  resolution fills both slots; the trader edits either). */
export function emptySpreadLegs(): OptionLegDraft[] {
  return [emptyLegDraft('buy'), emptyLegDraft('sell')];
}

/** The structure a legal two-leg draft implies — same option type +
 *  opposite sides; anything else (or incomplete picks) is null. */
export function spreadKind(legs: OptionLegDraft[]): SpreadKind | null {
  if (legs.length !== 2) return null;
  const [a, b] = legs;
  if (!a.optionType || a.optionType !== b.optionType) return null;
  if (a.side === b.side) return null;
  return a.optionType === 'call' ? 'cds' : 'pds';
}

/** The buy-side leg (the "long" in leg-in vocabulary). Null when the
 *  sides aren't opposed — callers check spreadStructureErrors first. */
export function longLeg(legs: OptionLegDraft[]): OptionLegDraft | null {
  return legs.find((l) => l.side === 'buy') ?? null;
}

/** The sell-side leg (the "short" in leg-in vocabulary). */
export function shortLeg(legs: OptionLegDraft[]): OptionLegDraft | null {
  return legs.find((l) => l.side === 'sell') ?? null;
}

/**
 * Stage-time structure validation — every rule produces a named,
 * human-readable message (AC: each violation surfaces its own reason).
 * An empty result means the shape is stageable; contract resolution
 * (`contract != null`) is checked separately by the store's `stageable`
 * so incomplete picks and unresolved contracts report differently.
 */
export function spreadStructureErrors(legs: OptionLegDraft[]): string[] {
  if (legs.length !== 2) {
    return ['A spread order needs exactly two legs'];
  }
  const errors: string[] = [];
  const [a, b] = legs;
  legs.forEach((leg, i) => {
    const label = `Leg ${i + 1}`;
    if (!leg.optionType) errors.push(`${label}: pick call or put`);
    if (!leg.expiration) errors.push(`${label}: pick an expiration`);
    if (leg.strike == null) errors.push(`${label}: pick a strike`);
    if (leg.positionEffect !== 'open') {
      errors.push(`${label}: spread legs must be to-open`);
    }
  });
  if (a.optionType && b.optionType && a.optionType !== b.optionType) {
    errors.push('Both legs must be the same option type (call or put)');
  }
  if (a.expiration && b.expiration && a.expiration !== b.expiration) {
    errors.push('Both legs must share the same expiration');
  }
  if (a.side === b.side) {
    errors.push('The legs must be opposite sides — one buy, one sell');
  }
  // Strike ordering is only meaningful once the structure is otherwise
  // coherent — don't warn about CDS ordering on a same-side draft.
  const kind = spreadKind(legs);
  const long = longLeg(legs);
  const short = shortLeg(legs);
  if (kind && long?.strike != null && short?.strike != null) {
    if (kind === 'cds' && !(long.strike < short.strike)) {
      errors.push('Call debit spread: the long strike must be below the short strike');
    }
    if (kind === 'pds' && !(long.strike > short.strike)) {
      errors.push('Put debit spread: the long strike must be above the short strike');
    }
  }
  return errors;
}
