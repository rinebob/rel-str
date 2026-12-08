# #1865 — options-enabled-sync verification

**Script:** `options-enabled-sync-1865.ts`
**Run:** `cd functions && npx tsx scripts/verify/options-enabled-sync-1865.ts`
**Env:** ADC for legs 2–3 (prod Firestore **reads only** — every CLI leg runs under `DRY_RUN=true`; nothing is written). `SKIP_LIVE=true` runs only the no-env seam leg.

## What it verifies

The unit seam (`computeWritePlan` + `parseModeArgs`) is pinned by
`tests/functions/options-enabled-sync.test.ts` (`tsx --test`). This script
confirms the **real** pipeline end-to-end short of the batch commit — it
drives the actual CLI against prod, exercising the Firestore reads, the
plan, and the report output for real.

| Leg | Command | Asserts |
|-----|---------|---------|
| 1 — seam self-test (no env) | in-process | add/remove plan shapes; `parseModeArgs` rejects `--remove` + `--from-sa`; a deliberately-wrong expectation proves FAIL-loud |
| 2 — add DRY_RUN | `options-enabled-sync.ts AAPL ZZZVERIFYNODOC1865` | exit 0; `mode: add`; ghost lands in `skippedNoDoc`; `AAPL` not skipped; `final mirrored: N` printed; `DRY_RUN — no writes` |
| 3 — remove DRY_RUN | `options-enabled-sync.ts --remove ZZZVERIFYNODOC1865` | exit 0; `mode: remove`; ghost skipped; no writes |
| 4 — `--from-sa` boundary | `options-enabled-sync.ts --from-sa` | exit 1 with the `#1867` deferral message — parses cleanly but the SA transport is #1867's scope |

## Pass / fail

- **PASS** — every line prints `OK`, exits 0.
- **FAIL** — prints `FAIL <check>` with the captured stdout/stderr, exits 1.

## Manual live runs (writes — deliberate only)

```powershell
cd functions
npx tsx scripts/options-enabled-sync.ts AAPL MSFT      # flag + mirror upsert
npx tsx scripts/options-enabled-sync.ts --remove TSLA  # delete-sentinel clear + strip
$env:DRY_RUN="true"; npx tsx scripts/options-enabled-sync.ts AAPL   # plan only
```

Confirm in the Firestore console: `st-symbols/{SYM}.optionsEnabled == true`
+ `optionsEnabledSyncedAt` stamped; `st-config/optionsEnabledSymbols.symbols`
sorted/deduped with `source: 'manual'`.
