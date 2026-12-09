# #1867 — options-enabled-sync `--from-sa` transport verification

**Script:** `options-enabled-sync-fromsa-1867.ts`
**Run:** `cd functions && npx tsx scripts/verify/options-enabled-sync-fromsa-1867.ts`
**Env:** ADC + SA transport env for leg 2 (`PARTNER_AUDIENCE` / `PARTNER_CALLER_SA` + impersonation or ADC) — prod Firestore + live SA call, **reads only** (the CLI leg runs under `DRY_RUN=true`; nothing is written). `SKIP_LIVE=true` runs only the no-env seam leg.

## What it verifies

Task #1867 wired the `--from-sa` reconcile transport into
`options-enabled-sync.ts`: a live `GET partnerListTrackedSymbolsV2?optionsEnabled=true`
call (OIDC token minted for the **base** audience URL — query params would
fail the invoker's `aud` check), tolerant extraction of the V2
object-element `symbols[]` response (replay-missing-symbols.ts precedent),
and a truncation warning if `total` ever exceeds one page. The reconcile
math itself is pinned by `tests/functions/options-enabled-sync.test.ts`.

| Leg | Command | Asserts |
|-----|---------|---------|
| 1 — seam self-test (no env) | in-process | `sourceForMode`: `from-sa` → `'sa-reconcile'`, add/remove → `'manual'`; `computeWritePlan` from-sa arm (flag = SA∩existing−flagged, clear = flagged−SA, skippedNoDoc = SA−existing, nextArray = SA∩existing); deliberately-wrong expectation proves FAIL-loud |
| 2 — live `--from-sa` DRY_RUN | `options-enabled-sync.ts --from-sa` | exit 0; `mode: from-sa`; `saEnabled: N > 0`; invariant `flag + no-op + skippedNoDoc == saEnabled`; `final mirrored == flag + no-op`; `DRY_RUN — no writes` |

## Pass / fail

- **PASS** — every line prints `OK`, exits 0.
- **FAIL** — prints `FAIL <check>` with the captured stdout/stderr, exits 1.

## Manual live run (writes — deliberate only)

```powershell
cd functions
$env:DRY_RUN="true"; npx tsx scripts/options-enabled-sync.ts --from-sa  # plan only
npx tsx scripts/options-enabled-sync.ts --from-sa                      # real reconcile
```

Confirm in the Firestore console: flagged `st-symbols/{SYM}` docs carry
`optionsEnabled == true` + fresh `optionsEnabledSyncedAt`; cleared docs drop
the flag via delete-sentinel; `st-config/optionsEnabledSymbols` shows
`source: 'sa-reconcile'` with `symbols` = SA ∩ onboarded.
