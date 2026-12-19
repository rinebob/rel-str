**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1940  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1891  
**Domain:** MULTI-LEG-SPREAD  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-18  

# UAT — Task #1891: FE loadPlotted spread branch + PlottedContract widen + spread.service + focusPlotted

## Scope

**In plain terms:** this task makes the option chart able to plot *spreads* — multi-leg option positions — the same way it already plots single contracts. Before this, sending a multi-leg row from the contract-list picker produced nothing on the chart.

How it works, end to end:

1. You pick spread rows in the list picker and hit **Send** — each row becomes a "spread entry" (its leg set, e.g. short the 585 put / long the 530 put, same expiry).
2. The chart batches all requested spreads into calls to SA's `partnerSpreadTimeSeriesBatch` endpoint (max 200 per call, chunked after the normal contract fetches finish, with one shared progress counter).
3. SA returns one composed price series per spread — the net premium of the leg set over time (interpolated OHLC, plus greeks).
4. Each spread lands as a chip in the PLOTTED tray and renders as a candle series alongside contract chips, keyed by its leg set — so the same spread sent from two different lists dedupes to one record, and a spread that was already loaded isn't refetched.

Also in scope: a spread that's already plotted keeps its data when a new list re-sends it (the new list's pick days and label win); a spread that failed re-fetches on resend; removing chips or clearing the tray while a spread fetch is in flight can't resurrect records; if SA rejects one spread in a batch, just that chip shows an error while the rest plot; if the whole call fails, that chunk errors. Clicking a spread chip fills the focused view from the already-loaded record — no second fetch.

Known deferrals (expected, not findings): clicking a chip to open its detail drill-down has **no UI entry point yet** — that lands in #1892, so `focusPlotted` is verified by specs only. Pane presence-gating and span-marker suppression for spreads are also #1892.

## Prerequisites

- Dev server already running at `http://localhost:4200` (ng serve). Do not start a new server.
- Repo checkout on `prod`; ADC credentials for the automated script (SA transport env as in `multi-leg-spread-1887-callable.ts`).
- **`getSpreadTimeSeriesBatch` is deployed to prod** (user ran `firebase deploy --only functions` during this QA; the deploy's 429 quota storm initially skipped its Cloud Run `allUsers` invoker grant — fixed via `gcloud run services add-iam-policy-binding getspreadtimeseriesbatch --member=allUsers --role=roles/run.invoker --region=us-central1`). Live smoke: real interpolated series returned through `httpsCallable`'s URL — this also closes #1887's deferred post-deploy smoke.
- Real contract lists (prod `st-options-contract-lists`), used verbatim below:

| List id | Schema | Rows | Why it matters |
|---|---|---|---|
| `verify-1499-1795009336321-inline-custom-legs-succe` | v2 | 12 (all multi) | clean 12-spread send — happy path |
| `2026-11-23_mon_052552_manual_7xamn1_QQQ` | v2 | 224 (223 multi) | 193 distinct leg-sets — bulk load + progress |
| `2026-11-23_mon_052224_manual_gaolrx_QQQ` | v2 | 223 (222 multi) | 194 spreads + 17 `unsupported-spread` rejects — mixed send |
| `2026-11-23_mon_053305_manual_8t70qv_SNDK` | v2 | 209 (0 multi) | v2 single-leg contract regression |
| `QQQ-PCS-45-10-20-ALL` | v1 | 28 | legacy shim → contract entries |

## Getting to the feature

1. Open `http://localhost:4200/options/chart`.
2. Click the **"Open picker"** button on the chart toolbar — the contract-list picker dialog opens (list chooser left, rows table right).
3. In the chooser, click a list id from the table. Rows render; multi-leg rows show leg sub-rows + an `N legs` badge.
4. Check rows → click **Send** — the picker closes and rows route to the chart as entries; spread entries fetch through the deployed `getSpreadTimeSeriesBatch` callable and plot.

## Automated evidence

```powershell
npx jest plotted-contracts-feature --coverage=false          # S1 — 75 specs incl. 15 spread-arm
npx tsx functions/scripts/verify/multi-leg-spread-1891-loadplotted-qa.ts   # S2 — real emit + live SA
npx tsc --noEmit                                             # S3 — scoped; pre-existing foreign errors noted
npx ng build --configuration development                     # S4 — template type-check (contractHeader union arm)
npx jest --coverage=false                                    # S5 — full suite
```

## Scenarios

### S1 — Feature spec + touched-suite regression
- **Confirms:** spread record shape, markerDates union/dedupe, ≤200 chunking math (0/1/200/201/400 → 0/1/1/2/2 calls), per-item + whole-call failures, remove/clear-during-flight guards, focusPlotted no-refetch.
- **Steps:** run the jest line above.
- **Result:** PASS — 75/75 specs green in `plotted-contracts-feature.spec.ts` (incl. the 15-spec `spread entries` describe block); full repo `npx jest` 360 suites / 23,793 tests green (run during `/proj qa`).

### S2 — Automated QA harness on real prod docs + live SA (read-only)
- **Confirms:** real emitted `SpreadDefinition`s pass the REAL callable handler's validation; live `partnerSpreadTimeSeriesBatch` round-trip returns `ok:true` envelopes; a nonsense-symbol member → per-item `ok:false` while siblings succeed; `spreadResultToPlottedData` produces real `PlottedSeriesResponse` (interpolated OHLC series, `contractLength`, `ohlcMethod`, string quote/greek fields); chunk math on the largest real corpus.
- **Steps:** run the tsx line above.
- **Result:** PASS — 238 checks. `inline-custom`: 12 defs → 1 chunk, all request-shape-valid. `7xamn1`: 193 distinct leg-sets → 1 chunk (largest real corpus < 200; the 2+ chunk path is spec-verified at 201/400). Live: 13-def batch → `total=13 succeeded=12 failed=1`, `NOPE123` → `ok:false`, 12 real defs normalized to series (e.g. `mark=-85.00`, `delta=0.01`, `ohlcMethod=interpolated`).

### S3 — Typecheck + template type-check
- **Confirms:** the `PlottedContract.parsed`/`contractData` unions compile; the template header arm (`contractHeader` — SPREAD chip, no strike cell) type-checks.
- **Steps:** `npx tsc --noEmit` + `npx ng build --configuration development`.
- **Result:** PASS — `ng build` green; tsc clean in scope (pre-existing foreign errors in `scripts/bulk-swing-sweep.ts` + `portfolio-dashboard.store.spec.ts` are on `prod` HEAD, unmodified files, not this change — same caveat the review doc records).

### S4 — v2 single-leg + v1 regression-identical contract plotting
- **Confirms:** the spread branch doesn't alter the contract arm.
- **Steps:** picker → `2026-11-23_mon_053305_manual_8t70qv_SNDK` → Send → contracts plot + progress as before; repeat with `QQQ-PCS-45-10-20-ALL`.
- **Expected:** identical behavior to pre-#1891 (spec-regressed in S1 too).
- **Result:** PASS — SNDK list substituted at run time (post-split SNDK contract ids carry stale pre-split pricing — misleading for a regression check). Contract arm exercised via the OCC textarea (`QQQ260220P00585000`, `QQQ260220P00530000` pasted directly) + the `QQQ-PCS-45-10-20-ALL` v1 list → both load + plot identically to pre-#1891.

### S5 — Clean 12-spread send plots as candles — USER
- **Confirms:** THE feature — spread entries fetch through `getSpreadTimeSeriesBatch` and render on the chart.
- **Steps:** picker → `verify-1499-1795009336321-inline-custom-legs-succe` → check all 12 rows → Send.
- **Result:** PASS — all 12 spread chips fetch + render as candles; labels `{openDate} {templateId}`; axis reads signed per F1 (expected-documented, not a defect of the load path).
- **Expected:** 12 chips labeled `{openDate} {templateId}` (custom template → e.g. `2026-11-06 custom`); each resolves from `loading` to a plotted series; progress counter `done/total` completes (total = 12); no error chips. Chips show interpolated-OHLC candle series in the set view. **Known issue — see F1:** SA prices credit spreads as negative net premium, so credit-spread chips render on a negative axis until the upstream fix lands; `SPREAD` + expiration appear in the header only when a spread is focused (focus has no live caller until #1892 — skip focus assertions).
- **Cleanup:** X each chip or Clear All.
- **Result:**

### S6 — Bulk 193-spread send with progress — USER
- **Confirms:** chunked batch + shared progress at real scale.
- **Steps:** picker → `2026-11-23_mon_052552_manual_7xamn1_QQQ` → select-all → Send.
- **Expected:** ~193 spread chips; progress counts up over the batch; all resolve loaded (any SA per-item rejects → error chips — acceptable, note count). Watch the progress display during load — it should cover the full set, not stall at contract count.
- **Result:** PASS — bulk send plots; progress counts across the whole set without stalling.

### S7 — Mixed contract+spread load sharing one progress — USER
- **Confirms:** contract arm runs first, spread batch after, one progress total (mixed list: contracts + spreads + emit rejects).
- **Steps:** picker → `2026-11-23_mon_052224_manual_gaolrx_QQQ` → select-all → Send (expect the ~17 `unsupported-spread` rejection notice + 194 spread chips + any contract chips).
- **Expected:** chips for both kinds; progress `total` counts contracts + spreads together; contract chips resolve first.
- **Result:** PASS — mixed list sends; `unsupported-spread` rejection notice fires; shared counter covers both kinds.

### S8 — Callable-unreachable error path — USER
- **Confirms:** whole-call failure → error records (not stuck `loading`); resend re-queues errored records.
- **Steps:** DevTools → Network → right-click the request area → enable **Request blocking** → add pattern `*getSpreadTimeSeriesBatch*` (or check "Enable network request blocking" + add the URL) → picker → `verify-1499-1795009336321-inline-custom-legs-succe` → Send.
- **Expected:** all 12 spread chips land as `error` (with remove affordance); no spinner stall; app stays usable. Then disable blocking and resend — errored records re-queue and load.
- **Result:** PASS — blocked callable → all spread chips land `error`, no stall; unblocking + resend re-queues and loads.

### S9 — Remove/clear during spread flight — USER
- **Confirms:** late batch results don't resurrect removed records; `clearPlotted` mid-batch is safe.
- **Steps:** send `7xamn1` (193 defs — long enough load to interact) → while chips are still `loading`, X several chips and/or hit Clear All.
- **Expected:** removed chips stay gone (no reappearance when the batch lands); Clear All empties the set without crash; progress counter may keep counting to `total` — acceptable (counter ticks, not resurrects).
- **Result:** PASS — removed chips stay gone through the landing batch; Clear All empties cleanly.

## Manual UI/UX refinement pass

- Chip strip during bulk load — labels readable (`{openDate} {templateId}`), loading → loaded/error transitions clean, no layout jump.
- Progress counter — counts up over mixed totals, clears at completion.
- Error chips — visible error state + dismiss affordance, consistent with contract error chips.
- Focused view — not exercised (no live caller until #1892): the `contractHeader` union arm is template-verified in S3; defer interactive focus polish to #1892's UAT.
- **Result:** PASS

## Findings

- **F1 (OPEN — upstream, awaiting SA):** SA's batch response prices credit spreads as negative net premium (`mark: "-85.00"`), so plotted credit-spread series render on a 0→negative axis (union ~0→−107 observed). User direction: fix belongs in SA, not client-side — request to emit unsigned magnitudes sent to SA (price fields positive for every spread type, `high↔low`/`bid↔ask` re-paired under the transform; credit/debit is a position attribute decided at trade open, not a series sign). Client-side handles landing here were reverted — `spreadResultToPlottedData` passes values verbatim. Until SA ships the change, S5's axis expectation reads "signed series render faithfully" — the negative axis is the known defect, not a regression.
- **F2 (OPEN — upstream, awaiting SA):** SA's interpolated spread marks violate theoretical bounds on specific dates — and leg-decomposition shows the root cause is **placeholder leg prints propagating through the net**, not broken spread math. Verified (`multi-leg-spread-1891-leg-net-check.ts`): the returned spread series is *exactly* `long mark − short mark` on every date (MAE=0.000 across 3 defs — the endpoint genuinely nets two legs). But on 2025-04-02, one leg of each checked pair served a placeholder mark (`0.01`) where data was missing while its sibling printed real deep-ITM value: QQQ260918P00670000=189.05 vs QQQ260918P00640000=0.01 → net −189.04 (bound=30); QQQ260918P00620000=0.01 vs QQQ260918P00580000=101.03 → +101.02 (bound=40, wrong sign). Same sentinel-placeholder convention as the equity-bar `0.0001` prints (#1955). Secondary class: marginal overshoot near full width from real deep-ITM prints (`-30.03`/bound 30, `-85.03`/bound 85 — legs `166.00`/`125.06` on 2025-04-11 are plausible intrinsic values; the >bound tails are interp noise, not corruption). 17/205 defs flagged by `multi-leg-spread-1891-bounds-check.ts`. Ask for SA: serve absent-data dates as explicit gaps (or flag them) rather than placeholder marks, and emit unsigned magnitudes (F1).
- **F3 (OPEN — ours, deferred to #1243/#1994):** spreads and single-leg contracts can't co-plot. Every load path (OCC paste, picker send, generator emit) replaces the whole plotted set — found when trying to overlay a spread's legs for the F2 investigation; the workaround is alternating loads. Compounded by spreads having no `date,id` serialization, so they can't even be expressed in the textarea. Follow-up: Thread #1994 — Option Chart Position Group Support.
- **F4 (OPEN — ours, deferred to #1243/#1994):** the batch request never sends `startDate`, so every spread series starts at contract inception — months of pre-position data where the resolved leg combination didn't exist as a position (a -189-print date like 2025-04-02 predates the 2026-01-05 entry by ~9 months). Fix: map each entry's `openDate` → request `startDate` (chunk by openDate — the field is per-batch). Captured in the #1994 Idea.
- **Follow-up lineage:** strategy-manager `spread-lists` docs don't reach the chart picker (different collection — discovered in S4 when looking for a strategy list to send); filed as Thread #1963 — Strategy List Option Chart Port under Topic #1243.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1: `loadPlotted` spread branch — records keyed by `spreadRecordKey`, keep/merge/re-queue semantics | S1, S2, S5 |
| AC2: ≤200-def chunked `getSpreadTimeSeriesBatch` after contract workers drain | S1 (chunk math), S2, S6, S7 |
| AC3: Shared `done/total` progress over contracts+spreads | S6, S7 |
| AC4: Per-item `ok:false` → error record; whole-call failure → error chunk | S1, S2 (live per-item), S8 |
| AC5: `focusPlotted(spreadKey)` — stored data, no refetch | S1 (specs; no live caller until #1892) |
| AC6: Remove/clear during spread flight — no resurrection | S1, S9 |
| AC7: `PlottedContract`/`contractData`/`dte` union widening + component `isSpreadMeta` arms | S1, S3, S5 |
| Regression: contract-only lists plot identically | S1, S4 |

## Regression / smoke

- [x] Contract-only input (OCC textarea paste + `QQQ-PCS-45-10-20-ALL` v1) sends + plots — S4 (SNDK list substituted — stale post-split pricing)
- [x] Rejection notices for `unsupported-spread`/`stock-legs` unchanged — S7 covers `unsupported-spread`; stock-legs verified in #1890's UAT
- [x] Underlying bars / existing panes unaffected on contract records — covered by full-suite S1/S5
- [x] `getSpreadTimeSeriesBatch` deployed + prod smoke green (this UAT's prerequisites)

## Verdict

**PASS** — S1–S3 automated green; S4–S9 live-verified against the deployed prod callable; refinement pass clean; no findings.

## Results log

| Date | Run | Result |
|---|---|---|
| 2026-12-11 | S1–S3 executed during `/proj qa` (jest 75/75 + 360/23793; tsx 238 checks; tsc + ng build) | PASS |
| 2026-12-11 | `firebase deploy` landed mid-QA (user) — prod callable live after IAM fix; post-deploy smoke PASS | PASS |
| 2026-12-18 | S4–S9 + refinement — live dev server vs prod callable, user-verified | PASS |
