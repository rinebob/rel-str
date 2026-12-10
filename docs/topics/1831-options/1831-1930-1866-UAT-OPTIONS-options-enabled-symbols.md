**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1930  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1866  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# UAT — FE: watchOptionsEnabledSymbols$ + optionsEnabledSymbols slice (#1866)

## Scope

The live mirror read-path: `SymbolListService.watchOptionsEnabledSymbols$()`
subscribes to `docSnapshots` on the `st-config/optionsEnabledSymbols`
singleton, and `SymbolListStore` holds the `optionsEnabledSymbols` slice +
`optionsEnabledStatus` (`idle|loading|ready|error`) lifecycle. The watch
opens inside `loadSymbolLists()` behind a dedupe guard, so every list-filter
surface receives the slice. Selecting "Options enabled" still filters to an
empty list — the membership branch lands in #1868; this task only delivers
the data.

Task acceptance criteria:
1. `watchOptionsEnabledSymbols$()` in `symbol-list.service.ts` — `docSnapshots` on `stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)`, `StOptionsEnabledSymbolsDoc` shape, missing doc / absent `symbols` → `[]`, no userId scoping.
2. Store state `optionsEnabledSymbols: string[]` + `optionsEnabledStatus` (`idle|loading|ready|error`) mirroring the `trackedStatus` pattern.
3. `openOptionsEnabledWatch()` behind an `optionsEnabledWatched` dedupe guard (mirrors `listsWatched`), opened from `loadSymbolLists()`; public `loadOptionsEnabledSymbols()` for retry/explicit open; error → `'error'` + guard reset + snackbar.
4. Specs: service (path, emission, missing doc → `[]`, symbols-absent → `[]`, error) + store (idle, watch open, dedupe, error/retry).

## Prerequisites

- Repo checkout at the state containing this task's changes (files on disk).
- `npm` deps installed; jest available (`npx jest`).
- Prod Firestore read access via local ADC (for S3 — read-only check, no writes).
- For S5 (manual UI): the dev server at `http://localhost:4210`, signed in.
  The list-filter dropdown is the same component on `trading/chart-view`,
  `signals/review`, and `trading/gallery` — any one surface suffices.

## Getting to the feature

The slice has **no new user-facing surface** — it populates a store slice
consumed by the existing list-filter dropdown's `OPTIONS_ENABLED` option
(membership resolution lands in #1868). Route: `http://localhost:4210/trading/chart-view`.
Entry point: header nav → Chart View (or direct URL). Surface: the chart
page; the list-filter dropdown sits in the page header controls.

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/services/symbol-list.service.spec.ts src/app/features/savant-trader/stores/symbol-list.store.spec.ts --coverage=false` — 84/84 PASS
- `npx jest src/app/features/savant-trader/swing-analysis/symbol-nav.feature.spec.ts src/app/features/savant-trader/stores/symbol-profiles.feature.spec.ts --coverage=false` — 25/25 PASS (review-fix regression suites)
- `npx tsx` prod read — `st-config/optionsEnabledSymbols` exists, `symbols=130`, `source=sa-reconcile`
- Source pins — `watchOptionsEnabledSymbols$`, slice fields, guard, `loadSymbolLists` hook (S2)

## Scenarios

### S1 — Spec suite (service + store slice)

**Feature confirmed:** all four acceptance criteria at unit level.
**Steps:** run

```powershell
npx jest src/app/features/savant-trader/services/symbol-list.service.spec.ts src/app/features/savant-trader/stores/symbol-list.store.spec.ts --coverage=false
```

**Expected:** both suites green — service cases pin the singleton path,
emission, missing-doc/`symbols`-absent → `[]`, error propagation; store
cases pin `idle` default, `loadSymbolLists` opens the watch,
`loading`→`ready`, dedupe, error → `'error'` + guard reset + retry.
**Result:** PASS — 84/84.

### S2 — Source pins

**Feature confirmed:** the implementation matches the reviewed shape.
**Steps:** run

```powershell
grep -n "watchOptionsEnabledSymbols" src/app/features/savant-trader/services/symbol-list.service.ts
grep -n "optionsEnabledSymbols\|optionsEnabledStatus\|optionsEnabledWatched" src/app/features/savant-trader/stores/symbol-list.store.ts
grep -n "stConfigDocPath\|runInInjectionContext\|?? \[\]" src/app/features/savant-trader/services/symbol-list.service.ts
```

**Expected:** service method present with `docSnapshots` +
`stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)` +
`runInInjectionContext` + `?? []` fallbacks; store exposes both state
fields + private guard + `loadSymbolLists` opens the watch.
**Result:** PASS — pins verified in review + re-confirmed.

### S3 — Live mirror doc readable at the client path

**Feature confirmed:** the document the watch subscribes to exists in prod
with the expected shape (client read is allow-listed by the #1863 rules).
**Steps (executed this session via admin SDK — same doc the client reads):**

```powershell
# functions/scripts temp read (firebase-admin, ADC)
const snap = await admin.firestore().doc('st-config/optionsEnabledSymbols').get();
```

**Expected:** `exists=true`, `symbols` array populated, `source=sa-reconcile`.
**Result:** PASS — `exists=true symbols=130 source=sa-reconcile updatedAt=2026-12-09T05:46:06Z`, sample `AAPL,ADBE,ADSK,AKAM,AMAT,AMD,AMZN,APP`.

### S4 — Error path

**Feature confirmed:** a stream error flips `optionsEnabledStatus` to
`'error'`, resets the dedupe guard, shows a snackbar, and a subsequent
`loadOptionsEnabledSymbols()` re-opens a fresh watch.
**Steps:** spec-covered — the store spec emits `subject.error()`, asserts
status `'error'` + guard reset, then drives a fresh subject through the
retry and asserts re-subscription.
**Expected:** covered by S1's green suite (error + retry cases).
**Result:** PASS — spec-covered; no manual repro needed (requires
fault injection).

### S5 — Live dropdown (user-observed)

**Feature confirmed:** the watch opens in the real app without surfacing
errors; interim empty-set behavior is unchanged from #1864.
**Steps:** open `http://localhost:4210/trading/chart-view` → open the
list-filter dropdown → `Universe` group → select `Options enabled` →
confirm the chart list renders empty (interim) and **no error snackbar**
appears (a Firestore read/permission failure would surface one).
**Expected:** "Options enabled" selectable, empty list, no snackbar, no
console errors.
**Result:** PASS — user-confirmed on `trading/chart-view` at
`http://localhost:4210` (empty interim list, no error snackbar).

## Manual UI/UX refinement pass

Not applicable — no new user-facing surface. The only visible control is
the `OPTIONS_ENABLED` dropdown option shipped in #1864 (already QA'd);
this task feeds it data invisibly until #1868 wires membership.

## Findings

- None expected. Spec-mock gap found during review (8 `symbol-nav`
  failures) was fixed in flight — see review doc.

## Traceability

| AC | Scenario |
|----|----------|
| 1 — service watch$ on singleton, fallbacks → `[]` | S1, S2, S3 |
| 2 — store slice + status lifecycle | S1, S2 |
| 3 — dedupe guard + `loadSymbolLists` hook + error/retry | S1, S2, S4 |
| 4 — specs | S1 (+ S4 regression) |
| Interim: OPTIONS_ENABLED resolves empty until #1868 | S5 |

## Regression / smoke

- [x] `symbol-nav.feature.spec.ts` + `symbol-profiles.feature.spec.ts` — 25/25 PASS (spec-mock surfaces updated for the new service method)
- [x] Full jest suite — green end-to-end post-fix (23,636 tests; see review doc)
- [x] S5 — live dropdown unchanged for non-Universe selections (user-confirmed)

## Verdict

PASS — S1–S5 green. Slice delivers the live 130-symbol mirror to the store
invisibly; "Options enabled" still filters empty by design until #1868 wires
the membership branch.

## Results log

- 2026-12-09 — S1 84/84 green; S2 pins re-confirmed; S3 prod doc read `symbols=130`; S4 spec-covered; S5 user-confirmed PASS. QA #1930 → RESOLVED.
