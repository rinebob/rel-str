**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #2024  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #1981  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# UAT — BE: generator type-tagging + dedupe merge + regenerate artifact (#1981)

## Scope

Task #1981 delivers the committed v2 histogram artifact: the generator's
emit-tagging, `dedupeSignals` `t`-union merge, and `assembleArtifact` v2
envelope (all shipped under #1980) exercised against the live corpus and
written to `src/assets/data/signal-histogram.json`. The verify tooling
was extended for v2 (`1921-generate`) and the two older verify scripts
(1919-aggregate, 1920-universe) repaired under the required-`t` contract.

Task acceptance criteria:
1. Emit loop pushes `{s,d,dir,t:[signalTypeId(sig.signalType)]}` — id from emitted signalType (evidenced by asset data; shipped #1980)
2. `dedupeSignals` merges `t` sets (sorted union) on (s,d,dir) collapse (evidenced by asset data; shipped #1980)
3. `assembleArtifact` writes `version: 2` + `signalTypes` snapshot (evidenced by asset data; shipped #1980)
4. Committed `src/assets/data/signal-histogram.json` regenerated — ≈75k rows, `t.length>1` rows present
5. Specs green per TEST-BE (dedupe/assemble suites)

Review-round fixes this UAT also confirms:
- `universe.union` declared on the contract type (drift pre-dated the
  task; now typed) — S1
- unregistered-id error detail filters to unregistered ids only — code
  read during review; the gate's green path is exercised by S2

## Prerequisites

- Repo at `prod` with the task's uncommitted changes in the tree.
- ADC credentials for prod reads (`1920`/`1921` verify scripts read
  Firestore — no writes, no `ALLOW_PROD_WRITES` needed).
- From repo root: `npx tsx` available (devDependency).
- No UI surface — the deliverable is a committed data asset + scripts;
  acceptance is command-line evidence, same precedent as #1919/#1921/#1980.

## Getting to the feature

No route — this is a BE data task. The "surface" is the committed asset:

```powershell
cd C:\aa\projects\rel-str
npx tsx .devin/tmp/uat-1981-v2asset.ts    # asset contract assertions
cd functions
npx tsx scripts/verify/backtest-signal-histogram-1919-aggregate.ts
npx tsx scripts/verify/backtest-signal-histogram-1920-universe.ts
npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts
```

The asset lives at `src/assets/data/signal-histogram.json` (single-line
JSON — inspect via node, not an editor).

## Automated evidence (executed this session)

- `npx tsx .devin/tmp/uat-1981-v2asset.ts` — **16/16 checks pass**
- `npx tsx scripts/verify/backtest-signal-histogram-1919-aggregate.ts` — **ALL CHECKS PASSED** (contract leg incl. `version === 2` pin, attr-miss unclassified, aggregation math)
- `npx tsx scripts/verify/backtest-signal-histogram-1920-universe.ts` — **ALL CHECKS PASSED** (live universe resolve, attr join, dedupe `t`-union leg)
- `npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts` — **ALL CHECKS PASSED** (v2 contract shape, registry snapshot, co-fire census, `st-signals` ground truth 93%, universe sanity)
- `npx jest signal-histogram --coverage=false` — **5 suites / 81 tests green** (artifact, aggregate, universe dedupe/assemble, store spec incl. `union` fixture)
- Full suite (post all in-gate fixes, same session): **24,616/24,616 tests, 365/365 suites**
- `npx tsc --noEmit -p functions/tsconfig.json` — clean on all touched paths

## Scenarios

### S1 — v2 envelope

- **Confirms:** committed asset is the v2 contract — `version: 2`,
  `signalTypes` snapshot deep-equals `SIGNAL_HISTOGRAM_TYPES`, every
  registry id registered; `universe.union` now a declared field.
- **Steps:** `npx tsx .devin/tmp/uat-1981-v2asset.ts` (S1 block).
- **Expected:** all 6 envelope checks PASS.
- **Result:** ☑ PASS — version 2, snapshot deep-equals registry,
  `union: 349` ≥ `resolved: 344` (16 checks incl. S2/S3).

### S2 — row contract + co-fire census

- **Confirms:** every row carries sorted, non-empty, registered `t`;
  row count ≈ prior; co-fire merge exercised in the real corpus.
- **Steps:** same script, S2 block; INFO lines print the census and a
  sample co-fired row.
- **Expected:** 75,051 rows; co-fired=19,900, V1-only=30,265,
  V2-only=24,886 (sums exactly); sample co-fired row
  `{"s":"CSCO","d":"2019-10-01","dir":"short","t":["D_ST_TREND_RIDER_V1","D_ST_TREND_RIDER_V2"]}`.
- **Result:** ☑ PASS — all checks green; census matches the verify
  doc's reference numbers verbatim (`backtest-signal-histogram-1921.md`).

### S3 — sort / dedupe / attr coverage

- **Confirms:** artifact invariants — rows sorted by (d,s), fully
  deduped on (s,d,dir), every signaled symbol keyed in the attr table.
- **Steps:** same script, S3 block.
- **Expected:** all PASS.
- **Result:** ☑ PASS.

### S4 — live ground truth vs `st-signals`

- **Confirms:** generated dates sit within ±5d of real CONFIRMED
  emission docs (coverage gate ≥40%/symbol, ≥50% overall — not exact
  equality by design; partial-bar + bar-revision drift is structural).
- **Steps:** `cd functions && npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts` — leg 2 spot-checks SPY/QQQ.
- **Expected:** `ALL CHECKS PASSED`; CONFIRMED coverage ~93%.
- **Result:** ☑ PASS — 13/14 keys covered (93%), all legs green.

### S5 — legacy verify scripts under v2 contract

- **Confirms:** the two older scripts that broke on the required-`t`
  type were repaired — `t` literals, `signalTypes` + `union` on the
  artifact literal, version pin 1→2, `t`-union assert in 1920 leg 3.
- **Steps:** run 1919-aggregate and 1920-universe as above.
- **Expected:** both `ALL CHECKS PASSED`.
- **Result:** ☑ PASS — both green live (1920 exercises Firestore legs).

### S6 — TEST-BE spec coverage

- **Confirms:** dedupe sorted-union / single-fire / no-merge /
  never-empty `t`; assemble v2 + snapshot + non-mutation; emit-tagging
  via SHARED `signalTypeId` spec — per TEST-BE unit table.
- **Steps:** `npx jest signal-histogram --coverage=false`.
- **Expected:** 5 suites green (artifact 5, aggregate incl. type-filter,
  universe dedupe/assemble, store spec).
- **Result:** ☑ PASS — 81/81.

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (committed data asset +
  diagnostic scripts; FE consumption is task #1982).
- **Result:** ☑ N/A

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| Emit `t:[signalTypeId(sig.signalType)]` per row | S2 (all rows carry registered ids; shipped #1980, asset-proven) |
| `dedupeSignals` merges `t` sorted union | S2 (19,900 co-fired rows, sorted) + S5 (1920 leg-3 union assert) |
| `assembleArtifact` v2 + `signalTypes` snapshot | S1 |
| Regenerated committed asset ≈75k, `t.length>1` present | S1–S3 |
| Specs green per TEST-BE | S6 |
| (Review fix) `union` contract-declared | S1 |
| Ground truth vs `st-signals` (IMPL §4 verification) | S4 |

## Regression / smoke

- [x] Aggregation math unchanged — 1919-aggregate contract legs all PASS (sector/capTier/lists, unclassified attr-miss, ∧ compose)
- [x] Universe resolution unchanged — 1920 leg-1 counts + leg-2 attr join green live
- [x] FE store version guard accepts the v2 asset — store spec compile+run green (fixture now carries `union`)
- [x] Full suite — 24,616/24,616, 365/365 suites post all edits

## Verdict

**PASS** — the v2 artifact is regenerated, committed, contract-complete,
and ground-truthed; verification tooling is green under the v2 contract.

## Results log

- 2026-12-17 — initial run: S1–S6 all PASS. uat tsx 16/16; verify ×3
  ALL CHECKS PASSED; jest 81/81 touched + 24,616/24,616 full.
