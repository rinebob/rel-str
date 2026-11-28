**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** IV Metrics Consumer  
**Thread Slug:** iv-metrics-consumer  
**Issue:** #1775  
**Thread Parent:** #1738  
**Topic Parent:** #1737  
**Task:** #1750  
**Domain:** IMP-VOL  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — BE-IMPL: iv-metrics verify script (dry + --live) (#1750)

## Scope

The end-to-end verification harness for the SA IV surface — the durable
proof that the whole pipeline works:

- `scripts/verify/iv-metrics-1737.ts` — dry: handler seam
  (`handleGetIvMetrics`/`handleGetIvRank` with stubbed deps) + proxy seam
  (`callPartnerIvMetrics`/`callPartnerIvRank`, 400-before-fetch);
  `--live`: real OIDC + SA calls through the same handlers, raw-error
  capture for allowlist detection.
- `scripts/verify/iv-metrics-1737.md` — usage/pass/fail guide.
- `scripts/verify/run-all.ts` + `scripts/verify/README.md` — registrations.

Task acceptance criteria:
1. Dry mode runs offline and asserts contract shapes + handler
   validation behavior through real seams.
2. `--live` calls `getIvMetrics` for a liquid symbol and asserts `iv30`
   rows with expected field family.
3. `--live` calls `getIvRank` and asserts the screener table returns
   rows with `ivRank*`/`ivN*` fields.
4. A 403 from either live leg reports "upstream allowlist not granted"
   rather than a generic failure.
5. Registered in `scripts/verify/run-all.ts` and
   `scripts/verify/README.md`.

## Prerequisites

- Repo root `C:\aa\projects\rel-str`, branch `prod`, Node toolchain.
- Dry leg: no credentials, no network — fully offline.
- `--live`: ADC or `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` (the same
  credential path the deployed function uses; verified working on this
  machine 2026-11-28). `NODE_OPTIONS=--require
  C:\Users\bob\.config\node\ipv4-only.cjs` for broken-IPv6 networks.

## Getting to the feature

No route or UI surface — a CLI verify script. Run the commands in each
scenario from the repo root.

## Automated evidence (executed this session)

| # | Scenario | Command | Expected | Result |
|---|---|---|---|---|
| S1 | Dry leg | `npx tsx scripts/verify/iv-metrics-1737.ts` | all OK, exit 0 | **PASS** — 37/37 |
| S2 | Live leg | `npx tsx scripts/verify/iv-metrics-1737.ts --live` | all OK, exit 0 | **PASS** — 50/50 (dry + live; metrics 32 rows QQQ, rank 130 rows) |
| S3 | Regression relay | `cd functions && npm run test:iv-metrics` | all green | **PASS** — 73/73 |
| S4 | Registration | `grep` `run-all.ts` + `README.md` | dry entry + table row | **PASS** |
| S5 | Scope check | `git status` filtered to task paths | only the 4 task paths | **PASS** — script, .md, run-all, README |

### S1/S2 detail (what the checks prove)

- **Param forwarding** — request sends `symbol:'qqq'`; captured dep
  params show `'QQQ'` (real normalization proof, not a fixture
  self-compare) + `from`/`to`/`metrics`/`sort`/`dir`/`minN` forwarded
  verbatim + exactly one dep call per handler.
- **Handler-seam rejects** — 19 cases, every one throws
  `invalid-argument` with `deps.calls === 0` (validation truly precedes
  any proxy call).
- **Proxy-seam rejects (IMPL §4)** — 7 cases → `PartnerHttpError(400)`
  thrown before any fetch/OIDC — genuinely offline.
- **Error mapping** — the full `partnerHttpErrorToCallableCode` table +
  `internal` fallback.
- **Live metrics** — `ok:true`, every row carries `date`+`iv30`,
  date-ascending, metrics echo round-trips (order-insensitive).
- **Live rank** — `count===rows.length`, param echoes, every row
  `ivN360>=20`, `ivRank360` present, all present rank-family fields are
  finite numbers (absent-key semantics — missing = absent key, never
  synthesized), desc sort verified.
- **Allowlist detection** — live deps capture the raw `PartnerHttpError`
  before `mapPartnerError` wraps it, so a 401/403 prints "upstream
  allowlist/onboarding gap — SA-side, not a code defect". (Not triggered
  — the allowlist is already granted; reachability verified by review,
  not by a live 403.)

## Deferred notes

- **Dry-only in run-all** — deliberate (`needsAdc:false` keeps seam
  coverage on offline CI); `--live` is the documented manual leg.
- **Topic-numbered filename** — `iv-metrics-1737` is prescribed verbatim
  by the task body (surface spans #1748–#1750).
- **"Absent keys not 0"** — the honest fail-capable formulation is the
  finite-number assertion (a legit 0 rank can't be distinguished from a
  synthesized one); recorded at review.

## Refinement pass

N/A — a CLI verify script; no UI surface, no user-visible state.

## Traceability

| AC | Evidence |
|---|---|
| 1 — dry offline, contract shapes + handler validation via real seams | S1 (37/37) |
| 2 — `--live` getIvMetrics liquid symbol, iv30 + field family | S2 (32 rows QQQ, every-row date+iv30) |
| 3 — `--live` getIvRank rows w/ ivRank*/ivN* | S2 (130 rows, presence + finite-number + minN + desc) |
| 4 — 403 → "upstream allowlist not granted" | S2 code path (rawErr capture — reachable; review-verified) |
| 5 — run-all + README registration | S4 |

## Regression / smoke

- [x] `test:iv-metrics` relay still green (73/73) — no regression on the
  proxy/callables the script exercises.
- [x] run-all entry is a data literal matching the `VerifyScript`
  interface (no args support needed for dry default).

## Verdict

**PASS** — all five scenarios green; ACs 1–5 evidenced by S1 (37/37
dry), S2 (50/50 dry+live real SA), S4 (registrations).

## Results log

- 2026-11-28 — All scenarios executed this session; results inline
  above. One transient on the first `--live` run: the rank leg's OAuth
  token request (`oauth2.googleapis.com/token`) failed with an empty
  reason — network flake, not a code/SA defect (the metrics leg minted a
  token successfully seconds earlier); immediate retry passed 50/50.
  Verdict **PASS**.
