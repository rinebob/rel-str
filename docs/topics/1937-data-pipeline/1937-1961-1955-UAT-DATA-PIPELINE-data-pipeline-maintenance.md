**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1961  
**Topic Parent:** #1937  
**Task:** #1955  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# UAT — #1955 W/M basis divergence + zero-value guard

## Scope

- `normalizeBar` rejects `c < 0.01` (SA `0.0001` zero-value placeholder bars) at the single ingest gate covering all `symbol-data` write paths (task worker, backfill, symbol-added consumer, intraday W/M refresh).
- `ac` fallback hardened: raw `c` preferred (keeps intra-bar basis); `ac` used when `c` isn't a real price — rescues placeholder months SA still serves with a real adjusted close.
- Partial-placeholder `o/h/l` fields (finite `< 0.01`) substituted with `c` instead of stored verbatim.
- Dropped-bar counts logged (`sds_worker_bars_dropped`, `symbol_data_backfill_bars_dropped`) so a placeholder-only upstream response is distinguishable from real no-data.
- Prod purge of the 19 absorbed placeholder bars (executed out-of-band pre-review).
- Out of scope (tracked separately): W/M basis-divergence repair (#1955 steps 1/3/4, gated on SA), rs-symbol-cache parallel-path hole (#1965).

## Prerequisites

- Repo root `C:\aa\projects\rel-str` on `prod` branch; ADC credentialed for prod Firestore reads (`npx tsx` scripts use `functions/src/firebase-admin-init`).
- No dev server needed — all evidence is data-level (Firestore docs, live SA responses, unit tests, built bundle).

## Getting to the feature

The guard runs inside the SDS ingest path — there is no UI surface. Acceptance is verified by (a) unit tests, (b) a live read-only probe of `partnerTimeSeriesV2` piped through `normalizeBar`, and (c) re-reading the purged Firestore docs. Chart-level confirmation is a data consequence, not a UI change (see S6).

## Automated evidence

| Check | Command | Result |
|---|---|---|
| Unit tests | `cd functions && npx tsx --test ../tests/functions/sds-worker-core.test.ts` | 15/15 pass (6 new normalizeBar cases) |
| Full SDS suite | `cd functions && npm run test:sds` | 108/108 pass |
| Full jest | `npx jest --coverage=false` | 362 suites / 23,966 tests pass |
| Functions build | `cd functions && npm run build` | clean (esbuild, 122ms) |
| Live probe | `npx tsx .devin/tmp/qa-1955-xlk-deep.ts` | see S2 |
| Purge re-verify | `npx tsx .devin/tmp/qa-1955-evidence.ts` | see S3 |
| Log keys in bundle | `grep -c "sds_worker_bars_dropped\|symbol_data_backfill_bars_dropped" functions/lib/index.js` | see S4 |

## Scenarios

### S1 — Guard unit tests — AUTO
- **Confirms:** `normalizeBar` drops `c < 0.01` placeholders (via `c` and `ac`), keeps `ac` when `c` is garbage, prefers `c` when both real, substitutes `c` for partial-placeholder `o/h/l`, keeps real prices.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/sds-worker-core.test.ts`
- **Expected:** `normalizeBar — zero-value reject (#1955)` — 6/6 green.
- **Result:** PASS — `pass 15, fail 0` including all 6 new cases.

### S2 — Live SA response through the new guard — AUTO
- **Confirms:** real-world upstream placeholder behavior at the boundary. SA currently serves `c=0.0001` with a **real `ac`** for XLK's pre-Dec-2025 months.
- **Steps:** `npx tsx .devin/tmp/qa-1955-xlk-deep.ts` (fetches XLK MONTHLY limit=24, pipes each raw bar through `normalizeBar`)
- **Expected:** every placeholder-month bar prints `(ac-rescued)` with `c` set to the real adjusted close (~$102–$143 across 2025); fully-placeholder bars would print `DROPPED`.
- **Result:** PASS — 11 placeholder months rescued to real `ac` values (Jan–Nov 2025: c=114.42…142.55), 13 normal bars kept, 0 dropped. A wider re-fetch now *heals* those months with real prices rather than storing markers.
- **Note:** the `c`-preferred semantics mean normal bars keep raw closes (`ac` only rescues the unpriceable `c`) — intra-bar basis stays consistent with `o/h/l`.

### S3 — Post-purge verification of stored docs — AUTO
- **Confirms:** the 19 placeholder bars removed from prod are gone and no `c < 0.01` bars remain in the 6 previously-polluted docs.
- **Steps:** `npx tsx .devin/tmp/qa-1955-evidence.ts` (S3 block re-reads each doc)
- **Expected:** `zero-value remaining=0` for every doc.
- **Result:** PASS — ANAB monthly 102 bars, BKNG monthly 101, CRWD weekly 382, CVNA monthly 100, FDX monthly 101, KLAC weekly 385 — **all zero-value free**. Backup of removed bars at `.devin/tmp/purge-zero-value-backup.json`.

### S4 — Dropped-bar observability ships in the bundle — AUTO
- **Confirms:** `sds_worker_bars_dropped` and `symbol_data_backfill_bars_dropped` warn logs are compiled into the deployed bundle.
- **Steps:** `grep -o "sds_worker_bars_dropped\|symbol_data_backfill_bars_dropped" functions/lib/index.js | sort | uniq -c`
- **Expected:** both keys present after `npm run build`.
- **Result:** PASS — both log keys present in `functions/lib/index.js` (built at review time).

### S5 — No new placeholder merges after deploy — POST-DEPLOY (deferred)
- **Confirms:** end-to-end — next SDS run produces `sds_worker_bars_dropped` warnings only if upstream still sends placeholders, and no `c < 0.01` bars appear in stored docs.
- **Steps:** after `firebase deploy --only functions` + next scheduled SDS run: re-run `.devin/tmp/qa-1955-evidence.ts` S3 block + check function logs for `sds_worker_bars_dropped`.
- **Expected:** zero zero-value bars in stored docs; dropped counts logged if upstream placeholders arrive.
- **Result:** DEFERRED — recorded on #1961 and #1955 as the post-deploy check (same convention as #1941's post-deploy item). Not gate-blocking: the guard is proven at the boundary in S1–S2.

### S6 — Charts free of phantom $0 bars on previously-polluted symbols — DATA-VERIFIED
- **Confirms:** monthly/weekly charts for ANAB, BKNG, CRWD, CVNA, FDX, KLAC no longer render ~$0.0001 candles.
- **Steps:** data-level check is the substance — S3 confirms zero `c < 0.01` bars in those docs, so nothing can render at $0. Optional visual eyeball on the dev app for one symbol.
- **Expected:** no flat-zero candles on the monthly/weekly views.
- **Result:** PASS (data-verified) — chart renders only stored bars; S3 proves the stored set is clean. User may eyeball post-deploy if desired.

## Manual UI/UX refinement pass

Not applicable — no user-facing code changed. The only visible effect is data correctness on chart surfaces already covered by S6's data verification.

## Findings

- **None.** The rs-symbol-cache parallel-path hole surfaced during review is filed as [#1965](https://github.com/rinebob/rel-str/issues/1965) (BUG, P2, `4_BACKLOG`) — tracked, not a QA failure of this task.

## Traceability

| AC (QA #1961 checklist) | Scenario |
|---|---|
| normalizeBar rejects `c < 0.01` | S1, S2 |
| `ac` fallback + partial `o/h/l` substitution | S1, S2 |
| Dropped counts logged | S4 (+S5 post-deploy) |
| Purge verified — 0 remaining placeholder bars | S3 |
| No new zero-value merges post-deploy | S5 (deferred) |
| Previously-polluted charts clean | S6 |
| rs-symbol-cache follow-up decided | → #1965 filed |

## Regression / smoke

- [x] `test:sds` 108/108 — all worker/backfill/completion paths
- [x] Full jest 362 suites / 23,966 tests
- [x] esbuild bundle clean
- [x] `mergeBars`/`dedupByPeriod` untouched — normal merge semantics preserved

## Verdict

**PASS** — all executable scenarios green; S5 is a recorded post-deploy check, not a gate failure.

## Results log

- 2026-12-12 — all scenarios executed same-day; S2 live probe run twice (initial + post-refactor `c`-preferred semantics — both green).
