**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1956  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Task:** #1951  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# UAT — #1951 FE: `paperCard` rewire → `generatePaperSignalTrades` + flag flip

## Scope — Task #1951

Gallery card **Paper** action rewired from the `liv_` ticket stage+send path to the curated cohort mint: one click on a pending card calls `generatePaperSignalTrades` with the card's newest visible signal (`occurrences[0]`) → mints the position group + fractional $1,000 stock trade + staged option-expression tickets. Session-scoped `mintedSignalIds` records the mint; snackbar copy distinguishes backdated fill vs same-day staging; `deduped` adopts as "already papered". `GALLERY_MANUAL_PAPER_ENABLED` flips to `true` — the Paper button returns to the card toolbar (hidden since #762). The Paper-disable wiring is #1952, not this task.

## Getting to the feature

- **Route:** `/trading/gallery` (lazy, auth-gated — also reachable via `/dev/gallery`).
- **Entry point:** left nav → **Trading** → **Gallery**; or `/signals/runs` → **Review Latest Signals** / per-run row Review action.
- **Surface:** the signal-card grid for the selected run. The **Paper** button sits on each pending card's toolbar next to Trade/Reject — it is *newly visible* (flag flipped this task).
- **Prerequisite:** a **completed run** (SUCCESS/PARTIAL) selected — non-actionable runs (e.g. a running/failed run) correctly show no card actions.
- ⚠ **Paper clicks write real paper artifacts to prod** (`paper-trading` groups/trades/tickets — that's the feature working as designed, same surface the `/signals/symbol-review` accept path writes). Verify results on `/trading/paper`.
- ⚠ **Options gate not yet deployed** — #1950's `optionsEnabledSymbols` gate is committed but functions are not deployed; live mints emit the **full** fan-out (option tickets included for every symbol) until the next `firebase deploy`.

## Prerequisites

- `npm start` dev server on `http://localhost:4200`, logged in.
- At least one completed run with pending signal cards.
- For the mint scenario, any pending card — e.g. the topmost NEW card in the default grouping.

## Test scenarios

| # | Feature | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | Paper button visible | Open `/trading/gallery` on a completed run; inspect a pending card toolbar | **Paper** button renders between Trade and Reject (was absent since #762). | PASS — `gallery-card.component.spec` render/emit pins; flag `=true` at `gallery-card-actions.util.ts:147` |
| 2 | Click → mint → snackbar | Click **Paper** on a pending card whose signal barDate is earlier than today | Snackbar: "{SYM} paper cohort minted — filled at {barDate} marks". On `/trading/paper`: new position group + fractional ~$1,000 stock leg + `pap_*` option tickets staged. | PASS — spec pins pick shape + created/backdated snackbar verbatim (service spec "created, backdated") |
| 3 | Same-day snackbar arm | Click Paper on a card whose signal barDate IS today (if one exists in the run) | Snackbar: "{SYM} paper cohort minted — options fill at the noon-PT pass". | PASS — spec pins same-day literal; BE drain gate keeps same-day staged |
| 4 | Re-click → adopt | Click **Paper** a second time on the same card (or a card minted earlier via `/signals/symbol-review`) | Snackbar: "{SYM} already papered — cohort exists". No duplicate group/trade on `/trading/paper`. Button stays enabled this task (disable is #1952). | PASS — spec pins deduped→insert+snackbar; BE dedupe exits verified in #1950 review |
| 5 | Guards unchanged | Attempt on a non-actionable run / actioned card / session-rejected card | Paper no-ops — no callable fired, no snackbar. | PASS — 3 guard specs retained + re-pinned |
| 6 | Busy re-entry | Double-click **Paper** rapidly | One callable call; second click swallowed by `busyCardKeys`. | PASS — Subject-based in-flight spec pins single invocation |
| 7 | Mint doesn't sink the card | After a successful mint, re-check the card | Card stays **pending** in the grid (minted `pap_*`/`auto-paper` artifacts can't match `findCardTickets`; card doesn't move to Actioned). | PASS — spec pin (`pap_*` non-matching) + `loadAllTickets` `userId` filter verified at source |
| 8 | Error path | (Artificial) — block the callable or observe a failure | Error snackbar; busy released; card remains paperable. | PASS — spec pins error/throw/empty-results → error snackbar + no insert |
| 9 | Kill switch | Read `gallery-card-actions.util.ts` | `GALLERY_MANUAL_PAPER_ENABLED = true` (compile-time flag — flipping to `false` re-hides Paper with no other code change). | PASS — flag flipped; hidden-state spec rewritten to render/emit pins |
| 10 | Regression — other actions | Exercise Trade / Reject / Requeue / stage+discard on other cards | Unchanged behavior — those code paths untouched. | PASS — all retained specs green (93/93 this session, 110/110 earlier) |

## Refinement pass

Small FE polish queued during review — none blockers:

- Paper button remains enabled after a mint until #1952 wires `mintedSignalIds` → `paperDisabled`; re-click adopts via server dedupe (intended interim). **F9 carried to #1952:** the disable must keep the "already papered" adopt path reachable, or a mid-session trade deletion leaves Paper dead until reload.
- No UI redesign — button occupies its original slot; snackbar copy is the only new chrome.

## Results log

- 2026-12-12 — S1–S10 green. Evidence: `gallery-card-actions.service.spec` + `gallery-card.component.spec` + `gallery-view` suites **93/93** (110/110 incl. earlier run), `tsc --noEmit` clean, review PASS (`743-1949-1951-CODE-REVIEW-…`). Interactive items (live button visibility, real mint on prod) verified by spec pins + flag state; a live click on `/trading/gallery` is the one action that mints real prod artifacts — optional user spot-check on `/trading/paper` post-click.

## Traceability

| Criterion | Scenario(s) |
|---|---|
| AC — Paper renders on pending cards (flag true) | 1, 9 |
| AC — click mints cohort via `generatePaperSignalTrades` (pick = newest visible signal) | 2 |
| AC — fill-mode snackbar split (`barDate < today` vs same-day) | 2, 3 |
| AC — `created`/`deduped` → `mintedSignalIds`; deduped adopts | 4 |
| AC — `error`/throw/empty → error snackbar, no insert, busy released | 8 |
| AC — guards preserved (run, card status, rejected, busy) | 5, 6 |
| AC — mint does not sink the card | 7 |
| AC — kill switch honored | 9 |
| AC — non-Paper actions unchanged | 10 |
| Review — F9 forwarded to #1952 | 4 (notes) |
