**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #2022  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1754  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# UAT — #1754: daily-signal confirmed-vs-interim lifecycle

## Scope

The `st-signals` INTERIM→CONFIRMED lifecycle finalize: a global nightly
sweep (`finalizeClosedPeriodSignals`, wired in `startStRun` on
`triggeredBy === 'nightly'`) flips every INTERIM doc whose referenced
period (barDate's day / Mon–Sun week / month) has ended. Provenance
lands on `finalizedByRunId`/`finalizedAt` — `runIds` is detection-only
and untouched.

ACs: root-cause recorded; semantics decided + recorded (option A:
nightly finalize; CONFIRMED = "period closed", not "detector
re-verified"); no weeks-old "developing" rows (whole corpus, incl.
disabled symbols); tsx specs + verify script.

## Prerequisites

- Repo: `C:\aa\projects\rel-str` on branch `prod`.
- DRY legs: no credentials.
- `--live` leg: local ADC with prod read access (`gcloud auth
  application-default login` previously done).
- `NODE_OPTIONS="--require C:\Users\bob\.config\node\ipv4-only.cjs"`
  for anything touching Firestore (IPv6 workaround, AGENTS.md).

## Getting to the feature

BE data-lifecycle fix — no UI surface. The observable surfaces:
`st-signals` collection in the Firestore console (status field +
finalizedBy* fields) and the `st_signal_finalize` /
`st_trigger_finalize_failed` function logs after a nightly run.

## Automated evidence

### S1 — `stSignalPeriodClosed` boundaries (jest)

```
npx jest shared/st-signals.spec.ts shared/st-ibs.spec.ts --coverage=false
```

Expected: all green — D/2D strict-day, W Mon–Sun week (same-week open,
next-Monday closed), M month, malformed → undecidable (never throws).

**Result:** PASS — 39/39 (2026-12-17 run: "Test Suites: 2 passed,
Tests: 39 passed").

### S2 — Global sweep correctness (tsx spec)

```
cd functions
npx tsx --test ../tests/functions/st-cloud-function/signal-finalize-1754.test.ts
```

Expected, 3 specs: (a) closed-period INTERIMs flip globally — incl. a
`DELIST` disabled-symbol doc — with `finalizedByRunId`/`finalizedAt`
stamps and `runIds` untouched; open-period, CONFIRMED, and malformed
docs untouched (`undecidable` counted); (b) 450 docs → 2 commits
(400-chunk under the 500-op cap); (c) empty case → 0/0, no batch.

**Result:** PASS — 3/3.

### S3 — Provenance contract (detection vs finalize)

S2 asserts `runIds` unchanged on flipped docs and `finalizedByRunId`
stamped — the consumers that query `runIds array-contains runId`
(`auto-paper-ingest-pass.ts` `getSignals`, `dashboard-callables.ts`
`signalsByRunId`) are structurally unaffected: no doc gains a runId it
didn't detect. Cross-check in prod: no `st-signals` doc carries
`finalizedByRunId` yet (pre-deploy) and `runIds` content is unchanged
from the pre-fix census.

**Result:** PASS — asserted in S2 spec + verify DRY leg
("closed docs CONFIRMED + finalizedBy provenance, runIds untouched");
pre-deploy prod has zero `finalizedByRunId`-bearing docs by
construction (field is new).

### S4 — Verify script (DRY + live census)

```
cd functions
npx tsx scripts/verify/paper-trading-1754-interim-finalize.ts          # DRY
npx tsx scripts/verify/paper-trading-1754-interim-finalize.ts --live   # prod census (read-only)
```

Expected DRY: boundary checks + in-memory global sweep — closed-period
docs flip (incl. other symbols), `finalizedBy` stamped, `runIds`
untouched, open + CONFIRMED untouched. Expected `--live`: prints the
would-finalize tally per timeframe against today's date.

**Result:** PASS — DRY 12/12; `--live` 14/14, census vs 2026-12-18:
D 4,353 would-finalize / 0 open · 2D 40/0 · W 6,445 / 266 open ·
M 0/0 · undecidable 0 · TOTAL would-finalize **10,838** (corpus grew
+69 in one day — the bug compounds daily until deployed).

### S5 — Post-deploy: first nightly heals the stale corpus

After ship + `firebase deploy --only functions`, the next nightly ST
run (SDS completion → `startStRun`, `triggeredBy='nightly'`) executes
the sweep. Verify:

1. `st_signal_finalize` log line: `finalized` ≈ the pre-deploy
   would-finalize tally; `st_trigger_finalize_failed` absent.
2. Re-run `--live` census → "would-finalize" ≈ 0; the 206
   genuinely-open W docs stay INTERIM by design.
3. Spot-check a known-stale doc (`AAMI_2026-09-30_D_ST_TREND_RIDER_V1_LONG`,
   runIds probe artifact) → `status: CONFIRMED`,
   `finalizedByRunId` = the nightly runId, `runIds` unchanged
   (only detection runs).

**Result:** DEFERRED — fix not yet deployed; executable post-ship.

### S6 — Post-deploy: auto-paper minting unaffected

The first nightly + ingest cycle after deploy: auto-paper
`getSignals(symbol, runId)` returns only that run's detections (no
re-scoped historical docs — `runIds` untouched per S3). Spot-check the
ingest log/paper-trades for absence of stale-barDate mints.

**Result:** DEFERRED — post-deploy leg. Note: auto-paper is currently
deployed-inert (`st-config/autoPaper.enabled = false`, #1652) — the
same protection covers `signalsByRunId` consumers; verify on next
natural ingest or leave dormant.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (BE data-lifecycle fix; the
status badge already renders stored values).

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| Root-caused | Issue comment + S4 census classifies the whole corpus by the same predicate the sweep uses |
| Decide semantics + record | Issue comments (decision + amendment); S1 pins the semantics |
| No weeks-old developing rows (incl. disabled symbols) | S2 (global incl. DELIST) + S4 census + S5 post-deploy heal |
| tsx specs + verify script | S2 + S4 |
| (review C1) runIds must not re-scope docs | S2 + S3 |
| (review M2) batch ≤500 ops | S2 chunk spec |
| (review M1/M3) malformed docs never kill the sweep | S1 malformed cases + S2 `AAMI_bad_date` + undecidable count |

## Regression / smoke

- [x] `persistSymbolSignals` path unchanged (per-symbol persist is the
  only status writer; sweep is additive, post-persist).
- [x] `worker.ts` diffs clean — no residual wire.
- [x] `startStRun` non-nightly triggers unaffected (`manual`/`pdr`/
  `symbol-added` gate is exact-match).
- [x] Full jest suite green: 365 suites / 24,595 tests.
- [x] functions esbuild + tsc clean on touched files.

## Verdict

**PASS** — S1–S4 green with evidence; S5/S6 deferred to post-deploy
(untestable pre-deploy; executable steps recorded above).

## Results log

- 2026-12-18 — Initial execution: S1 39/39 · S2 3/3 · S3 asserted via
  spec + DRY leg · S4 DRY 12/12 + live census (10,838 stale / 266 open)
  · S5/S6 deferred · refinement N/A → **QA PASS**
