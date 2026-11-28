**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1674  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1680  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# Code Review — FE: 3-state `emitted | suppressed | both` zone-marker selector across chart surfaces

**Verdict: PASS** — 3 axes (standards / spec / thermo-nuclear) over the
#1680 diff. One CRITICAL + two MAJOR findings raised and resolved
in-gate; all actionable minors fixed; new coverage added on the seams
the axes flagged. Full jest suite green (22,060 tests / 345 suites);
`tsc --noEmit` clean on every #1680 file.

## Scope reviewed

- `src/app/features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator.ts` — `ZoneMarkerVisibility` + `ZONE_MARKER_VISIBILITIES` (live beside the `markerVisibility` param); `showSuppressedSignals` bool → `markerVisibility` options param
- `src/app/features/savant-trader/utils/chart-indicators/base-indicators.ts` — `zoneMarkerSets`, `ChartExtras.zoneVisibility` (shared or per-version `{v1,v2}`), gating inside `addChartExtras`
- `src/app/features/savant-trader/utils/chart-indicators/signal-marker-converters.ts` — `zoneMarkerVisibilityFromParams` + `convertZoneDotMarkers(..., set)`; back-compat re-exports
- `src/app/features/savant-trader/utils/chart-indicators/extras-signals.ts` — `*UptickDotsV{1,2}Suppressed` computeds consuming `dotMarkers.zoneV*.suppressed` (#1728's shipped sets)
- `src/app/features/savant-trader/utils/chart-indicators.ts` — barrel re-exports
- `src/app/features/savant-trader/services/chart-toolbar-state.service.ts` — `zoneMarkerVisibility` signal + setter
- `src/app/features/savant-trader/components/chart-view-toolbar/` — selector bound on the actually-visible toolbar seam
- `src/app/features/savant-trader/components/chart-toolbar/` — `zoneVisibility` input + `zoneVisibilityChange` output pass-through
- `src/app/features/savant-trader/components/indicator-menu/` — 3-state pill row (`role="group"` + `menuitemradio`/`aria-checked`)
- `src/app/features/savant-trader/components/signal-detail/` — toolbar binding + extras gating on D/W
- `src/app/features/savant-trader/components/quick-charts/`, `gallery-card-chart/`, `portfolio-dashboard/.../position-card-chart/` — `zoneMarkerVisibility` input + gating
- `src/app/features/savant-trader/pages/flex-chart-sandbox/` — per-option visibility via params strip (first `options`-param `select` branch); `sandbox-settings.ts` retired-param migration
- Specs: `zone-marker-visibility.spec.ts` (new, 13), `indicator-menu.component.spec.ts` (new, 4), `base-indicators.spec.ts` (+4 gating), `chart-view-toolbar` binding pin, `sandbox-settings` migration pin, `st-trend-rider-dots.indicator.spec` 3-state pin, `flex-chart-sandbox` selector pins

## Findings — resolved in-gate

| Severity | Finding | Resolution |
|---|---|---|
| CRITICAL (all axes converged) | Selector wired into a dead seam — `signal-detail`'s in-template toolbar is suppressed on both its hosts, so the control was unreachable | `[zoneVisibility]`/`(zoneVisibilityChange)` bound on `chart-view-toolbar.component.html`'s `app-indicator-menu` (the visible seam); `signal-detail`'s own `app-chart-toolbar` bound for when `showToolbar` is on; spec pin verifies input mirrors the service and picks write back |
| MAJOR (standards/thermo) | Dead fallback — `zoneMarkerVisibilityFromParams` read `showSuppressedSignals`, but the sanitizer strips undeclared keys first, so the branch was unreachable | Migration moved into `sanitizeOverrides` (`sandbox-settings.ts`) where the key still exists — `showSuppressedSignals:true` → `markerVisibility:'both'`, explicit stored `markerVisibility` wins; resolver simplified; spec pins both legs |
| MAJOR (thermo/standards) | Gating placed at five call sites — every surface re-derived `zoneSets` and AND-ed flags; drift risk + noise | Gating moved into `addChartExtras` via `ChartExtras.zoneVisibility` (shared state or per-version `{v1,v2}` — covers the sandbox's per-option params); surfaces just pass dots + state |
| MINOR (standards) | `ZoneMarkerVisibility`/`ZONE_MARKER_VISIBILITIES`/`zoneMarkerSets` placed in converters, away from the code they describe | Type + const moved to `st-trend-rider-dots.indicator.ts` beside the `markerVisibility` param; `zoneMarkerSets` moved to `base-indicators.ts` beside `ChartExtras`/`addChartExtras`; converters + barrel re-export for compat |
| MINOR (standards) | Magic-string options array in the param def could drift from the type/menu | Param def uses `options: [...ZONE_MARKER_VISIBILITIES]`; the menu and spec assertions share the same const — spec pins `['emitted','suppressed','both']` |
| MINOR (standards) | Deep `utils/chart-indicators/signal-marker-converters` imports bypassed the barrel | Consumers switched to the `../../utils/chart-indicators` barrel |
| MINOR (a11y) | Selector row lacked group semantics | `role="group"` + `aria-label="Zone markers"`, `role="menuitemradio"` + `aria-checked` on pills — pinned in the new menu spec |
| MINOR (standards) | `signal-detail` spec's `MockChartToolbarComponent` missing the new input/output; input declared mid-outputs in `chart-toolbar`; `onParam` string branch didn't default-prune like the boolean branch | All three fixed |
| NIT | Spec filename carried the task-number suffix | Renamed → `zone-marker-visibility.spec.ts` |
| Coverage gap | Selector row, `addChartExtras` gating, and the toolbar binding had zero pins | New `indicator-menu.component.spec.ts` (row hidden/render/a11y/emit), `addChartExtras zoneVisibility` describe (emitted/suppressed/both/per-version), `chart-view-toolbar` binding pin |

## Notes — foreign-session collisions (not #1680)

A parallel session landed the #1759 pivot mid-review inside some scoped
files: `addReviewMarkers`/`REVIEW_OCCURRENCE_DOTS_ID`/`reviewMarkers`
removal (base-indicators, signal-detail ts+spec), `uptickDotsFromHistory`
removal, `signal-marker-converters.spec.ts` deletion, symbol-review +
signal-review.{store,service} rewrites, plus unrelated
portfolio-dashboard/bulk-swing-sweep/topic-viewer/paper-trading work.
Those hunks share this task's files but are not #1680 — partial staging
required at ship. Residual `tsc` errors in
`scripts/bulk-swing-sweep.ts` + `portfolio-dashboard.store.spec.ts` are
foreign in-flight work, outside this diff; jest is fully green.

## Pass protocol

```text
First pass complete — 1 CRITICAL (dead-seam selector wiring), 2 MAJOR (dead persisted-param fallback; gating duplicated at 5 call sites), 7 MINOR/NIT (module placement, shared const, barrel imports, a11y group, spec mock, input placement, default-prune), coverage gaps on selector row + extras gating — all remediated in-gate
Second pass complete — every finding verified fixed in the refactored diff (1564-line scoped re-diff); no new findings; coverage pins added on all flagged seams; full suite re-run green
Convergence: PASS — no critical or major findings remain; error paths (unknown values → 'emitted', legacy flat-array dotMarkers → emitted-only, missing data → empty) examined and spec-pinned
```

## Test results

- `npx jest` full suite: **22,060 passed / 345 suites** — green
- `npx tsc --noEmit`: clean on all #1680 files (2 foreign errors noted above)
- New/changed pins: 13 zone-marker-visibility + 4 indicator-menu + 4 addChartExtras gating + 1 toolbar binding + 1 migration + param-def + sandbox selector legs

## Verdict

**PASS**
