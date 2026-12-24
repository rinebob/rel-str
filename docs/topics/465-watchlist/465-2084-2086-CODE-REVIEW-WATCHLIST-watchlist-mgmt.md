**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2084  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Task:** #2086  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-24  

# Code Review — #2086 FE-IMPL: ETFS def registration + chip suppression

Review of the working-tree diff for task #2086 (FE Blueprint #2084, Thread #2077, Topic #465). Axes: Standards, Spec, Thermo-nuclear — then full test suite.

## Changeset

```
src/app/features/savant-trader/common/symbol-list-defs.ts                        — SymbolListDef += excludeFromActions? + meta?; SYSTEM_LIST_KEYS.ETFS; SYSTEM_LIST_DEFS entry; Pick<> widened
src/app/features/savant-trader/services/symbol-list-registry.ts                  — toDef carries excludeFromActions + meta through the doc→def read path
src/app/features/savant-trader/components/symbol-list-actions/...component.ts    — systemActionLists filter += !list.excludeFromActions
src/app/features/savant-trader/services/symbol-list-registry.spec.ts             — ETFS def pin + toDef passthrough + materialization specs
src/app/features/savant-trader/components/symbol-list-actions/...spec.ts         — chip-suppression + hidden-independence specs
src/app/features/savant-trader/stores/symbol-list.store.spec.ts                  — 'My lists' order spec (MONITOR → ETFS → user)
src/app/features/savant-trader/swing-analysis/swing-analysis-page.component.spec.ts — option-list expectation += ETFS
```

## Standards

No violations. Judgement calls, both accepted:

- `toDef` passes `data['meta']` (DocumentData `any`) into the typed field — identical to the file's existing `userId`/`createdAt` passthroughs; the seed script is the sole writer and asserts its own shape (`buildDocData` spec).
- `excludeFromActions: data['excludeFromActions'] === true || undefined` — yields `true | undefined`, honest for an optional field (vs `hidden`, which is required and normalizes to `false`).
- `meta`'s shape is mirrored in BE `EtfListDocData` — same intentional-duplication pattern the repo uses for st-collections doc types; `SymbolListDef` is the type authority.
- Spec conventions: existing `def()`/`listDef()` fixtures reused, `setInput` for component inputs, real enum values, no type-erased fixtures, no `setTimeout` async.

## Spec

All acceptance criteria met:

- `SYSTEM_LIST_KEYS.ETFS === 'ETFS'`; `systemListDef('ETFS')` returns `{key, label:'ETFs', order:6, role:'nonexclusive', hidden:false, excludeFromActions:true}` — pinned in `symbol-list-registry.spec.ts`.
- `SymbolListDef` declares `excludeFromActions?` and `meta?`; `SYSTEM_LIST_DEFS` `Pick<>` includes `excludeFromActions`.
- `systemActionLists` excludes flagged defs; PRIMARY/MONITOR chips still render — component spec.
- `filterOptionGroups` places 'ETFs' under 'My lists' after MONITOR, before user lists — store spec.
- `untriagedSymbols`/exclusive math unaffected — `role: 'nonexclusive'`, covered by existing exclusiveListKeys specs.
- `npx jest` green (see Test results).

Beyond-plan-but-required: `toDef` passthrough — the IMPL didn't name the read-path seam; without it the flag never reaches `listCatalog` and chip suppression silently fails. Correctly identified and covered by spec.

## Thermo-nuclear

No structural findings.

- `excludeFromActions` is a domain-meaningful model member, not an ad-hoc conditional — the honest flag vs alternatives (key-name checks, a third `role` value) which would be worse.
- The filter's third clause composes with the existing order/hidden clauses — no new control-flow concept.
- Materialization paths (`resolveSnapshot`, `fallbackDefs`) spread `...template` — ETFS inherits the exact same create-if-missing contract as every system def, including `excludeFromActions` stamped on materialized docs.
- `meta` is forward data with no FE reader — a documented user decision (prevents a backfill), not a smell.
- `git diff --check` clean on the changeset.

## Test results

Full suite green: **373 suites / 25,201 tests** (`npx jest --coverage=false`).

## Pass protocol

```text
First pass complete — 2 nits (meta any-passthrough, ||-undefined idiom — both consistent with file conventions); 0 critical/major
Second pass complete — coverage verified across all 7 files; swing-analysis spec update accounted as desired-behavior expectation; no new findings
Convergence: PASS — verdict issuable
```

## Verdict

**PASS** — no critical or major findings. Minor nits accepted as consistent with established file conventions.
