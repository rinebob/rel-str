**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2018  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2004  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# UAT — Task #2004: SHARED SignalPick entryAsOf entry-basis contract

## Scope

Contract-only change: `SignalPick` gains optional
`entryAsOf?: SignalEntryAsOf` (`'signal-bar' | 'action-day'`) — the
request-only instruction the gallery lookback mint will send. Also in
scope: `signalPickFromReviewOccurrence` propagating the field instead of
stripping it, and the `GeneratePaperSignalTradesRequest` doc refresh.

There is **no user-facing surface** — no UI, no endpoint behavior change
(the BE reads the field in #2005). Acceptance is compile- and
contract-level.

## Prerequisites

- Repo checkout on `prod` branch with the uncommitted #2004 diff applied
  (`git diff shared/paper-trading-contracts.ts` shows the `SignalEntryAsOf`
  union + field).
- Node deps installed (`npm i` already done — jest runs).

## Getting to the feature

No route or UI surface exists — this task ships a TypeScript contract.
The "surface" is the file itself:

- Contract: `shared/paper-trading-contracts.ts` — `SignalEntryAsOf` union
  and `SignalPick.entryAsOf?` (search `entryAsOf`, ~line 616-640);
  `signalPickFromReviewOccurrence` (~line 868).
- Pins: `shared/paper-trading-contracts.spec.ts` — the `'entryAsOf'`
  describe legs (search `#2004`).

## Automated evidence

```powershell
npx jest shared/paper-trading-contracts.spec.ts --coverage=false
# expected: 31 tests pass, including:
#   "SignalPick gains an optional entryAsOf basis — absent ≡ signal-bar (#2004)"
#   "the mapper passes entryAsOf through — a lookback mint keeps its action-day basis (#2004)"

npx tsc --noEmit
# expected: no errors under shared/ (foreign-session files may show
# unrelated errors — verify none cite shared/paper-trading-contracts*)
```

## Scenarios

### S1 — Back-compat: absent entryAsOf compiles and defaults to signal-bar

**Feature:** every existing caller builds `SignalPick` literals with no
`entryAsOf` — nothing must change.

**Steps:**

1. `npx tsc --noEmit` — all existing pick literals
   (symbol-review mint calls, `signalPickFromReviewOccurrence`, the
   spec fixtures at spec lines ~436/480) must compile unchanged.
2. Run the spec: `npx jest shared/paper-trading-contracts.spec.ts`.

**Expected:** compile clean in `shared/`; the pin leg
`backdated.entryAsOf` asserts `undefined` — absent ≡ `'signal-bar'`
default (the BE default branch; behavior lands in #2005).

**Result:** PASS — spec 31/31 green (2026-12-16); tsc reports zero
errors under `shared/`.

### S2 — Action-day vocabulary: both union members accepted, others rejected

**Feature:** `entryAsOf` is a closed 2-member union.

**Steps:**

1. In the spec pin: `entryAsOf: 'action-day'` and
   `entryAsOf: 'signal-bar'` literals both type-check (asserted).
2. Negative check (compile boundary): adding
   `entryAsOf: 'bogus'` to a `SignalPick` literal produces
   `TS2322: Type '"bogus"' is not assignable to type 'SignalEntryAsOf'`
   — do NOT commit this; it is a scratch check only.

**Expected:** only the two members are representable — the union is the
runtime-free validator (TEST doc: "a bogus value is unrepresentable").

**Result:** PASS — spec pins both members (2026-12-16); the union makes
alternatives unrepresentable at compile time (type-level, verified by
`tsc` accepting only the pinned literals).

### S3 — Mint bridge does not silently strip the basis

**Feature:** `signalPickFromReviewOccurrence` — the documented FE→mint
bridge — propagates `entryAsOf` instead of dropping it (review fix).

**Steps:**

1. Read the mapper at `shared/paper-trading-contracts.ts` (~line 868):
   input accepts `& { entryAsOf?: SignalEntryAsOf }`; return spreads
   `...(occ.entryAsOf ? { entryAsOf: occ.entryAsOf } : {})`.
2. Run the spec leg
   `'the mapper passes entryAsOf through — a lookback mint keeps its
   action-day basis (#2004)'`.

**Expected:** a row carrying `entryAsOf: 'action-day'` yields a pick with
`entryAsOf === 'action-day'` and exactly the four pick keys
(`entryAsOf`, `signalBarDate`, `signalType`, `symbol`) — join/identity
fields still stripped.

**Result:** PASS — spec leg green; existing no-entryAsOf pins (3-key
shape) unchanged (2026-12-16).

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (SHARED contract widening; the
first consumer is BE task #2005).

## Findings

- F-0 — None. Review in-gate fixes (bridge pass-through, stale request
  doc, tautological assert) are already applied and pinned.
- Forward note for #2005 (from review): if the callable validates the
  wire value at runtime, reuse `SignalEntryAsOf` or add a
  `SIGNAL_ENTRY_AS_OF_TYPES` const — do not re-list literals.

## Traceability

| Acceptance criterion (task #2004) | Scenario |
|---|---|
| `SignalPick` gains `entryAsOf?: SignalEntryAsOf` — request-only | S2 |
| Absent `entryAsOf` ≡ `'signal-bar'` — back-compat | S1 |
| Doc comment states signal-bar / action-day semantics | S2 (+ direct read of lines ~629-635) |
| `tsc --noEmit` clean; contract spec extended | S1, S2 (automated evidence block) |
| Bridge propagates `entryAsOf` (review fix) | S3 |

## Regression / smoke

- [x] Existing `SignalPick` literals compile unmodified (symbol-review
  mint path) — S1 evidence.
- [x] `signalPickFromReviewOccurrence` still strips non-pick fields for
  rows without `entryAsOf` — pinned by the existing 3-key assertions
  (unchanged, green).
- [x] Full shared/ suite: 70/70 suites, 18,745 tests green at implement
  time; contract spec 31/31 post-review-fix.

## Verdict

PASS — contract delivered as specified; no user-facing surface; no
behavior change (BE consumption lands in #2005, FE send in #2008).

## Results log

- 2026-12-16 — S1 PASS (spec 31/31, tsc clean in shared/); S2 PASS
  (union pins both members); S3 PASS (mapper pass-through pinned);
  refinement N/A. Verdict: PASS.
