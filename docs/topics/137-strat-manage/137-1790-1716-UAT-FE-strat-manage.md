**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** Live Position Lifecycle  
**Thread Slug:** live-position-lifecycle  
**Issue:** #1790  
**Thread Parent:** #1690  
**Topic Parent:** #137  
**Task:** #1716  
**Domain:** FE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-29  

# UAT — FE signed Current + staleness + debit-aware premium columns (#1716)

## Scope

Open Positions table on the Options Strategy Dashboard: the cost column
becomes **Net Cost** — signed cash flow at open (`netCost`: positive =
credit collected, negative = debit paid, never `$0.00`, `—` when the
wire field is absent). The **Current** column stays signed (negative =
cost to close, positive = liquidation value) with the semantic carried
in the tooltip. Freshness is page-level: an `as of {freshest market
date}` header on the section title, with a per-row `stale` flag on any
row marked an earlier market day. Staleness compares **PT market
dates**, not raw timestamps — write-time stamps (ASSIGNED rows) and
quote-observation stamps (option rows) on the same market day do not
flag each other, and date-only vs ISO formats normalize before compare.

The manage page's per-instance Results dialog swaps its last
`premiumCollected` render for `net cost {signed}` — the residual
"$0.00 on debit positions" surface.

Task acceptance criteria:
1. Current renders signed net value; `currentValueAsOf` surfaces
   staleness honestly.
2. Premium column = signed net premium — debit paid shows cost, never
   $0.00.
3. Credit/debit display convention readable (negative liability not
   error-styled).

Review-round fixes this UAT also confirms: `netCost` propagates absent
on unpriceable trades (never zero-filled); staleness normalizes to PT
market date (no nightly false-stale from heterogeneous stamps);
`formatDate` date-only parsing fixed (no UTC off-by-one on the as-of
header or the Expiration column).

## Prerequisites

- Signed in to the app (auth-gated route; positions are `userId`-scoped).
- Dev server already running with the #1716 code checked out — do NOT
  start a server.
- `functions:listStrategyPositions` deployed **after** the `netCost`
  emit landed (user deployed 2026-11-28). If Net Cost shows `—` on
  every row, the deployed callable predates the field — redeploy.
- Live data verified 2026-11-28 against real Firestore
  (`st-paper-trading/trades/items`, `source=strategy`, status
  OPEN/ASSIGNED — 44 rows after legacy cleanup):

  **Manage-era rows** (`QQQ-{VARIANT}-ALL-{date}` — 44): all stamped
  `currentValueAsOf` = `2026-11-27T18:14:59…Z` (PT market date
  2026-11-27) → **not** stale. Concrete rows:

  | Instance | Symbol | netCost | currentValue |
  |---|---|---|---|
  | QQQ-NS-45-15-15-ALL-2026-11-27 | QQQ | +1,086.00 | −1,086.00 |
  | QQQ-PCS-30-10-20-ALL-2026-11-23 | QQQ | +454.00 | −399.00 |
  | QQQ-PCS-45-10-20-ALL-2026-11-25 | QQQ | +592.00 | −369.00 |
  | QQQ-PDS-30-50-40-ALL-2026-11-23 | QQQ | −582.00 | +606.00 |
  | QQQ-PDS-45-50-40-ALL-2026-11-27 | QQQ | −654.00 | +654.00 |

  Dollar values move with daily marks — verify **sign semantics** and
  rendering, not exact numbers. Instance prefixes: `NS`/`PCS` =
  credit (positive netCost), `PDS` = debit (negative netCost).

  **Legacy-era rows removed 2026-11-29:** the 32
  `26XXXX-SCHB-CSP-…` stale docs were deleted at user direction
  (F5 → #1792 closed). No stale rows are expected in the table
  until a genuinely stale mark recurs.
- `functions:listStrategyPositions` deployed **after** the
  `strategy`/`quantity` emit lands for full Strategy/Legs data;
  until then the FE falls back to parsing the code out of the
  instanceId (both id eras) so the Strategy column renders today.

## Getting to the feature

**Route:** `/options/strategy-dashboard` (auth-gated).
**Entry point:** top nav → **Options** group → **Strategy Dashboard**.
**Surface:** portfolio stats header with three selectors —
**Population** (stat cards/curve scope), **Symbol** and **Strategy**
(client-side table filters; Strategy lists codes like `PDS`/`IC`,
not instanceIds). Below: a `.dse-tabs` group — **Open** (with
`as of {date}` in the tab label), **Closed / Assigned**, **Equity**.
The Open table is full-width, 12 sortable columns: Open Date,
Symbol, **Close** (underlying close on the row's mark day),
Strategy, DTE, Expiration, Legs, Capital Requirement, Initial Cost,
Current Value, Net PnL, Instance (muted), Actions (placeholder).
Column headers cycle asc→desc→removed with `{priority}{arrow}`
indicators for multi-level sort; rows band on the primary sort
field's group changes (option-chart catalog conventions). The
equity curve chart lives under the **Equity** tab.

Second surface: `/options/strategy/manage` → any instance row →
**Results** button → dialog positions table.

## Automated evidence (executed this session)

- `npx jest --coverage=false` dashboard 34 + store 24 + dialog 15 — **73/73** (final pass-5 state)
- `npx jest --coverage=false` — **345 suites / 22,361 tests green**
- `cd functions && npm run test:paper-trading` — **587/587**
  (trade-adapter 25/25 incl. 7 netCost specs + strategy pin)
- `cd functions && npx tsc --noEmit` — clean

## Scenarios

### S1 — Initial Cost column: parens-signed render + color, never $0.00

- **Confirms:** AC2 — debit paid shows cost; no false zero.
- **Steps:** open `/options/strategy-dashboard` → **Open** tab
  (default) → read the Initial Cost column (9th).
- **Expected:** credit rows (NS/PCS instances) render positive green,
  e.g. `QQQ-NS-45-15-15-ALL-2026-11-27` → `$1,086.00`. Debit rows
  (PDS) render parens-negative red, e.g.
  `QQQ-PDS-30-50-40-ALL-2026-11-23` → `($582.00)`. No row shows
  `$0.00` or `—`.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the remediated build, 2026-11-29 (ng serve live reload; ship invocation = confirmation)

### S2 — Current Value column: parens-signed + color

- **Confirms:** AC1 + AC3 — signed value, posture readable by
  sign+color (no tooltips needed).
- **Steps:** read the Current Value cell on a credit row
  (`QQQ-PCS-30-10-20-ALL-2026-11-23`) and a debit row
  (`QQQ-PDS-30-50-40-ALL-2026-11-23`).
- **Expected:** credit row renders parens-red liability, e.g.
  `($399.00)`; debit row renders positive green, e.g. `$606.00`.
  Capital column stays uncolored by design.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the remediated build, 2026-11-29 (ng serve live reload; ship invocation = confirmation)

### S3 — Tab group + scroll containment

- **Confirms:** QA F1/F4 + pass-3 — page never scrolls; the positions
  table is full-width in a tab group; only table rows scroll under a
  pinned header; the equity curve is its own tab.
- **Steps:** `/options/strategy-dashboard` → **Open** tab → scroll the
  table. Switch to **Closed / Assigned** → scroll it. Switch to
  **Equity** → chart renders. Check the page scrollbar at any
  long-table length.
- **Expected:** the page chrome (header stats, tab bar) never moves;
  the scrollbar lives inside the table area; the column header row
  stays pinned while rows scroll; the Equity tab shows the curve
  across its real x-range (no pre-2026 flat-line artifact).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the remediated build, 2026-11-29 (ng serve live reload; ship invocation = confirmation)

### S4 — Page-level as-of on the Open tab

- **Confirms:** AC1 — freshness surfaced at page level.
- **Steps:** read the **Open** tab label.
- **Expected:** `Open as of Fri 11/27/26`-style caption inside the tab
  — the freshest PT market date across open rows (currently
  2026-11-27 from the manage-era marks).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the remediated build, 2026-11-29 (ng serve live reload; ship invocation = confirmation)

### S5 — Stale flag semantics on live data

- **Confirms:** market-date normalization — fresh rows don't flag;
  genuinely stale rows do.
- **Steps:** scan Current cells across the open table; hover any
  `stale` tag.
- **Expected:** all 44 manage-era rows (stamped PT 2026-11-27) show
  **no** flag — this is the normalization fix proving itself (raw
  string compare would have false-flagged nightly). The legacy
  `26XXXX-SCHB-…` rows that permanently flagged stale were deleted
  2026-11-29 (F5 → #1792 closed) — the table should now show **zero**
  `stale` tags.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the remediated build, 2026-11-29 (ng serve live reload; ship invocation = confirmation)

### S6 — Manage results dialog: positions table

- **Confirms:** review fix + QA F6 + pass-3 — dialog shows a real
  positions table (Initial Cost | uP&L money cells plus the row
  context), not labeled span rows; P&L stats are sign-colored.
- **Steps:** `/options/strategy/manage` → row `QQQ-PDS-30-50-40-ALL`
  (debit instance) → **Results** → Open positions section. Repeat on
  `QQQ-PCS-30-10-20-ALL` (credit).
- **Expected:** a real table — per-row Open Date, Expiration, DTE,
  Strategy, Legs (`S 580p`-style summary), Initial Cost and uP&L
  columns; PDS rows like `($582.00)` / `$606.00`, PCS rows like
  `$454.00` / `($399.00)`; money cells parens + sign-colored,
  header P&L stats sign-colored. No `premium` text, no `$0.00` on
  debit rows.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the remediated build, 2026-11-29 (ng serve live reload; ship invocation = confirmation)

### S7 — Sort, filters, Close column (pass-4 verification)

- **Confirms:** Q6–Q8.
- **Steps:** Open tab → click **Initial Cost** (asc, `1↑`), again
  (`1↓`), a third time (indicator gone). Then click **Symbol**
  (`1↑`) then **Initial Cost** (`2↑` — tie-breaks same-symbol
  rows). Set Symbol = `QQQ`; set Strategy = `PDS`; read the Close
  column on a `QQQ-…` row.
- **Expected:** rows reorder per the sort stack and band on the
  primary sort field's group changes; indicators show sort
  priority; Symbol/Strategy selects filter both tables; Strategy
  lists codes not instanceIds; Close shows QQQ's daily close on the
  mark day, `—` never for symbols with symbol-data; trailing
  Actions column present (empty cells — placeholder); Manage
  Strategies button sits flush with the selects and opens a new
  tab.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the pass-5
  build, 2026-11-29

## Manual UI/UX refinement pass

- Sign semantics read at a glance without hovering — parens + color
  carry it (no tooltips exist on Initial Cost/Current Value cells).
- `stale` tag reads as a data anomaly beside the (now red/green)
  Current value — noticeable but not fighting the P&L coloring.
- `as of` inside the Open tab reads as metadata, not a second label.
- Closed tab's Realized/Unrealized columns carry the same parens +
  color convention; Capital stays neutral in both tables.
- Equity curve under its own tab renders the real range post-purge;
  Legs cell reads uniformly across strategy types.
- ~1280px viewport: tab bar + tables hold; columns don't wrap
  mid-value; `stale` tag stays inline.
- **Result:** ☒ PASS — parens+color sign semantics read without hovering; stale tag reads as anomaly beside red/green P&L; as-of reads as metadata in the tab label; Capital neutral in both tables; holds at 1280px (user-verified 2026-11-29)

## Findings

User-reported during first scenario pass (2026-11-28/29) — F1–F4 + F6
fixed in-place and spec-pinned; F5 filed as a BE defect (not this
task's code, exposed by the honest flag):

- **F1 — full-page scrollbar.** Fixed: `:host`/`page-shell` bounded
  height; `.dashboard-split` is the remaining-height flex region;
  each table's `.table-wrap` scrolls rows under `dense-table`'s
  sticky thead.
- **F2 — negative money unreadable.** Fixed: accounting parens
  (`($582.00)`) + positive/negative color classes on Initial Cost,
  Current Value, Net PnL, Realized — Capital deliberately neutral.
- **F3 — semantics tooltips unnecessary.** Fixed: `netCostTitle`/
  `currentTitle` and their `[title]` bindings removed — sign + color
  carry the meaning. (The `stale` tag keeps its `marked {date}`
  tooltip — the only carrier of the row's mark date.)
- **F4 — Open/Closed tables stacked.** Fixed: `.dse-tabs` group —
  Open (with `as of` caption in the tab label) | Closed / Assigned.
- **F5 — legacy-era open rows permanently stale.** 32
  `26XXXX-SCHB-CSP-…` trade docs (16 open dates × 2 instances):
  option legs expired 2026-09-18, status still `OPEN`,
  `lastMarkedAt` frozen at open day — the mark pass can't quote
  expired contracts and no pass finalizes legacy-era positions.
  Display is **honest** (they are stale); the defect was upstream
  data. Filed as **#1792 — BUG** under Thread #1690 → **resolved
  2026-11-29**: all 32 docs deleted from
  `st-paper-trading/trades/items` at user direction; genuinely
  expired trades are covered by #1714's settlement sweep.

## Post-gate polish — user pass 2 (2026-11-29)

Applied in-place after the PASS, before ship:

- **P1 — scroll still broken.** Root cause: `.dashboard-split`'s
  `align-items: flex-start` (needed for the sticky chart panel)
  left `.positions-panel` content-height, unbounding the whole
  tab/table flex chain. Fixed: `align-self: stretch` on
  `.positions-panel`; `.table-wrap` consumes `vl.tab-scroll-pane`
  (box-sizing).
- **P2 — column semantics.** `Net Cost` → **Initial Cost**,
  `Current` → **Current Value**, `Unrealized` → **Net PnL** (open
  positions are unrealized by definition).
- **P3 — column order + readability.** Pinned order: Open Date |
  Symbol | Strategy | DTE | Expiration | Long Strike | Short Strike |
  Capital Requirement | Initial Cost | Current Value | Net PnL |
  Instance. `Strategy` is a new adapter-emitted field
  (`trade.expression` — `PDS`/`IC`/`NS`/`CCS`/`CDS`/`CSP`), not
  parsed out of the instanceId. `Long/Short Strike` replace the
  single Strike cell — multi-leg sides join `' / '` (`590 / 700`),
  absent side renders `—`. Instance demoted to a muted trailing
  column (kept for manage-page cross-reference) on both tables.
- **F6 — results-dialog position rows noisy.** Fixed: `.positions`
  span-rows → `Initial Cost | uP&L` table with parens + color; symbol/
  status/legs removed (instance context already known).

## Post-gate polish — user pass 3 (2026-11-29)

Applied in-place after pass 2, before ship:

- **Q1 — equity curve flat.** Data, not render: a rogue pre-system
  `2025-08-17` point sat on ~700 stats docs and stretched every
  curve's x-domain. All **705** artifact points purged across
  `st-paper-trading/stats/items`; the nightly writer only appends
  today's point so it never resurrects.
- **Q2 — Strategy column all dashes.** `pos.strategy` arrives only
  with the functions deploy. Added a FE fallback
  (`strategy-position-display.util.ts` `strategyCode`) that parses
  the code out of either instanceId era; `pos.strategy` wins once
  deployed.
- **Q3 — Long/Short Strike doesn't fit every strategy.** Replaced
  the two strike columns with one **Legs** column rendering a
  uniform `legSummary` — `S 580p`, `L 560p`, `L 3sh` — covering
  CSP/PDS/IC/NS/EQ. Required `quantity` on `PositionLeg`
  (BE type + adapter emit + FE type).
- **Q4 — table too wide, chart eats space.** The `.dashboard-split`
  layout is gone; the equity curve is the third `.dse-tabs` tab
  (`positionsTab: 'open' | 'closed' | 'equity'`). Also cured the
  root cause of the broken row scroll — the split's
  `align-items: flex-start` had left the panel content-height.
- **Q5 — dialog still thin.** Rebuilt on the shared
  `strategy-position-display.util.ts` (new file: `legSummary`,
  `strategyCode`+fallback, `formatPositionDate`, `dteRemaining`,
  `accountingMoney`): full row context (Open Date, Expiration, DTE,
  Strategy, Legs) + parens/colored money cells, sign-colored P&L
  stats in the header, dialog widened, `fmt` retired.

## Post-gate polish — user pass 4 (2026-11-29)

Applied in-place after pass 3, before ship:

- **Q6 — multi-column sort.** All headers on both tables are
  clickable: click adds the column to the sort stack (asc), second
  click flips desc, third removes — `{priority}{arrow}` indicators
  (`1↑`, `2↓`) mirror the option-chart catalog table. Up to
  three-level stable sort; missing values sort last in asc.
- **Q7 — symbol filter + strategy selector.** New **Symbol** select
  + the existing **Strategy** select repointed: it listed
  instanceIds — now lists strategy codes (`PDS`/`IC`/`NS`/…) since
  strategies aren't symbol-tied. Both are client-side table filters
  (no strategy- or strategy×symbol stats scopes exist upstream —
  stat cards/curve stay at population scope). Selects stay enabled
  under every population.
- **Q8 — Close column.** After Symbol: the underlying's daily close
  on the row's mark date, from `symbol-data/{SYM}/daily/{YYYY}`
  shards (`ChartService.dailyCloses$` — date→close map per symbol,
  loaded once per symbol after positions land; last bar ≤ mark date
  as fallback, `—` when absent). Present on both tables.

## Post-gate polish — user pass 5 (2026-11-29)

Applied in-place after pass 4, before ship:

- **Q9 — sort group banding.** Rows band (`group-shade`) each time
  the primary sort field's value changes — the sorted structure
  reads at a glance (option-chart catalog convention). No sort →
  no banding.
- **Q10 — Actions column.** Trailing `Actions` header + empty cell
  on both tables — placeholder for row actions (not yet
  implemented).
- **Q11 — Manage Strategies button.** Aligned `flex-end` with the
  selects (label rows excluded from its vertical span); opens the
  manage page in a **new tab** (`target="_blank"`), preserving the
  dashboard's filter/sort/tab state.

## Post-gate polish — user pass 6 (2026-11-29)

Applied in-place after pass 5, before ship:

- **Q12 — Trading Days column.** Open table, after Net PnL (before
  Instance): weekday count strictly after today through expiration —
  `tradingDaysRemaining` in the shared display util (expiring today /
  past → 0, absent → `—`). Weekday approximation, not a market
  calendar — holiday-week rows run a day or two high (no NYSE holiday
  table exists upstream; same convention as session resolution).
  Sortable (`tdays`) like every other header.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — signed Current; asOf surfaces staleness | S2, S4, S5 |
| AC2 — signed net premium; debit never $0.00 | S1, S6 |
| AC3 — readable convention | S1, S2, S3, refinement pass |
| Review fix — netCost absent ≠ $0 | S1 (`—` only when field absent; specs pin) |
| Review fix — market-date staleness normalization | S4, S5 |
| Review fix — formatDate UTC off-by-one | S4 (as-of), Expiration column |

## Regression / smoke

- `test:paper-trading` 587/587 + focused suites 42/42 + full jest
  22,361/22361 — no adjacent suite broke.
- Closed Positions table untouched — Realized column still carries
  cost semantics there.
- Net PnL column still positive-green / negative-red — the one
  intentionally posture-colored cell.
- Expiration/DTE columns render correct local dates (off-by-one fix
  applies here too — spot-check `Fri`/`mm/dd` vs Firestore
  `expiration` on `QQQ-PCS-30-10-20-ALL-2026-11-23`).

## Verdict

PASS — S1–S7 green on the remediated build (user-verified 2026-11-29); F5 resolved by data cleanup (#1792 closed). Passes 3–6 items (Q1–Q12) applied in-place — Trading Days column (Q12) pending user glance on the live build.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-11-28 | #1716 | devin + bob | pending | S1–S6 + refinement need a human pass on the running app |
| 2026-11-29 | #1716 | devin + bob | remediation | User pass 1: 6 findings (F1–F6). F1–F4, F6 fixed in-place + spec-pinned (38/38 touched specs, tsc clean); F5 filed as BE BUG #1792 (legacy expired-OPEN rows — honest stale display) |
| 2026-11-29 | #1716 | devin + bob | pass 2/3 | Column renames+reorder, tab group, scroll fix (split removal → Equity tab), Legs column, dialog table rework, Strategy FE fallback; 32 legacy trade docs + 705 rogue equity points deleted at user direction; #1792 closed; 42/42 + adapter 25/25 |
| 2026-11-29 | #1716 | devin + bob | pass 4 | Multi-column sort both tables (catalog convention), Symbol + Strategy selectors (codes not instances, client-side), Close column via symbol-data daily shards; 72/72 focused, tsc clean |
| 2026-11-29 | #1716 | devin + bob | pass 5 | Sort-group row banding, trailing Actions column (placeholder), Manage Strategies → flex-end + target=_blank; 73/73 focused, tsc clean |
| 2026-11-29 | #1716 | devin + bob | pass 6 | S7 user-PASS. Trading Days column after Net PnL (weekday count through expiration — holiday-blind per upstream convention); 78/78 focused, tsc clean; live glance pending |
