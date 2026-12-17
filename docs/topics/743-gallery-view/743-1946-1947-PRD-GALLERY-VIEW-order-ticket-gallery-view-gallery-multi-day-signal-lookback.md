**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #1947  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# PRD: Multi-Day Signal Lookback

## Problem Statement

The gallery renders only the viewed run's day — a signal fired 2–5 trading days ago is invisible to this surface. The user's stated use case: *"the purpose of this is to see signals that happened in the last 5 days that i want to follow up on. if it still looks good i might enter it today."* The review surface they scroll daily cannot show the signals most worth revisiting — a strong setup that is now actionable.

Over a multi-day window the unit of interest shifts: it is **not the signal itself that is important — it's that one or more signals occurred on this symbol**. The user wants each such symbol "all in one place" — one card — regardless of how many types fired or whether direction flipped inside the window.

This Thread also carries the papered-detection decision deferred out of Thread #1935 — and resolves it the other way: **Paper stays always enabled** — no server-hydrated "ever papered" disable. Server dedupe remains the floor.

## Solution

Widen the card grid from one run-day to a **lookback window of 1–5 trading days** trailing the viewed run's `marketDate`, user-selected in the gallery header:

1. **One card per symbol** with ≥1 signal anywhere in the window — today's signal is *not* required. A symbol whose only firing was 3 days ago still gets a card. This collapses today's symbol+side grain to the symbol: **all types and both directions merge onto the single card**.
2. **`occurrences[]` spans the window and is user-picked** — every firing of every type and side renders on the card, newest-first; the chart dots show the whole window. The user **clicks a dot/occurrence to choose which signal the actions act on** (the symbol-review dot-pick pattern) — no newest-only constraint, because narrow ST-band setups flip sides across the window and the user may want the earlier firing. Default pick is the newest occurrence until the user clicks.
3. **All actions live on every card** — Paper, Trade, Reject behave as today regardless of how stale the selected signal is.
4. **Symbols with an open position group in the actionable direction are excluded** — the signal gallery is a new-decision surface; a symbol already held in that direction is managed in the (future) position-card gallery on the portfolio page, not here. Position groups are directional: an open LONG group blocks only LONG-actionable firings — a symbol whose window contains an actionable SHORT firing still renders and mints a **new** SHORT group.
5. **Mints always create a new position group** — hidden cards make add-to-group unreachable from this surface, so no join-existing-group capability is needed here. A new group associates with the **selected signal** — `origin.signalId` = the picked occurrence's `signalId` (provenance records which firing the user acted on; the group's create date stays the action date).
6. **Actions enter at current-day marks** — clicking Paper on a 3-day-old signal mints the cohort **entered today**: position opens at the action day's marks, provenance stays the old `signalId`. The mint gains an entry-as-of basis (action-day fill — the same-day-staged path extended to older picks) rather than always backfilling from `signalBarDate`. Trade likewise submits at current market — no backdating concept.
7. **Paper is always enabled** — no hydration of minted ids. The session-scoped `mintedSignalIds` disable (#1952) still applies to in-session mints; server dedupe means a re-click on a previously-minted firing adopts ("already papered"), never a second cohort.
8. **Occurrences are computed, not doc-read** — same pivot symbol-review made in #1759: a card's occurrence set derives from the `dotMarkers` payload its chart already fetches (`IndicatorSeriesStore`), not from `st-signals` docs. Stored signal docs serve only as the cheap **symbol-set enumeration** (which symbols fired in-window) — the per-card occurrence truth is the computed detector output the user sees as dots.
9. **Signal identity unchanged** — `signalId` encodes symbol+side+type+firing-date; the same signalType on different days are different signals, each mintable once.

## System Context

```mermaid
flowchart LR
    subgraph FE
        Pick[Lookback select<br/>day count, 1–5 initially]
        Facade[GalleryFacade<br/>symbol-set enumeration + symbol cards]
        Cache[st-signals enumeration<br/>window barDate range]
        Groups[Open position groups<br/>by symbol + direction]
        Card[GalleryCard<br/>occurrences computed from dotMarkers<br/>dot-click pick]
        Ind[IndicatorSeriesStore<br/>per-card payload]
        Actions[GalleryCardActionsService<br/>paperCard + tradeCard]
        MintedSet[mintedSignalIds<br/>session-scoped]
    end
    subgraph BE
        Call[generatePaperSignalTrades<br/>entryAsOf basis]
        Mint[backfill-signal-trade<br/>action-day fill + new group]
        Cal[market calendar<br/>trading-day enum]
    end
    Pick --> Facade
    Cache --> Facade
    Groups --> Facade
    Facade --> Card
    Ind --> Card
    Card --> Actions
    Actions --> Call --> Mint
    Actions --> MintedSet
    Facade -.window days.- Cal
```

## User Stories

### US-1 — Prior-day cards render

As a trader, I open the gallery and see a card for every symbol that fired at least once in the lookback window — including symbols with no signal today — so I can review recent signals I haven't yet acted on.

**Acceptance:**
- With the window at 5, a symbol whose only firing was 3 trading days ago renders a card in the grid.
- A symbol with zero signals in the window renders no card.
- The card count/grid behaves identically to today when the window is 1 (modulo the symbol-grain collapse).

### US-2 — Window pick

As a trader, I pick 1–5 trading days in the gallery header so I control how far back the review surface reaches.

**Acceptance:**
- A lookback select sits in the gallery header alongside the existing filters; choices 1–5 initially.
- The window mechanism takes a day count, not a fixed enum — a future choice >5 is a picker option, not a refactor.
- Changing the pick re-renders the grid to the new window without a reload.
- The selection is session-scoped (mirrors timeframe/direction filter behavior).

### US-3 — One card per symbol, user picks the signal

As a trader, all of a symbol's window firings — mixed types and both directions — appear on one card, and I **click the dot (or occurrence row) to choose which signal the actions act on** — like symbol-review — so narrow-band setups that flip sides don't force me onto the newest firing.

**Acceptance:**
- AAPL firing V1-LONG Monday, V2-LONG Wednesday, V1-SHORT Friday → one AAPL card, three occurrences, newest-first.
- The default pick is the newest occurrence; clicking any other dot/occurrence makes it the actionable signal.
- Paper/Trade/Reject act on the *selected* occurrence — its side and `signalId`, not implicitly the newest.
- The selected occurrence is visually indicated on the card.

### US-4 — Paper an old signal at today's marks

As a trader, I click Paper on a card whose selected signal fired 2–5 days ago and the cohort mints **entered today** — position opens at the action day's marks with that signal recorded as provenance — so the paper position reflects my decision to act now, not a backdated replay.

**Acceptance:**
- The minted cohort's entry/fill basis is the action day, not `signalBarDate`.
- The minted trades carry the selected occurrence's `signalId` (firing-date encoded) as provenance.
- The minted position group is new; its `origin.signalId` is the selected occurrence's `signalId` and its create date is the action date.
- Re-clicking the same firing's card adopts the existing cohort ("already papered") — never a second cohort on the same `signalId`.
- A same signalType fired on two different days mints two independent cohorts (different `signalId`s) — reachable since the user can pick different firings between clicks.

### US-5 — Open position group in the actionable direction hides the card

As a trader, symbols I already hold in the direction of an actionable signal don't appear in the signal gallery — they're managed in the portfolio position-card view — so this surface only presents genuinely new decisions.

**Acceptance:**
- Symbol with an open LONG position group whose window firings are all LONG → no card.
- Same symbol with a SHORT firing in-window → card renders (the SHORT firing is a new decision); the LONG firings' pick eligibility is a blueprint detail — they may render as context dots but must not be actionable.
- Minting the SHORT pick creates a new SHORT group (groups are directional).
- A group is "open" per `StPositionGroup.status` — i.e., it still has open member trades (status derives from `rollups.openCount`; a group ends when its last member exits).
- The check keys on the *selected* signal's direction at action time as well: a firing matching an open group's direction can never be minted from this surface.

### US-6 — Trade / Reject on old cards

As a trader, I can Trade (live order at current market) or Reject a card regardless of how old its selected signal is, so the lookback surface is actionable, not read-only.

**Acceptance:**
- Trade opens the ticket dialog seeded from the selected occurrence exactly as today.
- Reject marks the selected occurrence rejected with existing session/durable semantics.
- No staleness gate disables any action.

### US-7 — Computed dots, window anchored to the viewed day

As a trader, the occurrences on a card are the **computed detector dots** — the same `dotMarkers` payload the card's chart already draws — not run record lookups; and the window trails the viewed day's `marketDate`, so "the last N trading days" is always relative to what I'm looking at.

**Acceptance:**
- Occurrence rows/dots derive from the card's own indicator `dotMarkers` (symbol-review's #1759 computed-source precedent), joined to per-firing identity — no per-occurrence `st-signals` reads.
- Stored signal data serves only to enumerate *which symbols* fired in-window (the candidate set), never the card's occurrence contents.
- Viewing a run from 10 days ago renders that day's trailing 1–5 trading days, not today's.
- Days with no bars/signals inside the window simply contribute nothing.

## Implementation Decisions

- **Aggregation seam → symbol-grain cards**: widen `signalsBySymbolForRun` (run-scoped → day-window-scoped) *and* change `buildGalleryCards` to one card per symbol (today: per symbol+side). Occurrences merge across types AND sides.
- **Computed occurrences + dot-click pick**: each card derives its occurrence set from its own `dotMarkers` payload (the `computedOccurrences` seam symbol-review uses post-#1759), with a selected-occurrence signal defaulting to newest and set by dot/row click. `cardMintKey` and `paperCard` switch from `occurrences[0]` to the selected occurrence. Blueprint decides whether click-selection rides the signal-detail scatter-dot passthrough or a simpler occurrence-row click on the card.
- **Symbol-set enumeration**: the grid's candidate set — symbols with ≥1 firing in-window — needs a cheap index: `st-signals` `barDate`-range enumeration (the history cache's source collection) is the natural fit; blueprint confirms vs. per-symbol gate fields (`lastDailySignalDate` etc.) which only record the *latest* firing and can't see mid-window ones.
- **Open-group exclusion feed**: the facade gains a data dependency — open `st-position-groups` resolvable to symbol + direction. Blueprint decides the shape (query `status == 'open'` and derive direction from `origin`/doc-id vs. a denormalized field) and whether the read is on-demand or part of the gallery's existing streams.
- **Trading-day enumeration**: the window needs a trading-day calendar (weekends + market holidays) — the BE already maintains one (`refreshMarketHolidaysAdmin`); FE window computation reads it rather than guessing weekdays. The pick is a day count — choices 1–5 initially, mechanism unbounded for future growth.
- **Mint entry-as-of basis**: `generatePaperSignalTrades` gains an action-day fill basis for picks whose `signalBarDate` precedes the action day — blueprint decides whether it's an explicit request field (`entryAsOf`) or implied by pick age. Dedupe stays keyed on `signalId` — one cohort per firing, forever.
- **New-group-only mints**: every gallery mint creates a new `st-position-groups` doc (`{SYM}-{YYMMDD}-grp-{NN}` off the action date); `origin.signalId` = newest occurrence's `signalId`. No join-existing-group path is built in this thread.
- **No minted-id hydration**: explicitly rejected — Paper always renders enabled; server dedupe is the floor. This supersedes the warm-read idea noted in Idea #1947.
- **Stale-action semantics**: none — all three actions live at any staleness.

## Testing Decisions

- TDD per task, same rigor as #1951/#1952: util-level pure tests for window aggregation (multi-day/multi-side/multi-type occurrence merging into one symbol card, boundary days, newest-first ordering) and the computed-occurrence derivation, component specs for the header select + dot/row pick + per-card bindings, service specs for the mint's entry-as-of basis + dedupe pins.
- Pick fixtures: default = newest; selecting an older/opposite-side occurrence retargets Paper/Trade/Reject to that `signalId`+side.
- Exclusion fixtures: open same-direction group → pick blocked (and card hidden when it's the only direction in-window); open opposite-direction group → shown + actionable; closed group (openCount 0) → shown; group on a different symbol → shown.
- Window edge fixtures: weekend/holiday gaps, a day with no bars/signals inside the window, a signal on the oldest boundary day.
- Mint pin: a 3-day-old pick produces an action-day-entry cohort carrying the selected `signalId`; new group's `origin.signalId` = that id; re-click adopts.
- Prod read probes (ADC, read-only) where the calendar/groups/collection shapes need verifying.

## Out of Scope

- Adding to an existing position group — unreachable from this surface by design (cards on same-direction-held symbols are hidden). A position-card gallery's own add action is a future thread.
- The position-card gallery itself — future surface on the portfolio page, its own thread.
- Server-hydrated "ever papered" disable — rejected (always-enabled is the product call; dedupe is the floor).
- Signals older than the picked window (initially max 5 trading days — the mechanism takes a count so the cap can grow later without re-architecture).
- Card-chart data-window changes beyond whatever the existing chart already loads — if the chart surface needs a wider bar window to show old dots, that's scoped inside the FE task.
- Auto-paper ingest behavior, exit evaluation, cohort lifecycle — untouched.

## Technical Context

- `signalsBySymbolForRun(cache, runId)` in `gallery.facade.ts` is the run-scoped seam — today occurrences arrive via `signalHistoryCache` (shared st-signals stream) keyed by symbol.
- Symbol-review's computed-source pivot (#1759) is the occurrence precedent: `computedOccurrences(dotMarkers)` in `src/app/features/savant-trader/pages/symbol-review/` derives candidates from the indicator payload the chart already draws — the gallery card chart already fetches the same `IndicatorSeriesStore` response per card.
- `buildGalleryCards` currently aggregates one card per symbol+side — the symbol-grain collapse changes its grouping key; the action pick moves from `occurrences[0]` to a selected occurrence (newest default) carrying both side and `signalId`.
- `st-position-groups/{SYM}-{YYMMDD}-grp-{NN}` carries `origin` (incl. `signalId`), `status: 'open'|'closed'`, `rollups.openCount/closedCount` — status is derived, a group closes when its last member trade exits (verified in `signal-order-retry.ts`).
- The mint (`generatePaperSignalTrades` → `backfill-signal-trade`) currently fills at `signalBarDate` marks for backdated picks and stages same-day picks for the noon-PT pass; the action-day basis extends the same-day-staged shape to older picks.
- Market calendar: `st-config`-adjacent holiday data maintained by `refreshMarketHolidaysAdmin`.
- Window pick persists as a session signal in the gallery UI store (mirrors `timeframe`/`direction`).

## Further Notes

- The user's framing that should survive into implementation: *"not requiring that today have a signal — it's any symbol that had at least one signal in the last 5 days"*, *"it's not the signal itself that is important — it's that one or more signals occurred on this symbol. we want it all in one place"*, and *"let the user pick the signal to associate by clicking the dot like we do in symbol-review… very narrow ST bands that easily flip sides, so we don't want to be constrained by that."*
- The exclusion rule's intent per the user: *"figure out how to exclude symbols with open position groups and just do it."* Direction-scoping is required for consistency with the mint rule — an opposite-direction signal on a held symbol is a new decision, not an add.
- Re-mint naming/admin noted by the user as an open implementation detail ("naming/id/admin tricks") — blueprint resolves whether dedupe needs the action-day term; current call keeps dedupe = `signalId` only.
- Prior-day cards minting at action-day marks means a lookback-minted cohort has *no back history* — its marks begin accumulating at click time, identical to a same-day mint.
- What terminates a PG (user asked): `status` is derived from member rollups — `openCount > 0 → 'open'`, else `'closed'`; nothing else ends a group.
