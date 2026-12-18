**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2012  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Domain:** SHARED  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Test Plan — SHARED: IBS algorithm-version constant

## Scope
SHARED area, single task: `IBS_ALGO_VERSION` export in `shared/st-ibs.ts`.

## E2E User Journeys
- None — a constant export has no user-visible surface.

## Integration Tests
- The BE spec suite (`st-signal-detection-ibs-1677.test.ts`) implicitly
  integrates: `toZoneSignal` stamps `indicators.ibsVersion === IBS_ALGO_VERSION`,
  so the constant flows through the `@st/ibs` alias into the persisted doc shape.

## Unit Tests
`shared/st-ibs.spec.ts`, new describe:
- `IBS_ALGO_VERSION` is exported and equals `1`.
- It is a positive integer (`Number.isInteger`, `> 0`) — guards against
  accidental float/string bumps.

## Test Seams
Pure-unit seam only — no store/service/backend interaction exists.

## Test data / fixtures
None — assertion targets are the exported constant itself.

## Existing Test Coverage
`st-ibs.spec.ts` covers `computeIbs` math + availability windows; this plan adds
the constant pin in the same file, same describe-block conventions.

## Edge Cases
- Constant stays `1` until the IBS computation's semantics change (bump is a
  deliberate act with a PRD; the `=== 1` pin forces an explicit update + review).

## Verify relay
- `npx jest shared/st-ibs.spec.ts`
