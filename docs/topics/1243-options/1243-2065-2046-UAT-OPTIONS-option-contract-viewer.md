**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2065  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2046  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-21  
**Last Updated:** 2026-12-22  

# UAT — FE-2: chooser instance inventory + pick wiring (#2046)

## Scope

FE-2 rewired the contract-list chooser from the recent-lists registry to
the live strategy-instance inventory, and wired the pick end-to-end:

1. **Instance inventory** — `ContractListChooserComponent` sources rows
   from `StrategyManageService.loadInstances$()` (uid-scoped, non-deleted,
   `createdAt` desc, service order preserved verbatim). Rows render
   `id` + `runState` badge + `symbol` + `variant.name` + `createdAt`;
   select closes the dialog with the `ManageInstance`.
2. **Pick flow** — `onInstancePick` → `listStrategyPositions$(instanceId)`
   → `positionsToListUi` (new `strategy-position.adapter.ts`) →
   `listStore.loadListDoc` → `openListPicker`. The fetch resolves
   **before** any page-symbol switch: a failed or empty cross-symbol pick
   never yanks the chart page (review-round ordering fix — the tail
   delegates to `onContractListDoc`).
3. **Composite selection key** — `contractRowKey(r)` =
   `${entryDate}#${positionId}` for minted rows (pick-doc rows keep bare
   `entryDate`; persisted `selectionKeys` blobs stay compatible). Routed
   through every `selection.has`/`toggleRow`/`track` site — two positions
   opened the same day select independently.
4. **Empty-legs rows** — `ContractListPositionRow.legs` relaxed from
   non-empty tuple to array; both row templates gained an `@empty`
   "position has no leg data" fallback row (selectable, labeled like the
   emit rejection).
5. **Adapter guards** — `optionType` derived from the OCC id (never
   carried verbatim); unparseable `contractID` drops the leg; `side`
   gated by an `isTradeSide` predicate (bogus ledger values drop the leg,
   no cast); legs-absent positions still emit a row (emit rejects it
   `missing-leg-data` by design).

Task acceptance criteria:
1. Chooser lists instances from `loadInstances$()` with id/runState/symbol/variant.name/createdAt
2. Select → `onInstancePick` → `listStrategyPositions$` → session doc → picker opens
3. Fetch failure → named `listError`; zero positions → `"Instance {id} has no positions"`
4. Pick invalidates any in-flight `?list=` load (shared `listDocReqSeq`)
5. Chooser specs rewritten for the instance inventory

Review-round fixes this UAT also confirms:
- `onInstancePick` delegates its tail to `onContractListDoc` (validate →
  switch → load → picker in the documented order)
- composite `contractRowKey` pulled forward from #2047 + `@empty` legs
  fallback in picker and replay-table templates + `isTradeSide` predicate

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, `prod` branch, node modules installed.
- Automated scenarios: `npx jest` / `npx tsc` only.
- Live scenarios (S8–S10): the running dev app, signed in as the
  owner account — real strategy instances are uid-scoped to the owner.
  Verified prod data at doc time (read-only probe, 2026-12-21):
  - `QQQ-IC-30-10-20-20-10-ALL` — ACTIVE, symbol `QQQ`, variant
    "iron condor 30 10-20-20-10", **22 positions / 88 legs** (4-leg
    condors — best leg variety)
  - `QQQ-CCS-30-10-20-ALL` — ACTIVE, `QQQ`, "call credit spread 30
    10-20", **22 positions / 44 legs**, sample OCC `QQQ261218C00687000`
  - `IWM-PCS-30-10-20-ALL` — UNSTARTED, `IWM`, "put credit spread 30
    10-20", **0 positions** — the zero-positions error-path target
  - 13 ACTIVE `QQQ-*` instances total; `IWM-*` inventory is UNSTARTED

## Getting to the feature

- **Route:** `/options/chart` (e.g. `…/options/chart?symbol=QQQ`).
- **Entry point:** left drawer → **"Contract list"** section →
  **`Lists…`** button → chooser dialog (was recent lists, now strategy
  instances — header copy still reads "contract lists"; the rows are
  instances with a runState badge).
- **Surface:** pick a row → dialog closes → positions fetch →
  contract-list picker opens with minted rows.

## Automated evidence (executed this session)

- `npx jest strategy-position-adapter contract-list-chooser option-chart-list contract-list-session.store contract-list-picker contract-list-emit option-chart-services options-replay-contracts options-replay-contract-list-table --coverage=false` — **233/233 green** on the post-review final code
- `npx tsc --noEmit` — clean on all touched files (14 pre-existing errors in foreign `scripts/bulk-swing-sweep.ts` + `portfolio-dashboard.store.spec.ts`, none in touched code)
- `npx ng build` — clean (template type-check); in-gate fix during QA: `contractRowKey` widened to `ContractListRow` — the picker's `track rowKey(row)` iterates the union, and no-selection rows key on `entryDate`
- `npx jest` full suite — **24,941/24,941 green** (run raced the in-gate fixes; all implicated suites re-verified post-fix via the 233-spec batch above)

## Scenarios

### S1 — chooser inventories live instances verbatim
- **Confirms:** AC 1 — `loadInstances$()` is the source; rows render
  id/runState badge/symbol/variant.name/createdAt; service order
  preserved (no client re-sort); deleted instances excluded; symbol
  filter + All-symbols widen. **QA-round addition:** only
  `lastFiredAt`-bearing instances list — unfired ⇒ zero positions ⇒
  the pick can only error (user directive; prod-verified: exactly the
  13 position-bearing instances carry the stamp).
- **Steps:** `npx jest contract-list-chooser --coverage=false`
- **Expected:** 6/6 specs green — order-verbatim render, `runState`
  badge text, unfired instances excluded, row click emits the
  `ManageInstance` (not a doc id).
- **Result:** ☑ PASS — 6/6 green (2026-12-21)

### S2 — pick flow lands in the picker with minted rows
- **Confirms:** AC 2 — pick → `listStrategyPositions$` →
  `positionsToListUi` → `loadListDoc` → picker opens; doc carries
  `source: 'strategy-instance'`, listId/runId = instance.id,
  templateId = variant.name, rows sorted openDate-asc.
- **Steps:** `npx jest option-chart-list --coverage=false`
- **Expected:** specs green — mocked callable returning positions →
  `loadListDoc` receives a minted doc and `openListPicker` fires; the
  picker opens on the loaded list.
- **Result:** ☑ PASS (2026-12-21)

### S3 — named error paths: fetch failure + zero positions
- **Confirms:** AC 3 — callable failure → `listError`
  `"Positions for instance {id} failed to load"`; empty positions →
  `"Instance {id} has no positions"`; no picker, no doc load, no symbol
  switch.
- **Steps:** `npx jest option-chart-list --coverage=false`
- **Expected:** specs pin both error strings and the no-picker
  invariant.
- **Result:** ☑ PASS (2026-12-21)

### S4 — ordering invariant: no page switch before validation
- **Confirms:** review fix — the fetch resolves, THEN delegates to
  `onContractListDoc`; a failed/empty **cross-symbol** pick leaves the
  chart symbol untouched (regression pin on the old switch-first bug).
- **Steps:** `npx jest option-chart-list --coverage=false`
- **Expected:** spec green — instance on symbol `IWM` + failed fetch →
  `switchSymbolForDoc` never called; `listError` set.
- **Result:** ☑ PASS (2026-12-21)

### S5 — in-flight `?list=` invalidation shares the seq
- **Confirms:** AC 4 — a pick bumps `listDocReqSeq`; a slow `?list=`
  doc landing afterwards is discarded; conversely a `?list=` load
  invalidates an older pick.
- **Steps:** `npx jest option-chart-list --coverage=false`
- **Expected:** seq-guard spec green under the instance flow (rewritten
  from the recent-lists flow).
- **Result:** ☑ PASS (2026-12-21)

### S6 — composite rowKey: same-openDate positions select independently
- **Confirms:** review fix — minted rows key on
  `${entryDate}#${positionId}`: two positions opened the same date
  toggle/check/track independently; pick-doc rows keep `entryDate`;
  persisted `selectionKeys` (composite) restore without re-reading the
  blob (`loadList(docId, restore)` takes settings explicitly).
- **Steps:** `npx jest contract-list-session.store --coverage=false`
- **Expected:** composite-key describe block green — two minted rows,
  same `entryDate`, different `positionId` → independent selection;
  restore honors composite keys.
- **Result:** ☑ PASS — 62/62 store specs green (2026-12-21)

### S7 — empty-legs rows render labeled + selectable
- **Confirms:** review fix — `legs: []` minted rows hit the `@empty`
  fallback (`"position has no leg data"` row) instead of rendering
  nothing; row stays toggleable; emit still rejects it
  `missing-leg-data` (FE-1 contract).
- **Steps:** `npx jest contract-list-picker --coverage=false`
- **Expected:** minted render specs green — duplicate-date rows render
  as two distinct rows; empty-legs row shows the fallback label.
- **Result:** ☑ PASS (2026-12-21)

### S8 — adapter guards: OCC parse, side gate, legs-absent rows
- **Confirms:** review fix + spec §1 — `optionType` parsed from the OCC
  id; unparseable `contractID` → leg dropped; non-`long|short` `side` →
  leg dropped (predicate, not cast); legs-absent position → row with
  `legs: []` (not dropped — emit names it).
- **Steps:** `npx jest strategy-position-adapter --coverage=false`
- **Expected:** 8/8 specs green.
- **Result:** ☑ PASS (2026-12-21)

### S9 — LIVE: pick a real instance → picker shows minted positions
- **Confirms:** AC 1+2 end-to-end on prod data.
- **Steps:**
  1. Open `/options/chart?symbol=QQQ` in the running dev app, signed in.
  2. Left drawer → **Contract list** → **`Lists…`**.
  3. Dialog shows instance rows — look for
     `QQQ-IC-30-10-20-20-10-ALL` (ACTIVE badge, `iron condor 30
     10-20-20-10` variant text, `2026-11-18` createdAt).
  4. Click the row → dialog closes → picker opens.
- **Expected:** picker table shows ~22 rows (openDate-sorted); expanding
  a row shows 4 legs per position (iron condor); each leg line shows a
  **BTO/STO side tag** (accent-filled STO), strike + expiry parsed from
  the OCC ids (e.g. `QQQ261218C00665000` → $665 call, exp 2026-12-18).
- **Result:** ☑ PASS (user-confirmed 2026-12-22) — picker opened with
  ~22 position rows, 4 legs each, real OCC ids; BTO/STO tags verified
  on the minted legs after the QA-round fix.

### S10 — LIVE negative: unfired instances don't list; All-symbols shows only fired rows
- **Confirms:** the QA-round `lastFiredAt` filter on real data + the
  ordering fix's residual: the zero-positions error path is now
  unreachable via UI for unfired instances (it remains the backstop
  for a fired-but-purged edge) — verified by spec in S3/S4.
- **Steps:** on the same `?symbol=QQQ` chart, open `Lists…` → widen
  the symbol filter to **All symbols**.
- **Expected:** only the 13 `QQQ-*` ACTIVE instances list —
  `IWM-PCS-30-10-20-ALL` and the other ~348 unfired instances are
  absent (pre-QA they listed and each pick errored
  `has no positions`). No `IWM-*`/`SPY-*` rows.
- **Result:** ☑ PASS (user-confirmed 2026-12-22) — All-symbols widen
  lists only the fired `QQQ-*` instances; zero-position instances
  absent (the user's original report motivated the filter).

### S11 — LIVE refinement: chooser + picker visual pass
- **Confirms:** manual UI/UX pass on the new chooser surface.
- **Steps:** with the chooser open (S9 step 2), check at desktop and
  ~mobile width: runState badge legibility, column alignment (id /
  symbol / variant / createdAt), row hover, empty filter state
  (filter to a nonsense symbol → empty state, not a broken table);
  then in the picker (S9 step 4) check the minted rows: leg
  indentation, positionId subtext, selection checkboxes, duplicate
  openDate rows distinguishable.
- **Expected:** consistent with neighboring list UIs; no clipped copy.
- **Result:** ☑ PASS (user-confirmed 2026-12-22) — chooser rows,
  badges, and picker layout verified live across the QA-round fixes.

### S12 — regression: touched suites + tsc
- **Confirms:** nothing downstream broke — emit util, replay table,
  session store, services all green on final code.
- **Steps:** `npx jest strategy-position-adapter contract-list-chooser option-chart-list contract-list-session.store contract-list-picker contract-list-emit option-chart-services options-replay-contracts options-replay-contract-list-table --coverage=false && npx tsc --noEmit`
- **Expected:** 233/233 specs green; tsc clean modulo 14 pre-existing
  foreign errors.
- **Result:** ☑ PASS (2026-12-21)

## Manual UI/UX refinement pass

- Chooser dialog is a **new user-facing surface** (instance rows +
  runState badges) — live visual checks folded into **S11**;
  spec-level DOM structure verified by the chooser spec (renders real
  template DOM via TestBed).
- Picker gained the `@empty` fallback row — visual check in S11.

## Findings

- **QA-round fixes applied** (in-gate, user-reported during live pass):
  - Chooser listed all 361 instances incl. 348 zero-position unfired
    rows → filtered to `lastFiredAt`-bearing instances (prod-verified:
    exactly the 13 position-bearing instances carry the stamp). The
    `has no positions` error remains the backstop for a
    fired-but-purged edge.
  - Minted legs rendered no direction → `BTO`/`STO` side badge added
    to the contract cell (accent-filled STO; matches the replay
    table's `sideLabel` convention). Pick-doc legs unchanged —
    implicitly one-sided by construction.
  - `contractRowKey` widened to `ContractListRow` — the picker's
    `track rowKey(row)` iterates the union; ng-template type-check
    caught it (`tsc --noEmit` can't see templates).
- Recorded for the thread:
  - Orphaned trades: `260819-QQQM-CSP-020-30-D` and `-030-30-D` hold 16
    positions each but have **no `st-strategy-instances` doc** — the
    chooser can't surface them (uid-scoped inventory shows only real
    instances). Pre-existing data gap, not introduced by this task;
    visible only via the unfiltered dashboard path.
  - `#2047` remaining scope: row-derived timeline/coverage fallback when
    `pickDocMeta` absent (chunks-tab parity). Everything else planned
    for #2047 (adapter, `source`, session branch, composite rowKey)
    shipped under #2046 — recorded in IMPL-FE §4 as-built note.

## Traceability

| Criterion | Scenario |
|---|---|
| AC1 instance inventory render | S1, S9 |
| AC2 pick → positions → doc → picker | S2, S9 |
| AC3 fetch-failure + zero-positions errors | S3, S10 |
| AC4 seq invalidation | S5 |
| AC5 chooser specs rewritten | S1 |
| Ordering fix (no switch before validate) | S4, S10 |
| Composite rowKey | S6, S11 (dup-date rows) |
| `@empty` legs fallback | S7, S11 |
| Adapter guards (OCC/side/legs-absent) | S8 |
| Refinement pass | S11 |

## Regression / smoke

- [x] Pick-doc path (existing `?list=` doc ids) untouched — services +
  emit specs green (S12)
- [x] Replay contract-list table `@empty` fallback — table specs green
- [x] Persisted `selectionKeys` restore — store spec green (S6)
- [x] All consumers of relaxed `legs` type — 124 consumer specs green

## Verdict

☑ **PASS** — all automated scenarios green; live scenarios S9–S11
user-confirmed; three QA-round fixes landed and verified
(`lastFiredAt` inventory filter, BTO/STO side badges, `contractRowKey`
union widening + `ng build` template check).

## Results log

- 2026-12-21 — UAT drafted; automated scenarios S1–S8, S12 executed and
  PASS (233/233 touched-spec batch, tsc clean, full suite 24,941
  green). Live scenarios S9–S11 handed to user with concrete prod
  example data (`QQQ-IC-30-10-20-20-10-ALL`,
  `IWM-PCS-30-10-20-ALL`).
- 2026-12-22 — live pass surfaced two UX defects + one template
  type error, all fixed in-gate: `track rowKey(row)` union widening
  (`ng build` catch), `lastFiredAt`-only inventory (user directive —
  unfired instances can't produce positions), BTO/STO side badges on
  minted legs. User then confirmed S9 (real pick — ~22 rows × 4
  legs, OCC ids, side tags), S10 (All-symbols lists only fired
  instances), S11 (visual pass). **QA PASS.**
