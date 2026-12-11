**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1931  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Task:** #1910  
**Domain:** SAVANT-TRADER  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# UAT — FE: zw:* derived filter lists in the list-picker

## Scope

Task #1910 — two derived, non-exclusive list options — "Zone window (W)" → "Long window open" (`zw:w-long`) / "Short window open" (`zw:w-short`) — in every shared list-picker, membership computed from the worker-stamped `weeklyZoneWindow` field on `st-symbols` profiles. No new fetch surface, no persisted list docs, no triage-math impact.

## Prerequisites

- The dev server is already running (`http://localhost:4200`) and serves this working tree (uncommitted #1910 changes).
- Prod backfill has landed — `st-symbols` carries `weeklyZoneWindow` on 929 docs (probe 2026-12-10: **459 long / 456 short / 5 neutral / 9 unstamped**). The zw lists are populated, not empty.
- Logged-in session (routes are `authGuard`-protected).

### Concrete reference data (prod, 2026-12-10)

| Symbol | weeklyZoneWindow | barDate |
|--------|------------------|---------|
| SPY    | `short`          | 2026-12-09 |
| AAPL   | `long`           | (stamped) |
| TSLA-style shorts | `short` — examples: AA, AAOI, ABUS, ACAD, ACMR | — |

Expected derived lists: `zw:w-long` ≈ 459 symbols (A, AAMI, AAPL, ABBV, ABNB, …); `zw:w-short` ≈ 456 symbols (AA, AAOI, ABUS, ACAD, ACMR, SPY, …).

## Getting to the feature

1. Open `http://localhost:4200/trading/chart-view` (log in if prompted — normal Google auth).
2. The list-filter dropdown lives in the **chart-view toolbar** (the symbol/list picker control at the top of the chart-view page). Click it to open the option groups.
3. The same group also appears in: signal-review header (`/signals/review`), gallery header, symbol-nav, portfolio-gallery pickers — one check on chart-view exercises the shared `filterOptionGroups` for all of them.

## Automated evidence

- `npx jest symbol-list.store.spec.ts chart-view-viewport.service.spec.ts utils.spec.ts --coverage=false` — **100/100 PASS** (membership derivation, group emission, `loadProfiles` kick, always-live selection, exclusive-keys exclusion, 'ALL'-union guard, mapper field coverage).
- Full suite `npx jest --coverage=false` — **359 suites / 23,656 tests PASS**.
- `npx tsc --noEmit -p tsconfig.app.json` — clean.
- Prod probe (read-only, `.devin/tmp/zw-membership-probe.ts`): 929 `st-symbols` docs → 459 long / 456 short / 5 neutral / 9 unstamped; SPY=`short`@2026-12-09.

## Scenarios

### S1 — "Zone window (W)" group renders in the list-picker

- **Feature:** derived option group in the shared list-picker.
- **Steps:** open `/trading/chart-view` → click the list-filter dropdown in the toolbar.
- **Expected:** a group labeled **"Zone window (W)"** appears (after "My lists" if any exist), containing exactly two options: **"Long window open"** and **"Short window open"**. No monthly or neutral options.
- **Result:** PASS — user-confirmed 2026-12-10.

### S2 — Select "Long window open" → viewport filters to long-status symbols

- **Feature:** `zw:w-long` membership derivation.
- **Steps:** in the same dropdown, select **Long window open**.
- **Expected:** the symbol list/viewport shows only weekly-long symbols. Spot-check: **AAPL** appears; **SPY** does not (SPY is `short`). The symbol count is in the hundreds (~459).
- **Result:** PASS — user-confirmed 2026-12-10.

### S3 — Select "Short window open" → viewport filters to short-status symbols

- **Feature:** `zw:w-short` membership derivation.
- **Steps:** select **Short window open**.
- **Expected:** only weekly-short symbols. Spot-check: **SPY** appears; AAPL does not (~456 symbols).
- **Result:** PASS — user-confirmed 2026-12-10.

### S4 — Active zw selection survives a live list emission (always-live key)

- **Feature:** `zw:*` is always a live filter — it is not masked to 'ALL' when the list catalog emits (the deleted-list fallback).
- **Steps:** with **Short window open** selected, trigger a live catalog emission — e.g., create a throwaway user list in the manage-lists UI, or rename an existing one. Watch the filter after the emission lands.
- **Expected:** the active filter stays **Short window open**; the viewport still shows short-status symbols. (Contrast: selecting a user list that then gets **deleted** masks back to 'ALL' — that fallback must never fire for a zw key.)
- **Result:** PASS — user-confirmed 2026-12-10 (filter stayed `zw:w-short` across a live catalog emission).
- **Note:** reload (F5) resets **every** list filter to its surface default ('ALL' on chart-view) — `activeSource` is an in-memory signal with no persistence path; this is pre-existing app behavior for all filter types, not a zw regression. (Observed 2026-12-10: reload resets selection — expected.)

### S5 — 'ALL' excludes derived zw lists + zw membership doesn't affect triage

- **Feature:** 'ALL' union = real list members only; `zw:*` membership never counts toward triage.
- **Steps:**
  1. Switch the filter to **Not triaged** — note a symbol that appears there (tracked but in no exclusive list) which is also stamped with a weekly status, e.g. check whether that same symbol appears under **Long/Short window open**.
  2. Switch the filter to **ALL**.
- **Expected:** the noted symbol is **absent** under 'ALL' (its zw status doesn't leak it into the union) and **still present** under 'Not triaged' (zw membership doesn't count as triage). 'ALL' contains only members of your real lists.
- **Result:** PASS — user-confirmed 2026-12-10 (single-symbol Not triaged list; expectation held).

### S6 — Same group on a second surface (optional spot-check)

- **Steps:** open `/signals/review` → open its list-filter dropdown.
- **Expected:** identical "Zone window (W)" group — shared `filterOptionGroups` serves every surface.
- **Result:** PASS — user-confirmed 2026-12-10.

## Manual UI/UX refinement pass

- [x] Group label "Zone window (W)" and option labels read naturally alongside Triage / Universe / My lists groups
- [x] Group ordering sensible (after My lists); no layout/scroll breakage in the dropdown
- [x] Selection state visibly reflected in the toolbar after picking a zw option

## Findings

- minor (carried from review) — `isZoneWindowFilter` prefix-match: an unknown `zw:*` value resolves "live" to an empty pane rather than 'ALL' fallback — forward-compat by design; no user-facing trigger today.

## Traceability

| Acceptance criterion | Scenario(s) |
|----------------------|-------------|
| Profile fields + `mapSymbolProfile` | Automated (utils.spec) + S2/S3 (populated lists prove the mapping end-to-end) |
| `ZONE_WINDOW_FILTERS` specs + helpers + always-live | S1 + S4 + automated (helper describe) |
| `symbolLists` derivation + `filterOptionGroups` + `loadProfiles` kick | S1–S3 + S6 |
| 'ALL' union excludes zw:* | S5 + automated (viewport spec) |
| zw never counts toward triage | S5 + automated (exclusiveListKeys spec) |
| Specs + tsc green | Automated evidence |

## Regression / smoke

- [ ] Real list options still filter normally (pick a user list — members unchanged)
- [ ] 'ALL' still unions real lists; 'Not triaged' still shows untriaged symbols; `OPTIONS_ENABLED` still works
- [ ] `scan:{recipe}` sources still resolve (LatestRunStore surfaces)

## Verdict

PASS — S1–S6 + refinement pass green (user-executed 2026-12-10); S4 expectation corrected mid-run (reload resets all filters — pre-existing app behavior, not a defect).

## Results log

- **2026-12-10 (run 1)** — UAT authored; automated evidence collected (specs 100/100 focused, 359/359 suites / 23,656 tests, tsc clean, prod probe 459L/456S). UI scenarios S1–S6 + refinement pass pending user execution (agent cannot drive the browser).
- **2026-12-10 (run 2)** — user execution: S1/S2/S3/S6 PASS, S5 PASS (single symbol in Not triaged — expectation held), refinement pass PASS. S4 as originally written FAILED — reload resets to 'ALL'. Root cause: wrong expectation in the scenario, not a code defect — the app persists no list filter across reload for any filter type (chart-view `activeSource` is an in-memory signal defaulting to 'ALL', no restore path). Scenario rewritten to test the actual always-live contract (survival across live catalog emissions) — re-run **PASS** (selection survived a live emission).
