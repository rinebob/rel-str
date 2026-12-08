**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1859  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1865  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# CODE-REVIEW: #1865 — BE: options-enabled-sync script — computeWritePlan + add/--remove modes + batch writes

**Verdict: PASS** — 0 critical, 0 major, 0 minor, 3 nits.

⚠ Review axes ran **in-context** — `run_subagent` was unavailable (no API
providers), same caveat as the #1862/#1863 reviews.

## Scope under review

| File | Change |
|------|--------|
| `functions/scripts/options-enabled-sync.ts` | new — `computeWritePlan` + `parseModeArgs` seams, add/--remove CLI, single-`WriteBatch` commit, `DRY_RUN` |
| `tests/functions/options-enabled-sync.test.ts` | new — diff-table spec (node:test, 20 cases) |
| `functions/scripts/verify/options-enabled-sync-1865.ts` | new — 16-check verify (seam self-test + real prod DRY_RUN legs + `--from-sa` deferral pin) |
| `functions/scripts/verify/options-enabled-sync-1865.md` | new — task guide |
| `functions/scripts/verify/README.md` | index row + run-order #77 |
| `functions/scripts/verify/run-all.ts` | registry entry |

## Standards axis — clean

- Follows the `backfill-orphan-st-symbols.ts` convention: header doc,
  `getApps()/initializeApp` ADC init, `DRY_RUN` env, tsx entry guard
  (`process.argv[1]` endsWith check — spec imports never trigger `main`).
- Exported pure seam is side-effect-free; `main()` holds all IO.
- One `WriteBatch` for flags + clears + singleton; >500-op guard throws
  before commit.
- Clears go through `FieldValue.delete()` — `StSymbolPatch` makes a `false`
  write unrepresentable.
- Spec follows the `tests/functions/` node:test convention (assert/strict).
- Lint clean; no unused imports; no secrets or env leakage.

## Spec axis — all 7 ACs met

| AC | Evidence |
|----|----------|
| add stamps `optionsEnabled:true` + `optionsEnabledSyncedAt`, upserts singleton `source:'manual'` | `main()` merge-set per flag + whole-doc `set` on `st-config/optionsEnabledSymbols` |
| `--remove` clears via `FieldValue.delete()`, strips from array | `clear` ops `batch.update` with the delete sentinel; `nextArray = flagged − named` |
| `computeWritePlan` exported; idempotent empty diffs; `skippedNoDoc`; `nextArray` sorted/deduped/uppercase | spec pins all four properties |
| one WriteBatch under the 500-op limit | guard throws at `ops > 500` before any write |
| `DRY_RUN` prints plan without writing | verified live (verify legs 2–3) |
| spec covers add/remove diff table + mode parsing | 20/20 cases green |
| spec green | `tsx --test` — 20 pass / 0 fail |

**Deviations recorded:** (a) AC wording says `npx jest` — the repo runner
for `tests/functions/` is `tsx --test` (node:test); the spec is green via
the real convention. (b) `computeWritePlan` implements the `from-sa` arm —
it's the documented seam shape and pure set math; the CLI parses
`--from-sa` but defers transport to #1867 (exit 1 + deferral message,
pinned by verify leg 4). (c) `optionsEnabledSyncedAt` is stamped on clears
as well — records the last sync touch; flag semantics unaffected.

## Thermo-nuclear axis — nits only

- **Nit** — spec helper `sorted()` shallow-copies but does not sort (the
  seam already sorts); cosmetic rename candidate.
- **Nit** — a whitespace-only positional arg parses to an empty `named`
  set, yielding an empty plan that still rewrites the singleton doc with
  identical content (~1 redundant write, harmless).
- **Nit** — the flag patch carries a `StSymbolPatch` annotation while the
  clear patch is an inline literal — style asymmetry, both compile-clean.

## Test results

- `tsx --test ../tests/functions/options-enabled-sync.test.ts` — **20/20 PASS**
- `npx tsx scripts/verify/options-enabled-sync-1865.ts` — **16/16 OK** (incl. live prod DRY_RUN legs)
- Full jest suite — **356 suites / 23,184 tests green**
- `tsc --noEmit -p tests/tsconfig.json` — 0 errors in new files (184 pre-existing errors in foreign in-flight specs, untouched by this task)

## Pass sequence

```text
First pass complete — 0 critical, 0 major, 0 minor, 3 nits
Second pass complete — no new findings; full coverage of the 6-file diff; error paths examined
Convergence: PASS
```
