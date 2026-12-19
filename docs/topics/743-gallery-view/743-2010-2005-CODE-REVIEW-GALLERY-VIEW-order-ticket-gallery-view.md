**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2010  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2005  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# Code Review — Task #2005: BE action-day entry basis in signal mint

## Scope reviewed

`git diff` (uncommitted working tree) on:

- `functions/src/paper-trading/passes/backfill-signal-trade.ts` — #2005
  hunks only; foreign #1754 interim-bar hunks in the same file excluded.
- `functions/src/paper-trading/signal-trade-callables.ts` — in-gate fix:
  `entryAsOf` validation + propagation through pick normalization.
- `tests/functions/paper-trading/backfill-signal-trade.test.ts` — 11
  action-day legs + 2 callable legs.
- `functions/scripts/verify/paper-trading-2005-action-day-entry.{ts,md}`
  — new seam-replay + static-pin verify script.
- `743-1946-1971-IMPL-BE-…` doc edits (as-built notes).

## Axes summary

| Axis | Result |
|---|---|
| Standards | No hard violations. 2 minors (verify `as unknown as` cast, dead regex arm) — both fixed in-gate. 3 nits (literal predicate ×4 → hoisted in pass 2; 822-line file pre-existing; sanctioned verify/spec duplication). |
| Spec | All TEST-BE legs covered; PRD mint ACs met after fixes. 1 MEDIUM (group `idDate` signal-dated vs PRD "action date") — fixed in-gate. 2 LOWs — cross-basis resume now heals (ledger-truth entry), `dims.signalId` asserted. |
| Thermo-nuclear | Fundamentally sound. 1 MAJOR — expression tickets stamped `terms.signalDate: signalBarDate`, mixing bases (option legs resolved at the signal day's pick-doc while equity fills at the action day) — fixed in-gate (`signalDate: entryDate`). 4 minors fixed in-gate (literal predicate hoist, resume entry-drift → ledger truth, future-dated pick, stale-corpus pre-signal entry). 2 nits (verify regex — fixed; `signal.marketDate` cosmetic misnomer — inert, nothing reads it). |

## Findings by severity

- **Critical:** none.
- **Major:**
  - Cohort basis split — `terms.signalDate` is the fill path's
    *resolution coordinate* (`signal-expression-fill.ts`: `< marketDate`
    → historical pick-doc, `== marketDate` → live). Stamping
    `signalBarDate` resolved option legs off the signal day's pick-doc
    while equity entered at the action day. **Fixed in-gate:**
    `signalDate: entryDate` (byte-identical for signal-bar picks); the
    trading-day action mint now takes the live branch like a same-day
    mint. `signalContext.barDate`/`origin.signalId` stay signal-dated.
- **Minor (all fixed in-gate):**
  - Group `idDate` keyed `signalBarDate` vs PRD ("create date is the
    action date") → keyed on `entryDate`; spec leg pins it.
  - Resume entry drift — action-day `entryIdx` recomputed off today's
    `marketDate`, so a later re-mint deduped without walking new bars
    (and a crashed signal-bar mint under an action-day re-pick could
    never heal). `entryIdx` now keys on `seededEntry.date` — ledger
    truth — for any resume; spec leg walks a Monday bar after a
    Saturday mint.
  - Time-inverted mints — future-dated `signalBarDate` or stale corpus
    could mint entry before the signal. Guard:
    `entryDate < signalBarDate` → error (action-day only).
  - `handleGeneratePaperSignalTrades` normalization dropped `entryAsOf`
    (the in-gate fix from implement — confirmed necessary + correct:
    propagate + `invalid-argument` on unknown values).
  - `item.entryAsOf === 'action-day'` literal ×4 → `actionDayEntry`
    const hoisted.
  - Verify script leg-2 tautological regex → pins the propagation line;
    `as unknown as` → `satisfies`.
- **Nit (not fixed):**
  - `backfill-signal-trade.ts` at ~850 lines (>400 §1 smell line) —
    pre-existing debt, this task adds ~40; flag for future
    decomposition, not a blocker.
  - `synthesizeComputedSignal.marketDate = signalBarDate` — cosmetic
    misnomer under action-day; nothing in the mint reads it.
  - Verify Leg 1 duplicates spec legs — sanctioned convention.

## Test results

- `tsx --test backfill-signal-trade.test.ts` — **67/67** green (11
  action-day legs + 2 callable legs + 4 post-fix legs).
- `npm run test:paper-trading` — **657/657** green.
- `npx jest --coverage=false` — **365/365 suites, 24,636** tests green.
- `npx tsc -p functions/tsconfig.json` — clean in scope (pre-existing
  foreign `scripts/verify` errors only).
- `npx tsx scripts/verify/paper-trading-2005-action-day-entry.ts` —
  **PASS 13/13**.

## Pass protocol

- First pass complete — three axes reported: 1 major (cohort basis
  split), 1 medium (group idDate), minors: resume entry drift, future
  pick, stale corpus, ×4 literal, verify regex/cast, `dims.signalId`
  unasserted; nits: file size, `signal.marketDate`, verify duplication.
- Second pass complete — all major/minor findings fixed in-gate and
  re-verified: 4 new spec legs green (67/67), relay 657/657, verify
  13/13; no finding slipped the axes' union; pass-2 edits introduced no
  new surface.
- Convergence: PASS — no remaining critical or major findings.

## Verdict

**PASS**
