**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1860  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1869  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# CODE-REVIEW — FE: chart-view + chart-view-viewport OPTIONS_ENABLED apply branches (#1869)

## Verdict

**PASS** — 2 converging review passes; 0 critical, 0 major, 0 minor, 0 nits.

## Scope

Two apply branches wire the `OPTIONS_ENABLED` pseudo-filter into the
chart-view surface (IMPL-FE §5 rows 1–2):

- `chart-view-viewport.service.ts` — `viewportSymbols` gains
  `source === OPTIONS_ENABLED → enabled ∩ tracked` (enabled set
  uppercased once per apply, pane order follows the tracked universe);
  `setActiveSource` lazy-loads `trackedSymbols` for OPTIONS_ENABLED,
  same guard as NO_MEMBERSHIP.
- `chart-view.component.ts` — `willLeaveActiveList` gains
  `filter === OPTIONS_ENABLED → false`.

Spec twins: 2 new rows in `chart-view-viewport.service.spec.ts`
(intersection + lazy-load + empty-mirror/no-fallback), 1 row in
`chart-view.component.spec.ts` (intersection + toggle-invariance +
selection retention).

## Standards axis

- Branch placement correct — before the named-list `?? []` tail so the
  pseudo-key never reaches `symbolLists()[source]` lookup.
- Normalization mirrors the #1868 seam (`enabledSet.has(symbol.toUpperCase())`)
  — enabled uppercased on build, tracked candidates uppercased on check.
- Set built once per computed evaluation, never per row — matches the
  IMPL-FE "Set once per apply" decision.
- `willLeaveActiveList → false` is the exact semantics, not a shortcut:
  the viewport's two inputs (enabled mirror, tracked universe) are both
  toggle-invariant — `trackedSymbols` is patched only by
  `loadTrackedSymbols`; `optionsEnabledSymbols` only by the mirror
  watch. Verified in store source.
- `isLiveListFilter` already whitelists OPTIONS_ENABLED (#1864) — the
  selection survives `activeList` masking and persists. Verified.

## Spec axis

| AC | Evidence |
|----|----------|
| `filter === OPTIONS_ENABLED` scopes both paths; viewport = enabled ∩ tracked | viewport branch + spec row (QQQ enabled-untracked out, TSLA tracked-disabled out); component row confirms pane + selection |
| Empty/unsynced mirror → empty view, no error, no hang | dedicated spec row — empty pane, `activeList` stays OPTIONS_ENABLED (no ALL fallback) |
| Specs alongside existing NO_MEMBERSHIP rows in each twin | rows placed adjacent in both spec files |

TEST-FE rows covered: `chart-view-viewport.service` enabled ∩ tracked;
`chart-view.component` OPTIONS_ENABLED apply-site row.

## Findings

- None.

## Ship note — foreign-hunk map

- `chart-view.component.ts` — mixed: mine = OPTIONS_ENABLED import +
  `willLeaveActiveList` branch; foreign = #1781 session's
  DsToastService/snackBar/isTrackedSymbol/onAddToTracked removals.
- `chart-view.component.spec.ts` — mixed/interleaved: mine = OPTIONS_ENABLED
  import, `optionsEnabledSymbols` signal + mock field + beforeEach reset +
  new spec; foreign = #1781 snackBar/tracked/addToTracked removals +
  trackingSymbols additions (same hunks as mine at the mock literal and
  beforeEach) + untracked-symbols spec rewrite.
- `chart-view.component.html` — 100% foreign (#1781) — do not stage.
- `chart-view-viewport.service.ts` + `.spec.ts` — 100% mine.

Hunk-filtered staging required for the two component files (same
technique as #1866/#1868).

## Regression

- Full jest suite: **361/361 suites, 23,872/23,872** green.
- `tsc --noEmit`: zero errors in touched files (2 pre-existing baseline
  error files — `scripts/bulk-swing-sweep.ts`,
  `portfolio-dashboard.store.spec.ts` — foreign to this task).
