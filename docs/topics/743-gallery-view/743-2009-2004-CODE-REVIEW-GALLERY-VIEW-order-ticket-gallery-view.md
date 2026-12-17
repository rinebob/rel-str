**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2009  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2004  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Code Review — Task #2004: SHARED SignalPick entryAsOf contract

## Scope reviewed

`git diff` on `shared/paper-trading-contracts.ts` +
`shared/paper-trading-contracts.spec.ts` (uncommitted; ~80 lines, purely
additive contract surface). All other worktree changes belong to parallel
sessions and were excluded.

## Axes summary

| Axis | Result |
|---|---|
| Standards | No hard violations. 2 judgement calls — tautological `basis` pin (fixed in-gate), possible runtime-const need at BE validation time (forward note, not this task's surface). |
| Spec | All 4 ACs met. 1 seam found — `signalPickFromReviewOccurrence` stripped `entryAsOf` via `Pick` enumeration (fixed in-gate). |
| Thermo-nuclear | Clean. Named union > boolean and > inline union (consistent with `AnalysisRowSource`, `GoverningPolicy` precedents); union is honest vocabulary not Speculative Generality. 1 minor stale doc (fixed in-gate), 2 nits. |

## Findings by severity

- **Critical:** none.
- **Major:** none.
- **Minor:**
  - `signalPickFromReviewOccurrence` (`paper-trading-contracts.ts:858`)
    dropped `entryAsOf` — the documented FE→mint bridge would silently
    discard the lookback basis. **Fixed in-gate:** input widened to
    `& { entryAsOf?: SignalEntryAsOf }`, spread into the returned pick,
    pass-through pinned in spec.
  - `GeneratePaperSignalTradesRequest` doc ("request shape is identical
    either way") went stale with the new field. **Fixed in-gate:** now
    notes `entryAsOf` opts into action-day entry.
- **Nit:**
  - Tautological `const basis: SignalEntryAsOf = 'action-day';
    expect(basis).toBe('action-day')` in the new pin — **fixed in-gate**
    (dropped; the two meaningful asserts remain).
  - Naming — `SignalEntryAsOf` reads date-like vs `SignalEntryBasis`.
    **Not fixed:** "as-of" is the vocabulary the PRD/IMPL docs already
    use (`entryAsOf`); renaming churns the doc-set for no semantic gain.
- **Forward note (not a finding — for #2005):** if the BE validates the
  wire value, it may need a runtime allowlist — reuse the exported
  `SignalEntryAsOf` type or add a `SIGNAL_ENTRY_AS_OF_TYPES` const rather
  than re-listing literals (duplication).

## Test results

- `npx jest shared/paper-trading-contracts.spec.ts` — 31/31 green.
- Full suite — 365/365 suites, 24,531 tests green.
- `npx tsc --noEmit` — clean in scope (15 pre-existing foreign errors in
  `portfolio-dashboard.store.spec.ts`/`bulk-swing-sweep.ts`, parallel
  session files).

## Pass protocol

- First pass complete — three axes reported: 0 critical, 0 major, 2 minor
  (bridge strip, stale request doc), 2 nits; all minors/1 nit fixed
  in-gate; full suite green.
- Second pass complete — union of findings verified against the updated
  diff (mapper pass-through + doc refresh + spec leg); no finding slipped
  the axes; no new surface beyond the in-gate fixes.
- Convergence: PASS — no remaining critical or major findings.

## Verdict

**PASS**
