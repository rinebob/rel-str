**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1647  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1774  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# Code Review — #1774: 'undefined'-id doc in st-paper-trading/trades/items

Diff reviewed: working tree vs HEAD, pinned to this task's hunks at
`.devin/tmp/review-1774.diff` (pre-fix snapshot; post-fix surface is the
same files plus `functions/src/paper-trading/repository.ts` and three
additional `id` stamps in `position-repository.ts`).

Foreign-session hunks sharing the same files excluded:
`position-repository.ts` (`hasOptionLegs` import + `listAllPositions`
signal-widening — #1718 work), `functions/src/common/st-collections.ts`
(`StSymbol` fields — #1823 work). The untracked
`tests/functions/paper-trading/position-repository.test.ts` is foreign —
not this session's.

## Pass log

```text
First pass complete — 1 scope-flag MAJOR (floor covers only
  paper-trading; identical pattern unguarded in portfolio/scanner/
  config/runs/ticket builders + .doc() bypass sites) → filed as
  follow-up #1975 under #1647 per scope discipline.
  2 minors fixed in-diff (stale-id spread order; 5 latent id-less
  sibling reads); 1 minor accepted-with-note (failure-mode spec —
  txn-heavy seam, floor spec is the contract); 3 nits resolved
  (NaN/whitespace/[object Object] added to guard; txn-retry and orphan
  index docs documented-acceptable).
Second pass complete — post-fix surface green (32/32 jest incl. new
  rejection inputs, 533/539 tsx with only the standing foreign
  failures, tsc + diff --check clean on all touched files).
Convergence: PASS — every finding mechanical and resolved; the one
  systemic item routed to a tracked follow-up rather than armored in.
```

## Standards axis

- **Ship-clean** — the `{ ...data(), id: snap.id }` stamp is the
  established repo idiom (now in the safe ordering); `asserts id is
  string` signature correct; guard placed at the path boundary matching
  the `stPaperTradingAnchor` "refuse loudly at construction" precedent;
  error message, doc-comment style, and jest spec conventions all match.
- **Fixed:** sibling raw reads warning → stamped `id` at all four
  remaining `snap.data() as PaperTrade` sites + the `PaperAccount` read.

## Spec axis (issue body = the spec)

| AC | Verdict |
|---|---|
| AC1 — identify writer | Done in investigation — ghost held only `capturedEvents` from a `position-closed` capture on `cohort-260927-sndk-01`; `markPositionSettled`'s raw read was the hole. |
| AC2 — fix the path | `markPositionSettled` stamps `id: snap.id` → `lifecycleInputFor` gets a real id; guard throws at the path boundary. The lifecycle hook's own try/catch means a future bad id logs a capture failure — never a ghost doc, never a settlement failure. |
| AC3 — delete/repair doc | Ghost deleted from prod (verified). Two `st-screenshots` index docs retain the dead carrier path — inert (thermo verified no reader dereferences it); accurate capture history. |
| AC4 — mint-time guard | `assertStDocId` covers every `paperDocRef`/`paperTradingDocPathFor` caller — all st-paper-trading doc paths funnel through it. Spec pins all rejection classes + the positive case. |

- **Scope finding → #1975** (CHORE under #1647): identical unguarded
  interpolation in `stPortfolioDocPath`, `orderTicketDocPath`
  (`writeCarrierEvent` — same ghost mechanism), `stConfigDocPath`,
  scanner/runs builders, `collection().doc(id)` bypass sites
  (`.doc(undefined)` auto-mints a random id — wrong doc, different
  flavor), and script literals. Also sweeps the `id-first` stamp
  ordering idiom repo-wide.
- Sibling raw-read table verified — no *second live* hole; all
  remaining sites were latent-only and are now stamped.

## Thermo-nuclear axis

- No criticals — the fix closes the root cause at both layers; the
  lifecycle hook's internal try/catch means the new throw can't wedge a
  settlement.
- **MAJOR** → the scoping finding above (#1975).
- **MINOR-1 fixed:** spread order was `{ id: snap.id, ...data() }` — a
  hypothetical stored `id` would silently win over the authoritative doc
  id (same bug class). All six stamps this diff touches now use
  `{ ...data(), id: snap.id }`. The wrong-order idiom survives at
  ~6 other read sites → swept in #1975.
- **MINOR-2 fixed:** five latent id-less reads stamped
  (`markPositionLegs`, `markHeldSharesPosition`, `appendFill`,
  `updateVariantRun`, `acctSnap`) — the invariant "stored docs carry no
  `id`" now holds at every consumer in both repositories.
- **MINOR-3 accepted:** no repository-level txn spec for
  `markPositionSettled` — the seam is txn-heavy/module-db; the floor
  spec pins the guard's contract and every caller funnels through it.
  The foreign `position-repository.test.ts` in flight may cover it.
- **NITs:** `NaN`/`'  '`/`'[object Object]'` added to the guard's
  rejection set (stringified-garbage class); txn-retry cost on a bad id
  — same as existing `not found` throws, atomic, acceptable; orphan
  screenshots index docs — verified inert, cleanup optional.

## Coverage notes

- Real prod id shapes verified safe against the guard:
  `YYMMDD-{st|sig|man}-{SYM}-{desc}`, `acct-{userId}`, `stats-{scope}`,
  `rq-{tradeId}-{YYMMDD}`, signal-rejection `{SYM}_{type}_{date}` —
  none legitimately contain `/` or match a rejected literal.
- Read-side callers of `paperTradingDocPathFor` now throw on undefined
  instead of silently mismatching — strictly better.

## Test results

- `npx jest shared/st-collections.spec.ts`: **32/32** (incl. expanded
  rejection inputs).
- `npx tsx --test tests/functions/paper-trading/*.test.ts`: **533/539**
  — the 6 fails are the standing foreign set (`analysis-dataset-writer`
  ×4 `deps.writeChunks`, `replaySignalToRow` ×2 `D_V2L` drift),
  unrelated to this diff.
- `tsc --noEmit` clean on all touched files; `git diff --check` clean on
  this diff's files (global hits are foreign-session docs).

## Verdict

**PASS** — findings were mechanical, all resolved within the review;
the one systemic exposure was routed to a tracked follow-up (#1975)
rather than expanded in-place per scope discipline. Ship-shape for
`/proj qa`.
