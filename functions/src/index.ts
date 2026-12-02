import './init';

export {partnerProxyTest, getTrackedSymbols} from './partner-proxy';

export { processDataReadyRunV2 } from './webhooks/partner-webhooks';

export {
  recomputeRegisteredBackfill,
  diagnosePairDays,
  diagnosePairDaysAdmin,
  diagnoseRegisteredRangeAdmin,
  autoDiagnoseAndFixDaily,
  backfillSignalsPipelineAdmin,
  cleanupIntraperiodBar,
  purgePairSignalsAndActivityAllHttp,
  refreshMarketHolidaysAdmin,
  ingestStaticPairsAdmin,
  normalizePairRegistryAdmin,
} from './webhooks/admin-tasks';

export { recomputeRsBackfillAdmin } from './rs/time-series/rs-backfill-admin';
export { drainRsBackfillRunAdmin } from './rs/time-series/rs-time-series-jobs.drain-admin';
export { processRsJobTask } from './rs/time-series/rs-time-series-jobs.worker';

export {
  diagnosePairArchives,
  diagnosePairArchivesAdmin,
} from './webhooks/diagnostics';

export * from './webhooks/registry-actions';

export { getPairRSArchive } from './archive';

export { rebuildHeatmapSnapshotAdmin } from './rs/heatmap/heatmap-snapshots';
export { updateHeatmapSnapshotTask } from './rs/heatmap/heatmap-snapshots';
export { migrateHeatmapDocIdsAdmin } from './rs/heatmap/heatmap-snapshots';
export { bulkRebuildShardsAdmin } from './rs/heatmap/heatmap-snapshots';
export { deleteHeatmapSnapshotsAdmin } from './rs/heatmap/heatmap-snapshots';
export { rebuildHeatmapSnapshotsHttpAdmin } from './rs/heatmap/rebuild-heatmap-http-admin';

export { tradeJournalManager } from './trade-journal-manager';

// RS chart / OHLC bars callable
export { getPairDailyBars } from './rs-chart-bars.callables';

// RsSignalHistory callable exports
export {
  getPairSignals,
  getPnLSummary,
  updatePositionActuals,
} from './rs-signal-history.callables';

// Admin cleanup callables
export {
  purgePairsDataRootDataField,
  purgeNonYearShardRootDocs,
  purgeMisShardedPositionItems,
  purgePairSignalsAll,
  purgePairSignalsActivityAll,
  purgePairSignalsAndActivityAll,
  backfillPositionsBucketMetadata,
  purgeAllPositions,
} from './cleanup.callables';

export { backfillSymbolDataFromPairsAdmin } from './admin/backfill-symbol-data-from-pairs';
export { backfillSymbolDataFromTradesAdmin } from './admin/backfill-symbol-data-from-trades';
export { cleanupRsBackfillRuns } from './scheduled/cleanup-rs-backfill-runs';
export { cleanupStRunJobs } from './scheduled/cleanup-st-run-jobs';

// ST (Savant Trader) exports - Event-driven daily scan architecture
export { stTriggerDaily } from './st-cloud-function/trigger';
export { stProcessSymbol } from './st-cloud-function/worker';
// Thread #904 — auto-paper ingest at run completion
export { stAutoPaperIngest } from './paper-trading/auto-paper-ingest-task';

// ST Admin utilities
export {
  clearStSymbolsAdmin,
  seedAllSymbolsFromPartner,
} from './st-cloud-function/seed-admin';

// ST Callables (for frontend dashboard)
export {
  stGetSymbolsWithSignals,
  stGetSymbolSignalHistory,
} from './st-cloud-function/dashboard-callables';

// ST Indicator Series callable
export { stGetSymbolIndicatorSeriesV2 } from './st-cloud-function/indicator-series';

// ST Manual Run + status + run history callables
export {
  stManualRun,
  stGetStatus,
  stGetRunHistory,
} from './st-cloud-function/callables';

// ST Backtest (Cloud Task worker + orchestrator + strategy discovery)
export { stBacktestStart } from './st-cloud-function/backtest/backtest-orchestrator';
export { stBacktestStrategies } from './st-cloud-function/backtest/backtest-strategies-callable';
export { stBacktestPermutation } from './st-cloud-function/backtest/backtest-worker';

// Options Replay — Selection Replay (Topic #1238, Thread #1240)
export { optionsReplayStart } from './options-replay/start';
export { optionsReplayPermutation } from './options-replay/permutation';
export { optionsReplayRetry } from './options-replay/retry';
export { optionsReplayDelete } from './options-replay/delete';

// Options Analysis — Backtest Analytics (Topic #1238, Thread #1266)
export { optionsAnalysisStart } from './options-analysis/start';
export { optionsReplayAnalysis } from './options-analysis/worker';

// ST Company Overview Sync (Phase 1)
export {
  stOverviewSyncWeekly,
  stOverviewSyncAdmin,
} from './st-cloud-function/overview-sync-orchestrator';
export { stOverviewSyncSymbol } from './st-cloud-function/overview-sync-worker';

// Options contract viewer callables
export { getHistoricalOptionsContract, listOptionsContracts, getOptionsContractIndex, queryContractCatalog, queryContractAvailability, getHistoricalOptionsChain } from './options-contract.callables';

// SA IV metrics callables (#1737/#1738 — FE surface for partnerIvMetricsV2/partnerIvRankV2)
export { getIvMetrics, getIvRank } from './iv-metrics.callables';

// SA add-to-tracked callable (#465/#1345 — promoteToTracked, task #1778)
export { promoteToTracked } from './tracked-symbols.callables';

// SDS — PDR-triggered symbol data sync (replaces symbolDataSyncNightly)
export { symbolDataSync } from './symbol-data-sync/sds';
export { symbolDataSyncWorker } from './symbol-data-sync/sds-worker';
// sdsWatchdog disabled — crashing with grpc-js ChannelImplementation error.
// Re-enable after investigating the module loading issue.
// export { sdsWatchdog } from './symbol-data-sync/sds-watchdog';
export { sdsConsumerDispatch } from './symbol-data-sync/sds-consumer-dispatch';
export { sdsFallback } from './symbol-data-sync/sds-fallback';
// Admin HTTP + onboarding consumer kept from old module
export { symbolDataSyncAdminHttp, symbolDataSyncSymbol } from './symbol-data-sync/symbol-data-sync';

// Symbol-data onboarding consumer — backfills new symbols emitted by partner
export { processSymbolAdded } from './symbol-data-sync/symbol-data-symbol-added';

// Spread Time Series Viewer — orchestrator + worker
export { submitSpreadRun } from './spread-run-orchestrator';
export { spreadRunWorker } from './spread-run-worker';

// RH Agent MCP — cloud credential proof (Phase 4 read test)
export { rhCloudCredentialProof } from './rh-agent-mcp/diagnostics/cloud-credential-proof-function';

// RH Agent MCP — option quote tool discovery (hybrid options strategy engine)
export { rhOptionQuoteDiscovery } from './rh-agent-mcp/diagnostics/option-quote-discovery-function';

// RH Agent MCP — production /api/rh/** surface (#807)
export { rhApi } from './rh-agent-mcp/cloud-api/rh-api';

// Options strategy engine — scheduled passes
export {
  optionsMarkPass,
  optionsMarkPassManual,
  optionsSettlementPassManual,
} from './options-strategy-engine/options-strategy-passes';
export { openPassTimer } from './options-strategy-engine/passes/open-pass-timer';
export { manageOpenPassTimer } from './options-strategy-engine/passes/open-pass-timer';
export { manageExitScanTimer } from './options-strategy-engine/passes/open-pass-timer';
export { manageOpenPassManual } from './options-strategy-engine/passes/manage-open-callable';

// RH credential canary — weekday-morning probe of the noon pass's
// credential path; writes st-config/rhCredentialCanary (#1628)
export { rhCredentialCanary } from './paper-trading/engine/passes/rh-credential-canary';

// Paper trading — signal accept + noon-PT expression fill (#564)
export {
  paperSignalOrder,
  cancelPaperTrade,
  closePaperTrade,
} from './paper-trading/callables';
// Curated signal mint + curation delete (#1575/#1576)
export {
  generatePaperSignalTrades,
  deletePaperTrades,
} from './paper-trading/signal-trade-callables';
// Signal-selection review pane (#1650, #1765) — queue picker + per-symbol
// bundle (legacy) + slim open seam (stamps + claims, no st-signals read)
export {
  getSignalReviewQueue,
  getSignalReviewBundle,
  openSignalReview,
  setSignalRejection,
} from './paper-trading/signal-review-callables';
export { expressionFillPassTimer } from './paper-trading/passes/expression-fill-pass';

// Paper trading — dashboard read APIs (#565)
export {
  listPaperTrades,
  getPaperStats,
  getPaperAccount,
  listExitVariants,
} from './paper-trading/read-callables';

// Paper trading — analysis dataset generation entry (#1076; generation passes land #1077/#1078)
export { generateTradeDataset } from './paper-trading/analysis/analysis-callables';
export { fetchDatasetCsv } from './paper-trading/analysis/analysis-callables';
export { analysisDatasetTask } from './paper-trading/analysis/analysis-dataset-task';
export { getLifecycleTree, getLifecycleTopicIndex, getLifecycleTopicTree } from './gh-lifecycle/callables';
export { resolveLifecycleIssue } from './gh-lifecycle/resolve-callable';
export {
  listRepoLabels,
  updateIssueLabels,
  manageRepoLabel,
} from './gh-lifecycle/label-callables';

// Options strategy engine — dashboard callables
export {
  listStrategyPositions,
} from './options-strategy-engine/options-strategy-callables';

// Screenshot capture — on-demand chart snapshot callable (#746 / #768)
export { captureChartSnapshot } from './screenshot-capture/capture-chart';

// #984 / #1013 — the #1003/#1007/#1008 soak mirrors and the
// occurrence-decisions sweeper were removed with their legacy roots:
// every FE/BE reader and writer is on the canonical st-* paths, so the
// mirrors' only remaining effect would be propagating deletions during
// the archive+delete pass.
