**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1904  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Test Plan — FE: Signal Date Histogram Surface

## Scope

FE area — `signal-histogram.store`, `signal-histogram.component`, and the sandbox view-mode integration. Covers the three FE phases (store, component, sandbox wiring).

## E2E User Journeys

- **Dev-server eyeball** — `ng serve` → `/flex-chart-sandbox` → click `Signals` → committed asset loads → clustered columns render, SPY overlay visible → change sector filter → chart re-aggregates → click a peak column → symbol list panel populates. Manual (matches the analysis page precedent — no e2e harness for sandbox surfaces).
- **Stale-asset path** — point the store at a fixture with `version: 999` → visible "regenerate" error, no chart.

## Integration Tests

`signal-histogram.store.spec.ts`:

- **Asset load** — stubbed `fetch` returns a fixture artifact → `artifact`/`buckets` populate; filter options derive from the attr table.
- **Filter → re-aggregate** — set `sectors={'TECHNOLOGY'}` → `buckets` reflect only matching rows (fixture with known counts — assert exact bucket values, not just lengths).
- **Overlay fetch** — `LocalBarReadService` stub returns bars → `overlayBars` set; pick 'none' → cleared.
- **Selection** — `selectDate('2026-08-17')` → `selectedDateDetail` carries that date's symbol lists.
- **Error states** — fetch rejects → `loadError`; version mismatch → `loadError` with regenerate message.

`flex-chart-sandbox.component.spec.ts` additions:

- Mode toggle swaps regions — `view-signals` click → histogram element rendered, chart region hidden; back to `view-chart` → chart restored.
- Existing chart-mode specs unchanged (regression fence — they must pass unmodified).

## Unit Tests

`signal-histogram.component.spec.ts` (dumb-view level, store mocked or driven via inputs per spec precedent):

- Bucket → series mapping — a bucket `{longs:3, shorts:2}` produces a +3 longs point and −2 shorts point at the right category label.
- Categories ordering — unsorted buckets render in date order.
- Overlay join — a bar whose date has no bucket still maps onto its category (or gaps correctly if categories exclude it — assert whichever the store produces).
- Empty buckets → empty-state element, not a broken chart.
- `data-testid` hooks: `view-signals`, filter selects, drill-down panel, generated-at display.

## Test Seams

- Store is the seam — all lifecycle logic tested there with stubbed `fetch` + `LocalBarReadService` (no TestBed HTTP machinery needed; pattern per existing store specs).
- Component specs assert derived view-state only — chart config objects and series data, not canvas pixels (Syncfusion renders to canvas; assert inputs, per analysis-histogram precedent).

## Test data / fixtures

Fixture artifact literal in the store spec — ~6 symbols across 2 sectors, 2 capTiers, one UNCLASSIFIED, ~12 signal rows on 4 dates, `version: SIGNAL_HISTOGRAM_ARTIFACT_VERSION`. Small enough that every expected bucket count is hand-verifiable. A second fixture with `version: 999` for the mismatch path. `LocalBarReadService` stub returns a 3-bar series with dates overlapping/non-overlapping bucket dates.

## Existing Test Coverage

- `analysis-histogram.component.spec.ts` — the ejs-chart spec precedent to imitate (asserting config/series inputs, empty states).
- `flex-chart-sandbox.component.spec.ts` — existing mode-toggle coverage (`dataMode` real/synthetic); new specs follow its `data-testid` + decorator-mock conventions (jest.mock-hoisting rule: spec-local mocks use decorators, not signal inputs).
- `signal-histogram.store.spec.ts` patterns from existing savant-trader store specs.

## Edge Cases

- Asset fetch 404 (generator never run) → instructive empty state, no crash.
- Asset valid but zero rows after filters → empty-state, controls still live.
- Overlay symbol with no `symbol-data` → overlay silently absent, histogram still renders.
- Rapid mode toggling → no dangling fetch (store loads once, caches).
- Sandbox Chart mode untouched — its full existing spec suite must pass unchanged.

## Verify relay

```powershell
npx jest src/app/features/savant-trader/stores/signal-histogram.store.spec.ts
npx jest src/app/features/savant-trader/components/signal-histogram
npx jest src/app/features/savant-trader/pages/flex-chart-sandbox
```
