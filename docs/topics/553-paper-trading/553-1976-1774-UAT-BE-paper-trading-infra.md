**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1976  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1774  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — #1774: 'undefined'-id doc in st-paper-trading/trades/items

## Scope

A doc literally id'd `undefined` existed in `st-paper-trading/trades/items`
— found during QA #1769's census (2026-11-28). Investigation proved the
hole: stored docs never persist `id` (`setItem` strips it — the doc id IS
the id) and `markPositionSettled` read `snap.data() as PaperTrade` raw,
so `trade.id === undefined` on every terminal settlement → the
screenshot-capture carrier path became `trades/items/undefined` and each
`position-closed` capture overwrote the same ghost doc's ledger key.

Fix: `id: snap.id` stamped at that read (authoritative ordering —
`...data(), id: snap.id`), plus the new `assertStDocId` floor throwing on
unusable ids inside `stPaperTradingDocPath` + `paperTradingDocPathFor`
(every paper-trading doc path funnels through them), plus the ghost doc
deleted from prod. In-gate review extensions: `id` stamped at the five
remaining latent sibling reads; guard widened to `'NaN'`/whitespace/
`'[object Object]'`.

## Prerequisites

- Repo at the uncommitted #1774 working tree.
- `functions/node_modules` installed; tsx probes must run from
  `functions/` (or `createRequire` pinned there — `.devin/tmp` can't
  resolve `firebase-admin`).
- Live Firestore probes need
  `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` and
  local ADC. **Read-only probes only** — no writes.

## Getting to the feature

No UI surface — this is a repository-layer fix. "Reaching the feature"
means probing prod Firestore (`st-paper-trading/trades/items` census +
`st-screenshots` carrier paths) and exercising the guard in-memory.

## Automated evidence

```text
npx jest --coverage=false shared/st-collections.spec.ts
cd functions && npx tsx --test ../tests/functions/paper-trading/*.test.ts
```

## Scenarios

### S1 — Ghost doc is gone from prod

- **Confirms:** AC3 (delete/repair the corrupt doc).
- **Steps:** probe `st-paper-trading/trades/items/undefined` directly.
- **Expected:** doc does not exist.
- **Result:** PASS — `st-paper-trading/trades/items/undefined` does not exist (prod read, `get()` on the literal path).

### S2 — Census: zero 'undefined'-shaped ids anywhere in items

- **Confirms:** the corruption class is fully absent, not just the one
  known doc.
- **Steps:** enumerate `st-paper-trading/trades/items` doc ids; flag any
  that are literally `'undefined'`/`'null'`/`'NaN'`/`''` or contain
  spaces/`'[object'`.
- **Expected:** zero flagged ids across all ~334 docs.
- **Result:** PASS — census enumerated 370 docs in `st-paper-trading/trades/items`; 0 flagged ids (`'undefined'`/`'null'`/`'NaN'`/blank/whitespace/`'[object'`).

### S3 — Guard rejects the failure shape (unit evidence)

- **Confirms:** AC4 — a non-parseable id can never reach a write.
- **Steps:** run the jest spec; separately exercise
  `paperTradingDocPathFor(TRADE, undefined)` and a valid id in-memory.
- **Expected:** spec 32/32 green; `undefined`/blank/`'undefined'`/
  `'null'`/`'NaN'`/whitespace/`'[object Object]'`/slash ids throw
  `unusable doc id`; `'doc-1'` returns the path.
- **Result:** PASS — `npx jest --coverage=false shared/st-collections.spec.ts` → 32/32. Live throw verified: all 9 bad inputs (`undefined`, `null`, `''`, `'   '`, `'undefined'`, `'null'`, `'NaN'`, `'[object Object]'`, `'a/b'`) throw `unusable doc id`; `'cohort-260927-sndk-01'` returns the path.

### S4 — Failure-mode replay: id-less trade produces a real carrier path

- **Confirms:** the actual bug chain is closed — a trade object with no
  `id` field (the stored shape) stamped `id: snap.id` now yields a valid
  carrier path instead of `trades/items/undefined`.
- **Steps:** in-memory probe: build `{ ...tradeData, id: 'real-id' }`
  (the post-fix shape) → `paperTradingDocPathFor(TRADE, trade.id)`; then
  the pre-fix shape `{ ...tradeData }` → same call.
- **Expected:** stamped trade → `st-paper-trading/trades/items/real-id`;
  unstamped → `unusable doc id` throw (the loud refusal replacing the
  silent ghost write).
- **Result:** PASS — stamped shape `{...data, id: snap.id}` → `st-paper-trading/trades/items/cohort-260927-sndk-01`; pre-fix shape (no `id`) → throws `unusable doc id 'undefined' — refusing to build an items path`. The silent ghost write is now a loud refusal.

### S5 — Post-deploy: next real settlement writes a real carrier path — DEFERRED

- **Confirms:** end-to-end on live prod code.
- **Steps:** after `firebase deploy --only functions`, wait for a natural
  `position-closed` capture; read its `st-screenshots` index doc's
  `carrier.docPath`.
- **Expected:** `st-paper-trading/trades/items/{realTradeId}` — never
  `'undefined'`. (Deployed code still runs the pre-fix path until ship +
  deploy — deferred per convention, same as #1965's S5.)
- **Result:** DEFERRED — deployed prod code still runs the pre-fix path until #1774 ships + `firebase deploy --only functions`. Verify next natural `position-closed` capture then.

## Manual UI/UX refinement pass

Not applicable — BE repository-layer fix; no user-facing surface.

## Findings

- None. S1–S4 green; S5 deferred to post-deploy per convention.

## Traceability

| Acceptance criterion (issue #1774) | Scenario |
|---|---|
| AC1 — identify the writer | Investigation (recorded) + S2 census proves no other shape exists |
| AC2 — fix the mint path | S3, S4 |
| AC3 — delete/repair the corrupt doc | S1, S2 |
| AC4 — mint-time guard/spec | S3 (spec + live throw), S4 (failure replay) |
| QA #1976: next settlement real carrier path | S5 (post-deploy deferred) |

## Regression / smoke

- [x] `stPaperTradingDocPath`/`paperTradingDocPathFor` callers with real
  ids unaffected — guard spec positive leg (S3)
- [x] The five newly-stamped sibling reads unchanged in behavior —
  533/539 tsx lane (6 fails = standing foreign set)
- [x] Orphan screenshots index docs inert — verified no reader
  dereferences the dead carrier path (review, thermo axis)

## Verdict

PASS — S1–S4 green; S5 deferred to post-deploy verification.

## Results log

- None. S1–S4 green; S5 deferred to post-deploy per convention.
