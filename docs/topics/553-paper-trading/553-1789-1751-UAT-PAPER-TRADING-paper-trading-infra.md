**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1789  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1751  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — #1751 FE-IMPL: symbol-review pane UX — picker collapse + filter/sort + marker hover

## Scope

Four UX gaps on `/signals/symbol-review` surfaced during #1655 QA/UAT (folds in former #1752 + #1753):

1. **Picker collapse/expand** — the 220px symbol picker folds to a 40px rail; the freed width goes to the list + chart; a badge on the rail carries the unviewed-symbol count; state persists across symbol selection + in-session navigation.
2. **Picker filter + sort** — case-insensitive substring filter + a Newest / A–Z sort select, stored in the review store so they survive symbol selection + queue refetch.
3. **Full chart toolbar** — the pane's embedded signal-detail stack now renders its full toolbar (previously suppressed); chart-view unchanged.
4. **Occurrence marker hover** — pointer cursor + visible emphasis (scale + ring) on scatter dots, ghost (suppressed, Plus glyph) and solid alike; opt-in `dotHover` input so nothing leaks into chart-view.

Descoped: row↔dot highlight sync — documented carve-out to **#1761** (UAT F7); this task ships the dot-level affordance only.

## Prerequisites

- The dev server is already running — do NOT start a server or open a new browser for the tester; steps are against the already-running app.
- Logged-in user with at least one symbol in the review queue — prior UAT used `QQQ` (a queue member with zone V1/V2 detector dots across its daily chart).
- For the ghost-dot check: a symbol whose zone-visibility pill can show suppressed dots (`Supp` or `Both`) — `QQQ` qualifies (IBS-suppressed candidates exist per #1759 UAT F5/F6).
- Devtools optional — only for the cursor spot-check if the pointer glyph is ambiguous.

## Getting to the feature

Route: `/signals/symbol-review`. Entry point: left nav → **Signals** section → **Symbol Review** (checklist icon). Surface: header "Symbol Review", left symbol picker column (220px), center occurrence list, right chart stack.

## Automated evidence (executed this session)

- `npx jest` (full suite) — **344 suites / 22,301 tests green**
- `npx tsc --noEmit -p tsconfig.app.json` — clean
- Focused: signal-review.store 44/44, symbol-review page 28/28, signal-detail 21/21, flex-chart 389/389 across its suite dir (8 new dot-hover specs)

## Scenarios

### S1 — Collapse the picker to the rail
- **Confirms:** AC1 — collapse affordance, freed width, badge discoverability.
- **Steps:** On `/signals/symbol-review`, click the **‹** (chevron-left) button at the top-right of the symbol picker.
- **Expected:** the picker collapses to a ~40px rail with a **›** expand button; the occurrence list + chart widen into the freed space. If any queue row carries the "new since last open" dot, the rail shows a numeric badge with that count (no badge when the count is 0).
- **Result:** ☒ PASS — user-verified 2026-11-29

### S2 — Collapse persists across selection + navigation
- **Confirms:** AC1 persistence (in-session).
- **Steps:** With the picker collapsed (S1), click **›** to expand, then collapse again; select `QQQ` in the expanded list, collapse, then navigate away (e.g., left nav → **Chart View**) and back to **Symbol Review**.
- **Expected:** the rail stays collapsed after selection and after the nav round-trip (store-level state).
- **Result:** ☒ PASS — user-verified 2026-11-29

### S3 — Filter: substring, case-insensitive, no-match state
- **Confirms:** AC2 filter.
- **Steps:** In the picker tools row, type `qq` into the Filter box → then type `zzzz` → then clear the box.
- **Expected:** `qq` narrows the list to `QQQ` (case-insensitive substring); `zzzz` shows the "No symbols match the filter." placeholder; clearing restores the full queue.
- **Result:** ☒ PASS — user-verified 2026-11-29

### S4 — Sort + state survival across selection and refetch
- **Confirms:** AC2 sort + survival.
- **Steps:** Note the first row under **Newest** sort (default). Switch the sort select to **A–Z** → note the new first row (alphabetically first symbol). Select `QQQ`, then change the sort back to **Newest** and type `qq` in filter. Wait for any queue refresh (or trigger one by minting/unminting a row) — then clear the filter.
- **Expected:** A–Z reorders alphabetically; the filter/sort controls keep their values through symbol selection and the queue refetch (store-level transform, never rewrites source rows).
- **Result:** ☒ PASS — user-verified 2026-11-29

### S5 — Full chart toolbar on the pane
- **Confirms:** AC3.
- **Steps:** Select `QQQ`. Inspect the toolbar above the chart: indicator menu (pencil/gear icon), zone-visibility pill (Emit/Supp/Both), zoom toggle, D/W/M interval pills, range pills, layout toggle, fullscreen, log-scale. Flip the log-scale pill and confirm the price axis relabels; switch to `W` and back to `D`.
- **Expected:** all toolbar controls render and act on the pane's charts; **no** prev/next symbol-nav buttons and **no** list-membership chips (pane binds no catalog).
- **Result:** ☒ PASS — user-verified 2026-11-29

### S6 — Chart-view unchanged
- **Confirms:** AC3/AC5 — no leak.
- **Steps:** Left nav → **Chart View**. Confirm its toolbar behaves exactly as before (interval/range/indicator controls work on the chart-view instance; its own symbol nav + list chips still render).
- **Expected:** zero behavioral difference on chart-view.
- **Result:** ☒ PASS — user-verified 2026-11-29

### S7 — Dot hover affordance (solid + ghost)
- **Confirms:** AC4.
- **Steps:** On `/signals/symbol-review` with `QQQ` selected, hover a solid zone dot on the daily chart → note pointer cursor + the dot enlarging with a visible ring; move off → emphasis + cursor revert. Then set the zone-visibility pill to **Both** (or **Supp**) and hover a suppressed ghost dot (Plus glyph, translucid hue).
- **Expected:** both solid and ghost dots enlarge with the ring on hover and revert cleanly; the ghost keeps its Plus shape + hue (distinct from solid while hovered).
- **Result:** ☒ PASS — user-verified 2026-11-29

### S8 — No hover affordance on chart-view
- **Confirms:** AC5 gating.
- **Steps:** On Chart View (any symbol with zone dots, e.g. `QQQ`), hover a detector dot.
- **Expected:** no pointer-cursor change and no dot enlargement — `dotHover` defaults off and only the review pane opts in.
- **Result:** ☒ PASS — user-verified 2026-11-29

## Manual UI/UX refinement pass

- Collapsed rail reads correctly at wide + narrow viewports (badge legibility, expand affordance, no layout jump).
- Filter/sort chrome matches `dse-*` compact filter rows elsewhere (strategy-manage).
- Toolbar density on the pane — does the full toolbar crowd the list+chart split?
- Hover emphasis reads on ghost vs solid dots (scale + `--fc-axis-text` ring on dark + light themes if toggled).
- **Result:** ☒ PASS — user-verified 2026-11-29

## Findings

User-reported during first scenario pass (2026-11-28) — all six fixed in-place; re-verification pending:

- **F1 — filter input looks disabled / can't click / too narrow.** No CSS culprit found (all overlays `pointer-events: none`, no global rule). **Fix (round 1):** input moved to its own `.picker-tools` row — still read as too small. **Fix (round 2):** dropped `compact` → standard 40px `dse-input` field; sort select moved into `.picker-header` beside the collapse chevron so the input spans the full pane width (~206px vs ~110px). Re-verify by clicking into it live.
- **F2 — collapsed picker leaves a dead 40px column.** `.collapsed-sidebar` aside removed entirely. **Fix:** collapse now shrinks the list pane to a slim `.list-pane-header` strip (expand chevron + current symbol + new-signal badge) — no dead column below it.
- **F3 — scrollbar on the whole panel; header scrolls away.** **Fix:** `overflow-y: auto` moved to the row list only; `.picker-header` + `.picker-tools` stay sticky above it.
- **F4 — collapsed panel doesn't show the current symbol.** **Fix:** `.collapsed-symbol` added to `.list-pane-header` — selected symbol (or queue position) renders next to the expand button.
- **F5 — chart toolbar rendered inside the chart container, pushing charts down.** **Fix (round 1):** `app-chart-toolbar` hoisted to a strip atop `.detail-wrapper` — still pushed the panes down. **Fix (round 2):** toolbar moved into the page's top band (`.page-top`) beside the title — `<header>` demoted to a plain flex row, `.detail-body` removed so `.detail-wrapper` is just list + charts. Page binds `toolbarState` pass-throughs directly via its own `ChartToolbarStateService` provider. No host `overflow: hidden` (would clip the indicator menu's absolute panel).
- **F6 — "what's the hover for?"** The AC4-mandated affordance (pointer cursor + dot emphasis) that #1761 turns into click action + row↔dot highlight sync. Kept; open question to user — drop `[dotHover]` if it reads as noise until #1761 lands.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 collapse/expand rail + badge + persistence | S1, S2 |
| AC2 filter + sort + survival | S3, S4 |
| AC3 full chart toolbar, chart-view unchanged | S5, S6 |
| AC4 marker hover (cursor + state, ghost/solid) | S7 |
| AC5 no plumbing leak into chart-view | S6, S8 |
| AC6 specs + jest + tsc green | Automated evidence |

## Regression / smoke

- [x] Picker row click still selects + re-stamps the open record (new-signal dot clears)
- [x] Occurrence list still derives rows + mint checkboxes behave (S6–S8 from #1769 UAT)
- [x] 'include IBS-suppressed' toggle still re-pushes candidates
- [x] Queue error banner + empty-queue state still render correctly
- [x] Chart crosshair still syncs across the pane's D/W/M charts

## Verdict

☒ PASS — 2026-11-29, user

## Results log

- 2026-11-28 — UAT doc created; awaiting user-driven scenario execution.
- 2026-11-28 — First user pass: 6 findings reported (F1–F6, see Findings). All five layout defects fixed (full-width filter row, dead-column-free collapse, list-only scroll + sticky header, collapsed symbol indicator, page-level toolbar strip); F6 (dot-hover purpose) answered — kept pending user confirmation. Specs 41/41 green, `tsc --noEmit` clean. Awaiting user re-verification.
- 2026-11-29 — Second user pass: F1/F5 still failing — input unchanged, toolbar strip still pushed panes down. Round-2 fixes: filter input dropped `compact` → standard 40px field, sort select moved into `.picker-header`; toolbar moved into the `.page-top` band beside the title (header demoted to flex row, `.detail-body` removed). 41/41 specs, tsc clean. Awaiting re-verification.
- 2026-11-29 — Third user pass: **"ok yes much better"** — round-2 fixes verified; subtitle dropped per user request. **UAT PASSES** — all scenarios + refinement + regression checklist marked PASS; verdict ☒ PASS. QA #1789 → RESOLVED.
