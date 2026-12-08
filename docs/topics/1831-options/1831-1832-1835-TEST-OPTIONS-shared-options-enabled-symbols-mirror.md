**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1835  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-08  

# Test Plan — SHARED: SA Options-Enabled Mirror

## Scope

The `st-config/optionsEnabledSymbols` contract in `shared/st-collections.ts` — doc-id constant, doc-shape type, and the functions-side re-export. One task's worth of surface.

## E2E User Journeys

- None — constants and types only; behavior is exercised by the BE script (writes the doc) and FE store (reads it). E2E coverage lives in those areas' plans.

## Integration Tests

- `functions/src/common/st-collections.ts` re-export — a compile check is the meaningful test: `cd functions && npm run build` fails if a name is dropped or misspelled. An FE-side import check (`@st/collections` resolves `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` + `StOptionsEnabledSymbolsDoc`) is covered by the FE spec that consumes them.

## Unit Tests

- `stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)` returns exactly `'st-config/optionsEnabledSymbols'` — guards both the doc id literal and the path helper composition.
- The constant's literal value is `'optionsEnabledSymbols'` (typo guard — the doc id is part of the persisted contract).
- `StOptionsEnabledSymbolsDoc` type-level assertions if the shared spec harness supports them (`satisfies` on a literal fixture); otherwise rely on consumers' type-checks.

## Test Seams

- Highest meaningful seam: the path helper + constant pair (the only runtime code in this area). Everything else is types — the compiler is the test.

## Test data / fixtures

- Literal: `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` → `'optionsEnabledSymbols'`; `stConfigDocPath(...)` → `'st-config/optionsEnabledSymbols'`.
- Fixture doc literal for consumers: `{ symbols: ['AAPL','MSFT','QQQ'], updatedAt: '2026-12-07T00:00:00Z', source: 'sa-reconcile' } satisfies StOptionsEnabledSymbolsDoc`.

## Existing Test Coverage

- `shared/` has spec files (`analysis-csv.spec.ts`, `flex-chart-*.spec.ts`) — confirm whether `shared/st-collections.spec.ts` exists; create it if not, matching the sibling spec style.
- `functions/src/common/st-collections.ts` has no spec today — none added; the re-export is compile-checked.

## Edge Cases

- None beyond the literal guards — there is no runtime logic to edge-case. The one real hazard (a doc-id typo producing a silent second doc) is covered by the literal assertion.

## Verify relay

- `npx jest shared/` (or the shared spec glob) — new assertions pass.
- `cd functions && npm run build` — re-export compiles.
