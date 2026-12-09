**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1857  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Domain:** MULTI-LEG-SPREAD  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Implementation Plan — SHARED: Spread entries, batch types, and normalization

## Architecture overview

Spread items ride the existing plotted-contract pipeline, so shared work is two things: **widen `PlottedEntry` with a spread variant**, and **define the SA batch contract** (`partnerSpreadTimeSeriesBatch`) that the new BE callable proxies. All mapping/classification helpers that both BE and FE could need live here too — position legs → `SpreadDefinition`, leg-set → `SpreadType` classification, leg-set signature (internal record key), and spread batch item → contract-shaped series response normalization.

## Boundary

**In scope:** `shared/options-contract-contracts.ts` (`PlottedEntry` variant, `PlottedSeriesResponse` common data shape), `shared/spread-contracts.ts` (OHLC fields, envelope fields, batch types, deletions), a new shared util module for leg→definition/classify/signature/normalize helpers.

**NOT in scope:** any FE store/fetch code (`loadPlotted` branching is FE), the callable/proxy itself (BE), `PartnerEndpointPath` (lives in `functions/src/types/partner.ts` — BE owns the enum), Firestore doc shapes (none persist), parsing into `ParsedObservation` (existing `parseObservations` handles the normalized rows).

## Files

```
shared/options-contract-contracts.ts   — modified: PlottedEntry gains spread variant; add PlottedSeriesResponse common shape
shared/spread-contracts.ts             — modified: SpreadObservation += open/high/low; SpreadTimeSeriesResponse += envelope; +batch req/res; delete dead types
shared/spread-definition.utils.ts      — NEW: legs→SpreadDefinition, classifySpreadType, spreadRecordKey, spreadLabel, spreadResultToPlottedData
```

## Modules

### 1. `shared/options-contract-contracts.ts` — `PlottedEntry` + `PlottedSeriesResponse` (modified)

```ts
/** A (openDate, contractId) pair — one plotted contract. */
export interface PlottedContractEntry {
  contractId: string;
  openDate: string | null;
  markerDates?: string[];
}

/** A multi-leg position row — one plotted spread. `legs` are the concrete
 *  option legs already resolved on the contract-list position row;
 *  `label` is the display name ({openDate} {templateId}); `key` is the
 *  internal leg-set signature used as the record key (never displayed). */
export interface PlottedSpreadEntry {
  spread: {
    symbol: string;
    legs: SpreadLeg[];
    spreadType: SpreadType;
  };
  openDate: string | null;
  markerDates?: string[];
  label: string;
}

export type PlottedEntry = PlottedContractEntry | PlottedSpreadEntry;
export const isSpreadEntry = (e: PlottedEntry): e is PlottedSpreadEntry => 'spread' in e;
```

`PlottedSeriesResponse` — the common stored-data shape `PlottedContract.data` widens to: `{ok, symbol, series: HistoricalOptionsContractV2Observation[], startDate, endDate, ohlcMethod?, ohlcDisclaimer?, contractLength?}`. `PartnerHistoricalOptionsContractV2Response` is a superset and stays assignable; spread batch items normalize to this shape.

### 2. `shared/spread-contracts.ts` — OHLC + batch + deletions (modified)

- `SpreadObservation` += `open?: string; high?: string; low?: string` (formatted strings, all-or-nothing per observation — same convention as contract V2).
- `SpreadTimeSeriesResponse` += `ohlcMethod?: 'interpolated'; ohlcDisclaimer?: string; contractLength?: string`.
- New:
```ts
export interface SpreadTimeSeriesBatchRequest {
  spreads: SpreadDefinition[];
  startDate?: string;
  endDate?: string;
}
export interface SpreadTimeSeriesBatchItem =
  | ({ index: number; ok: true } & SpreadTimeSeriesResponse)
  | { index: number; ok: false; error: string; code?: string };
export interface SpreadTimeSeriesBatchResponse {
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  results: SpreadTimeSeriesBatchItem[];
}
```
(Exact wire names to verify against SA's deployed batch response — `av-proxy-api` discovery doc — before impl; field-for-field passthrough is the rule, no renames.)
- **Delete:** `Spread`, `SpreadStatus`, `SubmitSpreadRunRequest`, `SubmitSpreadRunResponse`, `SpreadRunStatus`, `SpreadJobStatus`, `SpreadListDoc` — the run/list machinery that consumed them is deleted in this thread. Verify `SpreadType.CUSTOM` has no remaining readers (SA validates only the four named shapes) — remove it too if clear.

### 3. `shared/spread-definition.utils.ts` — new util module

- `positionLegsToSpread(legs: PositionLeg[], symbol: string, dates?): { definition: SpreadDefinition } | { reject: 'no-option-legs' | 'contains-stock-leg' | 'non-classifiable' }` — takes the full `PositionLeg` union so stock legs reject by name (caller drops stock legs upstream, so presence here is a reject, not a strip); maps `contractId`→`optionType` (OCC parse is authoritative) + `strike`/`expiration` verbatim + `side`→`direction` ('long'/'short'); rejects 0-option-leg sets, stock-containing sets, and unclassifiable option-leg sets. *(as-built: input widened from `PositionOptionLeg[]` to `PositionLeg[]` and `contains-stock-leg` added — a stock leg can't be rejected by name if the signature can't receive it.)*
- `classifySpreadType(legs): SpreadType | null` — vertical (2 legs, same type+exp, different strikes), straddle (2 legs, same strike+exp, call+put, same direction), strangle (same as straddle, different strikes), iron_condor (4 legs: 2 calls + 2 puts, same exp). Returns null → caller surfaces 'unsupported spread shape' rejection. SA validates against the declared type — classify must match SA's rules; verify against SA's `spread-time-series-discovery` doc during impl.
- `spreadRecordKey(legs): string` — deterministic leg-set signature (side+contractId join, canonical sort) — internal `plottedContracts` key only, never rendered.
- `spreadLabel(openDate, templateId): string` — `'2026-06-01 QQQ-CDS-…'` interim label.
- `spreadResultToPlottedData(item: SpreadBatchItemSuccess): PlottedSeriesResponse` — `mark`/OHLC/greeks **string passthrough** (SA emits strings — no conversion; absent stays absent, never zeroed), `bid`/`ask` passthrough, `iv`/`volume`/`openInterest`/legacy `price` absent; envelope `ohlcMethod`/`ohlcDisclaimer`/`contractLength` passthrough so `chartOhlcDisclaimer` dedupe works unchanged. *(as-built: signature is `(item)` — the `key`/`entry` params in the draft were leftovers; the response shape carries neither.)*

## Contracts

The only cross-area surface — both sides import from `@options-contract/contracts` / `@spread/contracts`:

- FE emits `SpreadTimeSeriesBatchRequest` → BE callable → SA POST body `{spreads: SpreadDefinition[], startDate?, endDate?}` (each definition: `{spreadType, symbol, legs[], entryDate?, startDate?, endDate?}` — verify the exact SA request member names against the discovery doc).
- BE returns `SpreadTimeSeriesBatchResponse` verbatim — results ordered by request index; FE distributes by `index`.

## Decisions

- **`PlottedEntry` becomes a discriminated union** (contract | spread) — over adding optional fields to one interface: callers narrow with `isSpreadEntry`, contract callers can't silently see a spread record.
- **Spread data normalizes at insert into the common series shape** — over widening every downstream type: `parseObservations`, candle builder, `chartOhlcDisclaimer` all stay untouched.
- **Leg classification rejects, never guesses** — over a `custom` fallback: SA has no `custom` shape; an unclassifiable leg set is a rejected entry with a named reason.
- **Internal key = leg-set signature** — over concatenated ids for display: the key must be deterministic for `loadPlotted`'s dedupe (same leg set, more pick days = same record, unioned markers).

## Sequence / phases

Single phase — pure type/util work, no cross-area blocker (BE/FE can start in parallel; both import the finished shared shapes).

1. Widen `PlottedEntry` + add `PlottedSeriesResponse`.
2. `SpreadObservation`/`SpreadTimeSeriesResponse` field adds + batch types + dead-type deletions.
3. `spread-definition.utils.ts` — all five helpers (pure functions, heavily spec'd).

## Prior art / regression

- `shared/options-replay-contracts.ts` — `PositionOptionLeg` is the source leg shape; `v1PickToPosition`/`positionRepeatsPrevious` show the codebase's narrow/normalize idiom.
- `shared/options-contract-contracts.ts` — string-typed observation fields (`mark?: string` etc.) are the established wire convention; normalization must produce strings, not numbers.

## Verify relay

- `npm run build:shared` clean; `cd functions && npx tsc --noEmit` and FE `npx tsc --noEmit` resolve all union narrowing.
- `npx jest shared` (or spec path) — classification truth table (each named shape + rejects), signature stability/order-independence, normalization field mapping.

## Risks / open seams

- **SA batch wire shape** — request member names and per-item failure fields come from the SA discovery doc; record any mismatch found during impl as a contract deviation.
- **`repeatsPrevious` rows** — consecutive position rows with identical legs collapse into ONE spread entry with unioned `markerDates` (same dedupe semantics as `rowsToPlottedEntries`); a row sequence that legs-roll mid-window produces multiple spread entries.
