**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Issue:** #2042  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2044  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Code Review — SHARED: minted-position leg type + union widen + guards

## Verdict: PASS

Three axes + full suite (366 suites / 24,791 tests green); `npx tsc --noEmit` clean on all union consumers; `npx ngc -p tsconfig.app.json --noEmit` clean (strictTemplates). Two review passes; findings fixed in-gate.

## Pass sequence

1. **First pass** — three axes in parallel + full suite.
2. **Second pass** — consolidation; four in-gate fixes applied and re-verified (affected specs 61 + shared 103 green, ngc re-run 0 errors); assessment: converged, no third pass needed.

## Standards

No hard violations. File-size, one-type-one-place (`MintedOptionLeg`/`isMintedOptionLeg` in `shared/options-replay-contracts.ts`), boundary contracts all hold; no external SDK calls in the diff.

Smells (judgement calls), all addressed in-gate:

- ~~Duplicated narrowing trio~~ — `pickDocLeg`/`mintedLeg`/`stockLeg` were byte-identical in both components; **fixed** — canonical copies exported from `contract-list-emit.util.ts` (the leg-helper home), both components consume them.
- ~~Minted-arm drift~~ — picker rendered the `↻ repeat` badge on minted legs (always `repeatsPrevious:false` — dead UI) while the table omitted it; **fixed** — badge removed, arms now consistent.
- `optionType` on `MintedOptionLeg` — no reader in this diff; kept deliberately (FE-4's spec'd `CALL`/`PUT` cell consumes it). Consistency hazard handled: IMPL-FE §1 now **mandates deriving it via `parseOccContractId`, not carrying the stored field verbatim** — the OCC id is authoritative.
- Foreign `rho`/docstring churn in `shared/spread-definition.utils.ts` — another session's uncommitted work in the same file; not attributed to this task, rides along in the file diff.

## Spec

| AC | Verdict |
|---|---|
| `MintedOptionLeg` fields, no PickDocDay | Met — `@ts-expect-error` specs pin absent delta/coordinate/underlyingClose |
| Union widen + `minted?: never` | Met — compile-refusal spec |
| `isMintedOptionLeg` guard | Met — narrowing specs on all three members |
| Parity: classify/recordKey/legsSignature/rowEmitKey | Met — `toEqual` parity asserts minted-vs-pick-doc; order-independence + quantity>1 specs **added in-gate** (TEST-SHARED §Edge Cases) |
| Existing specs green, tsc clean | Met — 24,791 green, tsc+ngc clean |

Scope note: the template render arms were pulled forward from FE-4 — judged **justified necessity**, not creep (strictTemplates could not compile `leg.delta` on the widened union without real narrowing). FE-4's remainder is badges/qty/status polish.

## Thermo-nuclear (Dr. Reed)

Core mechanism affirmed: `kind:'option'` + `minted` discriminator is structural judo — emit readers all read shared fields only; no minted leg can reach a PickDocDay reader without a compile error (the union itself is the guard rail).

- **Major — `legMetas` load gate** (`contract-list-session.store.ts:150`, "has no pick metadata"): minted-source lists have no pick metadata and would be rejected at load. **Covered downstream** — IMPL-FE §5 spec's source-branched validation (`source === 'strategy-instance'` skips legMetas/pickDocMeta) in FE-3; recorded here so QA can verify the seam when it lands.
- ~~Helper trio duplication~~ / ~~repeat-badge inconsistency~~ / ~~`optionType` invariant~~ — fixed in-gate (see Standards).
- **Nit — `outcome?: string` free-form**: verified `Position.outcome` on the source type is already `string` (the `OptionsPositionStatus` enum lives on `status`, not `outcome`) — the type mirrors the ledger exactly; no change.
- Tests praised: parity asserts are real equality; `@ts-expect-error` compile-contract probes legitimate.

## Findings ledger

| # | Severity | Finding | Disposition |
|---|---|---|---|
| 1 | major | `legMetas` gate rejects minted-source docs at session load | Covered by IMPL-FE §5 source-branch (FE-3, #2047) — verify at that task's QA |
| 2 | minor | narrowing trio duplicated in 2 components | Fixed in-gate — canonical exports in `contract-list-emit.util.ts` |
| 3 | minor | `↻ repeat` badge dead UI on minted arm (picker only) | Fixed in-gate — removed; arms consistent |
| 4 | minor | `optionType` could disagree with OCC id | Documented — IMPL-FE §1 mandates parse-derived |
| 5 | nit | `outcome?: string` free-form | No action — mirrors `Position.outcome` verbatim |
| 6 | nit | foreign `rho`/docstring hunks in same file | Not this task's work — flagged for attribution only |

## Test results

- `npx jest` full suite: **366/366 suites, 24,791/24,791 tests green**
- `npx tsc --noEmit`: clean on every union consumer (pre-existing unrelated noise in portfolio-dashboard/scripts files unchanged)
- `npx ngc -p tsconfig.app.json --noEmit`: 0 errors (strictTemplates)
- New specs: 6 minted-guard specs (contracts), 6 minted parity specs (spread utils), 3 minted emit-parity specs (emit util)

## Files reviewed

`shared/options-replay-contracts.ts`, `shared/spread-definition.utils.ts` (+ both specs), `src/app/features/savant-trader/utils/contract-list-emit.util.ts` (+ spec), `stores/contract-list-session.store.spec.ts`, `components/contract-list-picker/contract-list-picker.component.{ts,html}`, `backtest/components/options-replay-contract-list-table/options-replay-contract-list-table.component.{ts,html}`
