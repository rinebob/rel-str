**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Issue:** #465  
**Topic Parent:** #465  
**Task:** #1787  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-26  
**Last Updated:** 2026-12-26  

# CODE-REVIEW — BUG #1787: promoteToTracked pending write clobbers a just-enabled doc

## Changeset

| File | Change |
|---|---|
| `functions/src/tracked-symbols.callables.ts` | Pending patch writes `enabled:false` only on doc create (`existing == null`); omitted for existing docs so the merge preserves a mid-flight consumer enable |
| `tests/functions/tracked-symbols-callables.test.ts` | +1 spec: pending patch omits `enabled` for an existing doc (#1787 contract) |
| `scripts/verify/watchlist-promote-clobber-1787.ts` | New — 3 dry legs (omit-on-existing / write-on-create / in-memory race) + `--live` prod Firestore race leg on `ZZZTVER1787` (seed+flip+readback+teardown) |
| `scripts/verify/watchlist-promote-clobber-1787.md` | New — guide (contract, commands, expected output, failure modes) |
| `scripts/verify/{README.md,run-all.ts}` | Index row + registry entry (dry leg only — `--live` manual, matches 1778/1779) |

## Standards — clean

- Fix is a one-line conditional spread in the pending write — minimal,
  idiomatic, with a rationale comment matching the file's house style
  (long comments explaining non-obvious write-ordering/race reasoning).
- Spec follows the node:test convention (assert.*, `depsFor` in-memory
  fixture, describe/it).
- Verify script follows the established convention: docblock with usage,
  dry/`--live` modes, refuse-if-exists + seed/teardown for the scratch
  prod doc, standalone helpers matching the 1778/1779 sibling scripts.
- Registrations per convention: README index row + run-all entry
  (dry leg only — `--live` stays manual, matching 1778/1779).
- SDK contract: `writeSymbol` = `set(patch, {merge:true})` — the fix's
  correctness rests on merge semantics (omitted top-level fields are
  preserved), verified live, not just assumed.
- Prod-write safety: the live leg's scratch-doc write is an explicit
  `ref.set()`/`ref.delete()` in script code — the runbook's documented
  carve-out ("direct db.collection writes in scripts are explicit
  intent"), with a refuse-if-exists guard before any write.

### Nits (fixed in-gate)

- `REJECTED_DOC` carried an `as StSymbol` cast — removed (the literal
  satisfies the type).
- Leg (a) read `patch.promotion` through a `Record`+cast — replaced with
  the typed `StSymbolPatch` access.

## Spec — all criteria met, live-verified

Issue "Expected fix": preserve `enabled` on the pending merge —
`enabled:false` only when creating the doc / when
`existing?.enabled !== true`.

- **Met exactly.** `existing?.enabled === true` already early-returns
  `already-tracked` (line 108), so at the write point
  `existing?.enabled !== true` ⇔ `existing != null` — the conditional
  spread is verbatim parity with the prescribed fix.
- **Reproduction closed.** Steps 1–3 of the issue's sketch can no longer
  clobber: the post-read enable survives because the patch omits the
  field entirely. Live-verified on prod (seeded `ZZZTVER1787`
  enabled:false/rejected → flipped to enabled:true inside the handler's
  read→write window → read back `enabled:true` +
  `promotion.status:'pending'` + `rejectReason` deleted).
- **Accepted residual per the issue:** a pending marker over an enabled
  doc overwrites the `enrolled` stamp — documented harmless (next
  publish re-stamps; the marker still dedupes). Unchanged.
- The unit spec pins the contract at the dep seam; the verify script
  pins it at both the seam and real Firestore.

## Thermo-nuclear — PASS

- **The omission is the fix** — alternatives that write a *computed*
  enabled value (e.g. `enabled: existing?.enabled ?? false`) are the
  same bug class: the defect is that a *stale value* is written at all.
  Conditional key-inclusion is the only correct minimal reframe, and
  it's what's here. No code-judo move left on the table.
- **Seam honesty** — the race leg drives the real `handlePromoteToTracked`
  through injected `readSymbol`/`writeSymbol` (the same dep seam the
  unit spec and prod `buildPromoteDeps` share); the `--live` leg
  exercises real `merge:true` semantics rather than trusting a mock.
- **Type boundary** — patch remains `StSymbolPatch`; no casts or
  optionality added (the two casts that briefly existed were removed
  in-gate).

### Advisory (non-blocking)

- The dry race leg's in-memory merge is shallow (top-level), while prod
  `merge:true` deep-merges nested maps. Honest scoping — the leg asserts
  only the top-level `enabled` survival; real deep-merge semantics are
  covered by the live leg and noted in the script docblock.
- The dedupe read→write pair remains non-transactional (pre-existing
  accepted risk, documented at the call site). This fix removes the
  harmful outcome of the race; making the pair atomic
  (`runTransaction`) would remove the residual marker-rewrite too —
  deferred, consistent with the IMPL's accepted-risk note.

## Test results

- `npx tsx --test tests/functions/tracked-symbols-callables.test.ts` — **25/25**
- Sibling suites (`tracked-symbols-proxy`, `symbol-added-gate`) — **27/27**
- `npx tsx scripts/verify/watchlist-promote-clobber-1787.ts` — **3/3 dry**, **7/7 live** (real prod Firestore, doc seeded + deleted)
- Full jest — **375/376 suites, 25,426/25,430 tests**. The 4 failures are
  all in `shared/lifecycle-grouping-removed.spec.ts` — a doc-hygiene
  literal ban (`TOPICS-INVENTORY`) that fails **at HEAD**, unrelated to
  this diff (introduced by `ec06c623`, #1667; the literal lives in
  `.devin/skills/proj/README.md` at HEAD). Foreign — flagged, not
  counted against this task.
- `tsc --noEmit` clean on all touched files.

## Passes

```text
First pass complete — Standards clean; Spec all met + live-verified;
Thermo PASS; 2 nits found + fixed in-gate (unnecessary `as StSymbol`
cast, Record+cast in leg (a))
Second pass complete — coverage verified: all 6 files walked under all
axes; edge cases re-derived (existing doc without `enabled` field →
equivalent outcome; rejected-stamp write untouched; enrolled-overwrite
residual matches the issue's documented-harmless note); the HEAD
failure confirmed foreign (doc-hygiene spec vs README at HEAD)
Convergence: PASS — verdict issued
```

## Verdict

**PASS** — zero critical/major; 2 nits fixed in-gate; 2 advisories
documented. The fix matches the issue's prescription exactly and the
race is live-verified closed on prod.
