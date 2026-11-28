**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** IV Metrics Consumer  
**Thread Slug:** iv-metrics-consumer  
**Issue:** #1766  
**Thread Parent:** #1738  
**Topic Parent:** #1737  
**Task:** #1748  
**Domain:** IMP-VOL  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# UAT — BE-IMPL: `callPartnerIvMetrics` + `callPartnerIvRank` proxy callers (#1748)

## Scope

Typed backend callers for the two new SA IV endpoints, plus their
registration in the shared partner transport hub:

- `functions/src/iv-metrics-proxy.ts` — `callPartnerIvMetrics` (GET
  `{IV_METRICS_URL}/partnerIvMetricsV2?symbol&from&to&metrics=csv`) and
  `callPartnerIvRank` (GET `{IV_RANK_URL}/partnerIvRankV2`, optional
  `sort`/`dir`/`minN` forwarded only when supplied). Both mint a Google
  OIDC token against the endpoint audience, retry via `fetchWithRetry`,
  throw `PartnerHttpError` with `extractPartnerCode` on non-2xx, and
  return the partner JSON verbatim.
- `functions/src/types/partner.ts` — `PartnerEndpointPath` +=
  `IV_METRICS_V2`/`IV_RANK_V2`; re-export of the `@iv-metrics/contracts`
  types (hub convention).
- `tests/functions/iv-metrics-proxy.test.ts` — 26 fetch-mocked
  `node:test` specs; `test:iv-metrics` script in `functions/package.json`.

Task acceptance criteria:
1. `PartnerEndpointPath` gains `partnerIvMetricsV2` and `partnerIvRankV2`
   entries usable by the partner transport.
2. `callPartnerIvMetrics` builds the URL with `symbol`, `from`, `to`, and
   optional `metrics` (array → single CSV param); absent params omitted.
3. `callPartnerIvRank` builds a bare URL with no args; `sort`/`dir`/`minN`
   forwarded only when supplied; `minN: 0` honored.
4. Invalid inputs are rejected with a `PartnerHttpError(400)` **before
   any fetch** (blank symbol, bad date shape, inverted range, >10y span,
   non-whitelist sort, bad dir, negative/non-integer `minN`,
   impossible/rollover dates).
5. Non-2xx propagates `PartnerHttpError` with status + extracted
   `partnerCode`; transient 5xx goes through `fetchWithRetry`.

## Prerequisites

- Repo root `C:\aa\projects\rel-str`, branch `prod`, Node toolchain
  installed.
- No credentials, services, or browser needed — every scenario is a
  command-line compile/test check. **No live SA call is possible in this
  task by design** — the `--live` leg (real OIDC round-trip, audience
  assumption, upstream allowlist) is task #1750's verify script.
- Working tree contains other sessions' uncommitted work; see S2 note.

## Getting to the feature

No route or UI surface — the "feature" is a functions transport module
nothing calls yet (#1749 adds the `onCall` wrappers). Exercise it with
the commands in each scenario.

## Automated evidence (executed this session)

| # | Scenario | Command | Expected | Result |
|---|---|---|---|---|
| S1 | Spec suite | `cd functions && npm run test:iv-metrics` | all green | **PASS** — 26/26 |
| S2 | Tests typecheck (task file) | `npx tsc -p tests/tsconfig.json` | 0 errors in `iv-metrics-proxy.test.ts` | **PASS** — 0 errors on the task file |
| S3 | Functions typecheck | `cd functions && npx tsc --noEmit` | clean | **PASS** |
| S4 | Consumer compile probe | temp `functions/src/qa-1748-consumer-check.ts` importing both callers + `IvMetricsRequest`/`IvRankRequest`/response types via `@iv-metrics/contracts` + `PartnerEndpointPath.IV_*_V2`, compiled via functions tsconfig | compiles | **PASS** — clean, file deleted after |
| S5 | Scope check | `git status` filtered to task paths | only the 5 task paths | **PASS** — proxy, partner.ts, spec, package.json, review doc |

### S2 note — whole-gate redness is foreign

`tsc -p tests/tsconfig.json` is red gate-wide (~19 files), but every error
sits in foreign in-flight test files (`paper-trading/*`,
`options-replay/*`, `rh-agent-mcp-*`, `indicator-marker-path-ibs-1728`,
`options-contract-availability`, `signal-date-writer`, …) — the
`Clearable<>`/`FieldValue`/`OHLCV`/`OptionLeg` refactors other sessions
are mid-flight on. `iv-metrics-proxy.test.ts` contributes **zero**
errors; the two it originally had were fixed in the review gate.

### AC-to-test mapping (S1 detail)

- URL/params: symbol uppercased; `metrics` array → `metrics=a,b,c`;
  absent `metrics`/`sort`/`dir`/`minN` omitted; `minN: 0` serialized.
- Validation-before-fetch: every invalid input leaves `fetchCalls.length
  === 0` and throws `PartnerHttpError` with `status === 400`.
- Error propagation: `NOT_FOUND`, `OPTIONS_NOT_ENABLED`,
  `RESPONSE_TOO_LARGE` partner codes extracted; non-JSON 503 body kept as
  `errorText`; `callPartnerIvRank` non-2xx pin added in review.
- Retry: 503 → `fetchWithRetry` drives 3 fetch attempts.

## Deferred notes (recorded at review, not re-tested here)

- **Audience default** = the function URL itself (SA convention). If the
  #1750 `--live` leg returns 403 aud-mismatch, the fix is
  `PARTNER_IV_*_AUDIENCE` env override or switching the default to
  `PARTNER_AUDIENCE`.
- **`sort` whitelist** is derived from `IV_RANK_WINDOWS` (all 12 fields:
  `ivRank`, `ivPct`, `ivN{W}` × 4 windows) — contract and SA doc agree.
- **Upstream allowlist** (which functions may call these endpoints) is
  confirmed during #1750's live leg, not here.

## Refinement pass

N/A — BE transport module with no UI surface, no user-visible state, and
no product decision to sharpen. Nothing to refine.

## Result

**PASS** — all five scenarios green; ACs 1–5 evidenced by S1 (26/26) +
S3/S4 (typecheck + consumer compile). QA issue #1766 → closed/resolved.
