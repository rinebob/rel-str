**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2035  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Implementation Plan — SHARED: Minted-position leg type for the picker row model

## Architecture overview

OSM positions arrive leg-complete but snapshot-free: `Position.legs[]` carries `contractID/optionType/side/strike/expiration/openDate/closeDate/quantity/premium/outcome` — never the `PickDocDay` entry-day fields (delta/iv/mark/bid/ask/volume/OI/underlyingClose/dte) that `PositionOptionLeg` requires. The shared work is therefore small and type-level: **widen the `PositionLeg` union with a `MintedOptionLeg` member** that keeps `kind: 'option'` plus a `minted: true` discriminator, carrying only the fields the ledger actually stores.

`kind: 'option'` is deliberate: every existing emit helper (`positionLegsToSpread`, `singleOptionLeg`, `legsSignature`, `rowEmitKey`) reads only `kind/contractId/side/strike/expiration` — minted legs flow through the whole emit path unchanged. The `minted` flag is the narrowing key for the *display* sites (picker leg cells, legMetas pairing) that must branch on absent snapshot fields.

## Boundary

**In scope:** `shared/options-replay-contracts.ts` — `MintedOptionLeg` interface, `PositionLeg` union widen, `isMintedOptionLeg` type guard, specs.

**NOT in scope:** `OptionsContractListUi` (`source` discriminator) and its `rows` widening — FE-owned (`options-replay.types.ts`); the `Position`→row adapter (FE utils — the callable `Position` type is FE-mirrored); the emit util (FE); picker/session/chooser (FE); startDate chunking (FE). No Firestore doc shapes — minted rows are a view model, never persisted.

## Files

```
shared/options-replay-contracts.ts       — modified: +MintedOptionLeg, PositionLeg union widen, +isMintedOptionLeg
shared/options-replay-contracts.spec.ts  — modified: minted-leg guards + union narrowing specs
shared/spread-definition.utils.spec.ts   — modified: positionLegsToSpread/classify/spreadRecordKey on minted legs
```

## Modules

### 1. `shared/options-replay-contracts.ts` — `MintedOptionLeg` + union widen (new type)

```ts
/** A strategy-instance position leg — ledger-minted, snapshot-free.
 *  `kind: 'option'` keeps every emit reader working unchanged; `minted`
 *  discriminates it from `PositionOptionLeg` at display sites that need
 *  pick-day snapshot fields. `optionType` is carried verbatim (the OCC
 *  contractId already encodes it — kept so callers don't re-parse). */
export interface MintedOptionLeg {
  kind: 'option';
  minted: true;
  contractId: string;            // OCC id (PositionLeg.contractID normalized)
  optionType: OptionType;
  side: TradeSide;
  strike: number;
  expiration: string;            // ISO
  openDate: string;
  closeDate?: string;
  quantity?: number;
  premium?: number;
  outcome?: string;
}

export type PositionLeg = PositionOptionLeg | PositionStockLeg | MintedOptionLeg;

export const isMintedOptionLeg = (l: PositionLeg): l is MintedOptionLeg =>
  l.kind === 'option' && (l as MintedOptionLeg).minted === true;
```

`ContractListPositionRow` needs no change — `legs: readonly [PositionLeg, ...PositionLeg[]]` already accepts the widened union; minted rows stay `kind: 'position'` with `repeatsPrevious: false` (each row is a distinct minted position, not a repeated pick).

### 2. `PositionOptionLeg` — `minted?: never` narrowing counterpart (modified)

```ts
export interface PositionOptionLeg extends PickDocDay {
  kind: 'option';
  minted?: never;               // discriminator vs MintedOptionLeg
  side: TradeSide;
  coordinate: PickDocCoordinate;
}
```

## Contracts

- `PositionLeg` union is consumed by `positionLegsToSpread` (shared), `legsSignature`/`rowEmitKey`/`rowsToMixedEntries`/`toPairLines`/`singleOptionLeg` (FE emit), the picker template (leg-cell narrowing), and the v1→v2 firestore converter (never produces minted legs — typecheck only).
- `positionLegsToSpread`'s option-leg filter (`l.kind === 'option'`) accepts minted legs at runtime; it reads `contractId/strike/expiration/side` only — all present. `parseOccContractId` on OCC ids yields optionType/strike/expiration — verified path.

## Decisions

- **`kind: 'option'` + `minted` flag, not a new `kind`** — a `'minted-option'` kind would force every `kind === 'option'` site (emit filter, singleOptionLeg, legsSignature, positionLegsToSpread, picker's stock check) to double its conditions. The flag localizes change to display sites only.
- **Union member, not fabricated `PickDocDay`** — rejected: ~9 fake numeric cells + fake pick-grid `coordinate`/`gridVersion` provenance per leg.
- **`entryDate` stays the row's date field** — minted rows set `entryDate := position.openDate`; the entire date-keyed machinery (chunks, DOW, range ops, timeline) works without knowing the source.
- **`optionType` carried verbatim** — `positionLegsToSpread` re-derives it from the OCC id anyway; carrying it keeps minted legs self-describing for display/readers.

## Sequence / phases

- **SH-1** — types + guards + specs (single task). Blocks FE-1/FE-3/FE-4 (they consume the union member and the guard).

## Prior art / regression

- `PositionOptionLeg`/`PositionStockLeg` union precedent (same file); `isSpreadEntry` guard pattern in `shared/options-contract-contracts.ts`.
- Regression: `positionLegsToSpread`, `classifySpreadType`, `spreadRecordKey`, `legsSignature`, `rowsToMixedEntries` must behave **identically** on pick-doc legs — the union widen is additive only.

## Verify relay

- `npx jest shared/options-replay-contracts shared/spread-definition --coverage=false`
- `npx tsc --noEmit` — union consumers compile without new narrowing errors (display sites handled in FE).

## Risks / open seams

- `positionLegsToSpread`'s filter predicate types its result `PositionOptionLeg[]` while runtime admits minted legs — safe (reads shared fields only) but the predicate's declared type should be re-widened if it ever reads `PickDocDay` fields; pin with a spec asserting minted legs classify identically to equivalent pick-doc legs.

## Implementation notes (as-built)

- The filter predicate was re-widened to `PositionOptionLeg | MintedOptionLeg` as spec'd — `npx tsc --noEmit` stayed clean, but **`ngc` (strictTemplates) flagged real breakage** the tsc relay misses: both leg-rendering templates read `PickDocDay` fields off `kind === 'option'` narrows. SH-1 therefore landed per-variant narrowing helpers (`pickDocLeg`/`mintedLeg`/`stockLeg` + `as`-alias template arms) in `contract-list-picker` and `options-replay-contract-list-table`, including a first-pass minted cell arm (contractId/side/strike/expiration + `—` cells). FE-4's remaining work is badges/status chips on that arm, not a new arm.
- One spec fixture needed a signature tighten (`Partial<PositionLeg>` → `Partial<PositionOptionLeg>` in `contract-list-session.store.spec.ts`) — union spread typing, not a behavior change.
