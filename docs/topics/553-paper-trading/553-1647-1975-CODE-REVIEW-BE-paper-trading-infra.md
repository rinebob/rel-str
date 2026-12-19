**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1647  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1975  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

## Verdict: PASS

Three axes (Standards, Spec, Thermo-nuclear) + full jest suite. First pass
surfaced 7 majors; all fixed in-gate and re-verified. Second pass clean —
converged, no third pass needed.

## Summary of changes (as reviewed, post-fix)

- `shared/st-ids.ts` — `assertStDocId` moved here from st-collections (leaf
  module; id mints can assert without an import cycle) + `stTicketId` now
  floors its `id` segment (kills the `liv_undefined` composite-mint class
  the path floor could never see).
- `shared/st-collections.ts` — floor on 11 named builders + 3 new:
  `stStrategyInstanceDocPath`, `stPositionGroupDocPath`,
  `stSymbolListDocPath` (composite `uid_listKey`, both segments floored);
  `assertStDocId` re-exported for compat.
- `shared/paper-trading-ids.ts` — `analysisDatasetDocPath` /
  `analysisSliceDocPath` via guarded `stPaperTradingDocPath`;
  `analysisDatasetGcsPath` floored (GCS ghost-object class).
- `functions/src/screenshot-capture/` — `orderTicketDocPath` delegates to
  `stOrderTicketDocPath`; `screenshotIndexDocPath` floored; both
  `st-screenshots` index-write sites (`lifecycle-capture.ts`,
  `capture-chart.ts`) routed through it.
- `functions/src/order-tickets/st-order-ticket-writer.ts` — 4
  `.doc(ticketId)` sites (emit/transition/get/noteError) routed.
- `functions/src/position-groups/st-position-group-writer.ts` — 4 sites
  routed through `stPositionGroupDocPath`.
- `functions/src/paper-trading/engine/strategy-instance-repository.ts` —
  `strategyInstanceRef` delegates to `stStrategyInstanceDocPath`.
- `functions/src/paper-trading/passes/auto-paper-ingest-pass.ts` +
  `signal-review-callables.ts` — `${ownerUid}_${listKey}` composites
  routed through `stSymbolListDocPath`.
- `functions/src/paper-trading/repository.ts` + `stats-repository.ts` +
  `position-repository.ts` — 8 `{ ...data, id: snap.id }` flips + `pap_`
  delete routed through `stOrderTicketDocPath`.
- `functions/src/paper-trading/analysis/{dataset-writer,analysis-callables,
  analysis-dataset-task}.ts` — `.doc(id)` bypasses routed.
- `functions/scripts/purge-legacy-cohorts-1661.ts` — `gid` asserted (and a
  redundant `!` dropped).
- FE — `analysis.service.ts` ×6, `order-ticket.service.ts` ×5,
  `strategy-builder.service.ts` ×4, `strategy-manage.service.ts` ×2 routed
  through shared guarded builders.
- Specs: parametrized refuse-table (14 builders × 9 bad ids), `stTicketId`
  mint legs, `tracking.spec.ts` leg, service-spec call-shape updates.
- Verify: `functions/scripts/verify/paper-trading-1975-doc-id-floor.ts` —
  40 DRY pins incl. a GENERIC bare-param-interpolation scan (future
  unfloored builders fail without a named pin) + `--live` census.

## First-pass findings (all resolved)

| Sev | Finding | Resolution |
|---|---|---|
| major | verify `src()` cwd-relative but header said run from functions/ | `REPO_ROOT` resolved from `import.meta.url` — cwd-independent |
| major | `lifecycle-capture.ts:317` + `capture-chart.ts:324` screenshots index writes bypassed | both → `db.doc(screenshotIndexDocPath(docId))` |
| major | `st-order-ticket-writer.ts` ×4 unguarded `.doc(ticketId)` | all → `stOrderTicketDocPath` |
| major | `stTicketId` minted `liv_undefined` past the floor | `assertStDocId` inside the mint (assert moved to st-ids.ts to avoid the cycle) |
| major | FE `order-ticket.service.ts` ×5 bypasses | all → `stOrderTicketDocPath(stDocId(id))` |
| major | `st-strategy-instances` had no builder (7 raw sites) | new `stStrategyInstanceDocPath` + all 7 routed |
| major | verify pinned builders by name — drift-prone | generic scan: every exported fn interpolating a bare param must floor or delegate |
| minor | `${ownerUid}_${listKey}` composites ×2 | `stSymbolListDocPath` + routed |
| minor | live census skipped run ids + suffix-garbage | run ids checked; `BAD_ID_SUFFIX` catches `liv_undefined` etc.; added st-position-groups + st-strategy-instances roots |
| minor | redundant `!` in purge | dropped (assert narrows) |
| minor | `${0}` literal in check label | fixed |
| minor | `st-position-group-writer.ts` ×3 scope question | routed through new `stPositionGroupDocPath` (same class, in-scope) |
| nit | `stRunJobDocPath` double-asserts runId | accepted — harmless explicitness |
| nit | `orderTicketDocPath` now a pure pass-through | kept — stable module call surface; JSDoc documents delegation |
| minor | FE `doc` mock can't distinguish 2-arg vs 3-arg call | accepted — verify-script static regex pin is the regression contract |

## Documented scope-outs (informational)

- `scanner.service.ts:199` — `{ id: snap.id, proposal: parse(...) }` is a
  named-field read, not a spread; can't be shadowed.
- Bare `.collection(ROOT)` list queries / auto-id `.doc()` mints — no
  interpolated id, nothing to floor.
- `enginePositionCarrier` — caller supplies a complete `docPath`; the floor
  sits at path construction, not at `txn.set`.
- Read-side scripts (`migrate-options-strategy-to-paper.ts`,
  `groom-legacy-signal-trades.ts`, several verify scripts) keep id-first
  spreads — cosmetic on reads, not a write-path ghost; out of scope.
- Verify-script literals with constant ids — safe by construction.

## Ship-time flags

- `functions/src/paper-trading/engine/position-repository.ts` carries
  **foreign #1718 hunks** (`hasOptionLegs`, `listAllPositions`,
  `deps.queryTrades`) — hunk-stage only the 2 id-stamp flips.
- `src/app/features/savant-trader/services/strategy-manage.service.ts`
  carries a **foreign `canaryStatus$` feature** (`docData`, `catchError`,
  `RhCredentialCanaryDoc`, `CANARY_STATUS_PATH`) — hunk-stage only the
  `stStrategyInstanceDocPath` import + 2 routings.

## Test results

- Full jest suite: **366 suites / 24,727 tests — all green**.
- Verify DRY: **40/40 pins**. Live census (33,112 docs scanned earlier
  run): **0 garbage-id docs**; re-run post-deploy to confirm.
- functions tsc: no errors in touched files (21 pre-existing errors in
  foreign verify scripts, documented).
