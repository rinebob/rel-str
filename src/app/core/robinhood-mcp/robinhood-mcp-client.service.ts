/**
 * Typed client for Robinhood MCP tool calls.
 *
 * Wraps `RobinhoodMcpObservationService` (the HTTP transport) with one typed
 * method per MCP tool. Each method:
 * - Calls `executeTool(toolName, { args: { ... } })`
 * - Checks `result.success`
 * - Parses `result.parsed` into a typed return shape
 * - Throws `RobinhoodMcpError` on failure
 *
 * Quote methods (`getEquityQuotes`, `getOptionQuotes`) handle batching
 * internally — deduplicate symbols, split into ~20-symbol chunks, ride the
 * /batch endpoint in BATCH_CALLS_LIMIT groups, merge into one map.
 */

import { Injectable, inject } from '@angular/core';
import { RobinhoodMcpObservationService } from './robinhood-mcp-observation.service';
import {
  AccountInfo,
  PortfolioSnapshot,
  EquityPosition,
  OptionPosition,
  OptionChain,
  OptionInstrument,
  OptionInstrumentFilters,
  EquityQuote,
  OptionQuote,
  BrokerOrder,
  BrokerOrderExecution,
  BrokerOrderLeg,
  EquityOrderQuery,
  EquityOrdersPage,
  OptionOrderQuery,
  PositionsPage,
  OrderState,
  OrderType,
  EarningsResult,
  PnlTrade,
  PnlTradeHistory,
  PnlTradeSpan,
  RobinhoodMcpError,
} from './types/robinhood-mcp.types';
import {
  ToolExecutionErrorCategory,
  type EquityHistoricalInterval,
  type EquityHistoricalsResult,
  type PreviewScanResponse,
  type PreviewScanResult,
  type ScanAppliedFilter,
  type ScanExpressionFilter,
  type ScanResultRow,
  type ToolExecutionResult,
} from '@robinhood-mcp/contracts';
import { chunkSymbols, isExpressionFilter, type ScanRecipe } from '@st/scanner';

/** Maximum symbols per quote batch call (above 20, closes are omitted). */
const QUOTE_BATCH_SIZE = 20;

/** Symbols per preview_scan scope chunk — keeps the /batch request count
 *  under the 20-call cap for the ~925-symbol tracked universe. */
const UNIVERSE_SCOPE_CHUNK = 150;

/** Maximum tool calls per /batch request — mirrors the API's own cap. */
const BATCH_CALLS_LIMIT = 20;

/** List page bound for orders (#1411) and positions (#1474) — a live
 *  capture showed 148 orders on one page, so 25 pages ≈ 3.7k rows, deep
 *  past realistic account sizes. A warn fires instead of looping forever
 *  on a stuck cursor. */
const MAX_LIST_PAGES = 25;

/** get_option_instruments pagination bound (~100 rows/page — 10 pages is
 *  ~1k contracts, deep past any single-expiration strike board). */
const MAX_OPTION_INSTRUMENT_PAGES = 10;

/**
 * One tool call plus its typed parse — the unit `executeBatch` sends over
 * the wire ({ tool, args }) and maps back through `parse` on that call's
 * result slot. `parse` throws `RobinhoodMcpError` on a failure result, so
 * it is shared verbatim between the single-call and batch paths.
 */
export interface ToolSpec<T> {
  tool: string;
  args?: Record<string, unknown>;
  parse: (result: ToolExecutionResult) => T;
}

/** One preview_scan run — parsed out of `data.result` (#1098). */
export interface ScanRunResult {
  totalItems: number;
  rows: ScanResultRow[];
  /** Parsed echo of each applied filter — feeds buildColumnLookup. */
  filtersApplied: ScanAppliedFilter[];
  /** Display string, e.g. 'Last desc'. */
  sortedBy?: string;
}

/** evaluateUniverse outcome — rows deduped by ticker, plus the symbols
 *  whose chunk rejected (the caller reports them as unevaluated). */
export interface UniverseEvalResult {
  rows: ScanResultRow[];
  unevaluated: string[];
  /** filters_applied echo from the first fulfilled chunk with a
   *  non-empty echo (an empty echo lets a later chunk's win). */
  filtersApplied: ScanAppliedFilter[];
}

@Injectable({ providedIn: 'root' })
export class RobinhoodMcpClient {
  private readonly mcp = inject(RobinhoodMcpObservationService);

  // ---------------------------------------------------------------------------
  // Accounts
  // ---------------------------------------------------------------------------

  /** Session cache (#1409) — `AccountInfo` is stable identity data, so
   *  the first call wins and concurrent callers share the in-flight
   *  promise. A rejection clears the slot so the next call retries —
   *  a bootstrap warm fired before auth resolves can't poison the
   *  session. */
  private accountsPromise: Promise<AccountInfo[]> | null = null;

  getAccounts(): Promise<AccountInfo[]> {
    this.accountsPromise ??= this.fetchAccounts().catch((err) => {
      this.accountsPromise = null;
      throw err;
    });
    return this.accountsPromise;
  }

  /** Drop the cached account list — called on sign-out (#1409 review):
   *  the SPA session outlives a user switch, so a resolved entry would
   *  otherwise serve the previous user's accounts to the next sign-in.
   *  An in-flight fetch is simply detached — its callers still settle. */
  invalidateAccounts(): void {
    this.accountsPromise = null;
  }

  private async fetchAccounts(): Promise<AccountInfo[]> {
    const result = await this.mcp.executeTool('get_accounts', {});
    if (!result.success) {
      throw new RobinhoodMcpError(result.error, 'get_accounts', result.category);
    }
    if (result.toolError) {
      throw new RobinhoodMcpError(result.toolError, 'get_accounts', ToolExecutionErrorCategory.MCP);
    }

    const raw = this.extractAccountList(result.parsed);
    return raw.map((a) => ({
      accountNumber: String(a['account_number'] ?? ''),
      accountName: this.accountDisplayName(a),
      accountType: String(a['type'] ?? ''),
      agenticAllowed: a['agentic_allowed'] === true,
    }));
  }

  /** Display name per the RH accounts guide: `nickname` when set, else a
   *  label for the account kind — 'Investing' for the standard individual
   *  brokerage (the RH app's own label), title-cased account kind
   *  otherwise. Guarantees a non-empty label for unnamed accounts. */
  private accountDisplayName(a: Record<string, unknown>): string {
    const nickname = String(a['nickname'] ?? '');
    if (nickname) return nickname;
    const kind = String(a['brokerage_account_type'] ?? '');
    if (kind === 'individual') return 'Investing';
    const raw = kind || String(a['type'] ?? 'account');
    return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // ---------------------------------------------------------------------------
  // Portfolio
  // ---------------------------------------------------------------------------

  async getPortfolio(accountNumber: string): Promise<PortfolioSnapshot> {
    return this.run(this.portfolioSpec(accountNumber));
  }

  portfolioSpec(accountNumber: string): ToolSpec<PortfolioSnapshot> {
    return {
      tool: 'get_portfolio',
      args: { account_number: accountNumber },
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_portfolio', result.category);
        }

        const data = this.extractNested(result.parsed, 'data');
        // Buying power may be nested ({ buying_power: { buying_power: "..." } })
        // or flat ({ buying_power: "..." }). Try nested first, fall back to flat.
        const buyingPower =
          this.toNumber(this.extractValue(data, 'buying_power', 'buying_power')) ??
          this.toNumber(data['buying_power']);

        return {
          totalValue: this.toNumber(data['total_value']),
          equityValue: this.toNumber(data['equity_value']),
          cash: this.toNumber(data['cash']),
          buyingPower,
          marginExposure: this.toNumber(data['margin_exposure']),
        };
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Positions
  // ---------------------------------------------------------------------------

  /** Walked to `data.next` exhaustion (#1474) — position lists paginate on
   *  the same contract as orders; a page-1-only fetch silently drops
   *  positions on a large account. */
  async getEquityPositions(accountNumber: string): Promise<EquityPosition[]> {
    return this.walkPages(
      this.equityPositionsSpec(accountNumber),
      MAX_LIST_PAGES,
      `account=${accountNumber}`,
    );
  }

  equityPositionsSpec(accountNumber: string): ToolSpec<EquityPosition[]> {
    const page = this.equityPositionsPageSpec(accountNumber);
    return { ...page, parse: (result) => page.parse(result).positions };
  }

  /** One page of equity positions plus the `next` cursor — consumed by the
   *  store's round-batched positions walk (#1474). */
  equityPositionsPageSpec(
    accountNumber: string,
    opts?: { cursor?: string },
  ): ToolSpec<PositionsPage<EquityPosition>> {
    return {
      tool: 'get_equity_positions',
      args: this.positionsArgs(accountNumber, opts),
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_equity_positions', result.category);
        }

        const raw = this.extractList(result.parsed, 'positions');
        const next = this.extractNested(result.parsed, 'data')['next'];
        return {
          positions: raw.map((p) => ({
            symbol: String(p['symbol'] ?? ''),
            quantity: this.toNumber(p['quantity']),
            averageBuyPrice: this.toNumber(p['average_buy_price']),
            sharesHeldForSells: this.toNumber(p['shares_held_for_sells']),
          })),
          next: typeof next === 'string' && next ? next : null,
        };
      },
    };
  }

  /** Verbatim wire equity positions walked to exhaustion (#1474) — for
   *  callers that normalize their own snapshot (the signal-order
   *  workspace's `BrokerPosition` keeps wire-string quantity/price). */
  async getEquityPositionsRaw(accountNumber: string): Promise<Record<string, unknown>[]> {
    return this.walkPages(
      this.equityPositionsRawSpec(accountNumber),
      MAX_LIST_PAGES,
      `account=${accountNumber}`,
    );
  }

  private equityPositionsRawSpec(accountNumber: string): ToolSpec<Record<string, unknown>[]> {
    return {
      tool: 'get_equity_positions',
      args: this.positionsArgs(accountNumber),
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_equity_positions', result.category);
        }
        return this.extractList(result.parsed, 'positions');
      },
    };
  }

  /** Walked to `data.next` exhaustion (#1474). */
  async getOptionPositions(accountNumber: string, nonzero?: boolean): Promise<OptionPosition[]> {
    return this.walkPages(
      this.optionPositionsSpec(accountNumber, nonzero),
      MAX_LIST_PAGES,
      `account=${accountNumber}`,
    );
  }

  optionPositionsSpec(accountNumber: string, nonzero?: boolean): ToolSpec<OptionPosition[]> {
    const page = this.optionPositionsPageSpec(accountNumber, { nonzero });
    return { ...page, parse: (result) => page.parse(result).positions };
  }

  /** One page of option positions plus the `next` cursor — consumed by the
   *  store's round-batched positions walk (#1474). */
  optionPositionsPageSpec(
    accountNumber: string,
    opts?: { cursor?: string; nonzero?: boolean },
  ): ToolSpec<PositionsPage<OptionPosition>> {
    return {
      tool: 'get_option_positions',
      args: this.positionsArgs(accountNumber, opts),
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_option_positions', result.category);
        }

        // Wire shape (captures/opt-pos-open.json): data.positions[] with
        // option_id / chain_symbol / average_price / type(long|short).
        // Strike + call/put live on the instrument, not the position —
        // they join in via get_option_instruments downstream (#1481).
        const raw = this.extractList(result.parsed, 'positions');
        const next = this.extractNested(result.parsed, 'data')['next'];
        return {
          positions: raw.map((p) => {
            const side = String(p['type'] ?? '');
            const qty = this.toNumber(p['quantity']);
            // Wire quantity is unsigned — side carries direction. Normalize
            // to the codebase's signed convention (qty < 0 = short) so
            // PnL, allocation, and the table read it without knowing `side`.
            const quantity =
              qty === null ? null : side === 'short' ? -Math.abs(qty) : qty;
            // average_price is contract dollars ($1.90/share → 190.0000);
            // quote mark_price is per-share. Divide by the multiplier so
            // cost joins mark at one unit — dollar math multiplies back by
            // qty × multiplier downstream (verified opt-pos-open +
            // opt-quote-fill captures, same instrument …da44).
            const mult = this.toNumber(p['trade_value_multiplier']) || 100;
            const avg = this.toNumber(p['average_price']);
            return {
              instrumentId: String(p['option_id'] ?? ''),
              chainSymbol: String(p['chain_symbol'] ?? ''),
              optionType: '',
              strikePrice: null,
              side,
              expirationDate: String(p['expiration_date'] ?? ''),
              quantity,
              averageCost: avg === null ? null : avg / mult,
              multiplier: mult,
            };
          }),
          next: typeof next === 'string' && next ? next : null,
        };
      },
    };
  }

  private positionsArgs(
    accountNumber: string,
    opts?: { cursor?: string; nonzero?: boolean },
  ): Record<string, unknown> {
    const args: Record<string, unknown> = { account_number: accountNumber };
    if (opts?.nonzero) args['nonzero'] = true;
    if (opts?.cursor) args['cursor'] = opts.cursor;
    return args;
  }

  // ---------------------------------------------------------------------------
  // Option contract discovery (#960)
  // ---------------------------------------------------------------------------

  async getOptionChains(symbol: string): Promise<OptionChain[]> {
    return this.run(this.optionChainsSpec(symbol));
  }

  optionChainsSpec(symbol: string): ToolSpec<OptionChain[]> {
    return {
      tool: 'get_option_chains',
      args: { underlying_symbol: symbol },
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_option_chains', result.category);
        }

        const raw = this.extractList(result.parsed, 'chains');
        const chains: OptionChain[] = [];
        for (const c of raw) {
          // A chain without an id can't feed chain_id instrument lookups.
          const id = c['id'];
          if (typeof id !== 'string' || !id) continue;
          chains.push({
            chainId: id,
            symbol: String(c['symbol'] ?? ''),
            expirationDates: (Array.isArray(c['expiration_dates']) ? c['expiration_dates'] : [])
              .map(String)
              .sort(),
            ...(typeof c['settle_on_open'] === 'boolean' ? { settleOnOpen: c['settle_on_open'] } : {}),
          });
        }
        return chains;
      },
    };
  }

  async getOptionInstruments(filters: OptionInstrumentFilters): Promise<OptionInstrument[]> {
    // The tool requires one of chain_symbol/chain_id/ids — fail fast
    // rather than burn a round trip on a guaranteed rejection.
    if (!filters.chainSymbol && !filters.ids?.length) {
      throw new Error('getOptionInstruments requires chainSymbol or ids');
    }
    // One expiration + no type filter exceeds the ~100-instrument page
    // (SPXW capture, dep-opt-instr-10) — page on `data.next` until
    // exhausted so the strike board isn't silently truncated.
    return this.walkPages(
      this.optionInstrumentsSpec(filters),
      MAX_OPTION_INSTRUMENT_PAGES,
      `chain_symbol=${filters.chainSymbol ?? ''} ids=${filters.ids?.length ?? 0}`,
    );
  }

  optionInstrumentsSpec(filters: OptionInstrumentFilters): ToolSpec<OptionInstrument[]> {
    const args: Record<string, unknown> = {
      // Do NOT pin state/tradability: the tool defaults to
      // active+tradable, but passing the same values explicitly makes
      // upstream return ZERO instruments — verified live (#964).
    };
    if (filters.chainSymbol) args['chain_symbol'] = filters.chainSymbol;
    if (filters.ids?.length) args['ids'] = filters.ids.join(',');
    if (filters.expirationDates?.length) {
      args['expiration_dates'] = filters.expirationDates.join(',');
    }
    if (filters.strikePrice !== undefined && Number.isFinite(filters.strikePrice)) {
      // RH matches the exact 4-decimal form ('150.0000') per the tool guide.
      args['strike_price'] = filters.strikePrice.toFixed(4);
    }
    if (filters.type) {
      args['type'] = filters.type;
    }

    return {
      tool: 'get_option_instruments',
      args,
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_option_instruments', result.category);
        }

        const raw = this.extractList(result.parsed, 'instruments');
        const instruments: OptionInstrument[] = [];
        // The state/tradability filter exists for ORDERABLE-contract
        // discovery — an ids lookup is position enrichment, where a
        // delisted/expired contract is exactly what must resolve.
        const isIdLookup = !!filters.ids?.length;
        for (const i of raw) {
          // An instrument without an id is unorderable — skip it. The
          // state/tradability args can't go on the wire (they zero the
          // response — see getOptionInstruments), so filter here instead.
          const id = i['id'];
          if (typeof id !== 'string' || !id) continue;
          if (!isIdLookup && (i['tradability'] === 'untradable' || i['state'] === 'inactive' || i['state'] === 'expired')) continue;
          instruments.push({
            instrumentId: id,
            chainId: String(i['chain_id'] ?? ''),
            chainSymbol: String(i['chain_symbol'] ?? ''),
            expirationDate: String(i['expiration_date'] ?? ''),
            strikePrice: this.toNumber(i['strike_price']),
            type: String(i['type'] ?? ''),
          });
        }
        return instruments;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Quotes (with batching + dedup)
  // ---------------------------------------------------------------------------

  async getEquityQuotes(symbols: string[]): Promise<Map<string, EquityQuote>> {
    return this.batchQuotes(
      symbols,
      'get_equity_quotes',
      'symbols',
      (q) => {
        // Results may be flat ({ symbol, last_trade_price }) or nested
        // ({ quote: { symbol, last_trade_price } }).
        const raw = (q['quote'] && typeof q['quote'] === 'object') ? q['quote'] as Record<string, unknown> : q;
        const symbol = String(raw['symbol'] ?? '');
        if (!symbol) return null;
        return {
          symbol,
          lastTradePrice: this.toNumber(raw['last_trade_price']),
          previousClose: this.toNumber(raw['previous_close']),
        };
      },
      (quote) => quote.symbol,
    );
  }

  async getOptionQuotes(instrumentIds: string[]): Promise<Map<string, OptionQuote>> {
    return this.batchQuotes(
      instrumentIds,
      'get_option_quotes',
      'instrument_ids',
      (q) => {
        // Live payload: { quote: {...}, close: {...} } — `close` pairs the
        // official settled close (preferred over previous_close_price per
        // the tool guide). Flat shapes still parse.
        const raw = (q['quote'] && typeof q['quote'] === 'object') ? q['quote'] as Record<string, unknown> : q;
        const id = String(raw['instrument_id'] ?? '');
        if (!id) return null;
        const close = (q['close'] && typeof q['close'] === 'object') ? q['close'] as Record<string, unknown> : {};
        return {
          instrumentId: id,
          // RH option quotes carry mark_price (current mark) — there is
          // no last_trade_price field in the wire payload; the property
          // name is the equity shape's. mark is the better "current
          // price" anyway.
          lastTradePrice: this.toNumber(raw['last_trade_price']) ?? this.toNumber(raw['mark_price']),
          markPrice: this.toNumber(raw['mark_price']),
          adjustedMarkPrice: this.toNumber(raw['adjusted_mark_price']),
          previousClose:
            this.toNumber(close['price']) ??
            this.toNumber(raw['previous_close_price']) ??
            this.toNumber(raw['previous_close']),
          bidPrice: this.toNumber(raw['bid_price']),
          askPrice: this.toNumber(raw['ask_price']),
          delta: this.toNumber(raw['delta']),
        };
      },
      (quote) => quote.instrumentId,
    );
  }

  // ---------------------------------------------------------------------------
  // Orders
  // ---------------------------------------------------------------------------

  async getEquityOrders(
    accountNumber: string,
    opts?: EquityOrderQuery,
  ): Promise<BrokerOrder[]> {
    // Orders paginate (data.next — newest first). Page 1 alone silently
    // drops older resting orders: the NVDA case — a limit buy that rested
    // for weeks was pushed past the page cap by newer activity (#1411).
    return this.walkPages(
      this.equityOrdersSpec(accountNumber, opts),
      MAX_LIST_PAGES,
      `account=${accountNumber}`,
    );
  }

  equityOrdersSpec(
    accountNumber: string,
    opts?: EquityOrderQuery,
  ): ToolSpec<BrokerOrder[]> {
    const page = this.equityOrdersPageSpec(accountNumber, opts);
    return { ...page, parse: (result) => page.parse(result).orders };
  }

  /** One page of equity orders plus the `next` cursor — consumed by the
   *  store's round-batched orders walk (#1411) and the peak-since-entry
   *  fills walk (#1413). `symbol` filters server-side so a per-symbol
   *  walk stays small. */
  equityOrdersPageSpec(
    accountNumber: string,
    opts?: EquityOrderQuery,
  ): ToolSpec<EquityOrdersPage> {
    const args = this.equityOrdersArgs(accountNumber, opts);

    return {
      tool: 'get_equity_orders',
      args,
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_equity_orders', result.category);
        }

        const raw = this.extractList(result.parsed, 'orders');
        const next = this.extractNested(result.parsed, 'data')['next'];
        return {
          orders: this.normalizeOrders(raw, accountNumber, 'equity'),
          next: typeof next === 'string' && next ? next : null,
        };
      },
    };
  }

  private equityOrdersArgs(accountNumber: string, opts?: EquityOrderQuery): Record<string, unknown> {
    const args: Record<string, unknown> = { account_number: accountNumber };
    if (opts?.state) args['state'] = opts.state;
    if (opts?.orderId) args['order_id'] = opts.orderId;
    if (opts?.symbol) args['symbol'] = opts.symbol;
    if (opts?.cursor) args['cursor'] = opts.cursor;
    return args;
  }

  /**
   * Verbatim wire equity orders walked to exhaustion (#1462) — for callers
   * that need fields the typed `BrokerOrder` drops (`trigger`, `fees`,
   * `dollar_based_amount`, `last_transaction_at`, `placed_agent`) or
   * verbatim `side`/`type`/`state` strings. The signal-order workspace's
   * `BrokerOrderSnapshot` normalizer keys stop detection on `trigger` —
   * routing it through `getEquityOrders` would make every stop invisible.
   */
  async getEquityOrdersRaw(accountNumber: string): Promise<Record<string, unknown>[]> {
    return this.walkPages(
      this.equityOrdersRawSpec(accountNumber),
      MAX_LIST_PAGES,
      `account=${accountNumber}`,
    );
  }

  private equityOrdersRawSpec(accountNumber: string): ToolSpec<Record<string, unknown>[]> {
    return {
      tool: 'get_equity_orders',
      args: this.equityOrdersArgs(accountNumber),
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_equity_orders', result.category);
        }
        return this.extractList(result.parsed, 'orders');
      },
    };
  }

  async getOptionOrders(accountNumber: string, opts?: OptionOrderQuery): Promise<BrokerOrder[]> {
    // Same page-1 truncation as equity orders — the option endpoint also
    // paginates on data.next (#1411).
    return this.walkPages(
      this.optionOrdersSpec(accountNumber, opts),
      MAX_LIST_PAGES,
      `account=${accountNumber}`,
    );
  }

  /** One page of option orders plus the `next` cursor — the option twin of
   *  `equityOrdersPageSpec`, for batch-driven walks (#1411 orders group). */
  optionOrdersPageSpec(
    accountNumber: string,
    opts?: OptionOrderQuery,
  ): ToolSpec<EquityOrdersPage> {
    const args = this.optionOrdersArgs(accountNumber, opts);

    return {
      tool: 'get_option_orders',
      args,
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_option_orders', result.category);
        }

        const raw = this.extractList(result.parsed, 'orders');
        const next = this.extractNested(result.parsed, 'data')['next'];
        return {
          orders: this.normalizeOrders(raw, accountNumber, 'option'),
          next: typeof next === 'string' && next ? next : null,
        };
      },
    };
  }

  optionOrdersSpec(accountNumber: string, opts?: OptionOrderQuery): ToolSpec<BrokerOrder[]> {
    const page = this.optionOrdersPageSpec(accountNumber, opts);
    return { ...page, parse: (result) => page.parse(result).orders };
  }

  private optionOrdersArgs(accountNumber: string, opts?: OptionOrderQuery): Record<string, unknown> {
    const args: Record<string, unknown> = { account_number: accountNumber };
    if (opts?.state) args['state'] = opts.state;
    if (opts?.cursor) args['cursor'] = opts.cursor;
    return args;
  }

  // ---------------------------------------------------------------------------
  // PnL Trade History
  // ---------------------------------------------------------------------------

  async getPnlTradeHistory(
    accountNumber: string,
    span?: PnlTradeSpan,
  ): Promise<PnlTradeHistory> {
    const args: Record<string, unknown> = { account_number: accountNumber };
    if (span) args['span'] = span;

    const result = await this.mcp.executeTool('get_pnl_trade_history', { args });
    if (!result.success) {
      throw new RobinhoodMcpError(result.error, 'get_pnl_trade_history', result.category);
    }
    if (result.toolError) {
      throw new RobinhoodMcpError(result.toolError, 'get_pnl_trade_history', ToolExecutionErrorCategory.MCP);
    }

    const data = this.extractNested(result.parsed, 'data');
    const rawTrades = Array.isArray(data['trades']) ? data['trades'] as Record<string, unknown>[] : [];
    return {
      accountNumber: String(data['account_number'] ?? accountNumber),
      span: String(data['span'] ?? span ?? 'week') as PnlTradeSpan,
      trades: rawTrades.map((t): PnlTrade => ({
        timestamp: String(t['timestamp'] ?? ''),
        symbol: String(t['symbol'] ?? ''),
        side: String(t['side'] ?? ''),
        quantity: this.toNumber(t['quantity']),
        price: this.toNumber(t['price']),
        realizedGain: this.toNumber(t['realized_gain']),
      })),
      nextCursor: String(data['next_cursor'] ?? ''),
    };
  }

  // ---------------------------------------------------------------------------
  // Earnings results — get_earnings_results (#1797, IV metrics UI markers)
  // ---------------------------------------------------------------------------

  /** Trailing ~8 quarters + upcoming earnings for one symbol — drives
   *  the chart-view earnings markers. Read-gated tool; one symbol per
   *  call (the market-wide calendar is a different tool). */
  async getEarningsResults(symbol: string): Promise<EarningsResult[]> {
    const result = await this.mcp.executeTool('get_earnings_results', {
      args: { symbol },
    });
    if (!result.success) {
      throw new RobinhoodMcpError(result.error, 'get_earnings_results', result.category);
    }
    if (result.toolError) {
      throw new RobinhoodMcpError(result.toolError, 'get_earnings_results', ToolExecutionErrorCategory.MCP);
    }

    const data = this.extractNested(result.parsed, 'data');
    const raw = Array.isArray(data['results']) ? (data['results'] as Record<string, unknown>[]) : [];
    const results: EarningsResult[] = [];
    for (const r of raw) {
      const eps = (r['eps'] ?? {}) as Record<string, unknown>;
      const report = (r['report'] ?? {}) as Record<string, unknown>;
      const date = typeof report['date'] === 'string' ? report['date'] : '';
      const timing = report['timing'];
      if (!date || (timing !== 'am' && timing !== 'pm')) {
        // Skip malformed rows rather than fabricating placement data —
        // but never silently (normalizeOrders precedent): a marker needs
        // a real date and a known timing; an unrecognized timing would
        // otherwise land the marker on the wrong bar.
        console.warn(
          `Skipped malformed earnings row for ${symbol}: ` +
            (!date ? 'missing report.date' : `unrecognized report.timing '${String(timing)}'`),
        );
        continue;
      }
      results.push({
        symbol: String(r['symbol'] ?? symbol),
        year: this.toNumber(r['year']),
        quarter: this.toNumber(r['quarter']),
        eps: {
          estimate: this.toNumber(eps['estimate']),
          actual: this.toNumber(eps['actual']),
        },
        report: {
          date,
          timing,
          verified: report['verified'] === true,
        },
      });
    }
    return results;
  }

  // ---------------------------------------------------------------------------
  // Scanner — preview_scan (#1098)
  // ---------------------------------------------------------------------------

  async previewScan(recipe: ScanRecipe): Promise<ScanRunResult> {
    return this.run(this.previewScanSpec(recipe));
  }

  previewScanSpec(recipe: ScanRecipe): ToolSpec<ScanRunResult> {
    return {
      tool: 'preview_scan',
      args: this.previewScanArgs(recipe),
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'preview_scan', result.category);
        }
        const r = this.parseScanResult(result.parsed);
        return {
          totalItems: r.total_items,
          rows: r.results,
          filtersApplied: Array.isArray(r.filters_applied) ? r.filters_applied : [],
          ...(typeof r.sorted_by === 'string' && r.sorted_by ? { sortedBy: r.sorted_by } : {}),
        };
      },
    };
  }

  /** Raw wire shape — the auto-run overview's per-recipe tables render
   *  `PreviewScanResult` directly (#1198). Same call as `previewScan`,
   *  un-flattened. */
  async previewScanRaw(recipe: ScanRecipe): Promise<PreviewScanResult> {
    return this.run(this.previewScanRawSpec(recipe));
  }

  previewScanRawSpec(recipe: ScanRecipe): ToolSpec<PreviewScanResult> {
    return {
      tool: 'preview_scan',
      args: this.previewScanArgs(recipe),
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'preview_scan', result.category);
        }
        return this.parseScanResult(result.parsed);
      },
    };
  }

  private previewScanArgs(recipe: ScanRecipe): Record<string, unknown> {
    return { filters: recipe.filters, columns: recipe.columns };
  }

  /** Parse the `data.result` payload off a preview_scan response. Throws
   *  on a missing/malformed result — an absent `data.result` is wire
   *  drift, not "zero matches" (a legitimately empty scan is
   *  `results: []`). */
  private parseScanResult(parsed: unknown): PreviewScanResult {
    const r = (parsed as Partial<PreviewScanResponse> | undefined)?.data?.result;
    if (
      !r ||
      !Array.isArray(r.results) ||
      typeof r.total_items !== 'number' ||
      !r.results.every((row) => !!row && typeof row === 'object')
    ) {
      throw new RobinhoodMcpError(
        'preview_scan response missing data.result shape',
        'preview_scan',
        ToolExecutionErrorCategory.MCP,
      );
    }
    return r;
  }

  /** Symbol-scoped variant of a recipe — the chunk's ANY_OF scope replaces
   *  any baked-in symbol scope in the recipe's filters. */
  evaluateUniverseSpec(recipe: ScanRecipe, symbols: string[]): ToolSpec<PreviewScanResult> {
    const filters = recipe.filters.filter(
      (f) =>
        !(
          isExpressionFilter(f) &&
          typeof f.expression === 'string' &&
          f.expression.trim().toLowerCase() === 'symbol'
        ),
    );
    const scope: ScanExpressionFilter = {
      expression: 'symbol',
      predicate: 'ANY_OF',
      values: symbols,
    };
    return {
      tool: 'preview_scan',
      args: { filters: [...filters, scope], columns: recipe.columns },
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'preview_scan', result.category);
        }
        return this.parseScanResult(result.parsed);
      },
    };
  }

  /**
   * Evaluate the recipe against the tracked universe: symbols chunk at
   * UNIVERSE_SCOPE_CHUNK per scope call, all chunks ride one /batch
   * request per BATCH_CALLS_LIMIT group. A rejected chunk isolates to its
   * own symbols — they come back in `unevaluated`, not as a failed run.
   * A batch-level transport failure rejects the whole call — degraded
   * sessions must surface as errors, never a silent empty result.
   *
   * `onProgress(done, total)` fires once per settled batch group —
   * `total` is the chunk count, `done` the chunks settled so far. With
   * ≤20 chunks per group (BATCH_CALLS_LIMIT) a ~900-symbol universe is
   * a single group, so callers get one tick, not per-chunk granularity.
   */
  async evaluateUniverse(
    recipe: ScanRecipe,
    symbols: string[],
    onProgress?: (done: number, total: number) => void,
  ): Promise<UniverseEvalResult> {
    // Sanitize like batchQuotes — trims, drops empties, dedupes before
    // chunking so a duped input can't double-count or double-report.
    const unique = [...new Set(symbols.map((s) => s.trim()).filter((s) => s.length > 0))];
    if (unique.length === 0) return { rows: [], unevaluated: [], filtersApplied: [] };

    const chunks = chunkSymbols(unique, UNIVERSE_SCOPE_CHUNK);
    const settled: PromiseSettledResult<PreviewScanResult>[] = [];
    for (let i = 0; i < chunks.length; i += BATCH_CALLS_LIMIT) {
      const group = chunks.slice(i, i + BATCH_CALLS_LIMIT);
      settled.push(
        ...(await this.executeBatch(
          group.map((chunk) => this.evaluateUniverseSpec(recipe, chunk)),
        )),
      );
      onProgress?.(settled.length, chunks.length);
    }

    const rows: ScanResultRow[] = [];
    const seen = new Set<string>();
    const unevaluated: string[] = [];
    let filtersApplied: ScanAppliedFilter[] = [];
    chunks.forEach((chunk, i) => {
      const s = settled[i];
      if (s.status === 'fulfilled') {
        if (filtersApplied.length === 0 && Array.isArray(s.value.filters_applied)) {
          filtersApplied = s.value.filters_applied;
        }
        for (const row of s.value.results) {
          const ticker = typeof row.ticker === 'string' ? row.ticker.trim() : '';
          if (ticker && !seen.has(ticker)) {
            seen.add(ticker);
            rows.push(row);
          }
        }
      } else {
        unevaluated.push(...chunk);
      }
    });
    return { rows, unevaluated, filtersApplied };
  }

  // ---------------------------------------------------------------------------
  // Equity historicals (#1259 — ephemeral charts for untracked symbols)
  // ---------------------------------------------------------------------------

  /**
   * Fetch OHLCV bars for one or more symbols (≤10) over an RFC3339 range at a
   * native interval. Returns the wire payload — callers own string→number
   * coercion and interval slicing (RhChartService builds ChartDatasets).
   */
  async getEquityHistoricals(
    symbols: string[],
    interval: EquityHistoricalInterval,
    startTime: string,
    endTime?: string,
  ): Promise<EquityHistoricalsResult> {
    return this.run(this.equityHistoricalsSpec(symbols, interval, startTime, endTime));
  }

  equityHistoricalsSpec(
    symbols: string[],
    interval: EquityHistoricalInterval,
    startTime: string,
    endTime?: string,
  ): ToolSpec<EquityHistoricalsResult> {
    return {
      tool: 'get_equity_historicals',
      args: {
        symbols,
        start_time: startTime,
        interval,
        bounds: 'regular',
        adjustment_type: 'split',
        ...(endTime ? { end_time: endTime } : {}),
      },
      parse: (result) => {
        if (!result.success) {
          throw new RobinhoodMcpError(result.error, 'get_equity_historicals', result.category);
        }
        const parsed = result.parsed as Partial<EquityHistoricalsResult> | undefined;
        if (!parsed || !Array.isArray(parsed.data?.results)) {
          throw new RobinhoodMcpError(
            'get_equity_historicals response missing data.results shape',
            'get_equity_historicals',
            ToolExecutionErrorCategory.MCP,
          );
        }
        return parsed as EquityHistoricalsResult;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Specs → single call / batch execution
  // ---------------------------------------------------------------------------

  /** Execute one spec as a standalone tool call (throws RobinhoodMcpError). */
  private async run<T>(spec: ToolSpec<T>): Promise<T> {
    const result = await this.mcp.executeTool(
      spec.tool,
      spec.args === undefined ? {} : { args: spec.args },
    );
    return this.parseSpecResult(spec, result);
  }

  /**
   * Shared result gate for the single and batch paths: a transport-success
   * result can still carry an MCP envelope-level error (`toolError`) — treat
   * it as a failure instead of parsing the error body as an empty payload.
   */
  private parseSpecResult<T>(spec: ToolSpec<T>, result: ToolExecutionResult): T {
    if (result.success && result.toolError) {
      throw new RobinhoodMcpError(result.toolError, spec.tool, ToolExecutionErrorCategory.MCP);
    }
    return spec.parse(result);
  }

  /**
   * Walk a paginated tool to `data.next` exhaustion — page 1 alone silently
   * drops everything past the bound (strike boards; the #1411 NVDA order
   * case). The bound + warn makes a stuck cursor loud instead of looping.
   */
  private async walkPages<T>(spec: ToolSpec<T[]>, maxPages: number, context: string): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const result = await this.mcp.executeTool(spec.tool, {
        args: { ...spec.args, ...(cursor ? { cursor } : {}) },
      });
      // Guard here, not just inside specs: a spec that forgot its own
      // success check would otherwise turn a failed page into a silent
      // end-of-list (no `next` → truncated items returned).
      if (!result.success) {
        throw new RobinhoodMcpError(result.error, spec.tool, result.category);
      }
      items.push(...this.parseSpecResult(spec, result));
      // parseSpecResult throws on failure, so `parsed` is present here —
      // the success check narrows the ToolExecutionResult union for TS.
      const next = this.extractNested(result.success ? result.parsed : null, 'data')['next'];
      cursor = typeof next === 'string' && next ? next : undefined;
      if (!cursor) return items;
    }
    console.warn(
      `${spec.tool} hit the ${maxPages}-page cap (${context}) — results may be truncated`,
    );
    return items;
  }

  /**
   * Execute several specs in ONE `/batch` request (one MCP session
   * server-side). Returns one PromiseSettledResult per spec, in order:
   * a failed call rejects only its own slot — the same semantics the
   * callers previously got from `Promise.allSettled` over parallel calls.
   * Rejects only when the batch request itself fails (transport/envelope),
   * in which case every spec should be treated as failed.
   */
  async executeBatch<T extends ToolSpec<unknown>[]>(
    specs: [...T],
  ): Promise<{ [K in keyof T]: T[K] extends ToolSpec<infer R> ? PromiseSettledResult<R> : never }> {
    if (specs.length > BATCH_CALLS_LIMIT) {
      throw new RobinhoodMcpError(
        `Batch requests support at most ${BATCH_CALLS_LIMIT} calls (got ${specs.length})`,
        'batch',
        ToolExecutionErrorCategory.VALIDATION,
      );
    }
    const results = await this.mcp.executeTools(
      specs.map((s) => ({ tool: s.tool, args: s.args })),
    );
    return specs.map((spec, i) => {
      try {
        // Results correlate by index; the per-item `tool` stamp catches a
        // reorder before the wrong spec's parser runs on it.
        const resultTool = (results[i] as { tool?: string }).tool;
        if (resultTool !== undefined && resultTool !== spec.tool) {
          throw new RobinhoodMcpError(
            `Batch result ${i} is for tool '${resultTool}', expected '${spec.tool}'`,
            spec.tool,
          );
        }
        return { status: 'fulfilled' as const, value: this.parseSpecResult(spec, results[i]) };
      } catch (reason) {
        return { status: 'rejected' as const, reason };
      }
    }) as { [K in keyof T]: T[K] extends ToolSpec<infer R> ? PromiseSettledResult<R> : never };
  }

  // ---------------------------------------------------------------------------
  // Shared parsing helpers
  // ---------------------------------------------------------------------------

  private normalizeOrders(raw: Record<string, unknown>[], accountNumber: string, instrumentType: 'equity' | 'option'): BrokerOrder[] {
    const orders: BrokerOrder[] = [];
    for (const item of raw) {
      try {
        orders.push(this.normalizeOrder(item, accountNumber, instrumentType));
      } catch (err) {
        // Skip malformed orders rather than failing the entire list — but
        // never silently (#1411): an unlogged skip is an invisible order.
        console.warn(
          `Skipped malformed ${instrumentType} order '${String(item['id'] ?? '?')}': ` +
            `${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return orders;
  }

  private normalizeOrder(raw: Record<string, unknown>, accountNumber: string, instrumentType: 'equity' | 'option'): BrokerOrder {
    const side = this.orderSide(raw);
    if (side === null) {
      throw new RobinhoodMcpError(
        `Unrecognized order side: ${String(raw['side'])} ` +
          `(direction=${String(raw['direction'])}, legs=${Array.isArray(raw['legs']) ? (raw['legs'] as unknown[]).length : 0})`,
        'normalizeOrder',
        ToolExecutionErrorCategory.MCP,
      );
    }

    // For equity orders, symbol comes from the top-level `symbol` field.
    // For option orders, `symbol` is typically absent — derive from `chain_symbol`.
    const symbol = typeof raw['symbol'] === 'string' && raw['symbol']
      ? raw['symbol']
      : typeof raw['chain_symbol'] === 'string' && raw['chain_symbol']
        ? raw['chain_symbol']
        : null;

    return {
      orderId: String(raw['id'] ?? ''),
      accountNumber,
      instrumentType,
      symbol,
      side,
      type: this.parseOrderType(raw['type']),
      state: this.parseOrderState(raw['state']),
      quantity: this.toNumber(raw['quantity']),
      cumulativeQuantity: this.toNumber(raw['cumulative_quantity'] ?? raw['processed_quantity']),
      price: this.toNumber(raw['price']),
      stopPrice: this.toNumber(raw['stop_price']),
      averageFillPrice: this.toNumber(raw['average_price']),
      createdAt: typeof raw['created_at'] === 'string' ? raw['created_at'] : null,
      timeInForce: typeof raw['time_in_force'] === 'string' ? raw['time_in_force'] : undefined,
      marketHours: typeof raw['market_hours'] === 'string' ? raw['market_hours'] : undefined,
      legs: this.parseLegs(raw['legs'], side),
      executions: this.orderExecutions(raw),
    };
  }

  /** Order-level buy/sell — equity orders carry `side` verbatim; option
   *  orders have NO top-level side on the wire — they carry `direction`
   *  (debit→buy, credit→sell) plus per-leg `side` (#1411: requiring top-
   *  level side dropped 100% of the option feed). Leg side is the last
   *  resort when direction is absent. */
  private orderSide(raw: Record<string, unknown>): 'buy' | 'sell' | null {
    if (raw['side'] === 'buy' || raw['side'] === 'sell') return raw['side'];
    if (raw['direction'] === 'debit') return 'buy';
    if (raw['direction'] === 'credit') return 'sell';
    const legs = raw['legs'];
    if (Array.isArray(legs)) {
      for (const leg of legs) {
        const s = (leg as Record<string, unknown>)?.['side'];
        if (s === 'buy' || s === 'sell') return s;
      }
    }
    return null;
  }

  /** Top-level executions when present; option orders carry fills under
   *  `legs[].executions` instead — flatten those so per-fill data isn't
   *  silently absent (#1411). */
  private orderExecutions(raw: Record<string, unknown>): BrokerOrderExecution[] | undefined {
    const top = this.parseExecutions(raw['executions']);
    if (top) return top;
    const legs = raw['legs'];
    if (!Array.isArray(legs)) return undefined;
    const fromLegs = legs.flatMap(
      (l) => this.parseExecutions((l as Record<string, unknown>)?.['executions']) ?? [],
    );
    return fromLegs.length > 0 ? fromLegs : undefined;
  }

  /** Option-order legs — per-instrument contract ids (option_id or the
   *  instrument URL's final segment) + position_effect when the payload
   *  carries it. Returns undefined when absent so `toEqual` consumers see
   *  no phantom key. */
  private parseLegs(raw: unknown, orderSide: 'buy' | 'sell'): BrokerOrderLeg[] | undefined {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    return raw.map((l): BrokerOrderLeg => {
      const leg = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
      const side = leg['side'] === 'buy' || leg['side'] === 'sell' ? leg['side'] : orderSide;
      const optionRef = leg['option_id'] ?? leg['option'];
      const optionId = typeof optionRef === 'string' && optionRef
        ? optionRef.split('/').filter(Boolean).pop() ?? null
        : null;
      const effect = leg['position_effect'] === 'open' || leg['position_effect'] === 'close'
        ? leg['position_effect']
        : null;
      const optType = leg['option_type'] === 'call' || leg['option_type'] === 'put'
        ? leg['option_type']
        : null;
      return {
        side,
        optionId,
        quantity: this.toNumber(leg['quantity'] ?? leg['ratio_quantity']),
        positionEffect: effect,
        strikePrice: this.toNumber(leg['strike_price']),
        expirationDate: typeof leg['expiration_date'] === 'string' ? leg['expiration_date'] : null,
        optionType: optType,
      };
    });
  }

  /** Per-fill executions — price/quantity/timestamp per partial fill.
   *  Returns undefined when absent. */
  private parseExecutions(raw: unknown): BrokerOrderExecution[] | undefined {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    return raw.map((e): BrokerOrderExecution => {
      const ex = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
      return {
        price: this.toNumber(ex['price']),
        quantity: this.toNumber(ex['quantity']),
        timestamp: typeof ex['timestamp'] === 'string' ? ex['timestamp']
          : typeof ex['time'] === 'string' ? ex['time'] : null,
      };
    });
  }

  private parseOrderType(value: unknown): OrderType {
    const s = typeof value === 'string' ? value : 'unknown';
    switch (s) {
      case 'market':
      case 'limit':
      case 'stop_market':
      case 'stop_limit':
        return s;
      default:
        // Same drift surface as parseOrderState (#1411) — an unrecognized
        // type still renders, but silently; log so new broker types surface.
        if (s !== 'unknown') {
          console.warn(`Unrecognized order type '${s}' — normalized to 'unknown'.`);
        }
        return 'unknown';
    }
  }

  private static readonly VALID_STATES: ReadonlySet<string> = new Set([
    'new', 'queued', 'confirmed', 'unconfirmed', 'partially_filled',
    'filled', 'cancelled', 'rejected', 'failed', 'voided', 'pending_cancelled',
    // Named in the captured cancel guide (mx-can-bid) as a success state.
    'partially_filled_rest_cancelled',
  ]);

  private parseOrderState(value: unknown): OrderState {
    if (typeof value !== 'string') return 'unknown';
    if (RobinhoodMcpClient.VALID_STATES.has(value)) return value as OrderState;
    // #1411 — an unrecognized live state would otherwise masquerade as a
    // terminal 'unknown' and vanish from Open Orders with no trace. Log the
    // raw string so a new broker state surfaces instead of hiding.
    console.warn(
      `Unrecognized order state '${value}' — normalized to 'unknown' (terminal). ` +
        'If it is a live/resting state, add it to the state maps.',
    );
    return 'unknown';
  }

  /**
   * Batch-fetch quotes: sanitize, deduplicate IDs, split into chunks of
   * QUOTE_BATCH_SIZE, fetch all chunks through the /batch endpoint (one
   * HTTP request per BATCH_CALLS_LIMIT calls), merge into one Map.
   * Throws RobinhoodMcpError if any batch fails.
   */
  private async batchQuotes<T>(
    ids: string[],
    toolName: string,
    argName: string,
    parse: (raw: Record<string, unknown>) => T | null,
    keyOf: (item: T) => string,
  ): Promise<Map<string, T>> {
    const result = new Map<string, T>();
    if (ids.length === 0) return result;

    // Sanitize: trim, filter empty, deduplicate.
    const unique = [...new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))];
    if (unique.length === 0) return result;

    const batches: string[][] = [];
    for (let i = 0; i < unique.length; i += QUOTE_BATCH_SIZE) {
      batches.push(unique.slice(i, i + QUOTE_BATCH_SIZE));
    }

    // One /batch request per BATCH_CALLS_LIMIT chunks — the API runs the
    // group on a single MCP session instead of one HTTP call per chunk.
    const responses: ToolExecutionResult[] = [];
    for (let i = 0; i < batches.length; i += BATCH_CALLS_LIMIT) {
      const group = batches.slice(i, i + BATCH_CALLS_LIMIT);
      responses.push(
        ...await this.mcp.executeTools(
          group.map((batch) => ({ tool: toolName, args: { [argName]: batch } })),
        ),
      );
    }

    for (const response of responses) {
      if (!response.success) {
        throw new RobinhoodMcpError(response.error, toolName, response.category);
      }
      if (response.toolError) {
        throw new RobinhoodMcpError(response.toolError, toolName, ToolExecutionErrorCategory.MCP);
      }
      const quoteList = this.extractList(response.parsed, 'quotes');
      for (const q of quoteList) {
        const parsed = parse(q);
        if (parsed) {
          const key = keyOf(parsed);
          if (key) result.set(key, parsed);
        }
      }
    }

    return result;
  }

  /** Extract a list of objects from common MCP list-response shapes. */
  private extractList(parsed: unknown, ...containerKeys: string[]): Record<string, unknown>[] {
    if (!parsed || typeof parsed !== 'object') return [];
    const record = parsed as Record<string, unknown>;

    // Try container keys first (e.g. 'positions', 'quotes')
    for (const key of containerKeys) {
      if (Array.isArray(record[key])) return record[key] as Record<string, unknown>[];
    }

    // Try { results: [...] }
    if (Array.isArray(record['results'])) return record['results'] as Record<string, unknown>[];

    // Try { data: { results: [...] } } or { data: { positions: [...] } }
    const data = record['data'];
    if (data && typeof data === 'object') {
      const dataRecord = data as Record<string, unknown>;
      for (const key of containerKeys) {
        if (Array.isArray(dataRecord[key])) return dataRecord[key] as Record<string, unknown>[];
      }
      if (Array.isArray(dataRecord['results'])) return dataRecord['results'] as Record<string, unknown>[];
    }

    return [];
  }

  private extractAccountList(parsed: unknown): Record<string, unknown>[] {
    if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
    if (!parsed || typeof parsed !== 'object') return [];
    const record = parsed as Record<string, unknown>;
    const data = record['data'];
    if (data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>)['accounts'])) {
      return (data as Record<string, unknown>)['accounts'] as Record<string, unknown>[];
    }
    if (Array.isArray(record['accounts'])) {
      return record['accounts'] as Record<string, unknown>[];
    }
    return [];
  }

  /** Extract a nested object from a parsed response. Returns {} if path is missing. */
  private extractNested(parsed: unknown, ...path: string[]): Record<string, unknown> {
    let current: unknown = parsed;
    for (const segment of path) {
      if (!current || typeof current !== 'object') return {};
      current = (current as Record<string, unknown>)[segment];
    }
    return current && typeof current === 'object' ? (current as Record<string, unknown>) : {};
  }

  /** Extract a raw value at a nested path. Returns undefined if path is missing. */
  private extractValue(obj: unknown, ...path: string[]): unknown {
    let current: unknown = obj;
    for (const segment of path) {
      if (!current || typeof current !== 'object') return undefined;
      current = (current as Record<string, unknown>)[segment];
    }
    return current;
  }

  /** Convert a value to a number, handling string→number parsing. Returns null if unparseable. */
  private toNumber(value: unknown): number | null {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      const n = parseFloat(value);
      return isNaN(n) ? null : n;
    }
    return null;
  }
}
