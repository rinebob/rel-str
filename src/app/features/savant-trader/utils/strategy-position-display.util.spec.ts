/**
 * @task #1716 — pins for the shared strategy-position display helpers'
 *  date math. `tradingDaysRemaining` walks real dates, so "today" is
 *  frozen via jest.setSystemTime — no async flushing involved (safe
 *  under fake timers per AGENTS.md).
 */

import { tradingDaysRemaining } from './strategy-position-display.util';

describe('tradingDaysRemaining (#1716)', () => {
  afterEach(() => jest.useRealTimers());

  /** Freeze "today" at local noon so day-boundary math can't flake. */
  function at(date: string): void {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(`${date}T12:00:00`));
  }

  it('counts weekdays strictly after today through expiration inclusive', () => {
    at('2026-01-07'); // Wednesday
    // Thu 8, Fri 9, Mon 12 – Fri 16 = 7 trading days.
    expect(tradingDaysRemaining('2026-01-16')).toBe(7);
  });

  it('expiring today or already past reads 0, never negative', () => {
    at('2026-01-07');
    expect(tradingDaysRemaining('2026-01-07')).toBe(0);
    expect(tradingDaysRemaining('2026-01-02')).toBe(0);
  });

  it('a weekend expiration counts only the weekdays up to it', () => {
    at('2026-01-07'); // Wed → exp Sat 10: Thu 8 + Fri 9 = 2.
    expect(tradingDaysRemaining('2026-01-10')).toBe(2);
  });

  it('excludes today itself — tomorrow (a weekday) alone counts once', () => {
    at('2026-01-08'); // Thu → Fri 9 = 1.
    expect(tradingDaysRemaining('2026-01-09')).toBe(1);
  });

  it('absent or malformed input → null (renders —)', () => {
    expect(tradingDaysRemaining(undefined)).toBeNull();
    expect(tradingDaysRemaining('')).toBeNull();
    expect(tradingDaysRemaining('garbage')).toBeNull();
  });
});
