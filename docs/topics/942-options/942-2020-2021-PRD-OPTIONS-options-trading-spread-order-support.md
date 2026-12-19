**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2021  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Domain:** OPTIONS  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# PRD: Option Spread Orders — Trade Dialog Option Tab

## Problem Statement

A signal that justifies a long call or put often justifies a vertical debit spread better — defined risk, lower premium outlay, less vega exposure. Today the Option tab of the gallery Trade dialog builds only single-leg orders (Thread #943 explicitly deferred multi-leg), so the trader who wants a spread has to construct it mentally and place it elsewhere.

Building a spread by hand is also slow: picking a contract pair means bouncing between the chain, a delta estimate, and a strike guess. The trader wants to state intent — "30dte 50/40 delta call debit spread" — or pick a named recipe, and have the app resolve the two contracts. That intent-as-parameters resolution already exists elsewhere in the app (the signal-expression fill pass resolves Δ/DTE legs to live contracts), but it is backend-only; nothing exposes it where an order is built.

## Solution

Extend the Option tab of the gallery Trade dialog to build **two-leg vertical debit spreads** (call or put). The tab gains a mode switcher — the dialog may widen but cannot grow taller — offering three **leg input modes** that all converge on one editable two-leg list:

1. **Leg builder** — freeform: two legs, each with side, call/put, expiration, and strike, reusing the existing chain-fed select machinery. The form does not constrain during editing; structure is validated at submit (v1 accepts only a valid vertical debit: same expiry, same type, buy + sell, `position_effect = open` on both).
2. **Param builder** — the trader states intent: call/put, target DTE, long-leg delta, short-leg delta. The app resolves both contracts against the **live** RH chain — nearest-DTE expiration, instruments, quotes, pick nearest each target delta — the same algorithm the backend signal-expression fill pass already runs, shared so FE and BE cannot drift. The resulting **strike width** is shown as a computed display field (not an input in v1).
3. **Template list** — a short curated list: the `MANAGE_VARIANTS` call/put debit-spread entries (e.g. `cds-30-50-40`) plus any ad-hoc variants the trader composed this session in the Strategy Manager's Create New Strategy dialog — merged, deduped, one click expands the variant into the same param resolution.

Resolved legs land in the shared leg list — visible, inspectable, individually editable — before the trader prices and submits. Order terms are spread count and a maximum net debit per spread, shown against the live estimate (long ask − short bid).

**Submission is leg-in execution**, not a single multi-leg order: the Robinhood Trading MCP rejects all multi-leg `place_option_order` calls (400, captured 2026-10-08 — "aren't supported in the Robinhood Trading MCP yet"), so the spread is destructured and placed as two sequential single-leg orders. The **long leg submits first** at a marketable limit (its ask); when its fill confirms, the **short leg submits** at a marketable limit (its bid) — the held long contract makes the sale a covered spread leg, not a naked short (an uncovered STO call 400s "infinite risk"). If the short leg fails to place or rests unfilled, it retries on a timer with fresh pricing before the ticket lands in a flagged **legged-in incomplete** state — the trader keeps or unwinds the long manually. Multi-leg `review_option_order` still runs once up front as a combo preflight (it accepts two legs), and the projected net debit is checked against the trader's ceiling before each leg fires. Provenance (`signalContext`, `decisionIds`), bucket picker, stale-ticket rules, and the premium fatfinger check (applied to net debit) carry over unchanged.

## System Context

```mermaid
flowchart LR
    subgraph Dialog["Gallery Trade dialog — Option tab"]
        MODE[Mode switcher]
        LB[Leg builder<br/>freeform 2 legs]
        PB[Param builder<br/>type + DTE + Δ pair]
        TL[Template list<br/>MANAGE_VARIANTS + sessionVariants]
        LEGS[Editable leg list<br/>resolved contracts + strikes]
        TERMS[Order terms<br/>qty · limit/market · tif]
    end

    subgraph Shared["shared/ resolver"]
        SEL[Live leg resolution:<br/>nearest-DTE expiry → instruments<br/>→ quotes → nearest-Δ pick]
    end

    subgraph RH["Robinhood MCP"]
        CH[get_option_chains]
        INS[get_option_instruments]
        Q[get_option_quotes]
        REV[review_option_order<br/>multi-leg OK]
        L1[place_option_order<br/>long leg — single-leg only]
        L2[place_option_order<br/>short leg — after long fill]
    end

    MODE --> LB & PB & TL
    PB --> SEL
    TL --> SEL
    SEL --> CH & INS & Q
    LB --> LEGS
    PB --> LEGS
    TL --> LEGS
    LEGS --> TERMS --> REV --> L1 -->|fill confirmed| L2
    L1 & L2 --> TICKET[OptionOrderTicket<br/>legs[2] + leg-in phase + signalContext]
    L2 -.->|fail/retry budget| INC[legged-in incomplete flag]
```

## User Stories

### US-1 — Spread mode on the Option tab

As a trader, I want the Option tab to offer single-leg and spread construction, so that one signal card can produce either.

*Acceptance criteria:*
- The Option tab presents a mode control (segmented/toggle) selecting single-leg or spread; single-leg behavior is unchanged when not selected.
- Switching modes preserves in-progress state within a dialog session; the dialog's total height does not increase.

### US-2 — Freeform two-leg builder

As a trader, I want to build two legs with independent side, type, expiration, and strike controls, so that I can place any two-leg combination I already have in mind.

*Acceptance criteria:*
- Each leg row offers side (buy/sell), type (call/put), expiration (chain-fed), and strike (chain-fed) — same data sources as the single-leg picker.
- Editing a leg never blocks on structure; the form allows any pair while editing.
- Leg rows show the resolved contract identity (expiration · strike · type) once selected.

### US-3 — Param builder ("30dte 50/40Δ CDS")

As a trader, I want to enter call/put, DTE, and a delta pair and have the app resolve both contracts, so that I skip manual chain browsing.

*Acceptance criteria:*
- Fields: call/put, DTE (grid menu or free integer), long-leg Δ, short-leg Δ (signed convention: puts negative or absolute-with-sign).
- Resolve produces two concrete contracts — each shown with expiration, strike, live delta, and mark — that land in the editable leg list.
- The derived **strike width** displays as a computed readout.
- If no contract near a target Δ is selectable, the resolve reports which leg failed and nothing is staged.

### US-4 — Live resolution, not pick docs

As a trader, I want param resolution to use today's live chain, so that stale pick-doc cells can't hand me a contract that no longer fits.

*Acceptance criteria:*
- Resolution runs entirely on RH MCP data (`get_option_chains` → `get_option_instruments` → `get_option_quotes`); no SA pick-doc call in the order path.
- The selection algorithm is the shared implementation used by the BE fill pass — one codebase path, not a mirrored copy.
- Contracts quoted without a usable delta are excluded from nearest-Δ selection.

### US-5 — Template list

As a trader, I want a short list of predefined spread recipes — including ones I create in the Strategy Manager — so that common configs are one click.

*Acceptance criteria:*
- The list enumerates `MANAGE_VARIANTS` entries of cds/pds template kinds, merged with the strategy manager's `sessionVariants` (deduped by id).
- A variant created via Create New Strategy appears in the order dialog's list in the same session.
- Picking a template runs the same param resolution as US-3 and lands its legs in the editable list; it does not submit hidden legs.

### US-6 — Editable resolved legs

As a trader, I want to see and adjust the contracts a param/template resolve produced, so that I can verify strikes before an order exists.

*Acceptance criteria:*
- Resolved legs display option_id-backed identity (symbol · expiration · strike · type · side).
- Each leg can be individually re-picked or removed; the leg list shows net debit estimate when both legs carry quotes.
- Editing any param field after a resolve requires a re-resolve before submit (stale resolution is flagged).

### US-7 — Net debit estimate + ceiling

As a trader, I want the estimated spread cost visible — long ask minus short bid — and a maximum debit I'm willing to pay, so that leg-in pricing has a guardrail.

*Acceptance criteria:*
- With both legs quoted, the form shows estimated net debit per spread and × quantity × 100 total.
- The trader sets a max net debit per spread; the projected net (fresh per-leg marketable prices) is checked against it before each leg submission — exceeding it aborts with a visible reason.
- Per-leg quotes refresh when a leg changes; a missing quote does not silently zero the estimate.

### US-8 — Leg-in execution

As a trader, I want the spread placed as two sequential single-leg orders — long first, short after its fill — because the broker pipeline rejects multi-leg orders.

*Acceptance criteria:*
- Submit stages one `OptionOrderTicket` carrying both legs (`option_id`, side, `position_effect = open`) plus a leg-in execution phase.
- Preflight: one multi-leg `review_option_order` call (accepted by RH) surfaces the combo check + per-leg quotes before any order fires.
- Long leg submits first as a single-leg limit order priced at its ask (fresh quote at submit); the ticket waits for the fill to confirm before the short leg submits at its bid.
- Each `place_option_order` call is single-leg — `direction` is never sent; each leg's order response lands on the ticket.

### US-8a — Leg-in abort + incomplete state

As a trader, I want the short leg retried on failure and a clear end state when it can't complete, so that a half-open spread is never silently abandoned.

*Acceptance criteria:*
- If the short leg's place call errors (e.g. naked-risk 400 when the long fill never landed, collateral reject) or the order rests unfilled past a bounded window, it retries on a timer with repriced marketable limits.
- After the retry budget, the ticket lands in a flagged `legged-in incomplete` state naming the outcome (long filled / short open or unplaced) — visible on the ticket and the gallery card; unwinding the long is a manual trader decision, never automatic.
- If the long leg itself never fills within its window, the order cancels and the ticket fails without the short leg ever being attempted — no naked short is ever submitted uncovered.

### US-9 — Provenance and attribution

As a trader, I want the spread ticket linked to the signal I'm acting on and bucketed like any other order, so that card statusing and allocation stay coherent.

*Acceptance criteria:*
- The ticket carries `signalContext` and `decisionIds` matching the single-leg semantics; the gallery card reflects spread ticket state identically.
- The bucket picker appears and persists on the ticket.
- Stale-ticket rules (runId/marketDate mismatch) behave the same as single-leg.

### US-10 — Account eligibility gate

As a trader, I want a clear message when my account can't place spreads, so that a blocked order isn't mysterious.

*Acceptance criteria:*
- Spreads require `option_level_3` (and margin account); when the account doesn't qualify, the spread UI is disabled with an explanatory message — single-leg stays available.
- Broker rejections for permission/margin surface in the dialog, not silently.

### US-11 — Fatfinger on net premium

As a trader, I want the existing premium guardrail to apply to the spread's net debit, so that an oversized spread is blocked before the broker sees it.

*Acceptance criteria:*
- `optionMaxPremiumCashPercent` applies to estimated net premium (quantity × net price × 100); exceeding it blocks submit with a visible message.
- The check runs on the resolved/previewed numbers, same seam as single-leg.

### US-12 — Downstream visibility

As a trader, I want my submitted spread to appear where I already look, so nothing is invisible after submit.

*Acceptance criteria:*
- The spread order appears in portfolio open-orders and order history; fills produce option position rows per leg.
- Cancel uses the existing `cancel_option_order` path.

## Implementation Decisions

### Resolution engine (shared)

- Move the live-selection algorithm — the `resolveLegLive`/`selectContractAtCoordinate` machinery (nearest-DTE expiry ordering, instrument+quote harvest, nearest-to-target-Δ pick) — into `shared/` as the single implementation. The BE signal-expression fill pass re-exports/consumes it; the FE calls it directly.
- Selection uses the RH quote `delta` field. Contracts with null/unusable delta are excluded from nearest-Δ selection. Black-Scholes modeling is deliberately **not** used — RH provides real greeks.
- The resolver is pure over injected fetch functions: FE supplies MCP-backed fetchers (chains/instruments/quotes); the BE supplies its `callTool` equivalents. Transport stays at the seam.

### Leg list model

- `OptionOrderTicket.legs` already types N legs with `side`, `optionId`, `positionEffect`, `ratioQuantity` — no schema change; v1 spreads write exactly two legs, both `positionEffect = 'open'`, no `ratioQuantity`.
- The dialog's leg list is a session-scoped editable collection; param/template modes populate it, the leg builder edits it directly. A param edit invalidates the derived legs until re-resolved.

### Templates

- Enumerate `MANAGE_VARIANTS` filtered to cds/pds template kinds, merged with `StrategyManageStore.sessionVariants` (dedupe by id; session entries are ephemeral by design).
- A template's legs map 1:1 onto the param builder's inputs — templates are pinned Δ/DTE recipes, not a separate resolution path.

### Wire + submit (leg-in)

- Each `place_option_order` call is **single-leg** — the multi-leg place wall is never touched. One `review_option_order` call with both legs runs as combo preflight (multi-leg review IS accepted) before the long leg fires.
- Per-leg pricing is **marketable limits** from fresh quotes at submit: long at ask, short at bid. The projected net debit is checked against the trader's ceiling before each leg; exceeding it aborts.
- The ticket carries a **leg-in execution phase** (`pending → longSubmitted → longFilled → shortSubmitted → filled` plus `incomplete`/`failed` end states) and per-leg order results — today's single-order `result` shape gains a per-leg list or two result slots. Fill confirmation polls the existing `get_option_orders` reconciliation.
- Failure handling: long-leg timeout → cancel + fail (short never attempted — no uncovered STO); short-leg place error or fill timeout → timed retries with repriced limits → `legged-in incomplete` flag. Manual unwind only.
- The spread ticket flows through the same downstream surfaces (open orders, history, positions) — each leg appears as its own broker order.

### Eligibility + guardrails

- Spread UI is gated on the account's option level: `option_level_3` required (margin/limited-margin prerequisite per RH); below that, the mode switcher is disabled with an explanatory message.
- `optionMaxPremiumCashPercent` applies to net premium (quantity × net price × 100).

### Layout

- The Option tab gains a mode control; the dialog may widen to fit the two-leg rows but must not grow taller — builders are mutually exclusive panes, not stacked sections.

## Testing Decisions

### Shared resolver

- Pure-function tests against recorded chain/instrument/quote fixtures: nearest-DTE ordering, nearest-Δ pick incl. null-delta exclusion, put sign convention, no-candidate failures, both-leg width computation. Prior art: `options-replay-contracts.spec.ts` registry/data validators; the `signal-expression-fill` test suite's selection coverage.

### Leg model + wire

- Ticket staging: two-leg ticket persists `legs[2]` with open effects; wire args for a spread omit `direction`, emit both legs, carry net `price`. Prior art: `option-order-wire.util` + order-execution specs.

### Dialog component

- DOM-driven specs (jest-preset-angular): mode switching, param resolve → editable legs, template pick → same list, re-resolve invalidation, eligibility-disabled state, net-debit estimate display, submit blocked on unresolved legs. Prior art: `option-order-ticket.component.spec.ts`.

### Verify script

- A dry verify that runs the shared resolver against a recorded live-chain fixture for both pick legs and asserts the selected strikes — mirroring the `functions/scripts/verify/` convention (read-only; no prod writes).

## Out of Scope

- Credit spreads, iron condors/butterflies, calendars/diagonals, straddles/strangles, ratio spreads, >2-leg orders — v1 validates only the two-leg vertical debit.
- Atomic multi-leg execution — RH MCP blocks multi-leg placement, so leg-in (two sequential single-leg orders) is the only path; a true spread order is out until RH ships it.
- Standalone sell-to-open — the short leg exists only as part of a resolved spread order, not as its own instrument.
- Strike width as an input parameter (computed display only in v1).
- Pick-doc-driven resolution for orders (yesterday-stale by design; replay/fill domains keep it).
- Paper-trading spread orders (paper path is equity-only; option paper is separately deferred).
- Option stops, exercise, extended-hours.
- Persisted user-defined templates beyond the existing sessionVariants mechanism.

## Technical Context

- **Pick docs are yesterday-only** — SA materializes pick-doc cells through the last completed trading day, so they cannot answer "which contract to order now." Order resolution must be live.
- **Multi-leg place wall** — `place_option_order` rejects all multi-leg orders (400: "aren't supported in the Robinhood Trading MCP yet" — captured 2026-10-08; RH may enable it later). `review_option_order` accepts multi-leg and returns per-leg quotes + order_checks, so combo preflight is usable. This is why execution is leg-in.
- **Naked STO gate** — a standalone sell-to-open without recognized coverage 400s "infinite risk" (naked call captured); the long leg must be confirmed held before the short fires.
- **RH greeks** — `get_option_quotes` returns `delta` (nullable) plus bid/ask/mark; null-delta contracts are unselectable via the param path but remain pickable by explicit strike in the leg builder.
- **Account requirement** — spreads need `option_level_3` + margin/limited-margin account; `option_level_2` covers only single-leg. (Leg-in may relax this if RH treats the covered short leg as L2-eligible — verify in testing.)
- **Delta grid** — the pick-doc Δ grid (5–95 step 5) constrains replay/template coordinates; the param builder's Δ inputs are free targets resolved against live quotes, not grid cells.
- **Leg-in slippage** — the two fills are not atomic; the realized net debit can differ from the estimate (usually by the per-leg spread widths). The ceiling check bounds it, but fill-by-fill it is not guaranteed.

## Further Notes

### Existing machinery reused

- `OptionOrderTicket.legs` + `buildOptionOrderWireArgs` — already multi-leg-shaped; leg-in reuses the single-leg wire per leg (no model redesign, the ticket gains an execution phase + per-leg results).
- `resolveLegLive` / `selectContractAtCoordinate` (functions) — the algorithm being shared.
- `MANAGE_VARIANTS` (`cds-*`/`pds-*`) + `StrategyManageStore.sessionVariants` — the template source, same enumeration the Strategy Manager lists.
- `get_option_chains` / `get_option_instruments` / `get_option_quotes` / `review_option_order` / `place_option_order` — the existing MCP surface; instruments carry `occ_symbol` so an OCC contractId ↔ RH `option_id` mapping is exact.
- RH discovery captures `opt-rev-spread-lim` (multi-leg review OK) / `opt-place-spread` (place 400) / `opt-place-naked` (uncovered STO 400) — the probes this design is grounded on.

### Decision log

- Resolution source: live RH chain (pick docs rejected — stale for orders).
- Resolver home: `shared/` single implementation, BE re-exports (no mirrored logic).
- Leg builder: freeform editing, structure validated at submit.
- Width: computed display field, not an input (deferred pending real use).
- Templates: replay-domain `MANAGE_VARIANTS` + session variants — no separate order-side registry.
- Execution: **leg-in** — RH MCP rejects multi-leg `place_option_order` (400, 2026-10-08); two sequential single-leg orders, long-then-short, multi-leg `review_option_order` as upfront preflight.
- Per-leg pricing: marketable limits (long@ask, short@bid, fresh quotes); max-net-debit ceiling checked before each leg fires.
- Abort: short leg retries on a timer with repricing, then `legged-in incomplete` flag — manual unwind, never auto.
- Update path: when RH ships multi-leg placement, the leg-in executor is the seam to swap — ticket + builders unchanged.
