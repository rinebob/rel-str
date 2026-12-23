**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #2057  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-22  

# Code Review — #2057 corruption-detection gaps

Maintenance task (no Blueprint); the issue body serves as spec. Review of the
uncommitted task-scoped diff: `functions/src/symbol-data-sync/sds-worker.ts`,
`symbol-data-backfill.ts`, `symbol-data-bar-helpers.ts`, `symbol-data-sync.ts`,
`symbol-data-symbol-added.ts`, `functions/src/st-cloud-function/worker.ts`,
`functions/src/webhooks/symbol-fetch.ts`,
`tests/functions/corruption-detect-2057.test.ts` (new),
`functions/scripts/verify/data-pipeline-2057-corruption-attribution.{ts,md}` (new),
`run-all.ts`, `README.md`, `functions/package.json`.

**Scope note:** `symbol-data-symbol-added.ts` and `symbol-data-sync.ts` carry
foreign uncommitted hunks from other sessions (`handleFailedSymbol`/#1839
work, `runNightlySettlementChain` swap) alongside this task's one-line ctx
changes. Reviewed only the #2057 hunks; ship-time staging must be
hunk-level on those two files.

## Pass sequence

```text
First pass complete — Standards: 1 major (structural impossibles silent on
symbol-fetch), 2 minor (ac-vs-c basis divergence; symbol_fetch log missing
runId + shape drift), 4 nits. Spec: all items met/deferred, 1 minor (same
missing runId). Thermo-nuclear: 3 major (pipeline triplication M1; string-
sniffed classifier M2; pre-gate contract violation M3) + 4 minor + 4 nits.
Second pass complete — in-gate fixes applied for all correctness items
(structural entries, c-preferred basis, runId threading, payload parity,
isFlagEntry, isFinite guards); re-verified full coverage of the diff.
Convergence: PASS — remaining majors are architectural-consolidation asks
outside the issue's stated scope, recorded as follow-ups, not gate items.
```

## Axes summary

### Standards

- `wickFlagEntries` genuinely single-sources the flag math — `normalizeBar`
  delegates to it after structural repair; output provably identical.
- Flag loop gates fields the way `normalizeBar` does; `d`/`t` fallback mirrors.
- Verify script + spec + registrations match sibling conventions; test uses
  the `createRequire`-anchored logger mock consistent with repo precedent.

### Spec

- Work item 1 MET: `sds_worker_bars_repaired` carries
  `runId`/`sequenceRunId`/`sequence`; `symbol_data_backfill_bars_repaired`
  carries `runId`/`triggeredBy`; all 3 `syncSymbolToSymbolData` callers
  pass the context they have.
- Work item 2 MET (post-fix): `symbol_fetch_bars_repaired` emits the same
  `:h`/`:l` structural entries + `-flag@Nx` wick flags `normalizeBar`
  produces, on all intervals, flag-not-clip, with `runId` threading.
- Work item 3 (stretch, GCP log-based metric + alert) DEFERRED —
  documented in the verify doc; the log lines are now shaped for it.
- No out-of-scope creep: no clipping, no `currentPrice`/intraday checks,
  no close-time pull.

### Thermo-nuclear

- Extraction depth correct; `makeFetchBars` preserves the old closure's
  semantics; ctx threading clean and optional.

## Findings — fixed in-gate

| Sev | Finding | Fix |
|---|---|---|
| major | Structurally impossible bars (`h < max(o,c)`, `l > min(o,c)`) produced zero entries on the symbol-fetch path — the strongest corruption signature stayed silent | `:h`/`:l` entries emitted in `symbol_fetch_bars_repaired` (entries only — flag-not-clip) (`symbol-fetch.ts`) |
| major | Flag basis diverged from `normalizeBar` — `effectiveClose` is `ac`-preferred, `normalizeBar` is `c`-preferred; a divergent `ac` (#1955 class) could drive false entries | Loop derives the close exactly as `normalizeBar` does (`c` valid ? `c` : `ac`) (`symbol-fetch.ts`) |
| minor | `symbol_fetch_bars_repaired` had no `runId` and used `count` where siblings use `structural`/`flagged` | `runId` threaded via `FetchRangeOptions.runId` (wired at `fetchAndCacheSymbolSeries`); payload now `{structural, flagged, entries}` like siblings |
| minor | `-flag@` string-sniffing duplicated across three sites | `isFlagEntry` exported from `symbol-data-bar-helpers.ts`; all warn sites + payload builder use it |
| minor | `wickFlagEntries` safety lived in doc contract | `Number.isFinite` guards on both ratios (an `l <= 0` still flags via `Infinity` — intended) |
| nit | Doc comment detached from `syncSymbolToSymbolData` | `BackfillCtx`/`barsRepairedPayload` moved above the doc block |
| nit | `structural`/`flagged` split duplicated in two warn sites | folded into `barsRepairedPayload` |
| nit | double `filter(Boolean)` in `sds-worker` | hoisted to `kept` |
| nit | test used unrealistic `sequence: '3'` + unneeded `as any` | `sequence: 'B'`; casts removed |

## Findings — recorded, not gate items

- **major (deferred):** `normalizeBarsWithReport` pipeline unification —
  the three ingest surfaces each implement "normalize raw bars → dropped
  warn → repairs/flags warn" in near-identical shape. Real consolidation,
  but it rewrites three live ingest paths and exceeds #2057's stated scope
  (log enrichment + one flag wire). **Recommend a follow-up task** under
  #1937 rather than folding into this change.
- **minor (deferred):** incremental fetch limits are magic numbers in
  `sds-worker.ts` (`14/10/6`) but named constants in `symbol-data-backfill.ts`
  — pre-existing inconsistency, not introduced here.
- **info:** `payload.sequence` logged raw while the completion path derives
  `extractSequence(sequenceRunId)` — both come from the same enqueue site
  today; harmless.
- **info:** `st_worker` skips the sync entirely on `triggeredBy:'nightly'`
  — pre-existing fast path, not a gap.
- **deferred scope:** `fetchDailyBarsRange`'s other callers (admin tasks,
  rs-time-series worker, `fetchAllSymbols`) don't pass `runId` — only the
  rs-cache fill path (`fetchAndCacheSymbolSeries`) threads it, which is
  the m7 surface the issue names.

## Test results

- `npm --prefix functions run test:sds` — **158/158 green** (13 new specs
  in `corruption-detect-2057.test.ts`: flag-math equivalence incl.
  repair-precedes-flag, structural entries on fetch, `c`-basis anchoring,
  `runId` passthrough, `t`-fallback, silence on clean bars, all three log
  payloads).
- `functions npm run build` (esbuild bundle) — clean.
- `data-pipeline-2057-corruption-attribution.ts` — **4/4 legs PASS**.

## Verdict

**PASS** — all spec items met or properly deferred; the one major axis
finding that touched correctness (silent structural impossibles) plus the
basis divergence and run-attribution gap were fixed in-gate and re-tested.
The remaining major (pipeline consolidation) is recorded for a follow-up
task — folding it in here would have violated the change's scope.

## Next step

`/proj qa 1937 2057`
