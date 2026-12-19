**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2052  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2044  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — SHARED: minted-position leg type + union widen + guards (#2044)

## Scope

SH-1 introduced `MintedOptionLeg` — a `PositionLeg` union member for
engine-minted (paper/OSM ledger) option legs that carry only real stored
fields (`contractId`, `optionType`, `side`, `strike`, `expiration`,
`openDate`, optional `closeDate`/`quantity`/`premium`/`outcome`) — with
**no fabricated PickDocDay snapshot fields**. `PositionOptionLeg` gained
`minted?: never` so the variants are mutually exclusive, and
`isMintedOptionLeg` narrows the union. Every emit surface
(`positionLegsToSpread`, `rowsToMixedEntries`, `toPairLines`,
`rowEmitKey`, `legsSignature`) treats a minted leg identically to an
equivalent pick-doc leg.

Second-pass scope (pulled forward from FE-4 by strictTemplates — the
widened union made `leg.delta` reads uncompilable): both leg tables
(`contract-list-picker`, `options-replay-contract-list-table`) gained
per-variant narrowing helpers (`pickDocLeg`/`mintedLeg`/`stockLeg`,
canonical exports in `contract-list-emit.util.ts`) and a first-pass
minted render arm — real fields shown, absent snapshot cells render `—`.

Task acceptance criteria:
1. `MintedOptionLeg` in `shared/options-replay-contracts.ts` — `kind:'option'`, `minted:true`, ledger fields only; no PickDocDay fields
2. `PositionLeg` union widened; `PositionOptionLeg` gains `minted?: never`
3. `isMintedOptionLeg` type guard exported and narrows all three union members
4. Emit parity: `positionLegsToSpread`/`classifySpreadType`/`legsSignature`/`rowEmitKey` produce identical output for minted vs equivalent pick-doc legs
5. Existing shared specs stay green; `npx tsc --noEmit` clean on shared consumers

Review-round fixes this UAT also confirms:
- narrowing trio deduplicated into `contract-list-emit.util.ts` exports
- dead `↻ repeat` badge removed from the picker minted arm
- missing TEST-plan specs added (order-independence, quantity>1 parity)

Descoped/deferred:
- **Live UI check of minted rows** — no runtime producer exists until
  FE-3's positions adapter (#2047). Render evidence is DOM-level
  (component specs); the live-visual polish pass stays with FE-4 (#2048).
- **`legMetas` load-gate source branch** — verified as spec'd work in
  IMPL-FE §5; belongs to #2047's QA, not this task's.

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, `prod` branch, node modules installed.
- No services, credentials, accounts, seed data, or feature flags —
  every scenario is a `npx jest` / `npx tsc` / `npx ngc` command.
- `NODE_OPTIONS` IPv4 workaround only needed for `gh` calls, not the
  scenarios below.

## Getting to the feature

No route or entry point — this task has **no runtime-reachable surface**
yet. The minted render arms exist in two components but no code path can
produce a `MintedOptionLeg` row until #2047 ships the positions adapter.
The feature is exercised through the test seams below; the tester does
not open the app.

## Automated evidence (executed this session)

- `npx jest shared/options-replay-contracts.spec.ts shared/spread-definition.utils.spec.ts` — green (minted guard + parity specs)
- `npx jest src/app/features/savant-trader/utils/contract-list-emit.util.spec.ts src/app/features/savant-trader/stores/contract-list-session.store.spec.ts` — green (emit parity + fixture tighten)
- `npx jest contract-list-picker.component.spec options-replay-contract-list-table.component.spec` — **47/47 green** incl. the two new minted render specs
- `npx tsc --noEmit` — clean on all union consumers (only pre-existing unrelated noise in `portfolio-dashboard`/`scripts` files)
- `npx ngc -p tsconfig.app.json --noEmit` — 0 errors (strictTemplates)
- `npx jest` full suite — **366/366 suites, 24,791/24,791 tests green**

## Scenarios

### S1 — MintedOptionLeg compile contract
- **Confirms:** AC 1, 2 — the type carries only real ledger fields and
  is mutually exclusive with the pick-doc variant.
- **Steps:** `npx jest shared/options-replay-contracts.spec.ts`
- **Expected:** minted-leg specs green — `@ts-expect-error` probes prove
  `delta`/`coordinate`/`underlyingClose` are absent on a minted leg and
  `minted:true` on a pick-doc leg is a compile error.
- **Result:** ☑ PASS — 6 minted specs green (2026-12-19)

### S2 — Emit-surface parity
- **Confirms:** AC 4 — minted legs flow through every emit consumer
  identically to equivalent pick-doc legs.
- **Steps:** `npx jest shared/spread-definition.utils.spec.ts src/app/features/savant-trader/utils/contract-list-emit.util.spec.ts`
- **Expected:** parity specs green — `toEqual` between minted-leg and
  pick-doc-leg sets through `positionLegsToSpread`,
  `rowsToMixedEntries`, `toPairLines`, `rowEmitKey`; order-independence
  and `quantity>1` legsSignature cases pinned.
- **Result:** ☑ PASS — 6 parity specs + 3 emit-util specs green (2026-12-19)

### S3 — Guard narrowing
- **Confirms:** AC 3 — `isMintedOptionLeg` narrows all union members.
- **Steps:** `npx jest shared/options-replay-contracts.spec.ts`
- **Expected:** narrowing specs green — minted leg narrows to
  `MintedOptionLeg`; pick-doc and stock legs narrow to their variants.
- **Result:** ☑ PASS (2026-12-19)

### S4 — Minted render arm, backtest table
- **Confirms:** minted rows render real fields + `—` cells in
  `options-replay-contract-list-table`; pick-doc/stock arms unchanged.
- **Steps:** `npx jest options-replay-contract-list-table.component.spec`
- **Expected:** new spec green — a position row with a minted leg renders
  `SPY260515C00620000`, `BTO`, `2026-05-15`, `620.00`, seven `—`
  snapshot cells, no inspect button, no repeat badge.
- **Result:** ☑ PASS — exact-cell assertion `['620.00','—'×7]` green (2026-12-19)

### S5 — Minted render arm, picker rows tab
- **Confirms:** same arm in `contract-list-picker` — mixed doc (pick-doc
  `legMetas` + a minted-leg row) loads and renders.
- **Steps:** `npx jest contract-list-picker.component.spec`
- **Expected:** new spec green — minted row shows contractId, `620.00`
  strike, `2026-05-15` expiry, ten `.num` cells `—`-except-strike, no
  `↻ repeat` badge.
- **Result:** ☑ PASS — exact-cell assertion green (2026-12-19)

### S6 — Regression: union consumers compile + full suite
- **Confirms:** AC 5 — the widen broke nothing downstream.
- **Steps:** `npx tsc --noEmit`; `npx ngc -p tsconfig.app.json --noEmit`; `npx jest`
- **Expected:** tsc clean on union consumers; ngc 0 errors; full suite green.
- **Result:** ☑ PASS — tsc clean (pre-existing foreign noise unchanged),
  ngc 0, 366/366 suites / 24,791 tests green (2026-12-19)

## Manual UI/UX refinement pass

- Minted-arm visual inspection **at DOM level** (S4/S5 specs): real
  fields land in the right columns, `—` cells align to the column grid,
  `legs` badge present on multi-leg rows, `↻ repeat` correctly absent.
- Live in-app inspection **deferred** — no producer exists; the minted
  arm is unreachable at runtime until #2047 lands the positions adapter
  and a real strategy-instance list can flow into the picker. FE-4
  (#2048) owns the live polish pass (qty/status/closeDate cells, badges).
- **Result:** ☑ PASS (DOM-level) — live-visual deferred to #2048, recorded

## Findings

- **None new.** Carried observation for #2047's QA (already on the QA
  issue): the `legMetas` gate in `contract-list-session.store.ts`
  (`contractListDocError` "has no pick metadata") must be source-branched
  or minted-only docs will be rejected at load — spec'd in IMPL-FE §5.
- Noted for FE-4 (#2048): the table's minted arm renders an empty action
  cell — no inspect button. If minted rows should support contract-mark
  inspection (the `contractId` is real), that's a FE-4 polish decision.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 MintedOptionLeg shape, no PickDocDay fields | S1 |
| AC2 union widen + `minted?: never` | S1, S6 |
| AC3 `isMintedOptionLeg` guard | S3 |
| AC4 emit parity (spread/mixed/pairs/emitKey/signature) | S2 |
| AC5 specs green + tsc clean | S6 |
| Review fix: shared narrowing trio | S4, S5 (components import it) |
| Review fix: dead repeat badge removed | S5 |
| Review fix: missing TEST specs (order-independence, qty>1) | S2 |

## Regression / smoke

- [x] pick-doc leg table rendering unchanged — 8 pre-existing table specs green
- [x] picker rows/checkbox/readout/timeline unchanged — 38 pre-existing picker specs green
- [x] emit surface unchanged for pick-doc legs — full emit-util suite green
- [x] store spec fixture tighten (`Partial<PositionOptionLeg>`) is type-only — store suite green
- [x] stock-leg arm untouched — stock rows still render in both tables (spec green)

## Verdict

**PASS** — all six scenarios green; render arms verified at DOM level
with live-visual explicitly deferred to FE-4 (no producer exists).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-19 | #2044 | sess-20261217-495b | PASS | 6/6 scenarios green; 2 minted render specs added for DOM evidence; live-visual deferred to #2048 |
