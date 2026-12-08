**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1873  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1861  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-07  

# UAT — SHARED: optionsEnabledSymbols doc-id + StOptionsEnabledSymbolsDoc in @st/collections (#1861)

## Scope

The `st-config/optionsEnabledSymbols` singleton-doc contract in `@st/collections`: the doc-id constant `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC`, the doc-shape interface `StOptionsEnabledSymbolsDoc`, and the functions-side barrel re-export. This is the shared contract the BE sync script will write and the FE store will read — this task delivers constants and types only, no runtime feature surface.

Task acceptance criteria:
1. `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC = 'optionsEnabledSymbols'` exported from `shared/st-collections.ts` beside the other st-config doc ids.
2. `StOptionsEnabledSymbolsDoc` interface `{symbols: string[], updatedAt: string, source: 'manual' | 'sa-reconcile'}` exported from the same file.
3. Both names added to the explicit `@st/collections` re-export list in `functions/src/common/st-collections.ts`.
4. Spec asserts `stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)` → `'st-config/optionsEnabledSymbols'` and the literal doc id.
5. `cd functions && npm run build` passes.

## Prerequisites

- Repo checkout at the state containing this task's changes (no commit required — the files are on disk).
- Node + dependencies installed (`npm ci` already done for the `functions/` and root workspaces).
- No credentials, no Firestore, no dev server — this task has no runtime feature surface; every check is a compile-time or pure-constant assertion run from a terminal.

## Getting to the feature

Not an app surface — there is no route, nav path, or UI for a contract task. The "feature" is verified from the repo root in a terminal:

1. `cd` to the repo root (`C:\aa\projects\rel-str`).
2. Run the scenarios below verbatim.

## Automated evidence (executed this session)

- `npx tsx scripts/verify/options-enabled-symbols-1861.ts` — 9/9 checks OK, exit 0.
- `npx jest shared/st-collections.spec.ts --coverage=false` — suite green including the new describe block.
- `cd functions && npm run build` — esbuild clean.

## Scenarios

### S1 — Doc-id literal and path composition via the task verify script

- **Confirms:** the exported constant is exactly `'optionsEnabledSymbols'` (a typo would silently mint a second Firestore doc), the id is a single path segment, `stConfigDocPath` composes `st-config/optionsEnabledSymbols` (even segment count = doc path), the doc shape accepts the `{symbols, updatedAt, source}` fixture, and the functions barrel resolves the same names to the same values.
- **Steps:** from repo root run `npx tsx scripts/verify/options-enabled-symbols-1861.ts`.
- **Expected:** nine `OK` lines ending with `All checks passed.` and exit code 0.
- **Result:** ☑ PASS — 9/9 checks OK, `All checks passed.`, exit 0 (2026-12-07)

### S2 — Jest spec coverage for the contract

- **Confirms:** the literal pin, single-segment guard, `stConfigDocPath` composition + even-segment parity, and the `satisfies` doc-shape fixture are enforced by the test suite.
- **Steps:** run `npx jest shared/st-collections.spec.ts --coverage=false`.
- **Expected:** suite passes; the `st-config options-enabled mirror doc (#1831)` describe contributes 3 passing tests.
- **Result:** ☑ PASS — 31/31 tests green incl. 3 new `st-config options-enabled mirror doc (#1831)` tests (2026-12-07)

### S3 — Functions barrel re-export compiles

- **Confirms:** `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` is in the barrel's value re-export and `StOptionsEnabledSymbolsDoc` in its type re-export — a dropped or misspelled name fails the esbuild compile.
- **Steps:** run `cd functions && npm run build`.
- **Expected:** build completes with no type errors.
- **Result:** ☑ PASS — esbuild clean, `lib/index.js` emitted, no type errors (2026-12-07)

### S4 — Visual spot-check of the contract source (negative / drift check)

- **Confirms:** the constant sits in the `st-config` doc-ids block beside `ST_CONFIG_STATUS_DOC`/`SIGNAL_REVIEW_CONFIG_DOC`, the interface fields match the persisted contract verbatim, and no `export *` was introduced into the barrel.
- **Steps:** open `shared/st-collections.ts` around the `st-config doc ids` block (~line 76) and `functions/src/common/st-collections.ts` re-export lists; confirm (a) `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC = 'optionsEnabledSymbols'`, (b) `StOptionsEnabledSymbolsDoc` fields are exactly `symbols: string[]`, `updatedAt: string`, `source: 'manual' | 'sa-reconcile'`, (c) the barrel uses explicit named exports.
- **Expected:** all three observations true.
- **Result:** ☑ PASS — constant at `shared/st-collections.ts:79` beside sibling doc ids; interface fields verbatim `{symbols, updatedAt, source}`; barrel uses explicit named exports only (line 17 documents the no-`export *` rule) (2026-12-07)

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. The FE dropdown consumption lands in a later task (#1864+) and will carry its own UAT refinement pass.

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC = 'optionsEnabledSymbols'` exported beside other st-config doc ids | S1, S4 |
| AC2 — `StOptionsEnabledSymbolsDoc` `{symbols, updatedAt, source}` exported | S1, S3, S4 |
| AC3 — both names in the explicit barrel re-export list | S1, S3, S4 |
| AC4 — spec asserts `stConfigDocPath(...)` → `'st-config/optionsEnabledSymbols'` and the literal | S2 |
| AC5 — `cd functions && npm run build` passes | S3 |

## Regression / smoke

- `npx jest --coverage=false` (full suite) — green; no neighboring constant or path-helper assertions disturbed.
- Existing `st-config` doc ids (`status`, `rhCredentialCanary`, `signalReview`, `autoPaper`) untouched — the change is purely additive.

## Verdict

PASS — S1–S4 green; contract-only task, no UI surface, no findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-07 | #1861 | Devin (this session) | PASS | S1 9/9 OK; S2 31/31 jest; S3 esbuild clean; S4 source spot-check |
