**Topic:** SA IV Data  
**Topic Slug:** imp-vol  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** sa-iv-data-iv-metrics-ui  
**Issue:** #1850  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Domain:** IMP-VOL  
**Type:** AS-BUILT  
**Status:** Complete  
**Created:** 2026-12-05  
**Last Updated:** 2026-12-05  

# AS-BUILT — SA IV Data (#1737)

## Overview

SA (ShermanAcres) materializes implied-volatility snapshots and series
server-side; this Topic built the full consume surface — BE proxy +
callables in Thread #1738, then the FE UI in Thread #1785:

- **`getIvMetrics`** — per-symbol IV time series (iv30/60/90/180/360
  fields as materialized; rows `{date, iv30?…}`).
- **`getIvRank`** — cross-sectional IV rank/percentile snapshot
  (`ivRank{W}`, `ivPct{W}`, `ivN{W}` sample counts over windows
  30/60/180/360, `asOfDate`).
- **`get_earnings_results`** (Robinhood MCP, pre-existing client) —
  per-report `eps{estimate,actual}` + `report{date,timing,verified}` +
  `year`/`quarter` driving chart earnings markers.

## Thread #1738 — IV Metrics Consumer (BE) — Resolved

- `shared/iv-metrics-contracts.ts` — `IvMetricsRow`, `IvRankRow`,
  `IV_RANK_WINDOWS=[30,60,180,360]`; alias `@iv-metrics/contracts`
  registered in root tsconfig, functions tsconfig, jest moduleNameMapper.
- `functions/src/iv-metrics-proxy.ts` — `callPartnerIvMetrics`,
  `callPartnerIvRank` via OIDC; `PartnerHttpError(400)` thrown before
  fetch on invalid params (IMPL §4); raw-error capture distinguishes
  upstream 401/403 allowlist gaps from code defects.
- `getIvMetrics`/`getIvRank` callables — validation → `invalid-argument`
  before any dep call; `partnerHttpErrorToCallableCode` mapping.
- `scripts/verify/iv-metrics-1737.ts` — dry handler+proxy seams,
  `--live` real SA calls.

## Thread #1785 — IV Metrics UI (FE) — Resolved

- `IvMetricsService` callable wrappers + `CallableName` entries +
  `RobinhoodMcpClient.getEarningsResults` typed method (#1797).
- `/options/iv-rank` page + `IvRankStore` (#1798) — PRIMARY∪SECONDARY
  membership ∩ snapshot intersect (canonical member casing); 13-column
  contract; `ivN` gates (rank≥2, pct>0 → `—`, never 0); missing-values-
  sort-last; row deep-link `?iv=1`.
- `iv30` overlay on chart-view (#1799) — opposed left axis, bespoke
  bar-index series join bypassing price/log transform, always-emitted
  axis descriptor (visible/chrome toggles only → no structural reinit),
  visible-window fit incl. async-arrival refit (QA F2), OPT_IN toggle,
  `?iv=1` set-on consumer, DAILY-only.
- Earnings markers (#1800) — `ensureEarnings` one-shot session-cached
  leg; hidden bottom-edge axis + scatter series; am→report bar,
  pm→next trading bar, pm-last-bar skipped; label
  `date · AM|PM · Q{q} {year} · EPS $a (est $e)`; `renderTooltip`
  named-axis branch (QA #1834 defect — Syncfusion default rendered raw
  index+y); `showTooltips` gated on IV30 selection (review remediation —
  opt-in infra had never been enabled on prod).
- `scripts/verify/iv-metrics-ui.ts` (#1801) — dry 39 checks through the
  real exported seams; `--live` 50 checks — rank rows, real
  PRIMARY∪SECONDARY ∩ snapshot intersect, QQQ metrics→`iv30Points`,
  AAPL earnings + QQQ zero-earnings contract. Required exporting
  `intersectRankRows`/`compareRows`/`IV_RANK_COLUMNS`/`ivRankCellText`/
  `ivRankRowDeepLink` as module seams (pure extractions, spec-pinned).

## Architecture decisions

- **Plumbing-only BE scope** — no FE consumers, no caching; SA owns
  materialization (PRD decision).
- **OPT_IN fetch model** — no IV or earnings fetch on first paint;
  session-cached + in-flight deduped one-shot legs behind the IV30
  toggle.
- **Bespoke computed series** — IV overlay and earnings markers join by
  bar index and bypass the price/log transform; raw IV decimals render
  on their own axis.
- **Always-emitted axis descriptors** — shape stability avoids
  Syncfusion's 3–5s structural reinit; visibility toggles only.
- **Absent ≠ zero** — sub-floor ivN renders `—`; missing sort values
  sink last both directions; absent `iv30` drops a point (gap, not 0);
  absent earnings markers render nothing (silent).
- **Membership-scoped table** — only PRIMARY∪SECONDARY members WITH a
  snapshot row render; coverage gap surfaces in the header, not as
  fake rows.

## Deviations from design

- `?iv=1` emitted before its consumer existed — documented no-op
  window, harmless URL param.
- pm reports landing on the last bar are skipped (cannot land honestly
  on a non-existent next bar) rather than misplaced.
- `showTooltips` was opt-in infrastructure never enabled on prod —
  escalated at review as a product decision; gated on IV30 selection
  and spec-pinned (#1800).
- Verify-script earnings leg uses AAPL for rows>0; QQQ (ETF) is pinned
  as the zero-earnings empty-success contract instead.
- Angular-dependent seam modules load under tsx via
  `import '@angular/compiler'` (JIT) — documented in the script header.

## Verify

- `npx tsx scripts/verify/iv-metrics-1737.ts [--live]` — BE seams.
- `npx tsx scripts/verify/iv-metrics-ui.ts [--live]` — FE seams
  (`--live` needs ADC + RH MCP executor at 127.0.0.1:3456).
- UAT docs per task in `docs/topics/1737-imp-vol/` (#1755, #1766, #1773,
  #1775, #1803, #1806, #1810, #1834, #1850).
