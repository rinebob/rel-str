**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1918  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1923  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# Code Review — Task #1923: FE signal-histogram dumb component (Phase 2)

## Scope

- `src/app/features/savant-trader/components/signal-histogram/signal-histogram.component.ts`
  (new, ~160 lines) — `app-signal-histogram` standalone, OnPush,
  `inject(SignalHistogramStore)`; derived `longsData`/`shortsData`
  (signed, −0 normalized), `overlayData` (category-joined line points),
  Category x-axis config + scrollbar zoomSettings, opposed overlay axis
  (conditional), `onPointClick` → `selectDate` toggle, filter/overlay
  change handlers.
- `signal-histogram.component.html` (new) — filter bar (4 `<select
  multiple>`), overlay datalist input (`none` + ETFs), `generatedAt`
  display, state chain (error → loading → empty → chart), `ejs-chart`
  with 2 Column + 1 conditional Line series, drill-down panel.
- `signal-histogram.component.scss` (new) — controls row, states,
  drill-down columns.
- `signal-histogram.component.spec.ts` (new, 14 specs) —
  `overrideComponent` swaps `ChartModule` for `ejs-chart` /
  `e-series-collection` / `e-series` stubs (`@Input()`/`@Output()`
  decorators per AGENTS.md); stub store = real `signal()`s + `jest.fn()`
  via `{ provide: SignalHistogramStore, useValue }`; assertions on
  stubbed series inputs + DOM hooks, never canvas pixels.

Sandbox wiring is #1924 — out of scope here.

## Standards axis

- Pattern parity: `analysis-histogram.component` render precedent
  (standalone ejs-chart, providers list, literal-sweep exception
  comments for canvas literals); `inject(Store)` matches the
  store-consuming-view convention (portfolio-dashboard, heatmap, etc.).
- File sizes well under 300; canonical types reused; no `any`, no
  type-erased fixtures; spec-local mocks use `@Input()`/`@Output()`
  decorators (the AGENTS.md hoisting rule).
- Spec seams are real: stubbed series inputs asserted verbatim;
  `select multiple` exercised through real DOM events; sanctioned
  macrotask-free flow (no async in the component besides ctor
  `ensureLoaded`, asserted via spy).
- **Fixed during review (MINOR):** `width="2"` on the overlay e-series
  passed a string to a number-typed input → `[width]="2"`.
- **Fixed during review (MINOR):** the state chain sent the never-loaded
  transient (`!artifact() && !loading() && !loadError()`) to "No signals
  match the current filters" — a wrong message; now reads as loading.
  Ordering caveat caught on the same pass: `loadError` implies
  `!artifact()`, so the error branch must precede the `!artifact` branch
  — it does.
- **Fixed during implement (MINOR):** `-b.shorts` emitted `-0` for
  zero-shorts buckets — normalized to `+0`.
- **Fixed during implement (refinement):** the opposed overlay axis is
  conditional on `overlayData` — previously rendered a stray "none
  close" title when the overlay is `'none'`.
- **NIT (documented):** `'unclassified'` literal in the spec fixture
  mirrors real attr-table values; the canonical `UNCLASSIFIED` sentinel
  lives in the shared/store layer.
- **NIT (documented):** `overlayLoading` isn't surfaced as a visible
  indicator — IMPL doesn't require it; dev surface.
- Fowler baseline: no duplication/feature-envy/speculative-generality
  findings; the pointClick re-click-to-clear is a small consistent
  toggle, not scope creep.

## Spec axis

- **AC1 (bucket → series, `+3`/`−2` at right category):** met — spec
  asserts both series' `dataSource` verbatim.
- **AC2 (categories date-ordered; overlay joins):** met — order-
  preservation spec + overlay-join spec (non-category dates drop);
  ordering guarantee is the store's `(d,s)`-sorted contract, the view
  preserves it without re-deriving.
- **AC3 (filter bar + overlay picker + drill-down wired):** met —
  `setFilters` asserted with a real `Set`, `setOverlaySymbol`, drill-down
  symbol lists + clear.
- **AC4 (empty/version-mismatch/missing-asset instructive states):**
  met — error spec asserts the regenerate text; empty-state keeps
  controls live.
- **AC5 (jest green):** met — 14/14.
- TEST-FE bullets: series mapping, ordering, overlay-join, empty-state,
  `data-testid` hooks — all covered. Plan-vs-reality: cited
  `analysis-histogram.component.spec.ts` doesn't exist — the real
  precedent is `options-contract-chart.component.spec.ts` (stub-swap),
  which the spec follows; "signal-review multi-select pattern" is pills
  — `<select multiple>` chosen (73 industries can't be pills) matching
  the sandbox's control vocabulary.
- Edge cases covered: zero-rows-after-filter empty state; overlay
  symbol with no matching dates → series omitted (silently absent);
  ensureLoaded called on mount (mode-entry; store dedupes).

## Thermo-nuclear axis

- Dumb-view boundary is clean: every rendered value is a store signal
  or a derived computed; handlers delegate — no lifecycle or fetch
  logic in the view.
- `overlayData` join is O(categories) per change — trivial.
- `PointClickArgs` is a structural subset of Syncfusion's
  `IPointEventArgs` — honest typing (the real arg satisfies it).
- One watch for QA: `point.x` on a Category axis must be the category
  string (the date) — Syncfusion's Points model carries the x value;
  verified by the stub spec only, so eyeball the click→drill-down on
  the real chart in #1924's sandbox run.

## Test results

- `signal-histogram.component.spec.ts`: 14/14.
- Full suite: 361/361 suites, 23,869 tests — green (worker-teardown
  warning is pre-existing).
- `npx tsc --noEmit`: no new errors from the changed files (15 errors,
  all pre-existing foreign files).

## Pass sequence

- First pass complete — 5 findings (2 minors fixed in-review: string
  `width` binding, wrong transient state message + its branch-ordering
  correction; 1 order-preservation spec added for the TEST-FE bullet;
  2 nits documented). All 5 ACs re-verified.
- Second pass complete — no new findings; every changed file covered
  by ≥1 axis, state-chain truth table rechecked (error → loading →
  empty → chart, no unreachable branches), 14/14 + full suite green.
- Convergence: PASS — two converging passes, no critical/major
  findings; deviations (spec precedent, select pattern) consistent
  with repo conventions.

## Verdict

**PASS.** Two minor findings remediated in place; ordering spec added.
Carry to QA: eyeball `point.x`→date on the real chart once the sandbox
hosts it (#1924), and the ~3.2 MB asset load-cost advisory from #1921.
