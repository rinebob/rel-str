/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1919)
 *
 * Contract for the committed histogram artifact (`src/assets/data/
 * signal-histogram.json`) written by the BE generator and read by the
 * FE sandbox surface. `version` guards stale assets; row keys stay short
 * (`s`/`d`) — V1 upticks fire repeatedly, so the real corpus is ~75k rows
 * ≈ 3.2 MB (2026-12-10 generation), not the ~1 MB originally estimated.
 * `ZoneSignalDirection` is reused, not redefined (canonical-type rule).
 */
import type { ZoneSignalDirection } from './st-signal-detect';

export const SIGNAL_HISTOGRAM_ARTIFACT_VERSION = 1;

/** Sentinel for absent attribute values — also a selectable filter bucket. */
export const UNCLASSIFIED = 'unclassified';

/** Alias keeps artifact vocabulary without a second direction type. */
export type SignalHistogramDirection = ZoneSignalDirection;

/** One emitted daily signal — deduped per (symbol, date, direction)
 *  across the merged V1+V2 family. */
export interface SignalHistogramRow {
  /** symbol */
  s: string;
  /** barDate YYYY-MM-DD */
  d: string;
  dir: SignalHistogramDirection;
}

/** Per-symbol attribute table — the filter dimensions. `lists[]` tags
 *  universe membership at generation time (e.g. PRIMARY / SECONDARY /
 *  OPTIONS_ENABLED), not live membership. */
export interface SignalHistogramSymbolAttrs {
  sector: string;
  industry: string;
  marketCapTier: string;
  lists: string[];
}

export interface SignalHistogramArtifact {
  version: number;
  /** ISO timestamp of the generator run. */
  generatedAt: string;
  universe: {
    primary: number;
    secondary: number;
    optionsEnabled: number;
    /** symbols actually scanned (post ∩ symbol-data / bar gates) */
    resolved: number;
  };
  symbols: Record<string, SignalHistogramSymbolAttrs>;
  /** sorted by (d, s) */
  signals: SignalHistogramRow[];
}
