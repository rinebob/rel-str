**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2026  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2030  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Code Review — Task #2030: Shared live-resolution orchestrator + BE re-point

## Scope

Extraction of `signal-expression-fill`'s private `resolveLegLive` into
`shared/option-live-resolution.ts` (`resolveOptionLegLive` +
`resolveOptionLegsLive`, fetcher-injected), `calendarDaysBetween` +
`parseNum` canonicalized to `shared/common.ts`, `liveOptionFetchers`
adapter added to `rh-mcp-shapes`, and re-point of **two** BE consumers
(`signal-expression-fill` live branch, `expression-fill-pass`
`selectContract`).

## Standards

No hard violations. Judgement calls — all remedied in-gate:

- `parseLiveNum` duplicated `parseNum` → hoisted canonical to
  `shared/common.ts`; `rh-mcp-shapes` re-exports (same pattern the diff
  used for `calendarDaysBetween`).
- Dedup semantics not applied at the only caller → fixed (see Spec).
- `resolveOptionLegsLive` had no production caller at review time —
  staged for the FE blueprint; became live when `fillTicket` adopted it.
- Brittle `reason: stringContaining('0')` assertion → tightened to
  `'0 candidates'`.
- `strictIsoDaysBetween` (options-common) vs `calendarDaysBetween`
  leniency distinction — documented at both sites; accepted.

## Spec

All four task ACs met. Findings — remedied in-gate:

- **Dedup hole (major)**: `fillTicket`'s per-leg loop bypassed
  `excludeContractIds` — two legs at the same coordinate could mint the
  same contract (`manage-open-pass` documents this hazard). Live branch
  now calls `resolveOptionLegsLive` once per ticket — deduped, and
  same-`{type|dte}` legs share one fetch round.
- **Unreachable `optionId`-absent edge (minor)**: id-less instruments
  can't carry a quote → `optionId` is guaranteed on resolved legs.
  Contract tightened to `optionId: string` (candidacy precondition
  restructured); TEST doc edge case corrected to match.
- **Literal empty-expiration case** — added to the spec.
- Mark-check relocation verified behavior-identical: the #1844 original
  also admitted mark-less candidates and checked `selected.mark` after
  the select — the caller-side check preserves semantics exactly.

## Thermo-nuclear

Not-approved at pass 1; all majors remedied in-gate:

- **Major 1 — dedup hole** (same as Spec finding): closed via
  `resolveOptionLegsLive` in `fillTicket`.
- **Major 2 — third copy**: `expression-fill-pass.selectContract` was a
  verbatim duplicate of the extracted orchestration → re-pointed through
  `resolveOptionLegLive` (template → signed-delta `OptionLeg` adapter,
  ~91 lines → ~50). `manage-open-pass`'s near-copy uses DTE-band +
  `selectOptionContract` — genuinely different machinery; deferred as a
  follow-up consolidation note, not this task.
- **Major 3 — per-leg refetch waste**: `resolveOptionLegsLive` now
  caches the fetched chain per `{type|dte}` coordinate.
- Minor: `strictIsoDaysBetween` leniency note (documented); `parseNum`
  hoisted (canonical home); `lastType` stub coupling + `requireDep` cast
  — accepted (spec-local convenience / pre-existing).

## Test results

- `shared/option-live-resolution.spec.ts`: 11 tests green (ordering +
  4-expiry cap + tie rule, candidacy exclusions, signed puts, mark
  absent, both no_contract shapes, dedup + per-`{type|dte}` fetch
  sharing, malformed-date throw).
- BE regression: `signal-expression-fill` 19/19 + `expression-fill-pass`
  37/37 = **56/56 green** — both re-pointed passes behavior-identical.
- Full jest suite: **366/366 suites, 24,686 tests green**.
- `tsc --noEmit` clean on all touched files; esbuild bundle clean.
  (Pre-existing foreign errors in `scripts/verify/multi-leg-*` and
  `paper-trading-1950` — other sessions' WIP, untouched.)

## Pass sequence

```text
First pass complete — 3 axes ran in parallel: Standards (no hard
violations, 5 judgement calls), Spec (all ACs met, 2 real findings),
Thermo (not-approve: dedup hole + third copy + refetch waste). All
major findings fixed in-gate.
Second pass complete — remedies re-verified against the final diff:
dedup closed via resolveOptionLegsLive, third copy re-pointed, chain
cached per coordinate, optionId contract tightened, specs green,
56/56 + 24,686 tests pass. No remaining majors.
Convergence: PASS — no new findings; accepted nits documented.
```

## Verdict

**PASS**

## Follow-up notes (accepted, not blocking)

- `manage-open-pass.ts:229-282` near-copy of the orchestration (DTE-band
  + `selectOptionContract`) — consolidation opportunity when that pass
  next changes.
- `st-overview-helper.ts:19` has a same-named `parseNum` with a
  different signature — pre-existing, untouched.
