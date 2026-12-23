**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #2069  
**Topic Parent:** #1937  
**Task:** #2057  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-22  

# UAT — #2057 Corruption-detection gaps (runId in *_bars_repaired + wick flag on symbol-fetch)

## Scope

Task #2057 closes two observability gaps: (1) the `*_bars_repaired`
warn-logs carried no run attribution — a corruption burst could not be
traced to the SA run that served it; (2) the rs-symbol-cache ingest path
(`symbol-fetch.ts`, the m7 gap from the #1938 review) had no wick flag at
all. Delivered: `runId`/`sequenceRunId`/`sequence` on
`sds_worker_bars_repaired`, `runId`/`triggeredBy` on
`symbol_data_backfill_bars_repaired`, and `symbol_fetch_bars_repaired`
emitting the same `:h`/`:l` structural entries + `-flag@Nx` wick flags
`normalizeBar` produces — flag-not-clip, payload shape aligned to the
sibling logs (`structural`/`flagged`/`entries`/`runId`).

## Prerequisites

- Repo at the #2057 working-tree state (pre-commit).
- `functions/` dependencies installed; `npx tsx` available.
- No ADC/Firestore needed — all legs are injected-seam offline checks.
- For the deferred post-deploy legs: `gcloud` authenticated to `rel-str`.

## Getting to the feature

There is no UI surface — the feature is warn-log lines emitted by the
ingest paths. "Getting there" is the verify script + unit suite:

```powershell
cd functions
npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts
npm run test:sds
```

Post-deploy, the feature is Cloud Logging:

```powershell
gcloud logging read "jsonPayload.message=(\"sds_worker_bars_repaired\" OR \"symbol_data_backfill_bars_repaired\" OR \"symbol_fetch_bars_repaired\")" --limit=20 --format=json
```

## Automated evidence

- `npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts` —
  **4/4 legs PASS** (run 2026-12-22): leg 1 `wickFlagEntries` ≡
  `normalizeBar` sink on identical inputs incl. repair-precedes-flag;
  leg 2 `makeFetchBars` emits `sds_worker_bars_repaired` with
  `runId`/`sequenceRunId`/`sequence`; leg 3
  `fetchDailyBarsRange` emits `symbol_fetch_bars_repaired` on a wick bar
  AND a structural bar, with `flagged`/`structural`/`runId`; leg 4
  `barsRepairedPayload` ctx passthrough + `'backfill'` default.
- `npm --prefix functions run test:sds` — **158/158 green**
  (2026-12-22), including the 13 new specs in
  `corruption-detect-2057.test.ts`.
- `npm --prefix functions run build` — esbuild clean.

## Scenarios

### S1 — sds_worker_bars_repaired carries run attribution (automated)
- **Confirms:** spec item 1a — `runId`/`sequenceRunId`/`sequence` present.
- **Steps:** verify leg 2 (above) — injected fetcher serves a bar with
  `h < bodyMax` (forces a `:h` repair entry) under payload
  `runId=RUN-1, sequenceRunId=SEQ-9, sequence=B`.
- **Expected:** warn payload contains all three fields + the `:h` entry.
- **Result:** ☑ PASS — asserted programmatically 2026-12-22.

### S2 — symbol_data_backfill_bars_repaired carries trigger context (automated)
- **Confirms:** spec item 1b — `runId`/`triggeredBy`; all three
  `syncSymbolToSymbolData` callers pass what they have (`st_worker` →
  real `{runId, triggeredBy}`, `symbolDataSyncSymbol` → `syncRunId`,
  `symbol_added` → `triggeredBy:'symbol_added'`).
- **Steps:** verify leg 4 + spec coverage
  (`corruption-detect-2057.test.ts` backfill describe); caller wiring
  inspected in review.
- **Expected:** `runId` + `triggeredBy` present; `'backfill'` default.
- **Result:** ☑ PASS — 2026-12-22.

### S3 — symbol_fetch_bars_repaired fires on wick AND structural bars (automated)
- **Confirms:** spec item 2 — the m7 gap is closed, flag-not-clip, on
  all intervals.
- **Steps:** verify leg 3 — injected fetcher serves one 3.0×-wick bar
  and one `h < bodyMax` bar.
- **Expected:** warn fires with `entries` containing both
  `…:h-flag@3.0x` and `…:h`; `flagged`/`structural` counts split;
  bars pass through unmutated (flag-not-clip); `runId` forwarded when
  `opts.runId` set.
- **Result:** ☑ PASS — 2026-12-22.

### S4 — Silence on clean data (automated)
- **Confirms:** steady-state noise floor — clean bars emit nothing.
- **Steps:** spec "stays silent on clean bars" — a normal bar emits no
  `symbol_fetch_bars_repaired`.
- **Expected:** no warn.
- **Result:** ☑ PASS — 2026-12-22.

### S5 — Post-deploy: attribution fields visible in Cloud Logging (deferred)
- **Confirms:** the wired fields actually reach prod logs on a real run.
- **Steps:** after the next functions deploy + SDS/incremental run,
  run the `gcloud logging read` query above; check any present entries
  carry `runId` (and `sequenceRunId`/`sequence` or `triggeredBy`).
- **Expected:** attribution fields present on emitted entries. Zero
  entries is the expected steady state on clean data — not a wiring
  failure (see verify doc).
- **Result:** ☐ DEFERRED — functions not yet deployed; verify after
  `/proj ship` + next natural run (same convention as #1965 S5 /
  #2001 S5 post-deploy legs).

### S6 — Post-deploy: a real corrupt bar on the rs-cache fill emits the warn (deferred)
- **Confirms:** end-to-end observability on live upstream data.
- **Steps:** if SA serves another giant-wick bar post-deploy
  (recent cadence: ~daily on forming bars), the morning-after
  `symbol_fetch_bars_repaired` entry should name the flagged dates.
- **Expected:** warn entry with `flagged ≥ 1` and dated entries.
- **Result:** ☐ DEFERRED — depends on upstream corruption arriving;
  check the log on the next incident.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (backend warn-log wiring only).

## Findings

- **Non-blocking follow-up filed:** #2071 — CHORE: unify the
  normalize+report pipeline across the three ingest surfaces
  (thermo-nuclear M1, deferred from the review gate as out-of-scope).
- **Deferred stretch:** GCP log-based metric + alert policy (issue item
  3) — needs a notification-channel decision; the log lines are now
  shaped for it. Left on the #2057 record, not a separate task yet.
- **Ship-time note:** `symbol-data-symbol-added.ts` and
  `symbol-data-sync.ts` carry foreign uncommitted hunks from other
  sessions — commit must stage hunks, not whole files.

## Traceability

| Spec item (issue body) | Scenario |
|---|---|
| runId/sequenceRunId/sequence in `sds_worker_bars_repaired` | S1, S5 |
| trigger context in `symbol_data_backfill_bars_repaired` | S2, S5 |
| `symbol_fetch_bars_repaired` wick flag (m7) | S3, S6 |
| flag-not-clip preserved (no bar mutation) | S3 (asserted), S4 |
| GCP alert stretch | deferred — recorded above |

## Regression / smoke

- `npm --prefix functions run test:sds` — 158/158 green (includes the
  pre-existing 145 spec suite unchanged).
- `normalizeBar` refactor is provably output-identical (leg 1 of the
  verify script exercises sink-vs-helper equivalence).
- Callers unaffected: `syncSymbolToSymbolData`'s third param is
  optional; `makeFetchBars` defaults to the real `callPartnerTimeSeries`
  + `logger` — identical closure behavior.

## Verdict

☑ **PASS** — all gate-able acceptance green; post-deploy legs deferred
to the next natural run per established convention.

## Results log

| Date | Executor | Result | Notes |
|---|---|---|---|
| 2026-12-22 | agent (sess-20261211-9c6e) | PASS | verify 4/4, test:sds 158/158, build clean; S5/S6 deferred post-deploy |
