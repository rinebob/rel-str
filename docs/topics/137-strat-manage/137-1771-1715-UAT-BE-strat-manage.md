**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** Live Position Lifecycle  
**Thread Slug:** live-position-lifecycle  
**Issue:** #1771  
**Thread Parent:** #1690  
**Topic Parent:** #137  
**Task:** #1715  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# UAT — BE-IMPL: 2 PM scan → EOD finalizer (#1715)

## Scope

`manageExitScanTimer` (daily 2 PM PT, Mon–Fri) is no longer the primary
evaluator of the `(instanceId, exitId)` exit matrix. The per-tick
shadow-eval (#1713) owns intraday records; this pass now **reconciles and
finalizes** against each rule's prior `AnalysisResultDoc`:

- fresh tick 'open' records and terminal ('exit'/'expired') records carry
  verbatim — zero series fetches;
- stale/missing/error records re-evaluate via the SA daily series (the
  RH-outage fallback still produces a full matrix);
- OPEN positions at/past expiry finalize on the official close;
- non-OPEN (settled) positions finalize too (series path when contractIDs
  survive, intrinsic-at-own-expiry fallback when they don't) instead of
  silently vanishing from the matrix;
- orphan records (position no longer listed) carry — the matrix never
  shrinks;
- share/mixed-leg positions skip outright (tick parity);
- an unreadable prior doc leaves the existing doc standing (no blind
  `set()` overwrite of sticky first-fire evidence);
- a `registryVersion` mismatch re-derives every record under current rules.

Task acceptance criteria:
1. `manageExitScanTimer` reconciles/finalizes the day's matrix — SA-series
   fallback on RH outage.
2. Doc shape stays compatible with tick-eval writes (no clobbering).
3. No duplicate eval work when tick-eval already produced the matrix.

Review-round fixes this UAT also confirms: share-leg skip, unreadable-doc
write protection, `closeOnOrBefore` walk-back, shared
`analysis-record-utils.ts` contract across both writers,
`contractCount` semantic alignment, exclusive outcome counters,
registryVersion staleness, prior-excursion preservation on error records.

## Prerequisites

- Google ADC configured for the rel-str project (same credential every
  `functions/scripts/verify/*` script uses).
- Real Firestore access — the verify script seeds scratch `paper-trading`
  trade docs and `st-options-analysis-results` docs, then cleans them.
- Run outside mark-pass hours if possible (13:30–20:30 UTC) — a landing
  mark tick can race the seeded OPEN trades (documented flake window).
- Node + deps installed under `functions/` (already working — the spec
  suite runs).

## Getting to the feature

There is no UI surface — the feature is the deployed
`manageExitScanTimer` Cloud Function (schedule `0 14 * * 1-5`,
`America/Los_Angeles`, defined in
`functions/src/paper-trading/engine/passes/open-pass-timer.ts`). The
verification entry point is the verify script driving the real pass
against real Firestore scratch docs — run from `functions/`:

```
npx tsx scripts/verify/strat-manage-exit-scan-1715.ts
```

## Automated evidence (executed this session)

- `cd functions && npx tsx scripts/verify/strat-manage-exit-scan-1715.ts`
  — real-Firestore scratch-doc run (S1).
- `cd functions && npm run test:paper-trading` — full domain suite (S2).
- `cd functions && npm run test:sds` — the doc-merge writer chain the
  scan shares its collection with (S3).
- `cd functions && npx tsc --noEmit -p tsconfig.json` — compile gate (S4).
- Greps for writer-parity + dep-surface spot checks (S5).

## Scenarios

### S1 — verify script end-to-end (real Firestore)

- **Confirms:** the real pass reconciles honestly on the real corpus —
  fresh carry, series eval, settled finalize (both paths), orphan carry,
  observability counters, idempotent rerun — plus the real SA endpoint
  and real SDS closes the fallback depends on.
- **Starting state:** ADC configured; no leftover `verify-1715-*` docs
  (the script cleans any).
- **Steps:** `cd functions && npx tsx scripts/verify/strat-manage-exit-scan-1715.ts`
- **Expected:** every line `OK`, `16 passed, 0 failed`, including:
  `real SA historical endpoint returns a series` · `T1 fresh tick prior
  carried verbatim (terminalMark preserved)` · `T1 fetched zero times` ·
  `T2 evaluated via series — target-90 fired` · `T2 fetched exactly once
  per leg` · `T3 settled position finalized to expired via the series` ·
  `T3 intrinsic uses the real SDS close` · `T4 settled missing contractID
  finalized on intrinsic — no fetch` · `orphan prior record carried` ·
  `all N rule docs written` · `observability: scanned=1 carried=1
  finalized=2` · `second run is a pure carry — zero new fetches` ·
  `cleanup removed scratch docs`.
- **Cleanup:** automatic — script deletes its four scratch trades +
  result docs + observability doc and asserts none survive.
- **Result:** ☑ PASS — `16 passed, 0 failed` (post-review-fix re-run,
  2026-11-26).

### S2 — spec gate

- **Confirms:** every reconcile branch is pinned hermetically — the 20
  specs in the `#1715` describe (fresh/terminal carry, mixed staleness,
  same-day-expiry finalize, settled series/intrinsic/ITM finalize,
  settled terminal carry, orphan carry, RH-outage full fallback,
  fetch-failure keeps fresh, idempotent rerun, stale-'open' re-eval,
  'error' prior re-eval, early-CLOSED carry, null-rebuild carry,
  share-leg skip, unreadable-doc write protection, registryVersion
  re-eval incl. the early-CLOSED future-expiry gate, prior-excursion
  preservation on error records).
- **Steps:** `cd functions && npm run test:paper-trading`
- **Expected:** all suites pass — `ℹ pass 577 ℹ fail 0` (focused file
  44/44).
- **Result:** ☑ PASS — 577/577 (2026-11-26).

### S3 — SDS / co-writer chain

- **Confirms:** the tick writer and its collection-mate chain are
  unaffected — `shadow-eval-pass` adopts the shared utils and the
  aligned `contractCount` semantic without regression.
- **Steps:** `cd functions && npm run test:sds`
- **Expected:** `ℹ pass 81 ℹ fail 0`.
- **Result:** ☑ PASS — 81/81 (2026-11-26).

### S4 — compile gate

- **Steps:** `cd functions && npx tsc --noEmit -p tsconfig.json`
- **Expected:** exit 0, no output.
- **Result:** ☑ PASS — clean (2026-11-26).

### S5 — writer-parity + dep-surface spot check (negative)

- **Confirms:** the sticky-first-fire contract exists exactly once (the
  parity drift vector is closed); no stale `listOpenPositions` dep keys
  remain in any verify script (the silent un-wiring the rename caused).
- **Steps (repo root):**
  ```
  grep -rn "function carryFirstFire" functions/src tests
  grep -rn "listOpenPositions:" functions/src tests functions/scripts scripts
  ```
- **Expected:** `carryFirstFire` defined once — in
  `functions/src/paper-trading/engine/analysis-record-utils.ts`
  (both writers import it). Zero `listOpenPositions:` dep-injection hits
  (the repo function `position-repository.ts:listOpenPositions` is a
  different surface — allowed).
- **Result:** ☑ PASS — one definition; zero stale dep keys (2026-11-26).

### S6 — post-deploy observation (record for after ship)

- **Confirms:** the next real 2 PM run reconciles rather than rebuilds —
  `manageExitScanResult` on `daily-analysis/latest` should show
  `positionsCarried > 0` on a normal day (not all-scanned), and rule docs
  keep tick-stamped `firstFiredAt`/`firstFiredMark` intraday evidence.
- **Steps (post-deploy):** after the next weekday 14:00 PT scan,
  inspect `paper-trading/manage-instances/{id}/daily-analysis/latest`
  → `manageExitScanResult.{positionsScanned,positionsCarried,
  positionsFinalized}` and any
  `st-options-analysis-results/{instanceId}_{exitId}` doc's trades.
- **Expected:** carried/scanned mix reflecting that day's tick coverage;
  terminal records unchanged across the run.
- **Result:** ☐ DEFERRED — post-ship observation (not executable
  pre-ship; the timer runs deployed code only).

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (BE scheduled pass + Firestore
  docs; the manage page reads the same `AnalysisResultDoc` shape).
- **Result:** ☑ N/A — no user-facing surface.

## Findings

None — all review-round findings were remediated in-gate before this
UAT; deferred/accepted items are enumerated in the code-review doc.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — reconcile/finalize + SA-series fallback on RH outage | S1 (T3/T4 finalize, T2 eval), S2 (settled/RH-outage/error specs) |
| AC2 — doc shape compatible with tick-eval writes (no clobbering) | S1 (T1 verbatim carry incl. sticky fields), S2 (carry/protection specs), S3 |
| AC3 — no duplicate eval when tick-eval produced the matrix | S1 (T1 zero fetches, idempotent second run), S2 (fresh-carry/zero-fetch specs) |
| Review-fix: share-leg parity skip | S2 (share-leg spec), S5 |
| Review-fix: unreadable-doc write protection | S2 (unreadable-doc spec) |
| Review-fix: registryVersion staleness | S2 (version-mismatch specs) |
| Review-fix: shared writer utils | S5 |

## Regression / smoke

- [x] Co-writer (`shadow-eval-pass`) behavior — S3 + specs green after
  shared-utils adoption + `contractCount` alignment.
- [x] Legacy verify scripts re-wired (`strat-manage-exit-scan-1544`,
  `strat-manage-shadow-eval-1713`) — dep rename repaired, hermetic
  `readResultDoc` stubs added; both still registered in `run-all.ts`.
- [x] `open-pass-timer` wiring unchanged (schedule/memory/timeout).
- [x] `test:sds` unaffected — 81/81.

## Verdict

**PASS** — all pre-ship scenarios pass on real Firestore + hermetic
specs; S6 is a post-ship observation note, not a gate.

## Results log

- 2026-11-26 — S1 16/16 · S2 577/577 (44/44 focused) · S3 81/81 ·
  S4 clean · S5 clean · S6 deferred post-ship — QA PASS.
