**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2023  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# Implementation Plan — FE: Option spread orders

## Architecture overview

The Option tab gains a mode switch (**single-leg | spread**). Spread mode
shows a sub-mode switch (**legs | params | templates**) whose three inputs
all converge on one editable two-leg list staged in a dedicated store —
per the feature-state convention, nothing multi-step lives in
component-local signals.

```
params input ─(DTE + Δ pair)─► SpreadResolutionService ──► shared resolveOptionLegLive
                                    ▲                          (LiveOptionFetchers
templates (MANAGE_VARIANTS +        │                           over RobinhoodMcpClientService)
           sessionVariants) ────────┘
                                    ▼
manual leg rows ────────────►  SpreadOrderStore.legList  ◄── editable always
                                    │
   staged 2-leg OptionOrderTicket ──┘  (Firestore via OrderTicketStore)
                                    ▼
   LegInExecutionService: review combo → place long @ask → poll fill
      → place short @bid → retries w/ reprice → filled | incomplete
      (phase + leg order ids persisted on ticket → resume on reopen)
```

## Boundary

**In scope:** mode/sub-mode switcher UI, leg builder, param builder,
template list, resolution service, net-debit estimate + ceiling,
eligibility + fatfinger gates, the leg-in executor (review → two-phase
place → poll → retries → terminal), persisted phases + resume-on-reopen,
ticket model changes.

**Not scope:** the shared orchestrator itself (SHARED blueprint), BE
schedulers/scheduled passes (rejected — resumable-FE only), credit
spreads or any non-vertical-debit structure, standalone STO, width-as-input,
pick-doc reads, Black-Scholes, paper trading, option stops, multi-leg
`place_option_order` (walled by RH).

## Files

```
src/app/features/savant-trader/stores/spread-order.store.ts
                                        — NEW: leg list, param inputs, resolution
                                          results, template selection, leg-in phase
                                          view-model (feature-state convention)
src/app/features/savant-trader/services/spread-resolution.service.ts
                                        — NEW: LiveOptionFetchers impl over
                                          RobinhoodMcpClientService; resolveLegs() →
                                          store; throttled live re-resolve on param edit
src/app/features/savant-trader/services/spread-leg-in.service.ts
                                        — NEW: leg-in state machine (see Sequence)
src/app/features/savant-trader/services/order-execution.service.ts
                                        — modified: legs.length!==1 guard → allow
                                          spread path (2 legs); route spread tickets to
                                          LegInExecutionService; review still runs
                                          multi-leg review_option_order preflight
src/app/features/savant-trader/services/order-ticket.types.ts
                                        — modified: OptionOrderTicket gains legIn
                                          phase + per-leg result records
src/app/features/savant-trader/utils/option-order-wire.util.ts
                                        — read-only: already maps N legs
src/app/features/savant-trader/components/option-order-ticket/
                                        — NEW dir: spread-pane component + three
                                          sub-mode sub-components, leg-list rows
src/app/features/savant-trader/dialogs/trade-dialog (or option tab component)
                                        — modified: mode switcher, width bump
                                          (ds-dialog size), disabled+reason when
                                          account < option_level_3
src/app/features/savant-trader/stores/order-ticket.store.ts
                                        — modified: persist legIn phase/leg order
                                          ids; hydrate → expose in-flight list for
                                          resume (reuses loadTickets reconciliation)
shared/manage-variant-catalog.ts        — read-only: cds/pds template source
src/app/features/savant-trader/stores/strategy-manage.store.ts (sessionVariants)
                                        — read-only: session variants merged in
spec files alongside each above
```

## Modules

### 1. `SpreadOrderStore` — staged leg list + phase (new)

`legList: OptionLegDraft[]` (2 slots, order = [long, short] editable),
`paramMode` inputs (type, dte, longΔ, shortΔ), `resolvedLegs`,
`templateId`, `netDebitEstimate`, `maxNetDebit` (user ceiling),
`legInPhase` passthrough. Mutators: `setParam`, `selectTemplate`,
`applyResolved`, `editLeg`, `swapLegSides` (manual mode only).

### 2. `SpreadResolutionService` — MCP-backed fetchers (new)

Implements `LiveOptionFetchers` (SHARED contract) via
`RobinhoodMcpClientService`: `get_option_chains` → expirations;
`get_option_instruments` → rows; `get_option_quotes` → mark/delta/bid/ask.
`resolveFromParams()` and `resolveFromTemplate()` both write
`SpreadOrderStore.applyResolved` — the leg list is the single
convergence point. Resolution is live and re-runs on param change
(debounced); the resolved strikes/width/deltas show as readout.

### 3. `LegInExecutionService` — two-phase executor (new)

State machine persisted on the ticket as `legIn`:

```ts
type LegInPhase = 'pending' | 'longSubmitted' | 'longFilled'
  | 'shortSubmitted' | 'filled' | 'incomplete' | 'failed';
interface LegInState {
  phase: LegInPhase;
  legs: { long: LegExecutionRecord; short?: LegExecutionRecord };
  attempts: number; lastError?: string;
}
interface LegExecutionRecord { orderId?: string; status?: string;
  filledPrice?: number; limitUsed?: number }
```

Flow: `review_option_order` (multi-leg — works today) as preflight →
place long at ask → poll `get_option_orders` until filled/dead
(interval + timeout) → re-check max-net-debit vs fresh legs → place
short at bid → retry loop (timed, repriced) → `filled` | `incomplete`.
`incomplete` = manual-unwind flag only; `failed` when long never fills
(cancel + terminal, short never fires uncovered). Each `place` call is
single-leg — the multi-leg wall is never touched.

### 4. Resume-on-reopen

`OrderTicketStore.loadTickets` already reconciles persisted vs transient.
Tickets hydrating with `legIn.phase ∈ {longSubmitted, longFilled,
shortSubmitted}` register with a `LegInResumeRegistry` that re-attaches:
re-polls the stored `orderId`, fires/retries the pending leg, re-checks
the ceiling against fresh quotes. Works because phases + order ids are
persisted — no server machinery.

### 5. Gates

- **Eligibility:** account `option_level >= 3` (margin) — verify field
  name in `get_accounts` payload at impl time; spread mode shows
  disabled + reason otherwise.
- **Fatfinger:** projected net premium (long ask − short bid at stage)
  vs `optionMaxPremiumCashPercent` — same gate single-leg uses.
- **Structure validation** (stage-time, before submit): exactly 2 legs;
  same `type` + `expiration`; opposite sides; both `to_open`; CDS →
  long.strike < short.strike, PDS → long.strike > short.strike.

## Contracts

- `LegInState` on `OptionOrderTicket` — persisted Firestore shape; field
  names are the FE↔future-BE seam (additive, optional → backward
  compatible with existing docs).
- `LiveOptionFetchers` implementation — SHARED blueprint's contract,
  satisfied client-side.

## Decisions

- Resumable FE (decided): phase on the ticket doc, not a BE pass — the
  sequence completes in seconds; a scheduled pass is unneeded machinery.
- Leg order in the list is [long, short] always — template/param
  resolution fills both slots; manual mode lets the trader edit either.
- Ceiling checks re-run with fresh quotes before *each* leg fires, not
  just at stage — the market moves between fills by definition.
- Review preflight stays multi-leg (it works) — one call validates both
  legs' quoting; the two single-leg `place` calls stay under the wall.

## Sequence / phases

- **Phase A — Construct** (stageable + priced ticket, nothing submits):
  - F1: `SpreadOrderStore` + ticket type changes + mode switcher + manual
    leg builder + structure validation → stage 2-leg ticket.
  - F2: `SpreadResolutionService` + param builder → resolves into the leg
    list (blocked by S1 — shared orchestrator + F1).
  - F3: Template list (MANAGE_VARIANTS cds/pds + sessionVariants) → same
    resolve path (blocked by F2).
  - F4: Quotes readout + net-debit estimate + ceiling input + fatfinger +
    eligibility gate (blocked by F1).
- **Phase B — Execute** (blocked by Phase A):
  - F5: `LegInExecutionService` + submit routing + phase persistence
    (blocked by F2 + F4).
  - F6: Resume-on-reopen + `incomplete` terminal UI (blocked by F5).

Tracer: F1 alone yields a stageable 2-leg ticket + wire preview; Phase A
complete = full construction UX demoable end-to-end minus submit.

## Prior art / regression

- Single-leg submit path (`submitOptionOrder`,
  `buildOptionOrderWireArgs`, `submitReviewThenPlace`) — regression
  identical for `legs.length === 1`.
- `order-ticket.store.ts` loadTickets reconciliation — resume reuses it;
  don't build a second hydration path.
- `option-contract staging utils` (task #961) — contract-pick plumbing
  the manual leg rows imitate.
- `ManageVariantChips` / `variant-chip` — list UI prior art for the
  template picker.

## Verify relay

- `npx jest src/app/features/savant-trader --coverage=false`
- Verify script (dry fixture, no prod writes): leg-in phase transitions +
  resume-after-"close" simulation against recorded order payloads.
- Manual smoke: dev-server, spread mode, params → resolved legs →
  estimate → stage ticket (submit gated behind a flag until the live
  probe confirms covered-STO recognition).

## Risks / open seams

- **Unverified:** RH covered-spread recognition at single-leg place time —
  does holding the long make the adjacent STO pass the infinite-risk 400?
  First live probe answers it; `incomplete` path is the mitigation.
- Fill-wait UX copy (dialog stays open? toast?) — pick minimal pattern at
  impl; must not block per AGENTS scope rule.
- `option_level` field name on `get_accounts` — verify in payload at
  impl; gate degrades to hidden if absent.
