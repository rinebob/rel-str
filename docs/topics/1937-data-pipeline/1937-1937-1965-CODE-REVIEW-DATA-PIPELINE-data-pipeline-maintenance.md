**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #1965  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# Code Review — #1965 rs-symbol-cache/pairs zero-value guard

Maintenance task (no Blueprint); the issue body serves as spec. Review of the
uncommitted task-scoped diff: `functions/src/common/market-data-types.ts`
(shared `MIN_VALID_PRICE`/`isValidPrice`), `functions/src/webhooks/rs-bars.ts`
(new shared helpers), `functions/src/webhooks/symbol-fetch.ts`,
`functions/src/webhooks/rs-series.ts`, `functions/src/webhooks/pairs-writer.ts`,
`functions/src/admin/backfill-symbol-data-from-trades.ts`,
`functions/src/st-cloud-function/strategies/st-trend-rider/st-trend-rider.strategy.ts`,
`functions/src/symbol-data-sync/symbol-data-bar-helpers.ts`,
`tests/functions/rs-cache-zero-value-guard-1965.test.ts`,
`functions/scripts/verify/data-pipeline-1965-rs-cache-placeholders.{ts,md}` —
plus review-driven additions: `functions/src/logging/warn.ts`,
`functions/src/rs-chart-bars.callables.ts`,
`functions/src/webhooks/partner-webhooks.ts`.

## Axes summary

- **Standards** — one major (M1 below), five minors, four nits. Dep-seam shape,
  test conventions, and the read-only verify script all match repo patterns.
- **Spec** — all named sites covered; single threshold source of truth achieved;
  one scope question on `rs-canonical-engine.ts` (below); audit leg currently
  vacuous (prod `rs-symbol-cache` holds zero docs — re-run after first live fill).
- **Thermo-nuclear** — four majors found and fixed in-review (below); remaining
  minors documented as accepted deviations.

## Pass log

- First pass — 3 axes in parallel: 4 majors (persistWarning unguarded seam
  default; chart DTO emitting `close: 0.0001` on ip-rescued bars; `collectLast5`
  counting placeholder days as fabricated flat days; placeholder `ac` shadowing
  a real `c`), plus minors/nits → all fixed in-review and test-pinned.
- Second pass — serial re-check of the full diff: all majors fixed; verify-script
  replay predicate resynced to production semantics; no unexamined error paths;
  no consumers of renamed DTO issue tokens found.
- Convergence: **PASS**.

## Findings

### Critical

None.

### Major — all fixed in-review

| # | Finding | Fix |
|---|---|---|
| M1 | `persistWarning` reachable via `deps?.warn ?? persistWarning` seam default but carried no prod-write guard — the #1855 incident shape (Standards). | `assertProdWritesAllowed` added inside `persistWarning` — refuses the write outside Cloud Run but returns early rather than throwing (callers are best-effort / fire-and-forget `void`; a throw would be an unhandled rejection). `warn.ts:107-116` |
| M2 | `getPairDailyBars`/`normalizePartnerDailyBar` emitted `close: 0.0001` for ip-rescued bars — FE would draw a ~0 candle (Thermo). | `normalizePartnerDailyBar` rescues `close` via `ac`, gates all OHLC emit on `isValidPrice`, flags `close_rescued_ac`/`{o,h,l,close}_invalid` issues. `rs-chart-bars.callables.ts:44-72` |
| M3 | `collectLast5` pushed `?? 0` for days with no pct entry — a placeholder day became a fabricated flat day occupying a rank-window slot, asymmetrically biasing `rsRaw` (Thermo). | Extracted to `rs-bars.ts` as `lastPctWindow` — days with no pct entry are skipped, so the window holds 5 REAL days or returns short. Test-pinned (2 cases). |
| M4 | `ac ?? c` ordering let a placeholder `ac` (0.0001, non-nullish) shadow a real `c` — opposite rescue semantics to #1955's raw-`c`-first `normalizeBar` (Thermo). | `effectiveClose` now validity-gates each field independently: valid `ac` → ac; else valid `c` → c; else NaN. Preserves ac-first convention for real prices while no placeholder can shadow a real value. |

### Minor — fixed in-review

- Dead `bClose <= 0` check removed (`rs-series.ts` — unreachable after the
  `isValidPrice` gate; also removed the `rs_series_calc_nonpositive_price`
  warn path).
- `isWeekendDay` now delegates to `calendar.ts` `isWeekend` (dedup) and treats
  missing/malformed `d` strings as non-trading (NaN guard).
- `o/h/l` in `st-trend-rider` `normalizeBars` now fall back to close only when
  `isValidPrice` fails — real parity with `normalizeBar`, not just missing-key
  `??` rescue (previously a placeholder `o: 0.0001` survived → `high < low`
  degenerate bars into ATR/IBS math).
- Bars are sorted for ALL intervals, not just DAILY — `findPrevTradingBar`/
  `pctByDay`/`lastPctWindow` are positional scans now shared across W/M.
- `effectiveClose` consolidations at `rs-series.ts` today-close sites,
  `pairs-writer.ts` prev-close picks, `symbol-fetch.ts` anomaly + cp-derive.
- `partner-webhooks.ts:389` `latestTargetClose <= 0` → `isValidPrice`.
- Commented-out `anomalies` counter lines + `const isWeekend = isWeekendDay`
  alias removed.
- Verify-script `survivesDrop` replay predicate resynced to
  `isValidPrice(effectiveClose(b)) || isValidPrice(b?.ip)` (post-M4 semantics).

### Minor — accepted / deferred (documented)

- **Unbounded prev-scan lookback**: `findPrevTradingBar` scans back past any
  run of placeholders, so derived `cp`/`pc` can span multi-day gaps and are
  then treated as authoritative 1-day values. Accepted — "change vs last real
  close" is the deliberate semantic (better than vs a phantom 0.0001); a
  bounded lookback would create missing days with no audit gain. Post-drop the
  placeholder bar is removed, but the drop-warn log preserves evidence.
- **`percentChange: 0` when no prev exists** (`pairs-writer` dayObj fields):
  kept — schema shape unchanged; only fires at series start / long gaps.
- **`pctByDay` first-usable-bar entry is `0`**: pre-existing semantics
  (series start), indistinguishable from a real flat day — acceptable.
- **`writeWarningsSummary`** (`warn.ts`) is also unguarded but is explicit-call
  only (never reached via a `??` seam default) — "explicit intent" per the
  prod-write policy. Noted, not changed.
- **Coverage gap**: the PRE-phase ipc-derivation path and `pairs-writer`
  change/percentChange fields have no direct unit test (POST path is covered
  end-to-end via `buildPhaseSeries`). Minor.
- **`rs-canonical-engine.ts`**: 5 unconverted `> 0`/`<= 0` price gates
  (lines ~254, 285, 320, 348, 428, 548) on canonical-engine samples — **scope
  question for the user**: outside #1965's named sites; candidate follow-up.
- **`open-close-returns.ts:71-73`**: a local function also named `isValidPrice`
  with `> 0` semantics — different domain (backtest OHLCV returns), but the
  name collision could invite a wrong import later. Noted only.

### Nits

- `PartnerBar` is declared twice (`symbol-fetch.ts:10-20` and `webhooks-config`)
  — pre-existing duality; `rs-bars` imports the canonical config declaration.
  Follow-up candidate: single-source the type.
- `pctByDay` is O(n·k) in placeholder density — harmless at ~35-day pads.
- Duplicate `d` keys last-win in both index and pct maps — internally
  consistent; nit only.

## Acknowledged deviations

- **ac-first vs c-first precedence**: `normalizeBar` (#1955) prefers raw `c`
  (intra-bar o/h/l coherence); `effectiveClose` prefers `ac` (pct continuity
  across corporate actions — the rs pipeline's historical convention). The
  issue's "same rejection semantics" covers the threshold, which is now shared
  via `MIN_VALID_PRICE`/`isValidPrice`; field precedence deliberately stays
  per-pipeline. Post-M4 the divergence is limited to which REAL value is used —
  placeholders can no longer shadow either way.
- **`ip` rescue** on the drop filter has no `normalizeBar` analog — justified:
  `ip` is the intraday price the PRE path needs; a placeholder close with a
  real `ip` is a live bar. Consequence: ip-rescued bars persist in
  `rs-symbol-cache` docs carrying `c=0.0001` — all in-scope readers are
  guarded, and the audit leg counts only bars with neither field usable.

## Test results

- `npm run test:sds` (tsx, incl. new `rs-cache-zero-value-guard-1965.test.ts`
  — 34 cases): **137/137 green**.
- `npx jest` full suite: **362 suites / 24,096 tests green**.
- `tsc --noEmit`: clean on all touched files (pre-existing errors in other
  sessions' verify scripts ignored).
- Verify script `data-pipeline-1965-rs-cache-placeholders.ts`: leg 1 seam
  self-test PASS; leg 2 prod audit — `rs-symbol-cache` currently holds
  **zero docs** (empty between runs), so the audit is trivially clean —
  **re-run after the next live cache fill** before counting the audit done.

## Verdict

**PASS**
