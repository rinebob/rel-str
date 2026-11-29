# Verify: processSymbolAdded NEW-landing gate (#1779)

Task: #1779 — BE-IMPL: processSymbolAdded NEW-landing gate on pending marker
Thread: #1345 (Add to Tracked), Topic: #465 (Watchlist management)

## What it verifies

The `handleAddedSymbol` per-symbol seam in
`functions/src/symbol-data-sync/symbol-data-symbol-added.ts`:

- **NEW-landing gate** — a publish for a symbol whose `st-symbols` doc
  carries a `promotion` marker (any `status`: pending / rejected /
  enrolled) skips the `addSymbolToDefaultList` NEW-inbox write entirely
  and stamps `promotion.status:'enrolled'` on the upgrade merge
  (`requestedAt` carried through for audit, `rejectReason` dropped via
  the `FieldValue.delete()` sentinel — `merge:true` deep-merges nested
  maps, so omitting the key does NOT remove it).
- **Regression** — a publish for a marker-free symbol still lands in NEW
  for every `source` variant including absent (SA-initiated onboarding is
  unchanged; the gate deliberately ignores `source` because
  `normalizeSource` maps unknowns to MANUAL_ADD).
- **Preserved behavior** — non-ok backfill writes nothing; a NEW-list
  write failure does not fail the symbol; `source` normalization still
  feeds the merge.

## Commands

```bash
# Dry — offline, all deps in-memory. No creds needed.
npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts

# Live — real prod Firestore for the doc read/write + NEW-list legs only
# (backfill/overview/run stubbed: the real ones enqueue real ST-run tasks
# and burn SA calls). Needs ADC or GOOGLE_IMPERSONATE_SERVICE_ACCOUNT.
npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts --live
```

## Pass / fail

- Pass: every line `OK`, `0 failures`, exit 0.
- Fail: `FAIL` lines + exit 1. A `verify script crashed` line means the
  harness itself broke (missing creds, network) — investigate before
  concluding a code defect.

## Live-leg prod surface

Creates + deletes three `st-symbols` test docs — `ZZZGATE1` (pending
marker), `ZZZGATE2` (no marker), `ZZZGATE3` (rejected marker) — and
writes then removes `ZZZGATE2` from `st-symbol-lists/NEW`. Aborts if any
of the three docs already exists (pre-existence guard). Teardown runs in
`finally` so a mid-run failure still restores prod state.

No SA network calls and no ST-run enqueue happen in either mode — the
live leg is a Firestore-only real check.
