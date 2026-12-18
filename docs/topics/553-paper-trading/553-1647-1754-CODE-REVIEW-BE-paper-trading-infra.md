**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1647  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1754  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# Code Review — #1754: daily-signal confirmed-vs-interim lifecycle

Diff reviewed: working tree vs HEAD, pinned to this task's hunks at
`.devin/tmp/review-1754-v2.diff` (post-revision snapshot; pass-1 diff at
`.devin/tmp/review-1754.diff`).

Foreign-session hunks sharing the same files excluded: `shared/st-ibs.ts`
(`IBS_ALGO_VERSION` const — sess-6657/#2015 work; only the `weekKey`
export keyword is this task's — hunk-stage at ship), all other worktree
changes (sess-c7e2 #1825, sess-zx4k/6657 #1980/#1996, sess-90e1 #2004).

## Pass log

- **Pass 1** — 3 axes in parallel → **CHANGES-REQUESTED** (1 critical,
  3 major, minors/nits). Fixes applied → redesign: per-symbol worker
  sweep → global orchestration sweep.
- **Pass 2** — serial consolidation over the revised diff → **PASS**.
  All six pass-1 findings verified FIXED; no new majors. Converged —
  no third pass warranted.

## Verdict: PASS

## Implementation summary

- `shared/st-signals.ts` — `stSignalPeriodClosed(barDate, tf, asOf)`:
  pure period-close predicate via `weekKey` (malformed → undecidable →
  not closed; D/2D day-compare, W Mon–Sun week, M month). `StSignal`
  gains optional `finalizedByRunId`/`finalizedAt`; `runIds` doc-comment
  marked detection-only.
- `shared/st-ibs.ts` — `weekKey` exported (was module-private).
- `functions/src/st-cloud-function/signal-persister.ts` —
  `finalizeClosedPeriodSignals(marketDate, runId, db?)`: GLOBAL
  `where('status','==','INTERIM')` sweep (single-field eq — no composite
  index); chunked commits (400 < 500-op cap); stamps
  `status`/`finalizedByRunId`/`finalizedAt` (never `runIds`);
  `SignalFinalizeDb` narrow structural seam; `assertProdWritesAllowed`
  on the default-db path (#1855).
- `functions/src/common/st-orchestration.ts` — wired in `startStRun`,
  `triggeredBy === 'nightly'` only, post-enqueue; non-fatal
  `logger.error` on failure.
- `functions/src/st-cloud-function/worker.ts` — diffs clean (initial
  per-symbol wire reverted when the seam moved to orchestration).

## Findings — pass 1 → resolution

| # | Severity | Finding | Resolution |
|---|----------|---------|------------|
| C1 | critical | `runIds: arrayUnion(runId)` stamp re-scoped finalized docs into `runIds array-contains` consumers — auto-paper `getSignals` would late-mint stale signals on night one; `signalsByRunId` inflated | FIXED — `runIds` untouched; dedicated `finalizedByRunId`/`finalizedAt` fields; detection-only contract documented on `StSignal.runIds` |
| S1 | major | Per-symbol sweep never reached disabled/delisted symbols or worker early-returns — AC3 "never shows weeks-old rows" unguaranteed | FIXED — global `status=='INTERIM'` query at `startStRun` (once per nightly, before per-symbol dispatch); DELIST-symbol case covered in spec |
| M1 | major | `isoWeekStart` duplicated `weekKey` (st-ibs.ts:76) AND threw on malformed input → one bad doc kills the sweep nightly | FIXED — `isoWeekStart` deleted; `weekKey` reused (validates + round-trips; null → undecidable, counted, never throws) |
| M2 | major | Unbounded `batch.commit()` >500 ops → deterministic warn-only failure forever | FIXED — `FINALIZE_BATCH_CHUNK=400` chunked commits; 450-doc spec asserts 2 commits |
| M3 | major | Warn-only + deterministic failures = permanent silent pit | FIXED — `logger.error` at the single global callsite; `undecidable` floor counted in run log + live census; the deterministic classes (malformed, batch cap) structurally removed |
| m1 | minor | `as unknown as Firestore` erasure in test/verify | FIXED — `SignalFinalizeDb` narrow structural interface; fakes satisfy it directly (only `{id} as DocumentReference` ref cast remains) |
| m2 | nit | `._elements` duck-type speculative (SDK exposes `.elements`) | FIXED — arrayUnion simulation deleted entirely (no transform writes left) |
| m3 | nit | Malformed `barDate` silently undecidable | FIXED — counted in `undecidable` (run log + census) |
| m4 | nit | Param order diverged from `persistSymbolSignals` | MOOT — signature redesigned `(marketDate, runId, db?)` |
| — | nit | Empty-symbols early return skips sweep | Accepted — commented; one-night deferral, harmless |
| — | nit | `common/` importing `st-cloud-function/` inverts layering | Accepted — harmless in practice |

## Test results

- jest `shared/st-signals.spec.ts` + `shared/st-ibs.spec.ts`: 39/39
- tsx `tests/functions/st-cloud-function/signal-finalize-1754.test.ts`: 3/3
  (global flip + disabled-symbol coverage + finalizedBy provenance +
  runIds-untouched + malformed survival; 450-doc → 2 commits; zero-op)
- verify `paper-trading-1754-interim-finalize.ts`: DRY 12/12; `--live`
  census classifies the real corpus — 10,769 would-finalize
  (4,324 D + 6,445 W), 206 genuinely-open W, 0 undecidable
- Full suite: 365 suites / 24,595 tests green
- `functions` esbuild clean; tsc clean on touched files (pre-existing
  foreign verify-script errors only)

## Spec traceability

| AC | Verdict |
|----|---------|
| Root-caused | MET — last-bar-only emission; INTERIM freeze confirmed via prod runIds census; recorded on issue |
| Decide semantics + record | MET — option A (nightly finalize); recorded + amended on issue |
| Fix or migrate — no weeks-old developing rows | MET (post-first-nightly) — global sweep covers the whole corpus incl. disabled symbols; self-heals prod on first nightly run post-deploy |
| tsx specs + verify script | MET — node:test spec + DRY/live verify |

## Ship notes

- `shared/st-ibs.ts` carries a **foreign hunk** (`IBS_ALGO_VERSION` —
  sess-6657 #2015): hunk-stage only the `weekKey` export line.
- Post-deploy verification: next nightly run should drive the live
  census "would-finalize" tally → ~0; watch `st_signal_finalize` /
  `st_trigger_finalize_failed` logs.
