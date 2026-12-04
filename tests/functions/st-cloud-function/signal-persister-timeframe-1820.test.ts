/**
 * @task #1820 — 2D contract promotion: deriveTimeframe prefix mapping
 *
 * '2D_*' signal types must derive '2D' — the prefix check runs before the
 * 'D' fallthrough or every 2D entry would persist as timeframe 'D'.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { deriveTimeframe } from '../../../functions/src/st-cloud-function/signal-persister';
import { ST_SIGNAL_TIMEFRAMES } from '@st/signals';

describe('deriveTimeframe', () => {
  it("'2D_' prefix derives '2D', never falls through to 'D'", () => {
    assert.equal(deriveTimeframe('2D_ST_TREND_RIDER_V1_LONG'), '2D');
    assert.equal(deriveTimeframe('2D_ST_TREND_RIDER_V2_SHORT'), '2D');
  });

  it('existing prefixes unchanged', () => {
    assert.equal(deriveTimeframe('D_ST_TREND_RIDER_V1_LONG'), 'D');
    assert.equal(deriveTimeframe('W_ST_TREND_RIDER_V1_SHORT'), 'W');
    assert.equal(deriveTimeframe('M_ST_TREND_RIDER_V2_LONG'), 'M');
  });

  it('round-trips the emit convention: ${tf}_ST_TREND_RIDER_* → same tf', () => {
    // Emission is `${timeframe}_ST_TREND_RIDER_…` (@st/signal-detect);
    // parsing is prefix startsWith — one shared convention, two sites.
    // Pin the round-trip so a vocab drift can't silently stamp 'D'.
    for (const tf of ST_SIGNAL_TIMEFRAMES) {
      assert.equal(deriveTimeframe(`${tf}_ST_TREND_RIDER_V1_LONG`), tf);
      assert.equal(deriveTimeframe(`${tf}_ST_TREND_RIDER_V2_SHORT`), tf);
    }
  });
});
