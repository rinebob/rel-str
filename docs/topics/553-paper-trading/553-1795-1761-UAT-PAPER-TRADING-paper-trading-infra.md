**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1795  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1761  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# UAT — #1761 FE-IMPL: snap-to-bar cursor + signal-row highlight on /signals/symbol-review

## Scope

Two coupled behaviors, opt-in to the symbol-review pane:

1. **Snap-to-bar cursor** — on the pane's charts, the vertical crosshair locks to the nearest bar's center instead of tracking the pointer freely. Opt-in per chart instance (`snapToBar`); chart-view, sandbox, and all other flex-chart surfaces are untouched.
2. **Bar → occurrence-row highlight** — the snapped bar's date maps to occurrence rows (`signalBarDate`); every row on the bar flags `.bar-hit` (inset accent ring), and the first match scrolls into view when off-screen. Leaving the chart or switching symbol clears it.

Deliberate decision recorded in review: **W/M chart snaps do not highlight rows** — the list is daily-grain; a weekly anchor date would join coincidentally. The snap cursor still works on W/M charts; only the highlight is daily-gated.

## Prerequisites

- The dev server is already running — steps are against the already-running app.
- Logged-in user with at least one symbol in the review queue — prior UAT used `QQQ` (daily signal dots on its chart).
- A symbol whose daily chart has bars carrying signal occurrences so the highlight has targets — `QQQ` qualifies (V1/V2 detector dots across its daily chart).

## Getting to the feature

Route: `/signals/symbol-review`. Entry point: left nav → **Signals** → **Symbol Review** (checklist icon). Surface: title + toolbar strip on top, symbol picker left, occurrence list, chart stack on the right. Select `QQQ` in the picker so charts + occurrence rows are loaded.

## Automated evidence (executed this session)

- `npx jest` (full suite, post-remediation) — **345 suites / 22,357 tests green**
- `tsc --noEmit` — clean on all touched files
- New specs: flex-chart +5 (identity emit/dedupe, leave null, off-mode silence, V-line snap position, X-exit null), signal-detail +1 (4-chart passthrough), page +2 (flag-and-clear wiring, W/M gate), occurrence-list +2 (multi-match `.bar-hit`, first-match scroll)

## Scenarios

### S1 — V-line snaps to bar centers

- **Confirms:** AC1 — snap-to-bar cursor mode on the pane's charts.
- **Steps:** On the daily (bottom) chart, sweep the pointer slowly left→right across a run of bars. Watch the vertical crosshair line.
- **Expected:** the V-line jumps bar-to-bar, always sitting centered on a bar — it never glides through the space between bars. The horizontal price line still tracks the pointer freely.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S2 — Snapped bar with signals → rows highlight

- **Confirms:** AC2 + AC3 — snapped-bar identity reaches the host; matching rows flag.
- **Steps:** Find a daily bar carrying a signal dot (zone dots from prior UAT). Hover/snap onto that bar. Watch the occurrence list.
- **Expected:** the occurrence row(s) whose bar this is gain a visible inset accent ring (`.bar-hit`). Move to an adjacent bar with no signal → no rows flagged. Move back → rows flag again.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S3 — Multiple signals on one bar → all rows highlight

- **Confirms:** AC4 — all matching rows, not just the first.
- **Steps:** Snap onto a daily bar carrying **two or more** dots (V1 + V2 signals on the same bar — check bars with stacked/overlapping dots).
- **Expected:** every occurrence row for that bar highlights simultaneously — one row per signal on the bar.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S4 — Off-screen match scrolls into view

- **Confirms:** AC3 — `scrollIntoView` on the first match.
- **Steps:** With a symbol having enough occurrences to scroll the list, scroll the list so a signal bar's row is off-screen. Snap onto that bar on the chart.
- **Expected:** the list scrolls the first matching row into view (nearest-edge, not a jump to top). If the row is already visible, nothing scrolls.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S5 — Clear on leave and on symbol switch

- **Confirms:** AC2/AC3 teardown — no stale highlight survives.
- **Steps:** Snap onto a signal bar (rows flagged) → move the pointer off the chart entirely → all rings clear. Then snap a signal bar again → select a different symbol in the picker → rings cleared, new symbol's list clean.
- **Expected:** highlight always clears on pointer-leave and on symbol switch — never a stale ring on the new symbol's rows.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S6 — W/M charts: cursor snaps, rows don't highlight

- **Confirms:** review decision — daily-grain join only.
- **Steps:** Switch the layout to triple (or check the W/M charts if already visible). Sweep the weekly and monthly charts — confirm the V-line still snaps bar-to-bar. Park on a weekly bar whose period contains signal days.
- **Expected:** the V-line snaps on W/M exactly as on D, but **no** occurrence rows highlight — the list is daily-grain. This is intentional, not a defect.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S7 — Crosshair sync unaffected

- **Confirms:** no regression — the existing crosshair broadcast still works.
- **Steps:** Hover the daily chart and watch the W/M charts' crosshairs sync to the same date region (existing behavior). Move between bars quickly.
- **Expected:** crosshair sync across panes still works as before; the snap only changes where the *hovered* chart's V-line sits.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S8 — Chart-view unchanged

- **Confirms:** AC1's opt-in — snap mode doesn't leak to other surfaces.
- **Steps:** Left nav → **Chart View**, hover its chart — the V-line should track the pointer freely (no snapping). Return to Symbol Review.
- **Expected:** free crosshair on chart-view; snap only on the review pane.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

## Manual UI/UX refinement pass

- `.bar-hit` ring reads clearly next to the `.checked` row fill — distinguishable but not fighting it.
- The snapped V-line reads as "centered on the bar" not "stuck" — check at the left/right chart edges (clamped boundary bars).
- Highlight scroll (`block: 'nearest'`) feels gentle — no violent jump on rapid sweeps.
- Rapid bar-to-bar sweeping: highlight keeps up, no flicker or lag (dedupe should keep emissions per-bar).
- Ghost-dot bars (suppressed signals, `Supp`/`Both` pill) — their occurrences highlight the same as emitted ones when the bar is snapped.

## Findings

None — user pass 1 clean, no findings.

## Traceability

| Task AC | Scenario |
|---|---|
| AC1 — opt-in snap-to-bar per chart instance; unaffected elsewhere | S1, S8 |
| AC2 — snapped bar identity (date/index) exposed to host | S2 |
| AC3 — matching row highlights + scrolls into view | S2, S4 |
| AC4 — multiple signals on one bar → all rows highlight | S3 |
| AC5 — works across computed list + doc-backed degrade | S2 (join key `signalBarDate` is identical on both contracts — covered by spec) |
| AC6 — specs + jest/tsc green | Automated evidence |
| Review decision — daily-gated highlight | S6 |
| Regression — crosshair sync intact | S7 |

## Regression / smoke

- Row checkbox toggle still mints/deletes correctly (a toggled row keeps `.checked`; `.bar-hit` + `.checked` coexist on one row).
- Picker collapse/filter/sort (#1751) still behave.
- dotHover emphasis (S7 of #1751 UAT) still works alongside snap mode.
- Symbol switch mid-hover: no console errors, charts remount cleanly.

## Verdict

**PASS** — all S1–S8 + refinement pass user-verified 2026-11-29 ("ok thats really good").

## Results log

- 2026-11-29 — Doc created at QA gate entry.
- 2026-11-29 — User pass 1: S1–S8 all PASS, refinement pass clean, zero findings. Verdict PASS. User immediately extended the interaction model (dot-click mint, list density, chart paging, month shading) — minted as follow-up task.
