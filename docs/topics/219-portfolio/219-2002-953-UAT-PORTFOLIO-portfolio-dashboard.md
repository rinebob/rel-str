**Topic:** Portfolio Dashboard  
**Topic Slug:** portfolio-dashboard  
**Thread:** Extend Gallery UI to Portfolio Page  
**Thread Slug:** portfolio-gallery-view  
**Issue:** #2002  
**Thread Parent:** #926  
**Topic Parent:** #219  
**Task:** #953  
**Domain:** PORTFOLIO  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-18  

# UAT — position card actions + open-orders popup (#953)

## Scope

Task #953 wires the position-card action row on `/portfolio-v2`:

- **Close** and **Stop** buttons dispatch the v1 dashboard dialogs on
  the identical data contracts (Close → `ClosePositionDialogComponent`;
  Stop → `StopLossDialogComponent` in update or add mode by protection
  state).
- **Orders** opens a read-only hover/focus popup listing the symbol's
  live orders classified by the badge's own stop predicate.
- **Add / Detail** remain disabled stubs.
- Dialog `close(true)` reconciles — full refresh for Close, silent
  orders-scope reconcile for Stop.

Card meta, badges, grouping, and card charts were covered by
`219-969-951-UAT-…` and `219-976-952-UAT-…`.

## Prerequisites

- Dev server already running at `http://localhost:4210` — do not start
  anything; all steps run against the live app.
- Logged in; an agentic-enabled account selected with ≥2 live equity
  positions.
- At least one card showing the **PROTECTED** badge and one showing
  **UNPROTECTED** — pick by badge; the scenarios name the card
  characteristic, not a symbol.
- For the confirm-mutation scenarios (S6/S7): a position and stop
  order you are genuinely willing to mutate — these place real broker
  orders. If nothing is safely mutable, run the dismiss legs and mark
  the confirm legs SKIP with the reason.
- Chrome DevTools optional (S11's stale-card edge is otherwise
  unobservable).

## Getting to the feature

- Navigate directly to `http://localhost:4210/portfolio-v2`.
- There is **no nav-menu entry** — the route is URL-reachable only
  (promotion is deferred to #178).
- You land on the position gallery: summary strip + header controls,
  then a card grid — one card per live equity position.
- The action row sits between the meta block and the chart cell:
  `Close · Stop · Add · Detail · Orders`.

## Automated evidence

- `npx jest position-peak position-cards position-card portfolio-gallery --coverage=false` — 9/9 suites, **180 tests green** (orders popup, dialog contracts, facade seams, label builder).
- `npx jest portfolio-dashboard --coverage=false` — 37/37 suites, **763 tests green** (includes the v1 dashboard touched by the `peakContextFor` extraction).
- Full repo suite at review: 363/363 suites, 24,465 green.

## Scenarios

### S1 — Orders popup on hover, classified rows

**Feature:** read-only Orders hover panel; stop/limit classification
shares the badge predicate.

**Starting state:** flat grid (Group = None).

**Steps:**

1. Find a **PROTECTED** card (its Orders button reads `Orders (N)`).
2. Hover the Orders button.

**Expected:**

- A small non-modal panel opens above the button.
- The protective stop is first and styled distinctly:
  `STOP @ $<trigger> · <qty>`
  (a stop-limit protection reads
  `STOP LIMIT @ $<trigger> / $<limit> · <qty>`).
- Any other orders on the same symbol follow:
  `<TYPE> <SIDE> <qty> @ $<price>` (e.g. `LIMIT SELL 5 @ $170.00`).
- The panel contains no buttons/inputs.
- Moving the mouse off the anchor closes it.

**Result:** PASS — user-reported 2026-12-17

### S2 — Orders popup keyboard parity + Escape

**Feature:** focus parity for the hover panel.

**Steps:**

1. With the mouse off the card, Tab until the Orders button on the
   same card has focus — the panel opens.
2. Press `Escape` — the panel closes while focus stays on the button.
3. `Shift+Tab` away — panel stays closed.

**Expected:** identical open/close behavior to hover; Escape dismisses
without moving focus.

**Result:** PASS — user-reported 2026-12-17

### S3 — Orders popup empty state

**Feature:** zero-order rendering.

**Steps:**

1. Find an **UNPROTECTED** card whose Orders button reads plain
   `Orders` (no count).
2. Hover or focus it.

**Expected:** the panel opens showing `No open orders`.

**Result:** PASS — user-reported 2026-12-17

### S4 — Close dialog opens on the v1 contract, dismiss is a no-op

**Feature:** Close dispatch — `{position, currentPrice, accountNumber}`.

**Steps:**

1. Click **Close** on any card.
2. Inspect the dialog: position symbol + quantity match the card,
   current price is populated, and the framing is the same dialog the
   v1 positions table opens.
3. Press **Cancel** / click outside.

**Expected:** dialog opens populated; dismissal closes it silently —
no grid refresh, no loading state.

**Result:** PASS — user-reported 2026-12-17

### S5 — Stop dialog: update mode on PROTECTED, add on UNPROTECTED

**Feature:** mode resolution + update candidates from the shared
`updatableStops` map.

**Steps:**

1. On a **PROTECTED** card click **Stop** — the dialog opens in
   **Update Stop** framing with the protecting order's current trigger
   context (peak/entry figures render, or `…`→`—` while
   pending/errored). Dismiss.
2. On an **UNPROTECTED** card click **Stop** — the dialog opens in
   **Add Stop** framing (new-order form, no candidate list). Dismiss.

**Expected:** correct mode per card state; both dismissals are silent.

**Live-data caveat (verified 2026-12-16):** positions under 1 whole
share (e.g. SNDK 0.397872) can never submit — RH's MCP schema allows
fractional quantity on `market` orders only, and `review_equity_order`
refuses fractional `stop_market`/`stop_limit` outright ("stop orders
take whole shares only"). The shared form's `Math.trunc` gate is
broker-correct but silent — see Findings F-1. Positions ≥1 share
(e.g. BTSG 1.484780) can still add a stop on the whole-share portion.

**QA-eye note:** a card protected by a *non-updatable* stop
(stop-limit) still labels the button "Update Stop" but correctly opens
add mode — spec-conformant; sanity-check whether the copy is
acceptable.

**Result:** PASS — user-reported 2026-12-17

### S6 — Stop confirm → silent orders reconcile (no full refresh)

**Feature:** orders-scope reconcile on `close(true)` (#1397 contract).

**Steps:**

1. On a PROTECTED card, open **Stop**.
2. Move the trigger to a new price you actually want (or the same
   value if the dialog allows a no-op save).
3. Confirm.

**Expected:**

- Dialog closes; the page does **not** flash the full loading state
  (no skeleton / no grid unmount) — the orders slice quietly refetches
  in the background.
- Within a moment the updated stop appears in the Orders popup
  (re-hover to confirm the new trigger).

**Result:** PASS — user-reported 2026-12-17

### S7 — Close confirm → full grid refresh (user judgment)

**Feature:** full-scope refresh on `close(true)`.

**⚠ This places a real closing order — only run it on a position you
intend to close.**

**Steps:**

1. On a card whose position you are exiting, open **Close**.
2. Confirm.

**Expected:** dialog closes; the grid enters the loading/refresh state
(action buttons disabled during refresh); after reconcile the closed
position's card disappears.

**Skip rule:** if you are not closing a position today, mark this
**SKIP** — the `close(true) → refresh()` routing is spec-pinned
(`portfolio-gallery-view.component.spec.ts`) and shares the v1
dialog's proven mutation path.

**Result:** PASS — user-reported 2026-12-17

### S8 — Grouped mode forwards the card action

**Feature:** `cardAction` re-emission through `position-gallery-group`.

**Steps:**

1. Set Group = **Sector** (or Allocation Bucket).
2. Inside a group row, click **Stop** on a PROTECTED card.
3. Dismiss.

**Expected:** the dialog opens exactly as in flat mode (update mode,
populated) — the action reaches the page handler through the group.

**Result:** PASS — user-reported 2026-12-17

### S9 — Actions disabled during refresh; popup stays informational

**Feature:** `actionsDisabled` binding + read-only hover.

**Steps:**

1. Click the header **Refresh** button.
2. While the refresh state is visible, inspect the action row.
3. Hover Orders.

**Expected:**

- Close/Stop/Orders buttons are disabled (greyed) during the refresh.
- The Orders popup still opens on hover — deliberate: it is read-only
  information, not an action (documented choice from review).

**Result:** PASS — user-reported 2026-12-17

### S10 — Popup geometry (deferred clip note)

**Feature:** popup anchoring.

**Steps:**

1. Scroll so a card sits flush against the top of the scroll viewport;
   hover its Orders button.
2. Repeat mid-page and try to hover *into* the popup itself.

**Expected:**

- Mid-page the panel is fully visible and pointer-crossing into it
  does not close it (hit-bridge over the gap).
- At the very top edge the upward-opening panel may clip against the
  scrollport — a **known deferred limitation** from review
  (recoverable by scrolling); record it as a finding only if it blocks
  a real position you hold.

**Result:** PASS — user-reported 2026-12-17

### S11 — Stale-card no-op (edge, DevTools optional)

**Feature:** position vanished between render and click.

**Steps:** only runnable with DevTools throttling / a live broker
window where a position closes while the page is open. Otherwise skip —
spec-pinned.

**Expected:** action silently no-ops; no console error, no half-open
dialog.

**Result:** PASS — user-reported 2026-12-17

### S12 — Regression: v1 positions table unchanged

**Feature:** `peakContextFor` extraction touched the v1 component.

**Steps:**

1. Navigate to `/portfolio-dashboard`.
2. Open **Update Stop** on a protected row.
3. Open **Add Stop** on an unprotected row.

**Expected:** identical dialogs and behavior to before — peak decision
context renders identically (`…` pending, `—` on error/null, the peak
price when derived); update-mode candidate list unchanged. Dismiss.

**Result:** PASS — user-reported 2026-12-17

## Manual UI/UX refinement pass

- [ ] Popup vs. card chrome: panel styling (surface, border, shadow,
  10px tabular-nums rows) reads consistently with the card and the
  ds-* design tokens.
- [ ] Keyboard: focus ring on the Orders button; Tab order across the
  action row sane; Escape behavior (S2).
- [ ] Copy: `Orders (N)` count matches rows rendered; `No open orders`
  empty state; "Update Stop" label vs. add-mode opening (S5 note).
- [ ] Disabled affordance reads correctly during refresh (S9).

## Findings

- **F-1 (2026-12-16) — Fractional positions silently dead-end the Add
  Stop dialog.** SNDK (0.397872 sh, UNPROTECTED): submit stays disabled
  regardless of input — `stop-loss-dialog` seeds quantity as
  `Math.trunc(position.quantity)` → `wholeQuantity() === 0` → `canPlace`
  false. Broker-verified correct gating (RH MCP refuses fractional
  `stop_market`/`stop_limit`: schema says fractional quantity allowed on
  `market` + `regular_hours` only; live `review_equity_order` simulation
  returned `business_refusal` for both stop types and refused
  `dollar_amount` on `stop_market`) — but the UX gives no reason.
  **Shared `stop-loss-form` behavior, pre-existing — not #953 wiring;
  v1 `/portfolio-dashboard` identical.**
  **FIXED in-gate + verified live (2026-12-17):** the dialog now passes the raw
  fractional quantity to the form (ticket path still truncates), and
  `stop-loss-form` renders a `quantityNote` hint — "Stop orders require
  whole shares — this position holds {qty}" on sub-1-share positions,
  "Stop covers {whole} of {qty} shares" on partial-fractional, "No
  shares to protect" on empty. Re-test on SNDK during the deferred UAT
  pass: the Add Stop dialog should now show the hint instead of a
  silently dead button.

## Traceability

| Criterion (IMPL §7 / QA issue) | Scenario(s) |
|---|---|
| Close — v1 data contract `{position, currentPrice, accountNumber}` | S4 |
| Close — `close(true)` → `refresh()` | S7 |
| Stop — protected → update via shared `updatableStops`; else add | S5, S8 |
| Stop — `close(true)` → orders-scope reconcile | S6 |
| Add/Detail — rendered, disabled, tooltip, no dead emitters | S4/S5 visual + S9 |
| Orders popup — hover/focus, non-modal, read-only, classified, empty state | S1, S2, S3 |
| Actions no-op when `position == null`; disabled during refresh | S9, S11 |
| Grouped-mode forwarding (implicit — both render paths) | S8 |
| Regression — v1 surface unaffected by shared-util extraction | S12 |

## Regression / smoke

- [ ] S12 v1 positions-table Stop dialogs (peak context parity after
  `peakContextFor` extraction).
- [ ] Card grid still renders/badges correctly (spot-check —
  `219-969-951` / `219-976-952` coverage unchanged).
- [ ] Header Refresh still functions end-to-end.

## Verdict

**PASS** — user executed S1–S12 + refinement pass on live data
(2026-12-17); all scenarios report pass. Protected-state created by
placing a real 1-share GTC stop on BTSG @ $62.36 through the new card
action (S5 add → S6 reconcile → S1/S2/S5-update exercised against it).
**Post-QA cleanup: the BTSG stop order is still live — cancel it if it
was placed for testing only.**

## Results log

- **2026-12-16** — Doc created; S1–S12 + refinement pass issued to user.
- **2026-12-16** — During execution user hit F-1 (fractional position
  dead-ends Add Stop). Broker-verified via live `review_equity_order`
  simulation + MCP tool schema — correct gating, silent UX. Recorded;
  BUG filing parked for gate resolution.
- **2026-12-16** — **User deferred UAT.** No scenario results recorded;
  all `**Result:**` lines remain `pending`.
- **2026-12-17** — F-1 fix landed in-gate (raw qty to form +
  `quantityNote` hint; 92/92 specs, 807/807 regression). Also fixed
  `ordersPopupId` signal-invocation bug on the aria pair.
- **2026-12-17** — **User ran full UAT on `localhost:4210`: all
  scenarios PASS.** Live-order path: stop placed on BTSG (1 sh @ $62.36,
  confirmed broker-side via `get_equity_orders` — `queued`/GTC), card
  flipped PROTECTED, popup/update-mode verified. F-1 hint verified on
  SNDK.
