**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #2066  
**Topic Parent:** #1937  
**Task:** #1955  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-21  
**Last Updated:** 2026-12-22

# UAT — #1955 wrong-basis/corrupt W/M bars in symbol-data

Backend data repair + audit instrumentation — no UI surface of its own.
Acceptance is by the committed census script returning zero findings on
prod, spot-check continuity of healed canonicals, and the repair runbook
being reproducible. One user-facing side check: monthly charts on healed
symbols render without basis steps (S5 — user eyeball on the live app).

## Scope

- Census audit `data-pipeline-1955-wm-basis-audit.ts` — committed verify
  script (self-test + prod census + repair-symbol file), registered in
  `run-all.ts`.
- Repair of 141 flagged symbols via `symbolDataSyncAdminHttp
  forceFullFetch` (existing machinery, date-range D/W/M pulls).
- Surgical remediation of residuals: 53 absurd/sentinel bars deleted,
  ~1,100 bars rescaled onto the daily basis (incl. two re-passes after
  SA republish events), BK stale June monthly bar fixed.
- Known residual: SA still serves wrong basis for APLS, BK, CSM, DISK,
  DAWN, LQDA, SITM — any SA republish re-imports it (observed twice on
  2026-12-21, ~18:30Z and ~20:33Z). List posted on #1955 for the SA reply.

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, `functions/node_modules` installed.
- ADC: user's Google account with prod `rel-str` access —
  `gcloud auth application-default login` already configured.
- `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs`
  (broken-IPv6 gateway workaround — already user-level persistent).
- `ALLOW_PROD_WRITES=1` only for the remediation scripts, never for
  read-only legs.
- App already running for S5 — dev server assumed up; do not restart it.

## Getting to the feature

No UI entry point — the feature is data correctness in `symbol-data`
plus the standing audit. Command-line legs:

```text
cd functions
npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts
```

S5 is the only visual leg: open the app, search a healed symbol (e.g.
`XLK`), open its chart, switch to the monthly timeframe.

## Automated evidence

- `functions/scripts/verify/data-pipeline-1955-wm-basis-audit.ts` —
  leg 1 self-test (12 checks, FAIL-loud), leg 2 prod census
  (942 symbols, 40-concurrency, ~13 min), leg 3 emits
  `scripts/output/1955-repair-symbols.txt` + `1955-basis-audit.json`.
- Registered in `functions/scripts/verify/run-all.ts` between the 1941
  and 1965 entries; companion doc `data-pipeline-1955-wm-basis-audit.md`.
- `npm run test:sds` — 145/145 green during review (no src changes in
  this task; tests confirm the suite is unaffected).

## Scenarios

### S1 — Audit self-test green — AGENT

- **Confirms:** the audit predicates (basis, sentinel, invariant,
  magnitude, stale-suspect, split-ratio) behave on known fixtures.
- **Steps:** `cd functions && npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts` —
  leg 1 runs offline before the live census.
- **Expected:** 12 PASS / 0 FAIL in leg 1.
- **Result:** PASS — 12/12 on every run today (2026-12-21), including the
  final post-remediation census.

### S2 — Prod census zero corruption findings — AGENT

- **Confirms:** no stored W/M bar diverges from the daily-aggregated
  basis, carries sentinel/absurd values, or violates structural
  invariants — the task's core acceptance criterion.
- **Steps:** same command; leg 2 scans all 942 `symbol-data` docs.
- **Expected:** `flagged with corruption findings: 0`; sentinel,
  magnitude, and invariant counts all zero.
- **Result:** PASS — final census 2026-12-21 ~21:0xZ: 0 flagged,
  152 report-only split-ratio (probable real splits), 13,874
  unverifiable bars (pre-2019-12, no daily coverage — documented blind
  spot), 17 PASS / 0 FAIL.

### S3 — Healed canonicals match daily basis — AGENT

- **Confirms:** the reported defect symbols (XLK, AMZN, ZVRA, CSM, DD,
  TRT, DAVE, RTX) now store W/M closes identical to daily-aggregated
  truth (ratio 1.000), and adjacent-month continuity shows no basis
  steps beyond real market moves.
- **Steps:** read `symbol-data/{sym}/monthly/all` + `daily/*`; compare
  each month's stored close vs last daily close in that month.
- **Expected:** worst basis ratio = 1.000 on every healed canonical.
- **Result:** PASS — XLK/XLE/XLU/XLY/AMZN/AAPL/WMT/NOW/DD/TRT/DAVE/RTX
  all worstBasisRatio=1.000 (post-rescale). CSM/SITM/APLS/LQDA/DISK/BK
  re-corrupted by SA's second republish, re-rescaled, and re-verified
  clean in the S2 census.

### S4 — Audit registered and reproducible — AGENT

- **Confirms:** the instrument is standing — listed in `run-all.ts` and
  README, emits the repair file that feeds `run-backfill-batches.ts`.
- **Steps:** `rg "1955" functions/scripts/verify/run-all.ts functions/scripts/verify/README.md`
- **Expected:** registration line + README entry present.
- **Result:** PASS — registered during implementation; drove its own
  re-verification twice today (caught both SA republish re-corruptions
  within hours — live-fire validation of the instrument).

### S5 — Monthly chart continuity (visual) — USER

- **Confirms:** the defect's user-visible symptom is gone — monthly
  candles on a healed symbol render as a continuous series, no sudden
  2x/0.5x steps at period boundaries.
- **Steps:** open the running app → search `XLK` → open the chart →
  switch to monthly timeframe → scan 2019→present. Repeat for `CSM`
  (the 2.000x residual case) if you want the worst-case check.
- **Expected:** smooth monthly series; no flat-step discontinuities.
- **Result:** PASS — user-confirmed 2026-12-22. First check caught the
  pre-window seam (XLK ~2x step at 2018-11→12) — remediated same day;
  re-check confirms XLK monthly now smooth 1999→present.

### S6 — Republish watch — AGENT (standing)

- **Confirms:** re-corruption does not silently persist — the audit is
  re-run after any SA deploy/republish event.
- **Steps:** rerun the audit script; the repair file it emits is the
  re-rescale input.
- **Expected:** 0 flagged; if >0, the flagged list = exactly what SA
  still serves wrong (matches the residual list on #1955).
- **Result:** PASS as procedure — executed live today: two republish
  events detected and remediated within hours. Standing caveat: if SA
  republishes again before they fix their basis, the same 7 symbols
  re-corrupt — rerun the audit after any SA deploy.

## Manual UI/UX refinement pass

Only S5 — a one-symbol visual spot-check. No other user-facing surface:
the task changed data content and added a verify script; no component,
route, or visual asset was touched.

## Findings

- None outstanding. Tracked open item (not a defect in delivered work):
  SA still serves wrong basis for APLS/BK/CSM/DISK/DAWN/LQDA/SITM —
  upstream fix pending; residual list posted on #1955. Local data is
  currently correct; any future republish is caught by S6.

## Traceability

| Task acceptance criterion | Scenario |
|---|---|
| Audit instrument committed, catches wrong-basis/sentinel/invariant | S1, S4 |
| Stored W/M bars match daily-aggregated truth (141-symbol repair) | S2, S3 |
| Residual remediation (absurd deletes, rescale to daily basis) | S2, S3 |
| Repair reproducible via existing admin machinery | S4 + runbook on #1955 |
| Regression: audit stands as permanent guard | S6 |
| No user-facing regression on charts | S5 |

## Regression / smoke

- [x] `test:sds` 145/145 — no src changes, suite unaffected
- [x] Neighbor audits unaffected — 1938 wick-sanity and 1998
  overview-freshness scripts untouched; `run-all.ts` registration is
  additive
- [x] Ingest guards unchanged — repair used deployed normalize/write
  paths only; no code deploy performed
- [x] Daily shards re-pulled from canonical source during repair —
  no divergence introduced (census basis check compares against them)

## Verdict

**PASS** — all scenarios green: S1–S4 + S6 agent-verified, S5
user-confirmed after the pre-window remediation. Open upstream item:
the 7-symbol SA basis residual (re-corrupts on each SA republish until
SA fixes server-side — treadmill documented, audit is the watcher).

## Results log

- 2026-12-21 — First QA pass: S1–S4 PASS, S6 procedure validated live
  (two SA republish events at ~18:30Z and ~20:33Z re-corrupted the 7
  upstream-wrong symbols; audit caught both; 138 + 1 bars re-rescaled).
  S5 pending user confirmation.
