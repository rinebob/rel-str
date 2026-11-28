/**
 * @topic #553 — Paper Trading | @task #1759
 *
 * computedOccurrences — the symbol-review pane's row source: detector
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
import type { DotMarker, IntervalData, ZoneDotMarkers } from '../../common/indicator.types';
import type { SignalReviewCandidate } from '../../stores/signal-review.store';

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
