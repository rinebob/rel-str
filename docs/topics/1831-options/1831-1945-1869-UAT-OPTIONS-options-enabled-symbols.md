**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1945  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1869  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-24  

# UAT — FE: chart-view + chart-view-viewport OPTIONS_ENABLED apply branches (#1869)

## Scope

**Background.** Topic #1831 makes the app aware of which symbols have
listed options. SA computes that set upstream and the
`options-enabled-sync --from-sa` script mirrors it into Firestore
(`st-config/optionsEnabledSymbols` — ~130 symbols today, e.g. AAPL,
MSFT, QQQ, NVDA, SPY). The earlier tasks (#1864 vocabulary, #1866
store slice + watch, #1868 filter seam) turned the mirror into an
**"Options enabled"** pick inside the shared list-filter dropdown's
`Universe` group — a pseudo-filter like `All`/`Not triaged`, not a
real symbol list.

**This task.** The dropdown pick existed but chart-view ignored it —
selecting "Options enabled" rendered an empty pane. This is the
chart-view apply: `viewportSymbols` gains
`OPTIONS_ENABLED → enabled ∩ tracked` (enabled set uppercased once per
apply, pane order = tracked order) and `setActiveSource` lazy-loads the
tracked universe; `willLeaveActiveList` gains `OPTIONS_ENABLED → false`
(mirror membership is toggle-invariant — no list write can drop a symbol
from the enabled ∩ tracked viewport). This is the surface that showed
the interim empty state before this task.

Task acceptance criteria:
1. `filter === OPTIONS_ENABLED` scopes both paths to the mirror set; viewport set = enabled ∩ tracked.
2. Empty/unsynced mirror yields an empty view — no error, no hang.
3. Specs alongside the existing NO_MEMBERSHIP rows in each spec twin.

## Getting to the feature

- **Route:** `http://localhost:4210/trading/chart-view`
- **Entry point:** nav → Trading → Chart view (or direct URL).
- **Surface:** the chart-view page — symbol-list filter dropdown in the
  toolbar, symbol nav pane on the left.

## Prerequisites

- Repo checkout at the state containing this task's changes (files on disk).
- `npm` deps installed; jest + tsc available.
- For S4/S5 (manual UI): the dev server at `http://localhost:4210`, signed in.
- Mirror doc live: `st-config/optionsEnabledSymbols` = 130 symbols
  (`source=sa-reconcile`), verified in #1866 QA — includes `AAPL`, `ADBE`,
  `MSFT`, `QQQ`, `NVDA`, `SPY`.

## Scenarios

### S1 — Spec twins: OPTIONS_ENABLED rows + regressions

**Steps:** `npx jest chart-view-viewport.service.spec chart-view.component.spec --coverage=false`
**Expected:** all green — viewport spec gains enabled ∩ tracked (QQQ
enabled-untracked out, TSLA tracked-disabled out), lazy tracked-universe
load, and empty-mirror/no-ALL-fallback rows; component spec gains the
toggle-invariance + selection-retention row.
**Result:** PASS — 45/45 green.

### S2 — Type check

**Steps:** `npx tsc --noEmit`
**Expected:** zero errors in touched files.
**Result:** PASS — clean in scope (2 pre-existing baseline error files
foreign to this task: `scripts/bulk-swing-sweep.ts`,
`portfolio-dashboard.store.spec.ts`).

### S3 — Full suite regression

**Steps:** `npx jest --coverage=false`
**Expected:** no regressions.
**Result:** PASS — 361/361 suites, 23,872/23,872.

### S4 — Live: "Options enabled" populates the chart-view pane — USER

**Feature confirmed:** chart-view's interim empty state is over — the
apply branches are wired.
**Steps:** open `http://localhost:4210/trading/chart-view` → list-filter
dropdown (toolbar) → `Universe` group → **Options enabled** → observe
the symbol nav pane.
**Expected:** the pane lists the enabled ∩ tracked symbols — **non-empty**
(unless none of the ~130 mirror symbols are tracked). `AAPL`/`MSFT`/`QQQ`/`NVDA`/`SPY`
appear if tracked. No error snackbar, no hang.
**Result:** PASS — user-confirmed on `/trading/chart-view`, 2026-12-24.
Pane populated (enabled ∩ tracked), no empty state, no error/hang.

### S5 — Regression: neighboring filters unchanged — USER

**Steps:** on the same surface, cycle the filter → `All` → a named list
→ `Not triaged` → back to `Options enabled`.
**Expected:** each behaves exactly as before (ALL = tracked union, named
list = members, Not triaged = untriaged); Options enabled repopulates.
**Result:** PASS — user-confirmed 2026-12-24. All neighbor filters
behaved as before; Options enabled repopulated on re-pick.

## Manual UI/UX refinement pass

The dropdown itself is unchanged since #1864 QA; the only new observation
is pane population and navigation — covered by S4/S5.

## Findings

- None.

## Traceability

| AC | Scenario |
|----|----------|
| 1 — enabled ∩ tracked, both paths | S1 + S4 |
| 2 — empty mirror → empty, no error/hang | S1 (spec row) + S4 |
| 3 — spec rows in both twins | S1 |
| — neighboring filters regression | S5 |

## Regression / smoke

- [x] Full jest suite — 23,872 green
- [x] tsc clean in scope
- [x] S5 — neighboring filters unchanged (user)

## Verdict

**PASS** — all scenarios green. S1 spec twins 45/45, S2 tsc clean in
scope, S3 full suite 23,872, S4/S5 user-confirmed live. Ship-eligible.

## Results log

- 2026-12-11 — S1 spec twins green (45/45); S2 tsc clean in scope; S3 full suite 23,872 green; S4/S5 pending user check.
- 2026-12-24 — S1 re-verified on current worktree (45/45 — diff intact after 13 days of parallel work); S4 + S5 PASS (user, live at `http://localhost:4210/trading/chart-view`). Verdict: PASS.
