**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2039  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2005  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# UAT — Task #2005: BE action-day entry basis in signal mint

## Scope

`backfillSignalTrade` consumes `SignalPick.entryAsOf`: an `'action-day'`
pick enters at the last stored bar on/before the action day's market date
(weekend click → Friday's close) instead of backdating to the signal bar.
Also in scope: cohort records (group `idDate`, expression
`terms.signalDate`) keying on the entry date, staged tickets draining
inline only when the entry precedes today, basis-independent dedupe,
and the error guards. There is **no user-facing surface** — the first UI
consumer is FE task #2008. Acceptance is behavioral, exercised through
the dep-seamed mint replay and the spec/relay harness.

## Prerequisites

- Repo checkout on `prod` with the uncommitted #2005 diff applied
  (`git diff functions/src/paper-trading/passes/backfill-signal-trade.ts`
  shows the `lastBarIdxOnOrBefore` helper + `entryDate` branches).
- Node deps installed in `functions/` (`npm i` already done — tsx runs).
- No env vars or credentials — the verify script replays the mint over
  an in-memory store with the real `applyEntryFill`/`applyExitFill`
  ledger; every write dep is stubbed (per the prod-write guardrails).

## Getting to the feature

No route or UI surface exists — this task ships a Cloud Functions mint
pass. The "surface" is the code + its harness:

- Implementation: `functions/src/paper-trading/passes/backfill-signal-trade.ts`
  — `lastBarIdxOnOrBefore` (~line 168), `entryIdx`/`entryDate` branches
  (~line 380), `postEntryBars` bound (~line 430), cohort `idDate`/
  `terms.signalDate` on `entryDate` (~lines 520/610).
- Callable in-gate: `functions/src/paper-trading/signal-trade-callables.ts`
  — `entryAsOf` propagation + unknown-value `invalid-argument` (~line 110).
- Pins: `tests/functions/paper-trading/backfill-signal-trade.test.ts` —
  `describe('backfillSignalTrade — action-day entry basis (#2005)')`.
- Replay: `functions/scripts/verify/paper-trading-2005-action-day-entry.ts`.

## Automated evidence

```powershell
npx tsx --test tests/functions/paper-trading/backfill-signal-trade.test.ts
# expected: 67 tests pass (15 action-day + 2 callable-validation legs)

cd functions
npm run test:paper-trading
# expected: 657/657

npx tsx scripts/verify/paper-trading-2005-action-day-entry.ts
# expected: PASS — 13 checks, 0 failed
```

## Scenarios

### S1 — Weekend action-day mint enters at the last trading day's close

**Feature:** `entryAsOf: 'action-day'` on a weekend click resolves entry
to Friday's stored bar — `fill.date`, entry close, `daysHeld` all key on
`entryDate`.

**Steps:**

1. `npx tsx scripts/verify/paper-trading-2005-action-day-entry.ts`
   (Leg 1, weekend replay — `now()` inside the Sat–Sun window).
2. Spec leg `action-day pick enters at the last stored bar ≤ the
   action day — weekend click lands on Friday's close`.

**Expected:** verify legs `weekend click → created` and
`weekend click → entry at Friday close (SDS_BARS)` pass; marks begin at
entry with no back-marks (`daysHeld` counts forward from `entryDate`).

**Result:** PASS — verify legs 1–5 green; spec leg green (2026-12-18).

### S2 — Provenance keeps the signal's date; `entryAsOf` in no dedupe key

**Feature:** `signalId`/`tradeId`/`occurrenceId`/`signalBarDate`
overrides still key on the firing; `entryAsOf` appears in no id or
dedupe key — a later re-pick under the other basis dedupes.

**Steps:**

1. Verify leg `weekend click → provenance keeps the signal date`.
2. Spec legs `provenance keeps the signal's date — signalBarDate/
   occurrence ids still key on the pick`,
   `a signal-bar-basis mint dedupes an action-day re-pick`, and
   `an action-day-basis mint dedupes a signal-bar re-pick — symmetric`.

**Expected:** provenance fields carry the signal bar's date while
`fill.date`/`daysHeld` carry the entry's; both cross-basis re-mints
return `deduped`, not a second cohort.

**Result:** PASS — verify leg + all three spec legs green (2026-12-18).

### S3 — Cohort records share the entry basis

**Feature:** group `idDate` and expression `terms.signalDate` key on
`entryDate`, not `signalBarDate` — the option cohort resolves contracts
at the entry day's pick-doc (review major fix), and the group id date
matches the PRD's "create date is the action date".

**Steps:**

1. Spec leg `cohort keys on the ENTRY date — group idDate + expression
   terms.signalDate, not the signal`.
2. Static read: `backfill-signal-trade.ts` — `createPositionGroup` and
   `emitExpressionTickets` take `entryDate` (~lines 520/610).

**Expected:** group id `{SYM}-{YYMMDD(entry)}-grp-{NN}`; expression
ticket `terms.signalDate === entryDate` — equity and option legs share
one basis (byte-identical for signal-bar picks where entryDate ≡
signalBarDate).

**Result:** PASS — spec leg green (2026-12-18).

### S4 — Staged tickets drain only when entry precedes today

**Feature:** the staged-drain branch keys on `entryDate < marketDate` —
weekend mints resolve staged tickets inline; trading-day mints leave
them for the noon-PT pass.

**Steps:**

1. Verify legs `weekend click → staged tickets drain inline
   (entry < marketDate)` and `trading-day click → tickets stay staged
   for the noon-PT pass`.
2. Spec legs `entry date < market date drains staged tickets inline`
   and `a trading-day action mint keeps tickets staged — the noon-PT
   pass owns today`.

**Expected:** weekend replay emits expression tickets with fills;
trading-day replay mints them staged (no fills until the drain pass).

**Result:** PASS — verify legs 5 + 8, both spec legs green (2026-12-18).

### S5 — Post-entry walk bounded at the market date

**Feature:** `postEntryBars` (slice bounded at `marketDate`) is shared
by the resume marks audit and the forward walk — a stray future-dated
bar mints no mark and never reads as "missing" on re-mint; a later
re-mint resumes from the stored entry fill (ledger truth), not a
recomputed entry.

**Steps:**

1. Spec legs `a stray future-dated bar mints no post-action-day mark —
   and never counts as missing on re-mint` and `a later re-mint resumes
   from the STORED entry fill — bars since Friday walk, ledger truth
   wins`.

**Expected:** no mark with `date > marketDate`; re-mint returns
`deduped`; the resume walk starts at `seededEntry.date`.

**Result:** PASS — both legs green (2026-12-18).

### S6 — Guards error honestly

**Feature:** no stored bar on/before the action day → the same
`no stored bar` error shape; `entryDate < signalBarDate` (future-dated
pick or stale corpus) → explicit error, never a time-inverted trade.

**Steps:**

1. Spec legs `no stored bar on/before the action day → same
   no-stored-bar error shape`, `a future-dated pick refuses — the
   action-day entry would precede the signal`, `a stale corpus
   refuses — last stored bar predates the firing`.

**Expected:** all three throw/reject per the existing error contract.

**Result:** PASS — three legs green (2026-12-18).

### S7 — Signal-bar parity + callable validation

**Feature:** absent `entryAsOf` and explicit `'signal-bar'` are
byte-identical (backdated entry + back-marks); the callable propagates
`entryAsOf` through normalization and rejects unknown values; the
auto-paper whitelist path never constructs the field.

**Steps:**

1. Verify legs `absent entryAsOf → backdated entry at the signal bar`,
   `absent entryAsOf → back-marks minted`, `trading-day click → entry
   at today's stored bar`, and Leg 2's three static pins.
2. Spec legs `explicit 'signal-bar' ≡ absent`, `action-day on a
   same-day pick ≡ the same-day mint`, plus the two callable-validation
   legs (`entryAsOf` accepted; bogus value → `invalid-argument`).

**Expected:** signal-bar fixture mints unchanged; the in-gate rejects
`entryAsOf: 'bogus'` with `invalid-argument` instead of silently
dropping it.

**Result:** PASS — verify legs 6–13 + spec legs green (2026-12-18).

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (BE mint pass; the first UI
consumer is FE task #2008).

## Findings

- F-0 — None. Review's in-gate fixes (cohort basis split, group idDate,
  resume ledger-truth entry, pre-signal guard) are applied and pinned;
  all QA checks pass.

## Traceability

| Acceptance criterion (task #2005) | Scenario |
|---|---|
| `entryDate = entryAsOf === 'action-day' ? lastBar ≤ marketDate : signalBarDate` | S1 |
| Action-day mint: last trading day's marks, daysHeld 0→forward, no back-marks | S1, S5 |
| Staged-drain keys on `entryDate < marketDate` | S4 |
| Provenance keeps signal date; `entryAsOf` in no id/dedupe key | S2 |
| Weekend/holiday → last trading day; no stored bar → same error shape | S1, S6 |
| Absent `entryAsOf` byte-identical (existing legs green) | S7 |
| Cohort `idDate` + `terms.signalDate` = entry date (QA/review fix) | S3 |
| Spec legs per TEST-BE; `test:paper-trading` green; verify script PASS | Automated evidence block |

## Regression / smoke

- [x] `npm run test:paper-trading` — 657/657 (2026-12-18): every
  signal-bar path leg unchanged.
- [x] `npx tsx --test tests/functions/paper-trading/backfill-signal-trade.test.ts`
  — 67/67 (2026-12-18).
- [x] Full jest suite — 365/365 suites, 24,636 tests green during review
  (2026-12-17); no src touched outside paper-trading.
- [x] Whitelist path (`auto-paper-ingest-pass.ts`) never constructs
  `entryAsOf` — verify Leg 2 pin.

## Verdict

PASS — all 7 scenarios green with live evidence; no user-facing
surface; no unresolved findings. Ship-eligible.

## Results log

- 2026-12-18 — S1–S7 PASS (verify 13/13; spec 67/67; relay 657/657);
  refinement N/A (BE-only). Verdict: PASS.
