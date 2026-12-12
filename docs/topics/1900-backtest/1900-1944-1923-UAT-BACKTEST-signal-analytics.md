**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1944  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1923  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# UAT — Task #1923: FE signal-histogram dumb component (Phase 2)

## Scope

The `app-signal-histogram` ejs-chart dumb view
(`src/app/features/savant-trader/components/signal-histogram/`) — signed
Column series (longs +N / shorts −N) on a Category date axis with
scrollbar panning, a picked ETF close as a Line series on a secondary
opposed axis, `(pointClick)` → drill-down panel, filter bar
(sector/industry/capTier/universe multi-selects), overlay picker,
generatedAt display, and loading/error/empty states.

Task acceptance criteria:

- AC1 — bucket → series mapping: `{longs:3, shorts:2}` → +3 / −2 at the
  right category
- AC2 — categories in date order; overlay line joins its bar dates to
  categories
- AC3 — filter bar + overlay picker + drill-down panel wired to the store
- AC4 — empty / version-mismatch / missing-asset states render
  instructive messages
- AC5 — `npx jest src/app/features/savant-trader/components/signal-histogram`
  green

The component is **not mounted anywhere yet** — #1924 wires it into the
`flex-chart-sandbox` Signals mode. Live-chart eyeballing (category-axis
`point.x`, scrollbar behavior, ~2000-category perf, 3.2 MB asset load)
is deferred to #1924's QA and is tracked in that task's checklist.

## Prerequisites

- Repo checkout on `prod`; Node deps installed.
- No browser/route needed — the component is exercised through its spec
  suite plus a real-artifact view-state script (below). The dev server
  becomes relevant in #1924.
- `src/assets/data/signal-histogram.json` present (committed — 74,913
  rows, ~3.2 MB).

## Getting to the feature

No route exists yet — `flex-chart-sandbox` gains the `Chart | Signals`
toggle in #1924. Everything is exercised from a terminal at the repo
root:

```powershell
npx jest src/app/features/savant-trader/components/signal-histogram --coverage=false   # S1, S4, S5
npx tsx .devin/tmp/uat-1923-series.ts                                                  # S2, S3
```

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/components/signal-histogram --coverage=false`
  — 14/14 tests green.
- `npx jest src/app/features/savant-trader/components/signal-histogram src/app/features/savant-trader/stores/signal-histogram.store.spec.ts`
  — 27/27 across both suites.
- `npx tsx .devin/tmp/uat-1923-series.ts` — output in S3.
- Full suite (review time, this session): 361/361 suites, 23,869 tests.

## Scenarios

### S1 — Spec suite green (component behavior contract)

- **Confirms:** AC5, and through the 14 specs all of AC1–AC4 on the
  controlled fixture (stub store = real signals; ejs-chart stub-swap per
  the options-contract-chart precedent).
- **Steps:** run the jest command above.
- **Expected:** `Tests: 14 passed`.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — 14/14 green
  (2026-12-11, this session).

### S2 — Real-artifact category domain + signed series invariants

- **Confirms:** AC1/AC2 on real data — every bucket produces one longs
  point (≥0) and one shorts point (≤0, no −0), and the category domain is
  sorted.
- **Steps:** `npx tsx .devin/tmp/uat-1923-series.ts`.
- **Expected:** thousands of categories in date order; all longs ≥ 0,
  all shorts ≤ 0, no −0; dual-direction dates exist (the grouped-column
  case is real, not hypothetical); zero weekend dates (categories are
  trading days — the overlay joins cleanly).
- **Result:** ☒ PASS — observed: 1,839 categories sorted; 1,839 longs
  points all ≥0; 1,839 shorts points all ≤0; zero −0; **1,812
  dual-direction dates** (e.g. 2019-08-20 +3/−25); 0 weekend dates.

### S3 — Drill-down panel data on the real peak date

- **Confirms:** the panel's data contract on the heaviest real day —
  contributing symbol lists are populated and sorted per the SHARED
  contract.
- **Steps:** same script (peak-date block) +
  `npx tsx .devin/tmp/check-sorted.ts`.
- **Expected:** a peak date with a large contributing list; each of
  `longSymbols`/`shortSymbols` sorted.
- **Result:** ☒ PASS — peak 2022-10-07: +5/−163, 168 contributing
  symbols; 0 buckets with unsorted lists across all 1,839.

### S4 — State coverage: loading / error / empty

- **Confirms:** AC4 — `histogram-loading`, `histogram-error` (asserts
  the regenerate text), `histogram-empty` (controls stay live: filter
  selects + overlay input still render).
- **Steps:** inspect the S1 jest run — dedicated specs for each state
  are in the 14.
- **Expected:** all green.
- **Result:** ☒ PASS — loading, error (`'regenerate the asset'` text
  asserted), and empty-state specs green; the never-loaded transient
  reads as loading (review fix).

### S5 — Wiring: filters, overlay picker, click→drill-down

- **Confirms:** AC3 — `setFilters` called with a real `Set` on select
  change (empty selection → unconstrained); `setOverlaySymbol` on input
  change; `pointClick` → `selectDate` (re-click clears); drill-down
  clear button → `selectDate(null)`; `generatedAt` displayed.
- **Steps:** same jest run — six wiring specs.
- **Expected:** green.
- **Result:** ☒ PASS — all wiring specs green.

## Manual UI/UX refinement pass

- **Result:** Not applicable this phase — the component is unreachable
  in the app until #1924 mounts it behind the `Chart | Signals` toggle.
  The eyeball items are tracked in QA #1944 and carry to #1924's QA:
  scrollbar pan + label thinning over ~1,839 categories, grouped
  dual-direction columns, shared tooltip, opposed overlay axis,
  click→drill-down on the real chart (`point.x` = category date), and
  the ~3.2 MB / 74,913-row asset load cost (advisory from #1921).

## Findings

- None. Two documented nits from the review carry as informational:
  `'unclassified'` literal in the spec fixture (canonical sentinel
  lives in shared); `overlayLoading` has no visible indicator (IMPL
  doesn't require one).

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — bucket → +N/−N series at the right category | S1, S2 |
| AC2 — categories ordered; overlay joins categories | S1, S2 |
| AC3 — filter bar + overlay picker + drill-down wired | S3, S5 |
| AC4 — empty/version-mismatch/missing-asset states | S4 |
| AC5 — jest green | S1 |

## Regression / smoke

- `npx jest --coverage=false` (full suite, review time) — 361/361
  suites, 23,869 tests, no regressions.
- `npx tsc --noEmit` — no new errors from the changed files.
- New component only — no existing surface touched (sandbox wiring is
  #1924).

## Verdict

PASS — S1–S5 green; UI refinement deferred to #1924 (component
unreachable until the sandbox toggle exists); zero findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-11 | #1923 | devin (sess-20261208-zx4k) | PASS | S1–S5; real-artifact view-state invariants verified |
