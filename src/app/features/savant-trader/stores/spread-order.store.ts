/**
 * SpreadOrderStore — feature-state owner for spread construction on the
 * Option tab (Topic #942 / task #2032, IMPL-FE §1). The editable two-slot
 * leg list is the single convergence point: manual rows, the param
 * builder (F2), and templates (F3) all write into it, and staging reads
 * only from it.
 *
 * Component-scoped — the spread pane provides one store per dialog
 * mount; the leg list is a session-scoped editable collection (PRD
 * "Leg list model"), never shared across dialogs.
 */
import { computed } from '@angular/core';
import { signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { patchState } from '@ngrx/signals';
import type { OptionContractRef } from '../utils/option-ticket-staging.util';
import {
  emptySpreadLegs,
  OptionLegDraft,
  spreadKind,
  spreadStructureErrors,
} from '../utils/spread-leg.util';

/** Param-builder inputs (F2) — stated intent the resolver turns into
 *  concrete strikes. Defaults mirror the shared orchestrator's
 *  canonical example (call, 30 DTE, 50Δ/40Δ). */
export interface SpreadParamInputs {
  type: 'call' | 'put';
  dte: number;
  longDelta: number;
  shortDelta: number;
}

interface SpreadOrderState {
  /** Two-slot editable leg list — order [long, short] always. */
  legs: OptionLegDraft[];
  paramInputs: SpreadParamInputs;
  /** Selected template id (F3 — MANAGE_VARIANTS cds/pds + session
   *  variants); null when the leg list was hand-built. */
  templateId: string | null;
  /** Projected net debit per spread from the last resolution's quotes —
   *  display + ceiling comparison (F4). */
  netDebitEstimate: number | null;
  /** Trader's max net debit per spread — checked before each leg fires. */
  maxNetDebit: number | null;
  /** True when the inputs changed after legs were resolved — the leg
   *  list is stale until re-resolved (TEST-FE edge case). */
  stale: boolean;
}

const initialState: SpreadOrderState = {
  legs: emptySpreadLegs(),
  paramInputs: { type: 'call', dte: 30, longDelta: 0.5, shortDelta: 0.4 },
  templateId: null,
  netDebitEstimate: null,
  maxNetDebit: null,
  stale: false,
};

/** The contract-identity fields — editing any of them invalidates the
 *  row's resolved contract (a stale optionId/occSymbol must not ride
 *  into a staged ticket). side/positionEffect are trade params, not
 *  contract identity — flipping them keeps the resolved instrument. */
const PICK_FIELDS: (keyof OptionLegDraft)[] = [
  'optionType',
  'expiration',
  'strike',
];

export const SpreadOrderStore = signalStore(
  withState(initialState),
  withComputed((store) => ({
    /** Named structure violations — empty means the shape is a legal
     *  spread; stageable also requires both contracts resolved. */
    structureErrors: computed(() => spreadStructureErrors(store.legs())),
    /** The implied structure — 'cds' | 'pds' | null when incoherent. */
    kind: computed(() => spreadKind(store.legs())),
    /** Both slots carry a resolved contract — the last gate before
     *  staging (structure alone doesn't imply a live optionId). */
    legsResolved: computed(() =>
      store.legs().every((l) => l.contract != null),
    ),
    /** Stageable = clean structure + resolved + fresh. */
    stageable: computed(
      () =>
        !store.stale() &&
        store.legs().every((l) => l.contract != null) &&
        spreadStructureErrors(store.legs()).length === 0,
    ),
  })),
  withMethods((store) => ({
    /** Param-builder input edit — marks resolved legs stale (a param
     *  change invalidates the derived pair until re-resolved) and
     *  clears templateId (the legs no longer describe a template
     *  pick once the params move off its coordinates). */
    setParam(patch: Partial<SpreadParamInputs>): void {
      patchState(store, {
        paramInputs: { ...store.paramInputs(), ...patch },
        stale: store.legs().some((l) => l.source === 'resolved'),
        templateId: null,
      });
    },
    /** Legs → params mirror (#2033 QA): a manual leg edit rewrites the
     *  param inputs so the two UIs never drift — intentionally does
     *  NOT touch `stale` (the params now describe the legs, not a
     *  pending resolution intent). */
    syncParamInputs(patch: Partial<SpreadParamInputs>): void {
      patchState(store, {
        paramInputs: { ...store.paramInputs(), ...patch },
      });
    },
    selectTemplate(templateId: string | null): void {
      patchState(store, {
        templateId,
        stale: store.legs().some((l) => l.source === 'resolved'),
      });
    },
    /** Resolution lands — overwrite the whole list (manual edits don't
     *  survive a re-resolve; TEST-FE: applyResolved overwrites manual
     *  edits) and clear the stale flag. `templateId` stamps provenance
     *  when a template pick produced the round; the param path passes
     *  nothing so a param re-resolve clears the pick. */
    applyResolved(
      legs: OptionLegDraft[],
      netDebitEstimate: number | null = null,
      templateId: string | null = null,
    ): void {
      patchState(store, {
        legs: legs.map((l) => ({ ...l, source: 'resolved' as const })),
        netDebitEstimate,
        stale: false,
        templateId,
      });
    },
    /** Edit one row — marks the slot manual-sourced. Editing a
     *  contract-identity field drops the resolved contract (the pane
     *  resolves then re-lands it via setLegContract). contract/source
     *  can't ride a patch — setLegContract is the only landing path. */
    editLeg(
      index: number,
      patch: Partial<Omit<OptionLegDraft, 'contract' | 'source'>>,
    ): void {
      const legs = store.legs().map((leg, i) => {
        if (i !== index) return leg;
        const pickTouched = PICK_FIELDS.some((f) => f in patch);
        return {
          ...leg,
          ...patch,
          contract: pickTouched ? null : leg.contract,
          source: 'manual' as const,
        };
      });
      patchState(store, { legs, templateId: null });
    },
    /** Set just the row's resolved contract — post-resolution landing,
     *  keeps the row's source flag (manual stays manual). A row-level
     *  contract pick moves the pair off the template's coordinates →
     *  clear provenance. */
    setLegContract(index: number, contract: OptionContractRef | null): void {
      const legs = store.legs().map((leg, i) =>
        i === index ? { ...leg, contract } : leg,
      );
      patchState(store, { legs, templateId: null });
    },
    /** Flip both legs' sides — manual mode only (IMPL: swapLegSides is
     *  a leg-builder affordance). Flips the pair off any template's
     *  coordinates → clear provenance. */
    swapLegSides(): void {
      patchState(store, {
        legs: store
          .legs()
          .map((l) => ({ ...l, side: l.side === 'buy' ? ('sell' as const) : ('buy' as const) })),
        templateId: null,
      });
    },
    setMaxNetDebit(maxNetDebit: number | null): void {
      patchState(store, { maxNetDebit });
    },
    reset(): void {
      patchState(store, initialState);
    },
  })),
);
