**Topic:** Paper Trading  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1648  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1761  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# Code Review — #1761 snap-to-bar cursor + occurrence-row highlight

## Pass sequence

```text
First pass complete — 3 axes ran in parallel (Standards / Spec / Thermo-nuclear). Union: 0 critical, 0 major, 8 minor, 6 nit, 1 thread-level observation. Convergent theme: the daily-grain join was silently binding W/M chart snaps to daily rows; plus small mechanical minors (tracked-dep in reset effect, delta=0 NaN, parallel DOM-index join in the scroll effect, two uncovered null-emit paths).
Second pass complete — every finding dispositioned; 5 remediated in-gate (DAILY gate, clearBarSnap extraction removing the snapToBar() tracked dep, delta>0 guard, collapsed .bar-hit scroll query, X-exit spec + enum-literal mock fixes); dataset-swap spec documented-unspecced (jsdom cannot survive a second view-check on a mounted ejs-chart); `index` field kept per AC2; `EMPTY_SET` duplication accepted; PRD US2 focus-direction flagged as thread-level. No file slipped past the union of the axes.
Convergence: PASS — all minors remediated or justified; no critical/major findings; post-remediation suite green (345 suites / 22,357 tests) and tsc clean on all touched files.
```

## Verdict: PASS

## Scope

13 files. `flex-chart` gains opt-in `snapToBar` input + `barSnap` output (`{index, date, interval}`, `FlexChartBarSnap`) with the V-line locking to bar center; `signal-detail` passes both through on all 4 chart instances; the page maps `snappedBarDate` → `highlightedOccurrenceIds` → `occurrence-list`'s new `highlightedIds` input → `.bar-hit` + `scrollIntoView`.

## Axis summaries

**Standards** — clean, convention-consistent. No critical/major. Minors: `snapToBar()` read inside the chartData effect made the input a tracked dep of an unrelated reset (fixed — `clearBarSnap()` reads only `lastSnappedIdx`); `visibleRange.delta === 0` → `NaNpx` on the snapped V-line (fixed — `delta > 0` guard); duplicated clear block (fixed — extracted `clearBarSnap()`); `afterRenderEffect` refired + re-scrolled on unrelated `occurrences()` churn (fixed — collapsed to `.occ-row.bar-hit` query, `highlightedIds()` sole dep). Verified clean: zone lifecycle (fast path outside Angular, re-entry only on change), bounds clamping, signal input/output usage, mock conventions per AGENTS.md.

**Spec** — all 6 ACs met. AC5 note: `signalBarDate` is identical format on computed and doc-backed occurrence contracts, so the join works across both list paths. F1 (cross-grain join — W/M anchor dates coincidentally matching daily rows) resolved by gating `onBarSnap` on `BarsInterval.DAILY`; the snap cursor still works on W/M, rows flag only on daily bars — recorded as the product decision, reversible if range-join is wanted later. F2 coverage partially addressed: X-bounds-exit `null` spec added; dataset-swap `null` documented-unspecced (shares `clearBarSnap()` with the leave path; a second `detectChanges`/`tick`/`flushEffects` re-enters ejs-chart `ngAfterContentChecked` → `dataBind`, which jsdom cannot survive).

**Thermo-nuclear** — no structural blockers; "minimal seam" confirmed (one tracked field, one emission branch on the existing zone gate, one ternary, one helper). Findings #1 (tracked dep), #3 (cross-interval join), #4 (parallel DOM-index join) all remediated. Finding #2 (`index`/`interval` unconsumed) resolved: `interval` now consumed by the DAILY gate; `index` retained — AC2 requires "date/index" exposed. Reed lens: page-level `snappedBarDate` × `store.occurrences()` computed is the correct layer — ephemeral cursor state stays out of the store.

## Findings by severity

| Severity | Finding | Disposition |
|---|---|---|
| minor | W/M snaps joined daily-grain rows on coincidental anchor dates (all 3 axes) | Fixed — `onBarSnap` gates on `BarsInterval.DAILY` |
| minor | `snapToBar()` tracked dep inside chartData reset effect; stale corner on input flip (Standards #2, TN #1) | Fixed — `clearBarSnap()`, unguarded by the input |
| minor | `visibleRange.delta === 0` → `NaNpx` (Standards #3, TN #5, Spec nit) | Fixed — `delta > 0` guard |
| minor | Scroll effect duplicated match as DOM-index join + re-scrolled on `occurrences()` churn (TN #4, Standards #5) | Fixed — `querySelector('.occ-row.bar-hit')`, sole dep `highlightedIds()` |
| minor | Null-emit paths untested — X-bounds exit, dataset swap (Spec F2, Standards #7, TN #7) | X-exit spec added; dataset-swap documented-unspecced (jsdom/ejs-chart limitation, shared `clearBarSnap()`) |
| nit | Duplicated clear blocks | Fixed — `clearBarSnap()` |
| nit | `index` field unconsumed (TN #2) | Kept — AC2 mandates "date/index" |
| nit | Dead `crosshairIdx !== -1` in V-line ternary (TN #5) | Removed — `insideX` is the identical condition |
| nit | `'1d'` literal vs `BarsInterval` enum; `output<unknown>()` mock | Fixed — `'DAILY'` / `output<FlexChartBarSnap \| null>` |
| nit | `EMPTY_OCC_SET`/`EMPTY_SET` duplicate consts across modules | Accepted — per-module defaults |
| — | PRD US2 row/marker→chart "focus" direction has no owner (Spec F3) | Flagged — thread-level, needs a follow-up task |

## Test results

- Full suite post-remediation: **345 suites / 22,357 tests — all green** (`npx jest --coverage=false`).
- `tsc --noEmit`: clean on all touched files (pre-existing failures in `portfolio-dashboard.store.spec.ts` belong to a foreign session).
- New specs: flex-chart +5 (identity emit/dedupe, leave null, off-mode silence, V-line snap position, X-exit null), signal-detail +1 (4-instance passthrough), page +2 (flag-and-clear wiring, W/M gate), occurrence-list +2 (multi-match `.bar-hit`, first-match scroll).

## Hand-off notes for QA

- Cross-grain decision: W/M chart snaps never highlight rows — intentional (daily-grain list). If a tester expects "the week's signals" on a weekly snap, that's the follow-up range-join, not a defect.
- PRD US2's reverse direction (row→chart focus, marker click) has no owner — raise at thread level.
