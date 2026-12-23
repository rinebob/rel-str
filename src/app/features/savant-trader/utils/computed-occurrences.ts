/**
 * @topic #553 — Paper Trading | @task #1759 | @task #2006
 *
 * computedOccurrences — the computed-candidates seam shared by the
 * symbol-review pane (#1759) and the gallery card's occurrence rows
 * (#2006): detector
 * candidates from the indicator payload's `dotMarkers` for one symbol,
 * newest-first. No `st-signals` doc backs a row — `occurrenceId`
 * (`stSignalOccurrenceId` layout) is derived, and ledger membership joins
 * later in the store by `signalDedupeKey`.
 *
 * Enumerates the Trend Rider zone families only — zone V1/V2
 * (partitioned `{emitted, suppressed}` post-#1728, shape-tolerated back
 * to a flat emitted array during the deploy window). trendStrength
 * crossings and triggerBands breakouts are chart annotations, not
 * trade-signal candidates, and stay out of the list (QA #1769 — TS/TB
 * rows surprised the user; the pane curates Trend Rider signals).
 * `showSuppressed` is the pane's opt-in for the IBS-filtered set —
 * emitted-only by default. Non-trend-rider candidates list with
 * `mintable: false` — `signalTradeDesc` can't take them, so the row
 * shows no affordance rather than minting an error.
 */
import { stSignalOccurrenceId } from '@st/ids';
import { MINTABLE_SIGNAL_TYPE_RE } from '@paper-trading/ids';
import type { SignalReviewComputedOccurrence } from '@paper-trading/contracts';
import type { DotMarker, IntervalData, ZoneDotMarkers } from '../common/indicator.types';
import type { SignalDirection, SignalTimeframe } from '../common/constants';

/** A computed detector candidate — everything a row needs minus the
 *  ledger join (`checked`/`rejected`/`tradeId`/`tradeStatus` come from
 *  claims + rejections + confirmed patches). Shared by the symbol-review
 *  pane and the gallery card's occurrence rows (#2006). */
export type SignalReviewCandidate =
  Omit<SignalReviewComputedOccurrence, 'checked' | 'rejected' | 'tradeId' | 'tradeStatus'>;

/** The occurrence fields every signal-ticket staging/matching seam reads —
 *  satisfied by the gallery's GalleryOccurrence (dotMarker-derived rows,
 *  #2006) AND the review pages' StSignalItem (st-signals docs). Both flows
 *  stage through buildSignalOrderTickets / the option lane, so the input
 *  type is this structural subset rather than either concrete row. */
export interface SignalOccurrenceLike {
  symbol: string;
  direction: SignalDirection;
  timeframe: SignalTimeframe;
  signalType: string;
  barDate: string;
  closePrice?: number;
}

/** Read a zone set shape-tolerantly across the #1728 roll — pre-reshape
 *  payloads carry a flat `DotMarker[]`; post-reshape `{emitted,suppressed}`.
 *  A legacy flat array is the emitted set and carries no suppressed set. */
function zoneSet(
  raw: ZoneDotMarkers | DotMarker[] | undefined,
  set: 'emitted' | 'suppressed',
): DotMarker[] {
  if (Array.isArray(raw)) return set === 'emitted' ? raw : [];
  return raw?.[set] ?? [];
}

export function computedOccurrences(
  dotMarkers: IntervalData['dotMarkers'] | undefined,
  symbol: string,
  showSuppressed: boolean,
): SignalReviewCandidate[] {
  if (!dotMarkers) return [];
  const rows: SignalReviewCandidate[] = [];
  const collect = (markers: DotMarker[] | undefined, suppressed: boolean) => {
    for (const m of markers ?? []) {
      // A malformed marker skips rather than aborting the whole set —
      // stSignalOccurrenceId throws on a missing signalType/barDate.
      let occurrenceId: string;
      try {
        occurrenceId = stSignalOccurrenceId(symbol, m.d, m.signalType);
      } catch {
        continue;
      }
      rows.push({
        occurrenceId,
        symbol,
        signalType: m.signalType,
        signalBarDate: m.d,
        direction: m.direction,
        version: m.version,
        ibs: m.ibs,
        suppressed,
        // Suppressed rows never mint — the IBS filter rejected the
        // candidate, so papering it would mint a signal that never
        // emitted. The opt-in shows them for evaluation only.
        mintable: !suppressed && MINTABLE_SIGNAL_TYPE_RE.test(m.signalType),
      });
    }
  };
  collect(zoneSet(dotMarkers.zoneV1, 'emitted'), false);
  collect(zoneSet(dotMarkers.zoneV2, 'emitted'), false);
  if (showSuppressed) {
    collect(zoneSet(dotMarkers.zoneV1, 'suppressed'), true);
    collect(zoneSet(dotMarkers.zoneV2, 'suppressed'), true);
  }
  return rows.sort((a, b) => b.signalBarDate.localeCompare(a.signalBarDate));
}
