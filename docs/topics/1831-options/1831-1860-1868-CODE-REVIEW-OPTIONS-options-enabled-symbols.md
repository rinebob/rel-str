**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1860  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1868  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# CODE REVIEW — FE: shouldShowInListFilter OPTIONS_ENABLED branch (#1868)

## Summary

Turns the shared apply seam live: `shouldShowInListFilter` gains a required
trailing `optionsEnabledSymbols: ReadonlySet<string>` param and an
`OPTIONS_ENABLED → enabledSet.has(symbol.toUpperCase())` branch, so every
consumer that rides the seam (signal-review `buildFilteredCandidates`/
`buildSymbolGroups`, savant gallery `filterGalleryCards`, portfolio-gallery
`filterPositionCards`) now resolves the pseudo key against the live
130-symbol mirror instead of the interim empty set. Three context
interfaces (`BuildFilteredCandidatesInput`, `BuildSymbolGroupsInput`,
`GalleryListContext`, `PositionListContext`) carry the field; three
construction sites (`gallery.facade`, `portfolio-gallery.facade`,
`group.store` ×2 inputs) build `new Set(store.optionsEnabledSymbols())`
once per apply — never per row.

## Files changed

| File | Change |
|---|---|
| `utils/utils.ts` | signature + branch + 2 input-iface fields + threading (hunk-scoped — foreign zw hunks present) |
| `utils/gallery-cards.util.ts` | `GalleryListContext.optionsEnabledSymbols` + call-site pass-through |
| `portfolio-gallery/utils/position-cards.util.ts` | `PositionListContext.optionsEnabledSymbols` + call-site pass-through |
| `stores/gallery.facade.ts` | listContext builds the Set |
| `portfolio-gallery/portfolio-gallery.facade.ts` | listContext builds the Set |
| `stores/group.store.ts` | both `buildSymbolGroups` + `buildFilteredCandidates` inputs build the Set |
| 6 spec files | param threading + OPTIONS_ENABLED rows + facade-mock surfaces |

## Findings

None.

**Ship hazard (noted, not a defect):** `utils.ts` carries foreign #1896
zw hunks (`ZoneWindowStatus` import, `getOptionalZoneWindow`, 4
`mapSymbolProfile` mapper lines) and `utils.spec.ts` a foreign zw
`mapSymbolProfile` spec block (~+294). Hunk-filtered staging required —
same technique as #1864/#1866.

## Standards axis

- Required (not optional) param — the compiler is the call-site finder;
  `tsc --noEmit` clean proves complete threading. Matches IMPL §4 verbatim.
- `enabledSet.has(symbol.toUpperCase())` mirrors the named-list
  `.includes(symbol.toUpperCase())` normalization — spec-pinned
  case-insensitive.
- `ReadonlySet` — callers can't mutate the slice; mirror doc symbols are
  stored uppercase by the BE sync writer.
- `new Set(...)` once per `computed` — IMPL §5 guidance honored.
- `OPTIONS_ENABLED` branch precedes the named-list fallthrough — the
  pseudo key can never hit `lists['OPTIONS_ENABLED']` (which is not a doc).
- Loading/error status intentionally unmodeled at this seam — empty set
  filters to empty list; the Universe option stays offered (#1864 design).

## Spec axis — acceptance criteria

1. `OPTIONS_ENABLED` → set membership, uppercase-normalized, absent-flag excluded — ✅ spec rows pin all three
2. ALL/NO_MEMBERSHIP/list-key regression-identical — ✅ existing rows green under the new signature
3. Every caller compiles — ✅ `tsc --noEmit` clean; required param forced all 3 call sites + 3 context constructors + 6 spec surfaces
4. utils.spec rows — ✅ 3 new cases + regression rows threaded

## Test results

- `npx tsc --noEmit -p tsconfig.app.json` — clean
- `npx jest` full suite — **359/359 suites, 23,765/23,765 tests** green (the signature change broke nothing — required-param threading was exhaustive)
- Focused: 119/119 (utils + gallery-cards + position-cards) + 111/111 (facades + gallery-card-chart + symbol-profiles)

## Pass sequence

```text
First pass complete — 0 critical/major/minor, 0 nits; all 4 ACs met; IMPL §4 shape verbatim; spec-mock surfaces complete (facade mocks carry the slice field)
Second pass complete — full suite 23,765 green (signature change ripple-checked); foreign-hunk boundaries mapped for ship (utils.ts + utils.spec.ts only)
Convergence: PASS — pure signature + threading change; behavior lands exactly where the blueprint targeted (shared seam live; per-surface branches remain #1869/#1870)
```
