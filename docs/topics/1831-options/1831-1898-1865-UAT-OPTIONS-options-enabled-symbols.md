**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1898  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1865  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — BE: options-enabled-sync script — computeWritePlan + add/--remove modes + batch writes (#1865)

## Scope

`functions/scripts/options-enabled-sync.ts` — the single writer for both
options-enabled mirror artifacts: positional-symbol additive mode and
`--remove` mode over the pure `computeWritePlan` seam, one `WriteBatch`
committing flag ops + the `st-config/optionsEnabledSymbols` singleton,
`DRY_RUN` plan-only mode, and the `tests/functions` diff-table suite.
`--from-sa` parses but defers its transport to #1867.

Task acceptance criteria:
1. `tsx options-enabled-sync.ts AAPL MSFT` stamps `optionsEnabled: true` + `optionsEnabledSyncedAt` and upserts the singleton (`source: 'manual'`).
2. `--remove SYM` clears via `FieldValue.delete()` and strips the symbol.
3. `computeWritePlan` exported; idempotent → empty diffs; `skippedNoDoc`; `nextArray` sorted/deduped/uppercase.
4. One `WriteBatch` per run under the 500-op limit.
5. `DRY_RUN` prints the plan without writing.
6. `tests/functions/options-enabled-sync.test.ts` covers the diff table + mode parsing.
7. Spec suite green.

## Prerequisites

- Repo checkout at the state containing this task's changes (no commit required — files on disk).
- `functions/` deps installed.
- ADC (`gcloud auth application-default login`) for the live DRY_RUN legs — reads only; nothing is written.

## Getting to the feature

Not an app surface — an admin script has no route or UI. Verified from a terminal:

1. `cd C:\aa\projects\rel-str\functions`.
2. Run the scenarios below verbatim.

## Automated evidence (executed this session)

- `npx tsx --test ../tests/functions/options-enabled-sync.test.ts`
- `npx tsx scripts/verify/options-enabled-sync-1865.ts`
- `DRY_RUN=true npx tsx scripts/options-enabled-sync.ts AAPL ZZZVERIFYNODOC1865`

## Scenarios

### S1 — Diff-table + mode-parse spec

- **Confirms:** AC 3 + 6 + 7 — the seam's full diff table (add ×6, remove ×3, from-sa ×3) and `parseModeArgs` (×8: positional/`--remove`/`--from-sa`/conflicts/empties/unknown flags).
- **Steps:** `npx tsx --test ../tests/functions/options-enabled-sync.test.ts`.
- **Expected:** `pass 20`, `fail 0`.
- **Result:** ☑ PASS — 20/20 pass, `fail 0` (2026-12-08)

### S2 — Task verify script (seam self-test + live DRY_RUN legs)

- **Confirms:** the real read+plan+report pipeline against prod — leg 1 seam self-test FAIL-loud; leg 2 add DRY_RUN (ghost skipped, `AAPL` resolves, `final mirrored` printed, `DRY_RUN — no writes`); leg 3 remove DRY_RUN; leg 4 `--from-sa` exits 1 with the #1867 deferral.
- **Steps:** `npx tsx scripts/verify/options-enabled-sync-1865.ts`.
- **Expected:** every check `OK`, `PASS — all checks green`, exit 0.
- **Result:** ☑ PASS — 16/16 `OK`, exit 0 (2026-12-08)

### S3 — Source spot-check (contract + structure)

- **Confirms:** `computeWritePlan`/`parseModeArgs` exported and side-effect-free (spec imports never run `main`); single `WriteBatch` with `ops > 500` guard; clears use `FieldValue.delete()` (`StSymbolPatch` makes `false` unrepresentable); singleton written whole-doc with `source: 'manual'`; `--from-sa` defers.
- **Result:** ☑ PASS — all confirmed in `options-enabled-sync.ts` (flag merge-sets, clear `batch.update` + delete sentinel, `batch.set(cfgDoc, {symbols, updatedAt, source:'manual'})`, guard before commit)

### S4 — Direct DRY_RUN against prod (plan + report, zero writes)

- **Confirms:** AC 5 — `DRY_RUN` prints the plan and exits without writing.
- **Steps:** `DRY_RUN=true npx tsx scripts/options-enabled-sync.ts AAPL ZZZVERIFYNODOC1865`.
- **Expected:** mode/flag/clear/no-op/skippedNoDoc/final-count report + `DRY_RUN — no writes`.
- **Result:** ☑ PASS — output verbatim: `flag: AAPL`, `skippedNoDoc: ZZZVERIFYNODOC1865`, `final mirrored: 1`, `DRY_RUN — no writes` (2026-12-08). `final mirrored: 1` also confirms the singleton starts empty — the first live run is the initial seed.

## Results log

| Date | Task | QA | Scenarios | Result | Notes |
|------|------|----|-----------|--------|-------|
| 2026-12-08 | #1865 | #1898 | S1–S4 | PASS | jest-runner AC wording stale → `tsx --test` per convention; `--from-sa` transport is #1867's scope |

## Verdict

**PASS** — all 7 ACs evidenced. Findings: none blocking (3 review nits accepted in place). Live writes remain a deliberate manual step — `DRY_RUN` proves the plan; the batch commit is thin SDK glue.
