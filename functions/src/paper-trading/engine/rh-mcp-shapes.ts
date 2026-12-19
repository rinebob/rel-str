/**
 * @topic #553 — Paper Trading Infra (task #564)
 *
 * Canonical RH MCP response shapes + extraction helpers for the paper-trading
 * read tools (`get_equity_quotes`, `get_option_chains`, `get_option_instruments`,
 * `get_option_quotes`). One dialect — the instrument-map resolver, option
 * quote provider, and signal-expression fill pass all parse through here so a
 * response-shape drift is fixed once.
 */

import { isPlainObject } from '@robinhood-mcp/utils';
import { parseNum } from '@common';
import type { LiveOptionFetchers } from '@options/live-resolution';
import type { OptionType } from '@options/common';

export const MCP_PREFIX = 'mcp__robinhood-trading__';

/** Session-scoped RH MCP tool caller — read-only `get_*` surfaces. */
export type RhMcpToolCaller = (
  name: string,
  args: Record<string, unknown>,
) => Promise<unknown>;
/** `get_option_quotes` instrument-id batch bound. */
export const QUOTE_BATCH = 20;

export interface RhChain {
  id?: string;
  symbol?: string;
  expiration_dates?: string[];
}

export interface RhInstrument {
  id?: string;
  chain_id?: string;
  chain_symbol?: string;
  expiration_date?: string;
  strike_price?: string;
  type?: string;
}

/**
 * Quote payload inside a `get_option_quotes` item. `instrument_id` may appear
 * at the item level OR nested inside `quote`/`close` — handle both.
 */
export interface RhOptionQuote {
  instrument_id?: string;
  adjusted_mark_price?: string;
  mark_price?: string;
  ask_price?: string;
  bid_price?: string;
  last_trade_price?: string;
  previous_close_price?: string;
  implied_volatility?: string;
  delta?: string;
  gamma?: string;
  theta?: string;
  vega?: string;
  rho?: string;
  volume?: string | number;
  open_interest?: string | number;
  updated_at?: string;
  last_trade_at?: string;
}

export interface RhOptionClose {
  instrument_id?: string;
  price?: string;
  interpolated?: boolean;
}

export interface RhQuoteItem {
  instrument_id?: string;
  instrument?: string;
  id?: string;
  quote?: RhOptionQuote;
  close?: RhOptionClose;
}

// Canonical home is shared/common.ts (#2030 — the shared live-resolution
// module needs the same tolerant parse without reaching into functions/).
export { parseNum } from '@common';

/**
 * Pull the first array found at `data.{keys[]}` or root `{keys[]}` — MCP
 * responses shift the payload wrapper between `data` and top level.
 */
export function extractArray(raw: unknown, keys: string[]): unknown[] {
  if (!isPlainObject(raw)) return [];
  const roots: unknown[] = [raw, raw.data];
  for (const root of roots) {
    if (!isPlainObject(root)) continue;
    for (const key of keys) {
      const v = root[key];
      if (Array.isArray(v)) return v;
    }
  }
  return [];
}

export function extractChains(raw: unknown): RhChain[] {
  return extractArray(raw, ['chains']) as RhChain[];
}

export function extractInstruments(raw: unknown): {
  instruments: RhInstrument[];
  next?: string;
} {
  const data = isPlainObject(raw) && isPlainObject(raw.data) ? raw.data : (isPlainObject(raw) ? raw : {});
  return {
    instruments: extractArray(raw, ['instruments']) as RhInstrument[],
    next: typeof data.next === 'string' ? data.next : undefined,
  };
}

export function extractQuoteItems(raw: unknown): RhQuoteItem[] {
  return extractArray(raw, ['results', 'quotes', 'options', 'data']) as RhQuoteItem[];
}

/** Paginate `get_option_instruments` to exhaustion; returns all instruments. */
export async function fetchAllOptionInstruments(
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  baseArgs: Record<string, unknown>,
): Promise<RhInstrument[]> {
  const all: RhInstrument[] = [];
  let cursor: string | undefined;
  do {
    const args = cursor ? { ...baseArgs, cursor } : baseArgs;
    const { instruments, next } = extractInstruments(
      await callTool(`${MCP_PREFIX}get_option_instruments`, args),
    );
    all.push(...instruments);
    cursor = next;
  } while (cursor);
  return all;
}

/** `get_option_quotes` parallel batch bound. */
export const QUOTE_CONCURRENCY = 3;

export interface RhResolvedQuote {
  mark?: number;
  delta?: number;
  bid?: number;
  ask?: number;
  iv?: number;
  volume?: number;
  openInterest?: number;
}

/** Sorted expiration dates for an underlying via `get_option_chains`
 *  (chains filtered to the requested symbol when they carry one). */
export async function fetchOptionExpirations(
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  symbol: string,
): Promise<string[]> {
  const raw = await callTool(`${MCP_PREFIX}get_option_chains`, {
    underlying_symbol: symbol,
  });
  const dates = new Set<string>();
  for (const chain of extractChains(raw)) {
    if (chain.symbol && chain.symbol.toUpperCase() !== symbol.toUpperCase()) continue;
    for (const d of chain.expiration_dates ?? []) dates.add(d);
  }
  return [...dates].sort();
}

/** Quote a batch of instrument ids via `get_option_quotes` —
 *  QUOTE_BATCH ids per call, QUOTE_CONCURRENCY calls in flight. */
export async function fetchOptionQuotes(
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  instrumentIds: string[],
): Promise<Map<string, RhResolvedQuote>> {
  const batches: string[][] = [];
  for (let i = 0; i < instrumentIds.length; i += QUOTE_BATCH) {
    batches.push(instrumentIds.slice(i, i + QUOTE_BATCH));
  }
  const byId = new Map<string, RhResolvedQuote>();
  for (let i = 0; i < batches.length; i += QUOTE_CONCURRENCY) {
    const raws = await Promise.all(
      batches
        .slice(i, i + QUOTE_CONCURRENCY)
        .map((ids) => callTool(`${MCP_PREFIX}get_option_quotes`, { instrument_ids: ids })),
    );
    for (const raw of raws) {
      for (const item of extractQuoteItems(raw)) {
        const id = quoteItemId(item);
        if (!id) continue;
        byId.set(id, {
          mark: quoteMark(item),
          delta: parseNum(item.quote?.delta),
          bid: parseNum(item.quote?.bid_price),
          ask: parseNum(item.quote?.ask_price),
          iv: parseNum(item.quote?.implied_volatility),
          volume: parseNum(item.quote?.volume),
          openInterest: parseNum(item.quote?.open_interest),
        });
      }
    }
  }
  return byId;
}

/** `callTool`-backed `LiveOptionFetchers` for shared `resolveOptionLegLive`
 *  (#2030) — the single adapter every BE live-resolution caller uses
 *  (signal-expression-fill, expression-fill-pass). */
export function liveOptionFetchers(
  callTool: RhMcpToolCaller,
): LiveOptionFetchers {
  return {
    fetchExpirations: (symbol) => fetchOptionExpirations(callTool, symbol),
    fetchInstruments: (symbol, expiration, type: OptionType) =>
      fetchAllOptionInstruments(callTool, {
        chain_symbol: symbol,
        expiration_dates: expiration,
        type,
      }),
    fetchQuotes: (instrumentIds) => fetchOptionQuotes(callTool, instrumentIds),
  };
}

/** Instrument id for a quote item — item-level, or nested in quote/close. */
export function quoteItemId(item: RhQuoteItem): string | undefined {
  return (
    item.instrument_id ?? item.instrument ?? item.id ??
    item.quote?.instrument_id ?? item.close?.instrument_id
  );
}

/** Mark price for a quote item — adjusted mark → mark → last trade. */
export function quoteMark(item: RhQuoteItem): number | undefined {
  const q = item.quote ?? {};
  return (
    parseNum(q.adjusted_mark_price) ??
    parseNum(q.mark_price) ??
    parseNum(q.last_trade_price)
  );
}

// ── Equity quotes ──────────────────────────────────────────────────────────

function numAt(obj: unknown, ...path: string[]): number | undefined {
  let cur: unknown = obj;
  for (const key of path) {
    if (!isPlainObject(cur)) return undefined;
    cur = cur[key];
  }
  return parseNum(cur);
}

function strAt(obj: unknown, ...path: string[]): string | undefined {
  let cur: unknown = obj;
  for (const key of path) {
    if (!isPlainObject(cur)) return undefined;
    cur = cur[key];
  }
  return typeof cur === 'string' && cur ? cur : undefined;
}

/**
 * Find the raw per-symbol item in a `get_equity_quotes` response — the node
 * callers persist verbatim into raw-quote audit docs.
 */
export function findEquityQuoteItem(parsed: unknown, symbol: string): unknown {
  if (!isPlainObject(parsed)) return undefined;
  const root: unknown = isPlainObject(parsed.data) ? parsed.data : parsed;
  const results = isPlainObject(root)
    ? [root.results, root.quotes, root.data].find(Array.isArray)
    : undefined;
  if (!Array.isArray(results)) return undefined;
  for (const item of results) {
    const sym = strAt(item, 'quote', 'symbol') ?? strAt(item, 'symbol');
    if (sym?.toUpperCase() === symbol.toUpperCase()) return item;
  }
  return undefined;
}

/**
 * Extract the per-symbol equity price from a `get_equity_quotes` response.
 * `last_trade_price` preferred; falls back to `close.price` (after-hours).
 */
export function extractEquityPrice(parsed: unknown, symbol: string): number | undefined {
  const item = findEquityQuoteItem(parsed, symbol);
  if (item === undefined) return undefined;
  return (
    numAt(item, 'quote', 'last_trade_price') ??
    numAt(item, 'quote', 'last_non_reg_trade_price') ??
    numAt(item, 'quote', 'last_price') ??
    numAt(item, 'quote', 'price') ??
    numAt(item, 'close', 'price')
  );
}
