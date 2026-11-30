**Topic:** SA IV Data  
**Topic Slug:** imp-vol  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** sa-iv-data-iv-metrics-ui  
**Issue:** #1796  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Task:** #1798  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# CODE-REVIEW — FE-IMPL: /options/iv-rank table + IvRankStore (#1798)

## Scope under review

- `src/app/features/savant-trader/stores/iv-rank.store.ts` (new) — fetch-once `getIvRank$`, PRIMARY∪SECONDARY intersect, `displayRows`/`visibleRows` refinement
- `src/app/features/savant-trader/stores/iv-rank.store.spec.ts` (new) — 17 specs
- `src/app/features/savant-trader/pages/iv-rank/iv-rank.component.{ts,html,scss}` (new) — dumb-view 13-column table
- `src/app/features/savant-trader/pages/iv-rank/iv-rank.component.spec.ts` (new) — 10 specs
- `src/app/core/common/interfaces.ts` — `AppRoutes.IV_RANK`
- `src/app/core/common/constants.ts` — `PAGE_INFO[IV_RANK]` + Options nav entry (foreign `PROMOTE_TO_TRACKED` hunk excluded)
- `src/app/core/core-routes.ts` — lazy route + `authGuard`
- `src/app/core/common/nav-sections.spec.ts` — pinned arrays updated

Three axes ran in parallel: Standards, Spec, Thermo-nuclear. **No blockers, no majors** — Spec axis PASS on all 6 ACs. A consistent minor set was **remediated in-gate** (below) and re-verified.

## Test results

| Suite | Result |
|---|---|
| `iv-rank.store.spec` + `iv-rank.component.spec` | 27/27 green |
| `nav-sections` + `core-routes` + `iv-metrics.service` | green (163 touched total earlier) |
| Full suite | 349 suites / 22,430 tests green |
| `tsc --noEmit -p tsconfig.app.json` | clean |

## Axis verdicts

| Axis | Verdict |
|---|---|
| Standards | PASS — convention-faithful (feature-state, OSD store/page idioms, contract gates, SCSS mixins all verified) |
| Spec | PASS — all 6 ACs MET with file:line evidence; TEST-plan coverage complete; no scope creep |
| Thermo-nuclear | No blockers — reactivity graph traced clean (catalog→displayRows→visibleRows recompute real), sort/compare correct, async lifecycle sound |

## In-gate remediations

1. **`minN` gate (both axes' strongest minor)** — the floor was hardcoded to `ivN360` while the wire `minN` is "a floor on the *sort window's* `ivN`." Now `ivNFieldForSort(sortField)` derives `ivN{W}` (`symbol` sort → 360 fallback); a row with `ivN30=5, ivN360=250` correctly drops when sorted by `ivRank30`. Spec-pinned.
2. **Symbol-case normalization** — `IvRankRow` doesn't pin wire casing; a lowercase `aapl` row would degrade to a `—` row indistinguishable from real absence. Snapshot keys now normalize `.toUpperCase()` at the Map, and display rows carry the member's canonical casing (spec-caught: the row's `symbol` initially stayed wire-verbatim). Spec-pinned.
3. **`displayRows` consumes `listMembers()`** — the duplicate union derivation killed; store restructured to three `withComputed` blocks (listMembers → displayRows → visibleRows) since same-block computed refs don't resolve.
4. **Empty-table affordance** — load failure or filter-to-zero rendered a bare 13-column header; `.table-wrap` now branches to `.empty-table-message` when `visibleRows` is empty (rows-keyed `isEmpty` preserved for the cold-empty state). Spec-pinned.
5. **Spec hardening** — `symbolLists` stub → real `signal` (pins the recompute chain), plus pins for lowercase intersect, second `load()`, `asOfDate`, `setMinN` clamps (neg/NaN/fractional → `Math.floor`), sort tie-stability, empty-table message; component `isEmpty` stub re-keyed to `rows` matching the real derivation.
6. **Nits** — `IvRankSortDir` now aliases the contract's `IvRankDirection`; dead imports (`firstValueFrom`, `of`) dropped; minN input is static-initial (no `0` write-back fighting typing).
7. **Doc drift** — PRD (`:28`,`:89`,`:91`) and IMPL (`:78`,`:82`) enumerated an `iv30` column (14-col set) and a fixed-`ivN360` floor; both corrected to the wire-verified 13-column contract and sort-window `minN`. TEST doc `minN` line updated to match.

## Deferred items (not defects)

- **Keyboard a11y on `th`/`tr` click handlers** — repo-wide gap, identical to OSD/scanner; a one-off fix here would fork the convention. Candidate for a repo-level a11y task.
- **`unauthenticated` code-prefix variant** (`functions/unauthenticated` observed in `dev-screenshot`) — sibling stores share the same mapping; repo-wide, not new risk.
- **`load()` keeps stale rows on reload failure** — deliberate "never a silent empty": error banner + last-good rows. No pin needed.
- **`h2` page title duplicating global-header identity** — mixed precedent (`symbol-review` h1, `analysis` h2); it hosts the `as-of` stamp.
- **`unsubscribe()` doesn't cancel the in-flight callable promise** — last-subscription-wins is correct; extra fetch is harmless.
- **`CommonModule` unused** — defensive-import convention (OSD identical).

## Verdict

**PASS** — all 6 ACs met, three axes converged, minors remediated and spec-pinned in-gate. Task → `7_QA`; QA issue minted for acceptance.

## Getting to the feature (for QA)

- **Route:** `/options/iv-rank` — Sidenav ▸ **Options ▸ IV Rank** (last item in the section).
- **Surface:** 13-column snapshot table; symbol filter + `minN` inputs top-right; row click → `/trading/chart-view?symbol={sym}&iv=1`.
