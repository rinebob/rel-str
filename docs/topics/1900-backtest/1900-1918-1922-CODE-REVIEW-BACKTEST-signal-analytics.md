**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1918  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1922  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# Code Review — Task #1922: FE signal-histogram store (Phase 1)

## Scope

- `src/app/features/savant-trader/stores/signal-histogram.store.ts` (new,
  ~240 lines) — `signalStore` with `withState` / `withComputed` /
  `withMethods`: fetch + version-validate `assets/data/signal-histogram.json`,
  `buckets` via `aggregateSignalRows`, `filterOptions` (+ `UNCLASSIFIED`),
  `categories` / `selectedDateDetail`, overlay bars via
  `LocalBarReadService.getDailyBarsForRange$` with a `'none'` sentinel.
- `src/app/features/savant-trader/stores/signal-histogram.store.spec.ts`
  (new, 14 specs) — stubbed `fetch` via `jest.spyOn(globalThis,'fetch')`
  returning real `Response` objects; `LocalBarReadService` value stub;
  hand-counted fixture (6 symbols, 2 sectors, 2 capTiers, 1 attr-miss →
  UNCLASSIFIED, 12 rows on 4 dates).
- `tsconfig.json` — `@st/signal-histogram` + `@st/signal-histogram-aggregate`
  path aliases (mirroring the existing `@st/*` convention).
- `jest.config.js` — matching `moduleNameMapper` entries.

Foreign-session edits in the working tree excluded from scope.

## Standards axis

- Pattern parity: `signalStore` + `withState`/`withComputed`/`withMethods` +
  `patchState` + injected-service seam matches `latest-run.store.ts`,
  `signal-review-ui.store.ts`, `gallery-card-chart.store.ts`.
- File sizes: store ~240 lines, spec ~290 lines — under the 300-line target.
- Canonical types only: `SignalHistogramArtifact`, `SignalHistogramFilter`,
  `SignalHistogramBucket`, `SignalHistogramFilterOptions`,
  `UNCLASSIFIED`, `OhlcBar` — no redefinition, no `any`, no type-erased
  fixtures. The one cast — `(await res.json()) as SignalHistogramArtifact` —
  is the sanctioned typed boundary at the trust edge (version is validated
  immediately after).
- Spec seams are real: `Response` objects (jest's polyfill ignores the
  status init, so the helper pins `ok`/`status` via `Object.defineProperty`
  — documented in a helper comment), `{ provide: LocalBarReadService,
  useValue: { getDailyBarsForRange$: jest.fn() } }`. No `fakeAsync`/`tick`
  on the `firstValueFrom` path — the one macrotask flush is the AGENTS.md-
  sanctioned `await new Promise(r => setTimeout(r, 0))`.
- Contract baseline: `getDailyBarsForRange$(symbol, from, to)` call shape
  verified against the service signature; `fetch('assets/data/…')` is the
  TEST-FE-sanctioned seam (no HttpClient machinery).
- Fowler baseline: `distinctSorted` (3 call sites) and `overlayRange`
  (single-use namer) are justified extractions; no Duplicated Code,
  Feature Envy, or Speculative Generality spotted.
- **Fixed during review (MINOR):** `refreshOverlayBars` was `void`
  fire-and-forget over `firstValueFrom` — a rejecting Observable (the
  service swallows errors today, but the seam allows one) would have been
  an unhandled rejection. Now try/catch → empty bars, matching the
  "overlay silently absent" posture.
- **NIT (documented):** `UNCLASSIFIED` is offered in scalar filter options
  even when the real artifact has zero attr-miss rows — a dead choice on
  today's artifact. The shared contract explicitly labels it "a selectable
  filter bucket," so it stays.
- **NIT (documented):** a concurrent `ensureLoaded()` during an in-flight
  load returns immediately rather than awaiting it — correct for reactive
  signal consumers (the dumb component re-reads state on the next change).
- Error-path posture matches `LatestRunStore` (`console.error` +
  `loadError` message embedding the regenerate hint).

## Spec axis

- **AC1 (load + version-validate):** met — `ensureLoaded` dedupes
  in-flight/loaded, surfaces `loadError` on network failure, HTTP error,
  and version mismatch (`"regenerate"` embedded in the message). Specs:
  404, version-999, network-error, and retry-after-failure cases.
- **AC2 (buckets recompute + options derive):** met — `buckets` recomputes
  via `aggregateSignalRows` on `setFilters`; `filterOptions` derives
  sectors / capTiers / attributes / directions from the attr table with
  `UNCLASSIFIED` appended to scalar dimensions.
- **AC3 (overlay pick → bars; `'none'` clears):** met — `setOverlaySymbol`
  fetches `getDailyBarsForRange$` over the artifact's signal-date range;
  `'none'` clears without a fetch (asserted: `not.toHaveBeenCalled()`).
- **AC4 (jest green):** met — 14/14.
- TEST-FE fixture honored exactly (symbol/sector/capTier/miss/row/date
  counts); every TEST-FE store bullet maps to a spec.
- IMPL-FE Module 1 coverage complete; no scope creep into the #1923
  component / #1924 sandbox phases.
- Plan-vs-reality deviations (documented, consistent with the shared
  contract): `LocalBarReadService` exposes `getDailyBarsForRange$` (not the
  plan's `getDailyBars`); "stubbed fetch" honored via plain `fetch` + real
  `Response` objects rather than HttpClient.

## Thermo-nuclear axis

- State is flat and minimal; the second `withComputed` chain means
  `categories` / `selectedDateDetail` derive from `buckets` rather than
  re-aggregating three times per filter change (fixed during implement).
- Overlay race is guarded — a stale response is dropped when a newer pick
  arrives; `overlayLoading` state is owned by the store for the component
  phase's spinner.
- `ensureLoaded`'s dedupe deliberately excludes `loadError` — a transient
  failure can be retried on re-entry rather than permanently locking the
  store (fixed during implement).
- Assertions are observable (state reads, call counts, literal hand-counted
  bucket objects) — no tautologies or implementation-coupled checks.
- #1921's advisory stands for QA: the artifact is ~3.2 MB / 74,913 rows —
  worth an eyeball on load cost when the sandbox surface lands (#1924);
  the store already pays the JSON parse once and caches.

## Test results

- Full suite: 360/360 suites, 23,790 tests — green.
- `signal-histogram.store.spec.ts`: 14/14.
- `npx tsc --noEmit`: no new errors from the changed files (remaining
  errors are pre-existing foreign files).
- Real-asset contract check: committed artifact parses clean — version 1,
  349-symbol attr table, 74,913 rows sorted (d,s), dirs {long,short},
  0 attr-miss rows — matching every store assumption.

## Pass sequence

- First pass complete — 3 findings (1 minor + 2 nits): unhandled-rejection
  risk in the `void refreshOverlayBars()` path (fixed → try/catch);
  unconditional `UNCLASSIFIED` option and non-awaiting concurrent
  `ensureLoaded` (both documented, defensible). All 4 ACs re-verified.
- Second pass complete — no new findings; every changed file covered by
  ≥1 axis, error paths examined, full suite + spec green, real-artifact
  contract check clean.
- Convergence: PASS — two converging passes, no critical/major findings.

## Verdict

**PASS.** One minor fix applied in place; two nits documented with
rationale. Deviation notes (service method name, fetch seam) are
consistent with the shared contract and TEST-FE. Ready for QA.
