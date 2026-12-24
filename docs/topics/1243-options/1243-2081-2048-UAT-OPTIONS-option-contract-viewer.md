**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2081  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2048  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-24  

# UAT — FE-4: picker minted-leg render arm + status/closeDate badges (#2048)

## Scope

**Where this lives:** the **Option Chart** page
(`/options/chart?symbol=QQQ`). Its left drawer has a **Lists…** button
that opens a chooser, which since #2046 lists **strategy instances** —
the paper/OSM ledger's strategy runs (e.g. `QQQ-IC-30-10-20-20-10-ALL`,
a QQQ iron condor with ~22 positions). Picking one opens the
**contract-list picker** dialog: a table where each row is a *position*
from the ledger and each leg row inside it is a **minted leg** — built
from the ledger's own fields (contractID, type, side, strike, expiry,
open/close dates, quantity, premium), *not* from a pick-day quote
snapshot the way legacy pick-doc rows are.

**What this task added (#2048):** until now minted leg rows rendered
barely — contractId, side badge, strike, expiry, and `—` in the 9
price/greeks cells, with nothing identifying the position's lifecycle.
This task fills the real derivable data in:

- **Badges on every minted leg:** `CALL`/`PUT` type badge (PUT
  accented), `×N` quantity, `@{price}` ledger fill.
- **Row-level lifecycle on the first leg** (and the legless "no leg
  data" fallback): a **status chip** (Open, Closed, Expired Worthless,
  Covered Call Open, Assigned Holding Shares), a neutral `· {date}`
  close trail when the position has a leg close, and `net ±$` — the
  position's signed dollar cash flow at open.
- **Two derived snapshot cells:** `Und. Close` joins the chart's loaded
  underlying bars on entryDate; `DTE` = days entry→expiry.
- **`Capital` column** (appended last): `Position.capitalRequired` —
  the margin/collateral a position reserves (e.g. CSP strike
  collateral). Position-level: renders on the first leg row only,
  blank below like entry/dow; `—` on pick-doc rows.
- **Left `—` on purpose:** Δ, IV, mark, bid, ask, vol, OI — the ledger
  carries no option-day quotes; joining them is follow-up task #2089.

**Under test here:** the minted-arm render above, its honesty rules
(absent data stays `—`, never fabricated), and that legacy pick-doc
rows (reachable only via the `?list=` deep link) render unchanged —
zero badge leakage.

## Prerequisites

- Dev server already running on `http://localhost:4200` against prod
  Firestore; authenticated session.
- **Verified prod data (from #2046/#2047 QA):** instance
  `QQQ-IC-30-10-20-20-10-ALL` (QQQ iron condor, ~22 positions, mixed
  open/closed statuses) reachable via the chooser.
- Pick-doc regression target reachable only via deep link (chooser lists
  instances only): `/options/chart?symbol=QQQ&list=QQQ-PCS-45-10-20-ALL`.

## Getting to the feature

- **Route:** `/options/chart?symbol=QQQ`.
- **Entry point:** left drawer → **Lists…** → pick
  `QQQ-IC-30-10-20-20-10-ALL` in the chooser.
- **Surface:** the contract-list **picker** dialog, position rows table —
  minted leg rows in the left checkbox/date column + the wide contract
  cell carrying the badges.

## Automated evidence

```powershell
npx jest --coverage=false
# review re-run: 373 suites / 25,091 tests — all green

npx jest contract-list-picker strategy-position.adapter contract-list-chooser --coverage=false
# 3 suites / 72 tests — all green (#2048 specs incl. PUT accent,
#   qty-badge, status chip, close-date, empty-legs fallback,
#   bars-join + DTE, @premium, net ±$, Capital column,
#   chooser loading spinner)

npx ng build --configuration development
# clean — strictTemplates happy
```

## Scenarios

### S1 — Minted leg rows render the compact field set

**Feature:** each minted leg cell shows `type-badge` (CALL or PUT in
caps; PUT carries the accent style), `BTO`/`STO` side badge, contractId,
`×N` when the ledger carries a quantity, `@{price}` when it carries a
premium (entry fill), then strike + expiration in their cells. Snapshot
cells: **Und. Close joins the chart's loaded underlying bars**, **DTE
derives `expiry − entryDate`** — the remaining 7 (Δ, IV, mark, bid,
ask, vol, OI) render `—` (no pick-day option snapshot on the ledger;
join filed as follow-up task per F1).

**Steps:**
1. `/options/chart?symbol=QQQ` → **Lists…** → `QQQ-IC-30-10-20-20-10-ALL`.
2. Read any position's leg rows in the table.

**Expected:** CALL/PUT badge before BTO/STO; PUT legs visually accented;
`×N` present when the ledger has a quantity, absent otherwise; `@price`
on legs with a ledger premium; **Und. Close = the real QQQ close on the
row's entryDate** (cross-check a couple against the chart's underlying
candles); **DTE = days entry→expiry**; **Capital column carries
`Position.capitalRequired`** on the first leg (blank on legs 2+);
strike/expiration real values; Δ/IV/mark/bid/ask/vol/OI `—`; no
`repeat-badge`.

**Result:** PASS (user, 2026-12-24 — re-verified post-F1; Capital added per F4)

### S2 — Status chip on every position's first leg

**Feature:** the first leg of each position carries a status chip
labeled per `OPTIONS_POSITION_STATUS_LABELS`; Open renders muted
(`status-open`), terminal statuses render as filled chips.

**Steps:**
1. Same picker dialog.
2. Scan the status chips across position groups (first leg of each
   `N legs` group, or the single leg of a 1-leg position).

**Expected:** every position shows exactly one chip on its first leg —
e.g. `Open` (muted) for live positions, `Closed` / `Expired Worthless`
etc. for resolved ones; no chip duplicated on subsequent legs of the
same position.

**Result:** PASS (user, 2026-12-24)

### S3 — Close date trails resolved positions

**Feature:** `· {YYYY-MM-DD}` follows the chip when the position has a
leg closeDate — neutral wording that stays honest for partially-closed
statuses (`Covered Call Open`, `Assigned Holding Shares`).

**Steps:**
1. `QQQ-IC-30-10-20-20-10-ALL` is all-OPEN (verified by prod probe —
   23/23 OPEN). Instead pick `260819-QQQM-CSP-020-30-D` (16/16 CLOSED)
   or `QQQ-CDS-30-40-30-ALL` (1 EXPIRED + 22 OPEN) in the chooser.
2. Read the chip + text after it on resolved rows.

**Expected:** every CLOSED row shows `Closed` + `· {date}` (the
position's latest leg closeDate); on the mixed instance the single
expired row shows `Expired Worthless` + `· {date}` while its OPEN
neighbors show `Open` alone.

**Result:** PASS (user, 2026-12-24) — chips + date trail verified live.
While re-checking, the user observed an `Open` chip on an IC whose legs
expired 2026-12-18 — faithful render of the ledger (the trade doc is
still `OPEN`); routed to BUG **#2096**, not a display defect.

### S4 — Empty-legs fallback row carries the lifecycle too (conditional)

**Feature:** a position with no leg data renders `position has no leg
data` — the status chip and `· {date}` appear there as well.

**Steps:**
1. Scan the table for a `position has no leg data` row.
2. If none exists in this instance: mark **not-observable** — the
   behavior is spec-pinned (`empty-legs fallback` spec asserting chip +
   date on the fallback row).

**Expected:** the fallback row shows chip + `· {date}` exactly like a
first leg row.

**Result:** PASS (user, 2026-12-24)

### S5 — Pick-doc regression: zero badge leakage — **DROPPED**

**Result:** N/A (2026-12-24) — the legacy `?list=` pick-doc path is
deprecated and needs no support per user direction. The spec-level
no-leak guard (`pick-doc rows render no status/type/qty badges`)
stays green while the code path exists; no live verification owed.

### S6 — Multi-leg group cohesion

**Feature:** on an iron condor (4 legs), the chip/date/`N legs` badge
cluster on the first leg only; legs 2–4 stay clean.

**Steps:**
1. Back on `QQQ-IC-30-10-20-20-10-ALL`; expand visual scan of a 4-leg
   position group.

**Expected:** first leg row: type-badge + side-badge + contractId + (qty)
+ (@premium) + `4 legs` + status chip + (date) + (`net ±$`) + `Capital`
in the last column — the net premium is the position's signed dollar
cash flow at open (+ credit, − debit); legs 2–4: type-badge +
side-badge + contractId + (qty) + blank Capital — no repeated
lifecycle chrome.

**Result:** PASS (user, 2026-12-24)

## Manual UI/UX refinement pass

- [x] Badge stack on the first leg of a closed 4-leg position reads
      without crowding (type + side + qty + legs + chip + date — the
      densest case); check at the dialog's default width.
- [x] `Open` chip reads as muted/passive vs the filled terminal chips.
- [x] PUT accent is distinguishable from CALL at a glance.
- [x] `· {date}` separator reads as a date trail, not a stray token.

## Findings

- **F1 — derivable cells rendered `—`** (user, 2026-12-23): DTE is pure
  calendar math (expiry − entryDate) and Und. Close is joinable from the
  chart's already-loaded `underlyingBars`; the ledger leg also carries
  `premium` (entry fill). **Fixed in-gate** — all three populate with
  real data; the `@` prefix marks premium as fill, not snapshot mark.
  The 7 option-snapshot cells (Δ/IV/mark/bid/ask/vol/OI) genuinely need
  a per-contract quote join → **follow-up task #2089** (child of
  Blueprint #2043, `4_BACKLOG`, FEATURE/NOT STARTED on the board).
  Specs: join + DTE + premium-badge + no-leak coverage (51/51 picker
  green, `ng build` clean).
- **F2 — net premium never surfaced** (user, 2026-12-23): the row showed
  per-leg `@{premium}` but not the position's actual net premium.
  **Fixed in-gate** — `ContractListPositionRow.netCost` mints
  `Position.netCost` (signed dollars at open: + credit / − debit,
  mark×qty×100 semantics per `signedEntryPremium`); renders `net ±$` on
  the first leg and the empty-legs fallback. Also clarified for the
  record: `@price` (ledger fill) vs the empty Mark column (pick-day
  option quote) are different data sources — the quote needs the #2089
  join. Specs: adapter mint + signed render + no-leak (53/53 picker,
  119/119 touched suites).
- **F3 — chooser flashes "No strategy instances found" during load**
  (user, 2026-12-24): `toSignal(initialValue: [])` made the
  pre-emission seed indistinguishable from an empty result, so the
  empty state painted for one fetch cycle. **Fixed in-gate** — dropped
  the seed so pre-emission reads `undefined` → `loading` computed;
  spinner (`dse-spinner`, house convention) shows until the first
  emission, then rows or the real empty state. Spec: Subject-gated
  load → spinner first, empty message only after an empty emission.
- **F4 — no collateral visibility** (user, 2026-12-24): CSPs and credit
  spreads carry `Position.capitalRequired` but the table never showed
  it. **Fixed in-gate** — new last `Capital` column mints
  `row.capitalRequired`; position-level so it renders on the first leg
  row only (blank below — the entry/dow precedent); `—` on pick-doc
  rows and legless rows that lack it. Specs: header set, minted num
  array, first-leg/blank/`—` render, adapter mint (72/72 across the
  three touched suites).
- **F5 — expired IC still chips `Open`** (user, 2026-12-24): the first
  IC's legs expired 2026-12-18 but the ledger trade remains
  `PaperTradeStatus.OPEN` — the chip renders `p.status` verbatim, so
  this is ledger state, not a display defect. Settlement writes
  `EXPIRED` via `applyOutcomeToTrade`, which evidently has not run for
  this instance post-expiry. **Routed** → BUG **#2096** (child of
  Blueprint #2043, `4_BACKLOG`, MAINT/NOT STARTED) — investigate the
  settlement trigger (schedule vs strategy run vs mark-pass dependency).
- **S5 dropped** (user, 2026-12-24): legacy `?list=` pick-doc rows are
  deprecated — no live regression verification owed; the spec-level
  no-leak guard remains while the code path exists.

## Traceability

| AC (task #2048) | Scenario |
|---|---|
| Minted legs render compact cells — contractId, CALL/PUT, BTO/STO, strike, expiration, qty; 9 `—` cells | S1, S6 |
| Position rows show status chip + closeDate when closed | S2, S3, S4 |
| Pick-doc rows render identically (no regression) | S5 — dropped (legacy path deprecated); spec-level guard retained |
| Minted render specs green | Automated evidence |

## Regression / smoke

- [x] Pick-doc lists unchanged — S5 dropped per user direction (legacy
      `?list=` path deprecated); spec-level no-leak guard still green
- [x] Timeline/provenance from #2047 unaffected (Chunks tab still
      renders on the row-derived window — user session ran S1–S6 in
      the same dialog with no timeline regression reported)
- [x] Touched suites green — 72/72 (picker + adapter + chooser);
      `ng build` clean after F3/F4

## Verdict

**PASS** — S1, S2, S3, S4, S6 + refinement pass user-confirmed
2026-12-24; S5 dropped (deprecated path). Three findings fixed in-gate
(F1–F4); one ledger anomaly routed to BUG #2096. QA issue #2081 →
RESOLVED.

## Results log

| Date | Executor | Result | Notes |
|---|---|---|---|
| 2026-12-23 | agent | Doc created | Automated evidence recorded; live scenarios pending |
| 2026-12-24 | user + agent | PASS | S1–S4/S6 + refinement pass user-confirmed; S5 dropped (deprecated pick-doc path); F1–F4 fixed in-gate (72/72 suites, build clean); F5 routed → BUG #2096 |
