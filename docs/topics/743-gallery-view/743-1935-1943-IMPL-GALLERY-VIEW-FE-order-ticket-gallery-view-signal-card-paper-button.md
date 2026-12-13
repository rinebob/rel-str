**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1943  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Implementation Plan — FE: Signal Card Paper Trade Button

## Architecture overview

Rewire the existing flag-hidden Paper action to the curated cohort mint, then layer session-scoped "papered" state on top.

Click path: `gallery-card.component` emits `{type:'paper', card}` → `gallery-view.component` → `GalleryCardActionsService.paperCard(card)` → maps `card.occurrences[0]` (newest — the list is `barDate` descending) to `SignalPick {symbol, signalType, signalBarDate: barDate}` → `SignalReviewService.generatePaperSignalTrades$({items:[pick]})` → `MintResult` → snackbar + `mintedSignalIds`.

Two feedback dimensions the FE derives itself (MintResult carries neither): `status: 'created'|'deduped'|'error'` from the result, and fill-mode from `signalBarDate < today (PT market date)` — a past signal's cohort drains inline (filled now), a same-day signal's expression tickets stay staged for the noon-PT `expressionFillPass`.

Session-scoped papered state: `mintedSignalIds` (a `signal<Set<string>>` of `signalDedupeKey`s) in the actions service, populated on `created`/`deduped` results. The card component's `paperDisabled` gets a papered input — page computes membership and passes it down (dumb-view convention; the component never reaches into stores). `pap_*` artifacts never reach `OrderTicketStore` (`loadAllTickets` filters `userId == real user`; minted tickets carry `'auto-paper'`), so the card cannot sink — verify with a spec, no exclusion filter expected.

## Boundary

- IN: `paperCard` rewrite on the actions service; `GALLERY_MANUAL_PAPER_ENABLED = true`; `mintedSignalIds` + `canPaperCard`-style disable wiring (service set → page → card input); snackbar copy; spec rewrites.
- NOT: BE mint internals (BE Blueprint); `tradeCard`/`rejectCard`/`requeueCard`/`stageCardTicket`; the ticket-status model (`isActionedCard`, `findCardTickets`); cross-session papered detection (Thread #1946); `sendTicketToPaper`/`paperQuantityFor`/`paperSignalOrder` — untouched, still used by the order-queue/ticket paper paths.
- Removed-from-this-path only: `paperCard` no longer calls `stageCardTicket`/`sendTicketToPaper` — no `liv_` ticket staged, so no `accountNumber` requirement and no quantity/dollar sizing.

## Files

```
src/app/features/savant-trader/stores/gallery-card-actions.service.ts            — modified: paperCard rewrite + mintedSignalIds set + papered check
src/app/features/savant-trader/stores/gallery-card-actions.service.spec.ts       — spec: rewritten paperCard suite
src/app/features/savant-trader/utils/gallery-card-actions.util.ts                — modified: flag → true; `papered`/`canPaperCard` util if it lands here
src/app/features/savant-trader/components/gallery-card/gallery-card.component.ts — modified: papered input folds into paperDisabled
src/app/features/savant-trader/pages/gallery-view/gallery-view.component.ts      — modified: pass papered membership into each card
src/app/features/savant-trader/pages/gallery-view/gallery-view.component.spec.ts — spec: button renders; disabled on papered signal
src/app/features/savant-trader/services/signal-review.service.ts                 — read-only: `generatePaperSignalTrades$` wrapper (line ~76)
shared/paper-trading-ids.ts                                                    — read-only: `signalDedupeKey` (line ~80)
shared/paper-trading-contracts.ts                                              — read-only: `SignalPick`, `MintResult`, `GeneratePaperSignalTradesRequest`
```

## Modules

### 1. `stores/gallery-card-actions.service.ts` — `paperCard` (rewritten)

Keeps the existing guard spine: `isActionableRun()` + `canTradeCard(card)` + `runId` + `busyCardKeys` re-entry block + `rejectedCards` stale-snapshot check. New body:

```ts
const occ = card.occurrences[0]; // newest — barDate descending
const pick: SignalPick = { symbol: occ.symbol, signalType: occ.signalType, signalBarDate: occ.barDate };
const res = await firstValueFrom(this.signalReview.generatePaperSignalTrades$({ items: [pick] }));
const r = res.results[0];
```

Result handling: `created`/`deduped` → add `signalDedupeKey(...)` to `mintedSignalIds`, snackbar per fill-mode (`created` + backdated → "{SYM} paper cohort minted — filled at {barDate} marks"; `created` + same-day → "{SYM} paper cohort minted — options fill at the noon-PT pass"; `deduped` → "{SYM} already papered"); `error` → error snackbar, no set insert. Callable throw (unauthenticated/internal) → same catch shape as today.

New state: `private readonly _mintedSignalIds = signal(new Set<string>())` + readonly `mintedSignalIds` — mirrors `_busyKeys`/`_rejectedByRun` session-map conventions; NOT run-scoped (a minted cohort is durable — the set survives run switches within the session).

### 2. `components/gallery-card/gallery-card.component.ts` + `pages/gallery-view` — papered disable (modified)

Card component gains a `papered` input (or folds membership into the existing disabled-input pattern — match how `actionsDisabled`/`actionBusy` arrive); `paperDisabled` ORs it in. Page computes `signalDedupeKey(card.occurrences[0].symbol, occ.signalType, occ.barDate)` ∈ `actions.mintedSignalIds()` per card. Disabled button is the visible "papered" indication (title/tooltip copy decided in impl — keep it cheap, no new chip unless trivial).

### 3. `utils/gallery-card-actions.util.ts` — flag flip (modified)

`GALLERY_MANUAL_PAPER_ENABLED = true`. Update the flag's doc comment — the disable reason ("auto-paper ingest captures every in-scope signal") no longer applies; the flag remains as a kill switch for the cohort-mint path.

## Contracts

- `SignalPick = { symbol, signalType, signalBarDate }` — `shared/paper-trading-contracts.ts`. Card → pick: `card.occurrences[0]` fields map directly (`barDate` → `signalBarDate`).
- `MintResult = { signalId, tradeId?, status: 'created'|'deduped'|'error', error? }` — positional to `items` (single item → `results[0]`).
- `signalDedupeKey(symbol, signalType, barDate)` — `shared/paper-trading-ids.ts:80`. THE `mintedSignalIds` key — do NOT substitute `stSignalOccurrenceId` (`{SYM}_{barDate}_{signalType}`); the layouts differ by design.
- Callable `GENERATE_PAPER_SIGNAL_TRADES` via `signal-review.service.ts:76` — auth required; `invalid-argument` on bad pick = caller bug, do not retry.

## Decisions

- **Cohort callable over `paperSignalOrder`** — user-directed: mint the full curated cohort (group + stock + expressions), identical to a signal-review accept. Rejected: single-stock paper send — loses the expression legs the user wants priced.
- **Session-scoped `mintedSignalIds` on the actions service** — same session-map pattern as `_rejectedByRun`; covers every realistic current-day case (the only way a signal gets papered today is this session's click). Rejected: persisted cross-session read — deferred to Thread #1946 (first surface where previously-minted cards can render).
- **Papered input through the page, not a store read in the card component** — dumb-view convention: the page coordinates stores, the card stays pure.
- **No exclusion filter for `pap_*` sinking** — minted tickets carry `userId: 'auto-paper'` and never enter `OrderTicketStore`; a spec pins the invariant rather than defending a path that can't fire.

## Sequence / phases

- FE-1 — `paperCard` rewire: pick → callable → result snackbars + `mintedSignalIds` insert; flag flip; `liv_`-path removal from this action.
- FE-2 — papered state: `papered` input → `paperDisabled`; page wiring; `pap_*` non-sinking spec.

FE-2 depends on FE-1 (the set only exists once mints land).

## Prior art / regression

- `stores/gallery-card-actions.service.spec.ts` — existing `paperCard` suite to rewrite; `withBusy`/reject-guard specs to imitate.
- `signal-review` accept flow — same callable, same pick shape; the gallery accept must be indistinguishable at the BE.
- Regression surface: `tradeCard`, `rejectCard`, `requeueCard`, `stageCardTicket`, `discardStagedTicket` untouched; `paperQuantityFor`/`sendTicketToPaper`/`paperSignalOrder` untouched (other consumers keep them).
- jest conventions: `jest.fn()` over jasmine APIs; `async` tests + `setTimeout(0)` macrotask flush (no `fakeAsync`+`firstValueFrom`); stub Firebase injection tokens or mock `SignalReviewService` (preferred — matches `ConfigService` mocking in the file).

## Verify relay

```text
npx jest src/app/features/savant-trader/stores/gallery-card-actions.service.spec.ts src/app/features/savant-trader/pages/gallery-view/gallery-view.component.spec.ts --coverage=false
```

## Risks / open seams

- Cross-session papered detection absent by design — reload + re-click adopts via dedupe (`status: 'deduped'` → "already papered" snackbar), never double-mints. Real fix ships with Thread #1946.
- `signalBarDate` vs "today" uses PT market-date semantics — reuse the existing `en-CA`/PT date convention used elsewhere in the feature rather than inventing a new one.
- `MintResult` does not say whether the mint was stock-only — acceptable; the snackbar doesn't claim option counts.
