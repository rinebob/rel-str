**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2011  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2006  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# CODE-REVIEW — #2006 FE: lookback window + symbol-grain cards + computed occurrences

**Verdict: PASS** — all major/critical findings fixed in-gate and re-verified (4205/4205 specs, 197/197 suites; `tsc --noEmit` clean in scope). Remaining minors accepted by design.

## Pass sequence

```text
First pass complete — 3 axes returned 1 spec bug (window-loading latch), 3 thermo majors (stale-run cards render during promotion, double window enumeration, duplicated candidate×version×payload walk), 1 standards major (dead utils post-refactor), plus minors (non-mintable head reaching paperCard, cross-side occurrences staged, signalType-prefix re-parse for lane timeframe, Promise<never> mocks, repeated side ternary)
Second pass complete — all findings landed and verified: dead utils fully excised (zero remaining references), in-gate fixes re-run green; no new findings, no unexamined error paths
Convergence: PASS — every finding from the axis union has a disposition on the diff; remaining minors are deliberate-scope carries
```

## Scope

- `utils/utils.ts` / `utils.spec.ts` — `tradingDaysWindow` (SPY bars → trading-day window); `signalTypeTimeframe`, `signalsBySymbolForRun`, `hasPendingRunHistory` **removed in-gate** (dead post-refactor)
- `utils/computed-occurrences.ts` — extracted from `signal-review/` to `utils/`; `SignalReviewCandidate` + `SignalOccurrenceLike` hoisted here (util→store type edge broken)
- `utils/gallery-cards.util.ts` (+ spec) — `GalleryOccurrence`, `galleryOccurrence(c, timeframe, closePrice?)` (lane-param timeframe after in-gate fix), symbol-grain `buildGalleryCards` (key = bare symbol), `sideFor` helper
- `utils/gallery-card-actions.util.ts` / `option-ticket-lookup.util.ts` / `signal-order-staging.util.ts` — `SignalOccurrenceLike` widening; `cardMintKey`/`paperCard` pick = newest **mintable** occurrence; `findCardTickets` side test at occurrence grain
- `services/signal.service.ts` (+ spec) — `getSignalSymbolsInRange` range read + distinct
- `stores/gallery-ui.store.ts` (+ spec) — `lookbackDays` (default 5)
- `stores/gallery.facade.ts` (+ spec) — window enumeration (`loadWindow` → `_window`/`_windowProfiles`), `windowCandidates` merged computed, `occurrencesBySymbol` (dotMarker-derived, window-filtered, closePrice join), `_reloadSeq` single-caller refactor, `_loadedKey` stale-window gate
- `stores/gallery-card-actions.service.ts` — `stageCardTicket` direction filter
- `components/gallery-header/` — Lookback select (1–5) wired `lookbackDays`/`lookbackDaysChange`
- `pages/gallery-view/` — facade binding + spec mock surface
- `components/gallery-card/` + `gallery-card-chart/` + `gallery-group/` — `GalleryOccurrence` fixtures; template reads `occ.occurrenceId`

Reviewed against: PRD `743-1946-1947-PRD-GALLERY-VIEW-...-multi-day-signal-lookback.md`, IMPL-FE `743-1946-1971-IMPL-FE-GALLERY-VIEW-multi-day-lookback.md`, TEST-FE `743-1946-1971-TEST-FE-GALLERY-VIEW-multi-day-lookback.md`.

## Axis 1 — Standards

| Severity | Finding | Disposition |
|---|---|---|
| major | `signalsBySymbolForRun` + `hasPendingRunHistory` (utils.ts) lost all consumers when the facade moved to window enumeration — dead code | FIXED in-gate — deleted; `getCacheKey` retained (still consumed by `symbol-history.store.ts`) |
| major | `signalTypeTimeframe` went dead once `galleryOccurrence` took the lane param | FIXED in-gate — impl + spec block + import deleted |
| nit | `new Promise<never>` returned from `getSignalSymbolsInRange` mocks (facade.spec ~L797/853) — an Observable, not a Promise, is the seam's contract | FIXED in-gate — `NEVER` (rxjs import already present) |
| nit | `RhSelectMenuStub` in gallery-header.spec uses signal `input()`/`output()` vs decorator convention | Accepted — pre-existing pattern in that spec; not introduced by this diff |
| nit | Repeated `direction === SHORT ? 'sell' : 'buy'` ternary in gallery-cards.util | FIXED in-gate — `sideFor` helper |

Confirmed clean: extraction keeps `group.store` alive for signal-review consumers; all `SignalReviewCandidate` imports resolve via the store re-export; feature-state convention held (facade = view-model seam, mutation in actions service); no new firestore writes; collection naming untouched.

## Axis 2 — Spec

All 7 PRD acceptance criteria MET: range read over `st-signals` for the window ✓, `tradingDaysWindow` trading-day semantics (weekends/holidays = absent bars) ✓, `computed-occurrences` extracted to `utils/` with all imports resolving ✓, one card per symbol merging multi-day/multi-side/multi-type occurrences ✓, lookback select 1–5 wired header→view→facade→uiStore with window re-derive on change ✓, dotMarker-derived occurrences (emitted-only, daily+2D+weekly lanes, window-filtered, closePrice join) ✓, jest+tsc green ✓.

| Severity | Finding | Disposition |
|---|---|---|
| major | `_windowLoading` could latch true: a superseded load early-returning via `seq !== _loadSeq` skipped the guarded `finally` clear; the `!runId` branch could also bypass loading teardown | FIXED in-gate — `!key` branch now explicitly clears; seq-guarded `finally` retained (correct: the newest load always owns the flag) |
| major | Double enumeration — `loadWindow` had two callers (constructor effect + `reloadRunData`) firing two Firestore reads on entry/refresh | FIXED in-gate — `_reloadSeq` signal read by the single effect; `reloadRunData` = `{_spyBars.set([]); _reloadSeq.update(...)}`. `untracked()` wraps the call so loadWindow's own `_spyBars` reads don't re-arm the effect |
| info | Direction-trim re-deriving `side`/`cardMintKey` picks | Accepted for Phase 1 — flag carried to #2007 (pick/actions phase) |
| info | Suppressed dots excluded per parked product call | Confirmed — `computedOccurrences(…, false)` |

## Axis 3 — Thermo-nuclear

| # | Finding | Severity | Disposition |
|---|---|---|---|
| M1 | Stale-window cards under promoted run: `_window`/`_windowProfiles` only overwritten on load resolution — old run's cards rendered between `setActiveRun` and resolution | major | FIXED in-gate — `_loadedKey` (`runId\|marketDate\|lookback`) snapshots the loading context at entry; key mismatch clears the pair before the read. Same-run refresh keeps cards mounted (key unchanged → #838 M2 preserved); run/lookback change renders the loading gate, not foreign data |
| M2 | Double enumeration (same as Spec major #2) | major | FIXED — `_reloadSeq` refactor above |
| M3 | Two parallel walks — `occurrencesBySymbol` + `_occurrencesPending` duplicated the candidate×version×payload join | major | FIXED — single `windowCandidates` computed resolves `{profile, response, pending, closeByDate}`; both consumers derive from it |
| m5 | `stageCardTicket` received mixed-direction `allOccurrences`; `buildSignalOrderTickets` mints a per-side pair so the opposite side's occurrence silently dropped | minor | FIXED — stages `card.allOccurrences.filter(o => o.direction === card.direction)` (the displayed pick only) |
| m6 | `paperCard`/`cardMintKey` picked `occurrences[0]` — a non-mintable zone-family head could lead the pick | minor | FIXED — `occurrences.find(o => o.mintable)` in both places; pick tracked to `cardMintKey`'s key |
| m7 | `galleryOccurrence` re-parsed the timeframe off the signalType prefix when the iterating lane already knows it | minor | FIXED — signature `(candidate, timeframe, closePrice?)`; facade passes the loop's lane timeframe |
| — | `suppressed`/`mintable` fields largely write-only | nit | Accepted — `mintable` is now load-bearing (m5/m6 picks); `suppressed` carried for the Phase-2 opt-in |

## Spec-coverage notes (documented, not blocking)

- The `_loadedKey` gate is covered behaviorally by the window-enumeration legs (promotion path exercises `setActiveRun`→effect→loadWindow); no dedicated leg asserts the clear — accepted, the in-flight ordering is timing-sensitive to spec.
- Zone-family `mintable:false` heads are exercised by the `gallery-cards.util` candidate fixtures; the `find(o => o.mintable)` pick is covered transitively via `cardMintKey`/`paperCard` legs.

## Test evidence

```text
npx jest src/app/features/savant-trader --coverage=false
Test Suites: 197 passed, 197 total
Tests:       4205 passed, 4205 total

npx tsc --noEmit
clean in scope (2 pre-existing foreign errors: scripts/bulk-swing-sweep.ts,
portfolio-dashboard spec — outside #2006's blast radius, uncommitted elsewhere)
```

## Verdict

**PASS.** Gate criteria met: zero open critical/major; suite green; all in-gate fixes verified on the diff. Task advances to `7_QA`.
