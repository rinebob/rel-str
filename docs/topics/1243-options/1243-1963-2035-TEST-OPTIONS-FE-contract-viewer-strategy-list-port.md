**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2035  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Test Plan — FE: Strategy instances as the chooser's list source

## Scope

FE-1..FE-6 — chooser instance inventory, positions fetch + adapter, session source-branching + composite row keys, picker minted-leg arm, `loadPlotted` openDate→startDate chunking, verify script.

## E2E User Journeys

- **Browse → send:** open `/options/chart` → "Lists…" → instance rows listed (id/runState/symbol/variant) → pick an ACTIVE instance → positions load as rows (open+closed badges) → select several → Send → chart plots one line per spread + marks for 1-leg positions. (Dev-server manual.)
- **Cross-symbol:** chart on QQQ → pick a SPY instance → page symbol flips to SPY, then positions load.
- **Empty/error:** pick an UNSTARTED instance → named "no positions" state; stub the callable to fail → `listError` names the instance.
- **Deep links unchanged:** `?list={docId}` and `?results={resultDocId}` still load/plot exactly as before.

## Integration Tests

- Chooser × `loadInstances$` — inventory renders instance rows, runState badges, sort order; pick calls `onInstancePick`.
- `onInstancePick` × service × adapter × session — stub `listStrategyPositions$` → synthesized `OptionsContractListUi` lands in the session (source='strategy-instance', rows minted); picker opens.
- Session × picker — minted-leg rows render compact cells + '—' snapshot cells; status/closeDate badges; selection via composite keys.
- Session × emit — `sendSelectedEntries` on minted rows → `RowsToEntriesResult` (spread entries + contract entries + rejections).
- `loadPlotted` × `SpreadService` — spread records grouped by openDate → one batch call per openDate carrying `startDate`; null-openDate group sends none.

## Unit Tests

- `mintedPositionToRow` — openDate→entryDate, legs mapped (contractID→contractId, side→TradeSide, BTO/STO), `repeatsPrevious:false`; missing `legs` → rejection-producing row.
- `positionsToListUi` — listId=instance.id, templateId=variant.name (fallback id), source flag, rows sorted openDate asc, open+closed merged.
- `mintedRowKey` — `${entryDate}#${positionId}` vs bare `entryDate` for contract rows.
- `rowsToMixedEntries` on minted rows — 1-leg→contract entry, ≥2→spread entry w/ `markerDates=[openDate(,closeDate)]`, label `{openDate} {templateId}`; missing-legs → named rejection.
- Store validation branch — minted source skips legMetas/pickDocMeta checks; zero-position → named error; symbol mismatch → named error.
- Timeline fallback — window derives from row entryDates when `pickDocMeta` absent.
- Chooser spec — instance row rendering/sort; cross-symbol pick triggers `switchSymbolForDoc` path.
- `plotted-contracts-feature` spec — openDate grouping → per-chunk `startDate`; mixed openDates → multiple calls with correct keys; ≤200 still caps each call.

## Test Seams

- Highest: `strategy-position.adapter.spec.ts` + `contract-list-emit.util.spec.ts` — pure mapping + emit outputs.
- `contract-list-session.store.spec.ts` — source-branched validation + composite selection keys.
- `plotted-contracts-feature.spec.ts` — `SpreadService` mocked at `getSpreadTimeSeriesBatch$` (existing 10 spread specs' seam).
- Picker/chooser specs — decorator-mocked children per `flex-chart-sandbox.component.spec.ts` convention; Firebase token stubs `{ provide: Functions, useValue: {} }`/`Firestore`/`Auth`.

## Test data / fixtures

- Instances: `QQQ-CDS-30-50-40-ALL` (ACTIVE), `SPY-PDS-45-30-40-ALL` (STOPPED), `QQQ-CSP-30-30-40-ALL` (UNSTARTED) — `ManageInstance` literals w/ `variant.name`.
- Positions: CDS pair (long `QQQ261016C00710000` + short `QQQ261016C00750000`, openDate `2026-03-24`); CSP 1-leg (`QQQ260619P00470000`, openDate `2026-06-15`); closed CDS (openDate `2026-01-12`, closeDate `2026-04-20`); **two positions sharing openDate `2026-07-07`** (composite-key spec); a no-`legs` position (stale-deploy rejection).
- Verify script (read-only prod): enumerate one real user's instances, fetch positions, assert entry-type per position + rejection names — model on `multi-leg-spread-1890-emit-qa.ts`.

## Existing Test Coverage

- `contract-list-emit.util.spec.ts`, `contract-list-session.store.spec.ts`, `contract-list-chooser.component.spec.ts`, `contract-list-picker.component.spec.ts`, `plotted-contracts-feature.spec.ts` (10 spread specs), `option-chart-*.spec.ts` — all must stay green; minted fixtures append beside existing rows.
- `multi-leg-spread-1890-emit-qa.ts` — verify-script precedent to imitate.

## Edge Cases

- Same-openDate positions select independently (composite keys); persisted `rs-optlist` blobs still load (bare dates for contract rows).
- UNSTARTED instance → empty state, not an error crash.
- Positions fetch failure mid-pick → named `listError`, session unwiped.
- `legs` absent on a position → named `missing-leg-data` rejection, not a thrown adapter.
- Large instance (many positions) — chunking/selection perf unchanged.
- Spread + contract sends mixed in one picker selection → both entry kinds emit.

## Verify relay

- `npx jest src/app/features/savant-trader --coverage=false`
- `npx tsc --noEmit`
- `npx tsx functions/scripts/verify/strategy-lists-1963-emit-qa.ts` (read-only prod)
- `npx tsx functions/scripts/verify/run-all.ts` — registry row green
