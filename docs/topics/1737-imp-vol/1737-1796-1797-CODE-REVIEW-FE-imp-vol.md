**Topic:** SA IV Data  
**Topic Slug:** imp-vol  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** sa-iv-data-iv-metrics-ui  
**Issue:** #1796  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Task:** #1797  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# CODE-REVIEW — FE-IMPL: IvMetricsService + CallableName + getEarningsResults (#1797)

## Scope under review

- `src/app/core/common/constants.ts` — `CallableName.GET_IV_METRICS`/`GET_IV_RANK` (deployed-name pin verified against `functions/src/iv-metrics.callables.ts`)
- `src/app/features/savant-trader/services/iv-metrics.service.ts` (new) — `getIvMetrics$`/`getIvRank$` `httpsCallable` wrappers, typed on `@iv-metrics/contracts`
- `src/app/features/savant-trader/services/iv-metrics.service.spec.ts` (new) — 8 specs
- `src/app/core/robinhood-mcp/robinhood-mcp-client.service.ts` — `getEarningsResults(symbol)`
- `src/app/core/robinhood-mcp/types/robinhood-mcp.types.ts` — `EarningsTiming`/`EarningsResult`
- `src/app/core/robinhood-mcp/robinhood-mcp-client.service.spec.ts` — 5 specs

Three axes ran in parallel: Standards, Spec, Thermo-nuclear (Dr. Reed). One major found and **remediated in-gate**; re-verified before verdict.

## Test results

| Suite | Result |
|---|---|
| `iv-metrics.service.spec` | 8/8 green |
| `robinhood-mcp-client.service.spec` | 128/128 green |
| Full suite (`npx jest`) | 346 suites / 22,380 tests — all green |
| `tsc --noEmit` | clean |

## Axis summaries

### Standards — PASS (post-remediation)

External contract verified live: callable names match deployed `onCall` exports; `{symbol,from,to,metrics?}` and `{sort?,dir?,minN?}` request shapes match BE `!== undefined` validation exactly; `getEarningsResults` envelope matches `ToolExecutionRequest.args` and the `ro-earn-res-01.json` capture (string EPS → `toNumber`, `am`/`pm` timing). Pattern fidelity to `promoteToTracked$`/`getPnlTradeHistory`/`rel-str-db-v2.service.spec` confirmed — `inCtx`/`defer`/no-zone-wrap/two-tier failure handling all replicated, no protection lost. Spec mocks verify the real SDK contract.

### Spec — PASS

All four task ACs **MET** — callable names + contract shapes + no `any`; `executeTool('get_earnings_results', {args:{symbol}})` with typed return; specs pin request shape → name → mapping → error propagation for all three methods; `RelStrDbV2Service` untouched, no BE files. Every TEST-plan target for this task covered; `toolError`-envelope and omitted-keys specs exceed plan minimum. Scope is exactly Task A — no creep (`AppRoutes.IV_RANK`/nav correctly absent, belong to #1798).

### Thermo-nuclear — held back by one major (remediated)

Dedicated `IvMetricsService` seam judged correct over god-service growth; thin wrappers earn their keep (typed end-to-end, centralized names, deliberate error policy). Test quality clean — external behavior, no `as any`/`fakeAsync`/`setTimeout`. The one major is below.

## Findings by severity

### Major — REMEDIATED IN-GATE

- **`getEarningsResults` fabricated defaults on wire drift** (`robinhood-mcp-client.service.ts`) — `year ?? 0`, `quarter ?? 0`, `date ?? ''`, and `timing`→`'pm'` silently coerced any non-`'am'` wire value, breaking this file's own `toNumber`→`null` and drift→`'unknown'`+warn conventions (`parseOrderState`/`parseOrderType`) and producing valid-looking rows from garbage. The timing case was load-bearing: `am`/`pm` determines which bar the marker lands on. **Remediation:** rows missing `report.date` or with `timing` outside `'am'|'pm'` are now skipped with `console.warn` (`normalizeOrders` precedent — an unplaceable marker is worse than an absent one, never silently); `year`/`quarter` typed `number | null` passing `toNumber` through; redundant `as EarningsTiming` dropped. New spec pins skip+warn for both drift kinds and `null` year/quarter on the surviving row.

### Minor — remediated

- **`getIvRank$` positional optional triple** (`iv-metrics.service.ts`) — `getIvRank$(undefined, undefined, 30)` call shape. Now `getIvRank$(params: GetIvRankRequest = {})` passing the contract type through verbatim; spec updated + a `minN: 0` pass-through pin added.
- **`metrics: []` sent verbatim** (`iv-metrics.service.ts`) — `if (metrics)` truthy check passed an empty whitelist; now `metrics?.length`.

### Minor — deferred (documented, non-blocking)

- **`getEarningsResults` bypasses the `ToolSpec`/`run`/`parseSpecResult` machinery** — same straggler status as `getPnlTradeHistory` (the only other inline-pattern method). A `*Spec` reframe would buy `executeBatch` for free; defer until a multi-symbol earnings surface needs it (none planned — the tool is one-symbol-per-call and markers fetch once per charted symbol).
- **Wire `not_found` list dropped** — the capture shows unresolvable symbols echo in `data.not_found`; the impl returns `[]` either way, so "unknown symbol" vs "no earnings" is indistinguishable. Acceptable for the marker seam (identical rendering); revisit if a consumer needs the distinction — easier now than post-consumer, flagged for #1800.

### Nits

- Callable-name spec pins go through the enum constant rather than the literal `'getIvMetrics'` — a typo'd enum value would pass green. Convention-consistent with the reference spec (`rel-str-db-v2.service.spec.ts` does the same); noted only.
- `robinhood-mcp-client.service.ts` ~1,350 lines — pre-existing size, +43 lines is coherent one-method-per-tool growth; tracked debt, not this task.
- `tap({error: console.error})` double-logs if the caller also logs — documented design choice (thin pass-through with a visible error surface); fine.

### Doc fixes made in-gate

- IMPL/TEST docs named `GetIvMetricsResponse`/`GetIvRankResponse` — the contract exports `IvMetricsResponse`/`IvRankResponse`; docs corrected, code was already right.
- IMPL doc `getIvRank$` signature updated to the object-param form.

## Second pass / convergence

Two passes. First pass surfaced the drift-fabrication major plus two minors (all remediated in-gate with spec pins) and confirmed axis-union coverage: every changed file reviewed, every error path (callable error, transport failure, `toolError`, malformed row, absent `results`) spec-pinned. Second pass found no new findings — converged.

## Verdict

**PASS** — all four ACs met, three axes clean post-remediation, full suite green. Deferred minors documented for downstream tasks (#1798 object-param caller; #1800 `not_found`/`ToolSpec` candidates).

## Acceptance-criteria trace

| AC | Verdict |
|---|---|
| `getIvMetrics$`/`getIvRank$` right callable names, contract shapes, no `any` | MET — names match deployed exports; request shapes verified against BE validation; generics typed on `@iv-metrics/contracts` |
| `getEarningsResults` → `get_earnings_results` with `{symbol}`, typed return | MET — envelope pinned in spec; `EarningsResult[]` mapping matches capture incl. string-EPS coercion |
| Specs pin request shape, mapping, error pass-through | MET — 13 specs across both files; exceeds TEST plan minimum |
| No `RelStrDbV2Service`/BE changes | MET — diff confirmed FE-only |
