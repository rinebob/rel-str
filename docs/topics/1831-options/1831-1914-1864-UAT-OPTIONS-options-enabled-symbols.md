**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1914  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1864  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# UAT — FE: OPTIONS_ENABLED pseudo-filter vocabulary (#1864)

## Scope

The `OPTIONS_ENABLED` pseudo-filter vocabulary: the constant beside
`NO_MEMBERSHIP` in `common/constants.ts`, `isLiveListFilter` acceptance
(a persisted `OPTIONS_ENABLED` selection never flushes to `'ALL'`), and
the `Universe` group in `filterOptionGroups` — so "Options enabled"
appears in every list-filter dropdown after `Triage` and before
`My lists`, unconditionally. Membership resolves to an empty set until
the `st-config/optionsEnabledSymbols` slice + `shouldShowInListFilter`
branch land (#1866/#1868) — deliberate interim behavior.

Task acceptance criteria:
1. `OPTIONS_ENABLED = 'OPTIONS_ENABLED'` constant beside `NO_MEMBERSHIP` in `src/app/features/savant-trader/common/constants.ts`.
2. `isLiveListFilter` accepts `OPTIONS_ENABLED` as always-valid (a persisted selection never flushes to `'ALL'`).
3. `filterOptionGroups` emits `{label: 'Universe', options: [{value: OPTIONS_ENABLED, label: 'Options enabled'}]}` after `Triage`, before `My lists` — always present regardless of mirror contents.
4. Specs: constant, `isLiveListFilter`, and `filterOptionGroups` group emission per the `NO_MEMBERSHIP` precedent.

## Prerequisites

- Repo checkout at the state containing this task's changes (files on disk).
- `npm` deps installed; jest available (`npx jest`).
- For S5 (manual UI): the dev server at `http://localhost:4210`, signed
  in, with at least one user list so the `My lists` group renders. The
  list-filter dropdown is the same component on `trading/chart-view`,
  `signals/review`, and `trading/gallery` — any one surface suffices.

## Getting to the feature

The feature is the **list-filter dropdown** present on every savant-trader
list surface. Route: `http://localhost:4210/trading/chart-view`.
Entry point: header nav → Chart View (or direct URL). Surface: the chart
page; the list-filter dropdown sits in the page header controls (the same
`rh-select` grouping used by Signal Review and Gallery).

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/stores/symbol-list.store.spec.ts --coverage=false` — 47/47 PASS
- `grep -n "OPTIONS_ENABLED" src/app/features/savant-trader/common/constants.ts` — const + `isLiveListFilter` branch pinned (S2)
- `grep -n "lists\[filter\] ?? \[\]\|symbolLists()\[" src/app/features/savant-trader/utils/utils.ts src/app/features/savant-trader/stores/signal-review.facade.ts` — empty-set interim pins (S4)

## Scenarios

### S1 — Spec suite (vocabulary + group emission + persisted selection)

- **Confirms:** AC 1 + 2 + 3 + 4 — `isLiveListFilter(OPTIONS_ENABLED, () => false) === true`, a persisted `OPTIONS_ENABLED` selection survives a live snapshot without the key, `Universe` group emission/positioning/shape, group-order expectations incl. the interleaved `zw:` rows.
- **Steps:** `npx jest src/app/features/savant-trader/stores/symbol-list.store.spec.ts --coverage=false`
- **Expected:** `Tests: 47 passed, 47 total`
- **Result:** PASS — 47/47 green (2026-12-09, merged OPTIONS_ENABLED + zw: state).

### S2 — Source spot-check

- **Confirms:** AC 1 + 2 + 3 — `constants.ts:32` `export const OPTIONS_ENABLED = 'OPTIONS_ENABLED'` beside `NO_MEMBERSHIP` (line 23); `constants.ts:45` `filter === OPTIONS_ENABLED` in `isLiveListFilter`; `symbol-list.store.ts:158` `Universe` group literal after `Triage` (154), before `My lists` (160), unconditional.
- **Steps:** the greps under Automated evidence; visually confirm the three hunks.
- **Expected:** the three hunks as described.
- **Result:** PASS — all three hunks verified (2026-12-09); `zw:` additions sit alongside without disturbing the OPTIONS_ENABLED branches.

### S3 — Dropdown group emission (spec-level)

- **Confirms:** AC 3 — the dropdown model the surfaces render: spec asserts `groups.map(g => g.label)` equals `['Triage', 'Universe', 'My lists', 'Zone window (W)']` and `groups[1].options` is exactly `[{value: 'OPTIONS_ENABLED', label: 'Options enabled'}]`; with no nonexclusive lists the model is `['Triage', 'Universe', 'Zone window (W)']`.
- **Steps:** covered by the S1 run — cases "emits Universe between Triage and My lists" and "Universe group carries exactly the Options enabled option".
- **Expected:** `Universe` always present, single option, correct position.
- **Result:** PASS — spec assertions green.

### S4 — Interim empty-set behavior (all apply paths)

- **Confirms:** AC 2's interim half — a selected `OPTIONS_ENABLED` filter resolves to an empty set everywhere (no show-everything degeneration) until #1868 wires membership.
- **Steps:** `grep -n "lists\[filter\] ?? \[\]" src/app/features/savant-trader/utils/utils.ts` and `grep -n "symbolLists()\[" src/app/features/savant-trader/stores/signal-review.facade.ts`; confirm `utils.ts:229` `const list = lists[filter] ?? []` (unknown key → empty → `shouldShowInListFilter` false), `signal-review.facade.ts:171` `symbolLists()[listName] ?? []` → empty named lookup; `willLeaveActiveList` `!def` → false (no spurious mid-write removal).
- **Expected:** every path empty — never falls back to show-everything.
- **Result:** PASS — `?? []` on every apply path; matches the code-review walk of all five apply paths.

### S5 — Manual UI: dropdown grouping render

- **Confirms:** the rendered dropdown shows group order `Triage` → `Universe` → `My lists` → `Zone window (W)` with "Options enabled" as the sole `Universe` option; selecting it filters to an empty list (interim — expected until #1866/#1868).
- **Steps:**
  1. Open `http://localhost:4210/trading/chart-view`.
  2. Open the list-filter dropdown in the page header.
  3. Confirm group headers render in order: `Triage`, `Universe`, `My lists` (if you have user lists), `Zone window (W)`; `Universe` contains exactly "Options enabled".
  4. Select "Options enabled" — the symbol list should become empty (interim empty set, expected) and the selection should persist (reopen the dropdown: still selected, not reset to ALL).
  5. Reselect your prior filter to restore state.
- **Expected:** as above; an empty result set on selection is correct at this stage.
- **Result:** PASS — user confirmed 2026-12-09: group order Triage → Universe → My lists → Zone window (W); "Options enabled" sole Universe option; selection → empty list, selection persists.

## Manual UI/UX refinement pass

- Dropdown group ordering + labels on a live surface (chart-view or signal-review): `Triage` → `Universe` → `My lists` → `Zone window (W)`; "Options enabled" label (not raw key).
- Selection persistence round-trip: `OPTIONS_ENABLED` stays selected across dropdown reopen + snapshot (spec-pinned; visual confirm in S5 step 4).
- **Result:** PASS — confirmed via S5 (dropdown grouping, labels, persistence round-trip).

## Findings

- Transient (tracked): `signal-review.facade` export snackbar shows the raw key `OPTIONS_ENABLED` until #1870 wires the label lookup — cosmetic, degrades gracefully; flagged by the code review.

## Traceability

| AC | Scenario(s) |
|----|-------------|
| 1 — `OPTIONS_ENABLED` const beside `NO_MEMBERSHIP` | S1, S2 |
| 2 — `isLiveListFilter` accepts, persisted selection never flushes | S1, S4, S5 |
| 3 — `Universe` group after `Triage`, before `My lists`, unconditional | S1, S2, S3, S5 |
| 4 — specs per `NO_MEMBERSHIP` precedent | S1 |

## Regression / smoke

- [x] Group-order expectations incl. foreign `zw:` rows — spec green (S1/S3)
- [x] `isLiveListFilter` existing keys unaffected — `'ALL'`, `NO_MEMBERSHIP`, `zw:*`, and user-list branches all still exercised by the suite (S1)
- [x] No other surfaces touched — vocabulary-only change; full suite 357/357 at review

## Verdict

**PASS** — S1–S5 green; S5 user-confirmed live UI. QA issue #1914 resolved.

## Results log

- 2026-12-09 — S1 47/47 · S2 pinned · S3 spec-level PASS · S4 empty-set verified all paths · S5 PASS (user-confirmed live dropdown). PASS.
