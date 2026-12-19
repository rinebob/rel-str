**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Issue:** #2043  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2045  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — FE-1: minted-row emit (closeDate markers + missing-leg-data)

## Verdict: PASS

Three axes + full suite; `npx tsc --noEmit` clean on all touched files. One review pass plus in-gate fixes; no second pass needed — small, additive diff.

## Pass sequence

1. **First pass** — three axes in parallel (standards / thermo-nuclear / spec-vs-doc) + full suite in background.
2. **In-gate fixes** — spec-coverage nit + two standards nitpicks applied and re-verified (60/60 touched-suite specs green).

## Standards

No hard violations. Change is compact, idiomatic, and follows the file's degrade-don't-throw convention.

Nitpicks, addressed in-gate:

- ~~`minted` factory duplicated verbatim across the #2044 and #2045 describes~~ — **fixed**: hoisted to file scope next to `optLeg`/`posRow`.
- ~~`'spread' in entries[0] && entries[0].markerDates` opaque-assert idiom~~ — **fixed**: `toMatchObject({ markerDates: [...] })`, matching the file's own convention.
- `rowDates.forEach((d) => b.dates.add(d))` repeated on all three arms — left as-is: uniformity across the three branches is intentional, and a local helper adds indirection without removing real duplication.
- Inline `// Minted legs carry…` comment — borderline-duplicate of the file-header block; kept because it marks *which* legs the loop inspects (minted-only) at the point of use.

## Spec

| AC | Verdict |
|---|---|
| 1-leg minted row → `PlottedContractEntry` | Met — #2044 parity specs unchanged + new closeDate spec |
| ≥2-leg minted row → `PlottedSpreadEntry` | Met — parity + closeDate marker specs |
| `markerDates` = [openDate] + `closeDate` when present | Met — closed-spread, closed-contract, and open-position (no phantom close) specs; lands on **both** arms per IMPL §6 as-built note |
| Missing/`legs`-absent rows → named `missing-leg-data` rejection | Met — absent + empty-legs spec, `RejectedReason` extended, exhaustive label switch case added |
| `rowEmitKey`/`legsSignature`/`toPairLines`/`singleOptionLeg` unchanged on both row kinds | Met — no behavioral change for well-typed rows; legs-less rows degrade via `?.`/`= []` guards instead of throwing (declared as-built) |

No scope creep — the only deviation from the literal "no changes" bullet (defensive guards) is declared in the IMPL §6 as-built note, and TEST-FE §Edge Cases prescribes exactly this degrade-not-throw behavior.

- ~~`missing-leg-data` label had zero spec coverage~~ — **fixed in-gate**: assertion added to `option-chart-services.spec.ts` rejection-label spec.

## Thermo-nuclear

- **Verify-gate — `closeDate > expiration` silently drops the close marker**: `computeMarkerSpans` (`options-contract-chart-series.builder.ts:141`) and `allDates` (`plotted-contracts-feature.ts:220`) both filter marker dates to `d <= expiration`. **Resolved** — closeDate is stamped by the ledger's settlement pass as the *observed close-bar date*: verify script `paper-trading-engine-settlement-724` pins `closeDate = expiration date` for a normal expiry and `closeDate = prior Friday` for a weekend expiry. An option cannot trade past expiration, so `closeDate <= expiration` holds by construction — the filter can't drop a real close marker.
- **Minor — `boundVisible` treats closeDate as a pick day**: if openDate falls outside the study bound but closeDate inside, the shown `openDate` becomes the closeDate and `position` window clips to the close day onward. Edge-case wrong output; flagged, not fixed (requires a bound-vs-lifecycle decision in the component).
- **Minor — closeDate round-trips into the textarea as a pseudo pick line**: `emitEntriesToChart` rewrites markerDates to `date,id` lines; a closeDate re-parsed by `parsePlottedEntries` is indistinguishable from a pick day and feeds `contextAnchor`. Semantic conflation the format can't express — flagged for awareness.
- **Minor — picker/replay-table templates iterate `row.legs` unguarded**: `@for (leg of row.legs)` throws on a legs-absent row. Latent — no producer of legs-absent rows exists until #2047's adapter; recorded here so FE-3 wires `row.legs ?? []` (or a row-level arm) when real data lands.
- **Minor — `closeDate < openDate` unconstrained**: corrupt data would make `markerDates[0]` the close. Data-dependent; same-day round-trip dedupes correctly via the `Set`. Accepted.
- Rejected-bucket `raw` now counts closeDates ("(2 days, 2 legs)") — cosmetic, arguably more accurate.
- `rejectionReasonLabel` is the **only** `RejectedReason` consumer — no reason-keyed filters/counters miss the new case (verified).

## Findings ledger

| # | Severity | Finding | Disposition |
|---|---|---|---|
| 1 | major? | closeDate > expiration could drop the close marker | Resolved — `closeDate <= expiration` by construction in the settlement writer (observed-close date) |
| 2 | minor | `boundVisible` closeDate-as-openDate edge in `position` window | Flagged — deferred, needs a bound-vs-lifecycle decision |
| 3 | minor | closeDate round-trips through `date,id` textarea as pseudo-pick | Flagged — format limitation, stable no-corruption |
| 4 | minor | picker/table templates iterate `row.legs` unguarded | Latent — tracked for #2047 adapter (no legs-absent producer yet) |
| 5 | minor | `closeDate < openDate` unconstrained | Accepted — data-dependent, same-day dedupes |
| 6 | nit | `minted` factory duplicated ×2 | Fixed in-gate — hoisted to file scope |
| 7 | nit | opaque spread-marker assert idiom ×3 | Fixed in-gate — `toMatchObject` |
| 8 | nit | `missing-leg-data` label unspec'd | Fixed in-gate — assertion added |
| 9 | nit | reject-bucket `raw` day-count includes closeDates | No action — cosmetic, more accurate |

## Test results

- `npx jest` full suite: **364/366 suites, 24,789/24,796 green** on first run; the 7 failures were all in `options-contract-chart` / `option-chart` / `symbol-review` suites under **foreign in-flight edits** (`sess-20261206-ohlc`, #1892 pane-gating) — all 4 implicated suites re-run clean (177/177), confirming flake/not-this-task. My touched suites: 60/60 green.
- `npx tsc --noEmit`: clean on every touched file (15 pre-existing errors in committed `scripts/bulk-swing-sweep.ts` + `portfolio-dashboard.store.spec.ts` — unrelated, on HEAD).
- New specs this task: 5 emit specs (closeDate ×3, missing-leg-data, pick-doc regression pin) + 1 label assertion.

## Files reviewed

`src/app/features/savant-trader/utils/contract-list-emit.util.ts` (+ spec), `src/app/features/savant-trader/utils/plotted-pairs.util.ts`, `src/app/features/savant-trader/pages/option-chart/option-chart-load.service.ts` (+ `option-chart-services.spec.ts`), `docs/topics/1243-options/1243-1963-2035-IMPL-OPTIONS-FE-contract-viewer-strategy-list-port.md` (as-built note)
