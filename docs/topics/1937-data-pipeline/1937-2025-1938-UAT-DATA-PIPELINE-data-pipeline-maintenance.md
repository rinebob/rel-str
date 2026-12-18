**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #2025  
**Topic Parent:** #1937  
**Task:** #1938  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# UAT — #1938 giant upper wicks in stored symbol-data

Backend ingest-guard + verify-tooling change — no UI surface. Acceptance
is by the wick-sanity spec, the registered full-history wick census
against prod `symbol-data`, and post-deploy confirmation that a live
upstream anomaly lands in the `*_bars_repaired` warn-log (deferred to
`/proj ship` + the natural SDS run, same deferral pattern as
#1955/#1965/#1998).

## Scope

`normalizeBar` gained wick sanity: structural impossibles (`h < max(o,c)`,
`l > min(o,c)`) are repaired to the bar's own body; magnitude wicks
>1.5× body are **flagged, never clipped** — `d:h-flag@Nx` / `d:l-flag@Nx`
entries pushed into an optional `repairs` sink. SDS and backfill callers
wire the sink to `sds_worker_bars_repaired` /
`symbol_data_backfill_bars_repaired` warn-logs with split
`structural`/`flagged` counts — closing the incident's silent-propagation
failure. New permanent verify script
`data-pipeline-1938-wick-sanity.{ts,md}` runs a full-history census
(all daily year-shards + weekly/all + monthly/all, 942 symbols).

Task acceptance criteria (issue #1938):
1. Verify SA's `h` fix and confirm stored incident-window bars heal — done
   during implement: upstream re-serves clean values; all 10 named
   incident symbols' stored 2026-12-07→11 dailies ≤4.5% wicks.
2. Defensive ingest guard — implemented flag-never-clip (see deviation:
   clipping proven unsafe by corpus evidence, documented on issue).
3. Flag residual corruption beyond the fetch window — the census covers
   all shards; 12 flagged dailies probed vs upstream: 10 verified
   upstream-served spikes → `KNOWN_REAL_SPIKES`; 2 live anomalies healed
   same-day → `KNOWN_UPSTREAM_ANOMALIES` lifecycle established.

## Prerequisites

- Local: repo at `C:\aa\projects\rel-str`, `functions/node_modules` installed.
- ADC: the user's Google account with prod `rel-str` read access —
  `gcloud auth application-default login` already configured.
- No `ALLOW_PROD_WRITES=1` needed — every leg is read-only.
- Deploy state: irrelevant for local legs; S6 applies after `/proj ship`
  deploys functions.

## Getting to the feature

No UI entry point. The "feature" is the ingest guard inside `normalizeBar`
and the warn-log/census observability around it; acceptance is by
command-line evidence:

```text
cd functions
npx tsx --test ../tests/functions/sds-worker-core.test.ts
npx tsx scripts/verify/data-pipeline-1938-wick-sanity.ts
```

Consumers that surface bars (unchanged readers): flex-chart candles,
rs-symbol-cache pairs, strategies — they read the same `symbol-data`
docs, so wick correctness is their only contract.

## Automated evidence

- `tests/functions/sds-worker-core.test.ts` — new `normalizeBar — wick
  sanity (#1938)` describe: structural repair, flag-not-clip on both
  `h` and `l`, real-spike survival, repairs-sink contract.
- `functions/scripts/verify/data-pipeline-1938-wick-sanity.ts` —
  registered in `run-all.ts` + README; leg 1 seam self-test (FAIL-loud),
  leg 2 full-history prod census with tolerated-set + heal-windowed
  anomaly reporting.

## Scenarios

### S1 — Wick-sanity spec — AGENT

- **Confirms:** the guard contract — impossibles repaired, implausible
  wicks flagged (served value preserved), real spikes untouched.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/sds-worker-core.test.ts`
- **Expected:** all tests pass, incl. the `#1938` describe (8 cases).
- **Result:** PASS — 23/23 via `npm run test:sds` (145/145 total,
  2026-12-17).

### S2 — Full-history wick census on prod — AGENT

- **Confirms:** no catastrophic (>50%) daily wick persists in stored
  `symbol-data` outside tolerated sets; no same-ISO-week weekly dups
  (#1941 class); every doc readable.
- **Steps:** `cd functions && npx tsx scripts/verify/data-pipeline-1938-wick-sanity.ts`
- **Expected:** leg 1 all PASS; census prints 0 catastrophic daily wicks,
  anomaly/tolerated-set reporting, 0 dups, 0 read errors.
- **Result:** PASS — 8/8 (2026-12-17). Census: 942 symbols, all daily
  year-shards + weekly/all + monthly/all; 0 catastrophic daily; 43
  weekly + 111 monthly >50% report-only (COVID/IPO-era, mostly legit);
  0 same-ISO-week dups; 0 read errors.

### S3 — Flagged-daily upstream classification — AGENT (executed in review)

- **Confirms:** the census's 12 flagged daily bars are correctly
  classified — no stored-vs-upstream divergence hidden in older shards.
- **Steps (executed 2026-12-17):** probed each `symbol:date` via
  `callPartnerTimeSeries({from,to})` — every stored bar matched upstream
  verbatim. 10 historicals (AOUT/AVDL/EDRY/MNPR×2/RZLT×2/SEZL/SRRK/TRVI/
  VIR/WVE + VTYX) → `KNOWN_REAL_SPIKES`. 2 dated 2026-12-17 (SITM
  h=472.1098, ELVN l=2.3133) → live upstream anomalies.
- **Result:** PASS — classification complete; evidence posted on #1938.

### S4 — Live-anomaly heal cycle — AGENT (observed same-day)

- **Confirms:** the heal-on-repull claim end-to-end — the design's core
  justification for flag-not-clip.
- **Steps (observed 2026-12-17):** SITM/ELWN entered
  `KNOWN_UPSTREAM_ANOMALIES` at ~19:45Z (SA serving corrupt values);
  ~25 min later SA re-served corrected values (SITM `h=472`→`179.1`,
  ELVN `l=2.31`→`50.045`) and stored bars healed on the natural
  re-serve. Census re-run showed 0 anomalies; entries removed.
- **Result:** PASS — anomaly lifetime ~25 min, zero intervention.
  Demonstrates both halves of the design: flag surfaces the anomaly,
  re-pull heals it.

### S5 — Regression sweep — AGENT

- **Confirms:** nothing else moved.
- **Evidence:** `npm run test:sds` — 145/145; `npx jest tests/functions`
  — 183/183; full jest — 24,616/24,616 (all run during review/QA;
  only script/doc edits since).
- **Result:** PASS.

### S6 — Post-deploy warn-log live fire — DEFERRED (runs at ship + natural SDS run)

- **Confirms:** the deployed ingest surfaces the next upstream anomaly
  same-day via warn-log — the incident's actual failure mode closed.
- **Steps (after `/proj ship` deploys):**
  1. Watch `sds_worker_bars_repaired` /
     `symbol_data_backfill_bars_repaired` in Logs Explorer after the
     next SDS run — any `flagged` entries with `d:h-flag@Nx`/`d:l-flag@Nx`
     are live upstream anomalies.
  2. If a new catastrophic anomaly appears, add it to
     `KNOWN_UPSTREAM_ANOMALIES` and report to SA (see guide lifecycle).
- **Result:** DEFERRED — deploy happens at `/proj ship`; today's
  SITM/ELVN bars propagated silently because the guard isn't deployed
  yet — direct evidence the flag channel is needed. Does not block the
  gate (same deferral pattern as #1955/#1965/#1998 S5).

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. Ingest guard + verify tooling
only; all consumers read unchanged `symbol-data` fields.

## Findings

- None blocking. Open items already recorded on the QA issue:
  `symbol-fetch.ts` (rs-cache path) has no wick flag (candidate
  follow-up); SA incident class recurred live today (SITM/ELVN) —
  recommend SA report (folds into undrafted `SA-REQUEST` doc).

## Traceability

| Requirement (issue #1938) | Scenario |
|---|---|
| Upstream `h` fix live; incident-window bars heal | S2 (census clean; implement-time probe: 10 incident symbols ≤4.5% wicks) |
| Defensive ingest guard ("reject or clamp" → flag-not-clip, deviation documented) | S1, S2 |
| Flag residual corruption beyond fetch window | S2, S3 (all-shard census + upstream classification) |
| Review-added: date-prefixed entries, structural/flagged split | S1 (spec asserts both) |
| Review-added: dup-detection all-pairs, readErrors FAIL | S2 |
| Heal-on-repull end-to-end | S4 (live observation) |

## Regression / smoke

- [x] jest full suite — 24,616 green (S5).
- [x] `test:sds` — 145/145 incl. wick-sanity describe (S1).
- [x] Census script offline + live legs — 8/8 (S2).
- [ ] Post-deploy warn-log live fire — S6 (deferred to natural run).

## Verdict

**PASS** — all executable legs green; the only deferred evidence (S6) is
the post-deploy live-fire check, which cannot exist before `/proj ship`.
The live SITM/ELVN anomaly cycle provided same-day proof of both the
detection gap (stored silently — guard not yet deployed) and the heal
mechanism (~25 min upstream-correct + re-pull).

## Results log

| Date | Task | Runner | Result |
|---|---|---|---|
| 2026-12-17 | #1938 | devin (sess-20261217-1938) | S1–S5 PASS; S6 deferred to post-deploy natural run |
