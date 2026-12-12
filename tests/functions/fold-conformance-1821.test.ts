/**
 * @task #1821 — same-series fold conformance: the comparator FAILS loud
 *
 * The audit in functions/scripts/verify/indicator-lib-1821-fold-conformance.ts
 * is only a check while diffFoldedSeries actually rejects divergent fold
 * inputs. Pins the three divergence modes: identical series conform;
 * a phase-shifted (offset) or tail-truncated series is reported.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { diffFoldedSeries } from '../../functions/scripts/verify/indicator-lib-1821-fold-conformance';
import type { OhlcLike } from '@st/two-day-bars';

const bar = (d: string): OhlcLike => ({ d, o: 1, h: 2, l: 0.5, c: 1.5 });

const DAILY: OhlcLike[] = [
  bar('2026-01-05'), bar('2026-01-06'), bar('2026-01-07'), bar('2026-01-08'),
  bar('2026-01-09'), bar('2026-01-12'),
];

describe('diffFoldedSeries', () => {
  it('identical series → no diffs', () => {
    assert.deepEqual(diffFoldedSeries(DAILY, [...DAILY]), []);
  });

  it('offset-by-one fold input (opposite parity phase) → diffs', () => {
    const diffs = diffFoldedSeries(DAILY.slice(1), DAILY);
    const names = diffs.map((d) => d.name);
    assert.ok(names.includes('daily-count'), `expected daily-count diff, got ${JSON.stringify(names)}`);
    assert.ok(names.includes('first-bar-date'), `expected first-bar-date diff, got ${JSON.stringify(names)}`);
    assert.ok(names.includes('pair-end-dates'), `expected pair-end-dates diff, got ${JSON.stringify(names)}`);
  });

  it('tail-truncated fold input → diffs (pair set diverges)', () => {
    const diffs = diffFoldedSeries(DAILY.slice(0, -1), DAILY);
    assert.ok(diffs.length > 0, 'a missing trailing bar must be reported, not passed');
  });

  it('same start, different-length series → diffs even when pair prefix agrees', () => {
    // Odd-length prefix: pairs [0] and [1] agree, BE has one extra pair.
    const diffs = diffFoldedSeries(DAILY.slice(0, 4), DAILY);
    const names = diffs.map((d) => d.name);
    assert.ok(names.includes('pair-end-dates'), `expected pair-end-dates diff, got ${JSON.stringify(names)}`);
  });
});
