**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #1938  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# Code Review — #1938 giant upper wicks in stored symbol-data

Maintenance task (no Blueprint); the issue body serves as spec. Review of
the task-scoped diff: `functions/src/symbol-data-sync/symbol-data-bar-helpers.ts`
(`IMPLAUSIBLE_WICK_RATIO` + wick-sanity in `normalizeBar` — structural
impossibles repaired to body, magnitude wicks >1.5× flagged via the new
`repairs` out-param, never clipped), `sds-worker.ts` +
`symbol-data-backfill.ts` (sink wired to `*_bars_repaired` warn-logs with
`structural`/`flagged` counts + entries), `tests/functions/sds-worker-core.test.ts`
(new `normalizeBar — wick sanity (#1938)` describe),
`functions/scripts/verify/data-pipeline-1938-wick-sanity.{ts,md}` (new
full-history wick census), `run-all.ts` / `README.md` registration lines.

## Axes summary

- **Standards** — clean: 0 critical/major, 2 minor (undated flag entries;
  conflated repair counts). Both fixed in review (entries now
  `d:h-flag@Nx`, logs split `structural`/`flagged`). Guard follows the
  #1955/#1965 precedent — repair from a real sibling (the bar's own
  body), never fabricate.
- **Spec** — met-with-deviation. Issue asked to "reject or clamp" corrupt
  bars; live-corpus evidence falsified clipping twice (43 legit weekly
  wicks >50% incl. HOOD IPO week + COVID-2020; VTYX 2026-01-06 is a
  verified-real 2.5× daily wick). Final design: structural repair +
  flag-never-clip. Deviation documented on the issue with evidence.
  Census coverage gap (daily current-year only) fixed in review — now
  all daily year-shards + weekly/all + monthly/all.
- **Thermo-nuclear** — M1 (undated entries) + M2 (conflated counts) fixed
  in review; m3 (dead `slice(-4)` dup check → all consecutive pairs), m4
  (swallowed read errors → counter + FAIL), m5 (shard coverage), m6
  (run-all ordering) fixed. m7 open: `symbol-fetch.ts` (rs-cache →
  strategies path) has no wick flag — declared out of scope, recorded as
  an open item.

## Pass log

- First pass — 3 axes in parallel: 0 critical / 2 major / ~7 minor-nit.
  In-gate fixes: date-prefixed flag entries, structural/flagged split in
  warn payloads, all-pairs ISO-week dup detection, readErrors counter +
  FAIL, census extended to all shards, run-all sorted before #1941.
- Second pass — extended census surfaced 12 pre-incident daily wicks in
  older year-shards. Each probed against SA's live feed: **all 12 stored
  bars match upstream verbatim** — 10 historicals are upstream-served
  spikes (real volume: SRRK 32M, VIR 12M, MNPR/EDRY/RZLT squeeze days) →
  `KNOWN_REAL_SPIKES`; 2 dated 2026-12-17 (SITM h=472, ELVN l=2.31) are
  **live upstream anomalies being served today** → new
  `KNOWN_UPSTREAM_ANOMALIES` set tolerated inside a 30-day heal window
  (bar sits in the daily fetch horizon; past the window a still-flagged
  bar FAILs as unhealed residual). ELVN-shape added to leg 1. Detail
  posted on the issue.
- Convergence: **PASS**.

## Findings

### Fixed in review

| Sev | Location | Finding | Resolution |
|-----|----------|---------|------------|
| Major | `symbol-data-bar-helpers.ts` | Flag entries carried no bar date — warn-log output wasn't actionable | Entries are `d:h-flag@Nx` / `d:l-flag@Nx` |
| Major | `sds-worker.ts`, `symbol-data-backfill.ts` | `repaired` count conflated structural repairs with magnitude flags — an alert couldn't tell "upstream broke" from "a squeeze day" | Warn payload splits `structural` vs `flagged` counts + carries entries |
| Minor | `data-pipeline-1938-wick-sanity.ts` | `slice(-4)` dup-detection window was dead code (compared nothing meaningful) | All consecutive pairs checked for same ISO week |
| Minor | `data-pipeline-1938-wick-sanity.ts` | Per-symbol read errors swallowed silently — a skipped symbol hid corruption | `readErrors` counter; any error → FAIL |
| Minor | `data-pipeline-1938-wick-sanity.ts` + spec | Census covered only current-year daily shard; residual damage in older shards invisible | Scan covers all daily year-shards + `weekly/all` + `monthly/all` |
| Nit | `run-all.ts` | Script registered after #1941's entry | Moved to sorted position |

### Open — non-blocking

- **m7 — `symbol-fetch.ts` has no wick flag.** The rs-cache → strategies
  read path ingests partner bars through a different function without
  the `repairs` sink. Same silent-propagation exposure on that surface.
  Candidate follow-up task; logged on the issue.
- **Live upstream anomalies (SITM 2026-12-17 h=472; ELVN 2026-12-17
  l=2.31).** SA is serving incident-signature values *today* — the
  upstream incident class is not resolved. Stored values match upstream
  (served-truth); they'll heal on re-pull once SA fixes, and the 30-day
  window FAILs if they don't. Recommend reporting to SA (folds into the
  undrafted `SA-REQUEST` doc). Because the guard isn't deployed yet,
  these propagated silently today — direct evidence for shipping the
  flag channel.
- **Census boundary at 50%.** 940 symbols carry 5–50% wicks
  (report-only) — plausible-but-elevated bars the gate intentionally
  tolerates; the incident's catastrophic tail was >50%.

## Test results

- `tests/functions/sds-worker-core.test.ts` — **23/23** (incl. new
  `wick sanity` describe).
- `cd functions && npm run test:sds` — **145/145**.
- `npx jest tests/functions` — **183/183**; full suite **24,616/24,616**.
- Verify script — leg 1 6/6 (offline); leg 2 full census **8/8 PASS**:
  0 catastrophic daily wicks, 2 tolerated live anomalies inside the heal
  window, 0 same-ISO-week weekly dups (#1941 class), 0 read errors.

## Verdict

**PASS** — no open critical or major findings. The flag-never-clip
deviation is evidence-driven and documented; the census gives the topic
a full-history canary that already proved its worth by catching a live
upstream anomaly the day it appeared.
