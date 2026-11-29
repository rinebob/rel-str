**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** iv-metrics-ui  
**Issue:** #1793  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Domain:** IMP-VOL  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# Test Plan — FE: IV Metrics UI

## Scope

FE implementation of `iv-metrics-ui` (Thread #1785): `IvMetricsService` callable wrappers, `getEarningsResults` RH typed method, `/options/iv-rank` table page + store, chart-view IV overlay + `?iv=1` deep-link, earnings markers, verify script. Tasks A–E.

## E2E User Journeys

- **J1 — rank table**: nav → Options → IV Rank → table renders SA's snapshot scoped to PRIMARY/SECONDARY; type `QQ` → rows filter; click `ivRank360` header → sorts desc; row click → chart-view opens with `?symbol=&iv=1`.
- **J2 — IV overlay**: on chart-view for a real symbol (QQQ), toggle the IV indicator → `iv30` line draws on the price pane bound to a second right-side axis; pan/zoom windows the fetched series — no second network call (devtools network tab).
- **J3 — earnings markers**: on J2's chart, earnings markers sit along the bottom edge at report dates — `am` reports on the report bar, `pm` on the next bar; hover → date + timing tooltip.
- **J4 — deep-link**: `/chart-view?symbol=QQQ&iv=1` → chart loads with the IV overlay already on.
- **J5 — empty/thin data**: a symbol with no earnings → IV line renders, no markers, no error; a list symbol absent from SA's snapshot → `—` row, not missing.

## Integration Tests

- `IvRankStore` + `IvMetricsService` (mocked service): load → intersect with PRIMARY/SECONDARY → `displayRows` union incl. missing-member `—` rows; `minN` filter drops low-`ivN360` rows; sort field/dir reorders.
- `iv-rank.component` + store: chrome bindings (filter input → store, header click → sort, minN control), row click → router navigate args `{symbol, iv: 1}`.
- `chart-view.component` + `IvSeriesStore` (mocked): `?iv=1` arrival applies the indicator toggle; indicator toggle → store fetch once per symbol (dedupe on re-toggle).
- `IvMetricsService` + `httpsCallable` (mock Functions): request/response shape pins — `{symbol, from, to, metrics?}` out, `IvMetricsResponse`/`IvRankResponse` in.
- `RobinhoodMcpClientService.getEarningsResults` + `executeTool` spy: correct tool name/args, response mapping.

## Unit Tests

- `iv-overlay` converter: opposed-axis config (name, opposedPosition, scale range); series bound to the named axis; absent `iv30` → gap not 0; `am`/`pm` marker bar resolution (am → own bar, pm → next trading bar, trailing `pm` on the last bar → clamped/skipped per impl decision); markers pinned at pane bottom.
- `iv-rank` store selectors: intersect logic, `ivN`-gate render semantics (`ivRank` needs `ivN≥2`, `ivPct` needs `ivN>0`, absent → `—`), filter substring case-insensitive, default sort `ivRank360` desc.
- `IvSeriesStore`: per-symbol cache, in-flight dedupe, earnings leg.
- `RobinhoodMcpClientService`: arg pass-through + type mapping.

## Test Seams

- **Highest meaningful seam**: component + real store + mocked service/observation layer — proves the fetch→refine→render lifecycle per the feature-state convention.
- **Service seam**: `httpsCallable` mocked at the Functions token (AGENTS.md pattern — `{ provide: Functions, useValue: {} }` or mock the calling service).
- **Chart seam**: the `iv-overlay` converter is pure — unit-test the config output directly; flex-chart DOM render only needs a shallow mount pin (axis present) since full ejs render is cost-prohibitive in jsdom.
- **Live seam**: `scripts/verify/iv-metrics-ui --live` — real calls against deployed callables + RH tool.

## Test data / fixtures

- Live-verified shapes from #1750 (2026-11-28): QQQ metrics — 32 daily rows over ~90d, `iv30=0.197` latest; rank — 130 rows at `minN=20`. Fixtures mirror `shared/iv-metrics-contracts.ts` field names exactly (`ivRank30/60/180/360`, `ivPct…`, `ivN…`, `iv30`, `iv30Method`, `iv30Contracts`).
- Earnings fixture from `docs/topics/657-rh-mcp/captures/ro-earn-res-01.json` — `{year, quarter, eps:{estimate,actual}, report:{date, timing, verified}}`.
- List membership: stub `SymbolListStore` listCatalog with PRIMARY/SECONDARY members incl. one symbol NOT in the snapshot (the `—` row case) and one snapshot symbol NOT in lists (excluded).

## Existing Test Coverage

- Callable wrapper specs: `rel-str-db-v2.service.spec.ts` — the httpsCallable mock pattern to imitate.
- `RobinhoodMcpClientService` specs cover `executeTool` method seams.
- Chart-view `?symbol=` deep-link spec exists — the `iv` param consumer pins alongside.
- Store specs: `symbol-list.store.spec.ts` (withSignals + withComputed convention); `options-strategy-dashboard.component.spec.ts` (dumb-view + mock-store convention).
- Gap this plan fills: nothing existing covers IV data on FE — all new.

## Edge Cases

- Callable error (unauthenticated/network) → store error state; page renders an error banner, not a dead table.
- Empty rank snapshot / empty metrics series / zero earnings → each surface degrades without errors.
- `pm` earnings on the last bar — clamp or skip per impl decision (spec-pinned either way).
- `iv=1` arriving on chart-view before the overlay task lands — no-op, no crash (table ships first).
- Narrow viewport — 13-column table holds via the bounded-scroll convention; min-width pins.
- Non-daily chart intervals with IV on — `iv30` is daily-grain; weekly/monthly charts either hide the overlay or render daily points joined to bar dates — implementation-time decision, spec-pinned.

## Verify relay

- `npx jest iv-metrics iv-rank iv-series iv-overlay robinhood-mcp-client chart-view`
- `npx tsc --noEmit`
- `npx tsx scripts/verify/iv-metrics-ui.ts` (dry) / `--live`
