# Verify: zone-window-status-1909

**Script:** `zone-window-status-1909.ts`
**Run:** `cd functions && npx tsx scripts/verify/zone-window-status-1909.ts [SYMBOL] [YYYY-MM-DD]`
**Env:** ADC for legs 2–3 (prod Firestore **reads only** — the write leg is exercised through an injected stub; nothing is written). `SKIP_LIVE=true` runs only the no-env seam leg. `SYMBOL` defaults to `SPY`, `YYYY-MM-DD` defaults to today.

## What it verifies

Task #1909 (Topic #1896, Blueprint #1907): the `st-symbols` zone-window
status writer — `computeZoneWindowStatuses` + `writeZoneWindowStatuses`
wired warn-only into `stProcessSymbol`. The unit seam is pinned by
`tests/functions/zone-window-status.test.ts`; this script confirms the real
pipeline: real cached bars → real `computeIndicatorInterval` zone math →
real `st-symbols` coverage probe.

| Leg | Invocation / seam | Pass condition |
|---|---|---|
| 1 — seam self-test (no env) | in-process | weekly anchored on last daily bar; monthly falls back past the weekly anchor; write patch = 5 contract fields + `merge:true` + uppercased doc id; prod-write guard fires with no dep seam; a deliberately-wrong expectation proves FAIL-loud |
| 2 — real compute (ADC) | `getCachedBarsFromSymbolData(SYMBOL, AS_OF)` | D/W/M caches non-empty; weekly + monthly statuses in `{long,short,neutral}`; `weekly.barDate <= lastDaily.d`; `monthly.barDate <= lastWeekly.d` |
| 3 — coverage probe (ADC) | `st-symbols.where('weeklyZoneWindow','!=',null)` | count printed; zero is a **WARN** (fields land on the first post-deploy worker run); any stamped doc with an out-of-vocabulary status or malformed `weeklyZoneWindowBarDate` FAILs |

## Pass / fail

- **PASS** — every check `OK`; leg-3 WARN on zero coverage is expected pre-deploy.
- **FAIL** — exit 1 with the offending leg + captured detail.

## Post-deploy re-run

After `firebase deploy --only functions` + a worker run (nightly or manual
`stTriggerDaily`), leg 3 should report stamped docs ≈ the enabled-symbol
count, and leg 2's statuses should match the rightmost Zone Window (W/M)
chart dots for the same symbol.
