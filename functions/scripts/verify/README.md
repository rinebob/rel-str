# Verification Scripts

Permanent, on-demand scripts that verify BE pipeline stages against real behavior.
These are NOT part of the test suite — they are deliberate, manual invocations.

## Running

Run all verification scripts in order:
```
cd functions
npx tsx scripts/verify/run-all.ts
```

Run a single task's scripts:
```
cd functions
npx tsx scripts/verify/{script-name}.ts
```

## Index

| Task | Script | Pipeline stage | Guide |
|---|---|---|---|
| #257 | `strat-lib-257-compute.ts` | Return computation + metrics | [strat-lib-257.md](strat-lib-257.md) |
| #258 | `strat-lib-258-comparison.ts` | Script runner pipeline (Firestore → compute → JSON) | [strat-lib-258.md](strat-lib-258.md) |
| #268 | `indicator-lib-268-engine.ts` | Std Dev Lines engine (golden values + Firestore → compute → validate) | [indicator-lib-268.md](indicator-lib-268.md) |
| #876 | `indicator-lib-876-engine.ts` | ST Trigger Bands engine (Firestore bars -> compute -> reference parity + invariants) | [indicator-lib-876.md](indicator-lib-876.md) |
| #877 | `indicator-lib-877-callable.ts` | Trigger Bands in the indicator series (Firestore bars -> computeSymbolIndicatorSeries -> filterResponse, payload cost) | [indicator-lib-877.md](indicator-lib-877.md) |
| #561 | `paper-trading-ledger-561.ts` | fill → ledger → Firestore atomic write | [paper-trading-ledger-561.md](../../../scripts/verify/paper-trading-ledger-561.md) |
| #562 | `paper-trading-engine-migration-562.ts` | legacy options-strategy-* → `paper-trading/{anchor}/items` migration + P&L parity | [paper-trading-engine-migration-562.md](../../../scripts/verify/paper-trading-engine-migration-562.md) |
| #563 | `paper-trading-exit-eval-563.ts` | nightly variant eval → governing fill / mark-gap tolerance | [paper-trading-exit-eval-563.md](../../../scripts/verify/paper-trading-exit-eval-563.md) |
| #564 | `paper-trading-signal-order-564.ts` | signal-order → paperSignalOrder → noon fill pass (needs RH MCP OAuth) | [paper-trading-signal-order-564.md](../../../scripts/verify/paper-trading-signal-order-564.md) |
| #565 | `paper-trading-read-apis-565.ts` | generalized stats pass + read callables | [paper-trading-read-apis-565.md](../../../scripts/verify/paper-trading-read-apis-565.md) |
| #1562 | `paper-trading-stats-src-scopes-1562.ts` | stats pass `src-{source}` scope family — doc ids, canonical shape, src-* ⇄ all partition invariant (real pass, needs ADC) | inline usage in script header |
| #1563 | `paper-trading-stats-increments-1563.ts` | ledger stats-increment seam — real entry/exit/settle transitions move `stats-all`/`src-*` counters intraday; mints missing scope docs with all 8 counters; self-heals via recompute (seeds + deletes MANUAL trades, needs ADC) | inline usage in script header |
| #666 | `paper-trading-cancel-666.ts` | PENDING→CANCELLED txn seam + cancel guards | [paper-trading-cancel-666.md](../../../scripts/verify/paper-trading-cancel-666.md) |
| #667 | `paper-trading-close-667.ts` | OPEN→CLOSED at live RH quote (needs RH MCP OAuth) | [paper-trading-close-667.md](../../../scripts/verify/paper-trading-close-667.md) |
| #676 | `paper-trading-signal-marks-676.ts` | nightly marks on signal-source trades → governing stops evaluable | [paper-trading-signal-marks-676.md](../../../scripts/verify/paper-trading-signal-marks-676.md) |
| #720 | `paper-trading-signal-settlement-720.ts` | expired signal option legs settle — worthless / intrinsic | [paper-trading-signal-settlement-720.md](../../../scripts/verify/paper-trading-signal-settlement-720.md) |
| #983 | `paper-trading-eod-close-983.ts` | signal-trade marks[date] vs SDS official close (read-only drift report) | inline usage in script header |
| #983 | `sds-consumer-dispatch.ts` | replay the nightly settlement chain on demand — enqueues `{consumer, marketDate}` onto `sdsConsumerDispatch` (QA re-dispatch path; writes via the normal chain) | inline usage in script header |
| ~~#1000~~ | ~~`data-pipeline-st-signals-dual-write-1000.ts`~~ | retired at #1019 ship — legacy symbols parent archived + deleted | — |
| ~~#1001~~ | ~~`data-pipeline-st-signals-backfill-1001.ts`~~ | retired at #1019 ship — legacy symbols parent archived + deleted | — |
| #1002 | `data-pipeline-st-order-tickets-1002.ts` | st-order-tickets canonical-shape audit — id prefix vs mode, origin/state/terms axes, state↔field coherence (read-only, needs ADC) | inline usage in script header |
| ~~#1003~~ | ~~`data-pipeline-st-order-tickets-migration-1003.ts`~~ | retired in #1013 — legacy order-intents deleted | — |
| ~~#1006~~ | ~~`data-pipeline-st-strategy-instances-1006.ts`~~ | retired in #1013 — legacy anchors deleted | — |
| ~~#1007~~ | ~~`data-pipeline-collection-renames-1007.ts`~~ | retired in #1013 — renamed legacy roots deleted | — |
| ~~#1008~~ | ~~`data-pipeline-config-lists-1008.ts`~~ | retired in #1013 — legacy config/list roots deleted | — |
| ~~#1009~~ | ~~`data-pipeline-decisions-retirement-1009.ts`~~ | retired in #1013 — sweeper + collections deleted | — |
| #1010 | `data-pipeline-run-jobs-ttl-1010.ts` | st-run jobs TTL — sweeper export + per-run createdAt-predicate check + eligible/retained census by root + foreign census (read-only, needs ADC; backlog WARN expected until purge-st-run-jobs-1010 --apply) | inline usage in script header |
| ~~#1011~~ | ~~`data-pipeline-new-list-1011.ts`~~ | retired in #1013 — legacy list root deleted (dual-root census is single-root now) | — |
| #1013 | `data-pipeline-legacy-roots-1013.ts` | legacy-roots inventory + legacy⇄canonical parity before archive+delete — FAIL lists doc ids that would be lost (read-only, needs ADC) | inline usage in script header |
| ~~#1019~~ | ~~`data-pipeline-st-signals-readers-1019.ts`~~ | retired at #1019 ship — served its pre-delete gate; legacy symbols parent deleted | — |
| ~~#1159~~ | ~~`data-pipeline-st-runs-symbols-1159.ts`~~ | retired at #1019 ship — legacy runs + symbols parents deleted | — |
| ~~#1158~~ | ~~`data-pipeline-analysis-anchors-1158.ts`~~ | retired at #1158 ship — legacy analysis anchors archived + deleted | — |
| #1073 | `paper-trading-analysis-1073-contracts.ts` | analysis contracts — path helpers, manifest⇄schema bijection, dataset-index + slice doc round-trip on real Firestore (writes+deletes two verify-1073-* probe docs, needs ADC) | [paper-trading-analysis-1073.md](paper-trading-analysis-1073.md) |
| #1074 | `paper-trading-analysis-1074-csv-codec.ts` | CSV codec — serialize→parse round-trip on real live trades, manifest-order header, byte-identical determinism, no literal-marker cells (read-only) | [paper-trading-analysis-1074.md](paper-trading-analysis-1074.md) |
| #1076 | `paper-trading-analysis-1076-dataset-writer.ts` | dataset writer + callable — validation, generating→ready/failed index lifecycle on real Firestore, real GCS upload + byte readback, enqueue seam (writes+deletes verify-1076-* probes, needs ADC) | [paper-trading-analysis-1076.md](paper-trading-analysis-1076.md) |
| #1077 | `paper-trading-analysis-1077-live-snapshot.ts` | live snapshot dry-run — every trade → one row, cohort split, ind.*/strength.*/excursion sanity on real prod (read-only, no writes) | [paper-trading-analysis-1077.md](paper-trading-analysis-1077.md) |
| #1079 | `paper-trading-analysis-dataset.ts` | consolidated relay — live dry-run via the real pass (collector writeDataset) + AMAT replay parity vs checked-in prototype CSV on a frozen bar window + full-history baseline (read-only, needs ADC) | [paper-trading-analysis-dataset.md](paper-trading-analysis-dataset.md) |
| #724 | `paper-trading-engine-settlement-724.ts` | engine settlement retries missed nights + weekend-expiry walk-back | [paper-trading-engine-settlement-724.md](../../../scripts/verify/paper-trading-engine-settlement-724.md) |
| #1247 | `paper-trading-engine-open-1247.ts` | open-pass ladder — new leg per cadence despite prior opens; same-day idempotent; maxOpenPositions cap; canonical stats-all restored | [paper-trading-engine-open-1247.md](../../../scripts/verify/paper-trading-engine-open-1247.md) |
| #669 | `paper-trading-trade-exits-669.ts` | composed exit seam — prod seeding audit + governingVariant resolution + seed guards + cancel/close guards | [paper-trading-trade-exits-669.md](../../../scripts/verify/paper-trading-trade-exits-669.md) |
| #766 | `screenshot-capture-766-render.ts` | render model → SVG (fixture render + structural checks + browser artifact) | [screenshot-capture-766.md](screenshot-capture-766.md) |
| #767 | `screenshot-capture-767-assemble.ts` | symbol-data bars → indicator series → render model → SVG (real-data end-to-end) | [screenshot-capture-767.md](screenshot-capture-767.md) |
| #768 | `screenshot-capture-768-callable.ts` | callable handler → assemble → render → real bucket write + error contract | [screenshot-capture-768.md](screenshot-capture-768.md) |
| #769 | `screenshot-capture-769-rasterize.ts` | PNG sibling per SVG — resvg rasterize → bucket PNG (signature/dims/contentType) | [screenshot-capture-769.md](screenshot-capture-769.md) |
| #844 | `screenshot-capture-844-contracts.ts` | `groupId` → `{symbol}/{group}/` path level + strategy `positionType` tags → real bucket write | [screenshot-capture-844.md](screenshot-capture-844.md) |
| #848 | `screenshot-capture-826-lifecycle.ts` | lifecycle intake end-to-end — seeded carrier → capture → `capturedEvents` manifest + `st-screenshots` index → dedup no-op | [screenshot-capture-826.md](screenshot-capture-826.md) |
| #1141 | `rh-scanner-recipes-1098.ts` | every SCANNER_RECIPES recipe → live `preview_scan` — result/row-shape tripwire + column-key coverage WARN (read-only, needs local RH MCP session) | inline usage in script header |
| #1430 | `options-replay-single-symbol-1430.ts` | single-symbol run model audit — runs (scalar symbol, no counters), list keyed at docId == runId, results keyed `{runId}_{exitId}`; legacy multi-symbol docs WARN as migration candidates (read-only, needs ADC) | [options-backtest-selection-replay-1430-single-symbol.md](../../../scripts/verify/options-backtest-selection-replay-1430-single-symbol.md) |
| #1437 | `options-auth-guard-1437.ts` | auth-boundary probe — anonymous/garbage-token → 401 UNAUTHENTICATED, minted token → INVALID_ARGUMENT; all four options callables (post-#1437 deploy) | [options-auth-guard-1437.md](options-auth-guard-1437.md) |
| #1444 | `st-auth-guard-1444.ts` | auth-boundary probe — anonymous/garbage-token → 401 UNAUTHENTICATED, minted token → per-callable expectation; all five st-cloud-function callables (post-#1444 deploy) | [st-auth-guard-1444.md](st-auth-guard-1444.md) |
| #1401 | `pick-doc-404-semantics-1401.ts` | pick-doc 404 semantics vs live SA — happy path, shard-gap `NOT_FOUND` skip, bogus-endpoint infra-404 propagation (read-only, needs impersonation/ADC) | [pick-doc-404-semantics-1401.md](pick-doc-404-semantics-1401.md) |
| #878 | `indicator-lib-878-pine-parity.ts` | static audit — rb-st-trigger-bands.pine cleanup (no cruft) + engine-parity contract (gated arming, breakout-only envelope dots); read-only, no env | [indicator-lib-878-pine-parity.md](indicator-lib-878-pine-parity.md) |
| #873 | `indicator-lib-873-pine-parity.ts` | static audit — rb-st-anchored-vwap.pine causal contract (draw-from-trigger, scan-back, supersession reconciliation, budgets, fix-set pins); read-only, no env | [indicator-lib-873-pine-parity.md](indicator-lib-873-pine-parity.md) |
| #1431 | `options-analysis-all-otm-1431.ts` | expired-fields probe — intrinsic↔ITM invariant per record, ITM/OTM census per doc, nearest-the-money recompute vs the worker's underlying-close source (read-only, needs ADC) | inline usage in script header |
| #1491 | `options-replay-leg-contracts-1491.ts` | run-doc `getRun` inputs (templateId/startDate on every run) + `legToPickDocCoordinate` registry parity + persisted `pickDocMeta.coordinate` chain (read-only, needs ADC) | [options-replay-leg-contracts-1491.md](options-replay-leg-contracts-1491.md) |
| #1492 | `options-replay-template-registries-1492.ts` | two-registry audit — shape structure/bands on-grid + unique ids + migration parity (4 legacy verbatim) + every prod run's templateId resolves via `getReplayTemplate` and `getReplayVariant` (read-only, needs ADC) | [options-replay-template-registries-1492.md](options-replay-template-registries-1492.md) |
| #1493 | `options-replay-position-rows-1493.ts` | v1→v2 narrowing audit — every prod list doc's pick rows narrow field-for-field to position legs via `v1ListDocToV2`; markers gain `legMisses`; `repeatsPrevious` normalized across gaps (read-only, needs ADC) | [options-replay-position-rows-1493.md](options-replay-position-rows-1493.md) |
| #1498 | `options-replay-start-forms-1498.ts` | `startReplay` three-form resolution + `variantSnapshot` stamping + rejection matrix — DRY stage is fake-deps/no-credentials (run-all safe); `--live` submits real runs via prodDeps (needs ADC + `GOOGLE_CLOUD_PROJECT=rel-str`) | [options-replay-start-forms-1498.md](options-replay-start-forms-1498.md) |
| #1499 | `options-replay-worker-1499.ts` | `runReplayPermutation` multi-leg data path — snapshot → per-leg pick-doc fetch → atomic position rows → `schemaVersion:2` + `legMetas[]` (DRY fake-deps, run-all safe); `--live` real SA fetch + Firestore writes via prodDeps | [options-replay-worker-1499.md](options-replay-worker-1499.md) |
| #1500 | `options-analysis-position-1500.ts` | `runReplayAnalysis` leg-aware path — v1→v2 narrowing → per-leg series fetch → signed net series (freeze, nearest-living dte, stock legs) → position records (DRY fake-deps, run-all safe); `--live` real SA fetch + Firestore writes via prodDeps | [options-analysis-position-1500.md](options-analysis-position-1500.md) |
| #1501 | `options-engine-eod-selection-1501.ts` | `runEodSelectionPass` on the shared coordinate selector — signed-delta argmin in nearest-DTE expiry, no-contract/tolerance → null, malformed-candidate rejection, quote mapping, concrete-dte id segments (DRY fake-chain, run-all safe); `--live` real SPY chain fetch + real instance doc validate/normalize | [options-engine-eod-selection-1501.md](options-engine-eod-selection-1501.md) |
| #1502 | `options-engine-expression-fill-1502.ts` | `runExpressionFillPass` on the shared coordinate selector — nearest-DTE expiration (no band), signed-delta argmin, fill = RH quote mark, unpriceable pick → no_contract skip, empty-chain skip (DRY fake-chain, run-all safe); `--live` real SPY chain via KMS session + pass≡selector parity | [options-engine-expression-fill-1502.md](options-engine-expression-fill-1502.md) |
| #1503 | `options-simulator-deprecation-1503.ts` | legacy simulator deprecation — superseded marker (Selection Replay + Backtest Analytics, #1240/#1266/#1270; retained, do not extend) on runBacktestSimulation + stBacktestPermutation callable; callers/signature/re-export intact (static source assertions, no env) | [options-simulator-deprecation-1503.md](options-simulator-deprecation-1503.md) |
| #1573 | `paper-trading-curated-contracts-1573.ts` | curated-trade contract surface — variant set + policy marker + SDS_BARS + batch bounds + live⇄mint id determinism + dedupe⇄occurrence layout trap (read-only, no env) | [paper-trading-curated-contracts-1573.md](paper-trading-curated-contracts-1573.md) |
| #1574 | `paper-trading-curated-exit-engine-1574.ts` | curated exit engine — ma-close/target grammar + evaluators + variantLevel + independent closers + selectGoverningRun policy + smaAt (read-only, no env) | [paper-trading-curated-exit-engine-1574.md](paper-trading-curated-exit-engine-1574.md) |
| #1575 | `paper-trading-backfill-signal-trade-1575.ts` | curated signal mint — deterministic sig-origin ids + SDS_BARS entry + one-commit backfill + ledger close + dedupe + callable auth/cap (fixture mint through the real ledger, no env) | [paper-trading-backfill-signal-trade-1575.md](paper-trading-backfill-signal-trade-1575.md) |
| #1576 | `paper-trading-ledger-ops-1576.ts` | ledger ops — deleteTradeCascade (trade+rq+pap_* gone, signal-scoped, idempotent) + deletePaperTrades buckets + ingest curated dims + SECONDARY admit (fixture through real seam/pass, no env) | [paper-trading-ledger-ops-1576.md](paper-trading-ledger-ops-1576.md) |
| #1649 | `paper-trading-signal-review-contracts-1649.ts` | signal-review contract surface — signalReview doc id + pick mapper literal + occurrence-id layout + dedupe⇄occurrence non-interchangeability (read-only, no env) | [paper-trading-signal-review-contracts-1649.md](paper-trading-signal-review-contracts-1649.md) |
| #1650 | `paper-trading-signal-review-callables-1650.ts` | signal-review callables — bundle mapping/dedupe-join/stamp semantics + queue union/ownerUid (DRY fixture deps; `--live` prod deps + real Firestore stamp) | [paper-trading-signal-review-callables-1650.md](paper-trading-signal-review-callables-1650.md) |
| #1651 | `paper-trading-groom-legacy-trades-1651.ts` | legacy signal-trade wipe — census classification (cohort/group/ticket skipped), dry no-delete, apply batching, idempotent re-run (DRY fixture deps; `--live` real census, `--apply` the real wipe + zero-eligible post-check) | [paper-trading-groom-legacy-trades-1651.md](paper-trading-groom-legacy-trades-1651.md) |
| #1652 | `paper-trading-signal-review-retire-1652.ts` | auto-mint retire — gate discrimination (disabled→skipped/disabled, enabled→ready) + `enabled==false` + zero legacy SIGNAL residue + real gate skips (DRY fixture deps; `--live` needs ADC, read-only) | [paper-trading-signal-review-retire-1652.md](paper-trading-signal-review-retire-1652.md) |
| #1658 | `rh-mcp-refresh-lease-1658.ts` | refresh-lease port on real Firestore — acquire/deny/release + holder fencing + expired-TTL takeover + currentRevision on the real doc; scratch lease doc, credential doc untouched (needs ADC, no KMS key) | [rh-mcp-refresh-lease-1658.md](rh-mcp-refresh-lease-1658.md) |
| #1675 | `indicator-lib-ibs-1675.ts` | IBS contract surface — `@st/ibs` alias resolution, IBS formula/degenerate-range literals, daily ET-time + weekly weekday availability (injected `now`), real wall-clock agreement (no ctx) | [indicator-lib-ibs-1675.md](indicator-lib-ibs-1675.md) |
| #1678 | `ibs-trend-rider-filter-1678.ts` | IBS filter on real symbol-data bars — candidates vs emitted vs suppressed per V1/V2 × D/W, bound/subset/recorded-ibs invariants, `--symbol`/`--threshold` args (needs ADC, read-only) | [ibs-trend-rider-filter-1678.md](ibs-trend-rider-filter-1678.md) |
| #1727 | `indicator-lib-shared-engine-1727.ts` | Shared engine parity on real symbol-data bars — BE emit wrappers ≡ raw shared detectors + partitionByIbs per V1/V2 × D/W × uptick/zero-cross; partition completeness, detector filter-agnostic, record-ibs invariants (needs ADC, read-only) | [indicator-lib-shared-engine-1727.md](indicator-lib-shared-engine-1727.md) |
| #1728 | `indicator-marker-path-ibs-1728.ts` | Marker-path IBS partition on real symbol-data bars — computeSymbolIndicatorSeries dotMarkers.zoneV* {emitted,suppressed}; emitted == strategy-path emitted parity, suppressed-bound/real-ibs/alignment invariants (needs ADC, read-only) | [indicator-marker-path-ibs-1728.md](indicator-marker-path-ibs-1728.md) |
| #1676 | `indicator-lib-1676-pine-parity.ts` | Pine IBS filter static audit — inputs/defaults, formula + zero-range, Sunday→7 weekly normalization, timenow activation, emit/suppressed partition, emission-only state latching, ghost wiring, zero-cross unfiltered | [indicator-lib-1676-pine-parity.md](indicator-lib-1676-pine-parity.md) |
| #1695 | `gh-lifecycle-issue-map-1695.ts` | issue-number map — index emit + tree sync + resolveLifecycleIssue (DRY fixture deps; `--live` real parent-chain walk + seeded doc read) | [gh-lifecycle-issue-map-1695.md](gh-lifecycle-issue-map-1695.md) |
| #1714 | `strat-manage-settlement-1714.ts` | position-grain settlement sweep — zombie (no-instance) + signal-disjoint + multi-leg partial-assignment + held-shares mark on real SDS closes (scratch docs, needs ADC) | [strat-manage-settlement-1714.md](strat-manage-settlement-1714.md) |
| #1715 | `strat-manage-exit-scan-1715.ts` | 2 PM scan → EOD finalizer — fresh/terminal prior carry (no duplicate eval), SA-series fallback, settled-position finalize (series + intrinsic), orphan carry, same-day idempotence (scratch docs, needs ADC) | [strat-manage-exit-scan-1715.md](strat-manage-exit-scan-1715.md) |
| #1821 | `indicator-lib-1821-fold-conformance.ts` | 2D same-series fold conformance — FE chart-store series (literal `fetchSymbolBars` replica) vs BE `getCachedBarsFromSymbolData` full history: identical first bar + folded pair end-date set on SPY/QQQ/MSFT; self-test legs prove FAIL-loud (needs ADC, read-only) | [indicator-lib-1821-fold-conformance.md](indicator-lib-1821-fold-conformance.md) |
| #1824 | `indicator-lib-1824-twoday-response.ts` | twoDay response block on live `symbol-data` — folded-series index alignment + pair end-dates, zone gate ⇒ partitioned `2D_*` dotMarkers, weekly HTF window, `filterResponse` opt-in via `ChartInterval.TWO_DAY` (needs ADC, read-only) | [indicator-lib-1824-twoday-response.md](indicator-lib-1824-twoday-response.md) |
| #1823 | `indicator-lib-1823-twoday-emission.ts` | nightly 2D emission — the worker's real `execute()` on live `symbol-data`: ≥45-folded gate, `2D_*` type/date/action pins vs independent re-fold, last-pair-only ⊆ detectAll check; post-deploy leg audits persisted `st-signals` `timeframe=2D` docs (needs ADC, read-only) | [indicator-lib-1823-twoday-emission.md](indicator-lib-1823-twoday-emission.md) |
| #1862 | `options-enabled-symbol-fields-1862.ts` | StSymbol `optionsEnabled`/`optionsEnabledSyncedAt` contract — `FieldValue.delete()` sentinel surface + clear/flag patch shapes (instant, read-only, no env) | [options-enabled-symbol-fields-1862.md](options-enabled-symbol-fields-1862.md) |
| #1863 | `options-enabled-symbols-rules-1863.ts` | `st-config` read allow-list += `optionsEnabledSymbols` — docId list membership in `allow read`, siblings retained, `rhCredentialCanary` admission modes kept distinct, per-user fallthrough preserved (instant, read-only, no env) | [options-enabled-symbols-rules-1863.md](options-enabled-symbols-rules-1863.md) |
| #1865 | `options-enabled-sync-1865.ts` | sync-writer seam + real-CLI DRY_RUN — `computeWritePlan`/`parseModeArgs` self-test (FAIL-loud), then add/remove DRY_RUN against prod (ghost skipped, report shape, zero writes) + `--from-sa` live reconcile leg (needs ADC + SA env, read-only) | [options-enabled-sync-1865.md](options-enabled-sync-1865.md) |
| #1867 | `options-enabled-sync-fromsa-1867.ts` | `--from-sa` reconcile transport — `sourceForMode` provenance + reconcile-arm seam self-test (FAIL-loud), then a live `partnerListTrackedSymbolsV2?optionsEnabled=true` DRY_RUN with report-count invariants (needs ADC + SA env, read-only) | [options-enabled-sync-fromsa-1867.md](options-enabled-sync-fromsa-1867.md) |
| #1909 | `zone-window-status-1909.ts` | st-symbols zone-window status writer — anchoring/write-patch/guard seam self-test (FAIL-loud), then real SPY cached bars → real `computeIndicatorInterval` zone math → in-vocabulary statuses + `st-symbols` stamped-doc coverage probe (empty until post-deploy worker run; needs ADC, read-only) | [zone-window-status-1909.md](zone-window-status-1909.md) |
| #1919 | `backtest-signal-histogram-1919-aggregate.ts` | SHARED histogram artifact contract + `aggregateSignalRows` — constants, JSON round-trip, every filter dimension AND/OR, attr-miss→UNCLASSIFIED (no env, no ADC) | [backtest-signal-histogram-1919.md](backtest-signal-histogram-1919.md) |
| #1920 | `backtest-signal-histogram-1920-universe.ts` | BE histogram universe — live `st-symbol-lists`/`st-config` resolution counts + lists[] invariants, `st-symbols` attr join (planted miss→UNCLASSIFIED), dedupe invariant (needs ADC, read-only) | [backtest-signal-histogram-1920.md](backtest-signal-histogram-1920.md) |
| #1887 | `multi-leg-spread-1887-callable.ts` | `getSpreadTimeSeriesBatch` callable + `partnerSpreadTimeSeriesBatch` proxy — fetch-stubbed transport seam (URL/verb/headers/body), 200/201 ceiling + member-shape validation, run-infra deletion greps; then a live 2-definition SA batch + nonsense-symbol per-item failure (needs ADC + SA env, read-only POSTs) | [multi-leg-spread-1887-callable.md](multi-leg-spread-1887-callable.md) |
| #1890 | `multi-leg-spread-1890-emit-qa.ts` | FE emit seam on real prod lists — `convertOptionsContractListDoc` (v2/v1-shim) → `rowsToMixedEntries`: v2 multi→spreads + `unsupported-spread` rejects, v1→contracts, stock-leg→`stock-legs` rejects (needs ADC, read-only) | [multi-leg-spread-1890-emit-qa.md](multi-leg-spread-1890-emit-qa.md) |
| #1921 | `backtest-signal-histogram-1921-generate.ts` | BE histogram artifact — committed `signal-histogram.json` contract shape + sort/dedupe + ground-truth coverage vs real `st-signals` CONFIRMED docs (±5d same-direction gates; needs ADC, read-only) | [backtest-signal-histogram-1921.md](backtest-signal-histogram-1921.md) |
| #1941 | `data-pipeline-1941-weekly-dedup.ts` | SDS weekly/monthly dedup — seam self-test (merge → dedupByPeriod collapse, FAIL-loud), then prod audit + in-memory replay of the new write sequence on real `weekly`/`monthly/all` docs (one bar per period, latest-dated survivor; dup count may read 0 post-intraday sweep — informational; needs ADC, read-only) | [data-pipeline-1941-weekly-dedup.md](data-pipeline-1941-weekly-dedup.md) |
| #1965 | `data-pipeline-1965-rs-cache-placeholders.ts` | rs-symbol-cache zero-value guard — seam self-test (rs-bars helpers, FAIL-loud), then prod audit of `rs-symbol-cache/{marketDate}/symbols/{symbol}` bars + replay of the fetch-time drop predicate (no placeholder survives; placeholder count is informational — purge is a separate decision; needs ADC, read-only; collection may be empty between runs) | [data-pipeline-1965-rs-cache-placeholders.md](data-pipeline-1965-rs-cache-placeholders.md) |
| #1950 | `paper-trading-1950-options-gate.ts` | signal-cohort mint options-enabled gate — seam replay (stock-only vs full fan-out vs dep-absent), then prod audit of `st-config/optionsEnabledSymbols` (exists, uppercase/deduped `symbols[]`; needs ADC, read-only) + static wiring pin | [paper-trading-1950-options-gate.md](paper-trading-1950-options-gate.md) |
| #1825 | `paper-trading-1825-2d-ingest-whitelist.ts` | auto-paper 2D allowlist — default scope + `EQV*2D` desc distinctness (no D/2D tradeId collision), D+2D same-barDate end-to-end mint, live `autoPaper` override mask check; post-deploy artifact scan for `*2D` trades (needs ADC, read-only) | [paper-trading-1825-2d-ingest-whitelist.md](paper-trading-1825-2d-ingest-whitelist.md) |
| #2015 | `indicator-lib-2015-ibs-algo-version.ts` | `IBS_ALGO_VERSION` export — `@st/ibs` alias resolution under functions tsconfig (the path #2016 `toZoneSignal` stamps through), positive-integer/===1 contract, neighbor `computeIbs` smoke leg (no env, read-only) | [indicator-lib-2015-ibs-algo-version.md](indicator-lib-2015-ibs-algo-version.md) |
| #1938 | `data-pipeline-1938-wick-sanity.ts` | normalizeBar wick sanity — seam self-test (implausible-wick flag + structural repair, FAIL-loud), then prod symbol-data census: >50% daily wicks FAIL outside `KNOWN_REAL_SPIKES`, >50% weekly report-only, same-ISO-week dup count (needs ADC, read-only) | [data-pipeline-1938-wick-sanity.md](data-pipeline-1938-wick-sanity.md) |
| #2017 | `indicator-lib-2017-emit-all-candidates.ts` | emit-all-candidates census — offline self-test (suppressed-class LONG/SHORT fixtures still emit stamped records, FAIL-loud) + recompute parity: per stamped `(timeframe,barDate)` group persisted == emitted∪suppressed + `ibsVersion` stamp audit + would-be-suppressed count via direction+ibs+T re-derivation; `SINCE` window, `EXPECT_LIVE=1` post-deploy mode (needs ADC, read-only) | [indicator-lib-2017-emit-all-candidates.md](indicator-lib-2017-emit-all-candidates.md) |

## Order across tasks

1. **#257** — `strat-lib-257-compute.ts` (return computation module)
2. **#258** — `strat-lib-258-comparison.ts` (script runner pipeline)
3. **#268** — `indicator-lib-268-engine.ts` (std dev lines engine)
4. **#561** — `paper-trading-ledger-561.ts` (ledger writes)
5. **#562** — `paper-trading-engine-migration-562.ts` (migration parity)
6. **#563** — `paper-trading-exit-eval-563.ts` (variant eval)
7. **#564** — `paper-trading-signal-order-564.ts` (signal→paper entry)
8. **#565** — `paper-trading-read-apis-565.ts` (stats + read APIs)
8b. **#1562** — `paper-trading-stats-src-scopes-1562.ts` (stats `src-*` scope family)
8c. **#1563** — `paper-trading-stats-increments-1563.ts` (ledger stats-increment seam — seeds/destroys MANUAL trades; run alone, not in parallel)
9. **#666** — `paper-trading-cancel-666.ts` (cancel seam)
10. **#667** — `paper-trading-close-667.ts` (live-quote close)
11. **#676** — `paper-trading-signal-marks-676.ts` (signal-trade marks)
12. **#720** — `paper-trading-signal-settlement-720.ts` (signal-trade settlement)
13. **#724** — `paper-trading-engine-settlement-724.ts` (engine missed-night + weekend-expiry parity)
13b. **#983** — `paper-trading-eod-close-983.ts` (post-nightly: marks = official close)
13c. **#1247** — `paper-trading-engine-open-1247.ts` (open-pass ladder cadence + cap)
14. **#669** — `paper-trading-trade-exits-669.ts` (composed exit seam + prod audit)
15. **#766** — `screenshot-capture-766-render.ts` (render model → SVG)
16. **#767** — `screenshot-capture-767-assemble.ts` (data assembly → model → SVG)
17. **#768** — `screenshot-capture-768-callable.ts` (callable → bucket write + error contract)
18. **#769** — `screenshot-capture-769-rasterize.ts` (PNG rasterization → bucket sibling)
19. **#844** — `screenshot-capture-844-contracts.ts` (grouped path + position types → bucket write)
20. **#848** — `screenshot-capture-826-lifecycle.ts` (lifecycle intake: carrier ledger + index + dedup, real Firestore + bucket)
21. **#876** — `indicator-lib-876-engine.ts` (trigger bands engine)
22. **#877** — `indicator-lib-877-callable.ts` (trigger bands in the indicator series)
25. **#1002** — `data-pipeline-st-order-tickets-1002.ts` (st-order-tickets canonical-shape audit; empty until post-deploy emission)
28. **#1073** — `paper-trading-analysis-1073-contracts.ts` (analysis contracts: anchor paths, manifest⇄schema, dataset + slice round-trip; writes then deletes verify-1073-* probes)
29. **#1074** — `paper-trading-analysis-1074-csv-codec.ts` (CSV codec: serialize→parse round-trip + determinism on real trades; read-only)
30. **#1076** — `paper-trading-analysis-1076-dataset-writer.ts` (writer + callable: validation, index-doc lifecycle, real GCS upload; enqueue check skips until functions deploy)
31. **#1077** — `paper-trading-analysis-1077-live-snapshot.ts` (live snapshot dry-run: row-per-trade, cohorts, ind.*/strength.*/excursion on real prod; read-only)
32. **#1079** — `paper-trading-analysis-dataset.ts` (consolidated relay: real-pass live dry-run + AMAT replay parity vs prototype CSV on frozen window; read-only — until the #1007 migration runs, its live leg reads the legacy trades path with a warn)
37. **#1010** — `data-pipeline-run-jobs-ttl-1010.ts` (st-run jobs TTL census + sweeper/core audit; meaningful after the `cleanupStRunJobs` deploy; backlog WARN clears after `purge-st-run-jobs-1010.ts --apply`)
40. **#1141** — `rh-scanner-recipes-1098.ts` (every catalog recipe → live preview_scan: success + result/row shape, column-key WARN; needs local RH MCP session like 564/667 — fails without a token, that's env not script)
41. **#1430** — `options-replay-single-symbol-1430.ts` (single-symbol run model audit across the three st-options collections; meaningful after a post-deploy submission — empty runs report EMPTY and pass; legacy multi-symbol docs WARN until the migration deletes them)
42. **#1437** — `options-auth-guard-1437.ts` (live auth-boundary probe on the four options callables; FAILs until the #1437 deploy lands — run post-deploy, needs service-account impersonation for token mint)
43. **#1444** — `st-auth-guard-1444.ts` (live auth-boundary probe on the five st-cloud-function callables; FAILs until the #1444 deploy lands — authed leg enqueues one harmless bogus-symbol overview task)
44. **#1401** — `pick-doc-404-semantics-1401.ts` (pick-doc 404 semantics vs live SA endpoint: `NOT_FOUND` shard skip + infra-404 propagation; ~1 min, read-only GETs, needs impersonation)
45. **#878** — `indicator-lib-878-pine-parity.ts` (static audit of the Trigger Bands Pine export — cleanup + engine-parity contract; instant, read-only, no env)
46. **#873** — `indicator-lib-873-pine-parity.ts` (static audit of the Anchored VWAP Pine export — causal contract + supersession reconciliation + budgets; instant, read-only, no env)
47. **#1431** — `options-analysis-all-otm-1431.ts` (expired-fields correctness vs live result docs: record-level intrinsic↔ITM invariant, per-doc ITM/OTM census, nearest-the-money spot recompute against `getCachedBarsFromSymbolData`; read-only, needs ADC)
48. **#1491** — `options-replay-leg-contracts-1491.ts` (post-payload-shrink audit: every run doc carries the worker's `getRun` fields; `legToPickDocCoordinate` reproduces each registry coordinate and the persisted `pickDocMeta.coordinate`; read-only, needs ADC)
49. **#1492** — `options-replay-template-registries-1492.ts` (post-two-registry audit: every shape's bands land on the pick-doc grid and ids are unique; the four legacy templates migrate verbatim — name/side/coordinate; every prod run's `templateId` resolves via both the legacy and variant surfaces; read-only, needs ADC)
50. **#1493** — `options-replay-position-rows-1493.ts` (post-v2-schema audit: every prod list doc narrows through `v1ListDocToV2` — pick rows → position legs field-for-field with the recorded coordinate stamped, markers gain `legMisses`, `repeatsPrevious` normalized so gaps/first rows can't repeat; read-only, needs ADC)
51. **#1573** — `paper-trading-curated-contracts-1573.ts` (curated-trade contract surface: variant set + policy marker + SDS_BARS + batch bounds + live⇄mint id determinism; instant, read-only, no env)
52. **#1574** — `paper-trading-curated-exit-engine-1574.ts` (curated exit engine: ma-close/target grammar + evaluators + variantLevel + closer classification + deepest-stop policy + smaAt; instant, read-only, no env)
53. **#1575** — `paper-trading-backfill-signal-trade-1575.ts` (curated signal mint: deterministic ids + SDS_BARS provenance + in-memory variant walk + one-commit marks/runs + ledger close + dedupe; fixture mint through the real ledger, no env)
54. **#1576** — `paper-trading-ledger-ops-1576.ts` (ledger ops: signal-scoped delete cascade — trade + rq-* + pap_* gone, idempotent notFound — + deletePaperTrades per-item buckets + ingest curated dims + SECONDARY admit; fixture through real seam/pass, no env)
55. **#1498** — `options-replay-start-forms-1498.ts` (startReplay three-form resolution + snapshot stamping + rejection matrix; DRY default is fake-deps/no-credentials; `--live` submits real runs — needs ADC + GOOGLE_CLOUD_PROJECT)
56. **#1499** — `options-replay-worker-1499.ts` (multi-leg worker: snapshot legs → per-leg bounded fetch → atomic position-row join → v2 doc + legMetas + close-out; DRY default is fake-deps/no-credentials; `--live` writes real run docs and runs the worker data path — needs ADC + GOOGLE_CLOUD_PROJECT)
57. **#1500** — `options-analysis-position-1500.ts` (leg-aware analyzer: v1→v2 narrowing → per-leg series fetch → signed net cost-to-close series (settlement freeze, nearest-living dte, stock legs) → position records; DRY default is fake-deps/no-credentials; `--live` analyzes a real verify-1499 list doc — needs ADC + GOOGLE_CLOUD_PROJECT)
58. **#1501** — `options-engine-eod-selection-1501.ts` (engine EOD selection on the shared coordinate selector: signed-delta argmin in the nearest-DTE expiration, no-contract → null, deltaTolerance post-check, malformed candidates ignored, quote mapping, concrete-dte id segments; DRY default is fake-chain/no-credentials; `--live` fetches a real SPY chain + validates a real instance doc — needs ADC + GOOGLE_CLOUD_PROJECT)
59. **#1502** — `options-engine-expression-fill-1502.ts` (expression-fill-pass on the shared coordinate selector: nearest-to-targetDte expirations replace the DTE band, signed argmin over RH quote deltas, fill price = RH quote mark, unpriceable pick → no_contract, empty chain → skip; DRY default is fake-chain/no-credentials; `--live` fetches a real SPY chain through the prod KMS session and asserts the pass mints exactly the contract the raw selector picks — needs ADC + RH_CREDENTIAL_KEY_NAME)
60. **#1649** — `paper-trading-signal-review-contracts-1649.ts` (signal-review contract surface: signalReview doc id + pick-mapper literal + occurrence-id layout + dedupe⇄occurrence non-interchangeability; instant, read-only, no env)
61. **#1503** — `options-simulator-deprecation-1503.ts` (legacy simulator deprecation note: @deprecated marker on runBacktestSimulation + stBacktestPermutation naming Selection Replay + Backtest Analytics / #1240/#1266/#1270 + retained-do-not-extend policy; worker import/invoke, signature head, and index.ts re-export pinned unchanged; static source assertions, no env)
62. **#1658** — `rh-mcp-refresh-lease-1658.ts` (refresh-lease port: acquire/deny/release + holder fencing + expired-TTL takeover + currentRevision on the real bundle doc; scratch lease doc — needs ADC, no KMS key)
63. **#1650** — `paper-trading-signal-review-callables-1650.ts` (signal-review callables: bundle occurrence mapping + signalDedupeKey join incl. swapped-layout/accept-flow non-match pins + read-then-stamp semantics + error mapping; queue PRIMARY ∪ SECONDARY dedupe + merges + missing-ownerUid failed-precondition; DRY fixture deps, `--live` prod deps + real Firestore — needs ADC)
64. **#1651** — `paper-trading-groom-legacy-trades-1651.ts` (legacy signal-trade wipe: census split — marker-carrying trades skipped, dry no-delete, apply batching + idempotent re-run; DRY fixture deps — `--live` real census needs ADC, `--live --apply` performs the real wipe)
65. **#1675** — `indicator-lib-ibs-1675.ts` (IBS contract surface: `@st/ibs` alias + formula/degenerate literals + D/W availability with injected `now` + real wall-clock agreement; instant, read-only, no env)
66. **#1678** — `ibs-trend-rider-filter-1678.ts` (IBS filter empirical check on real `symbol-data` bars: production zone chain → unfiltered vs filtered detection; per-cell emitted/suppressed table + bound/subset/recorded-ibs invariants; needs ADC, read-only)
67. **#1676** — `indicator-lib-1676-pine-parity.ts` (Pine IBS filter static audit: inputs/defaults, formula + zero-range→0.5 + na pass-through, Sunday→7 + Wednesday activation, timenow-vs-time, emit/suppressed partition + emission-only latching, ghost wiring, zero-cross unfiltered, no lookahead; instant, read-only, no env)
68. **#1727** — `indicator-lib-shared-engine-1727.ts` (shared-engine parity on real `symbol-data` bars: BE emit wrappers ≡ raw shared detectors + partitionByIbs per V1/V2 × D/W × uptick/zero-cross; completeness, filter-agnostic detector, record-ibs invariants; needs ADC, read-only)
69. **#1728** — `indicator-marker-path-ibs-1728.ts` (marker-path IBS partition on real `symbol-data` bars: `computeSymbolIndicatorSeries` → `generateZoneSignals` real OHLC + shared partition; dotMarkers.zoneV* `{emitted,suppressed}` shape, emitted == strategy-path parity, suppressed-bound/real-ibs/alignment invariants; needs ADC, read-only)
70. **#1695** — `gh-lifecycle-issue-map-1695.ts` (issue-number map: index emit + best-effort degrade, non-blocking tree sync, resolver path+upsert + not-in-tree/not-found edges; DRY fixture deps, run-all safe; `--live` walks a real `parent` chain + reads the seeded doc — needs GITHUB_READ_TOKEN + ADC)
71. **#1652** — `paper-trading-signal-review-retire-1652.ts` (auto-mint retire: `st-config/autoPaper.enabled==false` post-flip + zero non-accept-flow SIGNAL trades + real gate → skipped/disabled; DRY fixture deps — `--live` needs ADC, read-only)
72. **#1714** — `strat-manage-settlement-1714.ts` (position-grain settlement sweep: zombie no-instance trade settles, signal-source untouched, 2-leg spread partial assignment → shares at short strike, held-shares mark vs own-symbol close; scratch docs + real SDS closes — needs ADC)
73. **#1715** — `strat-manage-exit-scan-1715.ts` (2 PM scan → EOD finalizer: fresh/terminal priors carry with zero fetches, stale/missing records re-eval via SA series, settled positions finalize via series or own-expiry intrinsic, orphan carry, same-day rerun is pure carry; scratch docs + real SDS closes — needs ADC)
74. **#1821** — `indicator-lib-1821-fold-conformance.ts` (2D same-series fold conformance: FE `fetchSymbolBars` replica vs BE full-history series → identical first bar + folded pair end-date set; comparator self-tests prove mismatch FAILs loud; needs ADC, read-only)
75. **#1862** — `options-enabled-symbol-fields-1862.ts` (StSymbol optionsEnabled contract surface: `FieldValue.delete()` sentinel exists on the installed SDK + clear/flag patch shapes carry the right payloads; instant, read-only, no env)
76. **#1863** — `options-enabled-symbols-rules-1863.ts` (st-config read allow-list += optionsEnabledSymbols: docId list membership in `allow read`, status/autoPaper retained, rhCredentialCanary admission modes kept distinct, per-user fallthrough preserved; instant, read-only, no env)
77. **#1865** — `options-enabled-sync-1865.ts` (sync-writer verification: seam self-test then real add/remove DRY_RUN vs prod — ghost skipped, report shape, zero writes — plus a live `--from-sa` reconcile leg; needs ADC + SA env, read-only)
78. **#1867** — `options-enabled-sync-fromsa-1867.ts` (`--from-sa` transport: `sourceForMode` provenance + reconcile-arm seam self-test (FAIL-loud), then live `partnerListTrackedSymbolsV2?optionsEnabled=true` DRY_RUN with report-count invariants; needs ADC + SA env, read-only)
79. **#1909** — `zone-window-status-1909.ts` (st-symbols zw status writer: seam self-test then real SPY bars → real zone math → in-vocabulary statuses; `st-symbols` coverage probe — zero stamped docs WARNs until the post-deploy worker run; needs ADC, read-only)
80. **#1919** — `backtest-signal-histogram-1919-aggregate.ts` (SHARED contract + aggregate: artifact shape round-trip + all filter paths + attr-miss bucketing; no env, no ADC — pure shared-module run)
81. **#1920** — `backtest-signal-histogram-1920-universe.ts` (BE universe: live PRIMARY/SECONDARY/optionsEnabled counts + lists[] invariants + attr join + dedupe; needs ADC, read-only)
82. **#1890** — `multi-leg-spread-1890-emit-qa.ts` (FE emit seam on real prod docs: v2 multi-leg → spread entries + named rejects, v1 shim → contract entries, stock-leg list → all-rejected; needs ADC, read-only)
83. **#1921** — `backtest-signal-histogram-1921-generate.ts` (BE artifact: committed JSON contract + sort/dedupe + CONFIRMED ground-truth coverage vs st-signals with documented partial-bar/drift semantics; needs ADC, read-only)
84. **#1941** — `data-pipeline-1941-weekly-dedup.ts` (SDS weekly/monthly dedup: seam self-test then prod audit + replay of merge→dedupByPeriod on real docs — one bar per period, latest-dated survivor; needs ADC, read-only)
85. **#1950** — `paper-trading-1950-options-gate.ts` (mint options-enabled gate: stock-only seam replay → prod audit of `st-config/optionsEnabledSymbols` → static wiring pin; needs ADC, read-only)
86. **#1824** — `indicator-lib-1824-twoday-response.ts` (twoDay response block on live symbol-data: folded index alignment + pair end-dates, zone gate ⇒ partitioned 2D_* dotMarkers, weekly HTF window, filterResponse opt-in; needs ADC, read-only)
87. **#1823** — `indicator-lib-1823-twoday-emission.ts` (nightly 2D emission via the worker's real execute(): ≥45-folded gate, 2D_* type/date pins, last-pair-only subset check; post-deploy st-signals timeframe=2D audit; needs ADC, read-only)
88. **#1825** — `paper-trading-1825-2d-ingest-whitelist.ts` (auto-paper 2D allowlist: default scope + distinct EQV*2D descs, D+2D same-day mint pair, live autoPaper override check; post-deploy *2D trade scan; needs ADC, read-only)
89. **#1998** — `data-pipeline-1998-overview-freshness.ts` (st-symbols overview freshness census: age distribution, tolerated provider-gap/no-overview symbols, FAIL on >14d stale or missing stamps outside the set; `--fresh-within` post-pull proof, `--emit-symbols-file` feeds backfill-overview; needs ADC, read-only)
90. **#2015** — `indicator-lib-2015-ibs-algo-version.ts` (`IBS_ALGO_VERSION` export: `@st/ibs` alias resolution under functions tsconfig + positive-integer/===1 contract + neighbor `computeIbs` smoke; no env, read-only)
91. **#1938** — `data-pipeline-1938-wick-sanity.ts` (wick sanity: normalizeBar flag/repair self-test, then prod census — >50% daily wicks FAIL outside `KNOWN_REAL_SPIKES`, weekly + elevated bands report-only, ISO-week dup count; needs ADC, read-only)
92. **#2017** — `indicator-lib-2017-emit-all-candidates.ts` (post-deploy emit-all census: suppressed-class self-test fixtures FAIL-loud + per-barDate persisted==recomputed parity on stamped groups + ibsVersion stamp audit + would-be-suppressed count; `SINCE` window + `EXPECT_LIVE=1` post-deploy mode; needs ADC, read-only)

<!-- #1661 — purge-legacy-cohorts-1661.ts is a destructive one-shot (drains
paper-trading/cohorts, backfills trade.positionGroupId) — dry-run by default,
--apply gated on the repoint deploy. Kept out of run-all like #1566's purge. -->
<!-- #1013 retired the #1003/#1006/#1007/#1008/#1009/#1011 migration-parity relays and their
target scripts (migrate-*, sweep-unlisted-to-new, qa-probe-1008) — the legacy roots they
verified against were deleted. Replacement: `verify/data-pipeline-legacy-roots-1013.ts`
(pre-delete inventory/parity) + `scripts/archive-legacy-roots-1013.ts` (archive+delete ops,
dry-run default). -->

<!-- #1566 — `scripts/purge-legacy-stats-docs-1566.ts` (one-shot ops; dry-run
default lists candidates, `--apply` deletes + post-verify) removes stale
legacy stats docs (stats-ALL + stats-{unprefixed-instanceId}) from
st-paper-trading/stats/items so listStats stops surfacing ghost scopes.
Run --apply ONLY after the #1565 deploy removes the legacy readers.
Same task repointed paper-trading-read-apis-565.ts's trade/stats/account
refs to stPaperTradingDocPath — its legacy paper-trading/* literals made
every check fail against the dead root post-#1007 (now 20/20 on prod). -->

<!-- #1019 ship retired the #1000/#1001/#1019/#1159 parity relays — their legacy evidence
(savant-trader/data/symbols incl. run-ids + signal-history) was archived to
functions/scripts/output/legacy-archive-1013/savant-trader-symbols.json and deleted.
Scripts kept on disk for reference; unregistered from run-all. -->
