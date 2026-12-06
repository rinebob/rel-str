# Verify Guide — iv-metrics-ui

Task: #1801 — FE-IMPL: scripts/verify/iv-metrics-ui (dry + --live)
Pipeline stage: FE consume seams — contract artifacts, ivN-gate, member∩snapshot
intersect, `?iv=1` deep-link, marker/overlay converters → live SA data +
Firestore lists + RH earnings upstream.

## Script

`iv-metrics-ui.ts` — exercises the FE's real seams: the shared contracts,
`iv-rank.store`'s exported `intersectRankRows`/`compareRows`, the
`iv-rank.component` module-scope seams (`IV_RANK_COLUMNS`,
`ivRankCellText`, `ivRankRowDeepLink`), and the `iv-overlay` +
`earnings-markers.indicator` converters. Angular-dependent seam modules
load under tsx via `import '@angular/compiler'` (JIT for partially
compiled directive classes — no TestBed, no zone).

**Dry (default, offline — 39 checks):**

1. **Contract artifacts** — `IV_RANK_WINDOWS === [30,60,180,360]`;
   `IV_RANK_COLUMNS` = 13 columns (symbol + per-window
   `ivRank{W}` gated `ivN{W}>=2`, `ivPct{W}` gated `ivN{W}>0`, `ivN{W}`
   ungated) — the contract's own floors pinned against the live registry.
2. **ivN-gate via `ivRankCellText`** — sub-floor rank/pct and absent keys
   render `—` (never 0); `ivN` always renders; integers bare, decimals
   `.toFixed(1)`.
3. **`intersectRankRows`** — wire-casing lookup (member `ZZZ` matches wire
   `zzz`), display rows carry member-canonical casing, non-member rows
   and no-data members both dropped.
4. **`compareRows`** — desc/asc ordering, missing values sort last in
   both directions, symbol sort case-insensitive.
5. **`ivRankRowDeepLink`** — `{symbol, iv:1}`; the consume-side contract
   is `params.get('iv') === '1'` in chart-view (#1799 set-on semantics).
6. **`earningsMarkerInputs`** — `EarningsResult` field set
   (eps/report/year/quarter) round-trips the converter; label =
   `date · AM|PM · Q{q} {year} · EPS $a (est $e)`, null EPS halves drop.
7. **`resolveEarningsMarkers`** — am→report bar, pm→next trading bar, pm
   on the last bar→skip; every point at `EARNINGS_MARKER_Y` (0.05).
8. **`iv30Points`** — `IvMetricsRow` field set; rows without `iv30`
   dropped (gap, not 0); output date-sorted; raw decimal (0.24 ≈ 24%).

**`--live` (real calls — adds 11 checks):**

9. `callPartnerIvRank({sort:ivRank360, dir:desc, minN:20})` — rows>0,
   every row `symbol`+`ivN{W}` numbers+`asOfDate`. (ADC/impersonation —
   the same OIDC path the deployed callables take.)
10. `st-symbol-lists` query `key in [PRIMARY, SECONDARY]` → largest
    userId's union → `intersectRankRows(liveRows, realMembers)` non-empty
    — the membership-scoped render contract on real data.
11. `callPartnerIvMetrics({symbol:QQQ, ~90d, metrics:[iv30]})` — rows>0,
    every row date+numeric iv30; `iv30Points` returns the same count.
12. `get_earnings_results` via the local RH MCP executor
    (`127.0.0.1:3456/api/rh/tools/`, same transport as
    `savant-trader-scanner-row-actions-1304-live.ts`) — AAPL `results[]`
    rows carry `report.date`+`timing∈am|pm`+`eps{estimate,actual}` —
    exactly what `RobinhoodMcpClient.getEarningsResults` normalizes.
13. Zero-earnings contract — QQQ (ETF) returns `success:true` with
    `results:[]` (AC3: silent, not an error).

## Usage

```text
npx tsx scripts/verify/iv-metrics-ui.ts          # dry — fully offline
npx tsx scripts/verify/iv-metrics-ui.ts --live   # needs:
  #  - ADC or GOOGLE_IMPERSONATE_SERVICE_ACCOUNT (SA calls + Firestore)
  #  - RH MCP executor at 127.0.0.1:3456 (earnings leg only)
```

## Pass / fail

- **Pass:** every line `OK`, exit 0 — `50 checks, 0 failures (live)` /
  `39 checks, 0 failures (dry)`.
- **Fail:** any `FAIL` line + exit 1.
- **401/403 on the SA legs** → "upstream allowlist gap — SA-side, not a
  code defect".
- **Executor unreachable** fails only the earnings legs — start the RH
  MCP executor and re-run.
- **Setup/teardown:** none — `--live` is read-only (no Firestore writes).

## Registration

Dry leg runs in `run-all.ts` (offline). `--live` is intentionally
unregistered — it needs ADC + the local executor; run directly.
