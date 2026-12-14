**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1819  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1826  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

## Verdict: PASS

## Summary

#1826 — FE: prod interval key + "2D" picker/menu entries + persisted-pref
sanitize. Makes `TWO_DAY` a selectable production chart interval: the
existing `FlexChartInterval` union (`BarsInterval | 'TWO_DAY'`) is adopted
as the selection key (the `BarsInterval` BE request DTO is untouched), a
`2D` pill lands between `D` and `W` on both toolbars, signal-detail merges
the FULL loaded daily series via the shared `@st/two-day-bars` fold behind
a PriceBar↔OhlcLike adapter, and clicking `2D` in triple layout flips to
single view (2D has no triple cell).

| Axis | Result |
|---|---|
| Standards | 0 critical / 0 major standing / 3 minor / 3 nit (5 fixed in-gate) |
| Spec | 3/3 ACs MET; dot-join TEST legs correctly deferred to #1827 |
| Thermo | 0 critical / 0 major standing / 3 minor / 1 nit |

## Pass protocol

```text
First pass complete — three axes returned; no critical/major findings stand (two flagged majors downgraded: sandbox fold is IMPL-sanctioned, signal-input mocks are pre-existing). Suite: 362/362 green.
Second pass complete — in-gate fixes applied and verified: shared intervalBadge() helper replaces the duplicated badge cascade, 4 stale comments corrected, twoDayIndicators dead args removed, && → ternary, mock input typed (cast gone). 9/9 touched suites re-green. New finding: transient duplicate import introduced during the badge extraction — fixed.
Convergence: PASS — zero critical/major standing; remaining minors deferred with rationale (third fold is IMPL-sanctioned, descriptor-table refactor deferred to #1827's area).
```

## Findings

### Critical / Major

None standing.

### Minor — fixed in-gate

- **Badge cascade duplicated verbatim** in `chart-toolbar.component.html`
  and `chart-view-toolbar.component.html` → extracted shared
  `intervalBadge(interval)` in `base-indicators.ts`; both templates bind it.
- **`twoDayIndicators` passed provably-dead args** (`indicatorResponse()`,
  folded `activeChartData()?.bars`) to `baseIndicatorsFor`, which already
  short-circuits TWO_DAY's intervalData — and folded bars would be the
  WRONG shape if an injector leg ever lands → passes `undefined` for both;
  #1827 decides the real source.

### Minor — deferred (with rationale)

- **Third fold copy:** `flex-chart-sandbox/two-day-bars.ts` keeps its own
  `PriceBar` fold alongside the new prod adapter. Sanctioned — IMPL-FE
  boundary says "sandbox (unchanged — it remains the experiment)" —
  but the sandbox could adopt `aggregateDailyPriceBarsToTwoDay` in a
  follow-up to kill the drift risk.
- **Per-interval copy-paste matrix** (`daily/weekly/monthly/twoDay`
  indicator computeds, `chartConfig*`, `rangeBarsFor` chains): pre-existing
  shape extended by one arm; a `Record<ChartIntervalKey, …>` descriptor
  would collapse ~150 lines — flag for #1827, which reshapes this area.
- **Spec-local mocks use signal `input()`/`output()`** in
  `signal-detail.component.spec.ts` (AGENTS.md mandates decorators):
  pre-existing debt — the diff only retyped fields, and the `jest.mock`
  hoisting hazard doesn't apply to TestBed mocks.

### Nits — fixed in-gate

- Stale "until #1826 wires" comments at
  `chart-toolbar-state.service.ts:78`, `:116`, `base-indicators.ts:71`, and
  the `signal-detail.component.ts` header ("one D/W/M chart").
- `daily && {…}` → explicit ternary in `activeChartData`.
- Mock `chartData` input typed `FlexChartDataset | null` (removed the
  call-site cast).

## Known gap (flagged, not a finding)

On `2D`, the ZONE / ZONE V2 / TREND BANDS toggles render empty panes — the
callable response carries no `twoDay` block (emitted by #1824). Menu
entries are pre-staged to light up automatically when it lands. The
`intervals.twoDay` short-circuit in `baseIndicatorsFor` is explicit, so
nothing silently injects wrong-shaped data.

## Test results

Full jest suite: **362 suites / 23,966 tests — all green**
(`npx jest --coverage=false`, ~180s). One foreign suite
(`gallery-card-actions.service.spec.ts`) false-failed earlier in the
session on a stale jest transform cache from another session's mid-edit —
green on `--no-cache` re-run; unrelated to this diff.

## Notes for QA

- `chart-view-toolbar.component.ts` carries a FOREIGN diff (another
  session's add-to-tracked removal) — ship needs hunk-level staging.
- UI surface to verify: `/trading/chart-view` — `D 2D W M` pills, merged
  candles, `2D` badge, triple→single flip on 2D click.
