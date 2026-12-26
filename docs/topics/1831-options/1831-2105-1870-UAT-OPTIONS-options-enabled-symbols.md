**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #2105  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1870  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-26  
**Last Updated:** 2026-12-26  

# UAT — FE: signal-review + symbol-nav OPTIONS_ENABLED apply branches (#1870)

## Scope

**Background:** SA (the signal pipeline) computes upstream which symbols
have listed options (~130: AAPL, MSFT, QQQ, NVDA, SPY, …); this Thread
mirrors that set into Firestore (`st-config/optionsEnabledSymbols`,
synced by `options-enabled-sync --from-sa`) and exposes it in the FE as
an **"Options enabled"** pick inside the shared list-filter dropdown's
`Universe` group — a pseudo-filter like `All` / `Not triaged`, not a real
symbol list. The pick rendered on the dropdown since #1864 and the shared
`shouldShowInListFilter` seam went live in #1868; chart-view's apply
paths shipped in #1869.

**This task (#1870) wires the last two apply paths:**

- **Swing-analysis nav** (`navSequence`) — picking `Options enabled` in
  the nav row's list `<select>` narrows the prev/next nav sequence to
  **enabled ∩ tracked** (untracked enabled symbols have no bars to nav
  to; pane order = tracked order). The dormant `#1991` Window
  (`navDerivedFilter`) post-filter composes on top when set.
- **Signal-review export** (`exportSelectedList`) — picking
  `Options enabled` and clicking **Export list** downloads
  `ST-OPTIONS_ENABLED.txt` containing the mirror set as `EXCH:SYM`
  TradingView rows. Before this task the `?? []` fallback in the
  named-list lookup shadowed the pseudo key and the export falsely
  reported "Options enabled is empty."

Task acceptance criteria:

1. signal-review: `OPTIONS_ENABLED` resolves the mirror set (with the
   same loadSymbols semantics as named lists)
2. symbol-nav: `filter === OPTIONS_ENABLED` returns the enabled set for
   nav scoping (implemented as enabled ∩ tracked — nav can only browse
   tracked symbols; same semantic as the shipped #1869 viewport branch)
3. Specs per the `NO_MEMBERSHIP` precedent

Out of scope: the dropdown pick itself (#1864), `shouldShowInListFilter`
consumers (#1868), chart-view viewport/leave paths (#1869), the nav
Window select (descoped from #1992 during its QA — the `navDerivedFilter`
seam stays dormant), iv-rank scoping (#1894).

## Prerequisites

- Dev server running at `http://localhost:4210`, signed in.
- The `st-config/optionsEnabledSymbols` mirror doc populated (~130
  symbols — synced by `options-enabled-sync --from-sa`; prod carries it).
- No user-owned symbol list literally named `OPTIONS_ENABLED` (the
  system-reserved key; `isLiveListFilter` already routes it).

## Getting to the feature

Two surfaces:

- **Nav** — `http://localhost:4210/analysis/swings`. The list `<select>`
  sits in the symbol-nav row (top of the page, beside the prev/next
  buttons and the symbol chip). Open it → `Universe` group →
  **Options enabled**.
- **Export** — `http://localhost:4210/signals/review`. The header's
  list-filter dropdown (`Universe` group → **Options enabled**) +
  the **Export list** button in the header (`exportList` output →
  `facade.exportSelectedList()`).

## Automated evidence (executed this session)

- `npx jest symbol-nav.feature.spec.ts signal-review.facade.spec.ts
  --coverage=false` — **68/68 green** (31 nav + 37 facade; includes the
  3 nav rows: enabled ∩ tracked + untracked drop, empty mirror → empty
  sequence no-fallback, `OPTIONS_ENABLED ∩ derived` composition; and the
  2 first-ever `exportSelectedList` rows: OPTIONS_ENABLED resolution +
  `'Options enabled'` label, empty mirror → "is empty")
- Neighbor relay at review — **1,211/1,211** across 41 suites
  (swing-analysis | stores | signal-review | signal-review-header)
- `npx jest --coverage=false` full suite — **25,144/25,144**; 7 suites
  fail to compile on foreign in-flight #2036 work (option-order-ticket
  `OptionLegDraft.quote` — unrelated mid-implementation state)
- `npx tsc --noEmit -p tsconfig.app.json` — clean in scope

## Scenarios

### S1 — Nav picks Options enabled → sequence narrows

- **Confirms:** `navSequence` resolves the pseudo-filter to
  enabled ∩ tracked — the nav browses only tracked symbols, and
  untracked enabled members (the mirror is a universe, not a tracked
  list) are dropped.
- **Steps:** open `http://localhost:4210/analysis/swings`. Note the
  current nav position indicator (`N of M`). Open the nav row's list
  `<select>` → `Universe` group → pick **Options enabled**.
- **Expected:** the loaded symbol jumps to the first member of the
  narrowed sequence; the position indicator reads `1 of K` where K is
  the enabled ∩ tracked count (smaller than the `All` count — only
  symbols both option-enabled AND tracked). Prev/next step through the
  enabled members only. No error, no hang, no console errors.
- **Result:** ☑ PASS — user-confirmed on `/analysis/swings`, 2026-12-26.

### S2 — Filter cycling on the nav surface

- **Confirms:** neighbor pseudo-filters and named lists are unchanged;
  Options enabled repopulates after switching away and back.
- **Steps:** on `/analysis/swings`, cycle the same nav list `<select>`:
  `All` → any named list (e.g. `PRIMARY`) → `Not triaged` → back to
  **Options enabled**.
- **Expected:** each neighbor behaves exactly as before (All = full
  tracked set, named list = its members, Not triaged = zero-list
  symbols), and Options enabled repopulates its narrowed sequence on
  return.
- **Result:** ☑ PASS — user-confirmed on `/analysis/swings`, 2026-12-26.

### S3 — Signal-review export produces ST-OPTIONS_ENABLED.txt

- **Confirms:** `exportSelectedList` resolves the mirror set — the
  pre-fix false "is empty" is gone.
- **Steps:** open `http://localhost:4210/signals/review`. Set the
  header's list-filter dropdown to `Universe` group → **Options
  enabled**. Click **Export list**.
- **Expected:** a file named `ST-OPTIONS_ENABLED.txt` downloads;
  contents are one `EXCH:SYM` row per line covering the enabled mirror
  (e.g. `NASDAQ:AAPL`, `NASDAQ:MSFT`, `NASDAQ:QQQ`, `NASDAQ:NVDA`,
  `NASDAQ:SPY`, … ~130 rows) — the same TradingWatchlist format the
  named-list export produces. No "Options enabled is empty" snackbar.
- **Result:** ☑ PASS — user-confirmed on `/signals/review`, 2026-12-26.

### S4 — Named-list export regression

- **Confirms:** the pseudo-filter generalization of the `named` lookup
  didn't disturb the named-list path.
- **Steps:** on `/signals/review`, switch the list filter to a real
  named list (e.g. `PRIMARY` or any user list) → click **Export list**.
- **Expected:** `ST-{LISTNAME}.txt` downloads with exactly that list's
  members in `EXCH:SYM` format — unchanged from before this task. A
  snackbar naming the list still appears for empty lists.
- **Result:** ☑ PASS — user-confirmed on `/signals/review`, 2026-12-26.

## Manual UI/UX refinement pass

- The `Options enabled` pick reads naturally in the `Universe` optgroup
  beside `All` / `Not triaged` on both surfaces (dropdown unchanged
  since #1864).
- Nav position indicator (`1 of K`) stays legible; prev/next cycle
  cleanly.
- The export produces a normal file download — no spinner, no stuck
  state; the file opens in a text editor cleanly.
- **Result:** ☑ PASS — user-confirmed 2026-12-26.

## Findings

- None — all scenarios + refinement pass user-verified.

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| AC1 — signal-review `OPTIONS_ENABLED` resolves the mirror set | S3 (export) + automated (facade spec rows) |
| AC2 — symbol-nav returns the enabled set for nav scoping (enabled ∩ tracked) | S1 (narrow) + S2 (cycle) + automated (nav spec rows) |
| AC3 — specs per `NO_MEMBERSHIP` precedent | Automated — 3 nav + 2 facade rows green |

## Regression / smoke

- [x] `All`, a named list, and `Not triaged` behave unchanged on the
      nav surface (S2) and on signal-review (S4 exercises the export
      neighbor; the list filter itself rides the #1868 seam already
      shipped).
- [x] Chart-view's Options enabled behavior unchanged (shipped in
      #1869 — separate apply path; S1 of this doc is the nav's own seam,
      not the viewport's).

## Verdict

☑ **PASS** — all live scenarios S1–S4 + refinement pass user-verified
2026-12-26; automated legs green; no findings.

## Results log

- 2026-12-26 — automated evidence green (68/68 spec twins; relay + full
  suite at review; tsc clean in scope). UAT doc written at `/proj qa`;
  live scenarios pending user execution.
- 2026-12-26 — live UAT: **user reported all scenarios pass** (S1–S4 +
  refinement). Verdict: PASS — task is ship-eligible.
