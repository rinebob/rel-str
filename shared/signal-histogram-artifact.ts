/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1919) · Thread #1969 Signal-Type Filtering
 *         (task #1980 — v2)
 *
 * Contract for the committed histogram artifact (`src/assets/data/
 * signal-histogram.json`) written by the BE generator and read by the
 * FE sandbox surface. `version` guards stale assets; row keys stay short
 * (`s`/`d`/`t`) — V1 upticks fire repeatedly, so the real corpus is ~75k
 * rows ≈ 3.2 MB (2026-12-10 generation), not the ~1 MB originally
 * estimated. `ZoneSignalDirection` is reused, not redefined
 * (canonical-type rule).
 *
 * v2 (#1980): rows carry `t` — the canonical type ids that fired the
 * (s,d,dir) — and the artifact snapshots `signalTypes`, the id→label
 * registry the FE dropdown renders. New detector families (trigger
 * bands, trend strength, `2D_*` variants) are registry entries, not
 * contract changes.
 */
import type { ZoneSignalDirection } from './st-signal-detect';

export const SIGNAL_HISTOGRAM_ARTIFACT_VERSION = 2;

/** Sentinel for absent attribute values — also a selectable filter bucket. */
export const UNCLASSIFIED = 'unclassified';

/** st-symbols marks exchange-traded funds with industry 'Exchange Traded
 *  Fund' — the FE uses it to offer the ETF universe tag and to keep the
 *  pseudo-industry out of the industry dropdown (#2073 QA F9). */
export const ETF_INDUSTRY = 'Exchange Traded Fund';

/** st-symbols writes sector 'ETF' for funds — worthless as a filter
 *  bucket (#2073 QA). Sector-tracking funds remap to the sector they
 *  track so Sector=TECHNOLOGY genuinely includes XLK signals; broad /
 *  leveraged-index / commodity / crypto / multi-asset / country funds
 *  have no sector → UNCLASSIFIED (still reachable via Universe=ETF). */
export const ETF_SECTOR_OVERRIDES: Readonly<Record<string, string>> = {
  XLB: 'BASIC MATERIALS',
  XLC: 'COMMUNICATION SERVICES',
  XLE: 'ENERGY',
  XLF: 'FINANCIAL SERVICES',
  XLI: 'INDUSTRIALS',
  XLK: 'TECHNOLOGY',
  XLP: 'CONSUMER DEFENSIVE',
  XLU: 'UTILITIES',
  XLV: 'HEALTHCARE',
  XLY: 'CONSUMER CYCLICAL',
  XBI: 'HEALTHCARE',
  XPH: 'HEALTHCARE',
  XME: 'BASIC MATERIALS',
  XSD: 'TECHNOLOGY',
  SOXX: 'TECHNOLOGY',
  SOXL: 'TECHNOLOGY',
  AIQ: 'TECHNOLOGY',
  CIBR: 'TECHNOLOGY',
  IYE: 'ENERGY',
  URA: 'ENERGY',
};

/** Canonical signal-type id — interval + family + version, direction-free
 *  (`dir` is the row's direction carrier). */
export type SignalHistogramTypeId = string;

/** Registry entry — `id` is the contract, `label` is what the UI shows. */
export interface SignalHistogramTypeEntry {
  id: SignalHistogramTypeId;
  label: string;
}

/** Registered signal types — the generator snapshots this table into the
 *  artifact; new families append entries (trigger bands, trend strength,
 *  `2D_*` variants). Ids are namespaced by interval + family + version so
 *  types can't collide when the corpus widens. */
export const SIGNAL_HISTOGRAM_TYPES: readonly SignalHistogramTypeEntry[] = [
  { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
  { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
];

/** Canonical type id for an emitted signalType — strips the direction
 *  suffix the row's `dir` field already carries (the TR family emits
 *  `..._{LONG|SHORT}`). This is the TR-family default, not a universal
 *  parser: families that embed direction mid-string (e.g.
 *  `TRIGGER_BANDS_LONG_PULLBACK`) must register explicit ids. */
export function signalTypeId(signalType: string): SignalHistogramTypeId {
  return signalType.replace(/_(LONG|SHORT)$/, '');
}

/** Alias keeps artifact vocabulary without a second direction type. */
export type SignalHistogramDirection = ZoneSignalDirection;

/** One emitted daily signal — deduped per (symbol, date, direction)
 *  across the merged detector family; `t` records which types fired. */
export interface SignalHistogramRow {
  /** symbol */
  s: string;
  /** barDate YYYY-MM-DD */
  d: string;
  dir: SignalHistogramDirection;
  /** sorted canonical type ids that fired this (s,d,dir) — ≥1 entry;
   *  >1 means the detectors co-fired (e.g. V1+V2 same day) */
  t: SignalHistogramTypeId[];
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
  /** Registry snapshot — the FE dropdown renders these labels; ids are
   *  the values `row.t` carries. Snapshot (not reference) so a stale
   *  asset can never advertise types its rows don't contain. */
  signalTypes: readonly SignalHistogramTypeEntry[];
  universe: {
    primary: number;
    secondary: number;
    optionsEnabled: number;
    /** |PRIMARY ∪ SECONDARY ∪ OPTIONS_ENABLED| — pre-resolution count */
    union: number;
    /** symbols actually scanned (post ∩ symbol-data / bar gates) */
    resolved: number;
  };
  symbols: Record<string, SignalHistogramSymbolAttrs>;
  /** sorted by (d, s) */
  signals: SignalHistogramRow[];
}
