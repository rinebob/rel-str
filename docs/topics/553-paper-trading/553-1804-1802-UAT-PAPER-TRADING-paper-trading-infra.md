**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1804  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1802  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# UAT — #1802 FE-IMPL: signal-dot click-to-mint + list month shading + chart paging on /signals/symbol-review

## Scope

Four interaction-layer extensions on the symbol-review pane, completing the click-through curation flow started by #1761's snap + highlight:

1. **Dot click → toggle the occurrence row.** Clicking a signal dot on a pane chart checks/unchecks the matching occurrence through the confirmed `store.toggle` path — mint on check, delete on uncheck, per-row pending/error unchanged. Match is bar date + `signalType` (which encodes interval + direction + version). Ghost (suppressed) dots resolve to non-mintable rows and are a hard no-op — no feedback, same as clicking empty space.
2. **Signal-name cell dropped** from the occurrence list — direction + V1/V2 chip carry the identity.
3. **Chart paging controls** — « ‹ › » floating top-right of the chart area: one visible screen back/forward + jump to first/last bar, disabled at the bounds. **Per-chart, not synced:** the buttons move the *active* chart — the single layout's one chart, or the clicked cell in the triple layout (the same `activeChartInterval` the toolbar targets; the active cell shows a highlight border).
4. **Month shading** — occurrence rows shade alternately keyed on `signalBarDate` month (YYYY-MM, so year flips alternate too); first group unshaded. Divider + checkbox + `.bar-hit` unaffected.

Task acceptance criteria:
1. Dot click toggles the matching occurrence's checked state via `store.toggle` (mint/delete + pending/error unchanged).
2. Dot→occurrence match unambiguous: bar date + signalType + direction + version; ghost dots no-op.
3. Non-dot chart clicks do nothing; works on every pane chart that draws signal dots.
4. Occurrence list drops the signal-name cell; direction + version chip remain.
5. Paging: one screen back/forward + start/end, disabled at bounds; per-chart decision documented.
6. Alternate row shading by `signalBarDate` month; other row states unaffected.
7. Specs: click resolution + toggle wiring, paging bounds, month-band classing; jest + tsc green.

## Prerequisites

- The dev server is already running — steps are against the already-running app.
- Logged-in user with a symbol whose daily chart carries signal occurrences — `QQQ` qualifies (V1/V2 trend-rider dots across its daily chart; same corpus as #1761's UAT).
- A symbol with enough occurrences for the list to scroll and enough history to page — `QQQ` qualifies.
- For the ghost-dot check (S4): a bar whose occurrence row shows the **Supp** or **Both** pill — its dot is a suppressed/ghost signal.

## Getting to the feature

Route: `/signals/symbol-review`. Entry point: left nav → **Signals** → **Symbol Review** (checklist icon). Surface: title + toolbar on top, symbol picker left, occurrence list, chart stack on the right. Select `QQQ` in the picker so charts + occurrence rows are loaded. The pager buttons sit at the top-right of the chart area (« ‹ › »).

## Automated evidence (executed this session)

- `npx jest` (full suite, post-remediation) — **347 suites / 22,408 tests green**
- `tsc --noEmit` — clean on all touched files
- Focused specs: flex-chart 39 (dotClick parse/gate, paging bounds + dedupe), signal-detail 27 (passthrough, active-cell routing, `FlexChartPager` contract), page 29 (row-join toggle, W/M gate, no-row no-op), occurrence-list 14 (band classing, name-cell removal), store 45 (mintable guard), zone-visibility 12

## Scenarios

### S1 — Dot click checks the row (mint path)

- **Confirms:** AC1 — dot click → `store.toggle` → mint.
- **Steps:** On the daily chart, find a bar carrying a signal dot (V1/V2 marker). Note its date. Click the dot itself. Watch the occurrence list.
- **Expected:** the occurrence row matching that bar's date + signal checks its checkbox; the row shows the usual pending state during the write, then settles checked. A minted trade record exists (same result as ticking the checkbox).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S2 — Click the same dot again → unchecks (delete path)

- **Confirms:** AC1 — uncheck → delete through the same path.
- **Steps:** Click the same dot a second time.
- **Expected:** the row unchecks; the minted trade is deleted; pending state shows during the write.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S3 — Non-dot clicks do nothing

- **Confirms:** AC3 — only dot hits toggle.
- **Steps:** Click on a candle body, on an indicator line, and on empty chart space (all on the daily chart).
- **Expected:** nothing toggles; no row state changes; no errors in the console.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S4 — Ghost (suppressed) dot is a no-op

- **Confirms:** AC2 — suppressed dots never mint.
- **Steps:** Find an occurrence row showing the **Supp** or **Both** pill — its bar's dot is suppressed. Click that dot on the daily chart.
- **Expected:** nothing happens — the row does not check, no write fires. This is the documented no-op (no subtle feedback).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S5 — W/M chart dots no-op (daily-grain gate)

- **Confirms:** review decision — the list is daily-grain; W/M dots resolve but don't toggle.
- **Steps:** Switch to the triple layout (or otherwise expose the weekly/monthly charts). Click a signal dot on the weekly chart.
- **Expected:** no row toggles. The dot resolves (it's a real signal) but the click is gated out — same rule as #1761's W/M highlight gate. Intentional, not a defect.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S6 — Occurrence list shows no signal-name cell

- **Confirms:** AC4.
- **Steps:** Read any occurrence row in the list.
- **Expected:** each row shows date + direction + V1/V2 chip (+ suppression pill where applicable) — no signal-type name cell. Header/columns look tidy, no empty gap where the name was.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S7 — Pager: one-screen steps + jumps, disabled at bounds

- **Confirms:** AC5 — « ‹ › » behavior + bound disabling.
- **Steps:** With the daily chart showing mid-history: click **‹** — the chart pans left exactly one visible screen. Click **›** — pans right one screen. Click **«** — jumps to the first bars. Click **»** — jumps to the last bars.
- **Expected:** each click moves the visible range by one screen (or to the edge). At the leftmost position **«** and **‹** are disabled; at the rightmost **›** and **»** are disabled.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S8 — Pager moves the active chart (triple layout)

- **Confirms:** AC5 documented decision — per-chart paging on `activeChartInterval`.
- **Steps:** Switch to the triple layout. Click inside the weekly cell (it gets the active-cell border). Use **‹**/**›** — only the weekly chart pans. Click inside the daily cell → pager now moves the daily chart.
- **Expected:** the pager always moves whichever cell is active; other charts stay put. In the single layout it moves the one chart.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S9 — Pager bounds stay correct after zoom and toolbar pan

- **Confirms:** review-fixed staleness — `pagingStateChange` recaptures on zoom AND on `chartMouseUp` (toolbar pan fires no zoom event).
- **Steps:** (a) Use the zoom toolbar to zoom in on the daily chart → check the pager buttons reflect the new range (both directions enabled mid-history). (b) Switch the toolbar to pan mode, drag the chart to the right edge → **›**/**»** disable once at the last bars. (c) Pan back left → they re-enable.
- **Expected:** pager enabled/disabled state is always correct after any zoom or pan — never stale.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S10 — Month shading alternates at month boundaries

- **Confirms:** AC6.
- **Steps:** Scroll the occurrence list slowly. Watch the row background shading flip as `signalBarDate` crosses each month boundary. If the list spans a year boundary (e.g. Dec → Jan), confirm the flip still alternates there too. Snap a signal bar on the chart to show `.bar-hit`, and check a row.
- **Expected:** shading alternates once per month group (first month unshaded). Checked rows, `.bar-hit` ring, and row dividers all still render correctly on shaded and unshaded rows.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

### S11 — Row checkbox still works (regression)

- **Confirms:** the confirmed toggle path is unchanged — dot clicks share it, not replace it.
- **Steps:** Uncheck a checked occurrence row via its checkbox; check it again via the checkbox.
- **Expected:** mint/delete fires exactly as before #1802 — pending state, then settled state.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified 2026-11-29

## Manual UI/UX refinement pass

- Click-through flow: land on a screen, click each dot, page forward — does the ~10 min/symbol curation loop feel right?
- Dot click affordance: pointer cursor on dot hover; click registers on the first try (marker hit area isn't too small).
- Pager placement: « ‹ › » floats top-right of the chart area without covering meaningful chart content or fighting the toolbar.
- Month shading reads clearly against `.bar-hit` accent ring + checked-row fill.
- **Result:** ☒ PASS ☐ FAIL — user-verified 2026-11-29; pass produced findings F1–F3, remediated in-session

## Findings

- **F1 — Month shading too subtle.** `surface-container-low` read as
  indistinguishable against the base surface. Remediated: band moved to
  `surface-container-high` (3 ramp steps, still neutral so
  `.checked`/`.bar-hit` compose on top).
- **F2 — Dead column space in the occurrence list.** Dropping the name
  cell left the row's `1fr` grid track as a mid-row gap inside a 420px
  pane. Remediated: row grid packs left (all-auto columns) and
  `.list-pane` narrowed 420 → 340px — the recovered width goes to the
  charts.
- **F3 — Show/hide zoom toolbar only dimmed the icons.** Vendored
  Syncfusion never removes the once-rendered `_Zooming_KitCollection`
  SVG group (`showZoomingToolkit` early-returns when the element
  exists). Remediated: flex-chart tags its wrapper with
  `.zoom-toolbar-hidden` when `showZoomToolbar` is false and a
  `::ng-deep` rule `display:none`s the toolkit — applies to every
  `app-flex-chart` surface.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — dot click → confirmed `store.toggle` path (mint/delete, pending/error) | S1, S2, S11 |
| AC2 — unambiguous match; ghost dots no-op | S4 (match fields verified by spec) |
| AC3 — non-dot clicks nothing; works on every pane chart with dots | S3, S5 |
| AC4 — name cell dropped | S6 |
| AC5 — paging controls + bounds; per-chart decision | S7, S8, S9 |
| AC6 — month shading; other row states unaffected | S10 |
| AC7 — specs green | Automated evidence |

## Regression / smoke

- `npx jest` — 347 suites / 22,408 tests green (full suite post-remediation)
- Snap-to-bar + `.bar-hit` highlight (#1761) still works — covered by S10 steps + unchanged specs
- Other flex-chart surfaces (chart-view, sandbox) untouched — no `dotClick`/`pager` consumers there

## Verdict

PASS — S1–S11 green (user-verified 2026-11-29); refinement findings F1–F3 remediated in-session (55/55 focused specs, tsc clean).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-11-29 | #1802 | user | PASS | S1–S11 verified; F1 shading / F2 dead-column / F3 toolbar-hide remediated in-session |
