**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filtering  
**Issue:** #1979  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #2058  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-22  

# CODE-REVIEW — BUG: histogram x-axis drops no-signal days (#2058)

Spec source: task #2058's issue body (filed directly from #1982's UAT finding F1 — no blueprint PRD/IMPL docs for this fix).

## Pass sequence

- First pass complete — 3 axes parallel: Standards (0 hard violations; 5 judgement calls), Spec (1 major AC miss, 4 minors incl. 1 refuted), Thermo-nuclear (1 major structural, 2 minors, 3 nits).
- Second pass complete — post-fix diff re-scanned by hand: edge cases traced (`'none'`-before-load impossible via UI, version-mismatch → `categories=[]`, SPY→none→SPY reuse, atomic axis landing via deferred `loading:false`), spec deltas verified green. No new findings.
- Convergence: PASS — two passes, second clean; remaining items documented below.

## Standards axis

No hard violations. `getDailyBarsForRange$('SPY', from, to)` matches `LocalBarReadService`'s real contract and the `symbol-history.store.ts` caller pattern; SDK mock assertions pin args (`toHaveBeenCalledWith`). Feature-state convention held (state in store, dumb component).

Judgement calls — all addressed in-gate:

- ~~Duplicated `byDate` map in `longsData`/`shortsData`~~ → shared `bucketsByDate` computed.
- ~~`overlaySymbol: 'SPY'` duplicated `AXIS_CALENDAR_SYMBOL`~~ → initialState uses the const.
- ~~`hasChartData` name inverted post-change~~ → renamed `hasSignalBuckets`.
- ~~Duplicate `data-testid="histogram-empty"` on two branches~~ → overlay renamed `histogram-empty-overlay`.
- `calendarBars().length` as fetched-flag can't distinguish not-fetched from fetched-empty — noted; behavior is correct (the guard re-fetches on empty), no change.

## Spec axis

- **Major — `categories` unioned filtered buckets, not artifact signals.** A signal date absent from the SPY calendar survived unfiltered but dropped off the axis when a filter zeroed its bucket — violating "filtering changes bar heights only." **Fixed:** `categories` = calendar ∪ `artifact().signals` dates (filter-independent by construction); new spec "a filtered-out signal date stays on the axis."
- Minor — non-trading-day exclusion had no explicit assertion → `not.toContain` checks pin "no invented dates" (axis ⊆ calendar ∪ signals); the calendar source (SPY daily bars) structurally excludes weekends/holidays.
- Minor — index alignment of `countPoints`/overlay — covered by construction: positional `toEqual` assertions on dense-mapped dataSources *are* the index-alignment contract (EJ2 maps point index → category index).
- Minor — SPY-reuse in `refreshOverlayBars` is unasked-for coupling → kept and justified: same symbol + same range by construction; failure modes verified (empty calendar → overlay does its own fetch).
- Refuted — "empty read permanently disables retry": the `calendarBars().length` guard re-fetches when empty; finding was backwards.
- Minor — silent `catch` reproduced the original bug invisibly → `console.warn` on empty SPY calendar + dedicated throwError spec.

## Thermo-nuclear axis

- **Major — `refreshCalendar` was a cache-warmer** whose only job was running before `refreshOverlayBars`. **Deleted:** `refreshOverlayBars`'s fetch branch now populates `calendarBars` when `symbol === AXIS_CALENDAR_SYMBOL` — one fetch path, one dedup invariant; coupling comment names the `'none'`-default caveat.
- Minor — non-atomic axis landing (chart mounted on bucket axis then re-expanded, resetting initial zoom) → `loading` now stays true through the calendar read; single mount on the full axis.
- Minor — silent catch untested → spec added (`throwError` → signal-date axis + warn, no throw); catch shape shared via `readBarsOrEmpty` helper.
- Minor — SPY→none→SPY reuse untested → spec added (zero extra fetches, bars restored).
- Nits — duplicate testid (fixed), per-recompute sort (waived — readability), `hasChartData` naming (fixed).

## Test results

- `npx jest signal-histogram --coverage=false` — **100/100 green** post-fix (2 updated + 9 new specs across the axis contract).
- `npx tsc -p tsconfig.app.json --noEmit` — clean on all touched paths.
- `npx jest` full suite (post-fix re-run) — **25,046/25,047**: the only failure is `option-chart-dom.spec.ts` hook timeout under parallel load — foreign in-flight suite (options session), verified green in isolation (14/14). An earlier raced run (25,043/25,044) showed the same single mid-edit stale-spec failure already fixed.

## Verdict

**PASS** — both majors resolved in-gate (artifact-signal union; single-path calendar fetch), all actionable minors fixed, no criticals.

## Results log

- 2026-12-22 — three-axis review; Spec major (filtered-bucket union → artifact-signal union) + Thermo major (`refreshCalendar` folded into `refreshOverlayBars`) fixed in-gate; minor fixes: `bucketsByDate`, `hasSignalBuckets`, `AXIS_CALENDAR_SYMBOL` in initialState, `histogram-empty-overlay` testid, `console.warn` on empty calendar, atomic `loading` landing, +4 specs (filtered-out date stays, throwError degrade, SPY→none→SPY, no-invented-dates). Full suite re-run: **25,046/25,047** — sole failure is the foreign `option-chart-dom` hook-timeout flake (14/14 green isolated).
