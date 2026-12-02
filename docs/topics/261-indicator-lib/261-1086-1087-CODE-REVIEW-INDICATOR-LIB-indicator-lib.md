**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1086  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1087  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-22  
**Last Updated:** 2026-11-22  

# Code Review — FE: Two-day (2D) interval in flex-chart sandbox (#1087)

**Review scope:** commit `38e78cb8` exactly — 8 files, +195/−5
(`two-day-bars.ts` + spec new; `ChartIntervalKey.TWO_DAY` enum member;
sandbox wiring; dead-key exhaustive-Record entries in quick-charts /
signal-detail / base-indicators; trigger-bands allowlist gate). Dirty
hunks in those files were foreign-session work and excluded.

**Axes:** Standards + Spec + Thermo-nuclear (parallel) → serial second
pass → in-gate remediations → verdict.

## Verdict: PASS

## Test results

- Full jest suite at review start: **22,576 / 22,576 green** (353 suites)
- `two-day-bars.spec.ts` after remediation: **9 / 9 green** (was 6 —
  added single-bar, partial-volume, and 0+0-volume specs)

## Axis summaries

**Standards** — no critical/major. Minors: `foldBars` duplicates the
private `aggregateBars` in `heatmap-chart-aggregation.util.ts` (blocked
by the pre-existing duplicated `PriceBar` type across
flex-chart.types ≡ heatmap-chart.types — follow-up extraction
candidate, not in-gate). Nits: `showTooltips:false` drive-by (disclosed
in commit message; matches documented default), misleading
"client-computable" comment on the base-indicators dead key (**fixed**),
3-deep ternary, 4× repeated indicator literal.

**Spec** — all acceptance criteria MET including the aggregation
contract (series-start-anchored sequential pairs, Friday rolls to next
trading day, trailing odd bar = 1-day in-progress pair). Lows: trailing-
bar identity pin (**fixed** — now value-equal + explicitly not same
object), volume `0+0 → undefined` collapse (**fixed**), no single-bar
spec (**fixed**), `INTERVAL_TO_BARS` comment misidentified the consumer
(**fixed**), "110 tests/9 suites" claim unverifiable — verified at full
suite instead.

**Thermo-nuclear** — 2 majors + minors/nits, dispositions below.
Verified-clean (not re-litigated): `i += 2` loop, no input mutation, no
DST/TZ surface (`x`/`date` copied, never constructed); end-dating matches
house convention (BE weekly/monthly bars are end-dated,
`dedupByPeriod`); anchor stability under `loadBars$` (full history in
one shot); aggregate-then-clip ordering; #1726 seam forward-compatibility
(`detectZoneUptickDots` → `detectZoneSignalDots` was mechanical); TB
gate hardening to D/W allowlist; `calculateStZone(bars, {})` safe
(params ignored); prod pickers unreachable for 2D (BarsInterval-driven).

## Findings by severity + disposition

### Major

1. **`INTERVAL_TO_BARS[TWO_DAY] = DAILY` — stale "memo key only"
   comment was already a lie.** `dataset.interval` stamps the memo key
   AND every emitted payload (`FlexChartBarSnap`, `FlexChartDotClick`,
   `FlexChartPagingState` all carry `interval`, and `dotClick`'s doc
   says hosts gate daily-row joins on `BarsInterval.DAILY`). A 2D dot
   reporting `DAILY` would silently mis-join — inert today (sandbox
   binds none of those outputs) but a real trap for #1089.
   **RESOLVED in-gate:** comment rewritten to state the actual payload
   surface, why DAILY is the honest label (end-dated bars resolve real
   trading days), and the open #1089 decision.

2. **`TWO_DAY` in shared `ChartIntervalKey` — dead-key tax on every
   prod exhaustive Record** (quick-charts `QUICK_VISIBLE_BARS`,
   signal-detail `selectedIdsByInterval` + indicator map,
   `INDICATORS_BY_INTERVAL`, and `chart-toolbar-state.service.ts` which
   *postdates* this commit — verified: created by `2f5c33f6`/#1680 and
   inherited the enum surface; every future `Object.values` /
   exhaustive Record inherits it too).
   **RESOLVED as deferred design decision — binding note on #1089.**
   In-gate narrowing (`ProdIntervalKey = Exclude<ChartIntervalKey,
   TWO_DAY>`) was evaluated and rejected: it would be partial
   (`selectedIdsByInterval`/`indicatorScope` serve the sandbox too, so
   a two-type world results), and `TWO_DAY` is re-added wholesale if
   #1089 promotes — the correct narrowing shape depends on the #1088
   eval outcome. Dead keys are compile-time-correct and verified
   unreachable in prod UI today.

### Minor

3. **`foldBars` volume semantics** — partial pair (one side undefined)
   reported a half-sum indistinguishable from complete; `0+0` collapsed
   to `undefined`. **RESOLVED:** `undefined` only when *both* sides are
   absent; partial sums report what they have; `0+0 → 0`. Plus 2 specs.
4. **Trailing-bar identity alias** — returned the store-owned object
   by reference, and the spec pinned that (`toBe`).
   **RESOLVED:** returns `{...a}`; spec now asserts value-equal AND
   `not.toBe`.
5. **`TWO_DAY → undefined` guard in signal-detail** — type-level
   workaround (`response.intervals` is `{daily?,weekly?,monthly?}`);
   if a 2D key ever reached `baseIndicatorsFor` it would degrade
   silently (`injected = all`). **DEFERRED to #1089** — the
   `ProdIntervalKey` narrowing makes the impossible state
   unrepresentable rather than guarded; same decision as major-2.
6. **Spec gaps** — single-bar input, partial volume, 0+0 volume.
   **RESOLVED:** 3 specs added (9 total, all green).

### Nit (documented, not changed)

- `if (!dailyBars)` null-check on a non-nullable param — kept;
  consistent with the sibling heatmap aggregator's defensiveness.
- `{...daily, bars}` inherits `dateRange` describing unfolded history —
  inert (nothing in the flex-chart path reads it).
- `showTooltips: false` — disclosed drive-by; matches the documented
  config default.
- 3-deep ternary + repeated indicator literal — style, consistent with
  file conventions.

## Binding decisions recorded for #1089 (SHARED promotion)

1. **Interval typing:** `BarsInterval` gets a `TWO_DAY` member (honest
   emitted payloads) OR emitters widen to a chart-level interval type —
   decide at promotion, not before. If promoted: introduce
   `ProdIntervalKey`-style narrowing only if 2D remains sandbox-only.
2. **Anchoring:** start-anchored pairing means a history backfill
   re-phases every pair. End-anchoring (pair backward from latest)
   keeps live-bar phase stable. Decide deliberately at #1089 — the
   eval task (#1088) should pin which phase the analysis used.
3. **BE aggregation contract:** partial/absent volume semantics now
   pinned in FE (`undefined` iff both absent). #1089's BE contract
   should match.
4. **Data holes:** index-anchored pairing is calendar-agnostic — a
   mid-series halt silently bridges into one pair. Correct-by-design;
   document in the production contract.
