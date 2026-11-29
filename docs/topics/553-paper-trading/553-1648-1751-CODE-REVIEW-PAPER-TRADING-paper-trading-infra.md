**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1648  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1751  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# CODE-REVIEW — #1751 FE-IMPL: symbol-review pane UX — picker collapse + filter/sort + marker hover

## Pass sequence

```text
First pass complete — three parallel axes returned: Standards (0 critical, 0 major, 4 minor, 9 nit), Spec (6/6 ACs met — AC4 stretch deferred-with-justification to #1761, 2 nit, 2 informational), Thermo-nuclear (0 critical, 1 major, 5 minor, 4 nit)
Second pass complete — serial coverage check over the consolidated diff: 15 findings remediated in-gate (below); 1 major resolved by AC wording + documented #1761 hand-off; post-remediation rerun green
Convergence: PASS — all findings accounted for; no third pass needed
```

## Axes summary

### Standards
The Syncfusion `event.target` id-parse in `updateDotHover` is sanctioned-by-precedent (`options-contract-chart.component.ts` uses the same idiom) and verified correct against the installed `ej2-charts` source — `chart.series` is zOrder-sorted in place before `series.index` is assigned, so the `_Series_N_Point_M` index addresses the array directly. Store conventions (second `withComputed` block for dependent computeds, `patchState`, root-store UI state per the feature-state convention) all correct.

### Spec
Every AC accounted for:

- **AC1 collapse rail** — MET: `.collapsed-sidebar` + `.rail-badge` (counts unfiltered `pickerRows` so a filter can't hide unviewed signals); store-level `pickerCollapsed` survives selection + in-session nav.
- **AC2 filter + sort** — MET: case-insensitive substring + alpha/newest sort in `visiblePickerRows`, a pure transform that survives `loadQueue`/`selectSymbol` wholesale row replacement; spec-pinned.
- **AC3 full toolbar** — MET: `[showToolbar]="false"` removed → default `true`; nav pills self-hide on `symbolCount>0`, empty `listCatalog` renders no chips; `ChartToolbarStateService` is page-scoped — chart-view untouched.
- **AC4 marker hover** — MET (core): pointer cursor + `.flex-dot-hovered` emphasis (scale 1.7 + `--fc-axis-text` ring, `transform-box: fill-box` so Plus-glyph ghosts and circles both enlarge — ghost/solid stay visually distinct through preserved shape+hue). Row↔dot sync **deferred to #1761** per UAT F7's documented carve-out.
- **AC5 gating** — MET: `dotHover` defaults `false` at both levels; symbol-review is the only opt-in site; early-return zeroes DOM work when off.
- **AC6 specs + green suite** — MET: store (7 picker specs), page (8 new/updated), signal-detail (forward pin), flex-chart (8 dot-hover specs). Full jest suite + `tsc --noEmit` green.

### Thermo-nuclear
Architecture approved — state shape, `runOutsideAngular` placement, second-`withComputed` judo, unfiltered badge semantics, `[...rows]` copy before sort (required — in-place sort would mutate cached `pickerRows`). Verified from Syncfusion source that markers carry no element-level transform (CSS scale can't fight an attribute) and that redraws reuse marker elements (zoom/pan emphasis survives).

## Findings by severity

### Critical
None.

### Major (1 — resolved)

- **`cursor: pointer` advertises a click that doesn't exist** (`flex-chart.component.ts`) — resolved in-gate: AC4 explicitly requires the pointer cursor and #1761 ("snap-to-bar cursor + row highlight", already backlogged) owns the click interaction. Documented inline: "The pointer precedes the click action — row↔dot selection lands in #1761."

### Minor (remediated in-gate)

- Dead `[class.sidebar-collapsed]` binding (chart-view's class, no SCSS rule here) — removed; spec asserts `.collapsed-sidebar` directly.
- Picker controls bypassed the `dse-*` design system — now `dse-input compact` + `dse-select compact`; hand-rolled chrome removed from page SCSS.
- Missing `aria-label`s + `type="search"` on the filter/sort controls — added per `strategy-manage` convention.
- Filtered-to-empty rendered a silent blank list — added "No symbols match the filter." placeholder + spec.
- `updateDotHover` stuck-state edges — `clearDotHover()` now runs in the `!dotHover()` early-return, the `chartData` remount effect, and `ngOnDestroy`.
- `document.getElementById` (document-scoped) → host-scoped `querySelector([id="…"])`; spec dots appended inside `fixture.nativeElement`.
- `stroke-width: 2.5px` painted nothing (dots carry no `stroke`) — now `stroke: var(--fc-axis-text) + 2px`, a visible hover ring.
- `Syncfusion` id-format + in-place-zOrder-sort invariants documented inline as version-pinned assumptions.
- Badge tooltip "New signals since last open" mislabeled a symbol count — now "Symbols with new signals".
- Missing binding-rationale comment on the `app-signal-detail` mount — added.

### Nit (remediated or accepted)

- `'alpha' | 'newest'` union duplicated → `export type PickerSort`.
- Weak `visiblePickerRows` spec (computed mirror couldn't distinguish sources) → independently-settable stub signal + divergent seeding pin.
- Unused regex point-index capture → non-capturing.
- File headers missing #1751 → added to store + page.
- Edge specs added: leave-without-hover, `dotHover` flipped off mid-hover, `_Symbol`-suffixed line-marker id, ghost scatter series.
- Deferred/accepted: hover applies to all Scatter series (consistent affordance, not just occurrence dots); signal-detail spec mocks use signal `input()` (pre-existing divergence — `overrideComponent` path unaffected by the AGENTS.md `jest.mock` rule); `signal-detail.component.ts` at 484 lines (pre-existing, +6).

## Test results

- Focused suites (post-remediation): **494/494** — signal-review.store (44), symbol-review page (28+), signal-detail (21), flex-chart suite (389 across 17 files incl. 8 dot-hover specs).
- Full suite: **22,301/22,301** jest, 344/344 suites.
- `npx tsc --noEmit -p tsconfig.app.json` — clean.

## Verdict

**PASS** — 0 critical, 0 unresolved major. The one major was resolved by AC wording + a documented #1761 hand-off; all minor/nit findings were either remediated in-gate or recorded as accepted/pre-existing.
