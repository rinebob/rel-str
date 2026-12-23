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
  const bodyMax = Math.max(bar.o, bar.c);
  const bodyMin = Math.min(bar.o, bar.c);
  if (bar.h < bodyMax) { bar.h = bodyMax; repairs?.push(`${d}:h`); }
  if (bar.l > bodyMin) { bar.l = bodyMin; repairs?.push(`${d}:l`); }
  if (repairs) repairs.push(...wickFlagEntries(d, bar.o, bar.h, bar.l, bar.c));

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
