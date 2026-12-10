**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1860  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1864  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# CODE-REVIEW: #1864 — FE: OPTIONS_ENABLED pseudo-filter vocabulary — constant, isLiveListFilter, Universe group

**Verdict: PASS** — 0 critical, 0 major, 0 minor, 1 nit (transient).

⚠ Review axes ran **in-context** — `run_subagent` was unavailable (no API
providers), same caveat as the #1862/#1863/#1865/#1867 reviews.

## Scope under review

| File | Change |
|------|--------|
| `src/app/features/savant-trader/common/constants.ts` | `OPTIONS_ENABLED` const beside `NO_MEMBERSHIP` + `isLiveListFilter` acceptance (hunk-scoped — foreign #1896 zw hunks coexist, unstaged) |
| `src/app/features/savant-trader/stores/symbol-list.store.ts` | `Universe` group in `filterOptionGroups` — after `Triage`, before `My lists`, unconditional (hunk-scoped) |
| `src/app/features/savant-trader/stores/symbol-list.store.spec.ts` | vocabulary describe (direct helper pin + persisted-selection survival) + Universe emission/positioning pins + updated group-label expectations |

## Standards axis — clean

- Const placement + doc-comment style mirror the `NO_MEMBERSHIP`
  precedent exactly; the "pseudo like NO_MEMBERSHIP, never flushes to
  'ALL' even when the mirror is empty" rationale is recorded on the
  constant, matching US-4.
- `isLiveListFilter` ordering consistent: `'ALL' | NO_MEMBERSHIP |
  OPTIONS_ENABLED | zw:* | live list keys` — pseudo keys evaluated before
  the catalog lookup, so a persisted selection can't hit `hasListKey`.
- `Universe` is emitted inside the single `filterOptionGroups` computed —
  one group source means every dropdown surface gets the option with zero
  per-surface wiring (IMPL §Implementation Decisions).
- `SymbolListFilter`'s `(string & {})` union admits the key — no type
  change needed (IMPL-called). Literal-typed const.

## Spec axis — all 4 ACs met

| AC | Evidence |
|----|----------|
| `OPTIONS_ENABLED` const beside `NO_MEMBERSHIP` in `constants.ts` | `constants.ts:30` — literal type, documented |
| `isLiveListFilter` accepts it (persisted selection never flushes to `'ALL'`) | direct pin + store-level test: `setActiveListFilter(OPTIONS_ENABLED)` survives a snapshot without the key |
| `filterOptionGroups` emits `Universe` after `Triage`, before `My lists` — always present | spec asserts `['Triage','Universe','My lists','Zone window (W)']` + exact option shape + present with an empty mirror |
| Specs per `NO_MEMBERSHIP` precedent | store-level exercise (snapshot emission + filter flush path) — same pattern `NO_MEMBERSHIP` uses |

**Interim-behavior verification (AC: "resolves to an empty set until the
slice lands"):** traced all five apply paths against an unknown
`OPTIONS_ENABLED` key — `shouldShowInListFilter` → `lists[filter] ?? []` →
false; `chart-view-viewport.viewportSymbols` → `symbolLists()[key] ?? []` →
empty; `willLeaveActiveList` → `!def` → false (no spurious mid-write
removal); `symbol-nav` + `signal-review` named lookups → empty. No path
degenerates to show-everything.

## Thermo-nuclear axis — 1 nit

- **Nit (transient)** — `signal-review.facade.exportSelectedList`
  snackbars the raw key (`'OPTIONS_ENABLED is empty'`) since its label
  special-cases only `NO_MEMBERSHIP`. Degrades gracefully — no wrong
  data; the named-lookup ordering it sits inside is already flagged by the
  IMPL for #1870 ("named short-circuit must not eat it"). Not worth
  patching ahead of that task's branch.

## Test results

- `npx jest symbol-list.store.spec.ts` — **47/47 PASS** (incl. 3 new
  vocabulary/group cases + updated group-label expectations covering the
  foreign zw rows)
- Full jest suite — **357 suites / 23,414 tests green**
- `ng build` not run — vocabulary-only change, no template/style surface;
  ts-jest compiles both edited files

## Pass sequence

```text
First pass complete — 0 critical/major/minor, 1 transient nit (export snackbar shows raw key pre-#1870); interim empty-set behavior verified across all five apply paths
Second pass complete — no new findings; axes union covers the whole 3-file diff; error paths examined
Convergence: PASS
```

## Delta re-check — 2026-12-09 (post-PASS foreign interleave)

The #1896 (zone-window) session extended `isLiveListFilter` with
`isZoneWindowFilter(filter)` and added `zw:` vocabulary + spec cases in
the same three files after this PASS. Re-verified: all #1864 hunks
intact (`OPTIONS_ENABLED` const, the `filter === OPTIONS_ENABLED` branch,
Universe group emission between `Triage` and `My lists`, all #1864 spec
cases); `isLiveListFilter(OPTIONS_ENABLED)` still true — the zw branch is
orthogonal. Spec re-run: **47/47 green**. PASS stands; the foreign
hunks are #1896's own review surface, not this task's.
