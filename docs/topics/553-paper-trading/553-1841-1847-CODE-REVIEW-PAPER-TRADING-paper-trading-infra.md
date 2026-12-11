**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1829  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1847  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# Code Review — #1847 BE-T5: cohort exit

**Verdict: PASS**

2 passes: axes run in-context (sub-agent spawn unavailable — `no API
providers available`; precedent #1842–#1846).

## Scope

Exit eval pass gains the cohort seam: a real ledger close on a trade
carrying `positionGroupId` sweeps the group's OPEN option members at
their own same-day marks; a CLOSED governing trade settles stragglers
at its exit fill's date. Diff surface (vs `d44f5764`):

- `exits/eval-pass.ts` — `closeCohort`, optional dep, `cohortCloses`, docstring
- `exits/eval-pass-deps.ts` — prod wiring
- `engine/position-repository.ts` — `listOpenOptionTradesByGroup` (own hunk)
- `engine/options-strategy-pass-orchestrators.ts` — `cohort=` log field
- `functions/package.json` — spec registered in `test:paper-trading`
- `tests/.../eval-pass-cohort.test.ts` — NEW, 9 specs

Foreign hunks excluded: `engine/position-repository.ts` (source-field
cohort work, #1718 — own hunks), `engine/{types,trade-adapter}.ts`.

## Axis 1 — Standards (rel-str-coding-guidelines)

PASS. Dep-seam convention (optional dep → silently ungrouped when
absent, matching `applyGoverningPick?`/`getBars?` precedents on this
interface); module docstring updated for the cohort semantics; comments
explain why at every non-obvious point (mark provenance rule, belt-check,
heal rationale). No new `??` write defaults — the sweep reuses the
already-guarded `deps.applyExit`/`resolveUserId` seams; the new repo
function is a read (unguarded by design, #1855). Deterministic fillIds
(`exit-{id}-cohort-{date}`) make partial-failure reruns safe.

## Axis 2 — Spec (issue ACs + TEST-BE rows)

| AC / TEST-BE row | Evidence | Verdict |
|---|---|---|
| Governing `applyExitFill` + `positionGroupId` → dep → `applyExitFill` each OPEN member at same-day mark | `closeCohort(trade, date)` inside `closeWanted`; spec 1 asserts per-member marks (5.0/3.0), dates, qty, userId | PASS |
| No `positionGroupId` → no cohort lookup | spec 2: `cohortLookups === 0` | PASS |
| Expired/CLOSED members skipped | dep contract: `status==OPEN` query + `isOpenOptionPosition` + belt-check `m.status !== OPEN → continue` | PASS |
| Option positions carry no variantRuns | spec: members minted `variantRuns: []`, asserted absent from `runUpdates` | PASS |
| Idempotent rerun-safe | spec 9: second pass finds nothing, member closed once total | PASS |
| TEST-BE "already-exited stock at accept → options still mint, close at the stock's historical exit date" | heal branch: `closeCohort(trade, exitFill.date)`; spec 7 asserts fill date = STOCK_EXIT, member's mark on that date, AV_EOD provenance | PASS |
| TEST-BE "governing fire → same-day marks / expired-CLOSED skipped / no-variantRuns" | specs 1, 4–6 | PASS |

## Axis 3 — Risk / thermo-nuclear

- **Self-healing coverage gap closed:** if `applyGoverningPick` throws
  inside `policyClose` *after* `applyExit` commits, `closeCohort` never
  fires that night — but the stock is CLOSED, so next pass's heal branch
  settles the members at `exitFill.date`. No permanent stragglers.
- **Cohort can't throw the pass:** the member-list call and every member
  fill are each try/caught into `summary.errors`; heal-branch call sits
  outside evalOne's try but `closeCohort` itself is total.
- **Raced member close** → `applyExitFill` 'not open' throw → error
  entry, others proceed; next pass the member is gone from the listing
  (visible, self-resolving — recorded as nit, acceptable).
- **quoteSource rule** (`exitDate === date ? RH_MCP : AV_EOD`) handles
  the edge where a heal fires on a same-day close (mark came from
  mark-pass, not backfill).
- **Cost:** one indexed group query per closed grouped trade per night —
  empty after the first sweep; candidate set is already bounded to
  trades with ACTIVE runs.
- **Dep wiring** uses `position-repository`'s module `db`, not
  `defaultEvalDeps`'s db param — consistent with that file's pattern;
  flagged as a nit (tests inject the seam regardless).

## Findings

None blocking. Nits recorded (no action):

- Position-repo dep ignores the `defaultEvalDeps` db param (module
  singleton — file's own convention).
- A member raced-closed between list and fill surfaces an error entry
  rather than a silent skip — visible + self-resolving, acceptable.

## Evidence

`npx tsx --test` fresh: 9/9 `eval-pass-cohort`, 20/20 `exit-eval-pass`
regression; suite **647/647** (+9, spec registered in the npm script);
`tsc` zero errors in the #1847 surface (foreign `scripts/verify`
errors: `multi-leg-spread-1890`, `backtest-signal-histogram-*` —
other sessions' WIP); esbuild `lib\index.js` 2.2mb clean.
