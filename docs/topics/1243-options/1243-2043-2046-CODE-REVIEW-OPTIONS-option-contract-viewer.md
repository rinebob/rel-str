**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Issue:** #2043  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2046  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — FE-2: chooser instance inventory + pick wiring

## Verdict: PASS

Three axes ran in parallel over the task diff (chooser rewrite to
`loadInstances$` inventory, `strategy-position.adapter.ts`, `source`
discriminator + `contractListDocError` branch, `positionId` +
relaxed `legs` on `ContractListPositionRow`, `onInstancePick` flow,
specs). All three flagged the same design defect — pick switched the
page symbol before validating — and the thermo axis caught two more
real bugs reachable through the shipped path. All fixed in-gate;
the composite `rowKey` (#2047) was pulled forward because the picker
was already broken for same-openDate positions without it.

## Pass protocol

```text
First pass complete — 3 axes: 1 convergent major (symbol switch before
validate), 2 thermo majors (dead positionId/duplicate entryDate breaks
picker; empty-legs rows render nothing), 7 minors/nits.
Starting second pass.
Second pass complete — all findings verified fixed or consciously
deferred; no new findings; error paths re-examined (fetch fail → named,
empty → named via shared gate, stale doc → existing, chooser stream →
matches repo auth-gated posture).
Convergence: PASS — second pass clean; every shipped-path reachable bug
fixed in-gate; remaining items are nits/deferrals with owners.
```

## Axis summaries

### Standards — PASS after fixes

Service contracts verified (`listStrategyPositions$({instanceId})`,
`loadInstances$()` no-arg, `parseOccContractId` field use, `TradeSide`
lowercase values). Spec-mocked seams have real contract specs upstream.
The single major — switch-before-validate asymmetry vs `onContractListDoc`'s
documented invariant — fixed by delegating the resolved doc to the shared
`onContractListDoc` tail (validate → switch → load → picker).

### Spec — PASS

ACs 1–4 met with file:line evidence; AC5 green (chooser spec rewritten,
`?list=`/`?results=` specs updated to the instance return type and
passing). No gaps, no unsanctioned scope creep (the pulled-forward
surface is recorded in IMPL-FE §4's as-built note).

### Thermo-nuclear — PASS after fixes

The two structural catches were both live bugs, not style:
`positionId` shipped one task early while the picker still tracked
`entryDate` (Angular duplicate-key + collapsed selection on any
instance with two same-openDate positions), and empty-legs minted
rows rendered nothing at all (invisible until select-all). Both fixed.

## In-gate fixes (findings → remediation)

| Finding | Fix |
|---|---|
| Symbol switch before fetch resolves — failed/empty cross-symbol pick yanked the page (all 3 axes) | `onInstancePick` now ends `this.onContractListDoc(positionsToListUi(instance, res))` — fetch resolves first, the shared tail validates → switches → loads; also deletes the duplicated seq/error/empty tail (thermo minor) |
| `positionId` dead field + duplicate `entryDate` track/selection keys (thermo major) | **Composite rowKey pulled forward from #2047**: `contractRowKey(r)` = `entryDate` for pick rows (persisted blobs compatible), `${entryDate}#${positionId}` for minted rows — routed through `selectedRows`, `canAdd/RemoveChunk`, `pickKeys` (replaces `pickDates` at identity sites — date semantics stay `entryDate`), `toggleRow`, `toggleChunkAt`, `selectAll`, `invertSelection`, `selectStride`, `selectDates` (day → all its rows), `randomPick`, `selectDateRange`, `selectContains`, `applyDowPreset`, `add/removeChunk`, restore `keySet`, picker `track`/`checked`/`onToggle`, timeline ticks |
| Empty-legs minted rows render nothing (thermo major) | `@empty` fallback `<tr>` in the picker (selectable, "position has no leg data" — emits named rejection) + same fallback in the replay-list table |
| `side as TradeSide` unchecked string→enum (both axes) | `isTradeSide` type predicate — bogus sides drop the leg like unparseable contractIDs |
| Stale `legs ≥1` docblock contradicting the relaxation | Docblock rewritten: pick-doc ≥1 by producer invariant, minted may be empty → `missing-leg-data` |
| Dead `variant?.name ?? id` (isLiveManageInstance guarantees string) | `variant.name` direct in chooser + adapter; dead-path specs dropped |
| `let res;` untyped | `res: StrategyPositionsResponse` |
| Zero-position pre-check duplicated `contractListDocError` | Deleted — the shared tail names the same `Instance "{id}" has no positions` |

## Deferred / recorded items

- `source?:` stays optional (IMPL-FE §2's spec'd shape; sole consumer is the branched gate — absence = pick-doc).
- `legs` relaxation stays — required for the legs-absent row IMPL-FE §1 mandates; the thermo-suggested alternative (mint `no-selection` rows) would fabricate `legMisses` for a position that exists — position-row + `@empty` render is the honest shape.
- Chooser `toSignal(loadInstances$())` stream error has no named state — matches every auth-gated Firebase consumer in the repo; flagged for awareness.
- Spec fixture `as ManageInstance` casts omit required `mode`/`trigger`/`stopType` (nit — standard repo spec pattern).
- `ContractListChooser*` naming drift vs its new "Strategy instances" role — deferred to #2047/#2048 polish.
- **Remaining #2047 scope is now only:** row-derived timeline/coverage fallback (IMPL-FE §5 second bullet) — composite rowKey shipped here.

## Test evidence

- Touched suites: 233/233 — adapter 9, chooser 5, list-wiring (incl. new no-switch-on-failure + supersede + zero-position + cross-symbol), session store 62 (incl. 6 composite-key specs), picker (incl. same-date independent toggle + empty-legs fallback), emit/contracts/replay-table unchanged.
- `npx tsc --noEmit`: zero errors in touched files (14 known pre-existing in foreign `bulk-swing-sweep.ts`/`portfolio-dashboard.store.spec.ts`).
- Full suite: 24,941/24,941 green.
