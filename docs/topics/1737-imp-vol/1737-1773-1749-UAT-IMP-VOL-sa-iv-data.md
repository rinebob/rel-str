**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** IV Metrics Consumer  
**Thread Slug:** iv-metrics-consumer  
**Issue:** #1773  
**Thread Parent:** #1738  
**Topic Parent:** #1737  
**Task:** #1749  
**Domain:** IMP-VOL  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — BE-IMPL: `getIvMetrics` + `getIvRank` callables (#1749)

## Scope

HTTPS-callable wrappers exposing the two SA IV endpoints to the FE:

- `functions/src/iv-metrics.callables.ts` — deps-injected
  `handleGetIvMetrics` / `handleGetIvRank` + `onCall` exports
  (`us-central1`, `ST_ALLOWED_ORIGINS`). Validation →
  `invalid-argument` **before any proxy call**; `PartnerHttpError` →
  `partnerHttpErrorToCallableCode`; `IV_METRIC_FIELDS` whitelist derived
  from `IV_RANK_WINDOWS`.
- `functions/src/iv-metrics-proxy.ts` — `RANK_SORT_FIELDS` /
  `RANK_DIRECTIONS` exported (single shared derivation).
- `functions/src/index.ts` — `getIvMetrics` / `getIvRank` export line.
- `tests/functions/iv-metrics-callables.test.ts` — 47 `node:test` specs;
  `test:iv-metrics` extended to run both spec files.

Task acceptance criteria:
1. `getIvMetrics` rejects blank/missing symbol, non-string symbol, bad or
   impossible dates, inverted range, >10y span, non-array `metrics`,
   unknown `metrics` members, non-object `data` — `invalid-argument`
   with zero proxy calls.
2. `getIvRank` rejects non-whitelist `sort` (incl. wrong-window
   `ivRank90`), non-string `sort`/`dir`, bad `dir`, negative/non-integer/
   non-number `minN` — `{}` forwards to SA defaults; `minN: 0` honored.
3. `PartnerHttpError` → `partnerHttpErrorToCallableCode`:
   `OPTIONS_NOT_ENABLED` → `failed-precondition`, 404 → `not-found`,
   429 → `resource-exhausted`, 5xx → `unavailable`, 400 →
   `invalid-argument`, generic → `internal`; dep-thrown `HttpsError`
   passes through untouched.
4. Both callables exported from `index.ts` as `getIvMetrics`/`getIvRank`.

## Prerequisites

- Repo root `C:\aa\projects\rel-str`, branch `prod`, Node toolchain
  installed.
- No credentials, services, or browser needed — every scenario is a
  command-line check. **No live SA call is possible in this task by
  design** — the `--live` leg (real OIDC round-trip, deployed callable
  round-trip, upstream allowlist) is task #1750's verify script.
- Working tree contains other sessions' uncommitted work; see S2 note.

## Getting to the feature

No route or UI surface — the "feature" is two `onCall` HTTPS functions
registered in `functions/src/index.ts`. Exercise them via the commands
in each scenario; the deps-injected `handle*` functions run directly
under `tsx` without an emulator.

## Automated evidence (executed this session)

| # | Scenario | Command | Expected | Result |
|---|---|---|---|---|
| S1 | Spec suite | `cd functions && npm run test:iv-metrics` | all green | **PASS** — 73/73 (26 proxy + 47 callables) |
| S2 | Tests typecheck (task file) | `npx tsc -p tests/tsconfig.json` | 0 errors in `iv-metrics-callables.test.ts` | **PASS** — 0 errors on the task file |
| S3 | Functions typecheck | `cd functions && npx tsc --noEmit` | clean | **PASS** |
| S4 | Handler runtime probe | temp `functions/qa-1749-probe.ts` calling `handleGetIvMetrics`/`handleGetIvRank` with fake deps | happy path returns proxy payload; `symbol:''` → `invalid-argument` with `deps.calls === 0`; `PartnerHttpError(429)` → `resource-exhausted` | **PASS** — all three probe assertions observed, file deleted after |
| S5 | Registration check | `grep` `index.ts` for both export names | `getIvMetrics` + `getIvRank` exported | **PASS** |
| S6 | Scope check | `git status` filtered to task paths | only the 5 task paths | **PASS** — callables.ts, proxy.ts, callables spec, index.ts, package.json |

### S2 note — whole-gate redness is foreign

`tsc -p tests/tsconfig.json` is red gate-wide (~19 files, the same
`Clearable<>`/`FieldValue`/`OHLCV`/`OptionLeg` foreign refactors as
#1748's QA). `iv-metrics-callables.test.ts` contributes **zero** errors.

### S4 probe (verbatim)

```ts
import { handleGetIvMetrics, handleGetIvRank } from './src/iv-metrics.callables';
import { PartnerHttpError } from './src/partner-infrastructure';

let calls = 0;
const deps = {
  callIvMetrics: async (p: any) => { calls++; return { ok: true, symbol: p.symbol }; },
  callIvRank: async () => { calls++; return { ok: true, rows: [] }; },
};

// happy path — returns proxy payload
console.log(await handleGetIvMetrics({ data: { symbol: 'aapl', from: '2026-10-01', to: '2026-10-31' } }, deps));

// invalid input — invalid-argument, zero proxy calls
calls = 0;
try { await handleGetIvMetrics({ data: { symbol: '' } }, deps); }
catch (e: any) { console.log('code:', e.code, 'calls:', calls); }

// PartnerHttpError → callable code
try { await handleGetIvRank({ data: {} }, {
  callIvMetrics: deps.callIvMetrics,
  callIvRank: async () => { throw new PartnerHttpError('rate limited', 429); },
}); } catch (e: any) { console.log('mapped:', e.code); }
```

Observed: `{ ok: true, symbol: 'AAPL' }` · `code: invalid-argument calls: 0`
· `mapped: resource-exhausted`.

## Deferred minors (reviewed from the code-review doc, not re-tested)

- **M-1** upstream error body / `e.message` passthrough to the FE —
  matches `options-contract.callables.ts` convention verbatim.
- **M-2** token-generation failures logged nowhere — infra-level gap
  predating this task.
- **M-3** upstream 401/403 → `invalid-argument` — inherited mapping
  table shared by all callables.
- **M-4** no auth/App Check — `options-contract` precedent (function-IAM
  is the gate).
- `minN <= 1e21` sanity bound — SA-side range unverified until #1750's
  live leg.
- `metrics: null` rejected at the callable while the proxy tolerates it —
  deliberate per task AC (callable is stricter than the proxy by design).

## Refinement pass

N/A — BE callable wrappers with no UI surface, no user-visible state,
and no product decision to sharpen. FE consumer arrives in a later
thread task.

## Traceability

| AC | Evidence |
|---|---|
| 1 — getIvMetrics validation → invalid-argument, zero proxy calls | S1 (12 reject-case specs pin `deps.calls === 0`), S4 |
| 2 — getIvRank validation; `{}` defaults; `minN: 0` | S1 (10 reject-case + happy-path specs), S4 |
| 3 — partnerHttpErrorToCallableCode mapping | S1 (5 mapping pins per handler + internal + HttpsError passthrough), S4 |
| 4 — index.ts exports | S5 |

## Regression / smoke

- [x] Proxy suite still green under the extended `test:iv-metrics`
  (26/26 — the #1748 follow-up is landed, both spec files run).
- [x] `functions tsc` clean — the shared `RANK_SORT_FIELDS`/`RANK_DIRECTIONS`
  exports didn't disturb the proxy's own derivation.
- [x] `index.ts` still compiles despite foreign-session hunks cohabiting
  the file (S3).

## Verdict

**PASS** — all six scenarios green; ACs 1–4 evidenced by S1 (73/73) +
S3/S4 (typecheck + runtime probe) + S5 (registration).

## Results log

- 2026-11-28 — All scenarios executed this session; results inline
  above. Verdict **PASS**.
