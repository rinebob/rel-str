**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1906  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1867  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — BE: options-enabled-sync --from-sa reconcile transport (#1867)

## Scope

`--from-sa` mode on `functions/scripts/options-enabled-sync.ts`: a live
`GET partnerListTrackedSymbolsV2?optionsEnabled=true&limit=5000` call
(OIDC token minted for the **base** audience URL), V2 object-element
`symbols[]` extraction, a short-page guard that throws rather than
reconcile against an incomplete SA set, the symmetric reconcile through
`computeWritePlan`'s from-sa arm, and `source: 'sa-reconcile'` provenance
on the `st-config/optionsEnabledSymbols` singleton.

Task acceptance criteria:
1. GET `${PARTNER_AUDIENCE}/partnerListTrackedSymbolsV2?optionsEnabled=true&limit=5000` via `generateIdTokenWithEmail` + `fetchWithRetry` (partner-proxy.ts:234-241 pattern).
2. `computeWritePlan` from-sa: flag = SA∩existing−flagged; clear = flagged−SA; `skippedNoDoc` = SA−existing; `nextArray` = SA∩existing.
3. Singleton written `source: 'sa-reconcile'`; reconcile is symmetric — removals happen.
4. Required env vars documented in the script header; `PARTNER_CALLER_SA` module-load ordering handled.
5. from-sa diff-table cases in the spec incl. empty-SA-clears-all (deliberate).
6. `DRY_RUN` prints the plan against live SA without writing.

## Prerequisites

- Repo checkout at the state containing this task's changes (files on disk).
- `functions/` deps installed.
- ADC (`gcloud auth application-default login`) — prod Firestore reads only.
- SA transport env for legs 2+ of the verify script and S4:
  `PARTNER_AUDIENCE`, `PARTNER_CALLER_SA`, and an identity that can mint
  OIDC tokens (`GOOGLE_IMPERSONATE_SERVICE_ACCOUNT`, or ADC running as the
  caller SA). Nothing is written in any scenario below.

## Getting to the feature

Not an app surface — an admin script has no route or UI. Verified from a
terminal:

1. `cd C:\aa\projects\rel-str\functions`.
2. Run the scenarios below verbatim.

## Automated evidence (executed this session)

- `npx tsx --test ../tests/functions/options-enabled-sync.test.ts`
- `npx tsx scripts/verify/options-enabled-sync-fromsa-1867.ts`
- `npx tsx scripts/verify/options-enabled-sync-1865.ts` (repinned leg 4 regression)
- `DRY_RUN=true npx tsx scripts/options-enabled-sync.ts --from-sa`

## Scenarios

### S1 — Spec suite (sourceForMode + from-sa arm + parse cases)

- **Confirms:** AC 2 + 3 + 5 — `sourceForMode` provenance pins, the
  from-sa reconcile arm (flag/clear/skippedNoDoc/nextArray), empty-SA
  clears-all, `--from-sa` parse + mutual-exclusion cases.
- **Steps:** `npx tsx --test ../tests/functions/options-enabled-sync.test.ts`.
- **Expected:** `pass 22`, `fail 0`.
- **Result:** PASS — 22 pass / 0 fail (~0.7 s).

### S2 — #1867 verify script (seam self-test + live reconcile DRY_RUN)

- **Confirms:** AC 1 + 2 + 3 + 6 end-to-end — leg 1 pins `sourceForMode`
  and the reconcile math with a FAIL-loud self-test; leg 2 drives the real
  CLI under `DRY_RUN` so the live SA call, Firestore reads, plan, and
  report-count invariants (`flag + no-op + skippedNoDoc == saEnabled`;
  `final mirrored == flag + no-op`) are all exercised for real.
- **Steps:** `npx tsx scripts/verify/options-enabled-sync-fromsa-1867.ts`.
- **Expected:** every check `OK`, `PASS — all checks green`, exit 0.
- **Result:** PASS — 10/10 checks OK (`saEnabled: 130`).

### S3 — #1865 verify script (repinned leg 4 regression)

- **Confirms:** the shipped #1865 pin that asserted `--from-sa` "defers to
  #1867" was repinned to the wired behavior; the add/remove legs are
  unaffected.
- **Steps:** `npx tsx scripts/verify/options-enabled-sync-1865.ts`.
- **Expected:** every check `OK`, `PASS — all checks green`, exit 0.
- **Result:** PASS — 16/16 checks OK; leg 4 now asserts exit 0 + the
  from-sa report lines.

### S4 — Source spot-check

- **Confirms:** AC 1 + 4 — `functions/scripts/options-enabled-sync.ts`:
  OIDC token minted for the base URL (`aud` without query params), dynamic
  `import('../src/partner-infrastructure')` inside `fetchSaEnabledSet`
  only, V2 object-element `.symbol` extraction, `total > page` → throw,
  `source: sourceForMode(planMode)` on the singleton write, header env
  documentation.
- **Steps:** `grep -n "generateIdTokenWithEmail\|await import\|total\|sourceForMode\|PARTNER_" functions/scripts/options-enabled-sync.ts`.
- **Result:** PASS — base-URL audience at the `generateIdTokenWithEmail`
  call; dynamic imports inside `fetchSaEnabledSet`; throw at the total
  guard; `sourceForMode(planMode)` on the batch `set`.

### S5 — Direct live `--from-sa` DRY_RUN

- **Confirms:** AC 6 — the plan against the live SA set with zero writes.
- **Steps:** `DRY_RUN=true npx tsx scripts/options-enabled-sync.ts --from-sa`.
- **Expected:** `saEnabled: N`, `mode: from-sa`, flag/clear/skipped
  report lines, `final mirrored: N`, `DRY_RUN — no writes`; exit 0.
- **Result:** PASS — `saEnabled: 130`; flag = 130 symbols (AAPL…ZS);
  `clear: (none)`; `skippedNoDoc: (none)`; `final mirrored: 130`;
  `DRY_RUN — no writes`.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (admin script; the FE read-model
slice lands in FE blueprint tasks).

## Findings

None. (Review's one major — short-page warn-and-proceed could over-clear —
was fixed during review: the total guard now throws. Verified in S4.)

## Traceability

| AC | Scenario(s) |
|----|-------------|
| 1 — GET via `generateIdTokenWithEmail` + `fetchWithRetry` | S2, S4, S5 |
| 2 — from-sa reconcile math | S1, S2 |
| 3 — `source: 'sa-reconcile'` + symmetric removals | S1, S2, S4 |
| 4 — env vars documented + module-load ordering | S4 (header + dynamic import) |
| 5 — diff-table cases incl. empty-SA-clears-all | S1 |
| 6 — `DRY_RUN` prints plan vs live SA, no writes | S2, S5 |

## Regression / smoke

- [x] add/remove DRY_RUN legs unaffected — #1865 verify legs 2–3 green (S3)
- [x] `parseModeArgs` mutual-exclusion + trailing-symbol rejections unchanged (spec cases, S1)
- [x] no writes in any scenario — every leg ran under `DRY_RUN=true`

## Verdict

**PASS** — all 5 scenarios green; QA issue #1906 resolved.

## Results log

- 2026-12-08 — S1 22/22 · S2 10/10 · S3 16/16 · S4 pinned · S5 live plan (130 symbols, zero writes). PASS.
