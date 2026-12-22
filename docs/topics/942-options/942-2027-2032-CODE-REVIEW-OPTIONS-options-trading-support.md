**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2027  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2032  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — Task #2032: F1 spread leg store + ticket model + manual leg builder + mode switcher

## Scope

FE Blueprint Phase A task — the Option tab's second construction mode:
a component-scoped `SpreadOrderStore` (two-slot leg list as the single
convergence point for manual/param/template inputs), a two-row leg
builder pane reusing the #961 contract-pick plumbing, a mode switcher on
the Option tab, and the `legIn` persistence seam (shared
`StOrderTicket.legIn` ↔ `OptionOrderTicket.legIn`) that F5's leg-in
executor will drive. Param builder (F2), templates (F3), gates (F4),
execution (F5), resume (F6) are out of scope.

Files reviewed (working-tree diff vs HEAD — all uncommitted):

- `shared/st-order-tickets.ts` — `StTicketLegInPhase` /
  `StTicketLegExecutionRecord` / `StTicketLegIn` + `legIn` doc field
- `src/app/features/savant-trader/services/order-ticket.types.ts` —
  `legIn` on `OptionOrderTicket`, aliases to the shared shapes
- `src/app/features/savant-trader/services/order-ticket-st-mapper.ts` —
  `legIn` create/patch/hydrate (+ `.spec.ts` round-trip describe)
- `src/app/features/savant-trader/utils/spread-leg.util.ts` (+ spec) —
  `OptionLegDraft`, `emptySpreadLegs`, `spreadKind`,
  `spreadStructureErrors`
- `src/app/features/savant-trader/utils/spread-ticket-staging.util.ts`
  (+ spec) — provenance-aware `buildSpreadTicket`
- `src/app/features/savant-trader/stores/spread-order.store.ts` (+ spec)
- `src/app/features/savant-trader/components/option-order-ticket/
  spread-order-pane/` — component + template + scss + spec
- `option-order-ticket.component.{ts,html,scss,spec.ts}` — mode switch,
  lazy-mount keep-alive pane, `modeChanged` output
- `gallery-ticket-dialog.component.{ts,html}` — `modeChanged` →
  `updateSize(760px)` (+ spec coverage)

## First pass — three axes

### Standards — findings (all remediated in-gate)

1. **Dead code** — `markStale` had no caller and is not in IMPL §1's
   store contract: removed. `swapLegSides` had no UI affordance → wired
   a `swap-sides-btn` in the pane, gated on `manual()` (IMPL §1:
   "swapLegSides (manual mode only)").
2. **Banned cast** — pane spec used `as unknown as OrderTicket` (rule
   10): replaced with a complete `OptionOrderTicket` literal fixture.
3. **Post-destroy write hole — real defect.** The pane's `stage()`
   awaited `stageTicketAndWait` then emitted with no destroy guard —
   the exact leak the single-leg `destroyed` guard + `discardIfStaged`
   exists for (#1017 r2). Fixed: `implements OnDestroy` + `destroyed`
   flag + discard before emit; deterministic spec holds the write open
   across `fixture.destroy()`.
4. Judgement calls — `$any($event.target)` template extraction replaced
   with typed `(event: Event)` handlers (sibling convention); the
   `(ticket as OptionOrderTicket).legIn` cast replaced with an inline
   discriminated check on `instrumentType`.

### Spec — all five ACs met; findings remediated in-gate

- AC1 mode switch + two-row builder reusing contract-pick utils — met.
- AC2 named validation for all six rules — met (`spread-leg.util.ts`);
  strike-order checks correctly gated on coherent structure.
- AC3 STAGED ticket + `legIn.pending` persisted — met end-to-end.
- AC4 backward compat — met (optional field, mapper omits when absent).
- AC5 single-leg regression — met (`mode` defaults `'single'`; pane
  lazy-mounts and stays mounted under `[hidden]` — US-1 state
  preservation both directions).

Remediated findings: side flip no longer drops the resolved contract
(`PICK_FIELDS` tightened to contract-identity fields —
optionType/expiration/strike — consistent with `swapLegSides`);
`editLeg` patch type narrowed to exclude `contract`/`source`;
`updateSize(undefined)` verified against CDK
(`coerceCssPixelValue(undefined)` → `''` → clears the inline override —
documented in the dialog comment, asserted in a new spec);
`staged.created:true` confirmed parity with the single-leg emit.

### Thermo-Nuclear — ship-quality, no blocking issues

Diff is disciplined: pane extracted into its own component; all the
canonical helpers reused (`chainsToExpirations`,
`selectsToInstrumentArgs`, `buildOccContractId`,
`findCardOptionTickets`, `LIVE_OPTION_TICKET_STATUSES`,
`normalizeUnderlyingSymbol`, `OCC_SYMBOL_PATTERN`,
`buildStOccurrenceDecisionId`, `buildTicketId`); `legIn` single-sourced
in `shared/st-order-tickets.ts` with full mapper coverage. Judgement
calls weighed: the 1k-line rule — `option-order-ticket.component.ts`
crossed 1k before this diff (~1002); the diff adds ~25 lines of
switcher wiring and *extracted* the pane — justified; the real
extraction candidate is the pre-existing resolve/stage block, not this
task's scope. Store's F2–F4 state surface (`paramInputs`, `templateId`,
`netDebitEstimate`, `maxNetDebit`) is the IMPL §1 blueprint contract —
defensible; `stale` internals kept but `markStale` cut.

Findings remediated: shared `instrumentsSeq` could orphan an in-flight
per-expiration fetch → keyed per expiration; `maybeResolve` refetch
documented as the deliberate tradability probe (mirrors single-leg);
`stage()` now self-defends on `!stageable()`.

## Second pass — remediation re-review

Both axes re-verified the remediated hunks only: **all findings
resolved, no new defects** (Standards: "no new defects"; Spec: "no new
spec violations"). One residual nit carried: pane component at 345
lines (300 target) — acceptable; F2/F3 additions land in the store +
services, not the pane.

## Evidence

- Full suite: **370/370 suites, 24,922/24,922 tests green**
  (`npx jest --coverage=false`), zero pre-existing failures
- Remediation adds 5 tests: post-destroy discard, swap-button
  visibility ×2, side-flip keeps contract, updateSize wiring

## Verdict

**PASS** — converged clean on all three axes after one in-gate
remediation round. No critical/major findings survived; no defect
tickets required.
