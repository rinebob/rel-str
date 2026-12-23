**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2072  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2047  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-23  

# UAT — FE-3: row-derived timeline window for minted docs (#2047)

## Scope

The last #2047 acceptance criterion: when a contract-list doc carries no
`pickDocMeta` (every strategy-instance pick mints such a doc — the
adapter fabricates none), the chunks-tab **timeline** and the picker
**provenance** line must derive an honest window from the rows
themselves (`min/max entryDate`) instead of rendering nothing. Also
under test: same-openDate positions must produce separate timeline
ticks (composite `contractRowKey` track), and the pick-doc path must be
unchanged.

The other four #2047 ACs (adapter, `source` discriminator, source-
branched validation, composite selection keys) were QA'd under #2046's
UAT (S9–S11, user-confirmed) and ship-committed already; the
regression checklist re-covers their visible edges.

## Prerequisites

- Dev server already running on `http://localhost:4200` against prod
  Firestore; authenticated session.
- **Verified prod data (from #2046 QA, 2026-12-22):** the instance
  `QQQ-IC-30-10-20-20-10-ALL` (QQQ iron condor, ~22 positions, several
  sharing openDates) appears in the chooser. Any `lastFiredAt`-bearing
  instance works — this one was user-confirmed live.
- A pick-doc contract list still reachable for regression contrast.
  The chooser now lists **strategy instances only** — pick-doc lists
  reach the picker via the `?list={docId}` deep link instead:
  `/options/chart?symbol=QQQ&list=QQQ-PCS-45-10-20-ALL` (the QQQ PCS
  pick-doc used in earlier UAT rounds).

## Getting to the feature

- **Route:** `/options/chart?symbol=QQQ`.
- **Entry point:** left drawer → **Lists…** button → the chooser opens
  listing strategy instances (id + runState badge + symbol + variant
  + createdAt) — pick `QQQ-IC-30-10-20-20-10-ALL`.
- **Surface:** the contract-list **picker** dialog — provenance line at
  top, position rows table, **Chunks** tab with the timeline strip.

## Automated evidence

```powershell
npx jest --coverage=false
# review: 371 suites / 25,024 tests — all green (256s)

npx jest contract-list-picker --coverage=false
# post in-gate fix: 1 suite / 43 tests — all green
# post QA-finding remediation: 1 suite / 45 tests — all green

npx tsc --noEmit -p tsconfig.json
# clean for savant-trader scope (foreign-session errors only:
#  scripts/bulk-swing-sweep.ts, portfolio-dashboard.store.spec.ts)

npx ng build --configuration development
# clean — templates type-check
```

## Scenarios

### S1 — Meta-less minted doc: provenance shows the derived span only

**Feature:** `docWindow` falls back to `min/max entryDate` over the
position rows; provenance prints `lo → hi` with no fabricated meta.

**Steps:**
1. `/options/chart?symbol=QQQ` → left drawer **Lists…** → pick
   `QQQ-IC-30-10-20-20-10-ALL`.
2. Read the provenance line under the dialog title — fields are
   labeled: `strategy {templateId} · symbol {SYM} · generated {date} ·
   positions {lo} → {hi}`.

**Expected:** the line ends with `· positions {firstOpenDate} →
{lastOpenDate}` where the dates are the instance's earliest and
latest position openDates, and **does not** contain `picks`,
`misses`, or `grid v`.

**Result:** **PASS** (user, 2026-12-22) — with refinement: bare
fields were unreadable; per-field labels added in-gate (`strategy`,
`symbol`, `generated`, `positions`, `window` on the meta path).

### S2 — Chunks tab: timeline renders on the row-derived window

**Feature:** `timeline` consumes `docWindow` — meta-less docs get ticks
and the chunk span exactly as pick-doc lists do.

**Steps:**
1. Same picker dialog → click the **Chunks** tab.
2. Inspect the timeline strip above the chunk controls.

**Expected:** one tick per position row (≈22 for this instance),
positioned left→right between the provenance dates; the current chunk's
highlight span is visible; `lo`/`hi` labels match the provenance dates.

**Result:** **PASS** (user, 2026-12-22)

### S3 — Same-openDate positions get separate ticks (composite track key)

**Feature:** `track t.key` (= `contractRowKey`) — two positions opened
the same day produce two ticks. They share one x position, so the
timeline **fans them horizontally** (±px jitter per same-date group)
— without it they stacked on one pixel and read as a single tick.

**Steps:**
1. Same Chunks tab; find a date where the instance opened ≥2 positions
   (visible as duplicate dates in the row table — this instance has
   several).
2. Look for a small horizontal cluster of ticks at that position.

**Expected:** a visible fan of N ticks side-by-side at that date —
each individually hoverable/clickable (tick title shows its own row's
date + chunk); no console errors; clicking a tick toggles its whole
chunk's selection.

**Result:** **finding → fixed in-gate** (user reported 2026-12-22:
"no indication of same-openDate positions" — they stacked on the
identical pixel). Fan-out implemented; re-check the fan against the
instance's duplicate-openDate rows.

**Re-check:** **PASS** (user, 2026-12-23) — same-openDate positions fan visibly; each tick independently hoverable/clickable.

### S4 — Pick-doc regression: meta path unchanged

**Feature:** when `pickDocMeta` IS present, `docWindow` returns
`firstDate`/`lastDate` verbatim and provenance keeps its full fields.

**Steps:**
1. Navigate to `/options/chart?symbol=QQQ&list=QQQ-PCS-45-10-20-ALL`
   (the chooser no longer lists pick docs — instance mints only —
   the `?list=` deep link is the path in).
2. Chunks tab + provenance line.

**Expected:** provenance shows `{n} picks · {m} misses · window
{firstDate} → {lastDate} · grid v{N}`; timeline window matches the
meta dates (which can be wider than the row span — grid days with
misses still get window space).

**Result:** _pending — needs the `?list=` deep link_ (user asked
"aren't all the lists in the picker pick doc lists?" — no: the
chooser feeds strategy-instance minted docs only since the instance
mints; this scenario covers the legacy `?list=` route specifically)

**Re-run:** **PASS** (user, 2026-12-23) — `?list=QQQ-PCS-45-10-20-ALL` loads the pick doc; provenance shows `picks · misses · window first → last · grid vN`.

### S5 — Tick interaction still toggles chunk selection

**Feature:** `onTickClick` → `toggleChunkAt(chunkIdx)` — unchanged by
the window-source change.

**Steps:**
1. Same minted-doc picker; click one timeline tick.
2. Observe the row-table checkboxes and tick shading.

**Expected:** every row in that tick's chunk selects/deselects
together; `selected`/`chunkSelected` shading updates; Send count
updates accordingly.

**Result:** **PASS** (user, 2026-12-23) — chunk toggle verified live.

### S6 — "← Lists" back button placement (in-gate finding)

**Feature:** the picker's `← Lists` back button (added under #1892 QA
F5) sat flush against the left/top edge of the dialog — the title row
carries no padding.

**Expected:** the button has a visible inset from the dialog edge
(margin applied on `.picker-back`) and reads as deliberate chrome.

**Result:** **PASS** (user, 2026-12-23) — inset renders as deliberate chrome.

## Manual UI/UX refinement pass

- [x] Provenance span `lo → hi` reads cleanly without the meta fields
  (separator spacing, no dangling `·`) — labeled fields (`positions`)
  make it clearer than the bare span.
- [x] Two same-date ticks at one position are still individually
  clickable — the ±6px fan separates them.
- [x] No layout shift on the Chunks tab between meta/meta-less docs.

## Findings

- **F1 — `← Lists` button flush against dialog edge** (user,
  2026-12-22): `.picker-back` had no inset — `margin-left: 8px`
  applied in-gate; covered by S6 spot-check.
- **F2 — provenance fields unlabeled** (user, 2026-12-22): bare
  `templateId · symbol · date · span` was unreadable — per-field
  labels added (`strategy`, `symbol`, `generated`, `positions` /
  `window`); folded into S1.
- **F3 — same-openDate ticks invisible** (user, 2026-12-22): rows
  sharing an openDate rendered separate ticks (correct composite
  track) but stacked on the identical pixel — same-date groups now
  fan horizontally (±6px step); folded into S3.

## Traceability

| AC (task #2047) | Scenario |
|---|---|
| Timeline/coverage computeds derive window from rows when pickDocMeta absent — chunks tab parity | S1, S2 |
| Composite rowKey (same-openDate positions distinguishable — tick-level) | S3 |
| Regression: pick-doc meta path unchanged | S4 |
| Regression: chunk-toggle interaction unchanged | S5 |
| Adapter / source / session-branch ACs | shipped #2046 — regression via S1–S3 reaching the picker at all |

## Regression / smoke

- [ ] Pick-doc lists still validate + render (S4)
- [ ] Empty-result / error paths for instance pick unchanged (#2046
      flows — instance with no positions still errors in the chooser
      path, not silently)
- [ ] Full suite green — 25,024 at review; 43/43 picker suite post-fix

## Verdict

**PASS** — all six scenarios green on live data (S1, S2, S4, S5, S6
plus the S3 fan re-check); three user findings (labels, tick fan,
button inset) found and remediated in-gate during the round.

## Results log

| Date | Executor | Result | Notes |
|---|---|---|---|
| 2026-12-22 | agent | Doc created | Automated evidence recorded; live scenarios pending |
| 2026-12-22 | user | S1, S2, S5 PASS; findings on S1-labels, S3-visibility, button placement; S4 clarification | F1/F2/F3 remediated in-gate (45/45 specs); S3 fan + S6 placement need spot re-check; S4 needs `?list=` run |
| 2026-12-23 | user | **PASS** — S3 fan re-check, S4 `?list=` deep link, S6 spacing, refinement pass all green | QA PASS; gate resolves |
