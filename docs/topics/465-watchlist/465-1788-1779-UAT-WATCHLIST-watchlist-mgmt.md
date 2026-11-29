**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1788  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Task:** #1779  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — BE-IMPL: processSymbolAdded NEW-landing gate on pending marker (#1779)

## Scope

The NEW-landing gate inside `processSymbolAdded` — the consumer that
onboards a symbol into the NEW list when SA publishes its
`symbol-added` Pub/Sub message. After this task, a symbol doc that
carries a `promotion` marker (written by the shipped #1778
`promoteToTracked` callable) is **not** landed in the NEW list; instead
the marker is stamped `status:'enrolled'` (requestedAt preserved,
`rejectReason` delete-sentinelled) while `enabled:true`, the overview
materialization, and the single-symbol run all still fire. Marker-free
publishes (SA-initiated onboarding, any `source` value or none) keep
the pre-existing NEW-landing behavior — this is the regression pin.

The code-review remediations this UAT also confirms:

- The NEW-landing invariant lives at the write leg —
  `addSymbolToDefaultList` re-reads the symbol doc and skips the write
  when a `promotion` marker is present. This closes the consumer-level
  TOCTOU window (marker written between the consumer's read and the
  NEW write) and covers every other caller (`replay-missing-symbols`,
  seed tools). AC4 amended accordingly: the gate decision reuses the
  existing per-symbol read; the write-leg read is the invariant itself.
- `StSymbolPatch` hoisted to `common/st-collections.ts` — one shared
  patch type for both callables and the consumer.
- Gated upgrade preserves the doc's existing `source` (promote
  provenance `manual-add` survives a `partner-universe` publish).
- Malformed marker (missing `requestedAt`) stamps `addedAtUTC`
  instead of writing `undefined`.

Task acceptance criteria (as amended at review — see issue body):

1. Publish for a symbol with `promotion.status:'pending'` →
   `addSymbolToDefaultList` NOT invoked; `enabled:true` +
   `promotion.status:'enrolled'` merged (requestedAt preserved);
   overview + single-symbol run still fire
2. Publish for a symbol with no pending marker (SA-initiated, any
   `source` value including absent) → NEW landing preserved
3. Publish for a symbol with `promotion.status:'rejected'` (SA
   published anyway) → `enabled:true` upgrade, NEW still skipped
4. No new doc read for the gate decision (write-leg invariant read
   accepted — see above)
5. Specs green per TEST doc; `npm run test:sds` regression suite green

Out of scope: the `promoteToTracked` callable itself (shipped #1778);
all FE surfaces (#1780/#1781); the SA endpoint (partner deliverable).

## Prerequisites

- Repo checkout at `C:\aa\projects\rel-str`, Node 24 + tsx.
- `--live` legs need Google ADC or
  `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` (same creds used for other
  partner verify scripts).
- Test symbols: `ZZZGATE1` (pending marker), `ZZZGATE2` (marker-free),
  `ZZZGATE3` (rejected marker) — deliberately fake; the `--live` leg
  aborts if any already exists and deletes all three on teardown.
- `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` for
  outbound HTTPS on broken-IPv6 networks.
- No dev server / browser needed — BE consumer task, all steps are CLI.

## Getting to the feature

Route: N/A — backend Pub/Sub consumer (no UI surface this task; FE
surfaces are #1780/#1781). Entry point: the `processSymbolAdded`
consumer fired by SA's `symbol-added` publish. Pre-deploy surface: the
dep-injected seam `handleAddedSymbol(symbol, body, deps)` +
`prodAddedSymbolDeps` exercised by the verify script and specs, and
the write-leg invariant inside `addSymbolToDefaultList`. Firestore
surface: `st-symbols/{SYMBOL}` docs (`promotion` sub-map) and
`st-symbol-lists/{LIST}` membership.

## Automated evidence (executed this session)

- `cd functions && npm run test:sds` — 94/94 green (13 new gate specs +
  81 prior)
- `cd functions && npm run test:tracked-symbols` — 32/32 green
  (`StSymbolPatch` hoist regression)
- `cd functions && npm run build` + `npx tsc --noEmit` — clean for this
  diff's files (foreign `paper-trading/engine` `netCost` WIP errors
  excluded — another session's uncommitted work, zero shared files)
- FE jest suite — 22301/22301 green
- `npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts` — dry
  11/11
- `npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts --live` —
  20/20 against prod Firestore (11 dry + 9 live checks)

## Scenarios

### S1 — Dry verification suite (offline)
- **Confirms:** the gate matrix (pending/rejected/enrolled markers),
  source-variant regression pins (absent/`partner-universe`/unknown),
  marker-source preservation, malformed-marker fallback, backfill-fail
  short-circuit, NEW-list-write failure resilience — all at the real
  `handleAddedSymbol` seam with sentinel-aware mem-deps.
- **Steps:** `npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts`
- **Expected:** every line `OK`, `0 failures`, exit 0.
- **Result:** ☑ PASS — 11 checks, 0 failures (2026-11-28)

### S2 — Spec suites + build
- **Confirms:** the 13-spec gate suite (including the review-added
  partner-universe-marker and malformed-marker pins), the
  `StSymbolPatch` hoist regression across tracked-symbols, SDS
  regression, typecheck + bundle.
- **Steps:** `cd functions && npm run test:sds && npm run
  test:tracked-symbols && npm run build`
- **Expected:** 94/94, 32/32; esbuild bundle clean.
- **Result:** ☑ PASS — 94/94 SDS, 32/32 tracked-symbols, build clean;
  `tsc --noEmit` shows zero errors outside the foreign
  `paper-trading/engine` WIP files (2026-11-28)

### S3 — Live Firestore leg (prod gate semantics)
- **Confirms:** real `prodAddedSymbolDeps` wiring against prod
  `st-symbols`/`st-symbol-lists` — pending marker skips the NEW write
  and stamps `enrolled` with `requestedAt` carried + `rejectReason`
  deleted; marker-free publish lands in NEW; the write-leg invariant
  gates a direct `addSymbolToDefaultList` call on a marker doc;
  teardown restores the NEW list and removes all three test docs.
- **Steps:** `npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts
  --live`
- **Expected:** all 9 live checks `OK` incl. `direct list-write on
  marker doc is gated (write-leg invariant)` and `all test docs deleted
  + NEW list restored`.
- **Result:** ☑ PASS — 20/20 total (11 dry + 9 live) on real prod
  Firestore: `ZZZGATE1` pending → `enabled:true` + `enrolled` +
  requestedAt preserved; `ZZZGATE3` rejected → `enrolled`,
  `rejectReason` gone; `ZZZGATE2` marker-free → landed in NEW;
  direct write-leg call on a marker doc skipped; NEW list restored +
  all docs deleted (2026-11-28)

### S4 — Negative / resilience coverage
- **Confirms:** non-ok backfill → `ok:false` with zero writes and zero
  follow-ups (gate not reached); NEW-list write failure does not fail
  the symbol (resilience); `enrolled` marker republish still skips NEW
  (no re-landing); malformed marker (no `requestedAt`) stamps
  `addedAtUTC` rather than throwing a poison-message loop.
- **Steps:** covered inside S1 (`non-ok backfill`, `NEW-list write
  failure`, `enrolled marker → republish still skips` checks) and the
  13-spec suite.
- **Expected:** documented behaviors above.
- **Result:** ☑ PASS — all pins green (2026-11-28)

## Manual UI/UX refinement pass
- Not applicable — no user-facing surface this task (BE consumer only;
  FE surfaces are tasks #1780/#1781).
- **Result:** N/A

## Findings
None — all scenarios green on first execution post-remediation.

## Traceability
| Acceptance criterion | Scenario |
|---|---|
| AC1 pending marker → no NEW write; enrolled stamp + requestedAt; overview + run fire | S1, S3 |
| AC2 no marker (any source incl. absent) → NEW landing preserved | S1, S3 |
| AC3 rejected marker → upgrade, NEW skipped | S1, S3 |
| AC4 gate decision adds no doc read (amended — write-leg invariant) | S1 (single-read pin), S3 |
| AC5 specs green per TEST doc; test:sds regression | S2 |
| Review M1 — StSymbolPatch hoist | S2 (tracked-symbols 32/32) |
| Review M2 — write-leg invariant closes TOCTOU + replay/seed bypass | S3 (direct list-write gated check) |
| Source preservation on marker docs | S1, S3 (manual-add survives partner-universe publish) |
| Malformed-marker requestedAt fallback | S1, S4 |
| Write-leg gate covers replay-missing-symbols | S3 (invariant at addSymbolToDefaultList — the function replay calls) |

## Regression / smoke
- `test:sds` 94/94 — no regressions in the consumer path
- `test:tracked-symbols` 32/32 — shared patch type safe for the
  shipped callable
- FE jest 22301/22301 — untouched surface, full-suite confirmation
- `replay-missing-symbols`: unchanged code path now inherits the
  write-leg gate — a replayed symbol with a promotion marker is
  correctly NOT re-landed in NEW (intended hardening, pinned in S3)
- Foreign `paper-trading/engine` tsc errors: pre-existing uncommitted
  WIP by another session (`netCost` on `Position` without call-site
  updates) — zero files shared with this diff; not introduced here

## Verdict
**PASS** — all scenarios green, all acceptance criteria met (AC4 as
amended), no findings.

## Results log
- 2026-11-28 — First execution (post-remediation): S1 dry 11/11; S2
  94/94 + 32/32 + build clean; S3 live 20/20 on prod; S4 negative
  pins green. Verdict PASS.
