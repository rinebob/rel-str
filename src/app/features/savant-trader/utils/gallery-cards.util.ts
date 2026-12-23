/**
 * Gallery cards — pure aggregation/filter/group functions (#743/#754/#783,
 * #2006).
 *
 * Occurrences are DOC-BACKED rows — one per st-signals firing in the
 * symbol's history, mapped by `galleryOccurrenceFromItem` (#2006 QA: the
 * window enumeration + per-symbol history reads already carry every row
 * field, so the card list never waits on the per-symbol indicator
 * payload — the payload is chart-only again). They aggregate into one
 * GalleryCard per SYMBOL (#2006): all sides, types, and history days
 * merge onto the same card, newest-first; the card's side/direction read
 * its head (newest) occurrence.
 */
import {
  StSignalItem,
  StSymbolProfile,
} from '../services/types';
import { OrderTicket } from '../services/order-ticket.types';
import {
  SignalDirection,
  SignalTimeframe,
  SymbolListFilter,
  GroupDimension,
} from '../common/constants';
import {
  getGroupKey,
  getGroupLabel,
  marketCapTierRank,
  shouldShowInListFilter,
  UNKNOWN_GROUP,
} from './utils';
import { stSignalOccurrenceId } from '@st/ids';
import { MINTABLE_SIGNAL_TYPE_RE } from '@paper-trading/ids';

export type GallerySide = 'buy' | 'sell';

/** Lifecycle shown on the card (#755). 'actioned' is NOT a status — it is
 *  the section derived from settled/failed/rejected (see
 *  isActionedCard). Monitor list membership deliberately does NOT status
 *  a card (#762 QA): a watched symbol's fresh signal is still actionable
 *  — monitoring ≠ a decision about this signal. */
export type GalleryCardStatus =
  | 'pending'
  | 'submitting'
  | 'resting'
  | 'settled'
  | 'failed'
  | 'rejected';

/** One occurrence row on a card — mapped from the symbol's st-signals
 *  history (#2006 QA — doc-backed; the lookback window gates card
 *  presence, not row depth: rows span the full history up to the viewed
 *  run's window end), newest-first. `mintable` mirrors the zone-family
 *  detector contract (a non-trend-rider firing can't mint a signal trade). */
export interface GalleryOccurrence {
  /** Derived `stSignalOccurrenceId` — `{symbol}_{barDate}_{signalType}`. */
  occurrenceId: string;
  symbol: string;
  signalType: string;
  barDate: string;
  timeframe: SignalTimeframe;
  direction: SignalDirection;
  suppressed: boolean;
  mintable: boolean;
  ibs?: number;
  closePrice?: number;
}

/** Trade direction → order side — the head occurrence's side drives the
 *  card's buy/sell badge. */
export function sideFor(direction: SignalDirection): GallerySide {
  return direction === SignalDirection.SHORT ? 'sell' : 'buy';
}

/** Map a persisted st-signals item onto the card row — every field is
 *  already on the doc: direction/timeframe are typed, closePrice was
 *  bar-enriched inside the history load, suppressed is always false
 *  (st-signals docs are the emitted set). Returns null for a malformed
 *  item — stSignalOccurrenceId throws on a missing barDate/signalType and
 *  one bad doc must not sink the symbol's whole history. */
export function galleryOccurrenceFromItem(item: StSignalItem): GalleryOccurrence | null {
  let occurrenceId: string;
  try {
    occurrenceId = stSignalOccurrenceId(item.symbol, item.barDate, item.signalType);
  } catch {
    return null;
  }
  return {
    occurrenceId,
    symbol: item.symbol,
    signalType: item.signalType,
    barDate: item.barDate,
    timeframe: item.timeframe,
    direction: item.direction,
    suppressed: false,
    mintable: MINTABLE_SIGNAL_TYPE_RE.test(item.signalType),
    ...(item.closePrice !== undefined ? { closePrice: item.closePrice } : {}),
  };
}

export interface GalleryCard {
  /** The bare symbol — the lookback's card grain (#2006): one card per
   *  symbol regardless of how many sides/types/days fired. */
  key: string;
  symbol: string;
  /** Derived from the head (newest) occurrence — re-derives when the
   *  direction filter trims the firing set (#2006). */
  side: GallerySide;
  /** Trade direction of the head occurrence — LONG maps to buy, SHORT to sell. */
  direction: SignalDirection;
  profile: StSymbolProfile;
  /** Contributing occurrences, barDate descending — the card's display
   *  list, capped at `GALLERY_CARD_ROW_LIMIT` by the filter pass. */
  occurrences: GalleryOccurrence[];
  /** The card's FULL occurrence set — untrimmed by the signal-timeframe and
   *  direction filters. `occurrences` is trimmed for the card's list render,
   *  but the chart must see every lane's dots so a filter mismatch can't
   *  blank them (#819 review: filter=D + chart=W left zero card dots). */
  allOccurrences: GalleryOccurrence[];
  /** Derived from ticket + session reject state — see enrichGalleryCards. */
  status: GalleryCardStatus;
  /** The card was rejected this session (#1017 — card-level and
   *  session-ephemeral since durable REJECT decisions are gone). */
  allRejected: boolean;
  /** The signal-staged ticket statusing this card, when one exists —
   *  equity/ETF or OPTION (#964 — option tickets status the card via
   *  decisionIds; `ticketLine` renders a per-variant terms string). */
  ticket?: OrderTicket;
  /** Best-effort action timestamp (ticket terminalAt/updatedAt, else the
   *  session-reject timestamp); '' when unknown — drives actioned
   *  ordering (desc, untimestamped last). */
  actionedAt: string;
}

export interface GalleryFilter {
  timeframe: SignalTimeframe;
  direction: SignalDirection;
  listFilter: SymbolListFilter;
  /** First trading day of the lookback window — the presence gate: a
   *  card survives only when its newest *matching* firing is in-window
   *  (#2006 QA — rows ride full history, so without this a card whose
   *  window firing is filtered out would display stale history rows as
   *  if it earned the slot). Undefined = no gate (pre-window state). */
  windowStart?: string;
}

export interface GalleryListContext {
  symbolLists: Record<string, string[]>;
  /** Exclusive (triage-bucket) list keys — drives the untriaged/NO_MEMBERSHIP derivation. */
  exclusiveListKeys: string[];
  /** Options-enabled mirror as a Set — the OPTIONS_ENABLED pseudo-filter's membership source (#1868). */
  optionsEnabledSymbols: ReadonlySet<string>;
  /** Active derived-filter membership — intersect-narrows cards when set (#1988). */
  derivedSymbols?: ReadonlySet<string>;
}

/** Session/ticket state the card pipeline reads (#755; #1017 — the
 *  durable decisions map became a session-ephemeral rejected-card set). */
export interface GalleryActionContext {
  /** The viewed run — tickets are scoped to it. */
  runId: string;
  /** Session-rejected cards — card key → reject timestamp. */
  rejectedCards: ReadonlyMap<string, string>;
  /** Live/staged tickets grouped by symbol (OrderTicketStore.ticketsBySymbol). */
  ticketsBySymbol: Record<string, OrderTicket[]>;
}

/** One expando section of the grouped gallery (#783). */
export interface GalleryGroup {
  /** `${dimension}:${groupKey}` — stable key for expansion state and tracking. */
  key: string;
  label: string;
  cards: GalleryCard[];
}

export function buildGalleryCards(
  profiles: StSymbolProfile[],
  occurrencesBySymbol: Record<string, GalleryOccurrence[]>,
): GalleryCard[] {
  const cards: GalleryCard[] = [];
  for (const p of profiles) {
    const occurrences = [...(occurrencesBySymbol[p.symbol] ?? [])]
      .sort((a, b) => b.barDate.localeCompare(a.barDate));
    if (!occurrences.length) continue;
    const head = occurrences[0];
    cards.push({
      key: p.symbol,
      symbol: p.symbol,
      side: sideFor(head.direction),
      direction: head.direction,
      profile: p,
      occurrences,
      allOccurrences: occurrences,
      status: 'pending',
      allRejected: false,
      actionedAt: '',
    });
  }
  return cards;
}

/** Display cap — a card lists only its newest N *matching* occurrences
 *  (#2006 QA: rows ride the full st-signals history, which buried cards
 *  under months of firings; the chart's dots carry the long tail).
 *  `allOccurrences` is unaffected — chart dots, ticket matching, and
 *  staged-ticket provenance still see every firing. */
export const GALLERY_CARD_ROW_LIMIT = 2;

/**
 * Filter cards — timeframe AND direction trim *within* a card (#2006 — the
 * symbol grain has no per-side split to drop); listFilter drops whole
 * cards. `rejected` supplies the session-ephemeral rejected-card set
 * (#1017 — card-level now that durable REJECTs are gone); a rejected card
 * keeps its occurrences so its context stays reachable on the card.
 */
export function filterGalleryCards(
  cards: GalleryCard[],
  filter: GalleryFilter,
  lists: GalleryListContext,
  rejected: ReadonlyMap<string, string>,
): GalleryCard[] {
  return cards
    .filter((c) =>
      shouldShowInListFilter(c.symbol, lists.symbolLists, filter.listFilter, lists.exclusiveListKeys, lists.optionsEnabledSymbols, lists.derivedSymbols),
    )
    .map((c) => {
      // Trim from the canonical full set — a re-filter of an already
      // trimmed card can't permanently lose the other lanes' legs.
      const occurrences = c.allOccurrences
        .filter(
          (o) =>
            (filter.timeframe === SignalTimeframe.ALL || o.timeframe === filter.timeframe) &&
            (filter.direction === SignalDirection.ALL || o.direction === filter.direction),
        )
        .slice(0, GALLERY_CARD_ROW_LIMIT);
      const head = occurrences[0];
      return {
        ...c,
        occurrences,
        // side/direction re-derive from the trimmed head — the badge and
        // mint pick follow the displayed firing set.
        ...(head ? {
          side: sideFor(head.direction),
          direction: head.direction,
        } : {}),
        allRejected: rejected.has(c.key),
      };
    })
    .filter((c) => {
      if (!c.occurrences.length) return false;
      // Presence gate — the newest matching firing must be in-window.
      // occurrences are barDate desc, so [0] < windowStart means EVERY
      // matching firing predates the window: the symbol's actual window
      // firing was a different lane/side and this card is stale context.
      return !filter.windowStart || c.occurrences[0].barDate >= filter.windowStart;
    });
}

/**
 * Group cards for the expando layout (#783) — mirrors signal-review's
 * buildSymbolGroups: bucket by the profile's dimension value (sector /
 * industry / marketCapTier), '(Unknown)' sinks last, market-cap groups
 * order by tier rank, and cards within a group order by marketCap desc.
 * Group keys are dimension-prefixed so expansion state can't collide across
 * dimensions ('Technology' sector vs 'Technology' industry).
 */
export function groupGalleryCards(
  cards: GalleryCard[],
  dimension: GroupDimension,
): GalleryGroup[] {
  const byKey = new Map<string, GalleryCard[]>();
  for (const c of cards) {
    const key = getGroupKey(c.profile, dimension);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(c); else byKey.set(key, [c]);
  }

  const sortedKeys = [...byKey.keys()].sort((a, b) => {
    if (a === UNKNOWN_GROUP) return 1;
    if (b === UNKNOWN_GROUP) return -1;
    if (dimension === GroupDimension.MARKET_CAP_TIER) {
      return marketCapTierRank(a) - marketCapTierRank(b);
    }
    return a.localeCompare(b);
  });

  return sortedKeys.map((key) => ({
    key: `${dimension}:${key}`,
    label: getGroupLabel(key, dimension),
    cards: [...byKey.get(key)!].sort((a, b) => (b.profile.marketCap ?? 0) - (a.profile.marketCap ?? 0)),
  }));
}

/**
 * Perf: retain prior card object identities across pipeline rebuilds.
 * filterGalleryCards/enrichGalleryCards mint fresh GalleryCard objects on
 * every upstream patch (tickets, session rejects, history, lists) — without
 * retention every card input churns and every mounted card chart
 * re-renders per patch. Reusing the previous instance when nothing
 * rendered-relevant changed keeps OnPush/signal inputs stable.
 */
export function retainGalleryCards(
  prev: readonly GalleryCard[],
  next: GalleryCard[],
): GalleryCard[] {
  if (prev.length === 0) return next;
  const prevByKey = new Map(prev.map((c) => [c.key, c]));
  return next.map((c) => {
    const p = prevByKey.get(c.key);
    return p && sameGalleryCard(p, c) ? p : c;
  });
}

/** Shallow equivalence over the fields the card + chart actually read.
 *  Occurrences compare element-wise — filter() rebuilds the array but the
 *  GalleryOccurrence refs stay stable. */
function sameGalleryCard(a: GalleryCard, b: GalleryCard): boolean {
  return (
    a.symbol === b.symbol &&
    a.side === b.side &&
    a.direction === b.direction &&
    a.profile === b.profile &&
    a.allRejected === b.allRejected &&
    a.status === b.status &&
    a.actionedAt === b.actionedAt &&
    a.ticket === b.ticket &&
    a.occurrences.length === b.occurrences.length &&
    a.occurrences.every((o, i) => o === b.occurrences[i]) &&
    a.allOccurrences.length === b.allOccurrences.length &&
    a.allOccurrences.every((o, i) => o === b.allOccurrences[i])
  );
}

/** The Actioned section's card order — action time desc; untimestamped
 *  cards (e.g. a reconcile-landed settle with no actionedAt) go last. */
export function actionedGalleryCards(cards: GalleryCard[]): GalleryCard[] {
  return [...cards].sort((a, b) => {
    if (a.actionedAt === b.actionedAt) return a.key.localeCompare(b.key);
    if (!a.actionedAt) return 1;
    if (!b.actionedAt) return -1;
    return b.actionedAt.localeCompare(a.actionedAt);
  });
}
