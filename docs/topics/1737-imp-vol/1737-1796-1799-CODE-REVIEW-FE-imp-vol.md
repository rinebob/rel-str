**Topic:** SA IV Data  
**Topic Slug:** imp-vol  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** sa-iv-data-iv-metrics-ui  
**Issue:** #1796  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Task:** #1799  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-30  
**Last Updated:** 2026-12-03  

# CODE-REVIEW — FE-IMPL: iv30 overlay on chart-view (opposed y-axis) + ?iv=1 (#1799)

## Scope under review

- `src/app/features/shared/components/flex-chart/indicators/iv30-overlay.indicator.ts` (new) — `ST_IV30_OVERLAY_INDICATOR` option def, `IV30_AXIS_NAME`, `IV30_AXIS_DESCRIPTOR`, `IvOverlayPoint`, `buildIvOverlayPoints` index-join/gap builder
- `src/app/features/savant-trader/utils/chart-indicators/iv-overlay.{ts,spec.ts}` (new) — `IvMetricsRow[]` → `iv30Data` config converter (`buildIvOverlayConfig`, `iv30Points`)
- `src/app/features/savant-trader/stores/iv-series.store.{ts,spec.ts}` (new) — per-symbol one-shot `getIvMetrics` (~9.9y request), in-flight dedupe + session cache
- `flex-chart.types.ts` — `StIndicator.IV30_OVERLAY`, `IndicatorConfig.iv30Data`
- `chart-data-adapter.service.{ts,spec.ts}` — `BESPOKE_MAIN_PANE_INDICATORS` += IV30, `ivOverlaySeries` computed (raw IV, no price/log transform), `chartAxes` 5th always-emitted axis (`iv30YAxis`, main row, `visible` toggle)
- `flex-chart.component.{html,ts}` — IV `<e-series>` (`yAxisName`, `emptyPointSettings: Gap`) + passthrough
- `chart-toolbar-state.service.ts` — option registered in `ST_EXTRA_INDICATOR_OPTIONS` + `INDICATOR_MENU_BY_INTERVAL[DAILY]` only + `OPT_IN_INDICATOR_IDS`; `setIndicatorOn` added in-gate
- `base-indicators.ts` + `chart-indicators.ts` — `ChartExtras.ivOverlay` + `addIvOverlay` + barrel
- `signal-detail.component.{ts,spec.ts}` — `IvSeriesStore` inject, `ivOverlaySelected` gate + `ivSeriesFetchGate` effect, `dailyIndicators` extras wiring
- `chart-view.component.{ts,spec.ts}` — `ChartToolbarStateService` inject + `?iv=1` consumer

Foreign-session hunks in the same files (#1805 — dot dispositions, goToDate, paging) were excluded from scope.

Three axes ran in parallel: Standards, Spec, Thermo-nuclear. One **major** + convergent minors/nits — all **remediated in-gate** below and re-verified.

## Findings + in-gate remediation

### Major (remediated)

- **`?iv=1` silently no-ops when the mounted page is in single-W/M layout** (Spec + Thermo convergent): the consumer routed through `applyIndicatorToggle`, which writes only *in-scope supporting* intervals — on a same-route re-emit (browser back/forward, param change) with a W/M chart mounted, the IV id is out of scope and the set-on dropped silently. **Fix:** new `ChartToolbarStateService.setIndicatorOn(key, optionId)` — a scope-bypassing set-on write; the consumer writes the DAILY set directly (iv30 is daily-grain — DAILY is the only semantically-correct target regardless of what is mounted). Spec pin added: emits `?iv=1` while single-W is mounted → DAILY set gains the id, WEEKLY does not.

### Minor (remediated)

- `buildIvOverlayPoints` rebuilt the bar date→index map the adapter already memoizes → now takes `dateToIndex` as a param, matching the `computeTriggerBandLines` sibling signature.
- `iv30AxisDescriptor()` was a function returning a constant → slim `IV30_AXIS_DESCRIPTOR` const (`{name, opposedPosition}`); the adapter supplies the fixed `valueType`/`minimum`/`maximum`.
- Pervasive stale "RIGHT-side / opposed-side" wording (6 sites across the indicator header, adapter interface docs, component ts/html, types, base-indicators) → corrected: the price axis owns the right via its own `opposedPosition: true`; the IV axis takes the default left side (`opposedPosition: false`). Caught by all three axes.
- Series→axis template binding had no test pin (TEST doc asked for a shallow pin) → `flex-chart.component.spec.ts` describe asserts `component.iv30AxisName === IV30_AXIS_NAME` **and** the adapter's `chartAxes()` emits an axis with that name — the binding can't drift silently.

### Minor (accepted / documented)

- `iv30Data` is the 4th bespoke config side-channel (`data`/`bandData`/`triggerBandData`/`iv30Data`) — justified here (generic `data` would be log-transformed via `isPrimaryPane`); if a fifth arrives, generalize to one "externally-fed named-axis series" channel.
- The option rides `ST_EXTRA_INDICATOR_OPTIONS`, shared by every `SignalDetailComponent` host (e.g. symbol-review) — the IV toggle + fetch therefore work on any daily chart, not just chart-view. Broader than the task's "chart-view" wording but beneficial, not creep; noted.

### Nit (remediated)

- `r.iv30 as number` after a `typeof` filter → type-predicate filter (`filter((r): r is IvMetricsRow & { iv30: number } => …)`).
- `?.has(...) ?? false` on an exhaustive `Record` → direct `.has(...)`.
- Redundant `defaultOptions: { name: 'IV30' }` (label→name derivation already yields `IV30`) → removed.
- `BESPOKE_MAIN_PANE_INDICATORS` doc didn't list IV30; `ChartAxisView` `opposedPosition`/`rowIndex` docs were lower-pane-only → both updated.
- `isoDaysAgo` slices UTC (codebase convention is PT) → comment nod; harmless as a loose fetch bound.

### Nit (kept)

- `statusFor` read surface kept (future loading affordance); parallel `seriesBySymbol`/`statusBySymbol` maps kept (matches existing store patterns); two `queryParamMap` subscriptions kept (separate concerns); spec-local mocks using signal `input()`/`output()` are pre-existing, foreign.

## AC mapping (Spec axis)

| AC | Verdict |
|---|---|
| Toggle draws `iv30` on price pane on an opposed-side axis (independent scales) | **Met** — bespoke series bound to `iv30YAxis` (left); price axis owns the right |
| One `getIvMetrics` per symbol regardless of range/interval | **Met** — `IvSeriesStore` in-flight `Set` + session cache; spec-pinned |
| Gaps render as gaps | **Met** — explicit `y:null` + `emptyPointSettings: Gap`; `iv30 === 0` kept as a real value |
| `?iv=1` lands with overlay on; toggles + `?symbol=` regression-clean | **Met** — set-on write (post-fix airtight); suites green |
| Non-daily handled per IMPL decision | **Met — hide** — DAILY-only menu registration; W/M structurally unselectable |

Deferred by spec: earnings markers (#1800).

## Test results

- Full suite: **353/353 suites, 22,530 tests green** (pre-remediation) → post-remediation relay **45/45 suites, 905 tests green**; `tsc --noEmit` clean on all touched files.
- New/changed specs: iv-overlay 11, iv-series.store 6, adapter +8, chart-view +3 (incl. scope-bypass pin), signal-detail +3, flex-chart.component +1.

## Pass protocol

```text
First pass complete — 3 axes ran in parallel: 1 major (?iv=1 scope hole), 6 minors, ~8 nits surfaced.
Second pass complete — remediation diff re-checked end to end: every finding dispositioned (fixed or documented-keep); no new defects in the remediation itself; relay green.
Convergence: PASS — major remediated and spec-pinned; axes' union covers the whole change; no further passes needed.
```

## Verdict: **PASS**
