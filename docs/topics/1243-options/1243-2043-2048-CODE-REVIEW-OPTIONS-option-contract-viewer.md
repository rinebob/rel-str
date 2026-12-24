**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2043  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2048  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Code Review — FE-4: picker minted-leg render arm + status/closeDate badges

## Verdict: PASS

Three axes ran in parallel over the review-scoped diff (7 files; foreign
#1892 back-button hunks excluded via filtered patch — `.devin/tmp/2048-review.diff`).
The diff adds `MintedPositionStatus` + `positionStatus`/`closeDate` to
`ContractListPositionRow` (shared), mints them in the strategy-position
adapter, and renders type/qty/status/close-date chrome on the picker's
minted arm and its empty-legs fallback.

## Pass sequence

- **First pass** — three parallel axes: Standards (no hard violations;
  1 substantive judgement call, 3 minor/nits), Spec (all 4 ACs met or
  shipped-prior; 1 flagged coverage claim that resolved as already-
  covered, 1 display edge-case flag), Thermo-nuclear (ship-quality, no
  blockers; 2 minors, 3 nits).
- **Second pass** — serial reconciliation: four in-gate fixes applied
  (labels record re-typed to the shared union — kills the cast and pins
  vocabulary drift both directions; `| uppercase` replaces the type-badge
  ternary; close-date gate removed — neutral `· {date}` renders honestly
  for every status, not just non-OPEN; `.qty-badge`/`.close-date` scss
  merged). Spec's "9 `—` cells unasserted" finding resolved: the #2044
  minted-render spec already pins all 9 dashes positionally
  (`td.num` array equality). Re-verified: 59/59 scoped specs, full suite
  25,091 green, `ng build` clean.
- **Third pass** — clean: full diff re-read after fixes, no residue,
  `git diff --check` clean.

## Standards

No hard violations against AGENTS.md / rel-str-coding-guidelines.

- **judgement call** — `MintedPositionStatus` literal union is a *third*
  mirror of the status vocabulary (BE enum → FE `OptionsPositionStatus`
  enum → shared literal union); repo precedent (dotMarker etc.) is an
  enum in `shared/`, which would delete the FE enum entirely — a wider
  refactor than this task. **Mitigated in-gate** instead of refactoring:
  `OPTIONS_POSITION_STATUS_LABELS` re-typed to
  `Record<MintedPositionStatus, string>` — the union is now
  compile-pinned in both directions (a new FE/BE enum member breaks the
  adapter's `positionStatus` assignment; a new union member demands a
  label). Documented as a candidate follow-up: unify on a shared enum.
- **nit** — `.qty-badge` and `.close-date` rules were byte-identical —
  merged to a shared selector in-gate.
- **nit** — the status-chip + close-date block is duplicated verbatim
  across the minted arm and the empty-legs fallback (~8 lines). Judged
  acceptable — an `ng-template` extraction adds indirection for two
  call sites; flagged for reconsideration if a third site appears.
- **nit** — pre-existing `as PositionLeg` in spec fixtures, unrelated.

## Spec

Every #2048 AC accounted for:

| AC | Verdict | Evidence |
|---|---|---|
| `MintedPositionStatus` union + `positionStatus`/`closeDate` on row | **met** | `options-replay-contracts.ts`; adapter mints `p.status` + latest-leg closeDate |
| Type badge CALL/PUT (PUT accented) + qty `×N` absent→absent | **met** | minted arm template; PUT variant + qty-absent specs |
| Status chip labeled via `OPTIONS_POSITION_STATUS_LABELS`, Open muted | **met** | `status-badge`/`status-open`; closed vs open specs |
| `closeDate` cell + "9 `—` cells" | **met** | close-date span on first leg + empty-legs fallback; the 9 dashes are pinned by the #2044 `td.num` positional array spec |

Edge case flagged (recorded, not blocking): a `COVERED_CALL_OPEN` /
`ASSIGNED_HOLDING_SHARES` position with a closeDate previously rendered
"closed {date}" beside a non-Open chip. **Fixed in-gate:** the date is
now a neutral `· {date}` gated only on data presence — the chip carries
the lifecycle claim, the date carries the fact.

## Thermo-nuclear

Ship-quality. Diff is small, convention-following, correctly gated.

- **minor** — labels record keyed by `OptionsPositionStatus` forced an
  `as Record<string,string>` cast and left union drift unpinned.
  **Fixed in-gate** (see Standards).
- **minor** — `!== 'OPEN'` gate mislabeled partially-closed statuses.
  **Fixed in-gate** (see Spec).
- **nit** — `ml.optionType | uppercase` replaces the ternary — applied.
- **nit** — 7-chip badge density on the first minted leg; acceptable at
  current count, revisit if the stack grows.
- **nit** — `options-replay-contract-list-table` (the other
  `ContractListPositionRow` consumer) has a minted arm but renders no
  badges — it only feeds pick-doc docs today, so no parity is owed;
  documented here for future consumers.

## Test results

- Full suite: **373 suites / 25,091 tests — all green** (jest,
  `--coverage=false`). The 12 #2033 `LegResolveState.delta` failures
  observed during implement were resolved by that session's owner —
  zero failures remain.
- Scoped: 49/49 `contract-list-picker` specs (6 new #2048: PUT accent,
  CALL/PUT text, qty-badge present/absent, status chip closed-vs-open,
  close-date render/absent, empty-legs fallback chip) + 10
  `strategy-position.adapter` specs (status verbatim + latest-leg
  closeDate).
- `ng build` clean — strictTemplates happy (×2: post-implement and
  post-in-gate).
- `git diff --check` clean on scoped files.

## In-gate fixes

- `OPTIONS_POSITION_STATUS_LABELS` → `Record<MintedPositionStatus,
  string>` in `options-strategy.types.ts` — drops the
  `as Record<string,string>` cast in `positionStatusLabel` and pins
  enum↔union drift at compile time in both directions.
- Close-date render: `closed {date}` gated on `!== 'OPEN'` → neutral
  `· {date}` gated on `row.closeDate` presence (both minted arm and
  empty-legs fallback) — honest for partially-closed statuses.
- Type badge text: ternary → `| uppercase`.
- `.qty-badge` + `.close-date` merged into one scss rule.
