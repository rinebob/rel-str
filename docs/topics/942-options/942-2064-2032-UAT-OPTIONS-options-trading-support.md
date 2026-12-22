**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2064  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2032  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-21  
**Last Updated:** 2026-12-21  

# UAT — F1: spread leg store + ticket model + manual leg builder + mode switcher (#2032)

## Scope

FE Blueprint Phase A: the Option tab gains a second construction mode —
**Spread** — beside the existing single-leg ticket. Spread mode presents
a two-row leg builder (per-row Buy/Sell pills, Call/Put pills,
expiration + strike picks from the live chain), resolves each row to a
tradable OCC contract via the same `get_option_instruments` plumbing the
single-leg ticket uses, and stages a two-leg `OptionOrderTicket` (legs
ordered [long, short], `legIn.phase = 'pending'`) through
`OrderTicketStore`. Structure validation blocks staging with named
messages; a card-seeded tab additionally enforces the
one-live-option-order-per-card rule. Param builder (F2), templates
(F3), submit gates (F4), leg-in execution (F5), resume (F6) are **out
of scope**.

Task acceptance criteria:
1. Option tab shows a Single leg | Spread mode switch; spread mode
   presents a two-row leg builder reusing contract-pick utils.
2. Validation blocks staging unless: 2 legs, same type+expiration,
   opposite sides, both `to_open`, CDS long.strike < short.strike /
   PDS long.strike > short.strike — each violation a named message.
3. Staging a valid pair produces a STAGED `OptionOrderTicket` with both
   legs and `legIn.phase='pending'`, persisted via OrderTicketStore.
4. `OptionOrderTicket` docs without `legIn` load unchanged.
5. Single-leg path is regression-identical.

Review-round fixes this UAT also confirms: post-destroy discard guard on
the stage path; side flip preserving the resolved contract; the
manual-only Swap sides affordance; per-expiration instrument fetch
isolation.

## Prerequisites

- Signed-in session on the dev server (the app gates order entry behind
  auth + a configured trading account — `tradingConfig.accountNumber`
  must be set, as it is for everyday manual order staging).
- A liquid underlying with weekly options — **QQQ** is used in every
  scenario (its chain reliably carries ≥2 strikes per expiration).
- Strike picks are read off the live chain dropdown — no hardcoded
  strikes are needed; where a scenario says "first/second/third strike",
  pick exactly that position in the Leg's Strike dropdown.
- The dev server is already running (`http://localhost:4200`). Do NOT
  start a server.
- Session-created STAGED tickets are discarded automatically when the
  ticket dialog closes without submitting — scenario cleanup is built
  in; nothing to delete afterward unless a ticket is submitted (none of
  these scenarios submit).

## Getting to the feature

Route: `/trading/gallery` (nav: **Savant Trader → Gallery**) for the
card-seeded path; the **New Order** button in the app header (top-right,
`data-testid="new-order-btn"`) for the manual path. Surface: the ticket
dialog — pick the **Option** tab (right-hand tab in the dialog tab bar),
then the **Single leg | Spread** pill switch at the top of the Option
pane.

## Automated evidence (executed this session)

- `npx jest --coverage=false --testPathPatterns="spread-order|spread-leg|spread-ticket|option-order-ticket|order-ticket-st-mapper|gallery-ticket-dialog"` — 7 suites / 212 tests green (2026-12-21)
- `npx jest --coverage=false` — full suite 370/370 suites, 24,922 tests green (2026-12-21)

## Scenarios

### S1 — Mode switch + two-row builder renders (manual)
- **Confirms:** AC1 — the mode switch exists on the Option tab; spread
  mode shows two leg rows; staging is blocked by named violations on an
  empty draft.
- **Steps:**
  1. Click **New Order** in the header.
  2. In the ticket dialog, select the **Option** tab.
  3. Type a symbol into the ticket's symbol field: `QQQ`.
  4. Click the **Spread** pill (`data-testid="mode-spread"`).
- **Expected:** the dialog visibly widens (640px → 760px); two side-by-side
  leg cards render — "Leg 1 — Long" and "Leg 2 — Short"; each row shows
  Buy/Sell pills, Call/Put pills, an Exp dropdown, a Strike dropdown
  (disabled until type+exp picked), and a Contract status line; a
  validation list names the missing picks ("Leg 1: pick call or put",
  "Leg 2: pick a strike", …); the **Stage Spread Ticket** button is
  disabled.
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S2 — Leg picks resolve to OCC contracts (manual)
- **Confirms:** contract resolution per row via the existing
  contract-pick plumbing.
- **Steps:** on the same dialog, Leg 1: click **Call** → pick the
  first listed expiration → pick the first listed strike. Leg 2:
  **Call** → same expiration → the third listed strike.
- **Expected:** each row's Contract line shows a resolved OCC id
  (e.g. `QQQ270115C00560000`-shaped); the summary reads "Call debit
  spread" with a Width readout; no validation messages; **Stage
  Spread Ticket** becomes enabled.
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S3 — Stage a CDS → STAGED ticket with legIn pending (manual)
- **Confirms:** AC3 — the staged doc carries two legs [long, short] and
  `legIn.phase='pending'`.
- **Steps:** from S2's state click **Stage Spread Ticket**; observe the
  toast ("QQQ spread staged — {longOcc} / {shortOcc}"). Then verify the
  persisted doc: Firebase console → Firestore → `st-order-tickets` →
  the doc id starting `QQQ-OPT-SPR-CDS-`.
- **Expected:** toast fires; the doc exists with `status: STAGED`,
  `terms.legs` = 2 entries (first `side:'buy'`, second `side:'sell'`,
  both `positionEffect:'open'`), and `legIn: { phase: 'pending',
  legs: { long: {} }, attempts: 0 }`. Close the dialog — the STAGED doc
  is auto-discarded (discard-on-close).
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S4 — Named validation blocks bad structures (manual)
- **Confirms:** AC2 — each structural violation produces its own named
  message and keeps Stage disabled.
- **Steps:** reopen the dialog (New Order → Option → `QQQ` → Spread).
  Drive each row's picks as below and read the validation list after
  each configuration:
  a. Leg 1 Call long-strike **above** Leg 2's (e.g. Leg 1 third listed
     strike, Leg 2 first listed strike) → expect
     "the long strike must be below the short strike".
  b. Flip Leg 2's side pill to **Buy** → expect an opposite-sides
     violation named.
  c. Pick different expirations on the two rows → expect a
     same-expiration violation named.
  d. Pick Call on one row and Put on the other → expect a same-type
     violation named.
- **Expected:** each configuration surfaces its own named message and
  the Stage button stays disabled.
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S5 — Swap sides affordance (manual only)
- **Confirms:** the IMPL-§1 manual mutator is reachable; flipping both
  sides inverts the structure and validation catches it.
- **Steps:** on a resolved CDS draft (repeat S2), click **Swap sides**
  (`data-testid="swap-sides-btn"`).
- **Expected:** Leg 1 becomes "Short", Leg 2 "Long"; the resolved
  contracts stay displayed (side is not contract identity); the kind
  badge drops and the strike-order violation is named (a sell-low /
  buy-high shape is not a debit spread).
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S6 — PDS path (manual)
- **Confirms:** put debit spread construction + staging.
- **Steps:** fresh dialog → `QQQ` → Spread; both rows **Put**; Leg 1
  strike **higher** than Leg 2's (e.g. Leg 1 third listed, Leg 2 first
  listed).
- **Expected:** badge reads "Put debit spread"; Stage enabled; staging
  mints a `QQQ-OPT-SPR-PDS-…` doc with the long put first.
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S7 — Mode toggle preserves in-progress state (manual)
- **Confirms:** US-1 — switching modes never destroys draft state, in
  both directions.
- **Steps:** build a resolved CDS draft (S2) → click **Single leg** →
  make a pick there → click **Spread** again.
- **Expected:** the spread draft (all four picks + both resolved
  contracts) is intact; switching back to Single leg likewise preserves
  its draft.
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S8 — Card-seeded spread mode + live-ticket block (card path)
- **Confirms:** spread mode is available on card-seeded Option tabs and
  the one-live-option-order-per-card rule applies.
- **Steps:** `/trading/gallery` → pick any card in the active run →
  Trade action → Option tab → Spread.
- **Expected:** the builder renders identically; **Swap sides is not
  shown** (manual-only); if the card already has a live option ticket,
  staging is blocked with "a live option order already exists for this
  card". A staged spread carries the card's `signalContext`/`decisionIds`
  (checkable in the doc).
- **Result:** ☑ PASS — user-reported on the dev server, 2026-12-21

### S9 — Backward-compat hydrate (automated + spot check)
- **Confirms:** AC4 — tickets without `legIn` load unchanged.
- **Steps:** covered by the mapper spec round-trip
  (`order-ticket-st-mapper.spec.ts` — doc without `legIn` hydrates to a
  ticket with `legIn === undefined`); spot check: open an existing
  staged single-leg ticket in the ticket queue — it loads and renders
  as before.
- **Expected:** no regressions on existing tickets.
- **Result:** ☑ PASS — user-reported 2026-12-21 (existing single-leg STAGED tickets load unchanged at `/trading/live`); mapper round-trip spec green

## Manual UI/UX refinement pass

- Mode pills visually consistent with the dialog's existing tab/pill
  language; 760px width — both leg cards readable side-by-side, no
  horizontal scroll, dialog never grows taller than the single-leg view.
- Validation list renders inline (not a toast); messages are readable,
  specific, and disappear as soon as the draft is fixed.
- Loading states: expirations "Loading…", per-row "Resolving…" while a
  contract resolves; chain-load error shows the retry button.
- Dark theme + density consistent with the single-leg Option tab.
- Keyboard: pills and selects are focusable/operable via keyboard.
- **Result:** ☑ PASS — two findings raised 2026-12-21, both fixed in-gate (see Findings) and user-confirmed on the running app ("much better").

## Findings

1. **Pill groups render as two stacked containers** — the mode/side/type
   pill groups showed a rounded outer frame AND per-button borders (the
   component `.pill` chrome overriding the DS `pill-toggle` mixin's
   transparent pill). Fixed by deleting the local `.pill` chrome in both
   `option-order-ticket.component.scss` and
   `spread-order-pane.component.scss` — the DS segmented control now owns
   the look (same as every other pill group in the app). User confirmed.
2. **Expiration options show no DTE** — the spread expiration dropdowns
   listed bare ISO dates. Fixed: options now render `{date} · {N}d`
   (calendar days-to-expiry, computed against today). Covered by a new
   pane spec asserting the `· NNd` label. User confirmed.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — mode switch + two-row builder reusing contract-pick utils | S1, S2, S8 |
| AC2 — named validation (2 legs, same type/expiry, opposite sides, to_open, CDS/PDS ordering) | S1, S4, S5 |
| AC3 — STAGED ticket + legIn.pending persisted | S3, S6 |
| AC4 — docs without legIn load unchanged | S9 |
| AC5 — single-leg regression-identical | S7 + regression smoke below |
| Review fix — post-destroy discard guard | S3 (close-after-stage path is the discard path) |
| Review fix — side flip keeps contract; manual-only swap | S5, S8 |
| Review fix — dialog widens 760px, never taller | S1 + refinement pass |

## Regression / smoke

- `npx jest --coverage=false` — full suite (single-leg ticket specs are
  the regression net — all 76 option-order-ticket specs green)
- Single-leg Option tab: pick a contract and stage a single-leg ticket
  as before — unchanged behavior.
- Equity tab on the same dialog — untouched by this change.

## Verdict

PASS — S1–S9 green (user-executed on the dev server), refinement pass
confirmed post-fix, automated acceptance green (targeted 7/213; full
suite 370/370 / 24,922+). Two refinement findings fixed in-gate and
user-verified.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-21 | #2032 | user + agent | PASS | S1–S8 user-reported; S9 queue spot check confirmed; 2 refinement findings (pill chrome, DTE labels) fixed + confirmed |
