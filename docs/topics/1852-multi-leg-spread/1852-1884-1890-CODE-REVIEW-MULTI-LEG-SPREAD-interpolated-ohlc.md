**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1884  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1890  
**Domain:** MULTI-LEG-SPREAD  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# Code Review — Task #1890: FE contract-list emit widening + picker send path + load-service widening

## Verdict: PASS

Zero critical, zero major, zero minor open. One minor fixed in review (`singleOptionLeg` duplication). Two minor advisories + five nits recorded, none blocking. Axes run in-context (sub-agent backend unavailable — same fallback as #1887/#1909 reviews).

## Axes

### Standards

- Send shape: one entries channel end-to-end — `sendSelectedEntries()` → `ContractListPickerData.onSend(RowsToEntriesResult)` → `emitSessionEntries` → `emitEntriesToChart(entries, {carryRejections})`. Zero stale callers of the removed `sendSelected`/`emitSessionLines`/`pickRowsOf`/`rowsToPlottedEntries` (grep + tsc verified); v1 row types confined to the converter shim exactly as designed. ✓
- Module docstrings updated in lockstep (emit util, session store, table, picker, services) — every changed semantic names #1890. ✓
- Test conventions followed: `jest.fn`, `await new Promise(r => setTimeout(r,0))` flushes (no `fakeAsync` for native await), decorator-free store specs, no `jasmine.*` APIs, no type-erased fixtures in new test code. ✓
- Feature-state convention: all selection/emit state stays in `contract-list-session.store` — components stay dumb views. ✓
- Contract baseline: no new SDK calls — the converter only widened row shapes (casts match the file's existing `as PickDocMeta` convention); the callable seam is untouched. ✓
- nit — `pickRows` computed in the session store kept its name while now returning position rows incl. multi-leg (Mysterious Name drift; renaming ripples to `selectContains` + specs — deferred).
- nit — `onListSend` on the component is now a pass-through alias of `emitSessionEntries` (Middle Man, retained deliberately as the spec seam — documented on the member).
- nit — reject→reason collapse `res.reject === 'non-classifiable' ? 'unsupported-spread' : 'stock-legs'` is non-exhaustive over `SpreadLegsRejectReason`; all three current reasons map correctly (`no-option-legs` + `contains-stock-leg` → `stock-legs`) but a future reason would silently land on the stock label.
- nit — `as PositionLeg` fixture cast in the picker spec's `optionLeg` helper; the chooser spec fixture pairs `legMetas: []` with a present `pickDocMeta` (the converter guarantees they move together — harmless in isolation).

### Spec

| AC | Status |
|---|---|
| `contract-list-emit.util` maps by leg count (spread entry / contract entry / named rejections) | met — `rowsToMixedEntries` buckets on `c:{contractId}` / `s:{spreadRecordKey}` / `r:{legsSignature}`; leg-set unioned `markerDates`, `spreadLabel(openDate, templateId)`; `stock-legs` + `unsupported-spread` rejections collapse per distinct set. 13-test emit spec |
| Session store + picker → `PlottedEntry[]` routed via `emitEntriesToChart` | met — single entries channel (deviation documented in IMPL-FE "Implementation notes": the AC's "keep lines for contract sends" alternative was declined — textarea `emitLinesToChart` survives for paste/generator only) |
| `retargetUnderlying` reads `e.spread.symbol`; `RejectedReason` += 2 + labels | met — retarget branch was already union-aware (#1885), now pinned by a foreign/domestic spread spec; both labels asserted |
| Textarea rewrite emits contract lines only | met — `isSpreadEntry(e) → []` in the flatMap; mixed-send spec asserts contract-only output |
| Specs green; contract sends regression-identical | met — 193 suites / 4015 tests; regression pins assert identical `date,id` lines, identical `PlottedContractEntry` shapes, identical textarea rewrite |

TEST-FE coverage: every FE-1 item traced — emit-unit matrix (13 tests), retarget foreign/domestic, textarea drop, `rejectionReasonLabel`, results-narrow remap carrying `skipLargeConfirm`+`carryRejections`, store-level spread/stock-leg sends. Coverage nit — `emittedLines`'s spread preview (`date,{label}`) has no direct assertion.

### Thermo-nuclear

- FIXED IN REVIEW (minor) — the `legs.length === 1 && legs[0].kind === 'option'` narrowing was duplicated inline in `option-chart-replay.service.ts` alongside the emit util's private `singleOptionLeg`; the predicate is now exported and reused.
- minor (advisory) — the picker's Lines tab has a **Copy** button; with spread rows selected it now yields `date,{label}` lines that can't round-trip through the textarea (`invalid-contract` rejects). The failure is self-correcting via the rejection notice, and filtering copy ≠ preview would break the preview-mirrors-send contract — flagged, not fixed.
- minor (advisory) — a v1 list doc *without* `pickDocMeta` now converts to `rows: []` rather than exposing raw v1 rows: the coordinate can't be fabricated, and the writer contract stamps meta on every success doc so the edge is corrupt-doc territory. The session path names it ("no pick metadata"); the backtest table renders empty rows silently for such a doc.
- nit — spread preview lines duplicate the date (`2026-06-01,2026-06-01 pcs-30`) since the label embeds `openDate`; cosmetic, kept so preview lines stay `date,token`-uniform.
- nit — `uniqueCount` counts rejected leg sets as "unique entries" (selection-entity semantics; spec pins the current count).
- Dr. Reed lens — the dual key vocabulary (`legsSignature` for rejects, `spreadRecordKey` for classifiable sets) looks redundant but partitions identically (contractId ↔ optionType/strike/expiration/direction is bijective) and intentionally ties emit-bucket identity to the #1891 plotted-record key. `pickDocMeta`-as-derived-aggregate is the right seam — readouts that don't need leg granularity keep working while per-leg `legMetas` carries provenance forward.
- Structure — emit logic lives in the canonical util layer, no branching leaked into components; file sizes healthy (emit 166 / session 617 / picker 316 / load 211 — none near limits); no spaghetti conditionals added to unrelated flows.

## Pass sequence

```text
First pass complete — 3 axes in-context: Spec all-5-ACs met; Standards 4 nits; Thermo 2 minors + 2 nits (incl. singleOptionLeg duplication)
Second pass complete — coverage sweep (error paths, template branches, dual-key coherence, Copy-button paste-back, v1-no-meta edge): 1 fixable minor (fixed in review), 2 advisory minors, 2 residual nits; no uncovered surface
Convergence: PASS — second pass surfaced only minor/nit findings; axes union covers the whole diff
```

## Test results

- `npx jest src/app/features/savant-trader` — **193 suites / 4015 tests green** (post-fix re-run of the 6 touched suites: 148/148).
- `npx tsc --noEmit -p tsconfig.app.json` — clean.
- Full-suite caveat — `npx jest` (whole repo): 8 failures in 2 suites (`symbol-list.store.spec.ts`, `symbol-nav.feature.spec.ts`) — foreign-session `#1831` optionsEnabledSymbols work-in-progress (`loadOptionsEnabledSymbols`/`watchOptionsEnabledSymbols$` mocks); neither file is in this diff.

## Verification note

FE task: a live UI check was prepared (dev server up, real v2 multi-leg lists verified present in prod — `2026-11-23_mon_052224_manual_gaolrx_QQQ` et al.) but the user invoked review before confirming the walkthrough. QA should exercise: picker renders per-leg rows + `N legs` badge on a multi-leg list, contract sends plot identically, spread sends are accepted-but-not-yet-fetched (silent until #1891's `loadPlotted` branch).
