/**
 *
 * Shared TypeScript contracts for the paper-trading engine (Blueprint #557).
 *
 * Record kinds live under one root collection `paper-trading` with
 * kind-anchor docs and `items` subcollections — see
 * `shared/paper-trading-ids.ts` for paths and ID builders.
 *
 * The trade doc is the lifecycle aggregate: one doc carries ticket, order,
 * fills, legs, marks, and per-variant exit evaluations so a single trade's
 * full history is readable without cross-collection lookups.
 */

import { OptionType, OptionQuoteSource } from './options-common';
import { TradeSide, type EquityCurvePoint } from './common';
import type { StrategyInstanceConfig } from './options-strategy-engine-contracts';
import type { StSignalStatus, StSignalTimeframe } from './st-signals';
import { PaperTradingKind } from './paper-trading-ids';
// Type-only — no runtime cycle (analysis contracts import PaperTradingKind
// as a value from ./paper-trading-ids and enums from this module).
import type {
  AnalysisDatasetDoc,
  AnalysisSlice,
} from './analysis-dataset-contracts';

export { PaperTradingKind } from './paper-trading-ids';

// ── Base ───────────────────────────────────────────────────────────────────

export interface PaperTradingDocBase {
  kind: PaperTradingKind;
  id: string;
  createdAt: string; // ISO
  updatedAt: string;
}

// ── Account ────────────────────────────────────────────────────────────────

/**
 * The paper account — one per user (RH parity: a single account holding
 * positions from every source). Cash is tracked but never enforced;
 * negative balances are permitted and visible.
 */
export interface PaperAccount extends PaperTradingDocBase {
  kind: PaperTradingKind.ACCOUNT;
  userId: string;
  cash: number;
  equity: number;
  realizedPnl: number;
  openTradeCount: number;
}

// ── Trade lifecycle ────────────────────────────────────────────────────────

export enum PaperTradeStatus {
  PENDING = 'PENDING',     // order accepted, awaiting fill (e.g. expression awaiting noon-PT pass)
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  EXPIRED = 'EXPIRED',
  ASSIGNED = 'ASSIGNED',
  CANCELLED = 'CANCELLED', // PENDING trade cancelled before fill — never held
}

/**
 * Statuses writers may stamp on a PaperTrade (#984) — PENDING excluded:
 * pending expression lives on order tickets (st-order-tickets), so
 * trade docs are created only after contract resolution. PENDING stays in
 * the enum for legacy docs and read paths.
 */
export type PaperTradeWritableStatus = Exclude<PaperTradeStatus, PaperTradeStatus.PENDING>;
export const PAPER_TRADE_WRITABLE_STATUSES: readonly PaperTradeWritableStatus[] = [
  PaperTradeStatus.OPEN,
  PaperTradeStatus.CLOSED,
  PaperTradeStatus.EXPIRED,
  PaperTradeStatus.ASSIGNED,
  PaperTradeStatus.CANCELLED,
];

/**
 * Lifecycle-active trade statuses (#1004) — a position group counts a
 * member as "open" while its trade is PENDING, OPEN, or ASSIGNED. One
 * definition shared by the cohort→group mapper, the accept-path rebuild,
 * and the st-position-groups audit so rollups agree everywhere.
 */
export const LIFECYCLE_OPEN_TRADE_STATUSES: ReadonlySet<PaperTradeStatus> = new Set([
  PaperTradeStatus.PENDING,
  PaperTradeStatus.OPEN,
  PaperTradeStatus.ASSIGNED,
]);

export enum PaperTradeSource {
  STRATEGY = 'strategy',
  SIGNAL = 'signal',
  MANUAL = 'manual',
}

export interface PaperFill {
  fillId: string;
  role: 'entry' | 'exit';
  date: string;                     // market date or ISO timestamp
  price: number;
  quantity: number;
  /** Fill provenance: RH_MCP = live quote, AV_EOD = EOD option bars,
   *  SDS_BARS = stored daily bars (historical backfill). Bars-sourced
   *  fills carry no `rawQuoteRef` — the bar is reproducible from
   *  symbol-data. */
  quoteSource:
    | OptionQuoteSource.RH_MCP
    | OptionQuoteSource.AV_EOD
    | OptionQuoteSource.SDS_BARS;
  rawQuoteRef?: string;             // rq- doc id
}

interface PaperTradeLegBase {
  side: TradeSide;
  quantity: number;
  multiplier: number;               // 100 for option legs, 1 for shares
  entryMark: number;
  lastMark: number;
  /**
   * Lifecycle metadata carried for legs migrated from / managed by the
   * options-strategy-engine view. `id` is the human leg id
   * (`CALL-97.50-2026-10-30`); `outcome`/`closeDate` are written at
   * settlement.
   */
  id?: string;
  openDate?: string;
  closeDate?: string;
  outcome?: 'EXPIRED_WORTHLESS' | 'ASSIGNED';
}

/**
 * A trade leg — discriminated union on `kind`. Option legs require the full
 * contract identity; share legs carry none of it.
 */
export type PaperTradeLeg = PaperTradeLegBase & (
  | {
      kind: 'option';
      contractID: string;           // OCC id, e.g. SPY250817P00770000
      type: OptionType;
      strike: number;
      expiration: string;           // ISO date
    }
  | { kind: 'share' }
);

/**
 * Date → mark entry in a trade's `marks` map. Entries may carry only a
 * position mark (engine mark-pass) or only the underlying close (settlement
 * / held-shares updates pre-ledger), so both fields are optional — eval
 * variants must tolerate whichever is present.
 */
export interface PaperMark {
  mark?: number;
  underlyingClose?: number;
}

export interface VariantExitEvent {
  date: string;
  /** Exit-basis per-contract price: today's mark for eval-triggered exits;
   *  0 for worthless expiry; intrinsic value for assignment. */
  price: number;
  pnl: number;
  daysHeld: number;
}

/**
 * One exit variant's independent lifecycle evaluation on a trade. Exactly
 * one run per trade is `governing` (mirrors the real-world constraint that
 * the broker allows one exit type per order); all others are shadow
 * measurement tracks that never touch cash or the position.
 */
export interface VariantRun {
  variantKey: string;
  governing: boolean;
  state: 'ACTIVE' | 'EXITED';
  /**
   * Variant-specific working state. Key conventions per variant:
   * `trailing-stop` writes `lowWaterMark`/`highWaterMark` (side-dependent);
   * `initial-stop`, `time-stop`, and `limit-stddev` keep no working state
   * (`daysHeld` is derived from the entry fill at eval time).
   */
  workingState: Record<string, number>;
  exitEvent?: VariantExitEvent;
}

export interface PaperOrderTerms {
  side: TradeSide;
  type: string;                     // MARKET | LIMIT | ...
  quantity: number;
  limitPrice?: number;
  stopPrice?: number;
}

/** Signal provenance for trades accepted from the signal-order page. */
export interface PaperTicket {
  /** Caller-passed signal id — absent on manual-origin minted trades. */
  signalId?: string;
  refId: string;                    // order-ticket refId (idempotency lineage)
  acceptedAt: string;               // ISO
  /** Canonical `st-order-tickets/{liv|pap}_{id}` doc id — set on trades
   *  minted from a staged ticket by the expression-fill pass (#1005);
   *  the dedupe key that makes a ticket consumable exactly once. */
  ticketId?: string;
}

/**
 * The trade lifecycle aggregate — order, fills, legs, marks, and variant
 * evaluations in one doc.
 */
export interface PaperTrade extends PaperTradingDocBase {
  kind: PaperTradingKind.TRADE;
  status: PaperTradeStatus;
  /** Owning `acct-{userId}` — needed by server-side fills (no auth context). */
  userId?: string;
  // dimension fields — rollup axes
  source: PaperTradeSource;
  strategyInstanceId?: string;
  /** @deprecated #1661 — pre-cutover accept-flow stamp; the legacy
   *  legacy cohort doc id. New trades never carry it; readers
   *  resolve membership via `positionGroupId ?? cohortId` until the
   *  backfill stamps positionGroupId on every accept-flow trade. */
  cohortId?: string;
  /** Owning position group (st-position-groups/{id}, #984) — supersedes
   *  `cohortId`; the only member-stamp on new trades. */
  positionGroupId?: string;
  signalId?: string;
  symbol: string;
  expression: string;               // 'EQ' | 'CSP' | 'BCS' | ...
  /** Resolved contract fields denormalized to top level for analysis
   *  indexing (#984) — written when the expression-fill pass resolves a
   *  contract; absent on share trades. */
  strike?: number;
  expiration?: string;              // ISO date
  optionType?: OptionType;
  /** variantKey governing the real lifecycle. On trades carrying
   *  `governingPolicy`, this MIRRORS what actually governs: seeded as
   *  `'trailing-8'` at mint (the policy fallback — `seedVariantRuns`
   *  requires a terminal-family key, so a policy pick like `ma-close-*`
   *  can't be seeded), rewritten to the policy's selection on each eval
   *  day, and rewritten to an independent closer's key when one fires the
   *  real exit. Read surfaces (exitReason, trade detail) always see what
   *  actually governed. On non-policy trades it is the static seed. */
  governingVariant: string;
  /** Present on curated signal trades — the eval path recomputes the
   *  governing run each day via the named policy instead of honoring a
   *  static `governingVariant`. Absent on trades using static governing. */
  governingPolicy?: GoverningPolicy;
  // lifecycle payloads
  ticket?: PaperTicket;
  order: PaperOrderTerms;
  fills: PaperFill[];
  legs: PaperTradeLeg[];
  marks: Record<string, PaperMark>; // 'YYYY-MM-DD' → mark
  /** Contract-selection recipe carried by PENDING expression trades until
   *  the noon-PT pass resolves a contract (kept post-fill as provenance). */
  expressionTemplate?: SignalExpressionTemplate;
  variantRuns: VariantRun[];
  /** Denormalized `variantRuns[].variantKey` list for array-contains queries. */
  variantKeys: string[];
  realizedPnl: number;
  unrealizedPnl: number;
  capitalRequired?: number;
  /** ISO timestamp of the most recent mark write (engine adapter view). */
  lastMarkedAt?: string;
  /**
   * Verbatim legacy `PositionStatus` for engine-managed trades — preserved so
   * statuses without a PaperTradeStatus equivalent (e.g. COVERED_CALL_OPEN)
   * survive the round-trip.
   */
  legacyStatus?: string;
  /**
   * Assignment outcome — set when a short option expires ITM and the
   * position converts to held shares (ASSIGNED status).
   */
  assignment?: {
    strikePrice: number;
    underlyingCloseAtExpiration: number;
    /** Market date (YYYY-MM-DD) the position was assigned. */
    assignedAt: string;
  };
  /** Held shares after assignment (ASSIGNED status). `quantity` is in
   *  contracts, not shares (×100 = shares) — legacy naming, do not rename
   *  without a doc migration. */
  shares?: {
    quantity: number;
    costBasis: number;
  };
  // ── Auto-paper provenance stamps (Thread #904) — set only on trades
  // created by the run-completion auto-ingest; all absent on manual trades.
  /** Signal type that fired, e.g. 'D_ST_TREND_RIDER_V1_LONG'. */
  signalType?: string;
  /** Signal timeframe — 'D' originally; '2D' admitted under #1820 (ingest
   *  whitelist lands in #1825).
   *  Canonical type: StSignalTimeframe (@st/signals). */
  signalTimeframe?: StSignalTimeframe;
  /** YYYY-MM-DD bar the signal fired on (dedupe component). */
  signalBarDate?: string;
  /** 'INTERIM' | 'CONFIRMED' — signal status at capture time.
   *  Canonical type: StSignalStatus (@st/signals). */
  signalStatus?: StSignalStatus;
  /** ST run that produced the signal. */
  signalRunId?: string;
  /** Scalar indicator snapshot, verbatim from the signal entry. */
  signalIndicators?: Record<string, number | string | null>;
  /** Symbol-meta slice dims denormalized at ingest. */
  sector?: string;
  industry?: string;
  marketCapTier?: string;
  /** Symbol list that admitted this trade into capture (e.g. 'PRIMARY'). */
  captureList?: string;
}

/**
 * Dedicated system uid for auto-papered signal trades (Thread #904).
 * Segregates the forensics dataset from live/manual activity; the
 * `acct-auto-paper` account doc self-creates via `baseAccount` on first fill.
 */
export const AUTO_PAPER_USER_ID = 'auto-paper';

// ── Signal expression templates ─────────────────────────────────────────────

/**
 * One configured option expression for an accepted-as-paper signal —
 * a single-leg contract-selection recipe at a concrete coordinate
 * (option type, side, target delta, target DTE). PENDING expression
 * trades carry their template until the noon-PT expression-fill-pass
 * resolves a real contract.
 */
export interface SignalExpressionTemplate {
  /** Stable key stored in `cohort.expressionTemplates` (e.g. 'csp-030-45'). */
  key: string;
  /** Expression code written to `trade.expression` and the trade-id desc. */
  expression: string;           // 'CSP' | 'LC' | 'SC' | 'LP' | ...
  optionType: OptionType;
  side: TradeSide;
  /** Unsigned magnitude (e.g. 0.3); consumers sign by `optionType`
   *  (put → negative, call → positive) before coordinate selection. */
  targetDelta: number;
  /** Concrete target days-to-expiration — the selector picks the listed
   *  expiration nearest to it, not a band. */
  targetDte: number;
  /** @deprecated Retired with the band scorer (#1502) — selection now
   *  uses the concrete `targetDte` coordinate. Retained optional so
   *  persisted templates remain readable; nothing reads it. */
  minDte?: number;
  /** @deprecated See `minDte`. */
  maxDte?: number;
}

/**
 * Default expression templates by signal direction. The signal-order page
 * (#567) and strategy-builder (#568) may make these configurable later;
 * today the cohort fans out into the underlying plus these expressions.
 */
export const SIGNAL_EXPRESSION_TEMPLATES: Record<TradeSide, SignalExpressionTemplate[]> = {
  [TradeSide.LONG]: [
    {
      key: 'csp-030-45',
      expression: 'CSP',
      optionType: OptionType.PUT,
      side: TradeSide.SHORT,
      targetDelta: 0.3,
      targetDte: 45,
    },
    {
      key: 'lc-050-30',
      expression: 'LC',
      optionType: OptionType.CALL,
      side: TradeSide.LONG,
      targetDelta: 0.5,
      targetDte: 30,
    },
  ],
  [TradeSide.SHORT]: [
    {
      key: 'sc-030-45',
      expression: 'SC',
      optionType: OptionType.CALL,
      side: TradeSide.SHORT,
      targetDelta: 0.3,
      targetDte: 45,
    },
    {
      key: 'lp-050-30',
      expression: 'LP',
      optionType: OptionType.PUT,
      side: TradeSide.LONG,
      targetDelta: 0.5,
      targetDte: 30,
    },
  ],
};

/**
 * Variant runs seeded on new trades (#652): a single governing trailing
 * stop — the real-world "one stop per position" model. `trailing-8` is
 * the default; instances carry their configured pct. 'none' is no longer
 * seeded; existing docs with inert 'none' runs are unaffected (the key
 * never parses, so it can never fire).
 */
export const DEFAULT_TRAILING_STOP_KEY = 'trailing-8';
/** Inert legacy key — parses to nothing, can never fire; kept on existing
 *  docs only, never offered for new trades. */
export const NONE_VARIANT_KEY = 'none';
export const SIGNAL_GOVERNING_VARIANT = DEFAULT_TRAILING_STOP_KEY;
export const SIGNAL_SHADOW_VARIANT_KEYS: string[] = [];

// ── Curated signal trades (Thread #906) ────────────────────────────────────

/**
 * The tracked exit set seeded on every curated signal trade — minted
 * historical picks AND live signal captures. Each key evaluates daily;
 * only the policy-selected governing run (or an independent closer)
 * closes the position. `trailing-8` must always be present — it is the
 * governing-policy fallback when the deepest stop sits below entry.
 */
export const CURATED_VARIANT_KEYS: readonly string[] = [
  'trailing-5',
  DEFAULT_TRAILING_STOP_KEY, // 'trailing-8' — the policy fallback
  'ma-close-20',
  'ma-close-50',
  'ma-close-100',
  'target-50',
  'target-100',
];

/**
 * Marker carried on `PaperTrade.governingPolicy` — the eval path runs the
 * governing-selection policy each day instead of honoring a static
 * `governingVariant`: among the below-price stop rules (`trailing-*`,
 * `ma-close-*`), the ACTIVE run whose current stop level is deepest below
 * the trade's high watermark governs — unless that stop sits below the
 * entry fill price, in which case `trailing-8` governs. Shorts mirror.
 * Only ACTIVE runs are candidates; if `trailing-8`'s own run is already
 * EXITED the fallback can't apply and the deepest ACTIVE candidate
 * governs instead.
 */
export const CURATED_GOVERNING_POLICY = 'deepest-stop-else-trailing-8' as const;
export type GoverningPolicy = typeof CURATED_GOVERNING_POLICY;

// ── Cohort ─────────────────────────────────────────────────────────────────

/**
 * One accepted-as-paper signal fanned out: the underlying trade plus one
 * trade per configured expression template.
 */
// ── Strategy instance ──────────────────────────────────────────────────────

/** Strategy instance config — canonical home is `st-strategy-instances` (#1013). */
export interface PaperStrategyInstance extends StrategyInstanceConfig {
  kind: PaperTradingKind.INSTANCE;
  paperAccountId: string;
  governingVariant: string;
}

// ── Exit variants ──────────────────────────────────────────────────────────

export type ExitVariantParams =
  | { type: 'initial-stop'; pct: number }
  | { type: 'trailing-stop'; pct: number }
  | { type: 'time-stop'; days: number }
  | { type: 'limit-stddev'; sdMultiplier: number }
  | { type: 'ma-close'; period: number }
  | { type: 'target'; pct: number };

export interface ExitVariantConfig {
  key: string;      // e.g. 'initial-stop-10', 'trailing-20', 'time-30d', 'limit-sd1'
  label: string;
  params: ExitVariantParams;
}

/**
 * Variant families eligible to govern a real lifecycle (#652): a product
 * gate, not a capability claim — `initial-stop` and `time-stop` have real
 * triggers in `evaluateVariant` but are intentionally not offered for
 * governing (US4: one trailing stop per trade, mirroring a real broker).
 * `limit-stddev` is additionally a stub that cannot fire. `none` is not a
 * family — it's the literal inert key, kept for existing docs.
 */
export type VariantFamily = ExitVariantParams['type'];
export const TERMINAL_VARIANT_FAMILIES: readonly VariantFamily[] = ['trailing-stop'];

/**
 * Sanity bound for pct-param governing stops, shared by the BE registry
 * (`isTerminalVariantKey`) and the FE strategy-builder form — one source
 * so the two can't drift. `pctFraction` is the fraction form (0.08 for
 * `trailing-8`) — the FE divides its key-suffix param by 100. Degenerate
 * values are rejected: `trailing-0` fires on the first mark, and a
 * `trailing-99`/`100+` stop needs a ~99% reversal — protection already
 * meaningless. Family membership is the caller's job via
 * `TERMINAL_VARIANT_FAMILIES` (this bound applies to pct params only).
 */
export function isGoverningEligiblePct(pctFraction: number): boolean {
  return pctFraction > 0 && pctFraction < 1;
}

// ── Stats ──────────────────────────────────────────────────────────────────

export type { EquityCurvePoint } from './common';

/** Rollup stats doc scoped by rollup key (`all`, `inst-{id}`, `var-{key}`, ...). */
export interface PaperStats extends PaperTradingDocBase {
  kind: PaperTradingKind.STATS;
  scope: string;
  totalRealizedPnl: number;
  totalUnrealizedPnl: number;
  openTradeCount: number;
  closedTradeCount: number;
  maxDrawdown: number;
  equityCurve: EquityCurvePoint[];
  /** Premium-roll metrics carried for the engine stats adapter. */
  totalPremiumCollected?: number;
  assignedCount?: number;
  expiredWorthlessCount?: number;
}

// ── Raw quote ──────────────────────────────────────────────────────────────

/** Audit payload for every contract actually touched (fill or mark). */
export interface RawQuoteDoc extends PaperTradingDocBase {
  kind: PaperTradingKind.RAW_QUOTE;
  tradeId: string;
  date: string;
  rawResponse: unknown;
}

// ── Callable contracts (FE ↔ BE) ───────────────────────────────────────────

/** `paperSignalOrder` request — accept a signal as a paper cohort. */
export interface PaperSignalOrderRequest {
  signalId: string;
  symbol: string;
  direction: TradeSide;
  quantity?: number;                // whole shares; the order ticket's sizing wins when present
  refId: string;                    // order-ticket idempotency lineage
}

export interface PaperSignalOrderResponse {
  equityTradeId: string;
  /** Expression member ids — post-#1005 these are the staged-ticket seeds
   *  (the trade materializes under a contract-bearing id at fill); a retry
   *  landing post-fill reports the minted trade ids instead. */
  expressionTradeIds: string[];
  /** Canonical st-position-groups doc id; absent for pre-#1004 cohorts or
   *  when the groups dep is not configured. */
  positionGroupId?: string;
}

/** `listPaperTrades` request — all filters optional AND-combined. */
export interface ListPaperTradesRequest {
  status?: PaperTradeStatus;
  source?: PaperTradeSource;
  strategyInstanceId?: string;
  signalId?: string;
  symbol?: string;
  expression?: string;
  variantKey?: string;
  /** `ticket.ticketId` — the staged `pap_*` ticket that minted the trade
   *  (#1005 dedupe: a minted trade marks its source ticket filled). */
  ticketId?: string;
  /** Auto-paper forensics trades (userId 'auto-paper', Thread #904) are
   *  excluded unless true — they would otherwise flood the user list at
   *  ~hundreds/day. #921's auto-paper surface passes this flag. */
  includeAutoPaper?: boolean;
}

export interface ListPaperTradesResponse {
  trades: PaperTrade[];
}

export interface GetPaperStatsRequest {
  /** Scope id ('all', 'inst-…', 'var-…', 'cohort-…', 'sig-…', 'sym-…').
   *  Omitted → every stats doc (dashboard scope enumeration). */
  scope?: string;
}

export interface GetPaperStatsResponse {
  stats: PaperStats[];
}

export interface GetPaperAccountResponse {
  account: PaperAccount | null;
}

export interface ListExitVariantsResponse {
  variants: ExitVariantConfig[];
}

/** `closePaperTrade` — close an OPEN trade at the live quote (whole unit). */
export interface ClosePaperTradeRequest {
  tradeId: string;
}
export interface ClosePaperTradeResponse {
  tradeId: string;
  /** Net order-level exit price from the live quote. */
  exitPrice: number;
  realizedPnl: number;
  closedAt: string; // ISO
}

/** `cancelPaperTrade` — cancel a PENDING trade before its fill pass. */
export interface CancelPaperTradeRequest {
  tradeId: string;
}
export interface CancelPaperTradeResponse {
  tradeId: string;
}

// ── Curated signal mint + groom-delete (Thread #906) ────────────────────────

/** Hard bound per call — the caller batches larger selections. */
export const GENERATE_PAPER_SIGNAL_TRADES_MAX_ITEMS = 50;
export const DELETE_PAPER_TRADES_MAX_ITEMS = 50;

/** One picked signal occurrence — the minimal identity the mint needs. */
export interface SignalPick {
  symbol: string;
  /** YYYY-MM-DD — the signal's bar date. */
  signalBarDate: string;
  /** e.g. D_ST_TREND_RIDER_V2_LONG — must be a supported signal type. */
  signalType: string;
  /** Signal bar's IBS at fire time — stamped into `signalIndicators` on a
   *  doc-free mint (#1767); persisted docs carry their own indicators. */
  ibs?: number | null;
}

/**
 * `generatePaperSignalTrades` — mint real PaperTrades from picked signal
 * occurrences. Historical picks mint backdated trades (entry at the
 * signal-bar close, marks backfilled from stored bars); the request shape
 * is identical either way. Deterministic trade ids make re-mints no-ops.
 * Dedupe covers the `sig`-origin lineage only — a signal already papered
 * through `paperSignalOrder` (cohort/decisionId lineage) is a separate
 * trade by design.
 */
export interface GeneratePaperSignalTradesRequest {
  items: SignalPick[]; // max GENERATE_PAPER_SIGNAL_TRADES_MAX_ITEMS per call
}

export interface MintResult {
  /** The signal dedupe key (`signalDedupeKey` —
   *  `{SYM}_{signalType}_{barDate}`) — the value written to
   *  `trade.signalId`. NOT `stSignalOccurrenceId`
   *  (`{SYM}_{barDate}_{signalType}`) — a different, non-interchangeable
   *  layout by design (see shared/st-ids.ts). */
  signalId: string;
  /** Set on created/deduped — the deterministic trade id. */
  tradeId?: string;
  status: 'created' | 'deduped' | 'error';
  /** Per-item failure — never fails the whole call. */
  error?: string;
}

export interface GeneratePaperSignalTradesResponse {
  /** One result per request item, in request order. */
  results: MintResult[];
}

/**
 * `deletePaperTrades` — hard-delete unwanted curated signal trades and
 * the artifacts they own: the trade doc (embedded marks/fills/runs die
 * with it), `rq-*` raw-quote audit docs, and the `pap_{tradeId}` order
 * ticket. No tombstones. The groom scope is narrower than
 * `source=SIGNAL`: strategy/manual ids report `failed`, and accept-flow
 * trades (any `cohortId`/`positionGroupId`/`ticket` marker) refuse too —
 * their staged member tickets and cohort/group membership live on other
 * docs this call does not unwind. A lifecycle-open delete rewinds
 * `acct-{userId}.openTradeCount`; cash/equity/realizedPnl are NOT
 * unwound (documented groom drift), and stats docs simply drop the
 * trade from their next recomputed snapshot. Idempotent: a missing id
 * reports in `notFound`, never an error.
 */
export interface DeletePaperTradesRequest {
  tradeIds: string[]; // max DELETE_PAPER_TRADES_MAX_ITEMS per call
}

export interface DeletePaperTradesResponse {
  /** Docs fully removed. */
  deleted: string[];
  /** Ids with no matching trade — idempotent, not an error. */
  notFound: string[];
  /** Per-item failures (e.g. non-signal trade, cascade write error) —
   *  partial batch failure is always reported, never thrown. */
  failed: { tradeId: string; error: string }[];
}

// ── Signal selection review (Thread #1117) ─────────────────────────────────
//
// The /signals/symbol-review pane's wire surface: a per-symbol BUNDLE of
// st-signals occurrences joined server-side to the ledger, and a QUEUE of
// PRIMARY ∪ SECONDARY members for the picker. Checkbox state IS ledger
// membership — the join arrives computed. The FE does build
// signalDedupeKey today (#1759's occurrence join + #1805's rejection
// key verification) — the layout warning on MintResult.signalId still
// stands for mint items, which take the pick fields, never the key.

/** `st-config/signalReview` — per-symbol pane-visit stamps. One doc;
 *  ~288 list members' ISO strings fit trivially. Doc id constant:
 *  `SIGNAL_REVIEW_CONFIG_DOC` (@st/collections). */
export interface SignalReviewStateDoc {
  /** symbol → ISO timestamp of the most recent bundle read for it. */
  lastOpenedAt: Record<string, string>;
}

/** One picker row — a PRIMARY ∪ SECONDARY member with the two fields the
 *  "has unseen signals" badge needs. */
export interface SignalReviewQueueRow {
  symbol: string;
  /** Denormalized st-symbols field — most recent daily signal bar
   *  (YYYY-MM-DD). Absent when the member has no signals. */
  lastDailySignalDate?: string;
  /** Review-state stamp (ISO) — absent until the pane is first opened. */
  lastOpenedAt?: string;
}

/** `getSignalReviewQueue` — picker data for the review universe. */
export interface GetSignalReviewQueueRequest {}
export interface GetSignalReviewQueueResponse {
  /** PRIMARY ∪ SECONDARY members, deduped. */
  rows: SignalReviewQueueRow[];
}

/** One occurrence row — a `st-signals` doc reshaped plus the server-side
 *  ledger join. `checked` = a signal-scoped PaperTrade claims this
 *  occurrence; `tradeId`/`tradeStatus` are the delete target and its
 *  lifecycle state (paired — present only when `checked`). */
export interface SignalReviewOccurrence {
  /** stSignalOccurrenceId — `{SYM}_{barDate}_{signalType}` (doc id). */
  occurrenceId: string;
  symbol: string;
  /** e.g. D_ST_TREND_RIDER_V1_LONG. */
  signalType: string;
  /** YYYY-MM-DD — maps to SignalPick.signalBarDate. */
  signalBarDate: string;
  /** 'D' only in practice — the bundle query filters daily. Carried for
   *  forward-compat if the pane later widens. */
  signalTimeframe: StSignalTimeframe;
  direction: TradeSide;
  signalStatus: StSignalStatus;
  /** Scalar indicator snapshot at fire time, verbatim. */
  signalIndicators: Record<string, number | string | null>;
  /** Run that first wrote this occurrence. */
  sourceRunId: string;
  checked: boolean;
  tradeId?: string;
  tradeStatus?: PaperTradeStatus;
}

/**
 * `getSignalReviewBundle` — everything the pane needs for one symbol in
 * one call: the full daily occurrence log, the ledger join, and the
 * "new since last visit" divider anchor. The read itself stamps
 * `lastOpenedAt[symbol]` — `previousOpenedAt` is the value BEFORE this
 * read stamped (the divider position for this render); `openedAt` is
 * the new stamp (what the next read will report as previousOpenedAt, so
 * the divider is stable across re-fetches within a session).
 */
export interface GetSignalReviewBundleRequest {
  symbol: string;
}
export interface GetSignalReviewBundleResponse {
  symbol: string;
  /** `null` on the symbol's first open → every occurrence is "new". */
  previousOpenedAt: string | null;
  openedAt: string;
  /** Newest barDate first. */
  occurrences: SignalReviewOccurrence[];
}

/**
 * `openSignalReview` — the slim per-symbol open seam (#1759/#1765): the
 * divider stamps + the curation ledger's claims for one symbol, with no
 * `st-signals` read — the pane's list source is the computed indicator
 * payload, not persisted occurrence docs. `getSignalReviewBundle` stays
 * deployed for compat; the pane stops calling it.
 */
export interface OpenSignalReviewRequest {
  symbol: string;
}

/** One ledger claim — a source=SIGNAL PaperTrade asserting membership for
 *  `signalId` (`signalDedupeKey` — `{SYM}_{signalType}_{barDate}`). The FE
 *  joins computed candidates to claims by this key. */
export interface SignalTradeClaim {
  signalId: string;
  tradeId: string;
  status: PaperTradeStatus;
}

export interface OpenSignalReviewResponse {
  symbol: string;
  /** `null` on the symbol's first open → every occurrence is "new". */
  previousOpenedAt: string | null;
  openedAt: string;
  claims: SignalTradeClaim[];
  /** #1805 — persisted rejections for this symbol: `signalId`
   *  (`signalDedupeKey`) values the curator has ruled out. Rejected
   *  occurrences leave the default list view and their dots leave the
   *  emitted series (rendered as 'X' ghosts by the chart). */
  rejections: string[];
}

/** `st-paper-trading/signal-rejections/items/{signalId}` (#1805) — the
 *  curation ledger's "ruled out" record. Doc id IS the dedupe key —
 *  one decision per occurrence, idempotent rewrites. Rejection is not a
 *  trade, so it can't ride the claims seam (a `signalId` on a
 *  PaperTrade); it gets its own anchored kind beside the ledger.
 *
 *  Self-describing (`kind`/`id`/stamps) like the `PaperTradingDocBase`
 *  siblings, but deliberately OUTSIDE the `PaperTradingDoc` union: that
 *  union feeds the generic repository machinery (`getItem`/`listItems`
 *  guards over trade-lifecycle records), and a curation ruling isn't
 *  one — the rejection path has its own slim deps instead. `kind` is a
 *  literal, not the enum, because `StPaperTradingKind` lives in
 *  st-collections and this module can't import it (the PaperTradingKind
 *  enum moved to paper-trading-ids for the same cycle). */
export interface SignalRejectionDoc {
  /** Anchored-kind discriminator — `StPaperTradingKind.SIGNAL_REJECTION`. */
  kind: 'signal-rejection';
  /** Doc id — `signalDedupeKey` `{SYM}_{signalType}_{barDate}`. */
  id: string;
  symbol: string;
  signalType: string;
  /** YYYY-MM-DD — the rejected candidate's bar date. */
  barDate: string;
  /** ISO stamp of the ruling. */
  rejectedAt: string;
  /** uid that rejected it. */
  rejectedBy: string;
  createdAt: string;
  updatedAt: string;
}

/** `setSignalRejection` (#1805) — set or clear one occurrence's
 *  rejection. `rejected:false` deletes the record (un-reject restores
 *  the occurrence to not-determined). */
export interface SetSignalRejectionRequest {
  symbol: string;
  signalType: string;
  /** YYYY-MM-DD. */
  signalBarDate: string;
  rejected: boolean;
}

export interface SetSignalRejectionResponse {
  /** The dedupe key the write landed on — echoed so the FE can verify
   *  its join target without rebuilding the key itself. */
  signalId: string;
  rejected: boolean;
}

/**
 * One computed occurrence row (#1759) — a detector candidate from the
 * indicator payload's `dotMarkers`, joined to the curation ledger by
 * `signalDedupeKey`. No `st-signals` doc backs it — `occurrenceId`
 * (`stSignalOccurrenceId` layout, `{SYM}_{barDate}_{signalType}`) is
 * derived, not persisted.
 */
export interface SignalReviewComputedOccurrence {
  occurrenceId: string;
  symbol: string;
  /** e.g. D_ST_TREND_RIDER_V1_LONG — feeds SignalPick.signalType. */
  signalType: string;
  /** YYYY-MM-DD — the candidate's bar date. */
  signalBarDate: string;
  direction: 'long' | 'short';
  /** Detector family — 'V1' | 'V2' | 'TS' | 'TB'. */
  version: string;
  /** Signal bar's IBS (partition-attached; null when uncomputable). */
  ibs?: number | null;
  /** True for IBS-suppressed candidates — behind the pane's opt-in. */
  suppressed: boolean;
  /** False for signal types the mint path can't take (non-trend-rider) —
   *  the checkbox disables with an explanation rather than erroring. */
  mintable: boolean;
  checked: boolean;
  /** #1805 — a persisted `signal-rejections` record exists for this
   *  occurrence's dedupe key. Tri-state disposition:
   *  checked→accepted, rejected→rejected, else not-determined. */
  rejected: boolean;
  tradeId?: string;
  tradeStatus?: PaperTradeStatus;
}

/** The FE→mint bridge — a review row to the existing mint request item.
 *  Both sides already call the field `signalBarDate`; the function's job
 *  is stripping — `occurrenceId` (a different, non-interchangeable id
 *  layout) and the join fields can never leak into a mint item the way
 *  a type cast would carry them. Accepts any row carrying the three pick
 *  fields — persisted `SignalReviewOccurrence` or computed
 *  `SignalReviewComputedOccurrence` (#1759). */
export function signalPickFromReviewOccurrence(
  occ: Pick<SignalPick, 'symbol' | 'signalBarDate' | 'signalType'> & { ibs?: number | null },
): SignalPick {
  return {
    symbol: occ.symbol,
    signalBarDate: occ.signalBarDate,
    signalType: occ.signalType,
    ...(occ.ibs != null ? { ibs: occ.ibs } : {}),
  };
}

// ── Union + guards ─────────────────────────────────────────────────────────

export type PaperTradingDoc =
  | PaperAccount
  | PaperTrade
  | PaperStrategyInstance
  | PaperStats
  | RawQuoteDoc
  | AnalysisDatasetDoc
  | AnalysisSlice;

export function isPaperAccount(d: PaperTradingDoc): d is PaperAccount {
  return d.kind === PaperTradingKind.ACCOUNT;
}
export function isPaperTrade(d: PaperTradingDoc): d is PaperTrade {
  return d.kind === PaperTradingKind.TRADE;
}
export function isPaperStats(d: PaperTradingDoc): d is PaperStats {
  return d.kind === PaperTradingKind.STATS;
}
export function isPaperStrategyInstance(d: PaperTradingDoc): d is PaperStrategyInstance {
  return d.kind === PaperTradingKind.INSTANCE;
}
export function isRawQuoteDoc(d: PaperTradingDoc): d is RawQuoteDoc {
  return d.kind === PaperTradingKind.RAW_QUOTE;
}
export function isAnalysisDatasetDoc(d: PaperTradingDoc): d is AnalysisDatasetDoc {
  return d.kind === PaperTradingKind.ANALYSIS_DATASET;
}
export function isAnalysisSliceDoc(d: PaperTradingDoc): d is AnalysisSlice {
  return d.kind === PaperTradingKind.ANALYSIS_SLICE;
}
