/**
 * Shared bar helpers for symbol-data reads and writes.
 *
 * Extracted so the nightly symbol-data-sync and the intraday RH Agent worker can
 * share the same normalization, merging, and period-deduplication logic without
 * creating a circular dependency between the two modules.
 */
import { isValidPrice, type OhlcBar } from '../common/market-data-types';

/**
 * Wick-to-body ratio above which a wick is implausible — flagged, never
 * clipped. A real bar CAN exceed it (VTYX 2026-01-06: real h=25 vs
 * body 10.05 → 2.5×; GME-class squeeze days, weekly IPO weeks), so
 * clipping would falsify real history — while stored corrupt wicks
 * self-heal when upstream re-serves the bar. The flag exists for
 * observability: #1938's failure was silent propagation, and a warn-log
 * of flag entries surfaces an upstream incident same-day. (#1938)
 */
export const IMPLAUSIBLE_WICK_RATIO = 1.5;

/**
 * Pure wick-flag computation shared by normalizeBar and ingest paths that
 * store raw PartnerBar-shaped data (symbol-fetch, #2057) where no OhlcBar
 * is ever materialized. Callers pass field values pre-gated the same way
 * normalizeBar does — invalid o/h/l substituted by the close — and this
 * evaluates flag ratios on the *post-repair* bar (h floored at bodyMax, l
 * ceilinged at bodyMin) so a structurally impossible bar reports its
 * structural repair through the caller, not a flag. Flag-not-clip: entries
 * are observability only, the values are never modified. (#1938, #2057)
 */
export function wickFlagEntries(d: string, o: number, h: number, l: number, c: number): string[] {
  const out: string[] = [];
  const bodyMax = Math.max(o, c);
  const bodyMin = Math.min(o, c);
  const up = Math.max(h, bodyMax) / bodyMax;
  if (Number.isFinite(up) && up > IMPLAUSIBLE_WICK_RATIO) out.push(`${d}:h-flag@${up.toFixed(1)}x`);
  const down = bodyMin / Math.min(l, bodyMin);
  if (Number.isFinite(down) && down > IMPLAUSIBLE_WICK_RATIO) out.push(`${d}:l-flag@${down.toFixed(1)}x`);
  return out;
}

/** Repair-sink entries ending in `-flag@` are magnitude flags (implausible
 *  wick left intact); everything else is a structural repair. Shared so the
 *  `*_bars_repaired` warn-logs don't each re-sniff the string format. */
export const isFlagEntry = (e: string): boolean => e.includes('-flag@');

/** Structural-repair + flag-entry math shared by normalizeBar and the raw
 *  mode of normalizeBarsWithReport (#2071) — returns the body-anchored h/l
 *  (the structurally possible bar) alongside the entries in sink order
 *  ('d:h', 'd:l', then any '-flag@' entries). Callers pass field values
 *  pre-gated the same way — invalid o/h/l already substituted by the
 *  close — so the bar's basis is consistent in both modes. */
function barRepairEntries(
  d: string,
  o: number,
  h: number,
  l: number,
  c: number,
): { h: number; l: number; entries: string[] } {
  const bodyMax = Math.max(o, c);
  const bodyMin = Math.min(o, c);
  const rh = Math.max(h, bodyMax);
  const rl = Math.min(l, bodyMin);
  const entries: string[] = [];
  if (h < bodyMax) entries.push(`${d}:h`);
  if (l > bodyMin) entries.push(`${d}:l`);
  entries.push(...wickFlagEntries(d, o, rh, rl, c));
  return { h: rh, l: rl, entries };
}

/** Structural-vs-flag split of repair/flag entries — single source for every
 *  *_bars_repaired payload builder (#2057, #2071). */
export function repairEntryCounts(entries: string[]): { structural: number; flagged: number } {
  const flagged = entries.filter(isFlagEntry).length;
  return { structural: entries.length - flagged, flagged };
}

/** Date a raw partner bar belongs to — `d` string when present (even when
 *  empty — an empty `d` must not fall through to `t`), epoch-millis `t` as
 *  fallback. '' when neither is usable. Mirrors the symbol-fetch semantics;
 *  normalizeBar's inline variant additionally requires a truthy `t`. */
function rawBarDateIso(raw: any): string {
  if (typeof raw?.d === 'string') return raw.d.slice(0, 10);
  if (Number.isFinite(Number(raw?.t))) return new Date(Number(raw.t)).toISOString().slice(0, 10);
  return '';
}

/** Warn sink for normalizeBarsWithReport — structurally compatible with
 *  both firebase-functions logger versions. */
export interface BarsReportLog {
  warn: (msg: string, payload: Record<string, unknown>) => void;
}

export interface NormalizeBarsReportOpts {
  symbol: string;
  interval: string;
  log: BarsReportLog;
  /** Warn event names — caller-owned so each ingest surface keeps its own
   *  log identity (`*_bars_dropped` / `*_bars_repaired`). */
  droppedEvent: string;
  repairedEvent: string;
  /** Extra fields merged into BOTH warn payloads (e.g. the {from, to}
   *  window symbol-fetch reports). */
  extra?: Record<string, unknown>;
  /** Extra fields merged into the *_bars_repaired payload only — run
   *  attribution (runId / sequenceRunId / sequence / triggeredBy, #2057). */
  repairedExtra?: Record<string, unknown>;
  /** Emit `total: rawBars.length` on the dropped payload — sds-worker and
   *  backfill include it; symbol-fetch's dropped payload does not. */
  includeTotalInDropped?: boolean;
}

/**
 * Shared normalize/classify/report contract for every ingest surface (#2071).
 *
 * Default mode converts raw SA bars to OhlcBar[] via normalizeBar (dropped
 * bars = nulls). `raw: true` is the rs-symbol-cache variant — no OhlcBar is
 * materialized; bars pass through after a usable filter (a real `ac`/`c`
 * close OR an intraday `ip` rescue), and repair/flag entries are computed on
 * the same c-preferred basis normalizeBar uses.
 *
 * Both modes warn-log `<droppedEvent>` when bars are dropped and
 * `<repairedEvent>` when repairs/flags exist — one implementation of the
 * classify → warn contract, per-surface event identity preserved.
 */
export function normalizeBarsWithReport(
  rawBars: readonly unknown[],
  opts: NormalizeBarsReportOpts & { raw?: false },
): OhlcBar[];
export function normalizeBarsWithReport<T>(
  rawBars: readonly T[],
  opts: NormalizeBarsReportOpts & { raw: true },
): T[];
export function normalizeBarsWithReport(
  rawBars: readonly unknown[],
  opts: NormalizeBarsReportOpts & { raw?: boolean },
): unknown[] {
  const { symbol, interval, log, droppedEvent, repairedEvent } = opts;
  const extra = opts.extra ?? {};
  const repairedExtra = opts.repairedExtra ?? {};

  let kept: unknown[];
  const entries: string[] = [];
  if (opts.raw) {
    // Usable = a real close on either basis OR an intraday price rescue —
    // isValidPrice(effectiveClose(b)) iff ac or c is valid (#1965, #1955).
    kept = rawBars.filter(
      (b: any) => isValidPrice(b?.ac) || isValidPrice(b?.c) || isValidPrice(b?.ip),
    );
    for (const b of kept as any[]) {
      // Field gating mirrors normalizeBar exactly — raw `c` preferred over
      // `ac` so the flag basis can't diverge from o/h/l's (#1955); invalid
      // o/h/l substitute the close. Repair/flag math is shared in
      // barRepairEntries — here as entries, not edits (raw bars stay
      // verbatim; #1938 m7, #2071).
      const cN = Number(b?.c);
      const eff = isValidPrice(cN) ? cN : Number(b?.ac);
      if (!isValidPrice(eff)) continue; // ip-rescued bar — no close basis
      const g = (v: any) => {
        const n = Number(v);
        return isValidPrice(n) ? n : eff;
      };
      const d = rawBarDateIso(b);
      if (!d) continue;
      entries.push(...barRepairEntries(d, g(b.o), g(b.h), g(b.l), eff).entries);
    }
  } else {
    const normalized = rawBars.map((b) => normalizeBar(b, entries));
    kept = normalized.filter((b): b is OhlcBar => b !== null);
  }

  // Caller extras spread FIRST so they can't shadow the computed payload
  // keys — extras carry context (window, attribution), never verdicts.
  const dropped = rawBars.length - kept.length;
  if (dropped > 0) {
    log.warn(droppedEvent, {
      ...extra,
      symbol,
      interval,
      dropped,
      ...(opts.includeTotalInDropped ? { total: rawBars.length } : {}),
    });
  }
  if (entries.length > 0) {
    log.warn(repairedEvent, {
      ...extra,
      ...repairedExtra,
      symbol,
      interval,
      ...repairEntryCounts(entries),
      entries: entries.slice(0, 10),
    });
  }
  return kept;
}

/**
 * Convert a raw SA partner bar to our compact OhlcBar.
 * SA returns: { t: epochMs, o, h, l, c, v, d?: string, barStatus?: string }
 * We store: { d: YYYY-MM-DD, o, h, l, c, v, barStatus? }
 *
 * `repairs` (optional sink) receives date-prefixed entries for what this
 * call touched — 'd:h'/'d:l' for structural repairs (impossible values
 * anchored to the body), 'd:h-flag@Nx'/'d:l-flag@Nx' for implausible
 * wicks left intact but flagged — so callers can warn-log upstream
 * anomalies with the offending bar's date attached.
 */
export function normalizeBar(raw: any, repairs?: string[]): OhlcBar | null {
  // Prefer explicit date string; fall back to epoch timestamp
  let d: string = '';
  if (raw?.d && typeof raw.d === 'string') {
    d = raw.d.slice(0, 10);
  } else if (raw?.t && Number.isFinite(Number(raw.t))) {
    d = new Date(Number(raw.t)).toISOString().slice(0, 10);
  }

  const o = Number(raw?.o);
  const h = Number(raw?.h);
  const l = Number(raw?.l);
  const cRaw = Number(raw?.c);
  const ac = Number(raw?.ac);
  // Raw close preferred — it shares o/h/l's price basis, so the bar stays
  // internally consistent. Fall back to the adjusted close only when `c`
  // isn't a real price (placeholder months carry c=0.0001 with a real
  // `ac`); `??` alone would shadow a valid `ac` whenever `c` is zero (#1955).
  const ok = isValidPrice;
  const c = ok(cRaw) ? cRaw : ac;
  const v = Number(raw?.v);

  // c < 0.01 rejects SA's 0.0001 zero-value placeholder bars (served where
  // upstream has no data) alongside non-positive closes — nothing this
  // pipeline tracks trades below a cent (#1955).
  if (!d || !ok(c)) return null;

  // Same placeholder check on o/h/l: non-finite or sub-penny fields fall
  // back to the close rather than storing a fake price.
  const bar: OhlcBar = { d, o: ok(o) ? o : c, h: ok(h) ? h : c, l: ok(l) ? l : c, c };

  // Wick sanity anchored to the body (o/c — the fields `c` validation
  // already proved real). Structural impossibles (high under the body,
  // low above it) are corrupt by definition → repaired to the body.
  // Implausible-but-possible wicks are flagged for the caller's log but
  // left intact — see IMPLAUSIBLE_WICK_RATIO (#1938). Entries are
  // date-prefixed so the warn-log attributes them to a bar.
  const repaired = barRepairEntries(d, bar.o, bar.h, bar.l, bar.c);
  bar.h = repaired.h;
  bar.l = repaired.l;
  if (repairs) repairs.push(...repaired.entries);

  if (Number.isFinite(v) && v > 0) bar.v = v;
  if (raw?.barStatus != null && ['-1', '0', '1'].includes(String(raw.barStatus))) {
    bar.barStatus = Number(raw.barStatus) as -1 | 0 | 1;
  }
  return bar;
}

/**
 * Merge new bars into existing bars array, keyed by date.
 * New bars overwrite existing bars with the same date (handles corrections).
 * Result is sorted chronologically.
 */
export function mergeBars(existing: OhlcBar[], incoming: OhlcBar[]): OhlcBar[] {
  const map = new Map<string, OhlcBar>();
  for (const b of existing) map.set(b.d, b);
  for (const b of incoming) map.set(b.d, b);
  return Array.from(map.values()).sort((a, b) => a.d.localeCompare(b.d));
}

/**
 * Deduplicate bars by period (ISO week or month), keeping the bar with the
 * latest calendar date for each period. SA re-dates the same incomplete
 * weekly/monthly bar on every trading day, so a plain date-keyed merge would
 * accumulate duplicate period bars.
 */
export function dedupByPeriod(bars: OhlcBar[], periodKey: (d: string) => string): OhlcBar[] {
  const map = new Map<string, OhlcBar>();
  for (const b of bars) {
    const key = periodKey(b.d);
    const existing = map.get(key);
    if (!existing || b.d > existing.d) {
      map.set(key, b);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.d.localeCompare(b.d));
}

/** ISO-week key (Mon-Sun) for a YYYY-MM-DD string. Uses PT noon to avoid UTC boundary drift. */
export function isoWeekKey(d: string): string {
  const [year, month, day] = d.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const dayOfWeek = (date.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - dayOfWeek);
  return monday.toISOString().slice(0, 10);
}

/** YYYY-MM month key for a YYYY-MM-DD string. */
export function monthKey(d: string): string {
  return d.slice(0, 7);
}
