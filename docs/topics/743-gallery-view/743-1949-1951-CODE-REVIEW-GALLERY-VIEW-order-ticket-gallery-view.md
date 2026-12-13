**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1949  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Task:** #1951  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# CODE-REVIEW — #1951 FE: `paperCard` rewire → `generatePaperSignalTrades` + flag flip

**Verdict: PASS** — zero critical, one convergent major (comment overclaim on dead state; fixed in-review), minors fixed, nits accepted or deferred to #1952.

## Scope

- `src/app/features/savant-trader/stores/gallery-card-actions.service.ts` — `paperCard` rewritten (liv_ path → cohort mint), `mintedSignalIds` added
- `src/app/features/savant-trader/stores/gallery-card-actions.service.spec.ts` — paperCard suite rewrite (+12 specs)
- `src/app/features/savant-trader/utils/gallery-card-actions.util.ts` — `GALLERY_MANUAL_PAPER_ENABLED` → `true`
- `src/app/features/savant-trader/components/gallery-card/gallery-card.component.ts` + `.spec.ts` — flag comment; Paper render/emit specs

Reviewed against: PRD US-1/US-2/US-5/US-6, IMPL-FE (Sequence 1, Modules §1/§3), TEST-FE (FE-1 scope only — `papered` input/page wiring is FE-2/#1952).

## Axis 1 — Standards

| Severity | Finding | Disposition |
|---|---|---|
| major | `mintedSignalIds` comment claimed it "keeps the card's Paper button disabled" — no consumer exists; the wiring is FE-2/#1952 | FIXED — comment now states seed-state + adopt-on-re-click behavior |
| minor | `TERMINAL_TICKET_STATUSES` dead import (pre-existing at HEAD, surfaced by the liv_ removal) | FIXED — import dropped |
| minor | `updateTicket` dead mock field in spec harness (service never calls it) | FIXED — dropped |
| nit | File is now ~408 lines (over the 400 smell line) | Accepted — deferred to the next mutation task on this file |
| nit | `GALLERY_MANUAL_PAPER_ENABLED` read twice in component (field + `paperDisabled`) | Accepted — kill-switch redundancy is intentional |

Verified clean: API signatures (`SignalPick`/`MintResult`/`generatePaperSignalTrades$`/`signalDedupeKey`), `@paper-trading/*` aliases, jest conventions (jest.fn, async + `setTimeout(0)` flush), feature-state convention (lifecycle state in service, dumb component), exhaustive `created`/`deduped`/`error` handling.

## Axis 2 — Spec

All 16 FE-1 criteria MET: guard spine preserved, liv_ path fully removed (4 zero-call assertions pin it), pick = `{symbol, signalType, signalBarDate}` from `occurrences[0]` with `direction`/`ibs` excluded, `firstValueFrom` single-item call, created+deduped → insert / error+throw+empty → no insert, session-scoped readonly signal, snackbar literals verbatim vs IMPL, `occ.barDate < todayDate()` fill-mode split (PT `en-CA`), flag flip, zero-occurrence no-op, busy release on throw, `pap_*` non-sinking pin, per-signal keying, Paper render/emit specs, deduped = adopt.

Deviations: `r.signalId` inserted in place of literal `signalDedupeKey(...)` — the server's canonical echo IS the dedupe key per the `MintResult` contract; benign. The `findCardTickets` equity stale-snapshot recheck is retained pre-existing behavior (tagged `#755 r3`), semantics correctly adapted (non-STAGED blocks, STAGED passes). No FE-2 bleed-through — `papered` input, page wiring correctly absent.

## Axis 3 — Thermo-nuclear

| # | Finding | Severity | Disposition |
|---|---|---|---|
| F1 | `mintedSignalIds` write-only → Paper never disables post-mint; re-click burns a callable but server dedupe adopts — same convergent finding as Standards major | major | Comment fixed; wiring stays FE-2 by plan. Server dedupe is the correct interim behavior |
| F2 | Cross-surface mint returns `deduped` via 4 dedupe exits | — | Verified fine |
| F3 | Mint-seeded resume path returns `created` → "minted" snackbar on a crash-resumed walk | nit | Accepted — a fill did land; semantically harmless |
| F4 | `todayDate()` PT calendar vs BE `getMarketDatePT` — same convention | — | Verified fine (weekend/holiday/PT-midnight consistent) |
| F5 | Concurrent mints on different cards can't lose set inserts (synchronous read-modify-write post-await) | — | Verified fine |
| F6 | In-busy rechecks only catch pre-click staleness (no async boundary post-busy-set); `occurrences[0]` is the timeframe-trimmed head | nit | FIXED — comments corrected ("stale snapshot", "newest VISIBLE") |
| F7 | Error paths complete; `results[0]` positional contract safe | — | Verified fine |
| F8 | Live OPTION-only ticket asymmetry (recheck filters OPTIONs) | nit | By design — the cohort can't collide with a `liv_` ticket |
| F9 | If FE-2 wires the disable, mid-session trade deletion leaves Paper dead until reload | minor (forward) | FLAGGED for #1952 — disable must keep "already papered" adopt path reachable or accept session-stale disable |

## Test evidence

- `gallery-card-actions.service.spec` + `gallery-card.component.spec` + `gallery-view` specs: **110/110 green** (pre-fix), 59/59 green post-fix
- `tsc --noEmit` clean
- Red → green order verified (new specs failed on `mintedSignalIds` pre-implementation)

## Verdict

**PASS.** All majors/minors fixed in-review (comment accuracy, dead import, dead mock, trimmed-head note). Remaining nits are accepted-by-design or explicitly deferred: the Paper-disable wiring is #1952's scope (F9 flagged there), the file-length nit goes to the next mutation task.
