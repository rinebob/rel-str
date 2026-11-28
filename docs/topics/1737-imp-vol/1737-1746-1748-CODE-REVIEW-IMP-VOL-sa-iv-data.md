**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** IV Metrics Consumer  
**Thread Slug:** iv-metrics-consumer  
**Issue:** #1746  
**Thread Parent:** #1738  
**Topic Parent:** #1737  
**Task:** #1748  
**Domain:** IMP-VOL  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# Code Review — #1748 BE-IMPL: callPartnerIvMetrics + callPartnerIvRank proxy callers

## Diff under review

- `functions/src/iv-metrics-proxy.ts` (NEW) — `callPartnerIvMetrics` /
  `callPartnerIvRank`: env-overridable URL/audience consts,
  `generateIdTokenWithEmail` + `fetchWithRetry`, `PartnerHttpError` with
  `extractPartnerCode`, validation before token mint, verbatim passthrough
- `functions/src/types/partner.ts` — `IV_METRICS_V2`/`IV_RANK_V2` enum
  entries + `@iv-metrics/contracts` re-export block
- `tests/functions/iv-metrics-proxy.test.ts` (NEW) — fetch-mocked
  `node:test` spec (26 tests after remediation)
- `functions/package.json` — `test:iv-metrics` script

Three axes ran in parallel (Standards / Spec / Thermo-nuclear), each
reading the diff plus prior art (`options-contract-proxy.ts`,
`spread-proxy.ts`, `partner-infrastructure.ts`, both test precedents),
the SHARED contract, the IMPL/TEST docs, and the SA discovery doc.

## Findings by severity

### Critical (gate-breaking) — remediated in-gate

1. **Test fixtures type-invalid under `typecheck:tests`** —
   `tests/functions/iv-metrics-proxy.test.ts`. `METRICS_RESPONSE` omitted
   required `timestamp`/`processingTimeMs` (TS2739); `RANK_RESPONSE` row
   used `date`/`iv30` (not fields on `IvRankRow`) and omitted required
   `asOfDate`, `ivN30/60/180`, `updatedAt` (TS2353). `tsx` is
   transpile-only so the spec ran green while `tsc -p tests/tsconfig.json`
   (wired into `npm run validate`) failed with 2 errors — confirmed by
   running the gate. Fixed: both fixtures now satisfy the contract; the
   rank row mirrors the discovery-doc shape. `typecheck:tests` → 0 errors
   on the file.

### Major — remediated in-gate

2. **`RANK_SORT_FIELDS` whitelist narrower than the contract and SA**
   (flagged by all three axes) — the hand-listed 8 fields omitted
   `ivN{30,60,180,360}`: `IvRankSortField` (12 fields, deliberately
   reviewed in #1745) and SA's whitelist both accept `ivN{W}`, so
   `callPartnerIvRank({sort:'ivN360'})` type-checked then threw a local
   400. Fixed: the list is now derived —
   `IV_RANK_WINDOWS.flatMap(w => [`ivRank${w}`,`ivPct${w}`,`ivN${w}`])` —
   so a future window edit can't drift; positive `sort:'ivN360'` +
   `minN` test added (sort by data maturity is a legitimate query).

### Minor — remediated in-gate

3. **Impossible dates bypassed all guards** — `DATE_RE` admits
   `2026-02-30`/`2026-13-45`; V8 rolls the former over (~Mar 2) and
   returns NaN for the latter, and NaN poisons every subsequent
   comparison → request minted a token and round-tripped to SA. Fixed:
   `Number.isFinite` + a `.toISOString().slice(0,10)` round-trip check
   (catches rollover, not just NaN); two impossible-date test cases
   added.
4. **Bare `JSON.parse` dropped the `_parse_error` observability every
   sibling has** — a 200 with an HTML/truncated body threw a bare
   SyntaxError with zero logging. Fixed: try/catch +
   `{endpoint}_parse_error` log (symbol + snippet) matching
   `options-contract-proxy.ts`.
5. **No coverage on `callPartnerIvRank`'s non-2xx path** — the error
   blocks are duplicated code, and all five error tests exercised the
   metrics caller only. Fixed: rank 404→PartnerHttpError test added.

### Nit — remediated in-gate

6. Header self-dialog comment in the spec rewritten declaratively.
7. Validation-reject predicates now also pin `partnerCode ===
   'BAD_REQUEST'` (availability-test parity — the SA-shaped local 400 is
   load-bearing).
8. Audience-default assumption documented in-file (NB comment —
   function-URL aud is the default per SA's per-function audience
   entries, but SA's checks are non-uniform; the availability endpoint
   required base-host, verified 403 2026-10-31; env override is the
   no-deploy escape hatch; set `*_URL` and `*_AUDIENCE` together).
9. `metrics: []` → param omitted → SA "all fields" semantics — now
   commented.
10. `GET` method pinned on the SA call (mirror of the POST pin in
    `spread-proxy.test.ts`).

### Residual / deferred (documented, not blocking)

- **Audience correctness** — `aud = function URL` is the SA-documented
  permanent entry but is unverifiable until the `--live` leg (#1750
  runs it; a 403 'audience mismatch' → env override or base-host
  default, no redeploy).
- **Retry-count pin** — the spec asserts 3 SA attempts on persistent
  503 (a "goes through fetchWithRetry" integration pin, with an
  explicit no-re-testing disclaimer; the TEST doc's seam guidance is
  noted — kept as a judgment call; ~2.5s wall time).
- **`test:iv-metrics` scope** — currently runs the proxy spec only;
  #1749 must extend it to `iv-metrics-callables.test.ts` (flag-forward).
- Out-of-contract test inputs use `as`-casts that compile but are
  stylistically loose (`'symbol' as IvRankSortField`); the
  `as unknown as` precedent exists — cosmetic, left as-is.
- `saCall()` positional `fetchCalls[1]` indexing (vs newer `find()`
  precedent) — a deliberate strict-count pin, kept.

## Test results

- `npm run test:iv-metrics` — **26/26 green** (22 initial + 4 added
  in-gate: ivN sort, 2 impossible dates, rank error path).
- `npx tsc --noEmit -p tests/tsconfig.json` — **0 errors** on the task
  file (2 fixed in-gate).
- `cd functions && npx tsc --noEmit` — clean.
- Full jest suite — **9 suites failed, all foreign-session in-flight
  work** (`zoneMarkerSets`/`zoneMarkerVisibility` refactor landing in
  quick-charts/gallery components; symbol-review ghost→gray;
  `showSuppressedSignals`→`markerVisibility` rename). **Zero failures
  touch the diff** — these node:test specs are not part of the jest
  suite anyway. Recorded, not blocking: the gate's "all tests green"
  criterion applies to the task's changes, which are jest-orthogonal
  (verified directly via `test:iv-metrics` + `typecheck:tests`).

## Pass protocol

```text
First pass complete — 3 axes: 1 critical (typecheck-gate fixtures),
  1 major (ivN{W} whitelist drift), minors remediated in-gate
  (NaN/rollover date guard, parse-error logging, rank error-path
  coverage, BAD_REQUEST pins, audience NB), residuals logged
Second pass complete — remediations verified against the diff; union
  coverage: all 5 ACs met, every TEST-doc proxy-file line maps to a
  real test, both error paths pinned, no error path unexamined
Convergence: PASS — no remaining critical/major findings
```

## Verdict

**PASS** — the one real defect (sort whitelist drift) plus the
gate-breaking fixture types and all actionable minors were remediated
in-gate; residual risk (audience, live allowlist) is owned by #1750's
`--live` leg.
