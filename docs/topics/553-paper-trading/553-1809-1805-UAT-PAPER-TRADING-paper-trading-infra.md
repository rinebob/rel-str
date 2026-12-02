**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1809  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1805  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Draft  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# UAT — #1805 FE-IMPL: signal reject flow + go-to date + row-to-chart navigation on /signals/symbol-review

## Scope

The second interaction-layer batch on the symbol-review pane, completing the tri-state curation workflow (accepted / rejected / not-determined) plus fast navigation:

1. **Reject flow** — a reject action on every occurrence row. Persisted as a `signal-rejection` record (`st-paper-trading/signal-rejections/items/{signalDedupeKey}`) via the new `setSignalRejection` callable — survives reload. Rejected rows leave the default (Not determined) list and their dots leave the emitted series, rendering as 'X' ghosts — the same glyph family as IBS-suppressed dots.
2. **4-way filter** — `.occ-filter` select in the tools row: **All (default — QA change)** / Not determined / Accepted / Rejected. Accepted rows shade primary; rejected rows shade error-container. Composes with the existing IBS-suppressed opt-in.
3. **Dot dispositions** — accepted dots get a backing ring drawn under the real dot; rejected dots (emitted AND suppressed streams) render the shared 'X' cross ghost.
4. **Go-to date** — a date input + go button in the tools row pans the ACTIVE chart (single layout's chart, or the active triple cell — same targeting the pager uses) to the entered date: nearest bar forward, clamped at the bounds.
5. **Row → chart navigation** — clicking an occurrence row pans the DAILY chart to that row's bar and lights the `.bar-hit` ring on every same-bar row.
6. **Mutual exclusion** — a row holds exactly one disposition: minted rows can't be rejected (un-mint first), rejected rows can't be minted (un-reject first), and an in-flight mint/reject locks the peer action (pending cross-disable + server-side `failed-precondition`).
7. **Picker width reduction** — pane 340→300px, tightened row gap/date column/chip padding, tools row wraps.

QA-pass-1 additions (folded into this task by owner direction):
8. **Cursor-date dot ring** — every dot at the bar under the chart cursor gains a light-blue focus ring (S12).
9. **Row-hover dot ring** — hovering (or clicking) a picker row rings its bar's dots (S13).
10. **Shift+click reject** — Shift+click toggles a dot's rejection, including clicking the 'X' ghost to un-reject (S14).
11. **V1/V2 chip colors** — V1 chips use primary-container, V2 keeps tertiary (S15).
12. **Perf pass** (QA pass-2): the dot ring is applied as a DOM class on marker elements, not a config sibling — a per-cursor-bar config rebuild was rebinding every series per bar (the "super slow" report). The occurrence list caps at 150 rows (footer expands) + `content-visibility` on rows.
13. **Pager in top band** (QA pass-3): the chart paging controls (first/back/forward/last) moved off the chart overlay into the page-top band next to the toolbar (S16).
14. **Mint batching** (QA pass-3): while one mint call is in flight, further picks queue and drain as ONE `generatePaperSignalTrades` request — one round trip + one bars read per symbol instead of parallel calls contending on the account ledger transaction (S17).
15. **Pane actually narrowed** (QA pass-3): `.list-pane` 300→264px; row gaps back to 6px (the 4px cram read as a regression); `suppressed` chip shortened to `supp` (S10).
16. **Row edge pinning + vertical alignment** (QA pass-4): the reject button pins to the row's right edge on every row (`grid-column: 6` — without it the empty 1fr track trailed dead space whenever no supp chip rendered); pane tracks content (232px / 272px with supp rows shown); checkbox margin/icon leading/chip flex normalized onto one axis (S10).
17. **Picker sort default → A–Z** (QA pass-4): `pickerSort` initial state is 'alpha'; 'newest' stays in the select (S18).

Task acceptance criteria:
1. Go-to-date control on the pane positions the active chart's visible window at the chosen date (nearest bar); documented behavior for out-of-range/empty dates.
2. Reject action on a row persists the rejection (survives reload — BE record, not session state); rejected occurrences leave the default list view and their dots stop rendering on all pane charts.
3. Filter control offers all/accepted/rejected/not-determined; accepted + rejected rows carry visually distinct shading; the filter composes with the existing `include IBS-suppressed` toggle.
4. Accepted dots keep a backing highlight on the chart; rejected dots render the IBS-suppressed-style cross marker; both legible at pane dot sizes.
5. Clicking a row pans/scrolls the chart to that bar and highlights it; works in single + triple layouts (target = daily chart — documented).
6. Specs: rejection persist + filter set + dot-marker conversion + row→chart navigation; jest + tsc green.
7. Picker width reduction: tighter inter-column gaps + slimmer V1/V2 chip padding.

Review-round fixes this UAT also confirms:
- Rejected IBS-suppressed dots render the 'X' cross, not the suppressed 'Plus' ghost (both streams feed one ghost sibling — merge, not replace).
- Mint-during-reject-pending and reject-during-mint-pending are gated at both the row controls and the store mutators.
- Reject on a minted occurrence is refused server-side (`failed-precondition`).

## Prerequisites

- The dev server is already running — steps are against the already-running app.
- **`setSignalRejection` must be deployed** before any reject scenario works (`firebase deploy --only functions` — NOTE: the functions tree currently carries a foreign `symbol-data-sync.ts` settlement rename from the options-strategy session; deploying ships it too. Owner decision — see Findings/notes). The open call already tolerates a pre-deploy callable (`rejections ?? []`), but reject writes 404/fail until deployed.
- Logged-in user with a symbol whose daily chart carries signal occurrences — `QQQ` qualifies (V1/V2 trend-rider dots across its daily chart; same corpus as #1802's UAT).
- For the suppressed-dot scenarios (S3b): the IBS-suppressed opt-in enabled so suppressed rows/dots render.

## Getting to the feature

Route: `/signals/symbol-review`. Entry point: left nav → **Signals** → **Symbol Review** (checklist icon). Surface: title + toolbar on top, symbol picker left, occurrence list, chart stack on the right. Select `QQQ` in the picker so charts + occurrence rows are loaded. New controls: the **4-way filter select** and the **go-to-date input + go button** in the tools row above the list; the **reject button** (block/undo icon) at the right edge of each occurrence row.

## Automated evidence (executed this session)

- `npx jest` (full suite, post-remediation) — **22,520 pass / 0 fail** (the only 2 failures were the `st-collections` kind-set pin — updated for the new anchor — and a foreign oauth flake, 44/44 on retry)
- `tsx --test tests/functions/paper-trading/signal-review-callables.test.ts` — **37/37** (incl. `a claimed occurrence refuses the reject — failed-precondition` and `signalType trims before the key`)
- `tsc --noEmit` — clean on `tsconfig.app.json` + `tsconfig.spec.json`
- functions esbuild — clean
- Focused: store 45 (disposition join, 4-way filter, `toggleReject`, cross-pending), page 46 (`dotDispositions` map, filter select, go-to-date, nav delegation), occurrence-list 16 (reject emit, `.rejected` shading, cross-disable), signal-detail 35 (nav routing + dispositions→config wiring), base-indicators 15 (partition, ghost siblings, `dotDispositionKey`)

## Scenarios

### S1 — Reject persists and marks the row + dots

- **Confirms:** AC2 — reject action → persisted record → row flips rejected, dots leave the emitted series.
- **Steps:** With the default **All** filter, click the reject (block-icon) button on an undecided occurrence row. Note the row's date. Watch the list and the daily chart. Then reload the page, reselect `QQQ`.
- **Expected:** on click the row shows the pending state, then flips to `.rejected` shading with the undo-icon button (it stays in view — All is the default); its bar's dot on the daily chart leaves the emitted series and renders as an 'X' cross ghost in grey. After reload the row is still rejected and the 'X' ghost persists. Under **Not determined** the row is absent.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S2 — Un-reject restores the row to not-determined

- **Confirms:** AC2 recovery — `rejected:false` deletes the record.
- **Steps:** On the rejected row from S1 (filter **All** or **Rejected**), click the undo-icon button. Then switch the filter to **Not determined**.
- **Expected:** the row's rejection clears (button flips back to block icon, shading clears); under Not determined the row is present again, mintable, and its dot is back in the emitted series (no 'X' ghost).
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S3 — Rejected emitted dots render the 'X' ghost

- **Confirms:** AC4 (rejected half) — emitted dots leave the series and render as the suppressed-style cross marker.
- **Steps:** Reject a row whose bar carries a V2 emitted dot. Inspect that bar on the daily chart at normal pane zoom.
- **Expected:** the dot no longer reads as a live signal — a grey 'X' cross ghost sits at its position; legible at pane dot size; distinct from any nearby Plus-suppressed ghosts.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S3b — Rejected suppressed dots also render the 'X' (not the Plus ghost)

- **Confirms:** review fix — suppressed streams partition too; a rejected suppressed dot is a cross, not a Plus.
- **Steps:** Enable the IBS-suppressed opt-in (Supp/Both pill rows appear). Reject a suppressed row. Inspect its dot.
- **Expected:** the dot renders as the grey 'X' cross — NOT the suppressed Plus ghost. Exactly one ghost sibling series; the point does not appear twice.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S4 — Accepted dots keep the backing ring

- **Confirms:** AC4 (accepted half).
- **Steps:** Mint an occurrence (checkbox or #1802 dot-click). Inspect its dot on the daily chart.
- **Expected:** a larger accent-hue ring renders UNDER the real dot — the dot reads "accepted" at a glance; the ring does not swallow the dot itself.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S5 — 4-way filter + distinct shading + IBS composition

- **Confirms:** AC3.
- **Steps:** With a mix of accepted, rejected, and undecided rows, cycle the filter select through all four values. Then enable the IBS-suppressed opt-in and repeat.
- **Expected:** **All** is the default (QA change — under Not determined every mint/reject removed the row, which read as dead controls and hid the checked state next to accepted rings). All shows every row with its disposition shading; Accepted shows only minted rows (primary shading); Rejected shows only rejected rows (error-container shading — visually distinct from accepted); Not determined shows only uncurated rows. With suppressed opt-in on, suppressed rows join whichever bucket their disposition lands in — the two controls compose.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S6 — Mutual exclusion: minted ↔ rejected + in-flight locks

- **Confirms:** AC6 cross-checks — one disposition per row, and no claim+ruling race.
- **Steps:** (a) On a minted row, confirm the reject button is disabled (tooltip: minted — remove the trade first). (b) On a rejected row, confirm there is no checkbox — the dash explains "Rejected — un-reject to mint". (c) Click reject on an undecided row and immediately try its checkbox while the spinner shows; repeat: mint a row and immediately try the reject button mid-flight.
- **Expected:** (a)+(b) gated with explanatory affordances, no writes fire; (c) the peer control is disabled during the in-flight write — no double-disposition.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S7 — Server-side floor: reject on minted occurrence refused

- **Confirms:** review MAJOR-1 fix — `failed-precondition` when a PaperTrade claims the dedupe key.
- **Steps:** Covered by the automated spec (`a claimed occurrence refuses the reject — failed-precondition`). Optional live check: devtools console, call `setSignalRejection` for a minted occurrence's fields — expect a failed-precondition error, not a write.
- **Expected:** spec green (see Automated evidence); live call refused if exercised.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — automated spec green 2026-11-29; live call optional

### S8 — Go-to-date pans the active chart to the nearest bar

- **Confirms:** AC1.
- **Steps:** Type a date into the go-to-date input — start with a mid-history trading date, e.g. `2025-06-02`. Hit the go button. Then try a weekend date (e.g. `2025-06-07`, a Saturday) and an out-of-range date (`2020-01-01` if before the first bar). In the triple layout, click the weekly cell to make it active and go to `2025-06-02` again.
- **Expected:** the chart's visible window centers on the bar dated the entered date; the weekend date lands on the next session's bar (`2025-06-09`); out-of-range clamps to the first bar. In triple, whichever cell is active pans; in single, the one chart pans.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S9 — Row click pans the daily chart + lights `.bar-hit`

- **Confirms:** AC5.
- **Steps:** Single layout (daily): click an occurrence row's body (not the checkbox/reject button). Then switch to triple layout and click another row.
- **Expected:** the chart pans so the row's signal bar is visible, and the row (plus every other row sharing that bar date) shows the `.bar-hit` ring. In triple the DAILY cell pans — documented choice (row grain is daily); weekly/monthly do not move.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S10 — Picker width: narrower pane, no clipped controls

- **Confirms:** AC7.
- **Steps:** Look at the picker pane width and the tools row (filter select + go-to-date + picker controls). Check the rows: date column, direction, V1/V2 chips, reject button.
- **Expected:** the pane is visibly narrower (~232px, ~272px when IBS-suppressed rows are shown) so the chart area grows; the tools row wraps to two lines if needed rather than clipping; row contents fit edge-to-edge — date/dir/chips snug with ~6px spacing, the reject button hugs the row's right edge on EVERY row (no dead space trailing it), suppressed rows show a compact `supp` chip.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S11 — Row checkbox + dot-click toggle still work (regression)

- **Confirms:** the confirmed mint path is unchanged — reject shares the bookkeeping, doesn't replace it.
- **Steps:** Check an undecided row's checkbox (mint fires, pending → checked); uncheck it (delete fires). Click an emitted dot on the daily chart — row toggles as in #1802.
- **Expected:** mint/delete behave exactly as before #1805.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S12 — Chart cursor on a date rings that bar's dots (QA addition)

- **Confirms:** QA request — "extend the highlight to when the cursor is on that date, not just the dot".
- **Steps:** Hover the daily chart and land the crosshair on a bar that carries a signal dot (the bar the row highlights `.bar-hit` on). Move the cursor off that bar.
- **Expected:** every dot at the snapped bar — emitted, accepted ring, rejected 'X', suppressed Plus — gains a light-blue focus ring while the cursor is on that bar; it clears when the cursor moves off. The emitted dot stays readable inside the ring.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S13 — Picker-row hover rings the row's dots (QA addition)

- **Confirms:** QA request — "hover or click a picker row highlights the corresponding dot".
- **Steps:** Hover an occurrence row (don't click). Move off it. Then click a row (nav from S9) — the ring should follow the row's bar even after the cursor leaves the list.
- **Expected:** while hovering, every dot at the row's bar date rings (same light-blue focus ring as S12); leaving clears it — unless the chart cursor is on that bar too. A row click leaves the ring on the navigated bar (the row stays `.bar-hit` until another bar snaps).
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S14 — Shift+click a dot rejects / un-rejects it (QA addition)

- **Confirms:** QA request — chart-side reject. Chosen gesture: click = mint toggle (unchanged), Shift+click = reject toggle.
- **Steps:** Shift+click an undecided emitted dot on the daily chart → the row gains `.rejected` shading and the dot becomes the grey 'X' ghost. Shift+click the 'X' ghost itself → the row returns to undecided and the dot re-emits. Also try: Shift+click an ACCEPTED dot (gold ring) — should no-op (mutual exclusion, same as the disabled reject button); plain-click a rejected 'X' — should no-op (can't mint a rejected row).
- **Expected:** symmetric toggles from the chart; mutual exclusion preserved; the reject button's tooltip mentions "or Shift+click its dot".
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S15 — V1/V2 chips read as different colors (QA addition)

- **Confirms:** QA request — "make the V1 badges a different color than the V2 badges".
- **Steps:** Find a symbol with both V1 and V2 rows (e.g. `QQQ` — V2 dominant, V1 rarer; filter **All** to see both).
- **Expected:** V1 chips and V2 chips are visibly different container hues — no squinting to tell the families apart.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S16 — Pager controls live in the page-top band (QA addition)

- **Confirms:** QA pass-3 — "move the page/home/end controls up to the toolbar; they get in the way of the chart".
- **Steps:** Open `QQQ` and shrink the chart window (range or zoom so `canBack`/`canForward` engage). Look at the top band (title + chart toolbar). Click the chevron/first/last buttons.
- **Expected:** the four pager buttons sit in the top band after the toolbar — nothing floats over the chart's right edge. They drive the ACTIVE chart cell (single layout's one chart, or the triple cell last touched): chevrons step one screen, first/last jump to the window bounds; disabled states gray out at the bounds.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

### S17 — Rapid multi-select mint batches into one call (QA addition)

- **Confirms:** QA pass-3 — "accept logic is very slow, doesn't appear to take two selections in a row".
- **Steps:** In the **All** filter, click 3+ unchecked row checkboxes in quick succession (within the first mint's in-flight window). Watch the pending spinners and (if open) devtools Network for `generatePaperSignalTrades` calls.
- **Expected:** every clicked row shows its spinner immediately (no click ignored); the picks land as at most 2 network calls — the first pick fires at once, the rest batch into one follow-up request whose results check all their rows together. Rejects during a mint-pending row are still cross-disabled.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED —

## Manual UI/UX refinement pass

- Full curation loop on `QQQ`: accept 2 rows, reject 2 rows, cycle the filter through each bucket — the tri-state reads correctly at a glance (accepted shading vs rejected shading vs plain rows).
- Dot states at real pane zoom: accepted ring distinguishable, rejected 'X' legible, suppressed Plus ghosts unaffected, no double-rendered points.
- Go-to-date + row nav feel: pan lands sensibly on the target bar, `.bar-hit` ring is findable without hunting, works in single and triple.
- Tools row: filter select + go-to-date + existing controls — labels/tooltips clear, wrap doesn't clip, disabled tooltips explain why.
- **Result:** ☑ PASS ☐ FAIL —

## Findings

- **Deploy prerequisite (resolved):** `setSignalRejection` was not deployed at doc-writing time — it was deployed this session (`functions[setSignalRejection(us-central1)] Successful create`), targeted so the foreign `symbol-data-sync.ts` settlement rename in the tree did NOT ship. S1–S3b, S6 are unblocked.
- **Live pass 1 findings (2026-11-29):**
  - "Checkboxes dead / reject does nothing" — diagnosed: every successful mint/reject removed the row under the default **Not determined** filter, and accepted rows' dots kept their ring while the checked row was invisible. Fixed by making **All** the default filter (owner direction); rejected rows still leave via Not determined/Rejected. Verify under S5.
  - "Accepted ring but unchecked checkbox" — same root cause (accepted rows hidden under the old default). If an unchecked row still sits next to a ringed dot under **All**, that is a real join bug — file it.
  - QA additions implemented: S12–S15 (cursor-date dot ring, row-hover dot ring, Shift+click reject, V1/V2 chip colors).
- **Live pass 2 findings (2026-11-29):**
  - "Page super slow" — the S12/S13 ring was first implemented as a config sibling: `snappedBarDate` fires per cursor bar → full indicator-config rebuild → Syncfusion rebound every series per bar. Reimplemented as a DOM class on the marker elements (same `_Series_{N}_Point_{M}` id seam as `.flex-dot-hovered`) — zero config churn. Second driver: the list rendered the symbol's entire daily signal history — now capped at 150 rows with a "Show N older signals" footer + `content-visibility` on rows.
  - Wide gap between direction and version chip — the direction grid column was `1fr` (stretched). Now natural-width; the slack column is the reject button's track, pinned right.
- **Live pass 3 findings (2026-11-29):**
  - "Column width hasn't changed" — correct: the pass-2 fix only moved whitespace; `.list-pane` was still `width: 300px`. Now 264px; `suppressed` chip → `supp` so the tightest row still fits; gaps restored to 6px (the 4px cram was a regression); slack still absorbs before the edge-pinned reject so no dead space trails the row.
  - "Pager gets in the way of the chart" — the overlay `.chart-pager` moved to the `.page-top` band after `app-chart-toolbar`; `app-signal-detail` now binds `pager=false` and the page forwards `pageActive`/`jumpToActive`/`pagingState` through `pageCharts`/`jumpCharts`/`pagerState`.
  - "Accept slow, second selection ignored" — client already dispatched per-row in parallel, but each call reloaded the symbol's full bar history server-side and the ledger write serializes on the shared account doc. Now: first click fires immediately; further clicks during the flight queue and drain as ONE batched `generatePaperSignalTrades(items[])` call — spinners show immediately, results land together. `toggle` still awaits its own row's batch.
- **Live pass 4 findings (2026-12-01):**
  - "Trailing space after the reject button" — real layout bug: the button only reached the slack `1fr` track via auto-placement when a supp chip rendered; chipless rows left it in column 5 with the empty track trailing. Fixed via explicit `grid-column: 6` + pane width now tracks content (232px base / 272px supp-shown).
  - "Elements not vertically aligned" — `align-items:center` was already centering boxes; residual drift was intra-box: native checkbox margin, default line-height leading on text cells, chip not flex-centered, icon-font em leading. Normalized all four.
  - "S1 reject lost on reload" — **deploy gap, not a code bug.** The reject record persisted (`st-paper-trading/signal-rejections/items/AAPL_D_ST_TREND_RIDER_V1_LONG_2026-11-09` verified in Firestore), but the deployed `openSignalReview` bundle predated the uncommitted `rejections` join — reloads returned no rejections field. Deployed `functions:openSignalReview(us-central1)` this session; the existing record should now render rejected on reload without re-rejecting.
  - Sort default → 'alpha' (owner direction).
- (none filed yet)

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — go-to-date positions active chart, out-of-range documented | S8 |
| AC2 — reject persists; rejected dots stop emitting. "Leaves the default view" superseded by owner direction: default is now **All** (rejected rows stay visible, shaded; Not determined/Rejected filters still isolate) | S1, S2, S3, S5 |
| AC3 — 4-way filter + distinct shading + IBS composition | S5 |
| AC4 — accepted ring + rejected cross, legible | S3, S3b, S4 |
| AC5 — row click pans + highlights, single + triple | S9 |
| AC6 — specs green | Automated evidence |
| AC7 — picker width reduction | S10 |
| Review — suppressed-rejected is 'X' not 'Plus' | S3b |
| Review — cross-pending mutual exclusion | S6 |
| Review — server-side claim floor | S7 |
| QA — default 'all' (dead-controls report root cause) | S5 |
| QA — cursor-on-date rings the bar's dots | S12 |
| QA — row hover/click rings the row's dots | S13 |
| QA — Shift+click rejects/un-rejects | S14 |
| QA — V1/V2 distinct chip colors | S15 |
| QA — pager in top band, off the chart | S16 |
| QA — rapid multi-select mints batch | S17 |
| QA — picker sort defaults to A–Z | smoke: symbol picker opens A–Z sorted |

## Regression / smoke

- `npx jest` — 22,520 green (see Automated evidence)
- `tsx --test tests/functions/paper-trading/signal-review-callables.test.ts` — 37/37
- S11 — mint/delete + dot-click toggle unchanged
- Neighboring surfaces unchanged: pager buttons, month shading, `.bar-hit` snap feed, IBS opt-in, picker filter/sort

## Verdict

**PASS** — user-reported all-pass 2026-12-01 after four remediation rounds (default filter → All, S12–S15 additions, perf pass, pane/pager/mint-batch pass-3, row layout + vertical alignment + `openSignalReview` deploy pass-4).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-11-29 | #1805 | — | pending | UAT written at review-PASS; awaiting live execution (needs `setSignalRejection` deployed) |
| 2026-11-29 | #1805 | user | pass-1 findings | Dead-controls report = default-filter UX, not a break; fixed by default→All. Four additions folded in (S12–S15); `setSignalRejection` deployed; re-verification pending |
| 2026-11-29 | #1805 | user | pass-2 findings | Page slowness = per-bar config rebind from the ring impl (fixed → DOM class) + uncapped history list (fixed → 150 cap + expander + content-visibility). Chip gap fixed. Re-verification pending |
| 2026-11-29 | #1805 | user | pass-3 findings | Pane width was still 300px (now 264 + `supp` chip + 6px gaps); pager overlay → top band (S16); mint serialization → in-flight queue batches into one items[] call (S17). Re-verification pending |
| 2026-12-01 | #1805 | user | pass-4 findings | Trailing dead space = reject button auto-placing out of the slack track (fixed → `grid-column: 6` + content-tracking pane 232/272px); vertical drift = intra-box metrics normalized. **S1 FAIL root cause = deploy gap, not code** — `openSignalReview` deployed predated the rejections join; deployed this session. Sort default → A–Z. Re-verification pending |
| 2026-12-01 | #1805 | user | **PASS — all scenarios** | "all uat passes. looks great." — QA gate closes, #1805 ship-eligible |
