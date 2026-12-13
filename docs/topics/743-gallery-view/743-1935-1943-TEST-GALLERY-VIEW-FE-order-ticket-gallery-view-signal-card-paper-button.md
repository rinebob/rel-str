**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1943  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Test Plan — FE: Signal Card Paper Trade Button

## Scope

Two FE tasks: FE-1 (`paperCard` rewire to `generatePaperSignalTrades` + flag flip) and FE-2 (session-scoped papered disable). Covers US-1, US-2, US-4, US-5, US-6 — the stock-only BE gate (US-3) is covered by the BE TEST plan.

## E2E User Journeys

- Gallery page, actionable card → click **Paper** → single callable fire → snackbar reports outcome; card stays in the actionable grid with Trade/Reject enabled; Paper shows disabled.
- Paper a card with a past `barDate` → "filled at {barDate} marks" snackbar; paper a same-day card → "options fill at the noon-PT pass" snackbar.
- Paper a card, navigate away/back in-session → Paper stays disabled on that card (set persists).
- Manual only — dev-server eyeball during UAT; no Playwright harness for this surface.

## Integration Tests

- `paperCard` → `SignalReviewService.generatePaperSignalTrades$` — mock the service, assert request shape `{items:[{symbol, signalType, signalBarDate}]}` built from `card.occurrences[0]`; verify the card's newest occurrence is used when a card carries multiple occurrences (D + W or two bar dates).
- Page → card component: `mintedSignalIds` membership → `papered` input → `paperDisabled` — a card whose newest-occurrence dedupe key is in the set renders Paper disabled while Trade stays enabled.

## Unit Tests

Rewrite the `paperCard` describe in `stores/gallery-card-actions.service.spec.ts`:

- **Pick construction:** `occurrences[0]` (barDate-descending newest) → `{symbol, signalType, signalBarDate: barDate}`; `card.direction` never reaches the pick (server resolves side from the `st-signals` doc).
- **Success — created:** `mintedSignalIds` gains `signalDedupeKey(symbol, signalType, barDate)`; snackbar text distinguishes backdated-fill vs same-day-staged by comparing `signalBarDate` to PT today.
- **Deduped:** set insert + "already papered" snackbar — the adopt path, not an error.
- **Error result:** `status:'error'` → error snackbar, NO set insert (button stays enabled — a failed mint isn't papered).
- **Callable throw:** `unauthenticated`/`internal` → error snackbar, no set insert, busy key released.
- **Guards unchanged:** non-actionable run, `canTradeCard` false, session-rejected card, in-flight `busyCardKeys` → no callable fire.
- **No liv_ staging:** `stageCardTicket`/`sendTicketToPaper`/`configService.ensureConfig`/`priceService` never invoked by `paperCard` — spy-assert zero calls (pins the accountNumber-exemption + no-staging decision).
- **Non-sinking:** after a mint, `enrichGalleryCards`/status derivation leaves the card `pending` — and a spec pinning that `pap_*` tickets (userId `'auto-paper'`) are absent from `loadAllTickets`'s user filter so `findCardTickets` can't match them (verify-then-pin, per IMPL).
- **Per-signal keying:** two cards, same symbol, different occurrences → papering one leaves the other's Paper enabled; a new same-symbol occurrence with a different `barDate`/`signalType` dedupe key is paperable.
- `gallery-card.component` — `paperDisabled` true when `papered` input set (even with `canTradeCard` true); `tradeDisabled`/`rejectDisabled` unaffected.
- `gallery-view.component.spec.ts` — flag flipped: Paper button renders on an actionable card; hidden when the util flag is stubbed false.

## Test Seams

- Service level: mock `SignalReviewService` (preferred — matches `ConfigService`/`TicketStore` mocking in the file) + `Firestore`/`Auth`/`Functions` stub tokens where init requires.
- Util level: `canTradeCard`/`papered`-membership pure functions — direct unit specs.
- Component level: inputs only (`papered`, `actionsDisabled`, `actionBusy`) — no store injection in the card component.

## Test data / fixtures

- Card fixtures already in `gallery-card-actions.service.spec.ts` — reuse the pending-card fixture; add a multi-occurrence variant (`occurrences: [{barDate:'2026-12-11',...},{barDate:'2026-12-10',...}]`) to pin newest-first pick selection.
- `MintResult` fixtures: `{signalId:'XYZ_trend-rider-d_2026-12-11', tradeId:'...', status:'created'}` / `{... status:'deduped'}` / `{... status:'error', error:'msg'}`.
- Dedupe key example: `signalDedupeKey('AMD','trend-rider-d','2026-12-11')` → `'AMD_trend-rider-d_2026-12-11'` (assert format via the shared fn, not a literal, where possible).

## Existing Test Coverage

- `gallery-card-actions.service.spec.ts` — current `paperCard` suite targets the `liv_`-staging path; rewritten wholesale, guard specs retained.
- `gallery-view.component.spec.ts` — flag-visibility specs currently assert Paper hidden; flip to assert rendered.
- `findCardTickets`/enrichment specs — status-model coverage; add the `pap_*`-non-match pin.

## Edge Cases

- Re-click while in flight → busy guard, second callable never fires.
- Re-click after session reload on a previously-minted card → callable dedupes → `deduped` snackbar; set repopulates from the response (button disables after the adopt, even though it rendered enabled).
- Card with zero occurrences → `paperCard` no-ops (occurrences[0] undefined → guard) — can a pending card even render without occurrences? Pin the guard regardless.
- `results[0]` missing (empty `results`) → treated as error path, no set insert.
- Non-actionable run (`isActionableRun` false — e.g., historical run view) → Paper hidden/disabled as today.

## Verify relay

```text
npx jest src/app/features/savant-trader/stores/gallery-card-actions.service.spec.ts src/app/features/savant-trader/pages/gallery-view/gallery-view.component.spec.ts src/app/features/savant-trader/components/gallery-card --coverage=false
```
