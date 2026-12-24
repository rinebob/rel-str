**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2035  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Implementation Plan — FE: Strategy instances as the chooser's list source

## Architecture overview

```
st-strategy-instances            listStrategyPositions callable
      │                                   │
loadInstances$ (strategy-manage      Position[] {open+closed,
   service — uid-scoped, filtered,    legs[contractID…openDate]}
   createdAt desc)                          │
      │                             positionsToListUi() adapter — NEW
      ▼                                   ▼
ContractListChooser ── pick ──►  OptionsContractListUi
(instance rows: id, runState      {source:'strategy-instance',
 badge, symbol, variant)           rows: minted ContractListPositionRow[]}
      │                                   │
      └── cross-symbol ──► switchSymbolForDoc (existing)
                                      ▼
                    ContractListSessionStore.loadListDoc
                    (source-branched validation + composite rowKey)
                                      │
                    Picker rows/chunks/lines (minted-leg arm)
                                      │ send
                    rowsToMixedEntries (unchanged arms —
                    minted legs flow through existing readers)
                                      ▼
                    emitEntriesToChart → loadPlotted spread branch
                    (+ openDate chunking → per-chunk startDate)
```

One new adapter produces the session's existing `OptionsContractListUi` shape — everything downstream (selection, chunks, emit, picker) consumes a shape it already knows.

## Boundary

**In scope:** chooser inventory swap + instance rows, positions fetch + adapter, session store source-branching + composite row keys, picker minted-leg render arm + position-status badges, `loadPlotted` openDate→startDate chunking, verify script, specs.

**NOT in scope:** shared types (SHARED blueprint owns `MintedOptionLeg`/union/guard); any BE/callable change (both endpoints exist and already accept what we send); `?list=`/`?results=` deep links (untouched); legacy `spread-lists` docs; write/edit of instances or positions.

## Files

```
src/app/features/savant-trader/utils/strategy-position.adapter.ts          — NEW: Position→minted row, positions→listUi, rowKey
src/app/features/savant-trader/utils/strategy-position.adapter.spec.ts     — NEW
src/app/features/savant-trader/components/contract-list-chooser/contract-list-chooser.component.{ts,html,spec.ts} — modified: instance inventory rows
src/app/features/savant-trader/pages/option-chart/option-chart-list.service.ts — modified: instance pick → positions fetch → adapter → session
src/app/features/savant-trader/stores/contract-list-session.store.ts       — modified: source-branched validation, composite rowKey selection
src/app/features/savant-trader/stores/contract-list-session.store.spec.ts  — modified
src/app/features/savant-trader/utils/contract-list-emit.util.ts            — modified: minted-row emit (markerDates incl. closeDate), rowKey
src/app/features/savant-trader/utils/contract-list-emit.util.spec.ts       — modified
src/app/features/savant-trader/components/contract-list-picker/contract-list-picker.component.{ts,html,spec.ts} — modified: minted-leg arm, status/closeDate badges
src/app/features/savant-trader/stores/plotted-contracts-feature.ts         — modified: spread branch chunks by openDate → startDate
src/app/features/savant-trader/stores/plotted-contracts-feature.spec.ts    — modified
src/app/features/savant-trader/backtest/common/options-replay.types.ts     — modified: OptionsContractListUi += source, rows widen, pickDocMeta optional-for-minted
functions/scripts/verify/strategy-lists-1963-emit-qa.{ts,md}               — NEW: prod-read instance→positions→entries QA
functions/scripts/verify/{README.md,run-all.ts}                          — modified: register verify script
```

## Modules

### 1. `utils/strategy-position.adapter.ts` — `mintedPositionToRow` + `positionsToListUi` + `mintedRowKey` (new)

- `mintedPositionToRow(p: Position): ContractListPositionRow` — `entryDate := p.openDate`; `legs := p.legs.map(mintedLeg)` where `mintedLeg` maps `contractID→contractId`, `side→TradeSide`, `openDate/closeDate/quantity/premium/outcome` verbatim, `minted: true`; `repeatsPrevious := false`. Carries `positionId` for the composite key (row-level extra field — see rowKey). **`optionType` is derived via `parseOccContractId(contractID)`, not carried verbatim** — the OCC id is authoritative; a stored `type` that disagrees must not leak into the leg (review #2044 finding).
- `positionsToListUi(instance: ManageInstance, res: StrategyPositionsResponse): OptionsContractListUi` — `listId := instance.id`; `symbol := instance.symbol`; `templateId := instance.variant?.name ?? instance.id`; `status := 'success'`; `source := 'strategy-instance'`; `rows` = all positions sorted openDate asc; `legMetas := []`; `pickDocMeta := undefined` (timeline derives window from rows — see store module).
- `mintedRowKey(row): string` — `${entryDate}#${positionId}` for minted rows; contract rows keep bare `entryDate` (persisted selections in `rs-optlist` blobs stay compatible).
- Positions lacking `legs` entirely (stale-deploy shape) map to a row variant that emits a named rejection rather than silently dropping — surface as `kind:'position'` with empty-legs handling at emit (rejection reason `unsupported-spread` family or a new `missing-leg-data`).

### 2. `options-replay.types.ts` — `OptionsContractListUi` widen (modified)

```ts
export interface OptionsContractListUi {
  // …existing fields unchanged…
  /** List provenance — 'contract-list' (default) or 'strategy-instance'
   *  (positions minted by a strategy instance). Drives validation +
   *  picker rendering branches; absent reads as 'contract-list'. */
  source?: 'contract-list' | 'strategy-instance';
}
```

`rows`/`legMetas`/`pickDocMeta` types unchanged — minted rows are `ContractListPositionRow` with the widened `PositionLeg` union (SHARED-1).

### 3. `contract-list-chooser.component` — instance inventory (modified)

- Inventory input swaps `svc.recentLists$()` → `StrategyManageService.loadInstances$()` (reuse wholesale: uid-scoped `where('userId','==',uid)` + `isLiveManageInstance` filter + `createdAt` desc — all non-deleted runStates listed, per grill decision).
- Row renders: instance `id` (self-describing `{SYM}-{SPREAD}-{DTE}-{ΔLEGS}-{STOP}`), `runState` badge (UNSTARTED/ACTIVE/STOPPED), `symbol`, `variant.name`, `createdAt`. Sort stays symbol asc → date desc for scan consistency, or keep service order — impl picks one, both defensible; default: service order (newest first).
- Pick emits the instance (not a doc id) — the page's `onContractListDoc` path gains a sibling `onInstancePick(instance)`.

### 4. `option-chart-list.service.ts` — instance-pick flow (modified)

- `onInstancePick(instance)`: `switchSymbolForDoc(instance.symbol)` first (existing cross-symbol rule) → `listStrategyPositions$({ instanceId: instance.id })` (via `OptionsStrategyService`) → `positionsToListUi` → `listStore.loadListDoc(ui)` → open picker (existing `openPicker` path).
- Errors ride `listError`: fetch failure → `"Positions for instance {id} failed to load: {msg}"`; zero positions → `"Instance {id} has no positions"`; validation errors name the doc-style message ("has no positions" family).
- `?list=`/`?results=` handlers untouched — they bypass the chooser entirely.
- **As-built note (FE-2, #2046):** shipped as spec'd — chooser inventories `loadInstances$()` (service order, createdAt desc; symbol-filtered default + All-symbols widen), restricted to `lastFiredAt`-bearing instances at QA — unfired ⇒ zero positions ⇒ the pick can only error, so dead rows never surface (prod-verified: exactly the 13 position-bearing instances carry the stamp), rows render id/runState badge/symbol/variant.name/createdAt, pick closes with the instance. `onInstancePick` rides `listDocReqSeq` so a pick invalidates an in-flight `?list=`/positions fetch, then delegates to `onContractListDoc` — fetch resolves before any page switch (a failed/empty cross-symbol pick never yanks the page; review fix). **Pulled forward from #2047:** `strategy-position.adapter.ts` (§1), `OptionsContractListUi.source` (§2), the `contractListDocError` source branch (§5 first bullet), and — after review caught the picker's duplicate-`entryDate` track/selection collapse — the **composite `rowKey`** (§5) as `contractRowKey(r)` in shared contracts, routed through every selection site (pick-doc keys stay `entryDate`; persisted blobs compatible). `ContractListPositionRow.legs` relaxed from the non-empty tuple to `readonly PositionLeg[]` (§1's "empty-legs handling at emit"), and both row templates gained an `@empty` "position has no leg data" fallback. **Remaining in #2047:** the row-derived timeline/coverage fallback (§5 second bullet) only.

### 5. `contract-list-session.store.ts` — validation + composite keys (modified)

- `loadListDoc` validation branches on `list.source === 'strategy-instance'`: symbol-match check unchanged; `legMetas`/`pickDocMeta` requirements skipped (minted lists carry neither); "contains no pick rows" → "instance has no positions".
- `pickDocMeta`-dependent computeds (`timeline`, coverage/provenance readouts) fall back to a **row-derived window** (`min/max entryDate`) when meta is absent — honest window, no fabricated gridVersion; the chunks tab works identically.
- Selection key: every `sel.has(r.entryDate)`/`toggleRow(r.entryDate)` site routes through `rowKey(r)` — `entryDate` for contract rows (persisted blobs compatible), `${entryDate}#${positionId}` for minted rows. Prevents same-openDate positions collapsing into one checkbox. Persisted `selectionKeys` carry composite keys fine (they're opaque strings).
- **As-built note (FE-3, #2047):** shipped as spec'd with one location correction — the `pickDocMeta`-dependent computeds (`timeline`, provenance span) live in `contract-list-picker.component.ts`, not the session store (the store validates but holds no meta-derived view computeds). `docWindow` = `pickDocMeta ?? min/max entryDate over rows` (positions carry no `legMisses`, so the honest window is the row span — no fabricated firstDate/lastDate); `timeline` consumes `docWindow` so chunks-tab ticks and the chunk span render identically for minted docs; provenance shows `lo → hi` alone when meta is absent (no fabricated picks/misses/grid). Everything else in §5 shipped under #2046 (source-branched validation + `contractRowKey`).
- **As-built note (FE-3 QA round, #2047 / QA #2072):** three user findings fixed in-gate — (a) provenance fields gained per-field labels (`strategy {id} · symbol {SYM} · generated {date} · positions|window {lo} → {hi}`) — bare values were unreadable; (b) `TimelineTick` gained `dx` — same-openDate positions stacked on one pixel, so same-date tick groups now fan horizontally (±6px/step centered); `track` moved `t.date`→`t.key` (= `contractRowKey`) at review since minted docs legitimately carry dup dates; (c) `.picker-back` gained `margin-left: 8px` (flush against the dialog edge — #1892 F5 chrome landing here).

### 6. `contract-list-emit.util.ts` — minted emit arm (modified)

- `rowsToMixedEntries` buckets flow through existing arms — minted legs satisfy `positionLegsToSpread`'s field needs; single-option-leg minted rows emit `PlottedContractEntry` as today.
- `markerDates` for minted spread entries: `[openDate]` + `closeDate` when present (closed positions span open→close).
- Rejection paths: rows with no usable legs → named reason (`missing-leg-data`); non-classifiable/stock-leg sets ride existing `unsupported-spread`/`stock-legs`.
- `rowEmitKey`/`legsSignature`/`toPairLines`/`singleOptionLeg` need no changes (minted legs carry `kind/contractId/side`).
- **As-built note (FE-1, #2045):** shipped as spec'd — closeDate markers land on BOTH the contract and spread arms (a closed single-leg minted position also spans open→close), `missing-leg-data` joined `RejectedReason` + the load service's label switch ('position has no leg data'), and `singleOptionLeg`/`legsSignature` gained `legs`-absent guards (typed non-empty, but minted-source rows can arrive legs-less — degrade, never throw).

### 7. `contract-list-picker.component` — minted-leg render arm (modified)

- `leg.minted` rows render a compact cell set: contractId, `CALL`/`PUT`, `BTO`/`STO`, strike, expiration, qty; the 9 snapshot cells (underlyingClose/delta/iv/mark/bid/ask/volume/OI/dte) render `—` — absent data shown as absent, never fabricated. **As-built note (SH-1):** the narrowing helpers (`pickDocLeg`/`mintedLeg`/`stockLeg`) and a first-pass minted arm already landed in SH-1 — strictTemplates required them to keep `ngc` green after the union widen. This task adds the polish layer: qty cell, position `status` chip + `closeDate` on the row, and matching arms in the picker's minted path (picker landed the arm; verify cell parity with the IMPL).
- Row-level: position `status` chip + `closeDate` when closed (positions carry no repeatsPrevious/↻ badge).
- **As-built note (FE-4, #2048):** shipped as spec'd — `ContractListPositionRow` gained `positionStatus` (`MintedPositionStatus` literal union mirroring FE `OptionsPositionStatus` values — shared/ can't import the FE enum; enum members assign to their literal type verbatim) + `closeDate` (latest leg closeDate = the position's close event); the adapter mints both. Minted leg cells render `type-badge` (CALL/PUT, uppercased — `OptionType` values are lowercase) beside `side-badge`, and `qty-badge` `×N` only when the ledger carries `quantity` (absent stays absent, never 1). Status chip + `· {closeDate}` render on the first leg row AND on the empty-legs fallback row (a legless position still has a lifecycle); the date gates on `row.closeDate` presence only — a neutral separator-date reads honestly for every status, including partially-closed `COVERED_CALL_OPEN`/`ASSIGNED_HOLDING_SHARES` (review-pass in-gate change: the original `closed {date}` wording claimed more than the data does). `OPTIONS_POSITION_STATUS_LABELS` is keyed by `MintedPositionStatus`, so the picker needs no cast and enum↔union drift fails compile in both directions. Pick-doc rows mint neither field — zero badge/chrome leak (spec-pinned). QA F1 added derivable cells in-gate: Und. Close joins the chart's `underlyingBars` by entryDate (picker injects the root viewer store), DTE = `daysBetween(entryDate, expiry)` per leg (calendar-day parity with pick-doc `dte`), and the leg's `premium` renders as `@{price}` — a fill, not a snapshot mark. The 7 remaining snapshot cells (Δ/IV/mark/bid/ask/vol/OI) need a per-contract quote join → follow-up task #2089 under this Blueprint. QA F2–F4 added: `netCost` mints `Position.netCost` → `net ±$` chrome on the first leg + legless fallback; `capitalRequired` mints `Position.capitalRequired` → a last `Capital` column rendering on the first leg row only (blank below — entry/dow precedent; `—` on pick-doc rows); and the chooser dropped `toSignal`'s `[]` seed so pre-emission reads `undefined` → a `dse-spinner` loading state instead of a one-cycle "No strategy instances found" flash. QA F5 (expired-but-OPEN chip) is ledger truth — routed to BUG #2096, not a render defect.

### 8. `plotted-contracts-feature.ts` — openDate chunking → startDate (modified)

- The spread branch's ≤200 chunker gains a first partition key: group spread records by `openDate` → one batch call per distinct openDate with `startDate := that openDate` (top-level `SpreadBatchRequest.startDate`; per-spread `SpreadDefinition.startDate` also set — harmless if SA ignores it, and a later verify can confirm honoring).
- `openDate == null` records group into one startDate-less call (current behavior).
- Applies to **all** spread sends — contract-list sends get the same position-open anchoring for free.

## Contracts

- `listStrategyPositions(request: {instanceId?, status?}): {openPositions, closedPositions}` — existing callable, unchanged. `Position.legs` optional on stale deploys → named rejection, never a fabricated leg.
- `st-strategy-instances` read — existing uid-scoped rules; no rules change.
- `SpreadBatchRequest.startDate` (top-level) — already validated (`YYYY-MM-DD`) + forwarded by the callable; FE just starts sending it per openDate chunk.
- `OptionsContractListUi.source` — additive optional field; all existing producers default to `'contract-list'`.

## Decisions

- **Adapter synthesizes `OptionsContractListUi` (not a union/session redesign)** — one seam, zero downstream churn; rows carry `minted` legs so display sites still discriminate honestly. Rejected: fabricating `PickDocDay`/`PickDocMeta` (fake Greeks + fake grid provenance).
- **Reuse `loadInstances$` wholesale** — uid scope, malformed-doc filter, sort already correct; a second listing path would drift.
- **Composite row key `${entryDate}#${positionId}` for minted rows** — same-openDate positions must select independently; contract rows keep bare `entryDate` (persisted selections unchanged). Rejected: entryDate-only keys (same-day positions unselectable individually).
- **Timeline derives window from rows when `pickDocMeta` absent** — honest (the row window IS the position window) vs fabricating `coordinate`/`gridVersion`.
- **`templateId` = `variant.name` fallback `instance.id`** — drives the `{openDate} {templateId}` spread label; the instance id already self-describes `{SYM}-{SPREAD}-{DTE}-{ΔLEGS}-{STOP}`.
- **openDate chunking for startDate** — exact per-position series start; cost is N calls for N distinct openDates within a send (each ≤200 spreads). A daily-cadence send spanning many open dates multiplies calls — accepted at grill over min-only (pre-open noise).

## Sequence / phases

to-tickets cuts tasks from this:

1. **FE-1** — emit arm + adapter types consumption (Blocked by: SHARED-1)
2. **FE-2** — chooser instance inventory + badges + pick wiring (Blocked by: none)
3. **FE-3** — positions fetch + adapter + session source-branch + composite keys (Blocked by: SHARED-1)
4. **FE-4** — picker minted-leg arm + status/closeDate badges (Blocked by: FE-3)
5. **FE-5** — `loadPlotted` openDate→startDate chunking (Blocked by: none)
6. **FE-6** — verify script `strategy-lists-1963-emit-qa` + docs/changelog (Blocked by: FE-1, FE-3)

## Prior art / regression

- `contract-list-emit.util.ts` + `.spec.ts` (#1890) — the emit contract to mirror; minted fixtures beside contract-list fixtures.
- `option-chart-list.service.ts` deep-link + results-narrow flows — untouched, must stay green (`option-chart-list.spec.ts`).
- `spread.service.ts`/`plotted-contracts-feature.ts` spread arm (#1891) — chunking prior art; `multi-leg-spread-1890-emit-qa.ts` — verify-script model.
- `strategy-manage.service.loadInstances$` + `options-strategy.service.listStrategyPositions$` — consumed verbatim.

## Verify relay

- `npx jest src/app/features/savant-trader --coverage=false`
- `npx tsc --noEmit`
- `npx tsx functions/scripts/verify/strategy-lists-1963-emit-qa.ts` — real prod instance → positions → entries mapping; asserts each position classifies to the expected entry type and rejection reasons name themselves (read-only).

## Risks / open seams

- **Same-openDate collision** — handled via composite rowKey; pin a spec with two positions sharing openDate.
- **Call-count scaling** — a send spanning N openDates issues N batch calls (each ≤200). Watch real sends; if pathological, revisit bucketing (weekly) or per-spread startDate honoring.
- **`loadInstances$` doc-shape filter** — malformed/ad hoc docs drop silently (manage-page semantics, reused deliberately).
- **Position rows vs no-selection rows** — minted lists never produce `no-selection` rows; the picker's marker row arm just never triggers for this source.
