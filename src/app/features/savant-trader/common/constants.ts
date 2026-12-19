/**
 * Shared Savant Trader constants and enums.
 *
 * Keep cross-cutting Savant Trader types here so they can be imported by
 * stores, services, and components without circular dependencies.
 */

import { SignalDirection } from '../../shared/constants/signal-direction';
import type { ZoneWindowStatus } from '../services/types';
export { SignalDirection };

// #1017 — the PACR review-decision vocabulary (ReviewDecision,
// ALL_REVIEW_STATUSES, StatusCounts, DECISION_*_DAYS) was removed with
// the ACR workflow; ticket existence is the decision now.

/**
 * Filter value for the "Not triaged" option — symbols that belong to zero
 * EXCLUSIVE (triage) lists, i.e. untriaged. Membership in non-exclusive lists
 * (MONITOR, user lists) does not count: the filter exists to feed the triage
 * review loop. 'ALL' is the shared "no list filter applied" sentinel —
 * every surface uses the same value (labels may differ per surface).
 */
export const NO_MEMBERSHIP = 'NO_MEMBERSHIP';

/**
 * Filter value for the "Options enabled" pseudo-filter — symbols mirrored
 * from SA's options-enabled set (#1831). Membership resolves against the
 * `st-config/optionsEnabledSymbols` singleton, not a st-symbol-lists doc —
 * the key is pseudo like NO_MEMBERSHIP and must never flush to 'ALL' even
 * when the mirror is empty or not yet synced.
 */
export const OPTIONS_ENABLED = 'OPTIONS_ENABLED';

/**
 * True when a list-filter value resolves against the live catalog — 'ALL',
 * NO_MEMBERSHIP, OPTIONS_ENABLED, and derived zone-window keys are always
 * valid; any other value must be a current list key. Surfaces use this to
 * fall back to their show-everything anchor when a stored filter references
 * a deleted list.
 */
export function isLiveListFilter(
  filter: string,
  hasListKey: (key: string) => boolean,
): boolean {
  return filter === 'ALL' || filter === NO_MEMBERSHIP || filter === OPTIONS_ENABLED || isZoneWindowFilter(filter) || hasListKey(filter);
}

/**
 * Union of every value a list-filter dropdown can emit — system list keys,
 * the 'ALL' sentinel, NO_MEMBERSHIP, and arbitrary user-list keys
 * (`string & {}` widens the union without losing literal autocomplete).
 * Scan latest-run sources join as 'scan:{recipeId}' keys (#1232/#1256);
 * derived zone-window lists join as 'zw:{tf}-{status}' keys.
 */
export type SymbolListFilter = 'ALL' | typeof NO_MEMBERSHIP | (string & {});

/** Prefix marking a Scan Latest Run source in a filter/source key. */
export const SCAN_SOURCE_PREFIX = 'scan:';

/**
 * True when a source key selects a Scan Latest Run rather than a symbol
 * list. List keys can never collide — user list keys can't contain ':'.
 */
export function isScanSource(key: string): boolean {
  return key.startsWith(SCAN_SOURCE_PREFIX);
}

/** Parse 'scan:{recipeId}' back to the recipe id; null for non-scan keys. */
export function scanSourceRecipeId(key: string): string | null {
  return isScanSource(key) ? key.slice(SCAN_SOURCE_PREFIX.length) : null;
}

/**
 * Filter value for the derived dropdown's neutral option — "no derived
 * filter applied" (the pool stays the full list pick). Distinct from
 * 'ALL': 'ALL' anchors the LIST slot, DERIVED_ANY anchors the DERIVED
 * slot — a stale zw:* in the list slot and a live derived pick never
 * alias across the two controls (#1987).
 */
export const DERIVED_ANY = 'DERIVED_ANY';

/**
 * Union of every value the derived-filter dropdown can emit — derived
 * zone-window keys today, future attribute-derived families later, plus
 * the DERIVED_ANY neutral sentinel.
 */
export type DerivedListFilter = typeof DERIVED_ANY | (string & {});

/** Prefix marking a derived zone-window list key. */
export const ZONE_WINDOW_PREFIX = 'zw:';

/**
 * One derived zone-window list option. Membership is computed from the
 * worker-stamped zone-window fields on st-symbols profiles — these are
 * non-exclusive by construction (they never touch the triage registry or
 * a st-symbol-lists doc).
 */
export interface ZoneWindowFilterSpec {
  /** Filter key, 'zw:{w|m}-{status}'. */
  key: string;
  /** StSymbolProfile field the membership check reads. */
  profileField: 'weeklyZoneWindow' | 'monthlyZoneWindow';
  status: ZoneWindowStatus;
  label: string;
  /** Dropdown group this option renders under. */
  groupLabel: string;
}

/**
 * Derived zone-window lists in dropdown order. Scope is weekly long/short
 * only (#1896) — monthly and 'neutral' statuses are still persisted on
 * st-symbols for a future surface, but no list options exist for them yet.
 */
export const ZONE_WINDOW_FILTERS: readonly ZoneWindowFilterSpec[] = [
  { key: 'zw:w-long',  profileField: 'weeklyZoneWindow', status: 'long',  label: 'Long window open',  groupLabel: 'Zone window (W)' },
  { key: 'zw:w-short', profileField: 'weeklyZoneWindow', status: 'short', label: 'Short window open', groupLabel: 'Zone window (W)' },
];

/**
 * True when a filter key names a derived zone-window list — never a real
 * list key (user keys can't contain ':'). Zone-window keys are always
 * "live": they derive from profiles, so they can't be deleted like a list.
 */
export function isZoneWindowFilter(key: string): boolean {
  return key.startsWith(ZONE_WINDOW_PREFIX);
}

/** Resolve a zw key back to its spec; undefined for non-zw keys. */
export function zoneWindowFilterSpec(key: string): ZoneWindowFilterSpec | undefined {
  return ZONE_WINDOW_FILTERS.find((f) => f.key === key);
}

/** Dimensions available for grouping the symbol list in the grouped review.
 *  NONE is a gallery-only flat-mode sentinel (#820), not a real dimension —
 *  grouping code throws on it (see getGroupKey). */
export enum GroupDimension {
  SECTOR = 'sector',
  INDUSTRY = 'industry',
  MARKET_CAP_TIER = 'marketCapTier',
  /** Flat gallery — no expando grouping, cards sorted market-cap desc (#820). */
  NONE = 'none',
}

/** Signal timeframe filter options. */
export enum SignalTimeframe {
  ALL = 'ALL',
  DAILY = 'D',
  WEEKLY = 'W',
  /** #1827 — the client-folded 2-trading-day interval. '2D' is the value
   *  st-signals records carry (#1823); the enum member exists so the strict
   *  doc parser accepts them instead of throwing the whole read away. */
  TWO_DAY = '2D',
}

/** Gallery card-chart interval — a strict subset of SignalTimeframe; ALL is
 *  meaningless as a chart interval (#819: keeps the decoupled chart toggle
 *  from silently rendering daily under no-active-pill). #1827 added 2D —
 *  the card folds the daily series client-side for it. */
export type CardChartTimeframe = SignalTimeframe.DAILY | SignalTimeframe.TWO_DAY | SignalTimeframe.WEEKLY;

/** Default card-chart interval — the header Chart toggle and ui-store both
 *  start on daily (#819 r2: single source for the repeated DAILY literal). */
export const DEFAULT_CARD_CHART_TIMEFRAME: CardChartTimeframe = SignalTimeframe.DAILY;

/** Signal persistence status. */
export enum SignalStatus {
  INTERIM = 'INTERIM',
  CONFIRMED = 'CONFIRMED',
}

/** Active timeframe + direction filter for the signal review page. */
export interface SignalFilter {
  timeframe: SignalTimeframe;
  direction: SignalDirection;
}

export const SIGNAL_FILTER_ALL: SignalFilter = {
  timeframe: SignalTimeframe.ALL,
  direction: SignalDirection.ALL,
};

/** Filter by who triggered the run. */
export enum RunTriggerFilter {
  ALL      = 'all',
  MANUAL   = 'manual',
  PDR      = 'pdr',
  NIGHTLY  = 'nightly',
}

/** Filter by run date range. */
export enum RunDateFilter {
  TODAY = 'today',
  WEEK  = 'week',
  ALL   = 'all',
}

/** Filter by run status. */
export enum RunStatusFilter {
  ALL     = 'all',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED  = 'failed',
  PARTIAL = 'partial',
}