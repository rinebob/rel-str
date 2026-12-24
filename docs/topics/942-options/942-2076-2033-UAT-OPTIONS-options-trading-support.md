**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2076  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2033  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# UAT — Task #2033: F2 param builder + MCP-backed leg resolution

## Scope

Task #2033 adds the spread pane's **params sub-mode**: type (call/put) +
DTE + long-Δ + short-Δ inputs resolve through the shared
`resolveOptionLegsLive` orchestrator via MCP (chains → instruments →
quotes) and land in the editable two-leg list, with a resolved
strike/delta/width readout under it. In scope: param edits, debounced
re-resolve, `no_contract` failure surfacing, the legs↔params switcher,
symbol-change reset. Out of scope (later tasks): F3 templates, F4
pricing/gates, F5/F6 execution — **spread tickets still must not be
submitted.**

Task acceptance criteria:

1. Param inputs (e.g. call + 30dte + 50Δ/40Δ) resolve into concrete legs
   via the shared orchestrator with stubbed MCP responses.
2. Resolved legs populate the store's leg list and remain editable.
3. Editing params re-resolves debounced; failures surface `no_contract`
   with reason.
4. Width readout shows `|long.strike − short.strike|` (computed display).

## Prerequisites

- Signed-in session on the dev server (order entry gates on auth +
  `tradingConfig.accountNumber`, as for any staged order).
- MCP option endpoints reachable — the same path legs-mode instrument
  picks already use (#2032 UAT exercised it live): `get_option_chains` →
  `get_option_instruments` → `get_option_quotes` for **QQQ**.
- **QQQ** is the test symbol — liquid weeklies, ≥2 strikes per
  expiration, reliable delta quotes.
- The dev server is already running (`http://localhost:4200`). Do NOT
  start a server.
- STAGED tickets auto-discard on dialog close — cleanup is built in.

## Getting to the feature

Route: `/trading/gallery` (nav: **Savant Trader → Gallery**) or the
**New Order** button in the app header (`data-testid="new-order-btn"`).
Open the ticket dialog → **Option** tab → the **Single leg | Spread**
pill switch → Spread mode → the **Legs | Params** sub-mode switch at the
top of the spread pane → **Params**.

## Automated evidence (executed this session)

- `npx jest --coverage=false --testPathPatterns "spread|robinhood-mcp"` —
  **12 suites / 263 tests green** post-review-remediation, including:
  - `spread-resolution.service.spec.ts` — 14/14: paramLegs sign
    convention (call +, put −), CDS resolve through the real orchestrator
    (50Δ→710, 40Δ→715 @ DTE-30 on stubbed QQQ chain), PDS long>short
    ordering, per-leg `no_contract` + named reason, thrown-fetch leaves
    legs untouched, stale flag on param edit, debounce collapse,
    cancelPending, direct-resolve cancels armed debounce, **seq-guard
    stale-round spec** (deferred chains release — newer round wins),
    `reset()` clears readout, `feLiveOptionFetchers` seam (args/rows/
    mark priority adjusted→mark→last/symbol filter).
  - `spread-params-form.component.spec.ts` — 6/6: form renders, param
    edits mark store + schedule resolve, resolve-now fires immediate,
    readout shows strikes + observed deltas + width, `no_contract`
    reason surfaces.
  - `spread-order-pane.component.spec.ts` — 10/10 incl. legs|params
    switcher + child mount.
  - `robinhood-mcp-client.service.spec.ts` — 128/128 incl. `delta` +
    `markPrice`/`adjustedMarkPrice` wire parse.
- Full suite: **373 suites / 25,074 tests green.**
- `npx tsc --noEmit` — clean on all touched files.

## Scenarios

### S1 — Call-debit params resolve into concrete legs + readout

- **Confirms:** AC1, AC4 (call path).
- **Starting state:** spread pane, **Params** sub-mode, symbol QQQ.
- **Steps:**
  1. Defaults should be Call type — if not, click **Call**.
  2. Set **DTE** to `30d`, **Long Δ** to `50Δ`, **Short Δ** to `40Δ`.
  3. Click **Resolve** (or wait ~400 ms after the last edit — the edit
     itself schedules a resolve).
- **Expected:**
  - "Resolving…" shows briefly, then the leg rows above populate: leg 1
    `buy CALL`, leg 2 `sell CALL`, same expiration (nearest ~30 days
    out), two distinct strikes with long strike < short strike.
  - The resolved readout under the leg list shows per-leg
    `{strike} · {observed Δ}` (e.g. `Long 565 · 47Δ`) and `Width N`
    where N = |long − short|.
  - The spread summary shows the kind badge `Call debit spread` and a
    matching `Width` — Stage becomes enabled if all picks landed.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

### S2 — Resolved legs remain editable

- **Confirms:** AC2.
- **Starting state:** S1 resolved.
- **Steps:**
  1. Switch to **Legs** sub-mode — both rows show the resolved
     side/type/expiry/strike.
  2. Change the long leg's strike one step in its Strike dropdown.
- **Expected:**
  - The leg row accepts the edit (its pick list includes the resolved
    expiration's instruments — no empty dropdown).
  - The readout/kind badge updates or clears consistently with the new
    pair; the leg is treated as a manual edit (resolve state doesn't
    block further edits).
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

### S3 — Put params resolve to a PDS (long strike > short strike)

- **Confirms:** AC1 (put path + negative-delta sign convention).
- **Steps:**
  1. Params sub-mode → click **Put**.
  2. Keep DTE 30, Long Δ 50, Short Δ 40 → Resolve.
- **Expected:**
  - Legs land as `buy PUT` / `sell PUT`; kind badge reads `Put debit
    spread`; **long leg strike > short leg strike**; width readout
    positive.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

### S4 — Debounced re-resolve on rapid edits

- **Confirms:** AC3 (debounce half).
- **Steps:**
  1. With a resolved pair on screen, change Long Δ → 60Δ, then quickly
     Short Δ → 30Δ, then DTE → 45 (all within ~1 s).
  2. Click nothing; wait ~1 s.
- **Expected:**
  - A single resolve round runs (one "Resolving…" cycle, readout updates
    once to the final params — not a flicker per keystroke).
  - During the wait the `Params changed — re-resolve` hint may show;
    it clears when the new legs land.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

### S5 — `no_contract` leg surfaces its reason; Stage stays disabled

- **Confirms:** AC3 (failure half).
- **Steps:**
  1. Pick an extreme thin combination — e.g. a low-liquidity symbol's
     ticket (open the order dialog from a card on a thin ETF), or
     DTE 7 + Δ 90/Δ 10 where the nearest expiration can't fill two
     distinct legs.
  2. Resolve.
- **Expected:**
  - The failing leg lands with an empty contract; its
    `param-resolve-error` text shows a `no selectable contract (…)`
    reason naming that leg.
  - Stage remains disabled; the resolved sibling still landed.
- **Fallback:** if no live combination reproduces a miss on QQQ, mark
  SKIPPED — the spec `no_contract legs land with null contract + a
  named reason` pins the behavior at the orchestrator seam; note the
  attempted params.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

### S6 — Symbol change clears the resolved readout

- **Confirms:** review remediation — `reset()` on symbol change.
- **Steps:**
  1. Resolve a QQQ pair (readout visible).
  2. Close the dialog; open the option ticket for a **different**
     symbol (e.g. SPY card → ticket → Spread → Params).
- **Expected:** no leftover QQQ readout/strikes — fresh param defaults,
  no resolved-leg ghosts from the prior symbol.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

### S7 — Resolve button does not double-fire over an armed debounce

- **Confirms:** review remediation — direct resolve cancels the timer.
- **Steps:**
  1. Edit a param (arms the 400 ms debounce), then immediately click
     **Resolve**.
- **Expected:** exactly one resolve round — readout updates once; no
  second "Resolving…" cycle ~400 ms later; dev-tools network shows one
  instruments/quotes round, not two.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23)

## Manual UI/UX refinement pass

- 760px dialog: param grid (type pills + 3 selects) + resolved readout
  fit under the leg rows without crowding or overflow.
- Legs|Params switcher reads as a peer of the Single|Spread switch —
  consistent pill styling, no layout jump on switch.
- `Resolving…` ↔ Resolve button transition is clean; stale hint +
  deduped error text are legible and don't wrap awkwardly.
- Keyboard: selects tab-focus and change predictably.
- **Result:** ☑ PASS — live-verified (user, 2026-12-23); in-gate refinements landed mid-round: params form unstyled (selects took full rows — own scss added), legs↔params drift (syncParamInputs + per-leg DTE/Δ actuals), dialog Close clipped (pinned chrome + X button)

## Findings

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — params resolve via orchestrator | S1 (call), S3 (put); automated: service specs |
| AC2 — legs populate + editable | S2; automated: `editLeg` post-resolve spec |
| AC3 — debounced re-resolve + `no_contract` reason | S4 (debounce), S5 (failure); automated: debounce/no_contract/seq-guard specs |
| AC4 — width readout computed | S1 readout + summary; automated: form readout spec |
| Review remediations | S6 (symbol reset), S7 (debounce cancel); automated: reset + cancel specs |

## Regression / smoke

- [x] Single-leg option mode still works unchanged (mode switch back →
  stage a single-leg ticket → discard on close)
- [x] Manual legs mode (F1) still stages a spread ticket: two picks →
  Stage → STAGED card appears → close dialog discards
- [x] Equity ticket unaffected (mode switcher is option-tab only)

## Findings

- **F1 — params form unstyled** (user, 2026-12-23): the form had no
  stylesheet — `.form-row` was a plain block and each `dse-select`
  claimed a full row. Own scss added (flex row, `width:auto` selects,
  utility classes); Resolve button → `ds-btn`.
- **F2 — legs↔params drift** (user, 2026-12-23): manual leg edits left
  the params UI stale. `syncParamInputs` (silent — no stale flag) +
  pane effect mirrors legs into params (type, grid-snapped DTE,
  observed-Δ snapped long/short); per-leg `Actual · DTE · Δ` readout
  under each leg card (per-pick quote fetch in `maybeResolve`).
  **Round-2 fix:** the sync effect read `paramInputs` as a dep, so a
  param edit re-triggered it and legs-derived values clobbered the
  user's pick — `cur` is now `untracked`; `observedDelta` lets a
  per-pick resolve state win by presence so stale resolution results
  can't masquerade as the new pick's delta. Spec pins no-clobber.
- **F3 — dialog Close clipped** (user, 2026-12-23): `.dse-dialog`'s
  `cdk-dialog-container` wouldn't shrink below content → the bounded
  pane clipped the footer. Global `min-height:0 + overflow-y:auto` on
  the container (helps every dialog), host column-flex with scrolling
  `.content` pins title+footer, plus an `✕` in the title row.

## Verdict

☑ PASS — S1–S7 + refinement pass + regression checklist all
live-verified (user, 2026-12-23). Three in-gate findings fixed and
re-verified.

## Results log

- 2026-12-23 — Automated evidence green (263/263 affected, 25,074 full).
  Live scenarios pending user execution.
- 2026-12-23 — user: all scenarios + regression pass; F1–F3 reported
  and remediated in-gate (49/49 spread specs green).
