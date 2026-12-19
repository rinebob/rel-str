/**
 * @topic #984 — ST Firestore Reorg (task #997)
 *
 * Canonical `st-`-prefixed Firestore paths for the data-plane consolidation.
 * Single source of truth shared by BE (functions) and FE (Angular) via the
 * `@st/collections` path alias — same pattern as `@paper-trading/ids`.
 *
 * These are the NEW roots. Legacy constants (`savant-trader/data/*`,
 * `paper-trading`, `portfolio/*`, `backtest-*`) stay live during the
 * dual-write migration; consumers cut over per-task and the legacy constants
 * are removed when the old roots are retired (BE task #1013).
 *
 * Scope: roots created or renamed by this reorg, plus new `st-` flat
 * roots from feature domains without a dedicated path module (e.g. the
 * `st-options-*` Selection Replay roots, Topic #1238). Domains that own a
 * contract/path module keep their roots there — `st-screenshots`
 * (@screenshot-capture/contracts), `st-swing-sets`/`st-swing-configs`
 * (swing-analysis services). Do not duplicate them here.
 *
 * Layout recap (ADR-009):
 *   flat roots          st-signals/{SYM}_{barDate}_{signalType}
 *                       st-order-tickets/{liv|pap}_{id}
 *                       st-position-groups/{SYM}-{YYMMDD}-grp-{NN}
 *                       st-strategy-instances/{id}
 *                       st-config/{docId}
 *                       st-symbol-lists/{uid}_{KEY}
 *                       st-symbols/{SYM}
 *                       st-runs/{runId}   st-runs/{runId}/jobs/{SYM}
 *   anchored roots      st-paper-trading/{kind-anchor}/items/{id}
 *                       st-portfolio/{kind-anchor}/items/{id}
 *                       st-scanner/{kind-anchor}/items/{id}
 *   backtest roots      st-backtest-runs/{runId}  st-backtest-permutations/{id}
 *   replay roots        st-options-replay-runs/{runId}
 *                       st-options-contract-lists/{runId}_{SYM}
 *   analysis roots      st-options-analysis-results/{contractListDocId}_{exitId}
 */

import type { PaperTradingKind } from './paper-trading-ids';
import { assertStDocId } from './st-ids';

// Canonical home is st-ids.ts (leaf module — id mints assert there without
// a cycle); re-exported so existing st-collections import sites keep working.
export { assertStDocId };

// ── Flat roots ─────────────────────────────────────────────────────────────

/** Symbol docs (config + overview/meta fields) — one doc per tracked symbol (merges savant-trader/data/symbols + symbol-meta). */
export const ST_SYMBOLS_ROOT = 'st-symbols';

/** Canonical signal occurrences — one doc per {symbol, barDate, signalType}. */
export const ST_SIGNALS_ROOT = 'st-signals';

/** Run records; per-symbol jobs live in the `jobs` subcollection (7-day TTL). */
export const ST_RUNS_ROOT = 'st-runs';

/** Universal order tickets — signal/program/manual/management origins (was savant-trader/data/order-intents). */
export const ST_ORDER_TICKETS_ROOT = 'st-order-tickets';

/** Position groups (was paper-trading cohorts + live groupings). */
export const ST_POSITION_GROUPS_ROOT = 'st-position-groups';

/** Strategy instances (was paper-trading/instances/items + options-strategy-instances). */
export const ST_STRATEGY_INSTANCES_ROOT = 'st-strategy-instances';

/** Config + status docs (was trading-config/*, status/current). */
export const ST_CONFIG_ROOT = 'st-config';

// ── st-config doc ids ────────────────────────────────────────────────────────

/** Doc id for the run-status singleton under st-config (was savant-trader/data/status/current). */
export const ST_CONFIG_STATUS_DOC = 'status';

/** Doc id for the RH credential canary's daily status under st-config — written by
 *  the scheduled `rhCredentialCanary` pass, read per-owner (userId field). */
export const ST_CONFIG_RH_CREDENTIAL_CANARY_DOC = 'rhCredentialCanary';

/** Doc id for the signal-review pane state under st-config — per-symbol
 *  `lastOpenedAt` stamps (SignalReviewStateDoc, Thread #1117). */
export const SIGNAL_REVIEW_CONFIG_DOC = 'signalReview';

/** Doc id for the options-enabled symbols mirror under st-config — the SA
 *  `optionsEnabled=true` set intersected with ST's onboarded universe,
 *  maintained by functions/scripts/options-enabled-sync.ts (#1831). */
export const ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC = 'optionsEnabledSymbols';

/** st-config/optionsEnabledSymbols — dropdown read model for the
 *  OPTIONS_ENABLED pseudo-filter. `symbols` is sorted/deduped/uppercase;
 *  `source` records which script mode last wrote it. */
export interface StOptionsEnabledSymbolsDoc {
  symbols: string[];
  /** ISO timestamp of the last sync run that wrote this doc. */
  updatedAt: string;
  source: 'manual' | 'sa-reconcile';
}

/** `st-config/{docId}` — hosts heterogeneous singletons/user docs (status, autoPaper, {uid} trading config). */
export function stConfigDocPath(docId: string): string {
  assertStDocId(docId);
  return `${ST_CONFIG_ROOT}/${docId}`;
}

// ── Flat roots (cont.) ───────────────────────────────────────────────────────

/** User-defined symbol lists — {uid}_{KEY} doc ids (was savant-trader/data/symbol-lists). */
export const ST_SYMBOL_LISTS_ROOT = 'st-symbol-lists';

/** Backtest run/job metadata (was backtest-runs). */
export const ST_BACKTEST_RUNS_ROOT = 'st-backtest-runs';

/** Backtest permutation results (was backtest-permutations). */
export const ST_BACKTEST_PERMUTATIONS_ROOT = 'st-backtest-permutations';

/** Selection-replay run headers (Topic #1238, Thread #1240). */
export const ST_OPTIONS_REPLAY_RUNS_ROOT = 'st-options-replay-runs';

/** Selection-replay contract lists — one doc per run (single-symbol runs, #1430). */
export const ST_OPTIONS_CONTRACT_LISTS_ROOT = 'st-options-contract-lists';

/**
 * Contract-list doc id IS the runId — a replay run and its contract list
 * are 1:1 by construction (single-symbol runs, #1430), so no composite key
 * is needed. Kept as a named seam so the "listDocId = runId" contract has
 * one home; analysis result docs build on it as `{runId}_{exitId}`.
 * runIds themselves contain `_` — never parse them.
 */
export function stOptionsContractListDocId(runId: string): string {
  return runId;
}

/** Backtest-analytics result docs — one doc per (contract list × exit
 *  strategy), `AnalysisResultDoc` shape (Topic #1238, Thread #1266).
 *  The `st-options-*` family is deliberately flat (replay-runs,
 *  contract-lists, analysis-results) — composite doc ids, not the
 *  anchored pattern; revisit if a fourth record kind appears. */
export const ST_OPTIONS_ANALYSIS_RESULTS_ROOT = 'st-options-analysis-results';

/**
 * Analysis-result doc id is deterministic: `{contractListDocId}_{exitId}`.
 * Single home for the doc-key format — the analyzer worker writes it and
 * readers construct it without a lookup. `exitId` is registry-guarded to
 * `/^[a-z0-9][a-z0-9-]*$/` (no `_`, no `/`), so the suffix is unambiguous — but never
 * parse it back; both halves are only ever reassembled from the task
 * payload, not split out of the doc id.
 */
export function stOptionsAnalysisResultDocId(contractListDocId: string, exitId: string): string {
  return `${contractListDocId}_${exitId}`;
}

// ── st-runs subcollections ─────────────────────────────────────────────────

/** Jobs subcollection name under a run doc — single source; functions barrel re-exports. */
export const ST_JOBS_SUBCOLLECTION_NAME = 'jobs';

/**
 * Jobs subcollection path for a run: `st-runs/{runId}/jobs`.
 * Job docs are ephemeral — deleted by the 7-day TTL pass (BE task #1010).
 */
export function stRunJobsPath(runId: string): string {
  assertStDocId(runId);
  return `${ST_RUNS_ROOT}/${runId}/${ST_JOBS_SUBCOLLECTION_NAME}`;
}

/** Job document path: `st-runs/{runId}/jobs/{SYM}` (even segments). Symbol normalized to uppercase, matching peer builders. */
export function stRunJobDocPath(runId: string, symbol: string): string {
  assertStDocId(runId);
  assertStDocId(symbol);
  return `${stRunJobsPath(runId)}/${symbol.toUpperCase()}`;
}

// ── Anchored roots ─────────────────────────────────────────────────────────
// Same anchor pattern as paper-trading/portfolio: `{root}/{kind}/items/{id}`.
// st-paper-trading drops the legacy 'instances' kind (→ st-strategy-instances)
// and 'cohorts' kind (→ st-position-groups).

/** Root collection for all paper-trading records. */
export const ST_PAPER_TRADING_ROOT = 'st-paper-trading';

/**
 * Record kinds housed under the `st-paper-trading` root.
 * Values match PaperTradingKind spellings exactly (minus instances/cohorts,
 * which moved to st-strategy-instances / st-position-groups) so dual-write
 * code can pass a legacy PaperTradingKind straight through — the helpers
 * below accept both enums.
 */
export enum StPaperTradingKind {
  ACCOUNT = 'account',
  TRADE = 'trade',
  STATS = 'stats',
  RAW_QUOTE = 'raw-quote',
  ANALYSIS_DATASET = 'analysis-dataset',
  ANALYSIS_SLICE = 'analysis-slice',
  SIGNAL_REJECTION = 'signal-rejection',
}

/**
 * Kinds accepted by the st-paper-trading path helpers — StPaperTradingKind
 * plus the legacy PaperTradingKind members (deliberately a plain union:
 * dual-write callers hold PaperTradingKind; instance/cohort are caught
 * loudly by the runtime guard rather than a compile error that would
 * complicate legitimate pass-through code).
 */
export type StPaperTradingPathKind = StPaperTradingKind | PaperTradingKind;

const ST_PAPER_TRADING_ANCHORS: Record<StPaperTradingKind, string> = {
  [StPaperTradingKind.ACCOUNT]: 'accounts',
  [StPaperTradingKind.TRADE]: 'trades',
  [StPaperTradingKind.STATS]: 'stats',
  [StPaperTradingKind.RAW_QUOTE]: 'raw-quotes',
  [StPaperTradingKind.ANALYSIS_DATASET]: 'analysis-datasets',
  [StPaperTradingKind.ANALYSIS_SLICE]: 'analysis-slices',
  [StPaperTradingKind.SIGNAL_REJECTION]: 'signal-rejections',
};

function stPaperTradingAnchor(kind: StPaperTradingPathKind): string {
  // Own-property check — a truthy-lookup would also pass inherited
  // Object.prototype members ('toString', 'constructor', …).
  if (!Object.hasOwn(ST_PAPER_TRADING_ANCHORS, kind)) {
    // instance/cohort have no st-paper-trading anchor — they moved to
    // st-strategy-instances / st-position-groups.
    throw new Error(`st-paper-trading: no anchor for kind '${kind}'`);
  }
  return ST_PAPER_TRADING_ANCHORS[kind as StPaperTradingKind];
}

/** Collection path for a kind's `items` subcollection (odd segments). */
export function stPaperTradingItemsPath(kind: StPaperTradingPathKind): string {
  return `${ST_PAPER_TRADING_ROOT}/${stPaperTradingAnchor(kind)}/items`;
}

/** Document path for a paper-trading record (even segments). */
export function stPaperTradingDocPath(kind: StPaperTradingPathKind, id: string): string {
  assertStDocId(id);
  return `${stPaperTradingItemsPath(kind)}/${id}`;
}

/** Root collection for portfolio records. */
export const ST_PORTFOLIO_ROOT = 'st-portfolio';

/** Record kinds housed under the `st-portfolio` root. */
export enum StPortfolioKind {
  BUCKET = 'bucket',
  ATTRIBUTION = 'attribution',
}

/** Anchor doc name per portfolio kind — exported so the #1007 mirror can
 *  invert it (legacy anchor → kind) instead of re-encoding the map. */
export const ST_PORTFOLIO_ANCHORS: Record<StPortfolioKind, string> = {
  [StPortfolioKind.BUCKET]: 'buckets',
  [StPortfolioKind.ATTRIBUTION]: 'attributions',
};

function stPortfolioAnchor(kind: StPortfolioKind): string {
  // Same own-property guard as the paper-trading helper — keeps cast/plural
  // anchors ('buckets' vs 'bucket') from producing 'st-portfolio/undefined/items'.
  if (!Object.hasOwn(ST_PORTFOLIO_ANCHORS, kind)) {
    throw new Error(`st-portfolio: no anchor for kind '${kind}'`);
  }
  return ST_PORTFOLIO_ANCHORS[kind];
}

/** Collection path for a kind's `items` subcollection (odd segments). */
export function stPortfolioItemsPath(kind: StPortfolioKind): string {
  return `${ST_PORTFOLIO_ROOT}/${stPortfolioAnchor(kind)}/items`;
}

/** Document path for a portfolio record (even segments). */
export function stPortfolioDocPath(kind: StPortfolioKind, id: string): string {
  assertStDocId(id);
  return `${stPortfolioItemsPath(kind)}/${id}`;
}

/** Root collection for RH-scanner records (#1098). */
export const ST_SCANNER_ROOT = 'st-scanner';

/**
 * Record kinds housed under the `st-scanner` root: `proposals` (persisted
 * curation proposals from scanner-vs-universe compares) and `latest-runs`
 * (one cached latest discovery result per recipe, #1232/#1254). The helpers
 * are per-kind named functions (arity-0) rather than kind-parameterized
 * maps — a two-kind surface doesn't need guard machinery yet.
 */
export type StScannerKind = 'proposals' | 'latest-runs';

/** Anchor doc name for curation proposals. */
export const ST_SCANNER_PROPOSALS_ANCHOR = 'proposals';

/** Collection path for curation proposals (odd segments). */
export function stScannerProposalsPath(): string {
  return `${ST_SCANNER_ROOT}/${ST_SCANNER_PROPOSALS_ANCHOR}/items`;
}

/** Document path for a curation proposal (even segments). */
export function stScannerProposalDocPath(id: string): string {
  assertStDocId(id);
  return `${stScannerProposalsPath()}/${id}`;
}

/** Anchor doc name for scan latest-run cache docs. */
export const ST_SCANNER_LATEST_RUNS_ANCHOR = 'latest-runs';

/** Collection path for scan latest runs (odd segments). */
export function stScannerLatestRunsPath(): string {
  return `${ST_SCANNER_ROOT}/${ST_SCANNER_LATEST_RUNS_ANCHOR}/items`;
}

/**
 * Document path for a recipe's latest run (even segments). Doc id IS the
 * recipeId — setDoc overwrite keeps the cache exactly one doc per recipe.
 */
export function stScannerLatestRunDocPath(recipeId: string): string {
  assertStDocId(recipeId);
  return `${stScannerLatestRunsPath()}/${recipeId}`;
}

/** Order-ticket doc path — `st-order-tickets/{liv|pap}_{id}` (#1975: the
 *  canonical guarded home; tracking.ts's `orderTicketDocPath` delegates
 *  here so the ticket-id floor can't be bypassed by a raw
 *  `collection(ST_ORDER_TICKETS_ROOT).doc(...)`). */
export function stOrderTicketDocPath(ticketId: string): string {
  assertStDocId(ticketId);
  return `${ST_ORDER_TICKETS_ROOT}/${ticketId}`;
}

/** Document path for a strategy instance — `st-strategy-instances/{id}`
 *  (#1975: previously interpolated raw at 7 FE/BE sites). */
export function stStrategyInstanceDocPath(instanceId: string): string {
  assertStDocId(instanceId);
  return `${ST_STRATEGY_INSTANCES_ROOT}/${instanceId}`;
}

/** Document path for a position group — `st-position-groups/{id}` (#1975). */
export function stPositionGroupDocPath(groupId: string): string {
  assertStDocId(groupId);
  return `${ST_POSITION_GROUPS_ROOT}/${groupId}`;
}

/** Document path for a symbol-list membership doc —
 *  `st-symbol-lists/{ownerUid}_{listKey}` (#1975: composite id minted inline
 *  at the call sites; both segments floored). */
export function stSymbolListDocPath(ownerUid: string, listKey: string): string {
  assertStDocId(ownerUid);
  assertStDocId(listKey);
  return `${ST_SYMBOL_LISTS_ROOT}/${ownerUid}_${listKey}`;
}
