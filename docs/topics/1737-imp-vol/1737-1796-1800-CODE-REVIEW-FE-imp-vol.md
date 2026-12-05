**Topic:** SA IV Data  
**Topic Slug:** imp-vol  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** sa-iv-data-iv-metrics-ui  
**Issue:** #1796  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Task:** #1800  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# CODE-REVIEW — FE-IMPL: earnings markers on chart-view (bottom edge, am/pm) (#1800)

**Verdict: PASS** — 3 axes (Standards, Spec, Thermo-nuclear) + full suite.

```text
First pass complete — 1 major (tooltip pipeline unreachable: no prod config
sets showTooltips → [tooltip].enable=false chart-wide), ~10 minor/nit
findings across the axes.
Second pass complete — all minor/nit findings remediated in-gate (see
Remediation pass); the major was a product-scope question escalated to the
owner, resolved as gated-opt-in (showTooltips rides the IV30 selection).
Convergence: PASS — diff clean, all ACs met end-to-end, suite green.
```

## Axes summary

### Standards — PASS (no hard violations)

Contract checks pass: `from(mcp.getEarningsResults(sym))` matches the real
`Promise<EarningsResult[]>` wire contract (robinhood-mcp-client.service.ts:703);
e-series attrs follow the bespoke-series precedent; jest conventions honored
(jest.fn, setTimeout(0) flush, PT dates). Judgement calls below — all
remediated or dispositioned.

### Spec — all ACs met

| AC | Status |
|---|---|
| Bottom-edge marker honoring am/pm | MET — scatter at `y=0.05` on hidden `earningsYAxis` (0..1), am→report bar, pm→next trading bar |
| Tooltip carries date + timing + quarter | MET — `label` built converter-side (`2026-01-28 · PM · Q4 2025`), bound via `tooltipMappingName`; required the `showTooltips` gate (major, remediated) |
| Zero-earnings → no markers, no error | MET — empty inputs → no config mutation → `@if` never mounts |
| Survives range/pan (date-anchored) | MET — bar-index join recomputed per dataset |
| Specs pin am/pm, last-bar, empty | MET — iv-overlay.spec + adapter.spec + store.spec + signal-detail.spec + component.spec |

### Thermo-nuclear — PASS

Hidden always-emitted `earningsYAxis` verified as the simplest honest anchor
(the IV axis's windowed fit would clip a y=0 point whenever its min >0;
always-emitted is required by the [axes]-shape-stability constraint);
`findIndex` resolution matches the codebase's canonical first-bar idiom;
no file-size, boundary, or spaghetti regressions.

## Findings by severity

### Critical — none

### Major

1. **Tooltip pipeline unreachable on the shipping surface** — found by both
   Spec and Thermo-nuclear. `flex-chart.component.html:35` binds
   `[tooltip]="{ enable: !!config().showTooltips }"`; `tripleChartConfig`
   never sets the flag and the only setter anywhere (the sandbox) passes
   `false`. History: `showTooltips` is opt-in infra built for the sandbox
   (#477/#479) that no prod surface ever opted into — crosshair has been
   prod's only hover UX. Escalated to the owner as a product decision;
   resolved as **gated opt-in**: `showTooltips: ivOverlaySelected()` on the
   daily config (both `chartConfig` single-mode and `chartConfigDaily`
   triple-mode paths) — markers' tooltips render when the feature is active,
   zero change otherwise. Pinned by spec.

### Minor / nit — all remediated in-gate

- `EARNINGS_AXIS_DESCRIPTOR` exported from the indicator module (sibling
  parity with `IV30_AXIS_DESCRIPTOR`).
- `EarningsTiming` reused from robinhood-mcp types instead of re-declaring
  `'am' | 'pm'`.
- Shared `ivOverlayConfig` computed replaces duplicate `.find` lookups in
  the adapter.
- `normSym` helper in IvSeriesStore (5 repeated `trim().toUpperCase()`).
- `earningsData` doc no longer claims `dateToIndex` (the resolver scans
  bars — ≥/> semantics an exact-match Map can't express).
- `#1800` comment parity on the component's earnings bindings.
- Full `EarningsResult` fixture in signal-detail spec (was a structural
  subset); `earnRow` hoisted to module scope in the store spec.

### Dispositioned without change

- **Store-leg duplication** (ensure vs ensureEarnings, ~60 lines) —
  defensible: explicit legs are the codebase's established pattern
  (iv-rank.store.ts repeats the same idiom); a shared fetch-leg helper
  would be speculative generality for a 2-leg store.
- **Positional params** (`addIvOverlay(ind, points, earnings)`) — matches
  the existing simple signature style.
- **`opposedPosition: true`** on the hidden axis — documented in the
  descriptor (left slot belongs to iv30YAxis; invisible either way).

## Test results

- Full suite: **22,783 pass / 1 flaky failure** —
  `option-chart-dom.spec.ts` drawer-toggle `beforeEach` timeout (untouched
  surface, #1423); passes 10/10 in isolation. Effectively green.
- Touched suites: iv-overlay (25), iv-series.store (10),
  chart-data-adapter (52), flex-chart.component (53), signal-detail (40),
  base-indicators + trigger-bands — all green.
- `npx tsc --noEmit` — clean (pre-existing foreign errors in
  portfolio-dashboard specs / scripts excluded).

## Files in the change

- NEW `flex-chart/indicators/earnings-markers.indicator.ts` — resolver +
  hidden-axis constants/descriptor
- `flex-chart.types.ts` — `IndicatorConfig.earningsData`
- `chart-data-adapter.service.{ts,spec.ts}` — `ivOverlayConfig`,
  `earningsMarkerSeries`, always-emitted `earningsYAxis`
- `flex-chart.component.{ts,html,spec.ts}` — scatter e-series +
  `earningsAxisName` binding pin
- `iv-series.store.{ts,spec.ts}` — `ensureEarnings`/`earningsFor`/
  `earningsStatusFor` leg via `from(getEarningsResults)`
- `iv-overlay.{ts,spec.ts}` — `earningsMarkerInputs` + re-exports +
  `buildIvOverlayConfig` earnings param
- `chart-indicators.ts` barrel; `base-indicators.ts` —
  `ChartExtras.ivEarnings` + `addIvOverlay` 3rd param
- `signal-detail.component.{ts,spec.ts}` — `ensureEarnings` in the IV gate,
  `ivEarnings` extras, gated `showTooltips` on daily (single + triple)

## Notes

- `pm`-on-last-bar → **skip** (spec-pinned: the crush bar doesn't exist
  yet); `am` on a non-bar date lands on the next available bar.
- Markers ride the IV30 option end-to-end: fetch gate → shared overlay
  config → series → axis → e-series; a config exists from earnings alone
  so markers can mount while the IV line is still loading.
