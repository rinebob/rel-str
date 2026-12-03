**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Signal Dot Placement  
**Thread Slug:** signal-dot-placement  
**Issue:** #1816  
**Thread Parent:** #1816  
**Topic Parent:** #261  
**Task:** #1760  
**Domain:** INDICATOR-LIB  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-02  
**Last Updated:** 2026-12-02  

# CODE-REVIEW — #1760 FE-IMPL: fixed-distance dot placement vs ST StdDev band centerline

**Verdict: PASS** — one major + four minor findings from the first pass were all remediated in-loop and re-verified before sign-off.

## Scope

Uncommitted change set for #1760 — fixed-distance signal-dot placement off a self-owned EMA-20 close centerline, replacing all ATR-scaled offsets:

- `shared/st-dot-placement.ts` + `.spec.ts` — new `@st/dot-placement` module (`computeDotPlacementLine`, `placeSignalDotY`, `DOT_PLACEMENT_OFFSET_PCT=0.03`, `DOT_PLACEMENT_LINE_PERIOD=20`, tolerant `DotPlacementBar`)
- `src/app/features/savant-trader/pages/flex-chart/indicators/st-trend-rider-dots.indicator.ts` — FE emitter rewired; local `computeATR`/`ATR_OFFSET_MULT` deleted
- `functions/src/st-cloud-function/indicator-computation.ts` — `generateZoneDotMarkers` (now exported) + `generateTriggerBandsDotMarkers` rewired; `computeATR`, `ATR_OFFSET_MULT`, `TRIGGER_DOT_ATR_MULT` deleted
- `src/app/features/savant-trader/pages/flex-chart-sandbox/trigger-bands-local.ts` — `computeAtrLocal`/`DOT_ATR_MULT` deleted, same rewire
- `rb-ps/rb-ta/ind/rb-st-zones.pine` — all 16 plot sites on `stDotLongY`/`stDotShortY` off `f_ema(close, 20)`; ATR constants deleted
- `rb-ps/rb-ta/ind/rb-st-trigger-bands.pine` — band-edge ±3%; ATR dependency + KNOWN DIVERGENCE removed
- `functions/scripts/verify/indicator-lib-1676-pine-parity.ts` + `indicator-lib-878-pine-parity.ts` (+ `.md`) — parity regexes repointed to the new mechanism
- `tests/functions/st-dot-placement-1760.test.ts` (new, wired into `test:signal-detection`), `st-trigger-bands-series.test.ts`, `trigger-bands-local.spec.ts`, `indicator.types.ts` (FE `DotMarker.y` doc)
- `functions/scripts/verify/paper-trading-signal-review-callables-1650.ts` — `listRejections` stub fix (remediation of a tsc break shipped with #1805; verified no foreign hunks)

## Test suite

Full jest suite green at first pass: 354 suites / 22,667 tests. Post-remediation re-runs:

- `st-dot-placement.spec.ts` + `st-trend-rider-dots.indicator.spec.ts` + `trigger-bands-local.spec.ts` — 60/60
- `test:signal-detection` — 86/86 (includes the 5 new BE placement pins)
- `st-trigger-bands-series.test.ts` — 15/15
- Pine parity audits — 1676: 45 PASS/0 FAIL · 878: 28 PASS/0 FAIL
- `functions` tsc clean; root tsc clean except two pre-existing foreign-session errors (`scripts/bulk-swing-sweep.ts`, `portfolio-dashboard.store.spec.ts`) — not in this diff

## First-pass findings and dispositions

| Axis | Finding | Severity | Disposition |
|---|---|---|---|
| Thermo-Nuclear + Standards | Pine hand-mirror divergence: `rb-st-zones.pine` (16 ATR plot sites) and `rb-st-trigger-bands.pine` still used `∓ X×ATR`; parity audits pinned the stale formulas — contract violation under the AGENTS.md signal-algorithm rule | **Major** | Fixed in-loop: both `.pine` files mirror `computeDotPlacementLine`/`placeSignalDotY` (`f_ema(close,20)` + line∓3%, bar-extreme fallback; TB band-edge±3%). Parity audits repointed and green. The TB script's pre-existing ATR warmup divergence is resolved by the band-edge anchor. |
| Thermo-Nuclear | `computeDotPlacementLine` NaN-poisoning — one non-finite close killed the whole rail | Minor | Fixed: carry-forward on NaN + sliding-window re-seed — literally `f_ema` semantics, also delivering literal Pine parity. Pinned in spec. |
| Thermo-Nuclear | Redundant `anchor !== undefined` check under `Number.isFinite` | Nit | Fixed. |
| Thermo-Nuclear | Stale "ATR recursion" test name in `trigger-bands-local.spec.ts` | Minor | Renamed to describe the band-edge pct anchor. |
| Thermo-Nuclear | FE `DotMarker.y` doc missing the placement note its BE twin received | Nit | Added in `indicator.types.ts`. |
| Spec | AC6 partial — "npx jest + tsc green" unverifiable read-only at review time | — | Verified post-pass: suites above all green; both tsc configs clean. |
| Spec | Trigger-bands dots anchor to the band edge, not the centerline — per-family deviation from AC1's "dedicated centerline" wording | Noted deviation | Documented in code comments + this doc. Rationale: a breakout dot must stay adjacent to the band it broke; the mechanism (fixed pct, no ATR) still applies. Confirm acceptable at QA. |
| Standards | `DotPlacementBar` vs `IbsBarLike` tolerant-shape duplication | Judgement | Kept — separate field sets (`close` vs `h/l` only), different purpose; merging would widen both contracts. |
| Thermo-Nuclear | `computeDotPlacementLine` runs once per interval per emitter | Nit | Accepted — O(n) on ~hundreds of bars, no shared caching seam exists between BE/FE. |

## Second pass

Serial coverage check over the remediated diff: every file maps to a finding or a pinned behavior; all error paths examined (`null` → caller skips; non-finite anchor → bar-extreme fallback; non-finite bar → skip). New code reviewed — EMA seed-window bounds safe, once-seeded-never-undefined matches `f_ema` never-na, Pine `na(stDotLine)` fallback matches TS `undefined` fallback bar-for-bar. No unresolved findings.

## Notes for QA

- Manual UAT leg: TradingView compile + visual compare of both `.pine` scripts (parity audits pin structure, not rendering).
- Sandbox `/flex-chart-sandbox` TWO_DAY path exercises the real emitter — visible dot placement change vs ATR era (constant 3% gap).
- Confirm the TB band-edge deviation is acceptable vs the issue's AC wording.
