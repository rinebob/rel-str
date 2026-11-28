**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** IV Metrics Consumer  
**Thread Slug:** iv-metrics-consumer  
**Issue:** #1746  
**Thread Parent:** #1738  
**Topic Parent:** #1737  
**Task:** #1749  
**Domain:** IMP-VOL  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# Code Review — #1749 BE-IMPL: getIvMetrics + getIvRank callables

## Diff under review

- `functions/src/iv-metrics.callables.ts` (NEW) — deps-injected
  `handleGetIvMetrics` / `handleGetIvRank` + `onCall` exports
  (`us-central1`, `ST_ALLOWED_ORIGINS`); validation → `invalid-argument`
  before any proxy call; `PartnerHttpError` →
  `partnerHttpErrorToCallableCode`; `IV_METRIC_FIELDS` whitelist derived
  from `IV_RANK_WINDOWS`
- `functions/src/iv-metrics-proxy.ts` — `RANK_SORT_FIELDS` +
  `RANK_DIRECTIONS` now exported so the callables share the proxy's
  single derivations
- `tests/functions/iv-metrics-callables.test.ts` (NEW) — `node:test`
  spec, deps-injected fakes (47 tests after remediation)
- `functions/src/index.ts` — `getIvMetrics` / `getIvRank` export line
- `functions/package.json` — `test:iv-metrics` extended to both spec
  files (the follow-up flagged forward from #1748's review)

Three axes ran in parallel (Standards / Spec / Thermo-nuclear), each
reading the diff plus prior art (`options-contract.callables.ts`,
`signal-review` callables, `partner-infrastructure.ts`, the proxy spec),
the SHARED contract, the IMPL/TEST docs, and the task AC.

## Findings by severity

### Critical — none

### Major — none

### Minor — remediated in-gate

1. **Loose input shapes slipped through validation** — `request.data`
   typed `unknown` but only `?? {}`-normalized: `req([])` passed
   `typeof === 'object'` and hit property lookups on an array
   (prototype-collision class of bug); non-string `symbol`/`sort`/`dir`
   coerced silently (`sort: ['ivRank360']` reached the whitelist check
   as an object). Fixed: `Array.isArray(data)` shape check up front,
   strict `typeof === 'string'` + ticker shape on `symbol`,
   `typeof === 'string'` on `sort`/`dir`.
2. **Dead `data === null` branch** — unreachable after `?? {}` (null
   already normalized). Removed.
3. **Triplicated validation constants** — `RANK_DIRECTIONS` was
   re-derived in the callables file while the proxy had its own copy.
   Fixed: both now exported from `iv-metrics-proxy.ts`; callables import
   the shared derivations (same pattern as `RANK_SORT_FIELDS`).
4. **Catch-path logged nothing** — proxy → callable errors surfaced to
   the client but left no `{fn}_error` log, unlike siblings. Fixed:
   `logger.error` in the catch before rethrow/remap.
5. **`onCall` wrappers unguarded** — a non-`HttpsError` thrown outside
   the handler (framework seam) would surface as an opaque crash.
   Fixed: defensive outer `.catch` remapping unknown errors to
   `internal` (signal-review convention).

### Minor — deferred (inherited sibling conventions, flagged not fixed)

- **M-1 upstream error body + IAM internals leak to the FE** —
  `e.message` passthrough forwards SA's response body and token-mint
  failure internals verbatim to the client. Same convention as
  `options-contract.callables.ts`; diverging in-gate would create
  asymmetric error contracts between sibling callables. Flagged for a
  cross-cutting follow-up.
- **M-2 token-generation failures logged nowhere** — a
  `generateIdTokenWithEmail` throw inside the proxy surfaces as
  `internal` with no server-side log at the mint site. Infra-level gap
  predating this task.
- **M-3 upstream 401/403 → `invalid-argument`** — `PartnerHttpError`
  with auth-failure status maps to `invalid-argument`, which misleads
  FE retry logic. Inherited mapping table shared by all callables.
- **M-4 no auth / App Check on the callables** — consistent with the
  `options-contract` precedent (IAM at the function level is the gate);
  noted, not diverged.

### Nit — remediated in-gate

6. Spec pins added for every new reject path (+11 tests): `metrics:
   null`, `metrics` nested array, `data` as array (both handlers),
   non-string `sort`/`dir`, `data` as scalar, a dep-thrown `HttpsError`
   passing through the mapper untouched.

### Nit — residual (documented, not blocking)

- `minN` bound `<= 1e21` is a sanity guard, not a contract value —
  SA-side range is unverified until the `--live` leg (#1750).
- Standards MINOR: error-message text shape drifts slightly from
  `options-contract.callables.ts` — but the IMPL doc prescribes this
  wording verbatim; recorded as prescribed drift, not a defect.

## Spec-axis flag adjudication

- **F-1** — the callable rejects unknown `metrics` members locally
  while the TEST doc's leniency pin ("unknown names → SA's 400")
  describes the **proxy** layer. The task AC explicitly requires
  "`metrics` whitelist members → `invalid-argument`". Adjudicated:
  callable strictness is **spec-correct**; the proxy stays lenient by
  design (SA is the authority at that seam). No change.

## Test results

- `npm run test:iv-metrics` — **73/73 green** (26 proxy + 47 callables;
  36 initial + 11 added in-gate).
- `npx tsc --noEmit -p tests/tsconfig.json` — **0 errors** on the task
  file.
- `cd functions && npx tsc --noEmit` — clean.
- Full jest suite — same ~9 foreign-session red suites as #1748's
  review (zoneMarkerSets refactor etc.). Zero touch the diff; these
  node:test specs are jest-orthogonal. Recorded, not blocking.

## Pass protocol

```text
First pass complete — 3 axes: Standards PASS (1 minor, 6 nits), Spec
  PASS-with-flag (F-1 adjudicated spec-correct per task AC),
  Thermo-nuclear SHIP (4 minors deferred as inherited conventions,
  nits remediated in-gate)
Second pass complete — remediations verified against the diff; union
  coverage: all ACs met, every reject path pinned including the new
  shape checks, both error-mapping paths pinned per handler, dep-thrown
  HttpsError passthrough pinned
Convergence: PASS — no remaining critical/major findings
```

## Verdict

**PASS** — all actionable findings remediated in-gate (shape checks,
strict types, shared constants, logging parity, wrapper guard, +11 spec
pins); the four deferred minors are inherited sibling conventions
flagged for cross-cutting follow-up rather than diverged in-gate; the
one spec flag adjudicated in the implementation's favor per the task AC.
