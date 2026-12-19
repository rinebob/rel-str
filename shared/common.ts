/**
 * Universal primitives shared across frontend and backend.
 *
 * This file holds domain-agnostic trading/types concepts that are not specific
 * to options, spreads, or any single subsystem. Keep it small and stable.
 */

export enum TradeSide {
  LONG = 'long',
  SHORT = 'short',
}

/**
 * 'YYYY-MM-DD' calendar-day distance (DST-safe UTC-midnight diff).
 * Trading days intentionally ignored — callers use wall-clock days.
 * Canonical home moved here from `functions/src/common/pt-date-utils.ts`
 * (#2030) so shared modules (option-live-resolution) can use it without
 * reaching into functions/; pt-date-utils re-exports it for its callers.
 */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to.slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * Tolerant number parse — nullish/unparseable → undefined, commas
 * stripped. Canonical home moved here from `rh-mcp-shapes.ts` (#2030) so
 * shared modules can use it without reaching into functions/;
 * rh-mcp-shapes re-exports it for its callers. Distinct from
 * options-common's `parseStrictNumber` (NaN on blank) and
 * option-contract-selection's `parseOptionalNumber` (string-only arg).
 */
export function parseNum(v: unknown): number | undefined {
  if (v === null || v === undefined) return undefined;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

/**
 * One point on a cumulative-P&L equity curve — canonical shape for
 * `{date, cumulativePnl}` curves (`date` is a market date, YYYY-MM-DD).
 * Adopters: paper-trading contracts (re-export), portfolio allocation.
 * Known same-name copies left intentionally untouched (structurally
 * compatible, out of scope for #583): functions paper-trading engine
 * types, options-strategy.types. The backtest chart's EquityCurvePoint is
 * a DIFFERENT shape ({date: Date, value}) — unrelated.
 */
export interface EquityCurvePoint {
  date: string;
  cumulativePnl: number;
}
