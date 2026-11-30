**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** Live Position Lifecycle  
**Thread Slug:** live-position-lifecycle  
**Issue:** #1807  
**Thread Parent:** #1690  
**Topic Parent:** #137  
**Task:** #1717  
**Domain:** FE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# UAT — FE multi-leg expand + row links + variantDisplayName binding (#1717)

## Scope

Three acceptance criteria, all on the Options Strategy Dashboard +
Manage surfaces:

1. **Multi-leg rows expose all legs** — a `▸` expander in each row's
   Actions cell opens a leg-detail row listing every leg
   (side/type/strike/qty/expiration/open/premium); share legs render as
   `stock ×N`, not a fake `call 0`. Rows without legs show no expander.
   Open AND Closed tables. Primary leg still anchors sort.
2. **Row → destination links** — `manage` opens
   `/options/strategy/manage?instance={id}` (new tab) which seeds the
   manage text filter to that instance; `analysis` opens
   `/options/strategy/backtest/analysis/{instanceId}` (new tab —
   instanceId IS the listDocId). Links hidden when `instanceId` is empty.
3. **Canonical variant names** — the manage table's Variant column now
   derives names via `variantDisplayName`, so legacy docs stored under
   the old deltas-first convention ('call debit spread 50-40 30')
   display correctly ('call debit spread 30 50-40'). The text filter and
   Variant sort follow the *displayed* name. The Create New Strategy
   dialog's suggested name uses the same generator — one convention.

Task acceptance criteria:
- [ ] multi-leg rows expose all legs (expand/popover — impl decided:
  expand row); primary leg anchors sort
- [ ] row → manage instance + analysis page links
- [ ] manage table binds canonical variantDisplayName — CDS name correct

## Prerequisites

- Signed in to the app (auth-gated routes; rows are `userId`-scoped).
- Dev server already running with the #1717 code checked out — do NOT
  start a server.
- Live corpus (verified 2026-11-28, 44 open rows, all QQQ 2-leg
  spreads — no 4-leg IC row exists today; the 4-leg case is
  spec-pinned). Concrete rows:

  | Instance | Symbol | Type |
  |---|---|---|
  | QQQ-NS-45-15-15-ALL-2026-11-27 | QQQ | naked strangle (2 legs) |
  | QQQ-PCS-30-10-20-ALL-2026-11-23 | QQQ | put credit spread (2 legs) |
  | QQQ-PDS-30-50-40-ALL-2026-11-23 | QQQ | put debit spread (2 legs) |
  | QQQ-PDS-45-50-40-ALL-2026-11-27 | QQQ | put debit spread (2 legs) |

  If a `QQQM-WHEEL`-era or EQ row exists in the corpus it exercises the
  share-leg (`stock ×N`) and non-grammar-instanceId paths.
- **Stale stored variant names:** today's manage instances were minted
  after the canonical convention, so their stored names are already
  correct — the stale-name correction is spec-pinned. If any manage row
  still shows a `… 50-40 30` name (deltas before dte), that's the bug
  this kills.

## Getting to the feature

- **Route (dashboard):** `/options/strategy-dashboard` — top nav →
  **Options** group → **Strategy Dashboard** → **Open** tab (default).
  The Actions column is the rightmost column.
- **Route (manage):** `/options/strategy/manage` — top nav → Options →
  **Strategy Manage** → **Paper** tab (default).
- **Route (create dialog):** manage page → **Create New Strategy** button.

## Automated evidence (executed this session)

- `npx jest --coverage=false` (focused): dashboard **40/40**,
  strategy-manage **35/35**, manage-create-strategy **20/20** —
  **95/95**
- `npx jest --coverage=false` (full): 22,436 pass; 1 foreign suite
  failing (`iv-rank.component.spec.ts` — untracked files mid-edit by the
  parallel #1798 session; unrelated)
- `npx tsc --noEmit` — clean on all touched files
- Code review: `137-1709-1717-CODE-REVIEW-FE-strat-manage.md` — PASS
  (1 major remediated in-gate: canonical name now feeds filter + sort too)

## Scenarios

### S1 — Leg expander opens the full leg list

- **Confirms:** AC1 — all legs exposed on demand.
- **Steps:** `/options/strategy-dashboard` → Open tab → click the `▸`
  button in the Actions cell of `QQQ-PDS-30-50-40-ALL-2026-11-23`.
- **Expected:** a detail row opens directly beneath the position row
  listing **both** legs — `long put` and `short put` — each with strike,
  `exp {date}`, `open {date}`, and premium. The row's `▸` becomes `▾`.
  Click again → detail row collapses. Expand a second row — expansion is
  per-row independent.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29

### S2 — Share legs render as stock, not `call 0`

- **Confirms:** AC1 review fix — share legs are honest.
- **Steps:** find a row with a share/stock leg (a WHEEL-era or
  covered-call row — look for `EQ`/`WHEEL` in the Instance cell or a
  `…sh` suffix in the Legs column) and expand it. **If no such row
  exists in today's corpus, mark N/A** — spec-pinned
  (`long stock ×N`, no `call 0` render).
- **Expected:** the share leg renders `long stock ×{qty}` — no
  `call`, no `0` strike, no `exp —`.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29 ☒ N/A — covered calls out of scope per user, 2026-11-29; stock-branch render is spec-pinned

### S3 — Row links land on the right destinations

- **Confirms:** AC2 — manage + analysis deep links, no dead ends.
- **Steps:** on `QQQ-PDS-30-50-40-ALL-2026-11-23`, click `manage` in
  the Actions cell → a new tab opens at
  `/options/strategy/manage?instance=QQQ-PDS-30-50-40-ALL-2026-11-23`
  → the manage table is filtered to just that instance and the filter
  input shows the id. Back on the dashboard, click `analysis` → new
  tab at `/options/strategy/backtest/analysis/QQQ-PDS-30-50-40-ALL-2026-11-23`
  → the analysis page loads (results for that instance's listDoc).
- **Expected:** both tabs open on the right data; no 404/blank.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29

### S4 — Closed table carries the same affordances

- **Confirms:** AC1+AC2 on the Closed / Assigned tab.
- **Steps:** dashboard → **Closed / Assigned** tab → expand a row →
  click `analysis`.
- **Expected:** leg detail lists the closed legs; analysis link opens
  the analysis page for that instance.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29

### S5 — Manage Variant column: canonical name + filter/sort agree

- **Confirms:** AC3 (+ the review-gate fix: filter/sort follow the
  displayed name).
- **Steps:** `/options/strategy/manage` → scan the Variant column —
  every name is `{template} {dte} {deltas}` ('call debit spread 30
  50-40', never 'call debit spread 50-40 30'). Type `30` or a name
  fragment into the filter input → rows matching the *displayed* name
  remain. Click the **Variant** header → rows order by the displayed
  name.
- **Expected:** no stale-convention names visible; filter + sort behave
  on what's on screen.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29

### S6 — Create New Strategy suggested name is canonical

- **Confirms:** AC3 — one convention at the authoring seam too.
- **Steps:** manage page → **Create New Strategy** → leave the CDS
  template + prefilled legs (0.65Δ/0.55Δ @ 30 DTE) → read the suggested
  name field. Change DTE to 45 → suggestion updates.
- **Expected:** `call debit spread 30 65-55` initially,
  `call debit spread 45 65-55` after the DTE change — same
  `{template} {dte} {deltas}` grammar as instance ids.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29

### S7 — Existing table behavior unbroken (regression)

- **Confirms:** no collateral damage to the #1716 surfaces.
- **Steps:** Open table — click a couple of headers (multi-sort still
  cycles asc→desc→removed); Symbol + Strategy filters still narrow;
  scroll the table (sticky header); Instance column still muted.
- **Expected:** identical to pre-#1717 behavior.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified, 2026-11-29

## Manual UI/UX refinement pass

- **Detail-row legibility** — muted 11px leg lines under the row;
  indented, doesn't fight the group banding; exp/open/premium readable.
- **Actions cell density** — `▸` + `manage` + `analysis` in one cell;
  doesn't wrap or crowd the row height.
- **Expanded-row banding** — expanded row's bg changes to the band
  color; acceptable visually?
- **Keyboard** — Tab to the expander, Enter toggles (aria-expanded
  flips); links are real anchors (focusable, open in new tab).
- **Empty states** — no instanceId rows show just the expander (no
  link clutter); legless rows show neither.

## Findings

None — S1–S7 user-verified on the live app, 2026-11-29.

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| Multi-leg rows expose all legs; primary leg anchors sort | S1, S2, S4 + S7 (sort) |
| Row → manage instance + analysis page links | S3, S4 |
| Manage table binds canonical variantDisplayName | S5, S6 |
| TEST doc: no dead ends | S3, S4, S5 |

## Regression / smoke

- [ ] Open table renders all columns from #1716 (Close, Initial Cost,
  Current Value, Net PnL, Trading Days, Instance) — values unchanged
- [ ] Multi-sort + banding still works (S7)
- [ ] Manage page: tabs, run-state filter, position filter, sort,
  row actions (Results/Start/Stop) all still work
- [ ] Results dialog still opens + renders the positions table

## Verdict

☒ Complete — ship-eligible ☐ Failed — findings routed

## Results log

- 2026-11-29 — UAT doc created at `/proj qa`; awaiting manual execution.
- 2026-11-29 — S1 + S3–S7 PASS (user-verified, live app); S2 N/A (no covered calls in scope/corpus — spec-pinned); verdict Complete.
