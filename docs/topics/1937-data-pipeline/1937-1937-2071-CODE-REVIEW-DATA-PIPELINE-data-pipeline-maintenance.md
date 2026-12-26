**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Thread:** — (legacy Topic, implicit thread)  
**Thread Slug:** —  
**Issue:** #1937  
**Thread Parent:** —  
**Topic Parent:** #1937  
**Task:** #2071  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-25  
**Last Updated:** 2026-12-25  

# Code Review — #2071: Unify normalize+report pipeline across the three ingest surfaces

## Verdict: **PASS**

Three review axes (parallel sub-agents) + full domain suite + verify
script + two convergence passes over the diff. One major finding fixed
in-gate (prod-dead payload builder replaced by a live-path seam); two
real minors fixed in-gate (hand-mirrored gating single-sourced; extras
override footgun closed). All other findings verified as parity
preserved or dispositioned nit/out-of-scope.

## Scope reviewed

Uncommitted diff (branch `prod`):

- `functions/src/symbol-data-sync/symbol-data-bar-helpers.ts` (+159) —
  `normalizeBarsWithReport` (OhlcBar + `raw` mode overloads),
  `barRepairEntries` (shared :h/:l + flag math), `repairEntryCounts`,
  `rawBarDateIso`, `BarsReportLog`, `NormalizeBarsReportOpts`
- `functions/src/symbol-data-sync/sds-worker.ts` — `makeFetchBars` delegates
- `functions/src/symbol-data-sync/symbol-data-backfill.ts` — `normalize()`
  delegates; `barsRepairedPayload` → `backfillRepairsExtra` (post-gate fix)
- `functions/src/webhooks/symbol-fetch.ts` — `fetchDailyBarsRange` delegates
  (`raw: true`; 47 lines of duplicated gating removed)
- `tests/functions/normalize-bars-report-2071.test.ts` (new — 12 contract
  tests; +3 added in-gate)
- `functions/package.json` — `test:sds` registers the new spec
- `functions/scripts/verify/data-pipeline-2057-corruption-attribution.ts/.md`
  — leg 4 re-anchored to `backfillRepairsExtra`, new leg 5 (dual-mode)
- `functions/scripts/verify/README.md` — row description updated

Excluded from scope (foreign session work): `run-all.ts` reorder +
`watchlist-etf-seed-2088` registration/untracked files.

## Pass protocol

```text
First pass complete — 3 axes ran in parallel; findings: 1 major (barsRepairedPayload prod-dead), 2 minors (raw-mode gating hand-mirror; extra/repairedExtra spread-after-keys override footgun), several nits; Spec-F1 "interval added to backfill repaired" disproven via diff
Second pass complete — coverage audit: every file touched by ≥1 axis; all findings ledgered; fixes re-verified (170/170 tests, verify 5/5, typecheck clean on touched files)
Convergence: PASS — no critical/major findings remain; remaining items are documented parity or nits
```

## Standards axis

- **(major — FIXED)** `barsRepairedPayload` left prod-dead — only test +
  verify callers, and it restated the repaired-payload contract that can
  now silently drift from the real emit. → Replaced by
  `backfillRepairsExtra(ctx)` returning `{runId, triggeredBy}` — the
  input the backfill call site actually passes, so tests pin the live
  path. Test block, verify leg 4, and docs updated.
- **(minor — FIXED)** raw-mode entry computation hand-mirrored
  `normalizeBar` internals (c-preferred basis, gating, :h/:l pushes) —
  the exact drift this task exists to kill, plus it relied on
  `wickFlagEntries`' internal clamp. → `barRepairEntries` extracted;
  `normalizeBar` and raw mode now share one computation that returns
  body-anchored h/l + sink-ordered entries.
- **(minor — FIXED)** `extra`/`repairedExtra` spread after computed
  keys → caller could shadow `dropped`/`entries`. → extras spread first;
  computed keys always win.
- (nit, kept) `isFlagEntry` still exported with no external consumers —
  kept as the documented single-source predicate.
- (nit, kept) `any` on raw-bar params — consistent with `normalizeBar`'s
  existing signature.
- Clean: file size (279 lines), overload hygiene, per-surface event
  identity, import hygiene, test conventions.

## Spec axis

- **(disproven)** "interval added to `symbol_data_backfill_bars_repaired`"
  — the old emitter was `{...barsRepairedPayload(...), interval}`; the
  key predates the refactor. Payload identical.
- Warn-payload parity verified field-by-field for all six warns:
  `sds_worker_bars_dropped/_repaired`, `symbol_data_backfill_*`,
  `symbol_fetch_*` — identical key sets incl. `total` presence/absence.
- Usable-filter equivalence proved: `ok(ac) || ok(c) || ok(ip)` ≡
  `isValidPrice(effectiveClose(b)) || isValidPrice(b?.ip)` — no import
  of `effectiveClose` needed.
- c-preferred entry basis, `ip`-rescue (kept, no entries), divergent-ac
  non-flag — all pinned by tests.
- (minor — FIXED) test gaps: warn emit order, `extra` on the dropped
  payload, empty-`d` edge → 3 tests added (170 total).

## Thermo-nuclear axis

- `rawBarDateIso` accepts `t=0` / honors empty-`d` where `normalizeBar`
  falls back — **verified parity**, not drift: the old symbol-fetch
  inline code had identical semantics (finite `t` incl. 0; string `d`
  incl. empty → skip entries). Both edges now documented + empty-`d`
  pinned by a test. Mode asymmetry is intentional (raw keeps dateless
  bars; OhlcBar drops them — unchanged from before).
- `wickFlagEntries` clamp-reliance — resolved by `barRepairEntries`
  extraction (both modes pass post-repair h/l through one function).
- `barsRepairedPayload` prod-dead — same major as Standards; fixed.
- Dual-mode overload judged honest; `extra`/`repairedExtra` merge
  defensible vs a hardcoded 3-consumer field union.
- No new throw paths; no mutation in either mode.

## Test results

- `npm run test:sds` — **170/170 pass** (12 new contract tests incl. the
  3 in-gate additions; the 2057 suite re-pinned on `backfillRepairsExtra`)
- `npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts`
  — **5/5 legs PASS** (leg 4 re-anchored, leg 5 covers both modes)
- `npm run typecheck` — 0 errors in touched files (28 pre-existing
  errors in unrelated options/paper-trading files, unchanged)
- `npm run lint` — no errors in touched files (7 pre-existing errors in
  unrelated paper-trading/partner-callable files, unchanged)

## Findings by severity

| Severity | Count | Disposition |
|---|---|---|
| critical | 0 | — |
| major | 1 | fixed in-gate (`backfillRepairsExtra`) |
| minor | 3 | all fixed in-gate (barRepairEntries, extras-first, test gaps) |
| nit | ~6 | kept/dispositioned (exports, `any` style, parity-documented edges) |
