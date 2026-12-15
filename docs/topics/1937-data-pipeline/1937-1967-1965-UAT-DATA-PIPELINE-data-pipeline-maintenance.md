**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1967  
**Topic Parent:** #1937  
**Task:** #1965  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — #1965 rs-symbol-cache/pairs zero-value guard

Backend data-pipeline change — no UI surface. Acceptance is by unit tests,
the registered verify script against prod `rs-symbol-cache`, and post-deploy
log checks (deferred to the next natural ingest run per the no-manual-run
directive).

## Scope

Same `< 0.01` zero-value rejection semantics as #1955, applied to the
parallel rs-symbol-cache/pairs ingest surface: shared `MIN_VALID_PRICE` /
`isValidPrice`; `fetchDailyBarsRange` drops unpriceable bars at the choke
point (`ac`/`ip` rescue, `symbol_fetch_bars_dropped` warn); `rs-bars.ts`
helpers (`effectiveClose`, `findPrevTradingBar/Close`, `pctByDay`,
`lastPctWindow`, `isWeekendDay`) treat placeholder bars as no-data;
consumers (`rs-series`, `pairs-writer`, `partner-webhooks`,
`rs-chart-bars.callables`, `backfill-symbol-data-from-trades`,
`st-trend-rider normalizeBars`) validity-gated; `persistWarning` prod-write
guard (review finding).

## Prerequisites

- Local: repo at `C:\aa\projects\rel-str`, `functions/node_modules` installed.
- ADC: the user's own Google account with prod `rel-str` read access —
  `gcloud auth application-default login` already configured (used by all
  prior verify scripts).
- No `ALLOW_PROD_WRITES=1` — the verify script is read-only; `persistWarning`
  must refuse writes locally (that's part of what's being verified).
- Dev server / deploy state: irrelevant for the local legs; post-deploy
  checks apply after `/proj ship` deploys functions.

## Getting to the feature

No UI entry point. The "feature" is ingest-path behavior inside Firebase
functions; acceptance is by command-line evidence:

```text
cd functions
npm run test:sds
npx tsx scripts/verify/data-pipeline-1965-rs-cache-placeholders.ts
```

## Automated evidence

- `tests/functions/rs-cache-zero-value-guard-1965.test.ts` — 34 cases
  covering: `isValidPrice`/`MIN_VALID_PRICE` contract; `effectiveClose`
  ac-preference + both rescue directions; `findPrevTradingClose` skip-to-
  last-real-close; `pctByDay` no phantom entries; `lastPctWindow` skip
  no-data days; `fetchDailyBarsRange` drop + `ac`/`ip` rescue + empty-array;
  `buildPhaseSeries` end-to-end placeholder-day skip + cp-vs-last-real-close;
  `normalizePartnerDailyBar` ac-rescue + `close_rescued_ac`/`close_invalid`
  issues; `normalizeBars` drop + o/h/l close-fallback.
- `functions/scripts/verify/data-pipeline-1965-rs-cache-placeholders.ts` —
  registered in `run-all.ts` + README table; leg 1 seam self-test,
  leg 2 prod audit + drop replay.

## Scenarios

### S1 — Unit suite green — AGENT

- **Confirms:** the guard semantics across every touched site.
- **Steps:** `cd functions && npm run test:sds`
- **Expected:** all tests pass, including the 34-case
  `rs-cache-zero-value-guard-1965` file.
- **Result:** PASS — `tests 137, pass 137, fail 0` (2026-12-14,
  post-review-fixes rerun).

### S2 — Verify script legs — AGENT

- **Confirms:** seams behave on real prod cache docs; drop replay audited.
- **Steps:** `cd functions && npx tsx scripts/verify/data-pipeline-1965-rs-cache-placeholders.ts`
- **Expected:** leg 1 all `OK` incl. FAIL-loud proof; leg 2 zero replay
  mismatches; audit count reported.
- **Result:** PASS — leg 1 five `OK` lines; leg 2 `0 cache docs, 0 bars
  scanned, 0 placeholder bars` + `PASS` (2026-12-14). Note: prod
  `rs-symbol-cache` holds zero docs between runs — leg 2 is vacuous until
  the next live fill; re-run then (S5).

### S3 — jest full suite — AGENT

- **Confirms:** no regression in the 362-suite frontend/backend suite
  (`warn.ts` guard, `rs-chart-bars` token renames, `partner-webhooks`
  threshold could all affect callers).
- **Steps:** `npx jest --coverage=false`
- **Expected:** all suites pass.
- **Result:** PASS — 362 suites / 24,096 tests (2026-12-14, post-fixes).

### S4 — persistWarning prod-write guard — AGENT (behavioral code check)

- **Confirms:** `persistWarning` refuses writes outside Cloud Run without
  throwing (fire-and-forget callers stay safe).
- **Evidence:** `functions/src/logging/warn.ts:107-116` — inside
  `persistWarning`, `assertProdWritesAllowed('persistWarning')` is wrapped
  in try/catch; on refusal it logs `persist_warning_skipped_prod_write_guard`
  and returns before any `db.set`. In prod `K_SERVICE` is set → write path
  unchanged. Verified by direct read + the 137-test suite exercising
  `persistWarning`-reaching code locally (no writes attempted, no crashes).
- **Result:** PASS.

### S5 — Post-deploy log + audit checks — DEFERRED (per no-manual-run directive)

- **Confirms:** live ingest applies the guard; audit leg gets real data.
- **Steps (after `/proj ship` deploy + next natural refresh):**
  1. Function logs: query for `symbol_fetch_bars_dropped` and
     `sds_worker_bars_dropped` — placeholders dropped visibly.
  2. Re-run the S2 verify script — leg 2 scans real docs; expect 0
     pre-existing placeholders in newly written docs.
  3. `rs-warnings` for `sa_bar_anomaly` entries on placeholder days.
- **Result:** DEFERRED — ship/deploy happens at `/proj ship`; the next
  natural ingest run populates the evidence. Same deferral pattern as #1955
  S5; does not block the gate.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. `getPairDailyBars` is a callable
consumed by chart code; its DTO contract is pinned by S1/S4 unit cases.

## Findings

- None blocking. Follow-ups already filed on the QA issue:
  `rs-canonical-engine.ts` unconverted price gates (scope question),
  `PartnerBar` dual declaration (single-source candidate).

## Traceability

| Requirement (issue #1965) | Scenario |
|---|---|
| Shared `MIN_VALID_PRICE` — no second magic number | S1 (isValidPrice describe), S2 leg 1 |
| `symbol-fetch` anomaly threshold upgraded | S1 (fetchDailyBarsRange describe) |
| `rs-series` findPrevTradingClose sub-penny skip | S1, S2 leg 1 |
| `pairs-writer` pct math guards | S1 (`pctByDay`, `lastPctWindow`, `effectiveClose` describes) |
| `backfill-symbol-data-from-trades` `<= 0` → `< 0.01` | S1 (isValidPrice parity — same predicate) |
| `st-trend-rider normalizeBars` no validation → validate | S1 (normalizeBars describe) |
| Audit: placeholder bars already in rs-symbol-cache? | S2 leg 2 (0 docs today; S5 rerun) |
| Drop + warn log at choke point | S1 (drop describe), S5 (logs) |
| Review-driven: persistWarning guard | S4 |
| Review-driven: chart DTO never emits 0.0001 close | S1 (normalizePartnerDailyBar describe) |
| Review-driven: rank-window fabricated-0 fix | S1 (`lastPctWindow` describe) |

## Regression / smoke

- [x] jest full suite — 24,096 green (S3).
- [x] tsx suite incl. pre-existing `sds-worker-core`, `symbol-added-gate`,
  `symbol-data-*` specs — 137 green (S1).
- [x] `tsc --noEmit` clean on touched files; `npm run build` (esbuild)
  clean — verified during review.
- [ ] Live ingest behavior — S5 (deferred to natural run).

## Verdict

**PASS** — all executable legs green; post-deploy evidence (S5) deferred
to the next natural ingest run per the standing no-manual-run directive,
same as #1955.

## Results log

| Date | Task | Runner | Result |
|---|---|---|---|
| 2026-12-14 | #1965 | devin (sess-20261211-9c6e) | S1–S4 PASS; S5 deferred to post-deploy natural run |
