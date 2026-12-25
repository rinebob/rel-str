**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2099  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2082  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-25  

# UAT — #2082: cross-session already-papered acknowledgement on gallery cards

## Scope

**Where this lives:** the **Gallery** page (`/trading/gallery`). Each
signal card has a **Paper** button that mints a paper-trade cohort for
the card's newest mintable signal.

**What this task added (#2082):** until now the Paper button only knew
about mints made *this* session — reload the page and a card you
papered an hour ago looked mintable again (clicking it relied on the
server's `deduped` backstop). The gallery now warms a claims map on
window load: **one** Firestore read of
`st-paper-trading/trades/items` filtered to `source == 'signal'`
(authed-readable; writes stay server-side). Returned `signalId`s —
`{SYM}_{signalType}_{barDate}` dedupe keys — union with session mints
in `mintedSignalIds`, so a card papered in any earlier session or run
arrives already claimed. The map is a `signalId → claim` shape on
purpose — #2007's per-occurrence join reads `tradeId`/`status` from it
later. Refresh paths force a re-read so mid-session mints made on other
surfaces (the symbol-review pane) surface too.

**In-gate fixes folded in (same live-bug cluster):**

- A **literal "null" tooltip** on every enabled Paper button — the
  `[title]` property binding stringified `null`. Now `[attr.title]`
  (null removes the attribute).
- A **dead Paper button** — `paperCard` silently returned when no
  *visible* occurrence was mintable (e.g. all-W cards, zone-family
  heads). Paper now disables with a "No mintable signal on this card"
  tooltip, and the programmatic guard shows a snackbar instead of
  dying silently.
- A claims map that could never un-claim (review finding): the warm
  now **replaces** on every read — a `deletePaperTrades`'d signal
  trade drops its claim on the next refresh.

**Explicitly not in scope:** per-occurrence (row-level) claims display
— the map is laid down for #2007; today the button state reads the
card-level mint key only.

Task acceptance criteria:
1. On window load, one Firestore query — `st-paper-trading/trades/items`
   where `source == 'signal'` (deviation from the AC's
   `signalBarDate >= windowStart`, documented on #2082: unbounded read
   is deliberate — claims are durable and #2007 needs old-row joins)
2. Returned `signalId`s warm `mintedSignalIds` as a `signalId → claim`
   map — closes the cross-session gap
3. Paper button shows the disabled/papered state when the card's
   mintable occurrence was papered in an earlier session/run
4. Trade acknowledgement verified live (prior-run tickets surface via
   `findCardTickets` → "View order progress" + `canTradeCard` sink)
5. Specs: warm-query legs + papered-badge legs

## Prerequisites

- Dev server already running; navigate within the app.
- At least one gallery card with an **enabled** Paper button (a
  mintable Trend-Rider signal — `D_ST_TREND_RIDER_V*` type on the
  head row). Under lookback-1 any card minted *today* works; lookback
  2–5 widens the pool.
- Optional: the Firebase console open on
  `st-paper-trading/trades/items` to watch a `source: 'signal'` doc
  appear/disappear — not required to verify.

## Getting to the feature

- Route: **`/trading/gallery`** (nav → Trading → Gallery).
- The Paper button sits in the card's action row (Trade · Paper ·
  Reject). Its disabled/hover state *is* the feature under test.

## Automated evidence

- `npx jest gallery-card-actions signal-review.service
  gallery-card.component gallery.facade --coverage=false` —
  **195/195 green** across 5 suites, including the new legs:
  - Service (3): anchor path + `source=='signal'` filter asserted on
    the query; docs → claims mapping (`signalId`/`tradeId`/`status`);
    docs missing `signalId` or `status` dropped.
  - Actions (8): warm seeds `mintedSignalIds`; session mint ∪ warmed
    claim union; session-guard skips repeat reads; `force` re-reads;
    failure re-arms; **forced re-read replaces** (deleted claim drops);
    `created` mint seeds `paperClaims`; `deduped` does not fabricate a
    status.
  - Card (2): disabled + "No mintable signal" tooltip when no visible
    mintable; **no `title` attribute** when actionable.
  - Facade (2): `warmPaperClaims(true)` on entry; forced on both
    refresh paths.
- `npx jest --coverage=false` — **374 suites / 25,260 tests green**.
- `npx tsc --noEmit` — clean on all touched files.
- **Prod probe (admin SDK, 2026-12-24):** `st-paper-trading/trades/items`
  where `source=='signal'` returned **165** trades; **162** carry
  top-level `signalId` in exact `{SYM}_{signalType}_{barDate}`
  dedupe-key form — the join key the card computes (`cardMintKey`).
  The 3 without `signalId` are correctly dropped by the service.

## Scenarios

### S1 — A card papered in an earlier session arrives claimed

- **Confirms:** AC1 + AC2 + AC3 — the cross-session warm actually
  disables Paper on a fresh page load.
- **Steps:**
  1. `/trading/gallery` — pick any card with an enabled Paper button
     (note the symbol). Click **Paper** → confirm the minted snackbar
     and Paper going disabled.
  2. **Hard-refresh the page** (F5) — the session's in-memory mint set
     is gone; only the ledger warm can restore the state.
  3. Find the same symbol's card. Hover its Paper button.
- **Expected:** Paper is **disabled** with tooltip *"Already papered —
  a paper trade exists for this signal"*. No second mint is possible.
- **Result:** ☑ PASS — user-verified 2026-12-25: mint → F5 → Paper disabled with the papered tooltip (tooltip leg re-run after the F3 wrapper fix)

### S2 — An enabled Paper button shows no tooltip (the "null" fix)

- **Confirms:** in-gate fix — the `null` arm no longer stringifies
  into a literal "null" tooltip.
- **Steps:**
  1. `/trading/gallery` — find any card with an **enabled** Paper
     button (not papered, has a mintable head row).
  2. Hover Paper for ~1s.
- **Expected:** **no tooltip at all** — nothing renders, and certainly
  not the word "null". (Disabled Paper buttons still show their
  explanatory tooltips — S3.)
- **Result:** ☑ PASS — user-verified 2026-12-25: enabled Paper hover shows nothing

### S3 — A card with no mintable visible occurrence shows Paper disabled

- **Confirms:** in-gate fix — the dead-click is gone; the disable is
  honest about *why*.
- **Steps:**
  1. `/trading/gallery` — set **Timeframe = W** in the header (weekly
     rows are non-mintable — only `D_ST_TREND_RIDER_V*` types mint).
     Any surviving card's visible rows are all W.
  2. Hover its Paper button.
  3. Alternatively (any timeframe): a card whose head row is a
     zone-family signal type has no mintable visible row either.
- **Expected:** Paper **disabled** with tooltip *"No mintable signal
  on this card"* — not an enabled button that silently does nothing.
- **Result:** ☑ PASS — user-verified 2026-12-25: Timeframe=W cards show disabled Paper + "No mintable signal" tooltip (post-F3)

### S4 — Refresh picks up a mint made on another surface

- **Confirms:** the forced re-warm — a mid-session mint from the
  review pane surfaces without a page reload.
- **Steps:**
  1. `/trading/gallery` — pick a card with an enabled Paper button
     (note the symbol — must be mintable: a `D_ST_TREND_RIDER_V*` row).
     Do **not** mint it here.
  2. Open that symbol's **signal-review pane** (click through to the
     symbol review for the same run) and mint the same signal there
     (its Paper button).
  3. Back on `/trading/gallery`, click the header **Refresh** button
     (not a browser reload).
  4. Hover the card's Paper button.
- **Expected:** after refresh the card's Paper is **disabled** with
  the "Already papered" tooltip — the forced warm picked up the
  review-pane mint.
- **Result:** ☑ PASS — user-verified 2026-12-25: review-pane mint surfaces on header Refresh — Paper disabled after re-warm

### S5 — Trade acknowledgement regression (prior-run tickets)

- **Confirms:** AC4 — the pre-existing ticket acknowledgement is
  unchanged by the claims work.
- **Steps:**
  1. `/trading/gallery` — find any card carrying a staged or live
     ticket from an earlier run/session (look for the **"View order
     progress"** link on the card).
  2. Confirm the card sinks to the **Actioned** section when its
     order is live (non-staged, non-terminal).
- **Expected:** tickets still surface exactly as before — "View order
  progress" renders and live-order cards sit in Actioned; the claims
  warm affects only the Paper side.
- **Result:** ☑ PASS — user-verified 2026-12-25: prior-run tickets still show "View order progress" + Actioned sink

## Manual UI/UX refinement pass

- [x] Tooltip copy reads honestly on all three Paper states —
      *papered* ("Already papered — a paper trade exists for this
      signal"), *no-mintable* ("No mintable signal on this card"), and
      *actionable* (no tooltip at all).
- [x] Disabled Paper's affordance reads consistently with the
      Reject/Trade disabled states on the same card row.
- [x] No visual flicker of enabled→disabled on page load for already-
      papered cards (the warm resolves during window enumeration;
      acceptable to flicker briefly — note if it reads as a bug).
- **Result:** ☑ PASS — user-verified 2026-12-25

## Findings

- Two in-gate findings were already remediated during review
  (merge→replace claims map; mint-seed into `paperClaims`).
- **F3 — disabled Paper button shows no tooltip (fixed in-gate,
  2026-12-24).** User reported hover on a disabled Paper shows the
  `not-allowed` cursor but no tooltip. Cause: native `title` doesn't
  fire on a `disabled` `<button>` — Chrome doesn't hit-test disabled
  controls, so the title tooltip never surfaces (the cursor still
  shows because `cursor: not-allowed` applies to the element's box).
  Fix: the reason text moved to a `<span class="paper-wrap">` wrapper
  — `[attr.title]` on the wrapper fires on hover regardless of the
  inner button's disabled state. Specs updated to assert the wrapper
  carries the title. 235/235 card+view tests green.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — one `source=='signal'` ledger read on window load | S1 (behavioral), automated service spec |
| AC2 — claims warm `mintedSignalIds` as `signalId → claim` map | S1, automated actions spec |
| AC3 — Paper disabled when mintable occurrence was papered earlier | S1, S4 |
| AC4 — Trade ack verified live (prior-run tickets) | S5 |
| AC5 — warm-query + papered-badge specs | Automated evidence |
| In-gate — "null" tooltip removed | S2 |
| In-gate — non-mintable dead click → disabled + snackbar | S3 |

## Regression / smoke

- [x] Trade still stages tickets on mintable cards (S5 neighbor —
      click Trade on an enabled card, dialog opens).
- [x] Reject/Restore unchanged on the same card row.
- [x] Lookback pick still re-enumerates cards without errors (the
      claims warm is session-guarded — lookback flips are free).
- [x] Full suite green — 25,260 at review re-run.

## Verdict

☑ **PASS** — all live scenarios user-verified 2026-12-25; the one
in-gate finding (F3 — disabled-button tooltip) was remediated during
the round and re-verified.

## Results log

- 2026-12-25 — live UAT: F3 (disabled Paper button can't fire its own
  title tooltip) fixed in-gate via the `.paper-wrap` title wrapper;
  user re-verified S1–S5 + refinement pass. Verdict: PASS.
- 2026-12-24 — automated evidence green (195/195 focused, 25,260 full
  suite, tsc clean). Prod ledger probe verified 162/165 signal trades
  joinable by `signalId`. Live scenarios pending user execution.
