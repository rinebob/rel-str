**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1972  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-18  

# Implementation Plan — BE: Signal-Type Filtering

> **Scope update (2026-12-16, post-#1980 review):** the emit-tagging
> (`signal-histogram-generate.ts` §1), `dedupeSignals` `t`-union merge
> (§2), and `assembleArtifact` v2 emit (§3) **shipped in task #1980** —
> review pulled them forward because the v2 contract made the unmerged
> dedupe wrong-in-reach. What remains for #1981: the **live asset regen**
> (§4), verification, and the committed `src/assets/data/signal-histogram.json`
> v2 payload. The sections below remain accurate as as-built history for
> the moved work.

## Architecture overview

The generator tags each emitted candidate with its canonical type id at
emit time, `dedupeSignals` merges the type sets when collapsing co-fires
on (s,d,dir), and `assembleArtifact` writes `signalTypes` + `version: 2`.
Then a live rerun regenerates the committed `signal-histogram.json` — the
script remains the refresh path.

## Boundary

- **Covers:** `functions/scripts/analysis/signal-histogram-generate.ts`
  (emit loop pushes `t:[id]`), `functions/scripts/analysis/
  signal-histogram-universe.ts` (`dedupeSignals` merges `t`;
  `assembleArtifact` emits the v2 envelope), the committed asset regen,
  and the functions-side specs.
- **NOT:** contract changes (SHARED owns them — this task consumes them),
  FE dropdown/store work, adding new detector families to the scan
  (V1+V2 only — the contract admits more, this task doesn't emit them).
- **Cross-area handoffs:** consumes SHARED's `signalTypeId`,
  `SIGNAL_HISTOGRAM_TYPES`, v2 row shape; produces the v2 asset FE reads.

## Files

```
functions/scripts/analysis/signal-histogram-generate.ts   — modified: emit loop
                                                            tags rows with t:[signalTypeId(sig.signalType)]
functions/scripts/analysis/signal-histogram-universe.ts   — modified: dedupeSignals
                                                            merges t; assembleArtifact
                                                            writes signalTypes + v2
tests/functions/.../signal-histogram-universe*.test.ts    — modified/new: dedupe+assemble specs
src/assets/data/signal-histogram.json                     — regenerated v2 (committed asset)
```

## Modules

### 1. `signal-histogram-generate.ts` — emit loop (modified)

Each `sets.emitted` candidate already carries `signalType`
(e.g. `D_ST_TREND_RIDER_V1_LONG`). Push
`{ s: symbol, d: sig.d, dir: sig.direction, t: [signalTypeId(sig.signalType)] }`.
The V1|V2 loop unchanged — type ids flow from the emitted signal, not a
loop variable, so a future detector slotting into the same loop just works.

### 2. `signal-histogram-universe.ts` — `dedupeSignals` (modified)

Currently collapses rows on (s,d,dir) keeping the first. Now: group on
(s,d,dir), union the `t` sets, emit `{s,d,dir,t:[...union].sort()}`.
Sort keeps the artifact deterministic. Every merged row has `t.length ≥ 1`
by construction.

### 3. `signal-histogram-universe.ts` — `assembleArtifact` (modified)

Writes `version: SIGNAL_HISTOGRAM_ARTIFACT_VERSION` (now 2) and
`signalTypes: SIGNAL_HISTOGRAM_TYPES` — snapshot, not reference: the JSON
carries the table, consumers never import the const.

### 4. Regeneration (live run)

`cd functions && npx tsx scripts/analysis/signal-histogram-generate.ts` —
read-only vs prod, full universe rescan, writes tmp+rename into
`../src/assets/data/signal-histogram.json`. Verify the log line: row
count ≈ prior ~75k (dedupe across types unchanged — rows merge, only
`t` grows), then inspect a few co-fired rows.

## Contracts

- Output artifact is exactly the SHARED v2 contract — same field names,
  `t` sorted, `signalTypes` snapshot equals `SIGNAL_HISTOGRAM_TYPES`.

## Decisions

- Type id derived from `sig.signalType` at emit **over** tagging by the
  V1|V2 loop variable — the emitted string is the source of truth; a third
  detector in the loop needs no generator change.
- `t` merged inside `dedupeSignals` **over** tagging post-dedupe — co-fire
  union is only computable before collapse.
- Regen committed in the same BE task **over** a separate data task — the
  asset is the task's deliverable (matches Thread #1901's #1921 shape).

## Sequence / phases

- Phase 1: dedupeSignals + assembleArtifact v2 + specs.
- Phase 2: generator emit-tagging + spec.
- Phase 3: live regen + asset inspection.
- Blocked by: SHARED task (needs `signalTypeId`, `SIGNAL_HISTOGRAM_TYPES`,
  v2 row type). Blocks: FE task (needs the v2 asset to run the surface).

## Prior art / regression

- `dedupeSignals`/`assembleArtifact` live in `signal-histogram-universe.ts`
  (#1921); keep the existing function surfaces — widen don't fork.
- Row count must stay ≈ the pre-dedupe-merged count (same emitted set —
  only `t` fields change). A count regression means the tag path dropped
  signals — that's a defect, not a diff.
- Read-only posture stands — no `ALLOW_PROD_WRITES`, tmp+rename write.

## Verify relay

```
cd functions && npx jest tests/functions/**/signal-histogram*
cd functions && npx tsx scripts/analysis/signal-histogram-generate.ts
# then: node -e "const a=require('../src/assets/data/signal-histogram.json'); \
#   console.log(a.version, a.signalTypes, a.signals.find(r=>r.t.length>1))"
```

## Risks / open seams

- Co-fire rate unknown — expect `t.length>1` to be common (V1+V2 overlap);
  a `t.length>1` count near zero would indicate emit-tagging dropped a version.
- The SYMBOLS= dev slice (`SLICE` path) produces `lists:[]` rows but `t` must
  still populate — the slice exercises the same emit path.
