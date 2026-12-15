**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1647  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1768  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Code Review — #1768: retire getSignalReviewBundle + listOccurrences + SignalReviewOccurrence contract

Diff reviewed: working tree vs HEAD, pinned to the 9 task files (+62/−584;
`.devin/tmp/review-1768.diff`). Foreign-session hunks sharing the same
files (constants.ts: `PROMOTE_TO_TRACKED`, `GET_SPREAD_TIME_SERIES_BATCH`)
excluded from scope — the #1768 commit must stage only the
`GET_SIGNAL_REVIEW_BUNDLE` removal hunk.

## Pass log

```text
First pass complete — 1 hard violation ('OPEN' as never fixture), 2 majors
  (stale companion doc claiming a prod write; un-narrowed queue deps),
  3 minors (dead fixtures, stale docblock, type-erased fixture), 3 nits.
  All fixed in-diff.
Second pass complete — post-fix surface fully green (66/66 jest, 23/23
  tsx, 4/4 + 11/11 verify, diff --check + tsc clean, zero live refs).
Convergence: PASS — all findings mechanical and resolved; nothing new.
```

## Standards axis

- **Fixed:** `'OPEN' as never` type-erased fixture at
  `verify/paper-trading-signal-review-contracts-1649.ts` →
  `PaperTradeStatus.OPEN` (guidelines §10: no type assertions masking
  real contracts; sibling spec already used the real enum).
- **Judgement call noted (not blocking):** `constants.ts` carries foreign
  in-flight hunks — stage selectively at commit.
- **Clean:** deletion is itself the documented-standard move (§3 dead
  code); the compat-retained seam is excised end-to-end (handler →
  onCall → index.ts → deps → contracts → enum → specs). Re-export seam
  `shared → functions/src/common → paper-trading/collections` verified.
  Surviving specs keep sibling `node:test`+`assert` conventions;
  `'long'/'short'` literals match the literal-union contract type.

## Spec axis (issue body = the spec)

Every `## Task` bullet verified executed:

- `handleGetSignalReviewBundle` + `getSignalReviewBundle` onCall +
  index.ts export — gone.
- `SignalReviewDeps.listOccurrences` + prod wiring — gone
  (`ST_SIGNALS_ROOT` import pruned; still legitimately used by other
  modules).
- `SignalReviewOccurrence` / `GetSignalReviewBundleRequest` /
  `GetSignalReviewBundleResponse` — gone.
- `CallableName.GET_SIGNAL_REVIEW_BUNDLE` + parity spec pin — gone.
- ~170 lines of handler specs — gone.
- Verify scripts updated — 1650 rewritten queue-only; 1649 fixtures ride
  the live `SignalReviewComputedOccurrence`.

Premise verified (three independent sweeps + this review's own grep):
**zero live consumers** — no surviving caller/import/reference outside
deliberate "retired at #1768" notes, historical docs (IMPL/TEST/UAT/
CHANGELOG/ADR — correct to leave), and stale build artifacts
(`dist/`, `functions/lib/`). The deployed callable disappears on the
next `firebase deploy --only functions` — ship-note consequence, no FE
caller exists.

## Thermo-nuclear axis

- **MAJOR-1 fixed:** companion doc `…callables-1650.md` rewritten — it
  described the deleted function and falsely claimed a designed
  `st-config/signalReview` write in LIVE mode (post-deletion LIVE is
  read-only: ownerUid + queue fetch). Pass count corrected to 4.
- **MAJOR-2 fixed:** new `SignalReviewQueueDeps = Pick<SignalReviewDeps,
  'listMembers'|'getSymbolSignalDates'|'getReviewState'|'getOwnerUid'>`
  — the queue handler's signature now states its real needs (the
  `OpenSignalReviewDeps` pattern); dead stubs deleted from the spec's
  `makeDeps` and the verify script's `fx` as a consequence.
- **MINOR-1 fixed:** dead fixture machinery (`trades`/`stampError`/
  `rejections`/`calls.stamps`/`JoinedTrade`/`PaperTrade` import, unused
  `NOW`) removed from both files.
- **MINOR-2 fixed:** contracts.ts Thread #1117 section docblock +
  `lastOpenedAt` JSDoc no longer describe the retired bundle
  architecture ("bundle read" → "open").
- **NIT-1 fixed:** `unknown`-boundary explanatory comment restored on
  `openReq`/`rejectReq`.
- **NIT-2 fixed:** "server-side join" → "claims join" in the 1649
  script header/console heading + its `.md` companion.
- **NIT-3 fixed:** AS-BUILT doc updated (bundle struck from callable
  table, #1768 dropped from open backlog, #1754/#1774 statuses noted).

## Coverage notes (what held up)

- Removal completeness — zero code references remain outside historical
  docs and build artifacts.
- Surviving-seam coverage intact: open handler 8 specs, queue 5,
  reject 8; deleted negative-input coverage transferred to `openReq`.
- The `(symbol, barDate desc)` composite index the removed query rode is
  still needed — `signal.service.ts` runs the same shape FE-side.
- Layout-trap hazard still pinned where the join now lives (contracts
  verify + FE store specs).

## Test results

- `npx jest --coverage=false`: **362/362 suites, 23,966 tests — all green.**
- `npx tsx --test tests/functions/**/*.test.ts`: **1220/1227** — 7
  pre-existing failures on HEAD in files this diff does not touch
  (foreign committed work): `analysis-dataset-writer` ×4
  (`deps.writeChunks is not a function`), `replay-pass` ×2 (`D_V2L`
  timeframe-prefix drift), `pick-doc-client` ×1. Not attributable to
  this change — recorded as environment caveat.
- Verify scripts: 1650 DRY 4/4, 1649 11/11.
- `tsc --noEmit` clean on all touched files (remaining errors are
  unrelated dirty-tree scripts).

## Verdict

**PASS** — findings were mechanical and all resolved within the review;
the post-fix diff is ship-shape for `/proj qa`.
