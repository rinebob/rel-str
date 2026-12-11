**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1934  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1868  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-11  

# UAT — FE: shouldShowInListFilter OPTIONS_ENABLED branch (#1868)

## Scope

The shared apply seam goes live: `shouldShowInListFilter`'s required
`optionsEnabledSymbols: ReadonlySet<string>` param + `OPTIONS_ENABLED`
membership branch. Every surface riding the seam — signal-review
(`buildFilteredCandidates`/`buildSymbolGroups`), savant gallery
(`filterGalleryCards`), portfolio-gallery (`filterPositionCards`) — now
filters "Options enabled" against the real ~130-symbol mirror instead of
the interim empty set. Chart-view / symbol-nav per-surface branches are
still #1869/#1870 — those surfaces still filter empty (expected).

Task acceptance criteria:
1. `OPTIONS_ENABLED` → set membership, uppercase-normalized; absent-flag symbols excluded.
2. `ALL`/`NO_MEMBERSHIP`/list-key behavior regression-identical under the new signature.
3. Every caller compiles — required param forces threading, no fallbacks.
4. utils.spec rows: membership, absent-flag, case-insensitive + regression rows.

## Prerequisites

- Repo checkout at the state containing this task's changes (files on disk).
- `npm` deps installed; jest + tsc available.
- For S4/S5 (manual UI): the dev server at `http://localhost:4210`, signed in.
- Mirror doc live: `st-config/optionsEnabledSymbols` = 130 symbols
  (`source=sa-reconcile`), verified in #1866 QA — includes `AAPL`, `ADBE`,
  `ADSK`, `AKAM`, `AMAT`, `AMD`, `AMZN`, `APP`, …

## Getting to the feature

Route: `http://localhost:4210/signals/review` (header nav → Signal Review)
— the list-filter dropdown sits in the page header; `Universe` group →
**Options enabled**. `http://localhost:4210/trading/gallery` exercises the
same seam through `filterGalleryCards`; `/portfolio-gallery` through
`filterPositionCards`. One surface suffices — the seam is shared.

## Automated evidence (executed this session)

- `npx jest utils.spec.ts gallery-cards.util.spec.ts position-cards.util.spec.ts` — 119/119 PASS
- `npx jest` full suite — 359/359 suites, 23,765/23,765 green
- `npx tsc --noEmit -p tsconfig.app.json` — clean (required param = compile-time proof every caller threads the set)
- Source pins — OPTIONS_ENABLED branch before the named-list fallthrough; facades/group.store build `new Set(...)` once per computed

## Scenarios

### S1 — utils.spec OPTIONS_ENABLED rows

**Steps:** run `npx jest src/app/features/savant-trader/utils/utils.spec.ts --coverage=false`
**Expected:** the `shouldShowInListFilter` describe pins membership
(AAPL in set → true; NVDA in a list but not the set → false), absent-flag
exclusion (TSLA → false; empty set → false), case-insensitive
(`'aapl'` → true), and ALL/NO_MEMBERSHIP/list-key rows unchanged.
**Result:** PASS — suite green including all new rows.

### S2 — Call-site threading is compile-enforced

**Steps:** `npx tsc --noEmit -p tsconfig.app.json`
**Expected:** clean — the required param makes any missed call site a
compile error; `gallery.facade`/`portfolio-gallery.facade`/`group.store`
all pass `new Set(store.optionsEnabledSymbols())`.
**Result:** PASS — clean.

### S3 — Full suite regression

**Steps:** `npx jest --coverage=false`
**Expected:** the signature change breaks no consumer.
**Result:** PASS — 359/359 suites, 23,765/23,765.

### S4 — Live: "Options enabled" resolves to the real universe — USER

**Feature confirmed:** interim empty set is over on shared-seam surfaces.
**Steps:** open `http://localhost:4210/signals/review` → list-filter
dropdown → `Universe` group → **Options enabled** → observe the symbol
list/grouped view.
**Expected:** the view filters to options-enabled symbols only —
**non-empty** now (interim empty set gone). Spot-check: `AAPL` (in the
mirror) appears when it has signal profiles; a symbol absent from the
mirror does not. No error snackbar.
**Result:** PASS — user confirmed 2026-12-11: menu option present, list
populates with the mirror universe, no error snackbar.

### S5 — Regression: neighboring filters unchanged — USER

**Steps:** on the same surface, cycle the filter → `All` → a named list
→ `Not triaged`.
**Expected:** each behaves exactly as before #1868 (ALL = full set, named
list = members, Not triaged = untriaged).
**Result:** PASS — user confirmed 2026-12-11: All / named list /
Not triaged behave as before.

## Manual UI/UX refinement pass

The dropdown is unchanged since #1864 QA; the only new observation is the
filtered result set — covered by S4/S5.

## Findings

- None.

## Traceability

| AC | Scenario |
|----|----------|
| 1 — OPTIONS_ENABLED → membership (normalized, absent excluded) | S1 + S4 |
| 2 — ALL/NO_MEMBERSHIP/list-key regression-identical | S1 + S5 |
| 3 — every caller compiles | S2 |
| 4 — spec rows | S1 |

## Regression / smoke

- [x] Full jest suite — 23,765 green
- [x] tsc clean
- [x] S5 — neighboring filters unchanged (user)

## Verdict

**PASS** — S1–S5 all green. The shared `shouldShowInListFilter` seam
resolves OPTIONS_ENABLED against the live ~130-symbol mirror on every
surface riding it (signal-review, gallery, portfolio-gallery).

## Results log

- 2026-12-10 — S1 spec green; S2 tsc clean; S3 full suite 23,765 green; S4/S5 pending user check.
- 2026-12-11 — S4 PASS (user): "Options enabled" present on /signals/review, filters to the live mirror universe, no error snackbar. S5 PASS (user): All/named list/Not triaged unchanged. Verdict: **PASS**.
