**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1835  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-07  

# Test Plan — BE: SA Options-Enabled Mirror

## Scope

The sync script's write-plan seam (`computeWritePlan`, all three modes), `StSymbol`/`StSymbolPatch` flag semantics, and the `firestore.rules` allow-list addition. Coverage lands in `tests/functions/` per repo convention.

## E2E User Journeys

- Maintainer runs `npx tsx scripts/options-enabled-sync.ts AAPL MSFT` (from `functions/`) → `st-symbols/AAPL` and `st-symbols/MSFT` carry `optionsEnabled: true` + `optionsEnabledSyncedAt`; `st-config/optionsEnabledSymbols.symbols` contains both. Manual verification via Firestore console — script tooling, no automated E2E.
- `$env:DRY_RUN="true"` + `--from-sa` → prints the write plan (added/removed/no-op/skipped counts) and writes nothing.

## Integration Tests

- None new beyond the unit seam — the Firestore batch write is thin glue over the pure plan function; repo precedent (`tests/functions/` suites) tests the seam, not the emulator. If a rules-text spec exists (`firestore-rules-indexes-1012.test.ts`), extend it to assert `optionsEnabledSymbols` appears in the `st-config` allow-list.

## Unit Tests

`computeWritePlan(mode, existingDocs, currentlyFlagged)` — diff table:

**add mode**
- `add {AAPL,MSFT}` with both docs existing, none flagged → `flag: [AAPL,MSFT]`, `clear: []`, `skippedNoDoc: []`, `nextArray` contains both.
- Re-run of already-flagged input → empty `flag`, empty `clear` (idempotent), `nextArray` unchanged.
- `add {GHOST}` where no `st-symbols` doc exists → `skippedNoDoc: [GHOST]`, `flag: []`, `nextArray` unchanged — never stamps a nonexistent doc.
- Mixed: `add {AAPL,GHOST,MSFT(flagged)}` → `flag: [AAPL]`, `skippedNoDoc: [GHOST]`, `nextArray` gains AAPL only.

**remove mode**
- `remove {TSLA}` where TSLA flagged → `clear: [TSLA]`, `nextArray` drops TSLA.
- `remove {NVDA}` where NVDA never flagged → empty `clear`, reported no-op.
- `remove {GHOST}` (no doc) → `skippedNoDoc`/`no-op` reported, `nextArray` unchanged.

**from-sa mode**
- SA set `{A,B,C}` + flagged `{B,D}` + docs `{A,B,C,D,E}` → `flag: [A,C]`, `clear: [D]`, `nextArray = [A,B,C]` sorted.
- SA-enabled symbol with no doc (`saEnabled {A,GHOST}`) → `skippedNoDoc: [GHOST]`, excluded from `nextArray`.
- `from-sa` with empty SA response → clears every flagged doc; `nextArray = []` (deliberate — symmetric reconcile; test documents intent).
- Case normalization: `add {aapl}` flags `AAPL` — input normalized before set math.

**Mode parsing** — positional symbols / `--remove` / `--from-sa` parse correctly; conflicting flags (`--remove` + `--from-sa`) reject with usage error.

## Test Seams

- Highest: `computeWritePlan` pure function — the entire diff surface, zero Firestore needed.
- Lower: mode parsing (argv → mode object) — cheap table tests.
- Deliberately NOT tested: the `fetch` to SA (env-dependent, manual `DRY_RUN` covers it), the batch commit (Firestore SDK).

## Test data / fixtures

```ts
const existing = new Set(['AAPL', 'MSFT', 'TSLA', 'NVDA', 'B', 'C', 'D', 'E']);
const flagged  = new Set(['MSFT', 'B', 'D']);
const saEnabled = ['AAPL', 'B', 'C', 'GHOST'];
```

Concrete literal sets per case above — no generated fixtures needed at ~130-symbol scale.

## Existing Test Coverage

- `tests/functions/symbol-added-gate.test.ts`, `fetch-with-retry.test.ts` — harness style to imitate (plain jest, no emulator).
- `tests/functions/firestore-rules-indexes-1012.test.ts` — check whether it asserts rules text; extend for the allow-list entry if so.
- No existing coverage touches `optionsEnabled` — all new.

## Edge Cases

- Symbol in SA set but disabled in ST (`enabled: false` on its doc) — flag is still stamped (optionsEnabled is an eligibility attribute, orthogonal to `enabled`); document in the test name.
- `optionsEnabled` never written as `false` — clears always `FieldValue.delete()`; assert the plan emits `clear` ops, not `flag:false` writes.
- `nextArray` sorted/deduped/uppercase invariant — assert on every mode's output.
- Batch size headroom — ~130 symbols is far under the 500-op limit; no chunking test needed, note as assumption.

## Verify relay

- `npx jest tests/functions/options-enabled-sync.test.ts` — full diff table green.
- `cd functions && npm run build`.
- `$env:DRY_RUN="true"; npx tsx scripts/options-enabled-sync.ts --from-sa` — plan output sane against live SA (manual, needs env vars).
