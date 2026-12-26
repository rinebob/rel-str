**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filtering  
**Issue:** #2073  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #2058  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-26  

# UAT — BUG: histogram x-axis drops no-signal days (#2058)

## Scope

The histogram's category axis now spans **every trading day** in the
artifact's signal range — zero-signal days render as zero-height slots
instead of disappearing. Pre-fix, the axis only contained dates with
matching signal rows, so a filtered chart silently removed the days with
no signals (the user's report: "we have to keep the axis showing all
days"). The axis domain is the SPY daily-bar trading calendar over the
signal range ∪ every artifact signal date — filter-independent, so
non-trading days stay off and no selection can knock a day off the axis.

Task acceptance criteria (issue #2058):
1. X-axis shows every trading day in the artifact range (merged + filtered views alike), zero-height on no-signal days
2. Filtering (type/dim selections) changes bar heights only — never removes axis dates
3. Non-trading days (weekends/holidays) stay off the axis — trading-day calendar, not a naive date walk
4. Zoom/scrollbar behavior unchanged; countPoints/overlay still align to category indexes
5. Store/component specs cover zero-fill (filtered view retains all dates; empty-result edge still renders the axis with the "No signals match" state)

Side effect to eyeball: the SPY overlay line is now **continuous** across
the whole axis (previously it gapped on non-signal days).

## Prerequisites

- The dev server is already running at `http://localhost:4200` (ng serve). Do not start a new server.
- Repo checkout on `prod` with this task's uncommitted changes in the working tree.
- The committed artifact `src/assets/data/signal-histogram.json` — signal range **2019-08-19 → 2026-12-16** (75,051 rows; `generatedAt 2026-12-17T01:11Z`). The axis should therefore span ~1,800 trading days ending 2026-12-16.
- No credentials needed — the artifact is a static asset; the SPY calendar reads `symbol-data` daily shards (read-only, ambient ADC).

## Getting to the feature

Route: `/flex-chart-sandbox`. Entry point: open the app → **Flex Chart
Sandbox** nav link. Surface: the page loads in **Signals** mode by
default — the histogram fills the chart region and the filter bar sits
above it (Sector / Industry / Cap tier / Universe / Signal type /
Overlay).

## Automated evidence (executed this session)

- `npx jest signal-histogram --coverage=false` — **115/115 green** (9 axis-contract + 5 cascade F2 + 1 hue-stability F3 + 3 richest-dim F4 + 1 unclassified-dedupe F5 + 2 sector-ETF F6 + 3 ETF-universe F9 + 1 log-axis F8; plus the S4 toolbar-removal spec updates)
- `npx tsc -p tsconfig.app.json --noEmit` — clean on all touched paths
- `npx jest --coverage=false` (full suite) — **25,046/25,047**; sole failure is foreign `option-chart-dom.spec.ts` hook-timeout flake (options session's in-flight work — 14/14 green isolated)

## Scenarios

### S1 — Unfiltered axis spans every trading day (merged view)

- **Confirms:** AC1, AC3 — the calendar domain itself.
- **Starting state:** `/flex-chart-sandbox`, Signals mode, all filters cleared.
- **Steps:**
  1. Look at the x-axis with no filters — the initial view anchors at the newest ~90 trading days (through **2026-12-16**).
  2. Drag the scrollbar (bottom) left toward 2019 — the axis walks back through every trading day, not just days with bars.
  3. Pick a sparse region (early 2019–2020 has few signals) and confirm empty day slots are visible between bar clusters.
  4. Check a known holiday gap — e.g. around **2025-07-04** (Independence Day, Friday) or **2025-12-25** — no axis slot exists for the holiday or the surrounding weekend days.
- **Expected:**
  - Zero-signal days occupy real axis slots (visible as gaps between bar columns, not missing positions).
  - **No** weekend or holiday dates appear — the axis is the SPY trading calendar, not a date walk.
  - The last axis date is **2026-12-16** (the artifact's newest signal date); no 12-17/12-18 slots (calendar is bounded by the signal range).
- **Result:** ☑ PASS — user-verified 2026-12-26

### S2 — Filtered view retains every trading day (the reported bug)

- **Confirms:** AC1, AC2 — the exact QA-finding scenario.
- **Starting state:** Signals mode, all filters cleared.
- **Steps:**
  1. Set **Sector = REAL ESTATE** and **Signal type = Trend Rider V2** (the user's original reproduction).
  2. Observe the axis.
  3. Scroll left through the range.
- **Expected:**
  - The axis still spans the full trading-day range (2019-08-19 → 2026-12-16) — days with no matching signals render as empty slots; only bar heights differ.
  - No date is removed from the axis by the filter — compare a sparse stretch before/after clearing the filter: identical axis slots.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S3 — Empty filter result keeps the axis mounted

- **Confirms:** AC5 — the empty-result edge renders the axis with the message.
- **Steps:**
  1. Set **Sector = UTILITIES** and **Cap tier = unclassified** — guaranteed zero rows (an `unclassified`-tier symbol is attr-missing, hence `unclassified` on *every* dimension — it can never sit under a concrete sector). The cap-tier dropdown doesn't cascade, so the combo is always buildable.
  - *Note: the original `Sector ∩ Industry` empty-combo is no longer reachable by design — finding F2's cascade keeps cross-sector industries out of the dropdown; S6 verifies.*
- **Expected:**
  - The chart still renders with the full trading-day axis and zeroed columns.
  - The **"No signals match the current filters."** message floats over the chart area (not replacing it — the axis is visible behind/around it).
  - Controls stay live; clearing one filter restores bars.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S4 — Zoom/scrollbar + overlay alignment intact

- **Confirms:** AC4 — no regression in the viewport machinery.
- **Steps:**
  1. Unfiltered view — the default zoom window shows the **newest ~90 trading days** with the scrollbar thumb at the right edge.
  2. Drag the horizontal scrollbar left/right — the window pans. Drag-select a region on the chart → selection-zooms in; mouse-wheel over the chart zooms.
  3. While zoomed, drag the scrollbar — the SPY overlay line and the bar columns stay glued to their dates (spot-check a big signal day against the SPY close dip/peak).
  4. Click a bar → drill-down panel lists that date's contributing symbols.
- **Expected:**
  - **No zoom toolbar** — it was removed in-gate (F1: the EJ2 Zoom toggle armed once then died; the scrollbar + selection-drag + wheel carry navigation).
  - Zoom/pan behave identically to pre-change minus the toolbar.
  - The SPY overlay line is **continuous** across the axis (previously it gapped on non-signal days — improvement to eyeball).
  - Drill-down still resolves the clicked date's symbol lists.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S5 — Stacked (member) view keeps zero-fill

- **Confirms:** AC1/AC2 under the stacked-series path (segments).
- **Steps:**
  1. Set **Sector = TECHNOLOGY + HEALTHCARE** (two members → stacked columns).
  2. Scroll a sparse region — verify zero days still occupy slots between stacked bars.
  3. Clear back to no filters.
  4. **Color stability (F3):** re-pick **Sector = HEALTHCARE alone** → its hue must be the *same* as in the two-sector stack; add another sector → HEALTHCARE's hue still doesn't move. Each member's long+short stacks share one hue; direction reads from above/below zero.
- **Expected:**
  - Stacked view also spans all trading days; zero days hold their slots; stack composition unchanged on signal days.
  - Member hues are **name-stable** — a sector keeps its color no matter what else is picked, and the legend swatches stay distinguishable.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S6 — Sector→industry cascade (in-gate finding F2)

- **Confirms:** the in-gate cascade fix — the industry dropdown only
  offers industries reachable under the current sector selection, and
  a sector change prunes hidden industry picks.
- **Steps:**
  1. Set **Sector = TECHNOLOGY** → open the **Industry** dropdown: it lists only TECHNOLOGY industries (e.g. Software/Semis families — no Banks, no Pharma, no `unclassified`).
  2. First pick **Industry = Software & Banks** *before* any sector, then set **Sector = TECHNOLOGY** → the Banks chip is removed from the Industry selection automatically (it can't match anything); Software stays.
  3. Set **Sector = unclassified** → Industry shows only `unclassified`.
  4. Clear Sector → the full industry list returns.
  5. **Stacked breakdown (F4):** set **Sector = TECHNOLOGY** then pick **two+ industries** under it (e.g. Software + Semis) → the columns re-stack **by industry** — each picked industry gets its own color, not one TECHNOLOGY-colored column.
  6. **No duplicate options (F5):** open each of the four dropdowns → `unclassified` appears **exactly once** and its checkbox toggles normally (the artifact now stores `unclassified` as a literal attr value; the appended option must dedupe against it).
  7. **ETF is a Universe, not a sector (F9):** the **Sector** dropdown has no `ETF` option; sector funds sit under their real sector (e.g. Sector=TECHNOLOGY now includes XLK signals). **Industry** has no `Exchange Traded Fund`; the **Universe** dropdown carries `ETF` — picking it shows all funds (SPY, QQQ, XLE, …). Broad-market funds read `unclassified` sector.
- **Expected:**
  - Cross-sector industry options are never offered; a pruned industry's filter no longer applies (bucket counts change to the surviving picks).
  - The "guaranteed-empty" combo from S3 (UTILITIES ∩ Banks) can no longer be built through the dropdown — set UTILITIES first and Banks isn't listed; set Banks first and UTILITIES prunes it.
  - The stack groups by whichever picked dimension has **the most members** — 1 sector + 2 industries stacks industries; 2 sectors + 2 industries keeps sectors (equal counts → sector priority).
- **Result:** ☑ PASS — user-verified 2026-12-26

### S7 — Sector pick swaps the overlay to its sector ETF (in-gate feature F6)

- **Confirms:** F6 — a single mapped sector pick drives the overlay symbol.
- **Steps:**
  1. Start unfiltered → overlay shows **SPY**.
  2. Set **Sector = TECHNOLOGY** → the overlay switches to **XLK** (overlay line + the overlay picker's selected value both update).
  3. Add **HEALTHCARE** (two sectors) → overlay falls back to **SPY**; back down to one sector → its ETF again.
  4. Set **Sector = REAL ESTATE** (no tracked SPDR — XLRE isn't a baseline) or **unclassified** → overlay is **SPY**.
  5. With TECHNOLOGY picked, manually set the overlay picker to QQQ, then change only the **Industry** filter → the manual QQQ survives (the auto-swap only fires on sector changes).
  6. **Log-scaled overlay axis (F8):** the right-side overlay axis is **logarithmic** — equal vertical distances = equal % moves (eyeball: the gap between $100→$200 spans the same height as $200→$400). The left signals axis stays linear.
- **Expected:**
  - Single mapped sector → its SPDR; anything else → SPY.
  - The auto-swap never fights a manual overlay pick on non-sector changes.
- **Result:** ☑ PASS — user-verified 2026-12-26

## Manual UI/UX refinement pass

- Zero-signal day slots read as intentional gaps — not visual noise or a rendering bug (spacing between bar clusters is even, no half-width categories).
- The empty-result overlay ("No signals match…") is legible over the chart and doesn't block zoom/scroll interaction (pointer-events pass through).
- With ~1,800 categories the initial 90-day window and scrollbar pan stay smooth — no jank when dragging across the full range.
- SPY overlay's continuous line is legible against the bars (no distracting interpolation artifacts at range edges).
- Axis labels don't collide at the default zoom; date tooltips/crosshair labels land on the right day.
- **Result:** ☑ PASS — user-verified 2026-12-26

## Findings

- **F1 — zoom toolbar "Zoom" toggle disarms on interaction** (user, 2026-12-23/24): the toolbar Zoom button arms once, then ZoomIn/ZoomOut go dead and re-clicking Zoom doesn't re-arm. **Resolved by removal**: the toolbar is gone (`showToolbar: false`) — selection-drag zoom, mouse-wheel zoom, pan, and the horizontal scrollbar remain; S4 updated. BUG #2083 closed (moot — surface removed).
- **F2 — industry dropdown offers cross-sector industries** (user, 2026-12-23): with sectors selected, the Industry list still showed every industry, letting users build guaranteed-empty cross-sector combinations. **Fixed in-gate**: the industry options cascade off selected sectors (attr-table `sector→industry` union; `unclassified` only when its sector is picked), and a sector change prunes now-unreachable industry picks so a hidden selection can't keep filtering. Specs ×5 (105/105 green); live check = S6.
- **F3 — stacked member colors unstable** (user, 2026-12-23): stacked members were assigned hues by sorted *pick position*, so the same sector changed color whenever the selection changed (misread at first as "utilities and healthcare have the same color"). **Fixed in-gate**: hues are now **hash-assigned by member name** (djb2 → 24-hue palette) — `UTILITIES` is always the same color across picks and sessions; collisions bump forward deterministically. Spec pins member-hue stability (106/106 green); live check folded into S5 step 4.
- **F4 — sector+industry stacks render a single color** (user, 2026-12-24): with Sector={TECH} + industries picked, the fixed stack priority (sectors first) produced a one-member stack — every industry column in the sector's color. **Fixed in-gate**: `stacking` now picks the dimension with the **most selected members** (ties keep the old priority order) — 1 sector + 2 industries stacks by industry; same rule gives a 2-tier pick under 1 sector the tier breakdown. Specs ×3 (109/109 green); live check folded into S6 step 5.
- **F5 — duplicate `unclassified` dropdown options** (user, 2026-12-24): sector, industry, and cap-tier dropdowns listed `unclassified` twice; the second copy dead-clicked onto the first. Cause: the committed artifact stores `unclassified` as a literal attr value, and the option list appended `UNCLASSIFIED` unconditionally. **Fixed in-gate**: the append dedupes (`withUnclassified`); spec asserts exactly-once per dimension (112/112 green); live check folded into S6 step 6.
- **F6 — sector pick → auto sector-ETF overlay** (user feature request, 2026-12-24): **implemented in-gate** — a single mapped sector pick swaps the overlay to its Select Sector SPDR (`TECHNOLOGY→XLK`, `HEALTHCARE→XLV`, `FINANCIAL SERVICES→XLF`, `ENERGY→XLE`, `INDUSTRIALS→XLI`, `BASIC MATERIALS→XLB`, `CONSUMER CYCLICAL→XLY`, `CONSUMER DEFENSIVE→XLP`, `COMMUNICATION SERVICES→XLC`, `UTILITIES→XLU`). Multi-sector, cleared, or unmapped picks (`ETF`, `unclassified`, `REAL ESTATE` — XLRE isn't a tracked baseline) fall back to SPY, reusing the cached calendar bars. Manual overlay picks survive non-sector filter changes. Specs ×2; live check folded into S7.
- **F7 — why do `unclassified` signals exist?** (user question, 2026-12-24): **expected, not a bug** — the generator writes `unclassified` when a symbol's `st-symbols` doc lacks sector/industry/tier. Currently ~6 symbols (mostly ETFs: KMEM, SKHY, BOXX, NVS, RY, BOX) → 11 of 75,051 rows. It's an upstream data gap in `st-symbols`, not a histogram pipeline defect.
- **F8 — overlay axis is linear, not log** (user, 2026-12-24): **fixed via manual log transform** — the overlay series binds `log10(close)` on a plain Double axis; `axisLabelRender`/`sharedTooltipRender` invert to real prices. Syncfusion's native `Logarithmic` valueType can't be used — it snaps extents to powers of 10 and ignores the imperative window min/max (and its missing service broke the render outright) — the same reason flex-chart hand-rolls its log strategy (`LogarithmicScaleStrategy`). Left signals axis stays linear. Specs pin log-space viewport math + transformed dataSource.
- **F9 — `ETF` isn't a sector** (user, 2026-12-24): **fixed in-gate, deeper than first pass** — the generator's `joinSymbolAttrs` now remaps st-symbols' `sector: 'ETF'` via `ETF_SECTOR_OVERRIDES` (shared contract): the 20 sector-tracking funds carry the sector they actually track (XLK→TECHNOLOGY, XBI/XPH→HEALTHCARE, XME→BASIC MATERIALS, IYE/URA→ENERGY, the 10 SPDRs → their sectors); the 18 broad/index/commodity/crypto/country funds (SPY, QQQ, IWM, VOO, GLD, SLV, IBIT, EWY, …) land in `unclassified`. Industry keeps st-symbols' `Exchange Traded Fund` marker — it's hidden from the industry dropdown and drives the virtual `ETF` **Universe** tag (`effectiveLists` keys on industry now, so the tag survives the sector remap). Committed artifact patched with the same map (8671 ETF-signal rows re-sector'd — no regen needed). Specs ×2 shared + ×1 store + ×1 generator (116/116 green); live checks folded into S6 step 7 + S7.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — every trading day on the axis (merged + filtered) | S1 (merged), S2 (filtered), S5 (stacked) |
| AC2 — filtering changes heights only, never removes dates | S2, S5 |
| AC3 — non-trading days stay off | S1 (holiday/weekend spot-checks) |
| AC4 — zoom/scrollbar unchanged; index alignment holds | S4 |
| AC5 — specs cover zero-fill + empty-result edge | Automated evidence; S3 live check |
| F2 — industry options cascade off sector pick; pruning | S6 |
| F3 — member hues stable by name | S5 step 4 |
| F4 — stack dim = richest picked dimension | S6 step 5 |
| F5 — `unclassified` option appears once per dropdown | S6 step 6 |
| F6 — single sector pick → sector-ETF overlay | S7 |
| F8 — overlay axis log-scaled (left axis stays linear) | S7 step 6 |
| F9 — ETF under Universe, not sector/industry | S6 step 7 |

## Regression / smoke

- [x] Drill-down panel on bar click (S4)
- [x] Filter selects still compose (S2, S3)
- [x] Overlay picker: SPY default; switching to a sector ETF still works (S4 adjacent)
- [x] Generated-at stamp + loading/error states unchanged (S1 adjacent)

## Verdict

☑ **PASS** — all live scenarios S1–S7 + refinement pass user-verified
2026-12-26 (verified in rounds across the QA session; in-gate findings
F1–F9 each re-confirmed by the user post-fix). Spec-level: all
automated scenarios PASS (116/116 histogram specs green, tsc clean).

## Results log

| Date | Who | Result | Notes |
|---|---|---|---|
| 2026-12-22 | devin (automated) | PASS | 100/100 histogram specs post-review-fix; tsc clean; full suite 25,046/25,047 (foreign flake only) |
| 2026-12-23 | devin (in-gate) | FINDINGS ×2 | F1 zoom toolbar → BUG #2083 (non-blocking); F2 industry cascade fixed in-gate (+5 specs, 105/105); S3 empty-combo rewritten (cascade makes cross-sector industries unreachable); S6 added |
| 2026-12-23 | devin (in-gate) | F3 FIXED | member hues now name-hashed (stable across picks, 24-hue palette + collision bump); +1 spec, 106/106 |
| 2026-12-24 | devin (in-gate) | F4 FIXED | stack dim = most-selected-members (ties → old priority); sector{TECH}+industry{SW,SE} now stacks by industry; +3 specs, 109/109 |
| 2026-12-24 | devin (in-gate) | F1 RESOLVED + F5 FIXED + F6 IMPLEMENTED | zoom toolbar removed (`showToolbar:false` — BUG #2083 moot/closed); unclassified options deduped; single-sector pick → SPDR overlay (+3 specs, 112/112); F7 answered (unclassified = missing st-symbols attrs, upstream data gap) |
| 2026-12-24 | devin (in-gate) | F8 + F9 FIXED | overlay axis → manual log10 transform (native `Logarithmic` ignores min/max + missing service broke render); ETF-industry → virtual `ETF` Universe tag; +3 specs, 115/115 |
| 2026-12-24 | devin (in-gate) | F9 DEEPENED | `ETF_SECTOR_OVERRIDES` in generator + patched artifact: 20 sector funds → real sectors (XLK→TECHNOLOGY …), 18 broad funds → `unclassified`; tag re-keyed on industry `Exchange Traded Fund`; +1 generator spec, 116/116 |
| 2026-12-26 | user + devin | PASS | all live scenarios + refinement pass verified across QA rounds; F1–F9 in-gate fixes each re-confirmed post-fix; verdict PASS — gate closes, ship #2058 |
