/**
 * Typed return shapes for RobinhoodMcpClient.
 *
 * These are frontend-only types — they represent the parsed, typed view of
 * raw MCP tool responses. They do not duplicate shared/broker-types.ts
 * (which are BE normalization output shapes). `OrderSide` is defined here
 * because the FE does not import from shared/broker-types.ts; the literal
 * values ('buy' | 'sell') are the same domain concept.
 */

import type { ToolExecutionErrorCategory } from '@robinhood-mcp/contracts';

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export interface AccountInfo {
  accountNumber: string;
  accountName: string;
  accountType: string;
  agenticAllowed: boolean;
}

// ---------------------------------------------------------------------------
// Portfolio
// ---------------------------------------------------------------------------

export interface PortfolioSnapshot {
  totalValue: number | null;
  equityValue: number | null;
  cash: number | null;
  buyingPower: number | null;
  /** Margin exposure if the MCP response provides it. Null when unavailable. */
  marginExposure: number | null;
}

// ---------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------

export interface EquityPosition {
  symbol: string;
  quantity: number | null;
  averageBuyPrice: number | null;
  sharesHeldForSells: number | null;
}

export interface OptionPosition {
  instrumentId: string;
  chainSymbol: string;
  /** Call/put — NOT on the positions wire; populated by a
   *  get_option_instruments join downstream (the wire's `type` field is
   *  position side, not contract type). Empty until joined (#1481). */
  optionType: string;
  /** Call/put strike — same instrument-join provenance as optionType. */
  strikePrice: number | null;
  /** Position side from the wire `type` field: 'long' | 'short'. */
  side: string;
  expirationDate: string;
  /** Signed — negative when side==='short' (the wire's quantity is
   *  unsigned with direction in `type`; sign is normalized at parse). */
  quantity: number | null;
  /** Per-share premium — the wire's average_price is contract dollars;
   *  divided by multiplier at parse so it joins per-share quote prices. */
  averageCost: number | null;
  /** Shares per contract from `trade_value_multiplier` (100 standard;
   *  differs on adjusted contracts). Dollar math: price × qty × mult. */
  multiplier: number;
}

// ---------------------------------------------------------------------------
// Option contract discovery (get_option_chains / get_option_instruments)
// ---------------------------------------------------------------------------

/** An option chain for one underlying — the set of expiration dates plus
 *  the chain UUID needed to enumerate instruments. Field names verified
 *  against captures/ro-opt-chains-01.json. */
export interface OptionChain {
  /** Chain UUID — the `chain_id` arg on get_option_instruments. */
  chainId: string;
  /** Underlying ticker (e.g. 'AAPL', 'SPX'). */
  symbol: string;
  /** YYYY-MM-DD expiration dates offered by this chain, sorted ascending. */
  expirationDates: string[];
  /** AM-settled chain when true — pick matching chains when the settlement
   *  session matters (get_option_instruments guide). */
  settleOnOpen?: boolean;
}

/** One tradable option contract. The instrument UUID is the ordering and
 *  quote identity (OptionLeg.optionId / get_option_quotes instrument_ids);
 *  the payload carries no OCC symbol — chain_symbol + expiration_date +
 *  type + strike_price is the contract identity (verified against
 *  captures/ro-opt-instr-02.json). */
export interface OptionInstrument {
  /** Instrument UUID — ordering/quote identity. */
  instrumentId: string;
  chainId: string;
  /** Underlying ticker. */
  chainSymbol: string;
  /** YYYY-MM-DD. */
  expirationDate: string;
  strikePrice: number | null;
  /** 'call' | 'put' verbatim — raw string, consumers narrow. */
  type: string;
}

/** Filters for get_option_instruments — the tool requires one of
 *  chain_symbol/chain_id/ids; the v1 discovery flow resolves by
 *  chain_symbol, position enrichment joins by instrument `ids` (#1481). */
export interface OptionInstrumentFilters {
  chainSymbol?: string;
  /** Instrument UUIDs — sent as a comma-separated list (positions →
   *  option_id lookup for strike/option-type). */
  ids?: string[];
  /** YYYY-MM-DD dates — sent as a comma-separated list. */
  expirationDates?: string[];
  strikePrice?: number;
  type?: 'call' | 'put';
}

// ---------------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------------

export interface EquityQuote {
  symbol: string;
  lastTradePrice: number | null;
  previousClose: number | null;
  bidPrice?: number | null;
  askPrice?: number | null;
}

export interface OptionQuote {
  instrumentId: string;
  lastTradePrice: number | null;
  /** Raw wire `mark_price` / `adjusted_mark_price` — kept distinct so
   *  mark-first consumers (the live-resolution adapter) can mirror the
   *  BE `quoteMark` priority: adjusted → mark → last trade (#2033). */
  markPrice?: number | null;
  adjustedMarkPrice?: number | null;
  previousClose: number | null;
  bidPrice?: number | null;
  askPrice?: number | null;
  /** Black-Scholes delta carried on the wire's quote object (RH computes
   *  it server-side) — the coordinate the param builder resolves legs
   *  against (#2033). */
  delta?: number | null;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export type OrderSide = 'buy' | 'sell';
export type OrderState =
  | 'new'
  | 'queued'
  | 'confirmed'
  | 'unconfirmed'
  | 'partially_filled'
  | 'filled'
  | 'cancelled'
  | 'rejected'
  | 'failed'
  | 'voided'
  | 'pending_cancelled'
  | 'partially_filled_rest_cancelled'
  | 'unknown';

export type OrderType = 'market' | 'limit' | 'stop_market' | 'stop_limit' | 'unknown';

/** One leg of an option order (single-leg orders carry one leg). */
export interface BrokerOrderLeg {
  side: OrderSide | null;
  /** Option contract instrument UUID — the OptionPosition.instrumentId key. */
  optionId: string | null;
  quantity: number | null;
  /** RH position_effect: open or close — may be absent on some payloads. */
  positionEffect: 'open' | 'close' | null;
  /** Contract terms — carried on the wire leg; needed to render a real
   *  option label instead of the bare chain symbol (#1411 QA). */
  strikePrice: number | null;
  expirationDate: string | null;
  optionType: 'call' | 'put' | null;
}

/** One execution (partial fill) on an order. */
export interface BrokerOrderExecution {
  price: number | null;
  quantity: number | null;
  timestamp: string | null;
}

export interface BrokerOrder {
  orderId: string;
  accountNumber: string;
  instrumentType: 'equity' | 'option';
  symbol: string | null;
  side: OrderSide;
  type: OrderType;
  state: OrderState;
  quantity: number | null;
  cumulativeQuantity: number | null;
  price: number | null;
  stopPrice: number | null;
  averageFillPrice: number | null;
  createdAt: string | null;
  /** RH `time_in_force` verbatim (e.g. 'gtc', 'gfd') — present only when the
   *  raw order carried it. Untyped on purpose: RH may return values outside
   *  the ticket's canonical EquityTimeInForce union. */
  timeInForce?: string;
  /** RH `market_hours` verbatim (e.g. 'regular_hours') — present only when
   *  the raw order carried it. */
  marketHours?: string;
  /** Present only when the raw order carried a `legs` array (option orders).
   *  Per-leg identity is required for per-instrument attribution — a spread
   *  is one order touching several instruments. */
  legs?: BrokerOrderLeg[];
  /** Present when the raw order carried fills — top-level `executions` for
   *  equities, `legs[].executions` flattened for options (#1411) —
   *  per-fill price/quantity/timestamp for FIFO matching. */
  executions?: BrokerOrderExecution[];
}

/** Query filters for get_equity_orders — all optional; `cursor` pages
 *  deeper than the first window (#1413 fills walk). */
export interface EquityOrderQuery {
  state?: OrderState;
  orderId?: string;
  symbol?: string;
  cursor?: string;
}

/** Query filters for get_option_orders — all optional; `cursor` pages
 *  deeper than the first window (#1411). */
export interface OptionOrderQuery {
  state?: OrderState;
  cursor?: string;
}

/** One page of orders + the pagination cursor (null = last page) — shared
 *  by the equity and option page specs. */
export interface EquityOrdersPage {
  orders: BrokerOrder[];
  next: string | null;
}

/** One page of positions + the pagination cursor (null = last page) —
 *  shared by the equity and option position page specs (#1474). */
export interface PositionsPage<T> {
  positions: T[];
  next: string | null;
}

// ---------------------------------------------------------------------------
// PnL Trade History
// ---------------------------------------------------------------------------

/** Time window for trade history queries. */
export type PnlTradeSpan = 'week' | 'month' | '3month' | 'ytd' | 'all';

/** A single closed/realizing trade from `get_pnl_trade_history`. */
export interface PnlTrade {
  /** ISO 8601 UTC timestamp of the trade. */
  timestamp: string;
  /** Ticker symbol (e.g. 'AAPL'). May be empty for options assignments. */
  symbol: string;
  /** Trade side: 'sell' (closing a long), 'buy' (closing a short), or '' (assignment). */
  side: string;
  /** Quantity traded. */
  quantity: number | null;
  /** Execution (close) price. */
  price: number | null;
  /** Realized gain/loss for this trade. */
  realizedGain: number | null;
}

/** Response from `get_pnl_trade_history`. */
export interface PnlTradeHistory {
  accountNumber: string;
  span: PnlTradeSpan;
  trades: PnlTrade[];
  /** Pagination cursor — empty string means no more pages. */
  nextCursor: string;
}

// ---------------------------------------------------------------------------
// Earnings results (#1797 — IV metrics UI earnings markers)
// ---------------------------------------------------------------------------

/** When the report hits the tape relative to that day's session — 'am'
 *  reports before the open (crush lands on the report bar), 'pm' after
 *  the close (crush lands on the next bar). */
export type EarningsTiming = 'am' | 'pm';

/** One quarterly earnings entry from `get_earnings_results`. */
export interface EarningsResult {
  symbol: string;
  /** Wire year/quarter, nullable — absent stays null (no fabricated 0);
   *  label-only data, the marker places on report.date. */
  year: number | null;
  quarter: number | null;
  /** EPS values arrive as decimal strings on the wire; null actual =
   *  the quarter hasn't reported yet (upcoming). */
  eps: {
    estimate: number | null;
    actual: number | null;
  };
  report: {
    /** Report date, YYYY-MM-DD. */
    date: string;
    timing: EarningsTiming;
    verified: boolean;
  };
}

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

export class RobinhoodMcpError extends Error {
  constructor(
    message: string,
    readonly tool: string,
    readonly category?: ToolExecutionErrorCategory,
  ) {
    super(message);
    this.name = 'RobinhoodMcpError';
  }
}
