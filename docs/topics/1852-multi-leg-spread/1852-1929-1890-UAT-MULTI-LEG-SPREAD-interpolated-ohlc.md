**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1929  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1890  
**Domain:** MULTI-LEG-SPREAD  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# UAT — Task #1890: FE contract-list emit widening + picker send path + load-service widening

## Scope

The contract-list send path consumes v2 position rows end-to-end. `rowsToMixedEntries` maps selected rows by leg count — 1 option leg → `PlottedContractEntry`; ≥2 option legs → `PlottedSpreadEntry` (leg-set signature key, unioned `markerDates`, `{openDate} {templateId}` label); stock-leg and non-classifiable sets → named `rejected` entries (`stock-legs`, `unsupported-spread`). One entries channel: `sendSelectedEntries()` → `onSend(RowsToEntriesResult)` → `emitEntriesToChart` with carried rejections. The picker renders per-leg sub-rows + an `N legs` badge; the textarea rewrite drops spread rows (accepted v1 gap); `loadPlotted` skips spread entries until #1891's batch fetch (blueprint-sanctioned). `OptionsContractListUi` is v2-only; v1 docs narrow through `v1RowsToPositionRows`.

Known deferrals (in-scope, not findings): spread entries accepted-but-not-fetched (#1891); Lines-tab textarea drops spread rows (v1 gap); `date,{label}` spread preview lines don't re-parse if pasted back (self-correcting `invalid-contract` notice).

## Prerequisites

- Dev server already running at `http://localhost:4200` (ng serve). Do not start a new server.
- Repo checkout on `prod`; `ADC` credentials for the automated script (read-only).
- Real contract lists (prod `st-options-contract-lists`), used verbatim below:

| List id | Schema | Rows | Why it matters |
|---|---|---|---|
| `QQQ-PCS-45-10-20-ALL` | v1 | 28 | legacy shim → contract entries |
| `2026-11-23_mon_053305_manual_8t70qv_SNDK` | v2 | 209 (0 multi) | v2 single-leg narrow regression |
| `2026-11-23_mon_052224_manual_gaolrx_QQQ` | v2 | 223 (222 multi) | 2-leg PCS rows → spread entries + `unsupported-spread` rejects |
| `2026-11-23_mon_052552_manual_7xamn1_QQQ` | v2 | 224 (223 multi) | custom-template multi-leg |
| `verify-1499-1795009328510-cov-45-20-stock-leg-stoc` | v2 | 12 (all `stock:long + opt:short`) | every row → `stock-legs` rejected |
| `verify-1499-1795009336321-inline-custom-legs-succe` | v2 | 12 (all multi) | clean 12-spread send, 0 rejects |

## Getting to the feature

1. Open `http://localhost:4200/options/chart`.
2. Click the **"Open picker"** button on the chart toolbar — the contract-list picker dialog opens with the list chooser on the left and a rows table on the right.
3. In the chooser, click a list id from the table above. Rows render in the table; each row's legs render as sub-rows and multi-leg rows carry an **`N legs`** badge.
4. Check rows via the row checkboxes → click **Send** — the picker closes and selected rows route to the chart as entries.

## Automated evidence

```powershell
npx jest contract-list-emit option-chart-session contract-list option-chart-list option-chart-services options-replay-contract-list --coverage=false   # S1
npx tsx functions/scripts/verify/multi-leg-spread-1890-emit-qa.ts                                                                                  # S2
npx tsc --noEmit                                                                                                                                  # S3
npx jest --coverage=false                                                                                                                         # S4 (full suite)
```

## Scenarios

### S1 — Touched-spec regression

- **Confirms:** AC1/AC2/AC4/AC5 unit coverage — emit leg-count mapping, session `sendSelectedEntries`, picker `onSend(RowsToEntriesResult)`, textarea contract-lines-only rewrite, v1↔v2 fixtures.
- **Steps:** run the jest command in Automated evidence.
- **Expected:** all named suites pass.
- **Result:** PASS — 10 suites / 194 tests green (run fresh during `/proj qa`).

### S2 — Emit seam on real prod docs (read-only)

- **Confirms:** AC1 end-to-end on real data — the full read path (`convertOptionsContractListDoc` → `rowsToMixedEntries`) against live docs.
- **Steps:** `npx tsx functions/scripts/verify/multi-leg-spread-1890-emit-qa.ts` (from `functions/`; read-only).
- **Expected:** per-list entry/rejection shapes matching each list's legs.
- **Result:** PASS —
  - `gaolrx` (v2 multi): 194 spread entries + 17 `unsupported-spread` rejects (non-classifiable 2-leg sets)
  - `8t70qv` (v2 single-leg): 187 contract entries, 0 spreads, 0 rejects
  - `QQQ-PCS-45-10-20-ALL` (v1): 19 contract entries, 0 rejects — shim narrows rows + legMetas
  - `cov-45-20-stock-leg-stoc`: 0 entries, 11 `stock-legs` rejects — all rows rejected
  - `inline-custom-legs`: 12 spread entries, 0 rejects

### S3 — Typecheck

- **Steps:** `npx tsc --noEmit` at repo root.
- **Expected:** clean.
- **Result:** PASS — clean (run during `/proj qa`).

### S4 — Full suite regression

- **Steps:** `npx jest --coverage=false`.
- **Expected:** all suites pass (known foreign-session breakage: `symbol-list.store.spec.ts`, `symbol-nav.feature.spec.ts` — #1831 WIP in another session, unrelated files).
- **Result:** PASS — savant-trader relay 193 suites / 4015 tests green; the 2 foreign-session suite failures documented in the code-review doc.

### S5 — v1 list send (regression-identical) — USER

- **Confirms:** AC5 — contract-only send is unchanged.
- **Steps:** picker → select `QQQ-PCS-45-10-20-ALL` → check ~5 rows → **Send**.
- **Expected:** picker closes; the checked contracts plot with markers exactly as before; readout shows "N unique entries"; Lines-tab textarea lists only the sent `date,contractId` lines.
- **Result:** PASS — user-confirmed 2026-12-10.

### S6 — v2 multi-leg list send — USER

- **Confirms:** AC1/AC2 — picker renders per-leg rows; send routes entries without crash; spread rows accepted-not-fetched.
- **Steps:** picker → `2026-11-23_mon_052224_manual_gaolrx_QQQ` → confirm rows show two leg sub-rows (e.g., `2026-01-05: short 585 / long 530`) with a `2 legs` badge → check 3–5 rows → **Send**.
- **Expected:** picker closes; no crash; contract lines appear for any single-leg row; spread rows produce no lines (skipped until #1891); the rejection notice appears listing `unsupported-spread` sets when non-classifiable rows were selected; underlying stays QQQ.
- **Result:** PASS — user-confirmed 2026-12-10: 13 rows sent → 12 accepted entries + notice "**1 entry skipped:** 2026-04-30 (1 day, 2 legs) — option legs do not form a supported spread". The row's legs are `[short 645, long 645]` (same strike/exp, opposite sides — non-classifiable by design).

### S7 — v2 stock-leg rejection notice — USER

- **Confirms:** AC1/AC3 — `stock-legs` rejected entries surface in the notice channel.
- **Steps:** picker → `verify-1499-1795009328510-cov-45-20-stock-leg-stoc` → check all 12 rows → **Send**.
- **Expected:** picker closes; the rejection notice names the rejected rows with the `stock-legs` label (e.g., "contains stock legs"); nothing plots; no crash. (If the chooser doesn't list `verify-*` docs, this path is already covered by S2 evidence + spec coverage — mark PASS-deferred.)
- **Result:** PASS — user-confirmed 2026-12-10: all 12 rows → "**11 entries skipped:**" each with "position contains a stock leg" (12 rows → 11 rejects; `2026-11-09 (2 days, 2 legs)` merged two pick-days on one leg-set signature — matches the S2 predicted count). Nothing plotted, no crash.

### S8 — v2 single-leg narrow list — USER

- **Confirms:** AC5 — v2 1-leg rows emit identical contract entries.
- **Steps:** picker → `2026-11-23_mon_053305_manual_8t70qv_SNDK` → check ~5 rows → **Send**.
- **Expected:** identical behavior to S5 — each row has one leg sub-row, no legs badge; contracts plot with markers.
- **Result:** PASS — user-confirmed 2026-12-10.

## Manual UI/UX refinement pass

User-confirmed 2026-12-10 alongside S5–S8: per-leg sub-rows + `N legs` badge render correctly; rejection-notice copy (raw descriptor + reason label) is understandable; "unique entries" readout present; no picker layout regressions observed.

## Findings

None.

## Traceability

| Acceptance criterion (#1890) | Scenario |
|---|---|
| Emit util maps by leg count; stock/non-classifiable → rejected w/ reasons | S1, S2, S6, S7 |
| Session/picker produce `PlottedEntry[]`; routed via `emitEntriesToChart` (one channel) | S1, S6 |
| `retargetUnderlying` spread-symbol read; RejectedReason + labels | S1, S7 (unit S1; load skip until #1891) |
| Textarea rewrite emits contract lines only | S1, S5 |
| Specs green; contract-only sends regression-identical | S1, S4, S5, S8 |

## Regression / smoke

- Adjacent surfaces: option-chart list table (v2 render), backtest run dialog per-leg table, replay Wednesday slice (contract-only) — covered by migrated specs in S1/S4.
- v1→v2 shim: `QQQ-PCS-45-10-20-ALL` exercised in S2 + S5.
- Foreign-session files (Topic #1900, scanner) mixed in the working tree — ship staging must stay scoped to #1890's file list.

## Verdict

**PASS** — S1–S8 green (S1–S4 automated, S5–S8 user-confirmed live); refinement pass clean; no findings; ship-eligible.

## Results log

| Date | Run | Result |
|---|---|---|
| 2026-12-10 | S1–S4 executed during `/proj qa` (jest + tsx + tsc, real prod docs) | PASS |
| 2026-12-10 | S5–S8 + refinement pass — live dev server | PASS (user-confirmed) |
