**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1818  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1825  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

## Verdict: PASS

## Summary

#1825 — BE: `auto-paper-ingest-pass` whitelist += `2D_*` signal types.
`MINTABLE_SIGNAL_TYPE_RE` widens to `/^(D|2D)_ST_TREND_RIDER_V(\d+)_(LONG|SHORT)$/`
(group layout shifts: m[1]=timeframe, m[2]=V#, m[3]=side — both `.exec()`
consumers updated, all `.test()` consumers unaffected). `signalTradeDesc`
mints `EQV{n}{L|S}2D` for the two-day family — the collision guard: a 2D
pair bar end-dates on a daily bar, so a same-barDate D/2D twin pair would
share tradeId `…-EQV1L` without the suffix. `AUTO_PAPER_DEFAULT_SIGNAL_TYPES`
carries all 8 types; `synthesizeComputedSignal` (doc-free mint) derives
`timeframe` from m[1] instead of hardcoding `'D'`. New verify script
`paper-trading-1825-2d-ingest-whitelist.ts` — 10 checks, 10/10 live PASS
(9/9 under `SKIP_LIVE=true`).

| Axis | Result |
|---|---|
| Standards | 0 blocker / 0 major — 1 minor + 1 nit fixed in-gate, 1 nit deferred |
| Spec | all 3 ACs MET — 1 stale-docstring nit fixed in-gate; AC3 carried to QA |
| Thermo-nuclear | 0 blocker / 0 major — 1 minor deferred (cross-topic), 3 nits (1 fixed, 2 recorded) |

| Passes | |
|---|---|
| First | three axes returned; 2 minors (SKIP_LIVE hatch, cross-topic SIGNAL_TYPES), stale docstring, `as any` stub, leg-4 wording surfaced |
| Second | all actionable findings fixed in-gate and re-verified (tsc clean, 10/10 live verify, 9/9 SKIP_LIVE); cross-topic SIGNAL_TYPES deferred with rationale; no remaining critical/major |
| Convergence | PASS — second pass clean; remaining items are nits/deferred-scope |

## In-gate fixes (all re-verified green)

1. **No `SKIP_LIVE` escape hatch (standards MINOR → fixed):** the script
   ran `initializeApp`/`getFirestore` eagerly before the offline legs —
   legs 1–2 couldn't run ADC-less and run-all would report a hard failure.
   Now `SKIP_LIVE=true` runs legs 1–2 only; legs 3–4 defer
   `await import('../../src/firebase-admin-init')` behind the flag —
   sibling `paper-trading-1950-options-gate.ts` convention.
2. **`as any` in the `applyEntryFill` stub (standards/thermo NIT → fixed):**
   param now inferred `EntryFillInput`; returns `{} as ApplyFillResult`.
3. **Stale file-header docstring (spec LOW → fixed):**
   `auto-paper-ingest-pass.ts` header read "defaults to the four daily
   trend-rider types" — now "the eight trend-rider types (4 daily + 4
   two-day — the 2D family joined in #1825)".
4. **Leg-4 wording (thermo NIT → fixed):** "trades with a `*2D` desc" →
   "trade docs with a 2D_* signalType" — the query filters `signalType`,
   not desc.

## Axis detail

### Standards

- Regex group-index audit: **clean.** Only two `.exec()` consumers —
  `signalTradeDesc` (paper-trading-ids.ts:105-107) and
  `synthesizeComputedSignal` (backfill-signal-trade.ts:603-616) — both read
  the new layout; every other consumer is `.test()`-only
  (computed-occurrences.ts:66, verify script, occurrence-list reads the
  `mintable` boolean).
- `timeframe: m[1] as StSignal['timeframe']` — honest cast: regex
  constrains m[1] to `'D'|'2D'`, both in `StSignalTimeframe`.
- Prod-write safety: **clean.** `runAutoPaperIngestFill` deps are a
  fully-typed required object — no `??`-default seams; all write-capable
  deps stubbed; prod calls are `.get()` reads only.
- Tests follow node:test + fake-dep-store conventions; jest spec legs pin
  desc distinctness + `parseTradeId` round-trip.
- Remaining NIT (deferred): `signalTradeDesc` docblock sits one const away
  from its function — cosmetic.

### Spec

- **AC1 (four 2D_* types appended) — MET:** `AUTO_PAPER_DEFAULT_SIGNAL_TYPES`
  lists all 8 literals (auto-paper-ingest-pass.ts:90-99).
- **AC2 (spec pin on whitelist contents) — MET:**
  `auto-paper-ingest-pass.test.ts:163-172` `assert.deepEqual`s the full
  8-type array, not just "contains".
- **AC3 (QA flag: first live 2D ingest eyeballed) — MET (carried to QA):**
  verify leg 4 scans prod trades for `2D_*` signalTypes and prints the QA
  flag when non-zero; `.md` "Post-deploy acceptance" section. Must land on
  the QA issue checklist.
- Ingest path traced: `getSignals` keyed per signalType (no timeframe
  filter), `scope.signalTypes.includes` admit, `getTrade(tradeId)` existence
  dedupe, `signalTradeDesc` gate — no remaining exclusion path.
- `createdOpportunity`/`listCandidates` is symbol-grain
  (`entries.length > 0`, timeframe-agnostic) — a 2D-only night produces
  candidates.

### Thermo-nuclear

- Dedupe-key integrity — **clean:** every identity path carries signalType
  (signalDedupeKey `{SYM}_{type}_{date}`, buildTradeId desc, occurrenceId,
  ticket idSeeds, statsScope slug, position-group signalId compares). No
  `(symbol,barDate)`-only key on any mint path — the intended twin-mint works.
- Desc namespace — **clean:** `parseTradeId` `[A-Z0-9]+` accepts `EQV1L2D`
  (round-trip pinned); no repo regex parses EQV descs; cohort bucketing
  keys on `expression`, not desc.
- Downstream `'2D'` handling — **clean:** mark/exit walk never switches on
  timeframe; `signal-date-writer` has an explicit `'2D'` arm (#1823);
  IBS handles `'D'|'2D'`.

## Deferred findings

- **MINOR (thermo) — `SIGNAL_TYPES` in `shared/analysis-dataset-contracts.ts:184-187`
  is still D-only.** Once 2D trades exist, dataset requests filtering
  `signalTypes: ['2D_…']` fail `unknown signalType` (analysis-callables.ts:82)
  and the manifest `signalType` enum can't offer 2D values rows will carry.
  That surface belongs to Topic #553's trade-analysis thread (#1059), not
  this task's blueprint — no task in Thread #1086 owns it. **Recommended
  follow-up:** a task under Topic #553 (or a triage) to widen
  `SIGNAL_TYPES` + the FE multi-select before the first analysis run over
  2D cohorts.
- **NIT (thermo) — open desc grammar:** `V(\d+)` admits
  `2D_…_V10_LONG` → `EQV10L2D`. By design (V#-agnostic); a bogus type still
  needs a real emitted signal to mint.
- **NIT (thermo) — coverage asymmetry:** no 2D-SHORT end-to-end mint leg;
  m[3]'s SHORT branch is pinned via the D-SHORT leg + spec table entries
  (`EQV1S2D`/`EQV2S2D`). Adequate.

## Test results

- node:test `tests/functions/paper-trading/**`: 535/541 — **6 failures are
  foreign WIP** (`writeDataset` options-file-index legs,
  `replaySignalToRow` replay-pass legs — other sessions' unshipped work).
- jest full suite: **362/362 suites, 24161/24161 tests.**
- Shared ids spec (jest): 44/44 including +5 new 2D legs.
- FE mintable specs (computed-occurrences/occurrence-list): 31/31.
- Verify script: 10/10 live PASS; 9/9 under `SKIP_LIVE=true`.
- tsc clean on all #1825-touched files.

## Files reviewed (#1825 hunks only — foreign hunks excluded)

```
shared/paper-trading-ids.ts                      — regex + desc suffix
shared/paper-trading-ids.spec.ts                 — +5 legs
functions/src/paper-trading/passes/auto-paper-ingest-pass.ts — allowlist + header
functions/src/paper-trading/passes/backfill-signal-trade.ts  — synthesizeComputedSignal hunk only (foreign #1754 hunks excluded)
tests/functions/paper-trading/auto-paper-ingest-pass.test.ts
tests/functions/paper-trading/backfill-signal-trade.test.ts  — #1825 leg only
functions/scripts/verify/paper-trading-1825-2d-ingest-whitelist.{ts,md} — new
functions/scripts/verify/run-all.ts + README.md  — registration rows
```

Ship hazard for `/proj ship 261 1825`: `backfill-signal-trade.{ts,test.ts}`,
`run-all.ts`, `README.md` carry foreign hunks — hunk-level staging required.
