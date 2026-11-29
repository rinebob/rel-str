**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1648  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1802  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# Code Review — #1802 FE-IMPL: signal-dot click-to-mint + list month shading + chart paging

## Verdict: PASS

Three-axis review (Standards + Spec + Thermo-nuclear), two converging passes. All findings remediated in-gate — no criticals, no majors outstanding.

## Scope

| Area | Files |
|---|---|
| Store | `signal-review.store.{ts,spec.ts}` — mintable guard on `toggle` |
| Occurrence list | `occurrence-list.component.{ts,html,scss,spec.ts}` — name-cell drop, `.month-band` shading |
| Flex chart | `flex-chart.{types,component.ts,component.html,component.spec.ts}`, `services/{chart-instance.types,chart-lifecycle-facade.service}.ts` — `dotClick`/`pagingStateChange` outputs, `page`/`jumpTo`, `scatterHit` |
| Converters | `utils/chart-indicators/{base-indicators,signal-marker-converters,zone-marker-visibility.spec}` — `ChartScatterPoint += {d,signalType}` |
| Signal detail | `signal-detail.component.{ts,html,scss,spec.ts}` — `dotClick` passthrough, `pager` input/UI, active-chart routing |
| Page | `symbol-review.component.{ts,html,spec.ts}` — `onDotClick` → row-join → `store.toggle`, `pager` binding |

One foreign hunk in `base-indicators.ts` (`#1726` comment on `uptickDotsV*`) — concurrent-session work; excluded from this review and flagged for hunk-granular staging at ship.

## AC accounting (Spec axis)

| AC | Verdict | Evidence |
|---|---|---|
| 1. Dot click → `store.toggle` confirmed path | met | `symbol-review.component.ts:onDotClick` → `store.toggle`; mint/delete + pending/error unchanged (`signal-review.store.ts:328-379`) |
| 2. Match = bar date + signalType + direction + version; ghosts no-op | met | `signalType` (`D_ST_TREND_RIDER_V2_LONG`) encodes interval+version+direction; suppressed dots carry `{d,signalType}` → join non-mintable row → `!row.mintable` guard (`store:333`); no-op (vs. feedback) documented on `onDotClick` |
| 3. Non-dot clicks nothing; every dot-drawing pane | met | `onChartMouseClick` gated on `scatterHit` (marker id + `type==='Scatter'`); wired all 4 `app-flex-chart` instances |
| 4. Name cell dropped | met | `.occ-type` span + column + styles removed |
| 5. Paging + bounds-disabled + documented per-chart/synced | met | `« ‹ › »` bound to `pagingState()`; per-chart (active cell) decision documented on `pager` input |
| 6. Month shading by `signalBarDate`; other row states unaffected | met | `slice(0,7)` = YYYY-MM → year flips correct; `.month-band` declared before `.checked`, `.bar-hit` box-shadow — all coexist |
| 7. Specs green | met | 164 focused specs; full suite 22,408/22,408; tsc clean |

## Findings — all remediated in-gate

### Pass 1

| # | Severity | Axis | Finding | Remediation |
|---|---|---|---|---|
| 1 | major | TN | `datum: unknown` + anonymous `{d?,signalType?}` re-cast erased the contract | Cast to `ChartScatterPoint` (the producing type) — `symbol-review.component.ts:181` |
| 2 | major | TN | `interval?: BarsInterval` on `FlexChartDotClick` was needless optionality | Made required; `onChartMouseClick` gates emission on live `chartData()` — flex-chart.component.ts:568-578 |
| 3 | major | TN | Spec mocks couldn't pin the imperative `page`/`jumpTo` contract | New `FlexChartPager` interface — `FlexChartComponent implements` it; spec mock declares it |
| 4 | moderate | TN | **Toolbar pan left pager bounds stale** — pan calls `refreshAxis`/`refreshBound` with no `zoomComplete`/`scrollEnd` trigger (verified `zooming.js` panComplete:271-272) | `(chartMouseUp)` → `refreshChartState()` — the gesture end seam |
| 5 | moderate | TN + Std | Marker-id regex duplicated (`updateDotHover` + `onChartMouseClick`) | `scatterHit(target)` — single parse+verify site, both callers |
| 6 | moderate | Spec | `pagingStateChange` didn't emit on zoom — `onZoomComplete` skipped `refreshChartState` | `onZoomComplete` now recaptures after the Y resnap |
| 7 | minor | Std | `applyZoomProps` omitted `animateSeries=false` (every other facade render path sets it) | Added at `setXZoomPosition` — chart-lifecycle-facade.service.ts:303 |
| 8 | minor | TN | `onDotClick` re-derived `stSignalOccurrenceId` + try/catch — duplicated `computedOccurrences` logic | `store.occurrences().find(o => o.signalBarDate===d && o.signalType===t)` — self-validating against the real row list; `@st/ids` import dropped |
| 9 | minor | TN | `pageX`/`jumpToX` duplicated the fac-guard/clamp/write | `zoomableXAxis()` + `setXZoomPosition()` — one clamp/write/render site; `jumpToX` gained the missing bars-empty guard |
| 10 | nit | Std | `pagingStates: Record<string>` key type | `Record<BarsInterval>` — signal-detail.component.ts:224 |
| 11 | nit | Std | Two paging-key sources (template literal vs `chartData().interval`) could diverge | `interval` stamped on `FlexChartPagingState` — template literals dropped, `onChartPagingState(state)` keys off the payload |
| 12 | nit | TN | "non-reactive" comment was wrong — `typedChart()` IS tracked in the effect | Comment rewritten — flex-chart.component.ts:349-358 |
| 13 | — | remediation | Every `chartMouseUp` recaptures → emit churn on plain clicks | `lastPagingState` dedupe — unchanged bounds never re-emit |

### Pass 2 — clean

Re-checked the whole final diff against the findings matrix; verified each remediation in place and the remediated code for new issues (dedupe flips on interval change so dataset swaps re-emit correctly; `scatterHit` preserves the exact hover gate semantics). No new findings.

## Deferred (documented, not blocking)

- **File-size debt** — `flex-chart.component.ts` 711 lines, `signal-detail.component.ts` 556, spec ~950. Pre-existing sprawl (each chart task bolts on); `scatterHit` removed the immediate duplication driver. A `ChartDotInteractionService` extraction is the right next decomposition if a third interaction lands — flag for a cleanup task rather than this gate.
- **Pager anchors top-right of the chart area but moves the *active* cell** — defensible single-control choice (documented on `pager` input); per-cell controls would be a UX upgrade if the triple layout becomes the primary surface.

## Test results

- Focused: flex-chart 39, signal-detail 27, page 29, occurrence-list 14, store 45, zone-visibility 12 — **166 green**
- Full suite: **22,408/22,408** (347 suites)
- `tsc --noEmit`: clean on all touched files

## Pass log

```text
First pass complete — 13 findings (2 major: erased datum contract + unpinnable spec seam; 2 moderate: pan/zoom staleness + duplicated hit-test; minors/nits: animateSeries, id re-derivation, key typing, comment); all remediated in-gate
Second pass complete — clean; remediation verified in place, no new findings
Convergence: PASS — two passes converged; deferred items are documented scope questions, not blockers
```
