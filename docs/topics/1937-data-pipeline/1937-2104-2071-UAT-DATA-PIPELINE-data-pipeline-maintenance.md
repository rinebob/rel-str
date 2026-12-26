**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #2104  
**Topic Parent:** #1937  
**Task:** #2071  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-26  
**Last Updated:** 2026-12-26  

# UAT — #2071 Unify the normalize+report pipeline across the three ingest surfaces

## Scope

Task #2071 consolidates the triplicated "normalize raw bars → dropped
warn → repairs/flags warn" pipeline (identified in the #2057 review as
thermo-nuclear M1) into one shared implementation:
`normalizeBarsWithReport` in `functions/src/symbol-data-sync/
symbol-data-bar-helpers.ts`. All three ingest surfaces now delegate:

- `sds-worker.ts` `makeFetchBars` → `sds_worker_bars_dropped/_repaired`
- `symbol-data-backfill.ts` `normalize()` → `symbol_data_backfill_*`
- `symbol-fetch.ts` `fetchDailyBarsRange` → `symbol_fetch_*` (raw mode:
  no OhlcBar materialization, `ip` rescue, bars pass through unmutated)

The helper exposes two modes: default OhlcBar mode (materializes via
`normalizeBar`, drops nulls) and `raw: true` for the rs-symbol-cache
path. Warn payloads carry their prior fields — caller-owned extras
(`runId`/`sequenceRunId`/`sequence`, `triggeredBy`, `{from,to}`) merge
through `extra`/`repairedExtra` and are spread *before* computed keys
so callers cannot shadow payload fields. `barRepairEntries` is the
single `:h`/`:l` + wick-flag entry computation shared by `normalizeBar`
and raw mode; `backfillRepairsExtra(ctx)` replaced the prod-dead
`barsRepairedPayload` builder.

Task acceptance criteria:
1. All three call sites delegate to the shared helper; warn payload
   shapes unchanged
2. `isFlagEntry`/`wickFlagEntries` stay the single sources for their
   contracts
3. `test:sds` green; `corruption-detect-2057` suite still passes
   unmodified

Review-round fixes this UAT also confirms (PASS review, fixed in-gate):
`backfillRepairsExtra` replacing the prod-dead `barsRepairedPayload`
contract, the `barRepairEntries` extraction (no hand-mirrored gating),
extras-first spread order, and the empty-`d`/warn-order/`extra`-on-
dropped test pins.

## Prerequisites

- Repo at the #2071 working-tree state (pre-commit).
- `functions/` dependencies installed; `npx tsx` available.
- No ADC/Firestore needed — all legs are injected-seam offline checks.
- For the deferred post-deploy leg: `gcloud` authenticated to `rel-str`.

## Getting to the feature

There is no UI surface — the feature is warn-log lines emitted by the
ingest paths and the code-level contract that one function produces
them. "Getting there" is the verify script + unit suite:

```powershell
cd functions
npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts
npm run test:sds
```

Post-deploy, the feature is Cloud Logging:

```powershell
gcloud logging read "jsonPayload.message=(\"sds_worker_bars_repaired\" OR \"symbol_data_backfill_bars_repaired\" OR \"symbol_fetch_bars_repaired\" OR \"sds_worker_bars_dropped\" OR \"symbol_data_backfill_bars_dropped\" OR \"symbol_fetch_bars_dropped\")" --limit=20 --format=json
```

## Automated evidence (executed this session)

- `npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts`
  — **5/5 legs PASS** (run 2026-12-26): leg 1 `wickFlagEntries` ≡
  `normalizeBar` sink; leg 2 `makeFetchBars` → `sds_worker_bars_repaired`
  with `runId`/`sequenceRunId`/`sequence`; leg 3 `fetchDailyBarsRange` →
  `symbol_fetch_bars_repaired` on wick + structural bars; leg 4
  `backfillRepairsExtra` ctx passthrough + `'backfill'` default (through
  the real `normalize()` warn path); leg 5 `normalizeBarsWithReport`
  both modes.
- `npm --prefix functions run test:sds` — **170/170 green**
  (2026-12-26), including 15 specs in `normalize-bars-report-2071.test.ts`
  and the unmodified 13-spec `corruption-detect-2057.test.ts`.
- Delegation audit (grep, `functions/src`): `normalizeBarsWithReport`
  called at exactly the three call sites (`sds-worker.ts:64`,
  `symbol-data-backfill.ts:143`, `symbol-fetch.ts:214`); `normalizeBar`
  has zero callers outside `symbol-data-bar-helpers.ts` (its only call
  is inside `normalizeBarsWithReport`, line 168); every
  `*_bars_dropped`/`*_bars_repaired` event name appears only as a
  `droppedEvent`/`repairedEvent` argument to the shared helper — no
  residual per-surface warn emission.
- `npx tsc --noEmit` — zero errors in touched files (28 pre-existing
  errors in unrelated options files unchanged from baseline).

## Scenarios

### S1 — All three call sites delegate; no residual per-surface logic (automated)
- **Confirms:** AC 1, first half — one implementation, three delegates.
- **Steps:** the delegation audit above — grep for
  `normalizeBarsWithReport`/`normalizeBar(` and the six warn event
  names under `functions/src`.
- **Expected:** exactly three delegation call sites; `normalizeBar`
  invoked only inside the helper; every warn event name passed as an
  argument (no hand-rolled payload emission remains).
- **Result:** ☑ PASS — asserted via grep 2026-12-26 (see audit above).

### S2 — Warn payload shapes unchanged (automated)
- **Confirms:** AC 1, second half — the four payload shapes are
  key-identical to pre-refactor.
- **Steps:** `corruption-detect-2057.test.ts` — the suite pinning each
  surface's payload fields (`runId`/`sequenceRunId`/`sequence` on
  sds-worker, `runId`/`triggeredBy` on backfill, `flagged`/`structural`/
  `entries`/`runId` on symbol-fetch, `total` on the two dropped logs,
  `{from,to}` on symbol-fetch) passes **unmodified**; the
  `normalize-bars-report-2071.test.ts` "caller extras spread before
  computed keys" spec pins the override-safe ordering.
- **Expected:** 2057 suite green without edits; extras cannot shadow
  computed payload keys.
- **Result:** ☑ PASS — 170/170 green 2026-12-26; `corruption-detect-2057`
  suite untouched by the refactor.

### S3 — symbol-fetch raw mode: usable-filter + ip rescue + unmutated (automated)
- **Confirms:** QA checklist item 3 — raw-mode semantics preserved.
- **Steps:** `normalize-bars-report-2071.test.ts` raw-mode specs + verify
  leg 5 — a bar failing `ac`/`c` but carrying a valid `ip` survives
  (rescue); bars with no usable price drop to `symbol_fetch_bars_dropped`;
  returned array holds the same object references (no OhlcBar
  materialization, no field mutation); `:h`/`:l` + wick-flag entries emit
  on the c-preferred basis identical to `normalizeBar`.
- **Expected:** `ok(ac)||ok(c)||ok(ip)` semantics; pass-through identity;
  entries ≡ `normalizeBar`'s on identical input.
- **Result:** ☑ PASS — 2026-12-26 (specs + leg 5).

### S4 — Single-source contracts hold (automated)
- **Confirms:** AC 2 — `isFlagEntry`/`wickFlagEntries` remain the
  single sources; `barRepairEntries` is the one `:h`/`:l`+flag
  computation shared by both modes.
- **Steps:** grep + verify leg 1 — `wickFlagEntries`/`isFlagEntry` live
  only in `symbol-data-bar-helpers.ts`; leg 1 asserts
  `wickFlagEntries` ≡ `normalizeBar`'s sink on identical inputs
  (including repair-precedes-flag ordering), which transitively pins
  `barRepairEntries` since `normalizeBar` now delegates to it.
- **Expected:** single definitions; equivalence holds.
- **Result:** ☑ PASS — 2026-12-26.

### S5 — Post-deploy: live warn logs carry the same fields (deferred)
- **Confirms:** the consolidated emitters reach prod logs with prior
  field sets — end-to-end observability unchanged.
- **Steps:** after the next functions deploy + SDS/incremental/backfill
  run, run the `gcloud logging read` query above; any present
  `*_bars_repaired` entry should carry `symbol`, `interval`,
  `structural`, `flagged`, `entries` (+ surface extras); any
  `*_bars_dropped` entry should carry `symbol`, `interval`, `dropped`
  (+ `total` on sds-worker/backfill; `from`/`to` on symbol-fetch).
- **Expected:** identical field sets to the pre-refactor entries.
  Zero entries is the expected steady state on clean data — not a
  wiring failure.
- **Result:** ☐ DEFERRED — executes post-ship (pre-commit code state).

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (backend refactor only;
warn-log payloads verified unchanged).

## Findings

- None outstanding. Review found 1 major + 2 minors — all fixed in-gate
  (`backfillRepairsExtra` replacing prod-dead `barsRepairedPayload`;
  `barRepairEntries` extraction; extras-first spread); nits
  dispositioned in the review doc. `t=0`/empty-`d` date asymmetries vs
  `normalizeBar` are confirmed parity with pre-refactor symbol-fetch
  (documented in the review doc + pinned by the empty-`d` spec).
- **Ship-time note:** `functions/scripts/verify/run-all.ts` carries
  foreign uncommitted hunks (watchlist-etf-seed-2088 registration from
  another session) — commit must stage hunks, not whole files.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| All three call sites delegate; warn payload shapes unchanged | S1, S2 |
| `isFlagEntry`/`wickFlagEntries` single sources | S4 |
| Raw-mode usable-filter + ip rescue + no mutation | S3 |
| `test:sds` green; corruption-detect-2057 unmodified | S2, automated evidence |
| Verify script green (5 legs) | Automated evidence |
| Live log spot-check | S5 (deferred post-deploy) |

## Regression / smoke

- `npm --prefix functions run test:sds` — 170/170 green; no suite
  outside the two new ones needed modification.
- `data-pipeline-2057-corruption-attribution.ts` — 5/5; legs 1–4 still
  pass through the new delegation, proving end-to-end equivalence.
- Backfill `normalize()` keeps its `.sort()`; `includeTotalInDropped`
  preserves the sds-worker/backfill `total` key; symbol-fetch dropped
  log keeps `{from,to}` and no `total`.
- `isFlagEntry` stays exported — the documented single source consumed
  by `repairEntryCounts` and the 2057 test/verify seams.

## Verdict

☑ **PASS** — S1–S4 green (automated, executed 2026-12-26); S5 deferred
post-deploy per the QA #2069 convention (live-log field check after the
next SDS/incremental run).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-26 | #2071 | agent (sess-20261217-1938) | PASS (automated legs) | test:sds 170/170, verify 5/5, delegation audit clean, tsc clean on touched files; S5 deferred post-deploy |
