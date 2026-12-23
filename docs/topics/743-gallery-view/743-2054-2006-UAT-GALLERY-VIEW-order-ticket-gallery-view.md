**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2054  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2006  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-22  

# UAT — Task #2006: FE lookback window + symbol-grain cards + doc-backed occurrences

## Scope

The gallery's card feed changed shape: instead of the viewed run's
`st-signals` docs, the page enumerates candidate symbols by a `st-signals`
barDate **range read** spanning the last N **SPY trading days** anchored
at the run's `marketDate` (N = the header Lookback pick, default 1) and
builds **one card per symbol** (all sides and types merged). The lookback
gates **which symbols get cards** — not row source: each card's full
`st-signals` history (trimmed only at the window end, so a viewed older
run can't leak firings that post-date its marketDate) feeds the model,
but the card **lists only its two newest matching occurrences** — the
chart's dots carry the long tail. closePrice bar-enriched inside the
history load.
Verified against PRD #1947 + task #2006 ACs; row source switched from
per-symbol indicator `dotMarkers` to the persisted `st-signals` docs per
finding F1.

## Prerequisites

- Dev server already running on `http://localhost:4200` against prod
  Firestore (normal dev workflow; read-heavy page, no writes exercised
  here).
- Authenticated session (auth-gated route).
- **Window derivation (any date):** the window anchors at the viewed
  run's `marketDate` and spans the last N SPY trading days — weekends/
  holidays are absent bars. Lookback **1** (the default) = marketDate
  only; verify the header date + SPY bars for the exact span.
- **Example pickers (data-agnostic — named symbols rot fast):**
  - *Multi-day firer:* with lookback 5, a card whose head row is dated
    window-end AND has ≥2 listed rows = a symbol that fired on multiple
    recent days.
  - *Mid-week-only firer:* a card present at lookback 5 that vanishes
    at lookback 1 = last fired before marketDate.
  - *Mixed-direction card:* a card whose side badge flips when the
    Direction filter toggles LONG↔SHORT.
  - *Non-matching-lane firer:* any card that disappears under
    Direction=SHORT (or Timeframe=W) — its in-window firing is the
    other lane (the F2 presence gate doing its job).
- **Verified prod data (dated 2026-12-18 — evidence, not required
  input):** run `2026-12-18_fri_142035_nightly`, `marketDate:
  2026-12-18`; lookback-5 window = 2026-12-14…18. Observed firers then:
  LSCC (all 5 days), VTR (4 occurrences on 12-18), SANA (mixed
  LONG+SHORT), WYNN (weekly shorts), XLY/XLU/XLP/XLB (daily V2 shorts),
  FE (last fired 12-17). These names are stale the next trading day —
  use the pickers above instead.

> Rows are the persisted `st-signals` docs themselves — the emitted set.
> The list shows the **two newest** matching rows per card; older history
> still drives the chart dots, ticket matching, and staged provenance.
> Row dates can reach **before** the window's first day only when the
> symbol's two newest firings predate it; dates after the viewed run's
> marketDate are always excluded.

## Getting to the feature

- **Route:** `/trading/gallery` (auth-gated; `/dev/gallery` also works).
- **Entry point:** left nav → **Trading** → **Gallery**; or
  `/signals/runs` → **Review Latest Signals**.
- **Surface:** the gallery header now carries a **Lookback** select
  (options **1–5**, default **1**) next to the Group/List controls; the
  grid shows one card per symbol with up to two occurrence rows.

## Automated evidence

```powershell
npx jest --coverage=false
# expected: all suites green (full suite, ~24.9k tests)

npx tsc --noEmit
# expected: clean for gallery scope
# (2 pre-existing foreign errors: scripts/bulk-swing-sweep.ts,
#  portfolio-dashboard spec — not this task's files)
```

## Scenarios

### S1 — Lookback select exists and defaults to 1

**Feature:** header Lookback control (day-count pick, 1–5) bound to
`gallery-ui.store.lookbackDays`. Default **1** — the current day is the
working view; multi-day is cleanup/retrospection.

**Steps:**
1. Navigate to `/trading/gallery`.
2. Locate the header row (Refresh, Group, List, Direction, Timeframe,
   chart D/W toggles).

**Expected:** a **Lookback** select sits among the header controls,
showing **1** on fresh entry — every card's head row is dated the
viewed run's marketDate.

**Result:** PASS — tester-reported 2026-12-22

### S2 — Symbol-grain cards: one card per symbol, two newest rows

**Feature:** `buildGalleryCards` emits one card per symbol; the list caps
at the two newest matching occurrences (`GALLERY_CARD_ROW_LIMIT`) while
the chart dots still show the full history.

**Steps:**
1. `/trading/gallery` (any lookback).
2. Find any card with two listed rows (a multi-day firer — see the
   example pickers in Prerequisites).

**Expected:** one card per symbol; **at most two rows**, newest-first,
each carrying a closePrice; the head row's date is inside the window
(the presence gate guarantees it). The chart inside the card draws
dots beyond the two listed days.

**Result:** PASS — tester-reported 2026-12-22

### S3 — Lookback change re-enumerates without reload

**Feature:** `setLookbackDays` → window effect re-derives the range and
re-picks card symbols; cached histories carry every firing so no
per-symbol reload occurs — the lookback gates card **presence**, not
row depth.

**Steps:**
1. With Lookback = **5**, note a card from a symbol that last fired
   mid-window but not on marketDate (a mid-week-only firer).
2. Change Lookback to **1**.
3. Observe the grid.

**Expected:** grid re-renders in place (no full page/chart reload);
the mid-week-only firer's card disappears; cards that remain still
show their two newest rows unchanged — the lookback trims presence,
not row depth. Change back to **5** → the card returns.

**Result:** PASS — tester-reported 2026-12-22

### S4 — Trading-day semantics: weekends/holidays are absent bars

**Feature:** `tradingDaysWindow` walks SPY's own bars — the window is a
span of trading days only; weekend/holiday dates can never carry a
firing.

**Steps:**
1. Lookback = **5**; inspect several cards' occurrence row dates.
2. Compare against a calendar.

**Expected:** no weekend- or holiday-dated rows anywhere (there are no
bars to fire on); rows before the window's first day can legitimately
appear as the second (older) row.

**Result:** PASS — tester-reported 2026-12-22

### S5 — Direction filter gates card presence, not just rows

**Feature:** symbol grain folds both directions onto one card; the
Direction filter trims displayed occurrences AND requires the newest
matching firing to be in-window (`windowStart` gate — F2).

**Steps:**
1. Lookback = **5**; find a card that fired both sides recently (its
   two rows show mixed directions), or accept any single-side card.
2. Switch the header Direction filter between LONG and SHORT.

**Expected:** a card survives under a direction **only if its newest
matching firing is in-window** — a symbol whose in-window firing is
the other side disappears entirely; it does NOT surface stale
matching history (the F2 regression). Under ALL the same cards return.

**Result:** PASS — tester-reported 2026-12-22

### S6 — Short cohort under the direction filter

**Feature:** SHORT direction filter against recent short firings.

**Steps:**
1. Set Direction = **SHORT** (any lookback).
2. Inspect the cards that remain.

**Expected:** every visible card's head row is an in-window SHORT
firing; `W_`-prefixed weekly types appear normally among them; zero
cards show stale LONG-dated rows.

**Result:** PASS — tester-reported 2026-12-22

### S7 — Promoted run does not render the previous run's cards

**Feature:** `_loadedKey` stale-window gate — a run change clears the
previous window's cards before the new enumeration resolves.

**Steps:**
1. On the gallery with cards loaded, click **Refresh** when a newer
   completed run exists (or simulate by waiting for the nightly run to
   land and refreshing).
2. Watch the grid between the click and the new cards arriving.

**Expected:** the old run's cards are replaced by the loading/pending
state immediately — the old run's card set never renders under the new
run's header date. (If no newer run exists, Refresh re-enumerates the
same window and cards stay mounted — that path is also correct.)

**Result:** PASS (tester-reported 2026-12-22) — requires a run transition to observe live;
covered behaviorally by the facade spec's promote legs_

### S8 — Loading and empty states during enumeration

**Feature:** `pageInitializing`/`dataPending` keep the grid's loading
state honest through enumeration + per-symbol history streaming.

**Steps:**
1. Hard-reload `/trading/gallery` and watch the first paint.
2. Change Lookback and watch again.

**Expected:** a loading/pending state shows while the window
enumerates — no flash of "No signals for this run" before candidates
finish streaming; no stale cards during a lookback change.

**Result:** PASS — tester-reported 2026-12-22

## Manual UI/UX refinement pass

- [ ] Lookback select placement, label, and width read clearly next to
  Group/List at desktop (~1440px) and laptop (~1024px) widths
- [ ] Occurrence rows on a multi-day card are legible — date, lane/type,
  direction, and price don't wrap or collide at card width
- [ ] Select interaction is consistent with the other header selects
  (same open/commit behavior, keyboard navigable)
- [ ] Empty state and loading state copy reads correctly during
  enumeration and for an empty window

## Findings

- **F1 — Card feed gated on per-symbol indicator callable (fixed
  in-gate, 2026-12-19).** Live UAT: the grid rendered only ~2–15 cards
  (varying per load) and took minutes to settle. Root cause: every card's
  rows derived from that symbol's `stGetSymbolIndicatorSeriesV2`
  payload — a full-series server-side compute designed for the
  single-symbol pages — so the 5-day window fanned out ~432 concurrent
  callable invocations plus ~1,300 doc reads; cards materialized only as
  each payload landed. **Fix:** rows now map directly from the persisted
  `st-signals` history docs (`SymbolHistoryStore.loadSignalHistory`,
  bar-enriched closePrice) — cheap indexed reads replacing the callable
  fan-out. Side benefit per tester directive: rows carry the symbol's
  **full** history (≤ window end), so lookback gates card presence only.
  The indicator payload returns to chart-only duty via the lazy `@defer`
  card charts. Files: `gallery.facade.ts`, `gallery-cards.util.ts`,
  `symbol-history.store.ts` (+ specs).
- **F1 follow-up — row list capped at two (tester directive,
  2026-12-19).** Full-history rows buried cards under months of
  firings; `filterGalleryCards` now caps the display list at the two
  newest *matching* occurrences (`GALLERY_CARD_ROW_LIMIT`) after the
  direction/timeframe trim. `allOccurrences` stays full — chart dots,
  ticket matching, and staged-ticket provenance unaffected.
- **F2 — Filtered cards survived on stale rows (fixed in-gate,
  2026-12-21).** Live UAT at lookback-1 + Direction=LONG + Timeframe=D:
  cards rendered for symbols whose *window* firing was a different
  lane/side, displaying months-old matching rows (e.g., a card earned
  by an in-window 2D/SHORT firing listing November D/LONG rows) — the
  direction/timeframe trim only needed *some* matching row anywhere in
  history, so the filter could never drop a card. Fix:
  `GalleryFilter.windowStart` presence gate — a card survives only when
  its newest *matching* occurrence is in-window. Displayed rows now
  always lead with the firing that earned the slot.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| `getSignalSymbolsInRange` range read + profile join | S2, S3 (cards exist only for in-window firers) |
| `tradingDaysWindow` — last N SPY trading days | S3, S4 |
| Doc-backed occurrence rows (`galleryOccurrenceFromItem` over `SymbolHistoryStore`) | S2 (rows are the persisted firings; F1) |
| Two newest matching rows per card (full history → chart/provenance) | S2, S3 |
| windowStart presence gate — newest matching firing must be in-window | S3, S5, S6 |
| One card per symbol, merged newest-first | S2, S5 |
| Lookback select 1–5, re-derive without reload | S1, S3 |
| Specs green per TEST-FE | Automated evidence |

## Regression / smoke

- [ ] Timeframe filter still trims rows by `D_/2D_/W_` lane (S6 partially
  covers — weekly-typed rows among the short cohort)
- [ ] Group dimension (sector/market-cap) still buckets the new
  symbol-grain cards
- [ ] List filter (PRIMARY/MONITOR/ALL) still applies
- [ ] Trade/Reject/Paper buttons still work per card (`#2007` scope is
  pick-level; the card-level actions must not regress)
- [ ] Actioned section still renders settled/failed/rejected cards

## Verdict

PASS — S1–S8 green, tester-executed live on the dev server
(2026-12-22, lookback-1 default, F2 presence gate in place). Two findings
(F1 feed re-point, F2 window-presence gate) fixed in-gate and
user-verified across the iteration.

## Results log

| Date | Run | Notes |
|---|---|---|
| 2026-12-18 | Doc creation | Prod data verified via direct st-signals/SPY reads; scenarios pending tester execution |
| 2026-12-19 | Live UAT (tester) | Grid rendered 2–15 cards, trickling — F1 filed; card feed re-pointed from indicator callables to st-signals history docs; rows upgraded to full history ≤ window end per tester directive |
| 2026-12-19 | Live UAT (tester) | Feed fast post-fix; full-history rows too deep — list capped at 2 newest matching occurrences (F1 follow-up) |
| 2026-12-21 | Live UAT (tester) | Lookback-1 cards displayed stale pre-window rows under direction/timeframe filters — F2 filed; `windowStart` presence gate added |
| 2026-12-21 | Doc maintenance | Lookback default → 1 (current day = working view; lookback = retrospection); scenarios rewritten data-agnostic — named firers demoted to dated evidence (they rot each trading day) |
| 2026-12-22 | Live UAT (tester) | S1–S8 all PASS — lookback-1 default, ≤2 rows per card, F2 presence gate verified live |
