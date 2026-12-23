**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2043  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2047  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-22  

# Code Review — FE-3: positions adapter + session source branch + composite rowKey

## Verdict: PASS

Four of #2047's five acceptance criteria shipped under #2046 (adapter,
`source` discriminator, source-branched session validation, composite
`contractRowKey`). This review covers the remaining AC — the
`pickDocMeta`-absent timeline fallback — plus its interactions with the
already-shipped surface. Three axes ran in parallel over the worktree
diff (3 files, +77/−10): `docWindow` computed (meta ?? row-derived
min/max `entryDate`), `timeline` rewired to consume it, provenance
`@else if` arm, two specs.

## Pass sequence

- **First pass** — three parallel axes: Standards (1 minor, 2 nits, no
  hard violations), Spec (all 5 ACs met; one verify item — duplicate
  `track t.date` on same-openDate tick keys), Thermo-nuclear
  (ship-quality; 1 minor, 3 nits).
- **Second pass** — serial reconciliation: confirmed minted docs carry
  position rows only (no no-selection markers can reach the meta-less
  path, so `pickRows()` min/max covers all rendered rows — Standards'
  coverage finding resolved as non-issue); **caught and fixed in-gate**
  the duplicate `@for` track key Spec flagged — `TimelineTick` gained
  `key: contractRowKey(r)`, template now `track t.key` (minted docs
  legitimately carry same-openDate positions). Verified: 43/43 picker
  specs green post-fix.
- **Third pass** — clean: `git diff --check` on scoped files clean,
  `onTickClick` uses `chunkIdx` unchanged, full diff re-read after fix —
  no residue, no unreviewed surface.

## Standards

No hard violations against AGENTS.md / rel-str-coding-guidelines.
Specs use `async`/`await` + `fixture.detectChanges()` (no `fakeAsync`,
no `setTimeout` assertions), plain `expect.*`, store stubbed via
`setup()` — jest conventions hold. No SDK calls in the diff (pure
signal computeds + template bindings).

- **minor** — `component.ts:121–132` — `docWindow` min/max derives from
  `pickRows()` (position rows only). **Resolved in pass 2:** minted
  docs contain only position rows — `positionsToListUi` fabricates no
  no-selection markers — so the position-row window covers every row a
  meta-less doc can render. Pick-doc lists always carry meta. Non-issue.
- **nit** — spec fixture shape `listDoc({source:'strategy-instance',
  pickDocMeta:undefined, …})` duplicated across 4 specs — a
  `mintedListDoc(rows)` helper would dedupe; convention tolerance, skip.
- **nit** — `timeline`'s `pickRows().length === 0` guard is redundant
  with `!w` on the meta-less path (reachable only for meta-present +
  empty rows, which validation rejects upstream); harmless, kept.

## Spec

Every #2047 AC accounted for:

| AC | Verdict | Evidence |
|---|---|---|
| Adapter (`mintedPositionToRow`/`positionsToListUi`) | met — shipped #2046 | `strategy-position.adapter.ts`, 8 specs |
| `OptionsContractListUi.source` | met — shipped #2046 | fixtures set `source:'strategy-instance'` |
| Session validation source branch | met — shipped #2046 | `contractListDocError` store.ts:153–159 |
| Composite rowKey | met — shipped #2046 | `contractRowKey` at every selection site; spec:301–326 |
| Row-derived window fallback / chunks parity | **met — this diff** | `docWindow` ts:121, `timeline` ts:139, provenance arm html:14–16; specs:353–393 |

Meta-present path verified identical (firstDate/lastDate, picks/misses/
grid preserved; existing provenance spec still asserts all fields).
Meta-absent path shows only `lo → hi` — no fabricated counts or grid.
IMPL §5's "chunks tab works identically" holds: same `daysBetween`/span
math, ticks per row via `chunks()` partition.

## Thermo-nuclear

Ship-quality. Component 350 ts / 280 html lines — well under
thresholds. `daysBetween` reuse correct; `Math.max(1,…)` handles
single-day spans; `pct` clamps; min/max loop preferred over
reduce/sort.

- **minor** — layer placement: `docWindow` is a doc-derived fact;
  AGENTS' dumb-view rule argues store placement. **Accepted in-gate:**
  every meta-consuming computed lives in the component already;
  moving it would make `timeline` read two store signals for zero net
  simplification. Recorded in IMPL-FE §5 as-built note.
- **nit** — provenance `@else if` arm is the honest minimal change
  (three-arm chain on one datum), not spaghetti.
- **nit** — pre-existing `as PositionLeg` at spec.ts:60 unrelated.

## Test results

- Full suite: **371 suites / 25,024 tests — all green** (jest,
  `--coverage=false`, 256s).
- Scoped: 43/43 `contract-list-picker` specs including 2 new #2047
  specs (meta-less minted doc → 3 ticks incl. dup-date pair + chunk
  span; unsorted rows → derived `2026-06-10 → 2026-06-12` provenance,
  no fabricated fields).
- `tsc --noEmit`: 0 errors in `savant-trader` (foreign-session files
  only: `bulk-swing-sweep.ts`, `portfolio-dashboard.store.spec.ts`).
- `ng build` clean — templates type-check.

## In-gate fix

- `TimelineTick` += `key: contractRowKey(r)`; template `track t.key`
  (was `track t.date` — duplicate-key risk on same-openDate minted
  positions). component.ts:43–50,167; html:240.
