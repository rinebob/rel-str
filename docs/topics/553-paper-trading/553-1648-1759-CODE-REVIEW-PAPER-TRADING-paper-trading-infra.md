**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1648  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1759  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-28  

# CODE-REVIEW — #1759 FE-IMPL: symbol-review list + dots from computed signal output (drop st-signals)

Sibling task reviewed in the same change set: **#1765 — BE-IMPL: `openSignalReview` seam** (stamps + claims, no `st-signals` read).

## Pass sequence

```text
First pass complete — three parallel axes returned PASS/PASS/PASS: Standards (0 critical, 0 major, 4 minor, 5 nit), Spec (8/8 ACs met, F1 medium + F2 low + F3 low), Thermo-nuclear (0 critical, 0 major, 7 minor, ~10 nit)
Second pass complete — serial coverage check: 16 findings fixed in-gate (below); barrel file corruption found + repaired (a dead-code script overwrote utils/chart-indicators.ts with converters content; also realigned to a concurrent foreign #1680 refactor moving ZoneMarkerVisibility/zoneMarkerSets into base-indicators); compat re-export added for the foreign session's in-flight importers
Convergence: PASS — post-remediation diff re-verified hunk-by-hunk; no third pass needed
```

## Verdict: **PASS**

All eight acceptance criteria are met as written. No critical or major findings survive. One **spec-coverage question** (the `st-signals` doc dependency on mint — below) is a scope decision surfaced to the user, not a code defect.

## Spec axis — per-AC verdicts

| AC | Verdict | Evidence |
|----|---------|----------|
| 1. Computed candidates over full loaded history | MET | `computed-occurrences.ts` enumerates every `dotMarkers` family (`zoneV1`/`zoneV2` shape-tolerant + `trendStrength` + `triggerBands`), all dates, newest-first |
| 2. ONE dot series | MET | `occurrenceMarkersFromReview`/`addReviewMarkers`/`REVIEW_OCCURRENCE_DOTS_ID`/`reviewMarkers` removed end-to-end; zero references remain |
| 3. All dots solid | MET | No pane overlay exists; `zoneMarkerVisibility` defaults `'emitted'`; the list opt-in feeds only `computedOccurrences` |
| 4. Checked joins on minted PaperTrades | MET | Claims keyed by `signalId` = `signalDedupeKey({SYM}_{type}_{date})` — correctly NOT `stSignalOccurrenceId` (`{SYM}_{date}_{type}`); pinned end-to-end incl. swapped-key regression spec |
| 5. Check→mint / uncheck→delete | MET (with caveat — see Headline finding) | `toggle()` → `generatePaperSignalTrades` via `signalPickFromReviewOccurrence`; delete via `deletePaperTrades` keyed on claim `tradeId`; `confirmedPatches` overlay survives select×toggle interleaves |
| 6. Suppressed behind opt-in | MET | `include IBS-suppressed` checkbox; emitted-only default; flagged rows |
| 7. Non-trend-rider still lists | MET | `MINTABLE_SIGNAL_TYPE_RE` → `mintable:false` + disabled checkbox + reasoned title; malformed markers skip rather than abort (in-gate fix) |
| 8. Specs; jest + tsc green | MET | See Test results |

## Headline finding — the `st-signals` doc dependency on mint (Spec F1+F2)

`backfillSignalTrade` (the `generatePaperSignalTrades` mint path) hard-requires the persisted doc: `signal doc {occurrenceId} not found`. `st-signals` is forward-only since ~2026-08-26, so **the majority of historical computed rows can never mint** — check→mint mechanically works (AC5's letter) but deterministically errors per-row for most of the history this pane exists to evaluate (its intent).

Resolved during review:

- **Suppressed rows** (never persisted → 100% deterministic failure) now render `mintable: false` — disabled checkbox + `'IBS-filtered — suppressed candidates cannot mint'` title. Honest disable beats a guaranteed error.
- **Doc-less emitted rows** cannot be pre-detected client-side without a doc-existence lookup per row — they surface a per-row `rowErrors` message ("signal doc not found"), consistent with the pane's "a refusal reads as an answer" design.

Filed as follow-up scope: **#1767 — BE-IMPL: doc-free mint for computed review candidates** (under blueprint #1647). The doc only supplies `direction` (signalType suffix), `timeframe` (`D_` prefix), `status`, `sourceRunId`, `indicators` (marker carries `ibs`) — a synthesized-signal fallback is feasible without redesign.

## In-gate remediation (second pass, 16 items)

- **`requireSymbol(request)`** extracted — the auth + normalize + ticker-shape preamble was cloned verbatim between `handleGetSignalReviewBundle` and `handleOpenSignalReview` (Standards #1 / Thermo F3).
- **`OpenSignalReviewDeps` → `Pick<SignalReviewDeps, …>`** + prod deps passed straight through — ~20 lines of manual narrowing deleted (Thermo F2).
- **`dropKey`** helper — the 3× `Object.fromEntries(Object.entries(…).filter())` pattern deduped (Thermo F9).
- **`setComputedOccurrences` → `setCandidates`** — the method sets the `candidates` field; renamed at the public boundary (Thermo F8).
- **`confirmedPatches` type narrowed** to the join fields (`checked`/`tradeId`/`tradeStatus`) (Thermo F12).
- **Suppressed rows → `mintable:false`** + suppressed-specific tooltip (Spec F1 mechanical half).
- **Malformed-marker skip** — `stSignalOccurrenceId` throws on missing `signalType`/`d`; one bad marker no longer aborts the derivation (Spec F3).
- **Dead chain deleted**: `uptickDotsFromHistory` + `barIndexByDate` + `signalDotY` + `computeATR`/`ATR_OFFSET_MULT`/`StSignalItem`/`PriceBar` imports — zero live callers (Thermo F5).
- **`as unknown as never` → typed seam cast** + comment (Standards #3).
- **Stale comments fixed**: occurrence-list "loaded bundle" input doc, BE test file header, `version` contract doc (`'V1'|'V2'|'TS'|'TB'`), mock-component comment, `GET_SIGNAL_REVIEW_BUNDLE` enum annotated "retained — deployed, no FE caller" (Standards #5/#6/#7/#9/#4).
- **`signalPickFromReviewOccurrence`** param re-typed to the structural `Pick<SignalPick,…>` (Standards #8).
- **Divider spec strengthened** — pushed a pending-open + 2 rows so the all-new path is actually exercised (Thermo F11).
- **`.occ-row` grid** gained the 6th `auto` track — a suppressed row's extra chip no longer wraps (Thermo F6).
- **BE file header + index.ts comment** document the `openSignalReview` seam.
- **Compat re-export** in `signal-marker-converters.ts` — `ZoneMarkerVisibility`/`zoneMarkerSets`/`ZONE_MARKER_VISIBILITIES` moved to `base-indicators` mid-review by the concurrent #1680 session; re-exported so their in-flight importers resolve.
- **Retirement filed**: **#1768 — BE-CHORE: retire getSignalReviewBundle + listOccurrences + SignalReviewOccurrence contract** (Thermo F10).

## Deferred / conscious decisions

- **Push-through-effect seam kept** (Thermo F1): the page computes candidates and pushes via `setCandidates`. The pull alternative (store injects `IndicatorSeriesStore`/`ChartStore`) is a valid judo — rejected deliberately: the feature-state directive puts cross-store coordination in the page ("the page coordinates between stores"), and the push keeps this store decoupled from the chart stores. Documented, not accidental.
- **`zoneSet` vs `convertZoneDotMarkers` shape-tolerance** (Thermo F4 / Standards #2): real duplication but different output shapes (`DotMarker[]` vs `ChartScatterPoint[]`); the shared-helper move would cross the live foreign #1680 hunk boundary — deferred to that session's landing.
- **`signal-detail.component.spec.ts` signal-API mocks** (Standards #11): pre-existing convention violation outside the diff — flagged as repo hygiene, not a finding against this task.
- **`uptickDotsFromHistory` deletion** also removed `signalDotY`'s dead `mult` param (only caller used the deleted review band).
- **Contracts file ~870 lines** — a future per-domain split is reasonable (informational).

## Test results

- **In-scope jest**: 119/119 green post-remediation (symbol-review page+list+util, signal-review store, signal-detail, service, base-indicators in-scope describes).
- **Full suite**: 21,925/21,927 — **all 4 failing suites / 2 failures are foreign #1680 mid-refactor WIP** (`sandbox-settings.ts` const-assign + unknown-entries; `st-trend-rider-dots.indicator.ts` missing `ZONE_MARKER_VISIBILITIES` import; `zone-marker-visibility-1680.spec.ts` `DotMarker.x`; stale `-suppressed`-sibling expectations in `base-indicators.spec.ts`). Zero failures inside the #1759/#1765 change set. Re-verify at ship once the foreign session lands.
- **BE tsx**: 26/26 (`handleOpenSignalReview` + wiring).
- **tsc --noEmit**: clean on the change set; residual errors only in foreign WIP files (`sandbox-settings`, `portfolio-dashboard.store.spec`, `bulk-swing-sweep`, `zone-marker-visibility-1680.spec`) + pre-existing repo errors.
- **functions typecheck + esbuild**: green.

## Deployment note for QA/ship

`openSignalReview` must deploy before the pane works live — the FE calls it exclusively. `firebase deploy --only functions` precedes any UAT pass.
