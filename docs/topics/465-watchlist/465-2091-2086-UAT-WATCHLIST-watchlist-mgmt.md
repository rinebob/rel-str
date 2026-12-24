**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2091  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Task:** #2086  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# UAT — ETFS def registration + chip suppression (#2086)

## Scope

The `ETFS` system symbol list becomes a first-class registry def —
`SYSTEM_LIST_KEYS.ETFS` + `SYSTEM_LIST_DEFS` entry (`ETFs`, `order 6`,
`nonexclusive`, `excludeFromActions: true`). `SymbolListDef` gains
`excludeFromActions?` and `meta?`; `toDef` carries both through the
doc→def read path; `SymbolListActionsComponent` suppresses the filing
chip for flagged defs. The seeded prod doc
(`st-symbol-lists/{uid}_ETFS`, 98 symbols + `meta.tags`) now renders as
'ETFs' under 'My lists' in every `filterOptionGroups` consumer — with
no maintenance chip.

Task acceptance criteria:
1. `SYSTEM_LIST_KEYS.ETFS === 'ETFS'`; `systemListDef('ETFS')` returns the def.
2. `SymbolListDef` declares `excludeFromActions?` and `meta?`; `SYSTEM_LIST_DEFS` `Pick<>` includes `excludeFromActions`.
3. `systemActionLists` excludes `excludeFromActions` defs; all existing system chips still render.
4. `filterOptionGroups` places 'ETFs' under 'My lists' after MONITOR, before user lists.
5. `untriagedSymbols`/exclusive-list math unaffected (nonexclusive).
6. `npx jest` green.

## Prerequisites

- The dev server is already running at `http://localhost:4200` — do not
  start a server or open a separate browser.
- Signed in as the app user. The `st-symbol-lists/{uid}_ETFS` doc exists
  in prod (seeded 2026-12-23 via `watchlist-etf-seed-2088.ts --apply`,
  98 symbols — `SPY`, `QQQ`, `XLK`, `TLT`, `GLD`, `EWJ`, …).
- No other setup — the list is registry-driven; a fresh `watchLists$`
  emission (page load) picks the doc up.

## Getting to the feature

**Route:** `/trading/chart-view` — nav → **Chart View**. Surface: the
chart-view toolbar; the **list dropdown** (multi-select filter listing
the Triage / Universe / My lists groups) and the **filing-chips row**
(per-symbol system-list toggles) are both on this surface.

## Automated evidence (executed this session)

- `npx jest symbol-list-registry symbol-list-actions symbol-list.store --coverage=false` — **3 suites / 78 tests green** (new pins: def registration, `toDef` passthrough, chip suppression, 'My lists' ordering, absent-field semantics).
- `npx jest --coverage=false` (full, at review) — **373 suites / 25,201 tests green**.
- `npx tsc --noEmit` (functions) — clean on all ETF-list files.

## Scenarios

### S1 — 'ETFs' option under 'My lists' after Monitor
- **Confirms:** AC 4 — the def renders as a grouped dropdown option.
- **Steps:** `/trading/chart-view` → open the **list dropdown** in the
  toolbar → inspect the option groups.
- **Expected:** groups read `Triage`, `Universe`, `My lists`; under
  'My lists' the options are `Monitor`, **`ETFs`**, then user lists (if
  any). 'ETFs' is not under Triage.
- **Result:** ☑ PASS — user-confirmed 2026-12-24 on `/trading/chart-view`.

### S2 — 'ETFs' pick filters the pane to list members
- **Confirms:** the option is a real membership filter, not a label.
- **Steps:** in the same dropdown, select **ETFs** (deselect the current
  list pick if the control is single-pick) → read the symbol pane.
- **Expected:** the pane shows only symbols present in the ETFS doc —
  e.g. `SPY`, `QQQ`, `XLK` *if* they are also tracked. An empty pane
  with no errors is also correct if no tracked symbols are ETF members
  yet (SA enrollment is a separate axis).
- **Result:** ☑ PASS — user-confirmed 2026-12-24 on `/trading/chart-view`.

### S3 — No ETF chip on the filing-chips row
- **Confirms:** AC 3 — `excludeFromActions` suppresses the toggle.
- **Steps:** `/trading/chart-view` → load `SPY` (symbol field → **Load**)
  → inspect the filing-chips row for the loaded symbol.
- **Expected:** exactly the seven existing chips render — New, Primary,
  Secondary, Neutral, Avoid, Hidden, Monitor — in that order. **No eighth
  chip** for ETFs, even though SPY ∈ ETFS. Chips still toggle normally.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — _pending user_

### S4 — Untriaged math unaffected (spec-level)
- **Confirms:** AC 5 — nonexclusive membership never satisfies triage.
- **Steps:** automated — `symbol-list.store.spec.ts` "untriagedSymbols
  counts exclusive memberships only — MONITOR membership leaves a symbol
  untriaged" covers the nonexclusive contract ETFS now shares; the
  'My lists' ordering spec asserts ETFS outside the Triage group.
- **Expected:** specs green (evidence recorded above).
- **Result:** ☑ PASS — spec-level, 2026-12-24 (78/78 across the three
  suites; `exclusiveListKeys` derives by `role === 'exclusive'`, which
  the ETFS def does not carry).

## Manual UI/UX refinement pass

- 'ETFs' label reads correctly inside the 'My lists' group — not
  miscased, not truncated, ordering is Monitor → ETFs → user lists.
- Dropdown still opens/closes/scrolls normally with the extra option.
- **Result:** ☑ PASS — user-confirmed 2026-12-24 (folds into S1).

## Findings

- _None yet._

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 def registration | spec (`systemListDef('ETFS')` pin) |
| AC2 fields declared | spec (toDef passthrough + absent-field) |
| AC3 chip suppression | S3 + component spec |
| AC4 'My lists' placement | S1 + store spec |
| AC5 untriaged unaffected | S4 |
| AC6 jest green | Automated evidence |

## Regression / smoke

- `npx jest --coverage=false` — 373/373 suites, 25,201 tests green.
- Nearby: swing-analysis nav-filter option list updated to include
  ETFS (spec updated — desired behavior).
- [x] User lists still render under 'My lists' (S1 covers).

## Verdict

**PASS** — S1–S3 user-confirmed on `/trading/chart-view`; S4 spec-level; full suite green at review (25,201).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-24 | #2086 | agent | Doc created | Automated evidence recorded; S1–S3 pending user smoke on `/trading/chart-view` |
| 2026-12-24 | #2086 | user + agent | **PASS** | S1 ETFs option under My lists after Monitor; S2 membership filter; S3 seven chips, no eighth |
