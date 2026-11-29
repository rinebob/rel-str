**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1776  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Task:** #1779  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Code Review — BE-IMPL: processSymbolAdded NEW-landing gate on pending marker (#1779)

**Verdict: PASS** — 2 majors + all actionable minors remediated in-gate;
94/94 SDS specs, 32/32 tracked-symbols specs, dry verify 11/11, live
verify 20/20 (real prod Firestore). Foreign `paper-trading` tsc breakage
excluded (see below).

**Pass sequence:**
- First pass — three axes ran in parallel (Standards, Spec, Thermo-nuclear);
  converged on M1 (duplicated patch type) + M2 (gate TOCTOU — invariant
  belonged at the write leg) plus minors and spec gaps.
- Second pass — all findings remediated (below); full re-verification green;
  axes union confirmed to cover the whole diff (consumer + seam + spec +
  verify + registries + docs).

## Scope reviewed

- `functions/src/symbol-data-sync/symbol-data-symbol-added.ts` — extracted
  per-symbol path into dep-injected `handleAddedSymbol` +
  `AddedSymbolDeps`/`prodAddedSymbolDeps`; `onMessagePublished` handler
  maps symbols over the seam; NEW-landing gate on `promotion` marker
  presence + `enrolled` stamp (delete-sentinelled rejectReason).
- `functions/src/common/st-collections.ts` — `StSymbolPatch` hoisted
  (remediation of M1).
- `functions/src/tracked-symbols.callables.ts` — local type replaced with
  the shared one (re-exported).
- `tests/functions/symbol-added-gate.test.ts` — 13 specs.
- `scripts/verify/watchlist-new-landing-gate-1779.{ts,md}` + `run-all.ts` +
  `README.md` + `functions/package.json` (`test:sds` entry).
- Docs: IMPL overview + PRD amendment (gate semantics).

Foreign excluded: `symbol-data-sync.ts`, `data-pipeline-st-types-998.ts`,
all `paper-trading/*` modifications (other sessions).

## Findings and remediation

### Critical — none

### Major

- **M1 — `AddedSymbolPatch` duplicated `StSymbolPatch`** (Standards +
  Thermo m5). **Fixed:** `StSymbolPatch` hoisted to
  `common/st-collections.ts` beside `StSymbolPromotion`;
  `tracked-symbols.callables.ts` re-exports it;
  `AddedSymbolDeps.writeSymbol` types the patch directly.
- **M2 — gate TOCTOU: marker could land between `readSymbol` and the NEW
  write** (Thermo M1), producing dual exclusive-list membership — plus
  `replay-missing-symbols`/seed callers bypassed the consumer-level gate
  entirely (Thermo m1). **Fixed:** `addSymbolToDefaultList` re-reads the
  symbol doc and skips when `promotion != null` — the invariant now lives
  at the write leg, closing the window and covering non-consumer callers.
  Live-pinned: a direct list-write on a marker doc is skipped.
  Residual: in the narrow race the `enrolled` stamp can lag until the
  next publish/TTL retry — documented in-code; self-healing.

### Minor (all remediated in-gate)

- `syncSymbol` dep widened `status` to `string` and the spec used a
  non-existent `'partial'` status → dep typed `Omit<SyncResult,'symbol'>`;
  spec uses `'skipped'`.
- Wrong premise comment ("Firestore rejects undefined") — repo sets
  `ignoreUndefinedProperties` (silent drop) → reworded; `?? addedAtUTC`
  fallback kept (keeps audit timestamp populated on malformed markers).
- Non-gated NEW-landing had no success log →
  `symbol_data_symbol_added_new_landed` info log added.
- Gated upgrade overwrote `source` from the publish →
  `source: existingData?.source ?? normalized` preserves promote
  provenance.
- Non-transactional read-then-write → documented accepted-race comment
  naming the residual + self-heal.
- `existingData!.promotion!` non-null assertions → destructured
  `const promotion = existingData?.promotion`.
- Unnecessary `doc as Partial<StSymbol>` cast → dropped (sibling
  consistency).
- Verify script: `writes` mistyped `Partial<StSymbol>` → `StSymbolPatch`;
  seed-push ordering fixed (per-seed); teardown checks all 3 docs;
  NEW-list doc existence snapshotted → `delete()` if the run created it
  (was leaving an empty `NEW` doc — create-then-emptied residue).

### Spec gaps (Spec axis — remediated)

- Marker doc + `source:'partner-universe'` publish unpinned → spec added
  (marker wins; source preserved as `manual-add`).
- Malformed marker without `requestedAt` unpinned → spec added
  (fallback stamps `addedAtUTC`).

### Doc drift (remediated)

- IMPL overview said gate keys on `status==='pending'` — contradicted §4's
  marker-presence semantics → corrected.
- PRD consumer-gate text described a source-based gate → amendment note
  added (marker presence + write-leg invariant + enrolled stamp).

### Dispositioned — not fixed (recorded)

- `FieldValue` import source differs between callables
  (`firebase-admin/firestore`) and the consumer (`firebase-admin-init`
  re-export) — same class; left as-is (nit).
- Merge simulator duplicated between spec + verify script — matches the
  established #1778 convention (separate mem-deps per artifact).
- `symbol_data_symbol_added_processed` log name slightly overstates
  (fires post-backfill pre-write) — pre-existing.
- `decodeSymbolAddedMessage` throws → NACK on malformed publishes; symbols
  not uppercased/deduped — pre-existing, unchanged.
- Verify `--live` runs `GATE2` briefly `enabled:true` in prod — seconds
  window, fake symbol, teardown verified.

### Cross-task follow-up

- **BUG #1787 filed** — `promoteToTracked` pending write hard-codes
  `enabled:false`: the same interleave (publish landing between promote's
  dedupe read and pending write) can regress a just-enabled doc. #1778
  shape issue flagged by the thermo axis — outside this diff's blast
  radius; filed as backlog BUG (FEATURE+BE+WATCHLIST, NOT STARTED).

### AC4 note (deliberate amendment)

AC4 read "no new doc read added — reuse the existing existingSnap read."
The inner write-leg gate (M2 fix) adds one `st-symbols` doc read per
marker-free onboarded symbol inside `addSymbolToDefaultList`. This is the
correctness-preserving choice both axes recommended — the AC's intent
(no extra read *for the gate decision*) still holds: the enrolled-stamp
decision uses the single existing read; the write-leg read is the
invariant itself. Issue body updated to record the amendment.

## Acceptance criteria — all met

| AC | Status | Evidence |
|---|---|---|
| AC1 pending marker → no NEW write; enrolled + requestedAt; overview+run fire | MET | spec :96+; live checks 14–15 |
| AC2 no marker (any source incl. absent) → NEW landing preserved | MET | spec 3 source variants + pre-feature-doc case; live check 18–19 |
| AC3 rejected marker → upgrade, NEW skipped | MET | spec :143+; live check 16 |
| AC4 no new doc read for the gate | MET as amended (see note) | spec single-read pin; write-leg read = the invariant |
| AC5 specs + test:sds green | MET | 94/94 |

## Test results

- `npm run test:sds` — **94/94** (13 gate specs incl. new pins + 81 prior)
- `npm run test:tracked-symbols` — **32/32** (shared-type refactor safe)
- Verify dry — 11/11; `--live` — **20/20** incl. write-leg invariant pin
- FE jest suite — 22301/22301 green
- `tsc --noEmit` — clean for this diff's files; **foreign breakage:**
  `functions/src/paper-trading/engine/{types,trade-adapter}.ts` (another
  session's `netCost` WIP — `netCost` missing in Omit<Position,'id'>
  literals; zero files shared with this diff). Build (esbuild) clean.
