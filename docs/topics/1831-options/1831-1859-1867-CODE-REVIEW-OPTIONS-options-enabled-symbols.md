**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1859  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1867  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# CODE-REVIEW: #1867 — BE: options-enabled-sync --from-sa reconcile transport

**Verdict: PASS** — 0 critical, 0 major open (1 major found & fixed in review), 0 minor, 2 nits.

⚠ Review axes ran **in-context** — `run_subagent` was unavailable (no API
providers), same caveat as the #1862/#1863/#1865 reviews.

## Scope under review

| File | Change |
|------|--------|
| `functions/scripts/options-enabled-sync.ts` | `fetchSaEnabledSet` (live transport), `sourceForMode` provenance seam, `main()` from-sa branch, header env doc |
| `tests/functions/options-enabled-sync.test.ts` | +`sourceForMode` pins (2 cases — from-sa arm + parse cases landed with #1865) |
| `functions/scripts/verify/options-enabled-sync-fromsa-1867.ts` | new — 10-check verify (seam self-test + live `--from-sa` DRY_RUN with report-count invariants) |
| `functions/scripts/verify/options-enabled-sync-fromsa-1867.md` | new — task guide |
| `functions/scripts/verify/options-enabled-sync-1865.ts` / `.md` | leg 4 repinned — deferral pin → wired reconcile (shipped pin went stale) |
| `functions/scripts/verify/README.md` | index row + run-order #78 + #1865 reword |
| `functions/scripts/verify/run-all.ts` | registry entry #78 |
| `docs/…/…-IMPL-OPTIONS-be-…` | two corrections discovered live (see below) |

## Standards axis — clean

- Dynamic import keeps `partner-infrastructure`'s module-load env
  evaluation (`CALLER_SA = process.env.PARTNER_CALLER_SA || …`) out of
  add/--remove invocations — documented in the header comment.
- OIDC token minted for the **base** audience URL — matches the working
  `callPartnerTrackedSymbols` pattern (`partner-proxy.ts:236-240`); the
  IMPL's `generateIdTokenWithEmail(url, …)` sketch 401'd live, corrected.
- V2 `symbols[]` object-element extraction mirrors the
  `replay-missing-symbols.ts` precedent — tolerates both element shapes.
- Non-OK upstream throws status + body; transport throws before any plan.
- Lint clean; no secrets; env requirements documented in the header.

## Spec axis — all 6 ACs met

| AC | Evidence |
|----|----------|
| GET `partnerListTrackedSymbolsV2?optionsEnabled=true&limit=5000` via `generateIdTokenWithEmail` + `fetchWithRetry` | `fetchSaEnabledSet` — verified live, 130 symbols returned |
| `computeWritePlan` from-sa: flag = SA∩existing−flagged; clear = flagged−SA; skippedNoDoc = SA−existing; nextArray = SA∩existing | spec pins all four; live DRY_RUN shows the real partition |
| singleton `source: 'sa-reconcile'`; symmetric reconcile | `sourceForMode(planMode)` on the whole-doc write; clear ops exercised |
| env vars documented + module-load ordering handled | header comment lists `PARTNER_AUDIENCE`/`PARTNER_CALLER_SA`/`GOOGLE_IMPERSONATE_SERVICE_ACCOUNT`/ADC + dynamic import |
| from-sa diff-table cases incl. empty-SA-clears-all | spec `from-sa` describe incl. `saEnabled: []` case — 22/22 green |
| `DRY_RUN` prints plan vs live SA without writing | live run: flag=130, clear=0, `final mirrored: 130`, `DRY_RUN — no writes` |

**Deviations recorded:** (a) the AC parenthetical says
`generateIdTokenWithEmail(url, CALLER_SA)` — the token must be minted for
the **base** URL (query params fail the invoker's `aud` check, 401 observed
live); IMPL doc corrected. (b) `PartnerListTrackedSymbolsResponse.symbols`
is typed `string[]` but the live V2 variant returns element objects with
`.symbol` — extraction is shape-tolerant; the shared type was left alone
(existing consumers already defensively cast). IMPL doc corrected.

## Thermo-nuclear axis — 1 major (fixed), 2 nits

- **Major (fixed in review)** — the truncated-page check originally
  `console.warn`ed and proceeded: a short SA page makes
  `clear = flagged − sa` over-clear legitimate flags and write a wrong
  singleton — warn-and-continue fails in the destructive direction for a
  symmetric reconcile. Now `throw`s (`options-enabled-sync.ts:~136`).
  Re-verified: 22/22 spec + 10/10 verify + lint clean.
- **Nit** — `fetchSaEnabledSet` is exported but consumed only by `main()`;
  kept exported per this file's seam-export convention.
- **Nit** — a response missing both `symbols` and `total` would read as an
  empty SA set (clears all — the deliberate empty-response semantic); the
  `total` guard catches the realistic truncation/shape-drift cases.
  Out-of-scope hardening per scope discipline.

## Test results

- `tsx --test ../tests/functions/options-enabled-sync.test.ts` — **22/22 PASS**
- `npx tsx scripts/verify/options-enabled-sync-fromsa-1867.ts` — **10/10 OK** (incl. live `--from-sa` DRY_RUN: saEnabled=130, invariants hold)
- `npx tsx scripts/verify/options-enabled-sync-1865.ts` — **16/16 OK** (repinned leg 4 green live)
- Full jest suite — **356 suites / 23,304 tests green**

## Pass sequence

```text
First pass complete — 1 major (truncation warn→proceed over-clears on a short SA page; fixed: now throws), rest clean
Second pass complete — no new findings; axes union covers the whole diff; residual edges out-of-scope per scope discipline
Convergence: PASS
```
