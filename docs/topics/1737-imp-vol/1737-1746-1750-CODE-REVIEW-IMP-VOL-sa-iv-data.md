**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** IV Metrics Consumer  
**Thread Slug:** iv-metrics-consumer  
**Issue:** #1746  
**Thread Parent:** #1738  
**Topic Parent:** #1737  
**Task:** #1750  
**Domain:** IMP-VOL  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Code Review — #1750 BE-IMPL: iv-metrics verify script (dry + --live)

## Diff under review

- `scripts/verify/iv-metrics-1737.ts` (NEW, ~370 lines after remediation)
  — dry: stubbed deps through the real `handleGetIvMetrics`/`handleGetIvRank`
  seam + direct `callPartnerIvMetrics`/`callPartnerIvRank` reject checks;
  `--live`: handlers wired to the real proxy callers (OIDC → SA), raw-error
  capture for allowlist detection
- `scripts/verify/iv-metrics-1737.md` (NEW) — usage/pass/fail guide
- `scripts/verify/run-all.ts` — dry-leg entry (`needsAccount:false`, no
  `needsAdc` — offline CI keeps the seam coverage; `--live` documented
  as manual)
- `scripts/verify/README.md` — table row

Three axes ran in parallel (Standards / Spec / Thermo-nuclear), each
reading the diff plus prior art (`options-contract-availability-1336.ts`
+ `.md`), the callables/proxy implementations, the SHARED contract, the
IMPL §4 spec, and the task AC.

## Findings by severity

### Critical — none

### Major — remediated in-gate

1. **Allowlist-403 detection was dead code** (Spec F-1 + Thermo MAJOR-1)
   — `isAllowlistGap` tested `e instanceof PartnerHttpError`, but both
   handlers route dep errors through `mapPartnerError` → `HttpsError`
   before the script's catch sees them. A live 403 would map to
   `invalid-argument` and print under the generic branch — AC4's
   distinguishing report could never fire. Fixed: `liveDeps` wraps each
   real proxy caller and stashes the raw error in `rawErr` before
   rethrow; `isAllowlistGap(rawErr)` now sees the true
   `PartnerHttpError` status (401/403 → "upstream allowlist/onboarding
   gap — SA-side, not a code defect").
2. **Param forwarding entirely unverified; a vacuous fixture
   assertion** (Standards MINOR-1 + Spec F-3 + Thermo MAJOR-2) —
   `stubDeps` discarded `params`, so `'symbol normalized to upper-case'`
   compared the fixture to itself, and the handler's forwarding contract
   (symbol uppercase, dates, whitelist, sort/dir/minN → `IvRankRequest`)
   had zero coverage — a swapped/dropped param passed all checks. Fixed:
   deps now capture params and call counts per endpoint; happy path
   asserts `symbol:'qqq'` arrives as `'QQQ'` (real normalization proof),
   `from`/`to`/`metrics` and `sort`/`dir`/`minN` forward verbatim, and
   exactly one dep call per handler.

### Minor — remediated in-gate

3. **IMPL §4 dry-list seam drift** (Spec F-6) — the doc specifies
   `PartnerHttpError` 400-before-fetch checks at the proxy seam; the
   script only covered the handler seam. Fixed: 7 proxy-level reject
   checks calling the real `callPartnerIvMetrics`/`callPartnerIvRank`
   (validation throws before any fetch/OIDC — genuinely offline).
4. **Vacuous absent-key check** (Spec F-2 + Thermo MINOR-3) —
   `undefined === !hasOwn` is tautologically true for JSON-parsed
   objects and can't detect a synthesized `0`. Fixed: renamed honestly
   and made fail-capable — every present `ivRank*`/`ivPct*`/`ivN*` key
   must be a finite number (catches null/string/NaN synthesis).
5. **`ivRank*` presence never asserted** (Spec F-5 + Thermo MINOR-4/5) —
   the "field family" check only tested `ivN30`/`ivN360`, and the
   desc-sort check silently skipped `undefined` pairs — vacuous if SA
   stopped emitting `ivRank360`. Fixed: `ivN30`/`ivN360` on every row +
   `ivRank360` present on at least one ranked row.
6. **First-row-only live assertions** (Spec F-4) — `date`/`iv30`
   presence checked `rows[0]` only. Fixed: `.every` across all rows.
7. **TICKER_RE branch untested** (Thermo MINOR-7) — nothing exercised
   the ticker-shape guard. Fixed: `'BAD SYMBOL!'` reject case added.
8. **Empty-rows `Math.min` → Infinity detail + vacuous `every`**
   (Thermo MINOR-8) — fixed: live rank checks now gated on
   `rows.length > 0` (the rows-returned check still fails loudly).
9. **Order-sensitive metrics-echo compare** (Thermo NIT) — a benign SA
   reorder would false-fail. Fixed: both arrays sorted before compare.
10. **Unhandled happy-path throw gave no FAIL line** (Thermo NIT) —
    fixed: happy-path section wrapped; a throw now emits a FAIL check
    with the error, not a bare rejection.

### Adjudicated / residual (documented, not blocking)

- **File name `iv-metrics-1737` uses the Topic #, not task #** —
  directory precedent is task-numbering, but the task body prescribes
  `scripts/verify/iv-metrics-1737.ts` verbatim; deliberate
  topic-numbering for a surface spanning tasks #1748–#1750.
- **"Absent keys not 0" semantics** — a real 0 rank can't be
  distinguished from a synthesized one by any check; the finite-number
  assertion is the strongest honest formulation. Recorded.
- **run-all registers dry-only** — `needsAdc:false` keeps the seam
  coverage on offline CI; `--live` is deliberately manual (documented
  in the .md + README + run-all comment). Trade-off vs `needsAdc:true`
  (more live coverage in credentialed envs) noted; current choice
  guarantees the offline path always runs.
- Error-mapping leg exercises `getIvRank` only — `mapPartnerError` is
  shared; the callables spec pins the same table on `getIvMetrics`.
  Comment added in-file.

## Test results

- `npx tsx scripts/verify/iv-metrics-1737.ts` — **37/37 dry green**
  (was 27 before remediation: +5 forwarding/count, +1 ticker, +7 proxy
  seam, −2 vacuous replaced).
- `npx tsx scripts/verify/iv-metrics-1737.ts --live` — **50/50 green,
  real OIDC + SA** (metrics 32 rows QQQ ~90d, rank 130 rows; allowlist
  + function-URL audience confirmed working on 2026-11-28).
- `npm run test:iv-metrics` — **73/73** (regression relay on the task's
  dependencies).
- `cd functions && npx tsc --noEmit` — clean (script is outside the
  functions tsconfig by design; executed via tsx).

## Pass protocol

```text
First pass complete — 3 axes: Standards PASS (2 minor, 2 nits), Spec
  (1 HIGH dead-code allowlist check, 2 MEDIUM vacuity gaps, 3 LOW
  coverage gaps, AC4 UNMET), Thermo-nuclear FIX-FIRST (2 majors: dead
  isAllowlistGap + unverified param forwarding; 7 minors)
Second pass complete — remediations verified against the diff: both
  majors fixed (rawErr capture; param-capture asserts incl. real
  'qqq'→'QQQ' normalization proof), IMPL §4 proxy seam added, all
  vacuous checks made fail-capable or honestly renamed, live leg
  re-verified green 50/50
Convergence: PASS — no remaining critical/major findings
```

## Verdict

**PASS** — the two majors (unreachable allowlist detection, unverified
param forwarding) plus every actionable minor were remediated in-gate
and re-verified live (50/50 incl. real SA calls); residual items are
recorded adjudications, not defects.
