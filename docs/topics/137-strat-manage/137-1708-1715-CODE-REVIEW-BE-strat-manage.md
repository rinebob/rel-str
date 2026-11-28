**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** Live Position Lifecycle  
**Thread Slug:** live-position-lifecycle  
**Issue:** #1708  
**Thread Parent:** #1690  
**Topic Parent:** #137  
**Task:** #1715  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# CODE-REVIEW: BE 2 PM scan → EOD finalizer (#1715)

BE Blueprint: position-grain mark + settle + shadow-eval passes
Thread: Live Position Lifecycle

## Scope reviewed

`functions/src/paper-trading/engine/passes/manage-exit-scan-pass.ts` (rewrite
around priors-first reconcile) ·
`functions/src/paper-trading/engine/passes/manage-exit-scan-records.ts` (new —
net-series + record-building half, extracted for file size) ·
`functions/src/paper-trading/engine/analysis-record-utils.ts` (new — shared
`isTerminalRecord`/`carryFirstFire`/`closeOnOrBefore` for the two
`st-options-analysis-results` writers) ·
`functions/src/paper-trading/engine/passes/shadow-eval-pass.ts` (shared-utils
adoption + `contractCount` semantic alignment + comments) ·
`functions/src/paper-trading/engine/passes/open-pass-timer.ts` (docblock) ·
`tests/functions/options-strategy-engine/manage-exit-scan-pass.test.ts`
(+20 reconcile specs, dep rename) ·
`functions/scripts/verify/strat-manage-exit-scan-1715.{ts,md}` (new, 16/16 on
real Firestore) · `functions/scripts/verify/run-all.ts` + `README.md`
registration · dep-rename repairs in `scripts/verify/
strat-manage-exit-scan-1544.ts` + `strat-manage-shadow-eval-1713.ts`.

## Pass sequence

```text
First pass complete — Standards: 3 MAJOR (share/mixed-leg positions emitted
daily error rows — parity break; dep rename silently un-wired two registered
legacy verify scripts; carryFirstFire contract duplicated verbatim across both
writers) + minors/nits. Spec axis: AC1 MET, AC3 mostly-met, AC2 partial —
1 MAJOR (blind set() overwrite on unreadable prior doc permanently erases
firstFired*/sticky evidence on a transient read failure). Thermo: 2 MAJOR
(frozen-terminal/close-window design gap — documented as accepted tradeoff;
non-trading-day expirations produce perpetual error records under exact-date
close lookups) + minors/nits.
Second pass complete — serial coverage check over the full post-fix diff:
every hunk accounted to an axis finding or an AC; new specs pin share-leg
skip, unreadable-doc write-protection, registryVersion staleness, stale/error
prior re-eval, early-CLOSED carry, null-rebuild carry, and prior-excursion
preservation on error records. Second pass also caught one self-introduced
edge (registry-mismatch re-eval could finalize an early-CLOSED position with
a FUTURE expiry — the finalize fallback is now expiry-gated; spec added).
Convergence: PASS — all MAJOR findings fixed in-gate and re-verified;
remaining items are documented minors/pre-existing conventions.
```

## Verdict

**PASS** — after in-gate fixes. All MAJOR findings fixed and re-verified
(44/44 focused specs, 577/577 `test:paper-trading`, 81/81 `test:sds`, tsc
clean, 16/16 real-Firestore verify re-run post-fix).

## Findings — fixed in gate

### Major

- **[Standards+Spec+Thermo] Share/mixed-leg positions emitted daily 'error'
  rows — parity break.** `paperLegToPositionLeg` maps share legs to
  `expiration: ''` (kind is erased); `'' <= today` made every rule stale →
  `scanPosition` null → `finalizeExpiredRecord` → `underlyingClose.get('')`
  fails → 'error' records rewritten forever. Fixed: the position loop skips
  any leg carrying the `expiration === ''` marker — parity with the tick's
  `kind === 'share'` skip. Spec added.
- **[Spec] Blind `set()` overwrite on unreadable prior doc.** A transient
  `readResultDoc` failure was treated as absent → full rebuild →
  unconditional `set()` permanently destroyed `firstFiredAt`/`firstFiredMark`
  intraday evidence. Fixed: an unreadable prior doc skips that rule's doc
  write entirely — the existing doc stands (logged). Spec added.
- **[Thermo] Non-trading-day expirations churned 'error' forever.** Exact-date
  `underlyingClose.get(expiration)` fails for Saturday-dated/holiday-shifted
  expiries and 'error' is non-terminal → daily re-eval, forever. Fixed:
  `closeOnOrBefore` walk-back (same convention settlement uses) in both
  `positionExitRecord` and `finalizeExpiredRecord`.
- **[Standards] `carryFirstFire` duplicated verbatim across writers.** The
  sticky-first-fire contract the parity premise depends on lived as a private
  copy in each file — the exact drift vector the contract exists to kill.
  Fixed: new `analysis-record-utils.ts` exports `carryFirstFire` +
  `isTerminalRecord` + `closeOnOrBefore`; both passes import.
- **[Standards] `listOpenPositions`→`listPositions` dep rename silently
  un-wired two registered verify scripts** (`strat-manage-exit-scan-1544`,
  `strat-manage-shadow-eval-1713` — tsx doesn't typecheck injected keys, so
  they quietly scanned real prod positions/docs). Fixed: dep renamed in both;
  `readResultDoc: async () => null` stubs added to keep 1544 hermetic.

### Minor / nit — fixed

- `staleRegistryExits` — a prior doc's `registryVersion` mismatch now forces
  every record (incl. fresh/terminal) to re-derive under current rules
  instead of re-stamping the new version over old-rule verdicts. Spec added.
- `positionsCarried` over-counted (zero-prior positions counted); now
  increment only when ≥1 record carried — exclusive buckets.
- `scanPosition` legs-length guard + fetch-error detail persisted on the
  error record (`leg series fetch failed: <cause>`).
- Rebuilt 'error' records now carry the prior's `mae`/`mfe` (matches the
  tick's `errorRecord` and `finalizeExpiredRecord` conventions). Spec added.
- `Number.isFinite(entryMark)` guard added (tick parity — a malformed leg
  premium could let absolute-price/dte rules fire a garbage terminal record).
- `loadUnderlyingClose` default honors the run's `marketDate` (was
  wall-clock `getMarketDatePT()` — broke backfill determinism); dep
  signature gained the date param.
- `ManageOpenPosition` → `ManagePosition` rename (all-status type).
- Prior-doc reads now `Promise.all` (6 serial RTTs → parallel); doc writes
  parallel per rule.
- Tick's `aggregateExitType` contractCount aligned to `trades.length` — same
  field, one semantic ("positions represented in the matrix") across both
  writers instead of live-count vs row-count.
- `templateId ?? ''` on the doc write (record path already guarded).
- Stale comments fixed: open-pass-timer docblock ("evaluates every OPEN"),
  `readResultDoc` dep comment, #1713 spec's "series fired — rebuilt record"
  comment (it's a verbatim terminal carry now), shadow-eval parity comment.
- Verify-script nits: `void marketDate` param dropped; cleanup asserts all
  four scratch trades removed; "all six" label now interpolates the count.
- File split: record-building block → `manage-exit-scan-records.ts` (~225
  lines); pass file 769 → ~620 lines, re-exports keep the shim surface.

## Accepted / deferred

- **Frozen terminal priors incl. a bad-tick-mark 'exit'** — deliberate: the
  tick is primary; documented in the pass header.
- **Close-window gap** — a rule crossing on the official close (last mark
  tick is ~30 min early) is caught at next day's eval, stamped a day late
  with the correct series-derived date. Documented tradeoff.
- **Non-merge whole-doc `set()` vs a manual `optionsMarkPass` mid-scan** —
  scheduled writers are disjoint by ≥27 min; last-writer-wins on `trades[]`
  acknowledged in the header; a per-doc transaction merge was judged
  over-scope.
- **`exitsEvaluated: rules.length`** is nominal (rules in matrix), not
  actual evals — pre-existing observability convention.
- **Orphan accumulation** — the matrix never shrinks; at ~1
  position/day/instance the 1 MiB doc ceiling is years out; an eviction
  rule is a future task.
- **Early-CLOSED shows 'open' until expiry day** — the frozen last-tick
  record carries; `openCount` stays inclusive until finalization.
  Deliberate per the reconcile design.
- **Holiday/SA-corpus-lag reruns refetch** — harmless duplicate work on
  non-trading days; a trading-calendar gate is a future consideration.
- **`signFor`/small-helper duplication** with `position-net.ts` etc. —
  pre-existing; noted again, not taken in this task.
- **Verify script run-window flake** — mid-mark-hours runs could race a
  real tick on the seeded trades; run outside mark hours (documented).

## Test results

- Focused spec `manage-exit-scan-pass.test.ts`: **44/44** (20 reconcile
  specs in the #1715 describe — incl. every in-gate fix above)
- `test:paper-trading`: **577/577**
- `test:sds`: **81/81**
- `npx tsc -p functions/tsconfig.json`: clean
- Real-Firestore verify `strat-manage-exit-scan-1715.ts` (post-fix re-run):
  **16/16** — real SA endpoint probe live, real `listAllPositions` over
  seeded trades, real doc reads/writes, real SDS closes; T1 zero-fetch
  carry, T2 series eval fires, T3 settled → expired via real close, T4
  intrinsic finalize, orphan carry, idempotent second run, cleanup.

## Next

QA issue + `/proj qa 137 1715` → ship. Label advance
`4_BACKLOG`→`7_QA` pending on GitHub API rate-limit recovery
(fire all session — tracked on the session file).
