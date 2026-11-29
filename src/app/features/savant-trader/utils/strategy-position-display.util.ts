/**
 * @task #1716 — shared display helpers for strategy position rows
 * (dashboard table + manage results dialog).
 */

import type { Position, PositionLeg } from '../services/options-strategy.types';
import { parseIsoDateLocal } from '../../shared/utils/date.util';

const LEGACY_ID_DATE_RE = /^\d{6}$/;
const STRAT_CODE_RE = /^[A-Z]{2,5}$/;

/** Readable strategy code for a row. The trade doc's `expression` field
 *  wins when emitted (#1716); otherwise parse the code out of the
 *  instanceId — it is embedded in both id eras:
 *  new `QQQ-PDS-30-50-40-ALL` → token 1;
 *  legacy `260820-QQQM-CSP-020-30-D-1200` → token 2. Signal/equity rows
 *  carry no instanceId → undefined (renders '—'). */
export function strategyOf(pos: Position): string | undefined {
  if (pos.strategy) return pos.strategy;
  const id = pos.instanceId ?? '';
  if (!id) return undefined;
  const parts = id.split('-');
  const token = LEGACY_ID_DATE_RE.test(parts[0]) ? parts[2] : parts[1];
  return token && STRAT_CODE_RE.test(token) ? token : undefined;
}

/** One leg's compact notation: `S 580p`, `L 560p`, `L 3sh` (share legs
 *  carry strike 0 + no expiration in the adapter view). */
function legText(leg: PositionLeg): string {
  const side = leg.side === 'short' ? 'S' : 'L';
  if (!leg.strike) return `${side} ${leg.quantity ?? 1}sh`;
  const t = leg.type?.toLowerCase().startsWith('p') ? 'p' : 'c';
  return `${side} ${leg.strike}${t}`;
}

/** Whole-position leg summary for the Legs column — 'L 560p · S 580p',
 * 'S 590p · S 700c' (NS), 'L 540p · S 580p · S 682c · L 701c' (IC).
 * '—' for leg-less rows (PENDING). */
export function legSummary(pos: Position): string {
  const legs = pos.legs ?? [];
  return legs.length ? legs.map(legText).join(' · ') : '—';
}

/** Format a date/datetime as "Fri 09/12/26" — date-only strings parse as
 *  local midnight (UTC-midnight `new Date` shifts a day west of
 *  Greenwich); ISO datetimes carry their own instant. '—' for absent. */
export function formatPositionDate(dateStr: string | undefined): string {
  if (!dateStr) return '—';
  const d = dateStr.includes('T')
    ? new Date(dateStr)
    : parseIsoDateLocal(dateStr);
  if (!d) return '—';
  const dow = d.toLocaleDateString('en-US', { weekday: 'short' });
  const date = d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' });
  return `${dow} ${date}`;
}

/** Calendar days until an expiration date string; null when absent. */
export function dteRemaining(expiration: string | undefined): number | null {
  if (!expiration) return null;
  const exp = new Date(expiration);
  const diffMs = exp.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/** Trading days left until expiration — weekday count strictly after
 *  today through the expiration date itself (expiring today → 0, past →
 *  0). Weekday approximation, not a market calendar: holiday-week rows
 *  run one or two high (same convention the codebase's session
 *  resolution uses — no NYSE holiday table exists upstream).
 *  null when absent. */
export function tradingDaysRemaining(expiration: string | undefined): number | null {
  if (!expiration) return null;
  const parsed = expiration.includes('T')
    ? new Date(expiration)
    : parseIsoDateLocal(expiration);
  if (!parsed || Number.isNaN(parsed.getTime())) return null;
  const exp = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  let count = 0;
  while (day < exp) {
    day.setDate(day.getDate() + 1);
    const dow = day.getDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}
