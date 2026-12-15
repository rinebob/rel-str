**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1960  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1768  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-13  
**Last Updated:** 2026-12-13  

# UAT — #1768: retire getSignalReviewBundle + listOccurrences + SignalReviewOccurrence contract

## Scope

Dead-code retirement: the legacy per-symbol review bundle callable
(`getSignalReviewBundle`), its `listOccurrences` dep + prod wiring, the
`SignalReviewOccurrence` / request / response contracts, the
`CallableName` entry, ~170 lines of handler specs, and verify-script
references — all deleted. The pane has ridden `openSignalReview`
(occurrences + claims join + `lastOpenedAt` stamp) exclusively since
#1759. Acceptance = the seam is gone end-to-end, nothing that survived
regressed, and the pane still works with zero calls to the retired
callable.

## Prerequisites

- Repo at the uncommitted #1768 working tree (diff pinned at
  `.devin/tmp/review-1768.diff`, +62/−584 across 9 files).
- Node + deps installed (`functions/node_modules` present).
- Dev server already running (Angular on `http://localhost:4200`).
- Prod Firebase access (local ADC — the pane reads live `st-paper-trading`
  data; signed-in user is the ownerUid used by the review callables).

## Getting to the feature

- **Route:** `http://localhost:4200/signals/symbol-review`
- **Entry point:** app shell nav → Signals group → "Symbol Review"
  (`src/app/core/common/constants.ts` nav registry, `href:
  'signals/symbol-review'`).
- **Surface:** the symbol-review pane — symbol queue picker on top,
  per-symbol occurrences list with accept/reject actions below.

## Automated evidence

Commands (repo root unless noted):

```text
cd functions && npx tsx --test ../tests/functions/paper-trading/signal-review-callables.test.ts
cd functions && npx tsx scripts/verify/paper-trading-signal-review-callables-1650.ts
cd functions && npx tsx scripts/verify/paper-trading-signal-review-contracts-1649.ts
npx jest --coverage=false shared/paper-trading-contracts.spec.ts src/app/features/savant-trader/services/signal-review.service.spec.ts
```

Reference sweep (PowerShell/bash):

```text
grep -rn "getSignalReviewBundle\|GET_SIGNAL_REVIEW_BUNDLE\|SignalReviewOccurrence\|GetSignalReviewBundle\|listOccurrences" \
  src functions/src shared tests --include="*.ts" | grep -v "retired at #1768"
```

Expected: zero output outside deliberate "retired at #1768" notes and
historical docs under `docs/`.

## Scenarios

### S1 — Retired seam has zero live consumers

- **Confirms:** the deletion is complete — no surviving import, call,
  constant, contract, or dep reference.
- **Steps:** run the reference sweep above against `src/`,
  `functions/src/`, `shared/`, `tests/`.
- **Expected:** no live-source hits. Permissible residue: "retired at
  #1768" comments, historical docs (`IMPL`/`TEST`/`UAT`/`CHANGELOG`/
  `ADR`), and stale build artifacts (`dist/`, `functions/lib/`).
- **Result:** **PASS** (2026-12-13) — sweep over `src/`, `functions/src/`,
  `shared/`, `tests/` returned exactly 4 hits, all deliberate
  "retired at #1768" docblock/spec notes
  (`signal-review-callables.ts:10`, `paper-trading-contracts.ts:730`,
  `paper-trading-contracts.spec.ts:499`,
  `signal-review-callables.test.ts:6`). No live import, call, constant,
  contract, or dep reference remains.

### S2 — Queue callable survives under narrowed deps

- **Confirms:** `handleGetSignalReviewQueue` still works after
  `SignalReviewDeps.listOccurrences` was removed and the handler was
  re-typed to `SignalReviewQueueDeps`.
- **Steps:** run the signal-review-callables node:test suite (23 specs:
  open 8, queue 5, reject 8, +2 misc).
- **Expected:** all pass — queue returns PRIMARY ∪ SECONDARY picker rows
  with `lastDailySignalDate`/`lastOpenedAt`.
- **Result:** **PASS** (2026-12-13) — `npx tsx --test
  ../tests/functions/paper-trading/signal-review-callables.test.ts`:
  23/23 (open 8, queue 5, reject 8, misc 2) under the narrowed
  `SignalReviewQueueDeps`.

### S3 — Verify scripts green post-rewrite

- **Confirms:** the rewritten 1650 script (queue-only) and retyped 1649
  contracts script still exercise live seams.
- **Steps:** run both verify scripts (in-memory, no prod writes).
- **Expected:** 1650 DRY 4/4 checks; 1649 11/11 checks.
- **Result:** **PASS** (2026-12-13) — 1650 queue script `=== 4 passed, 0
  failed ===`; 1649 contracts script `=== 11 passed, 0 failed ===`; jest
  lane (contracts spec + FE service spec) 34/34.

### S4 — Live pane: queue + open + no bundle call

- **Confirms:** end-to-end the pane functions without the retired
  callable; the deploy will remove `getSignalReviewBundle` with no FE
  caller left behind.
- **Steps:**
  1. Open DevTools → Network tab, filter `signalReview`.
  2. Navigate to `http://localhost:4200/signals/symbol-review`.
  3. Observe the queue picker populates (PRIMARY/SECONDARY rows).
  4. Pick any symbol row — the occurrences list loads below.
- **Expected:** network shows calls to `getSignalReviewQueue` and
  `openSignalReview` **only** — never `getSignalReviewBundle`.
  Occurrences render with computed statuses; no console errors;
  `lastOpenedAt` stamps on open (observable as a firestore write or a
  re-open showing the stamp).
- **Result:** **PASS** (2026-12-14, user) — pane live at
  `localhost:4200/signals/symbol-review`; queue picker populated,
  occurrences loaded on symbol pick; Network tab showed
  `getSignalReviewQueue` + `openSignalReview` only — never
  `getSignalReviewBundle`. No console errors.

### S5 — Accept/reject round-trip unchanged

- **Confirms:** mint/reject paths (which never touched the bundle) are
  unbroken by the diff.
- **Steps:** on the same pane, reject one occurrence via its reject
  control (the checkbox on the row); observe the row's state change.
- **Expected:** the row stays in place but renders rejected — the row
  turns red, the checkbox flips to a dash, and a revert control appears
  (revert restores it to actionable). The reject callable succeeds with
  no console errors. (Accept mints a real paper trade — run only if a
  throwaway signal is acceptable, otherwise rely on S4 + spec coverage.)
- **Result:** **PASS** (2026-12-14, user) — reject succeeded; the row
  stayed in place, rendered red, checkbox flipped to a dash, revert
  control appeared — the pane's designed rejected-state rendering,
  unchanged by the diff.

## Manual UI/UX refinement pass

- Pane loads and behaves identically to pre-change state; the only
  intended difference is the absent `getSignalReviewBundle` network
  call. No visual change was made — the check is functional only.

## Findings

- None — deletion is provably complete (S1), surviving seams green
  (S2/S3), pane behavior unchanged (S4/S5). One doc correction in-gate:
  S5's expected text originally said the rejected row "moves out of the
  actionable list"; actual designed behavior is in-place red row + dash
  checkbox + revert control. Corrected above.

## Traceability

| Acceptance criterion (issue #1768 + QA #1960) | Scenario |
|---|---|
| Handler + onCall + index export deleted | S1 |
| `SignalReviewDeps.listOccurrences` + prod wiring deleted | S1, S2 |
| `SignalReviewOccurrence` + bundle req/res contracts deleted | S1, S3 |
| `CallableName.GET_SIGNAL_REVIEW_BUNDLE` + parity pin deleted | S1, S3 |
| Handler specs removed; verify scripts updated | S2, S3 |
| Deploy removes callable; no FE caller errors | S4 (network tab), S1 |
| Pane queue/open/accept/reject end-to-end | S4, S5 |

## Regression / smoke

- [ ] Other callables untouched (`handleOpenSignalReview`,
  `handleRejectSignalOccurrence`, `handleGetSignalReviewQueue` specs green) — S2
- [ ] Shared contracts spec + FE service spec green (jest) — S3 lane
- [ ] `tsc --noEmit` clean on touched files — review gate evidence

## Verdict

**PASS** — S1–S5 green. Deploy note: the next
`firebase deploy --only functions` removes the `getSignalReviewBundle`
callable from prod; S4 confirms no FE caller remains.

## Results log

- 2026-12-13 — S1 (sweep), S2 (23/23 specs), S3 (4/4 + 11/11 verify,
  34/34 jest) — agent, PASS.
- 2026-12-14 — S4 (live pane, no bundle call), S5 (reject state) —
  user, PASS. Gate resolved.
