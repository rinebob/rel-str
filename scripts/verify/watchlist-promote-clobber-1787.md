# Verify: promoteToTracked pending-write clobber fix (#1787)

Task: #1787 — BUG: promoteToTracked pending write can clobber a just-enabled st-symbols doc
Topic: #465 (Watchlist management)

## What it verifies

`handlePromoteToTracked` in `functions/src/tracked-symbols.callables.ts` —
the pending record's merge patch must NOT carry `enabled` for an existing
doc. Previously `enabled:false` was unconditional: a `partner-symbol-added`
publish processed between the handler's dedupe `readSymbol` and its
`writeSymbol` enabled the doc, then the pending write regressed it to
`enabled:false` — silently excluding the symbol from every
`where('enabled','==',true)` scan (the 15-min pending lease cannot repair
it: a re-promote re-writes the same `enabled:false`).

The fix contract verified here:

- **Existing doc → `enabled` omitted from the patch** — `merge:true`
  preserves whatever value landed mid-flight (normally `false`, or `true`
  when the consumer won the window).
- **Absent doc → `enabled:false` still written** — a fresh pending doc is
  explicitly not-enabled; the consumer's enable remains the only path to
  `enabled:true`.
- **The race** — a consumer enable landing between read and write
  survives: final doc stays `enabled:true` with `promotion.status:
  'pending'` (the pending marker over an enabled doc is harmless — the
  consumer's `enrolled` stamp applies on the next publish and the marker
  still dedupes) and `rejectReason` deleted.

## Commands

```bash
# Dry — offline, all deps in-memory (legs a/b/c). No creds needed.
npx tsx scripts/verify/watchlist-promote-clobber-1787.ts

# Live — real prod Firestore via buildPromoteDeps. Seeds a scratch
# st-symbols doc (ZZZTVER1787) enabled:false/rejected, flips it to
# enabled:true inside the handler's read→write window, reads back.
# Refuses if the doc already exists; deletes it on teardown.
# Needs ADC (or GOOGLE_IMPERSONATE_SERVICE_ACCOUNT).
npx tsx scripts/verify/watchlist-promote-clobber-1787.ts --live
```

## Expected output

Dry: 3 checks, 0 failures — `existing doc → pending patch omits enabled`,
`absent doc → create still writes enabled:false`, `race: mid-flight
consumer enable survives the pending write`.

Live: 7 checks, 0 failures — adds `verify doc does not already exist`,
`handler accepted against real Firestore`,
`enabled:true survives the pending write; marker is pending`,
`test doc cleaned up`.

## Failure modes

- `FAIL existing doc → pending patch omits enabled` — the patch carries
  `enabled` again; the clobber is back.
- `FAIL race: … enabled=false` — the merge regressed the enablement;
  same defect class.
- Live abort `doc exists; refusing to touch it` — a prior run left
  `ZZZTVER1787` behind; inspect and delete the scratch doc in the
  Firestore console before rerunning.
