**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1936  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-12  

# PRD: Signal Card Paper Trade Button

## Problem Statement

The user scrolls the trading/gallery signal cards to review signals and wants to paper-trade the interesting ones quickly. The only path today is Trade → order ticket dialog → accept-as-paper — a multi-click, dialog-bound flow that makes rapid paper trading painful. The user's words: "i don't want to have to go through the trade dialog and click accept as paper or whatever. i just want to go through the gallery scrolling and click to open a paper trade … just click and its booked that way i can do a lot."

A Paper button already exists on the card toolbar but is hidden behind `GALLERY_MANUAL_PAPER_ENABLED = false` — and the path it was wired to (`liv_` ticket staging → `paperSignalOrder`) books only a single stock trade. The curated signal accept in signal-review (Thread #1829) mints a much richer cohort — position group, governing stock trade, and staged option-expression tickets — which is the accept semantics the user actually wants on the button.

## Solution

Rewire the card's existing **Paper** action to call `generatePaperSignalTrades` — the same callable the curated signal accept uses — and flip `GALLERY_MANUAL_PAPER_ENABLED` to true. One click on an actionable card mints the full cohort:

1. A `st-position-groups` doc (the cohort key — self-deduping; re-accept adopts).
2. A governing fractional **stock PaperTrade** — `qty = $1,000 / signal-bar close`, MARKET order filled at the signal bar's close, governing exit `trailing-8` (8% trailing stop) under the curated governing policy.
3. One staged `pap_*` expression ticket per entry in the side's `SIGNAL_EXPRESSION_VARIANT_LISTS` (LONG → call debit spread + long call; SHORT → put debit spread + long put), each sized `dollarAmount: 1000` — **skipped entirely** (a *stock-only mint*) when the symbol isn't in `st-config/optionsEnabledSymbols`, so no `unfillable` tickets are minted.

Full cohort ≈ **$3,000 notional per click** ($1k stock + $1k × 2 option legs). Option structures are debit-only by registry guard — max loss per leg is the debit paid.

Backdated signals drain inline — the stock trade books at the signal bar's close and the expression tickets fill immediately from partner history. Same-day signals book the stock now; the staged expression tickets resolve at the noon-PT `expressionFillPass` — by design, not an error. The accept is idempotent on the signal dedupe key, so a re-click adopts the existing cohort.

**A papered card stays in the actionable grid.** Paper minting must not sink the card — the user may still want a live Trade on the same signal. Only the Paper action is consumed: the button disables once that signal's cohort exists.

## System Context

```mermaid
flowchart LR
    subgraph FE
        Card[GalleryCard toolbar<br/>Paper action]
        Actions[GalleryCardActionsService<br/>paperCard]
        Svc[SignalReviewService<br/>generatePaperSignalTrades$]
    end
    subgraph BE
        Call[generatePaperSignalTrades<br/>callable]
        Mint[backfill-signal-trade<br/>mint]
        Group[(st-position-groups)]
        Trade[(stock PaperTrade<br/>$1000 notional, trailing-8)]
        Tix[(staged pap_* expression tickets)]
        Gate{optionsEnabled<br/>Symbols?}
        Noon[expressionFillPass<br/>noon PT]
        Eval[runExitEvalPass<br/>cohort close]
    end
    Card --> Actions --> Svc --> Call --> Mint
    Mint --> Group
    Mint --> Trade
    Mint --> Gate
    Gate -->|enabled| Tix
    Gate -->|not enabled| Skip[stock-only mint]
    Tix --> Noon
    Trade --> Eval --> Tix
```

## User Stories

### US-1 — One-click paper cohort from a card

As a trader scrolling the gallery, I want a Paper button on each actionable signal card that mints the full paper cohort in one click, so I can paper many signals without ever opening the trade dialog.

*Acceptance criteria:*
- Clicking Paper on a pending card mints exactly one cohort — position group, governing stock trade, and staged expression tickets — with no dialog.
- The click carries exactly one `SignalPick` built from the card's **newest** occurrence (`{symbol, signalType, signalBarDate}`), not every occurrence on the card.
- Buy-side cards mint the long cohort; sell-side cards mint the SHORT-side cohort (per `SIGNAL_EXPRESSION_VARIANT_LISTS`).
- After the mint the card **remains in the actionable grid** — Trade and Reject stay available.

### US-2 — Feedback that matches what actually happened

As a trader, I want the click feedback to tell me whether the cohort landed fully or whether the option legs are pending the noon pass.

*Acceptance criteria:*
- A backdated accept (stock + expression legs filled inline) surfaces a filled confirmation.
- A same-day accept surfaces "options price at the noon fill pass" semantics — staged is presented as expected, never as an error.
- A per-item mint failure surfaces the `MintResult` error in a snackbar and leaves the card actionable.

### US-3 — Stock-only mint on non-options symbols

As a trader, when I paper a signal on a symbol that isn't options-enabled, I want the stock leg and position group without dead option tickets.

*Acceptance criteria:*
- For a symbol absent from `st-config/optionsEnabledSymbols`, the mint emits zero expression `pap_*` tickets — group + stock trade only (a Stock-Only Mint per CONTEXT.md).
- The enabled-set check runs inside the callable, so every accept surface (gallery, signal-review) behaves identically.

### US-4 — Paper disabled after this session mints it

As a trader, the Paper button disables on a card whose signal I have already minted this session, so the button can't re-fire — but the card itself stays actionable.

*Acceptance criteria:*
- After a successful mint, the card's Paper button shows disabled (with a visible "papered" indication) while Trade/Reject remain enabled.
- The disable keys on the signal (dedupe key of the card's newest occurrence), not on the symbol — a genuinely new signal for the same symbol is paperable again.
- Cross-session detection is out of scope (see Deferred): on a fresh session a previously-minted card may render Paper-enabled; a re-click hits the callable's dedupe key and adopts — surfaced as an already-papered/filled result, never a double-mint. The busy guard still covers in-flight clicks.

### US-5 — Paper tickets must not sink the card

As a trader, I want minted paper activity visible on the card without it counting as an actioned/settled state.

*Acceptance criteria:*
- `pap_*` tickets/trades minted by a Paper click do not drive the card's status to settled/Actioned — the card's sinking derivation excludes paper artifacts (paper is not an action that consumes the signal).
- The card MAY surface the papered state on the ticket line (e.g. a Paper chip) — informational only.

### US-6 — Kill switch

As an operator, I want the Paper button behind its existing flag so a bad paper path is a one-line revert.

*Acceptance criteria:*
- `GALLERY_MANUAL_PAPER_ENABLED = false` hides the button exactly as it does today; the feature ships with the flag set to `true`.

## Implementation Decisions

### Architecture

- **FE — rewire `GalleryCardActionsService.paperCard`.** The action maps the card's newest occurrence to a single `SignalPick` and calls the existing `SignalReviewService.generatePaperSignalTrades$` wrapper. The prior path — `stageCardTicket` → `liv_` ticket → `sendTicketToPaper` → `paperSignalOrder` — is removed from this action entirely; no `liv_` ticket is ever created. Retained unchanged: `isActionableRun`, `canTradeCard`, the session-reject guard, and `busyCardKeys`.
- **BE — `generatePaperSignalTrades` reads `st-config/optionsEnabledSymbols`** (singleton doc, `symbols` array) during the mint; a symbol absent from the set skips expression-ticket emission — group + stock trade only. The check is internal to the callable; the request shape `{ items: SignalPick[] }` is unchanged and every accept surface inherits the behavior.
- **Mint semantics are unchanged** (existing pipeline, verified): fractional `qty = 1000 / entryBar.c`; `entryFill` at `entryBar.c`; `governingVariant = DEFAULT_TRAILING_STOP_KEY` (`trailing-8`) with `CURATED_GOVERNING_POLICY`; idempotent on `signalDedupeKey`; position group emitted before member tickets so `origin.positionGroupId` links every member.
- **No new callables, no new collections, no config fields.** The earlier `$500`/`paperDollarAmount` sizing spec is dropped — the cohort's $1,000 notional is the canonical accept size (option legs price off `dollarAmount: 1000`).

### Card lifecycle

- **Paper artifacts are non-sinking.** The card's status derivation (`isActionedCard`/settled mapping over `findCardTickets`) must exclude `pap_*` tickets and paper trades — a minted cohort leaves the card `pending` with Trade/Reject intact. Implementation must verify how `pap_` tickets currently interact with the enrichment (they may already be excluded by the `liv_`-era status model, or need an explicit filter).
- **Papered detection is session-scoped.** The actions service keeps a `mintedSignalIds` set populated from this session's successful mints (dedupe key of the minted occurrence); `canPaperCard` disables Paper when the newest occurrence's key is present. Per-signal, not per-symbol. No persisted lookup — see Deferred.
- **Papered indication** — the disabled button + an informational "Paper" marker (ticket line or chip); exact affordance set in blueprint.

## Testing Decisions

### FE — gallery card actions

- Rewrite the `paperCard` suite in `gallery-card-actions.service.spec.ts` to the new contract: pick construction from the newest occurrence, mint-result → snackbar mapping (filled vs noon-pass vs error), busy-guard re-click, card stays actionable post-mint, Paper disabled for an already-minted signal while Trade/Reject stay enabled, guard rejection on non-actionable/rejected cards.
- Card enrichment specs: `pap_*` tickets do not sink the card (`isActionedCard`/status derivation excluding paper artifacts); session-scoped papered disable — mint adds the dedupe key to `mintedSignalIds`, disable is per-signal not per-symbol.
- Flip the existing `GALLERY_MANUAL_PAPER_ENABLED` visibility specs in `gallery-card.component.spec.ts` to assert the button renders on actionable cards.

### BE — stock-only gate

- Unit tests for the options-enabled gate in the mint path — enabled symbol emits the full expression set; non-enabled emits none — mirroring the dep-seam test style in `tests/functions/paper-trading/` (`eval-pass-cohort.test.ts` is the cohort semantics reference). Inject a stubbed enabled-set read; never let a test reach prod (`assertProdWritesAllowed` invariant).

## Out of Scope

- Fractional-share support for **live** orders on the order page — the stated impetus for this feature (RH supports fractional with stops); a separate effort.
- Changes to `SIGNAL_EXPRESSION_VARIANT_LISTS`, the curated governing policy, or the $1,000 cohort notional.
- Any change to the manual-ticket paper paths (`order-ticket` accept-as-paper, order-queue batch action) — they keep `paperSignalOrder`.

## Deferred

- **Cross-session "already papered" detection** (warm `mintedSignalIds` from persisted mints — e.g. a light papered-signal read over `paper-trading/trades` where `source=SIGNAL`). Deferred to Thread #1946 — Multi-Day Signal Lookback — the first surface where previously-minted signals can render. Until then the callable's dedupe is the only guard against cross-session re-mints, and it adopts rather than duplicates.
- Paper trading of manual (non-signal) tickets — the cohort is signal-anchored by definition.
- Options *strategy* tickets beyond what `SIGNAL_EXPRESSION_VARIANT_LISTS` already mints.

## Technical Context

- **Same-day signals:** option legs resolve at the noon-PT `expressionFillPass` via the live RH_MCP branch — staged tickets until then are by design.
- **Backdated signals:** inline drain uses SA partner pick-docs + AV EOD marks — no Robinhood session required.
- **Fill price is the signal bar's close**, not a live quote at click time (the cohort is backdated by design; for same-day signals the two coincide).
- No `accountNumber`/trading-config dependency — the paper cohort never stages a live-path ticket.

## Further Notes

### Reference sources

- Callable + prod deps: `functions/src/paper-trading/signal-trade-callables.ts`
- Mint (group, fractional qty, staged tickets, inline drain): `functions/src/paper-trading/passes/backfill-signal-trade.ts`
- Per-ticket fill (historical + live branches): `functions/src/paper-trading/passes/signal-expression-fill.ts`
- Cohort exit sweep + heal: `functions/src/paper-trading/exits/eval-pass.ts`
- FE wrapper: `SignalReviewService.generatePaperSignalTrades$` (`src/app/features/savant-trader/services/signal-review.service.ts`)
- Shipped-task docs: `docs/topics/553-paper-trading/553-1841-1847-CODE-REVIEW-PAPER-TRADING-paper-trading-infra.md`, `553-1932-1847-UAT-*.md`

### Glossary

- Position Group, Stock-Only Mint, Unfillable — `CONTEXT.md`.
