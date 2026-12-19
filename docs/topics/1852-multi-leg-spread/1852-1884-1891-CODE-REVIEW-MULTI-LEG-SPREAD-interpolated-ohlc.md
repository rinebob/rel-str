**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1884  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1891  
**Domain:** MULTI-LEG-SPREAD  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# Code Review — Task #1891: FE loadPlotted spread branch + PlottedContract widen + spread.service + focusPlotted

## Verdict: PASS

Zero critical, zero major. Three minors + three nits, all advisory — none blocking. Axes run in-context (sub-agent backend unavailable — same fallback as #1887/#1890 reviews). Two spec-coverage gaps found in first pass and fixed before consolidation (`clearPlotted` mid-batch + all-items-failed chunk; chunking boundary 0/200/400).

## Axes

### Standards

- One transport seam: `getSpreadTimeSeriesBatch$` follows the same `defer`/`runInInjectionContext`/`httpsCallable`/`res.data` shape as `OptionsContractService` callable wrappers; request `{spreads}` matches `SpreadBatchRequest`; response mapped to `SpreadBatchResponse` — per-item `ok` discriminant drives record resolution. ✓
- Record-build triad (incoming-merge / prior-keep / new-queue) replicated for spreads with the correct per-arm differences (key = `spreadRecordKey(legs)`, parsed = `PlottedSpreadMeta`, entry preserves `e`'s spread/label payload). Duplication is honest — the arms differ in key derivation and meta construction; no forced abstraction. ✓
- `isSpreadMeta` — `'kind' in p` literal discriminant; `ParsedOccContractId` has no `kind` field. `parsed.contractID` read sites (`allDates` endpoints, `contextAnchor` symbol) compile unchanged because meta carries the same field names. ✓
- Template type-safety: `contractHeader` computed normalizes the header view (`'call'|'put'|'spread'`); the union is never read field-unsafe in the template — verified via `ng build` (angular-compiler template checking green). ✓
- Test conventions: `jest.fn`, `Subject`-gated async (no setTimeout timing), macrotask `flush()` per AGENTS.md, `{ provide: Functions, useValue: {} }` stubs per AGENTS.md's Firebase-token convention, no `as never`/`as any` fixtures. ✓
- No foreign hunks in the diff (`PROMOTE_TO_TRACKED` in constants.ts stripped from review scope; belongs to a foreign session).

### Spec (per-AC)

| AC | Verdict | Evidence |
|---|---|---|
| parsed union + meta fields + `data: PlottedSeriesResponse` | met | `PlottedSpreadMeta`/`isSpreadMeta`; `PlottedContract.parsed`/`.data` widened; `contractData`/`UnderlyingSignals.contractData` unioned |
| `isSpreadEntry` narrow, `spreadRecordKey` records, identical keep/merge/re-queue | met | spread arm in `loadPlotted` mirrors the contract triad; spec'd (keep-no-refetch, same-list union, error re-queue) |
| ≤200 chunked batch, per-item `spreadResultToPlottedData` → loaded/error, shared progress | met | `SPREAD_BATCH_MAX` loop after workers drain; `byIndex` resolution; `done/total` shared via `tick()`; spec'd (mixed progress `{done:1,total:2}`) |
| Remove/clear-during-flight guards apply identically | met | record-absence + `status==='loading'` guards; `plottedLoadProgress` null-check in `tick()`; spec'd (remove mid-batch, clear mid-batch) |
| `focusPlotted` bypass, `contractData` accepts `PlottedSeriesResponse` | met | spread arm orphans in-flight load + patches `contractData`=record data, `loading`/`error` from record; spec asserts zero `getHistoricalOptionsContract$` calls |
| `spread.service` shrunk to transport | met-as-intended (deviation) | service is transport-only; `submitSpreadRun$` retained `@deprecated` for the still-routed legacy `spread-viewer.store` — its deletion is #1893 scope |
| Feature specs: mixed load, chunking 0/1/200/201/400 → 0/1/1/2/2, per-item failure, mid-flight removal | met | 15 spread specs incl. chunk-boundary 0/200/400 + per-item fail + remove/clear mid-flight + all-items-fail |

- Focused-view intent ("page label path reads the meta label"): `contractHeader` → `{id: meta.label, type:'spread', strike:null, expiration:meta.expiration}` renders `{label} | SPREAD | {max-exp} | {len} | {obs}`; `plottedLabel` meta arm covers set chips; `dte` falls back to meta expiration; `parsedOccId` cannot leak (component checks the meta arm before the `parsed`/`data` fallback; stale contractData arm guarded by `'contractID' in data`). ✓
- Impl-notes deviation (already flagged pre-review): IMPL-FE §7's "all run/list/status code deletes" reads the letter more strictly than delivered — `submitSpreadRun$` stays because its only caller (`spread-viewer.store`, still routed) dies in #1893; deleting now would force touching FE-4 files. Judged defensible — service remains transport-only.

### Thermo-nuclear (Quality)

- `loadPlotted` is now ~235 lines across two fetch arms + a shared record-build loop. Long, but sequentially readable and each arm is internally uniform; extracting the triad would parametrize two genuinely different key/meta shapes — judgement call lands on "honest duplication" — **minor**, advisory.
- Progress race on overlapping `loadPlotted` calls: `tick()` closure can overwrite a newer call's `{done,total}` — **pre-existing shape** (contract arm had identical exposure); not a new hole. DR note only.
- `strike: NaN` — deliberate sentinel per IMPL (FE-3 span-marker suppression hook); documented at the read site. Acceptable — alternatives would churn `PlottedChartContract`'s type contract for a value FE-3 will suppress anyway.
- `...(focused? {contractData,loading} : {})` conditional spreads inside `patchState` — slightly clever but commented and consistent across the three sites. **Nit.**
- `.pop()!` on `legs.map(expiration).sort()` — `!` justified by the emit contract (≥2 legs always); a defensive `?? ''` buys nothing real. **Nit.**
- Test quality: specs assert store state + service-call surface only (no internals), `Subject` gates are deterministic under the macrotask flush, fixtures typed to the real wire shapes.

## Findings

| Sev | Finding | Disposition |
|---|---|---|
| minor | `submitSpreadRun$` retained `@deprecated` — literal IMPL §7 says delete; kept for still-routed legacy caller | recorded deviation; dies with spread-viewer.store in #1893 |
| minor | `loadPlotted` ~235 lines — two-arm structure is honest duplication but approaches extraction pressure | advisory — revisit if a third arm ever lands |
| minor | progress counter shared-shape race across overlapping `loadPlotted` calls (pre-existing, not new exposure) | noted; not this task's scope |
| nit | `.pop()!` non-null assert on leg expirations | emit contract guarantees ≥2 legs |
| nit | conditional-spread inside `patchState` (3 sites) | readable, commented |
| nit | `occIdInput` untouched on spread focus — textarea keeps prior lines (no render leak; `parsedOccId` gated out by meta-first check) | FE-3 label/chip polish scope |

## Test results

- `npx jest` (full repo): **360 suites / 23,793 tests — all green**.
- Feature spec standalone re-run after additions: **75/75** (15 spread specs: record creation, meta expiration=max-leg, keep-no-refetch, same-list union, per-item fail, whole-call fail, error re-queue, chunking 0/200/400/201→2, mixed progress, remove/clear mid-flight, all-items-fail, focusPlotted bypass).
- `npx tsc --noEmit` clean in scope (pre-existing foreign errors in `scripts/bulk-swing-sweep.ts` + `portfolio-dashboard.store.spec.ts` — unmodified files, other sessions' commits).
- `ng build --configuration development` green — template type-checking verified.

## Pass protocol

```text
First pass complete — found 2 spec-coverage gaps (clearPlotted mid-batch; all-items-failed chunk) + chunk-boundary cases 0/200/400 missing vs AC's 0/1/200/201/400 — all added and green; 3 minors + 3 nits recorded.
Second pass complete — re-checked every AC against code+spec evidence and every hunk against the three axes; no new findings; coverage confirmed across the whole diff.
Convergence: PASS — axes converged; all ACs met or met-as-intended with a documented, adjudicated deviation.
```
