/**
 * data-pipeline-2057-corruption-attribution.ts — verification for task #2057,
 * corruption-detection gaps (Topic #1937).
 *
 * Fix: (1) sds_worker_bars_repaired and symbol_data_backfill_bars_repaired
 * warn-logs now carry run attribution (runId / sequenceRunId / sequence /
 * triggeredBy) so a corruption burst is traceable to the SA run that served
 * it; (2) the rs-symbol-cache ingest path (symbol-fetch) emits
 * symbol_fetch_bars_repaired with the same IMPLAUSIBLE_WICK_RATIO flag
 * entries normalizeBar produces — closing the m7 silent-propagation gap
 * from the #1938 review. Flag-not-clip everywhere: bars pass through
 * untouched, the warn-log is the observability channel.
 *
 * Legs (all offline — the runtime effect is a log line, so the seams are
 * what get verified):
 *   1. wickFlagEntries ≡ normalizeBar flag entries on the same raw bars,
 *      including the structural-impossibility case (repair precedes flag).
 *   2. makeFetchBars: injected SA fetcher serving a repair-triggering bar →
 *      sds_worker_bars_repaired payload carries runId/sequenceRunId/sequence.
 *   3. fetchDailyBarsRange: injected fetcher serving an implausible-wick bar →
 *      logger.warn('symbol_fetch_bars_repaired') fires with flag entries.
 *   4. barsRepairedPayload: ctx passthrough (runId, triggeredBy default).
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts
 *
 * PASS: every check prints PASS and exit 0. FAIL prints the leg + detail.
 */

import assert from 'node:assert/strict';
import { logger } from 'firebase-functions/v2';
import { normalizeBar, wickFlagEntries } from '../../src/symbol-data-sync/symbol-data-bar-helpers';
import { makeFetchBars } from '../../src/symbol-data-sync/sds-worker';
import { barsRepairedPayload } from '../../src/symbol-data-sync/symbol-data-backfill';
import { fetchDailyBarsRange } from '../../src/webhooks/symbol-fetch';

let failures = 0;
function leg(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`PASS  ${name}`))
    .catch((e) => { failures++; console.log(`FAIL  ${name}: ${e?.message ?? e}`); });
}

await leg('1. wickFlagEntries == normalizeBar flag sink on same inputs', () => {
  for (const raw of [
    { d: '2026-01-05', o: 100, h: 300, l: 100, c: 100 },   // 3.0x upper wick
    { d: '2026-01-06', o: 100, h: 110, l: 40, c: 105 },    // lower wick
    { d: '2026-01-07', o: 100, h: 90, l: 100, c: 100 },    // impossible h → repair, no flag
    { d: '2026-01-08', o: 100, h: 120, l: 95, c: 102 },    // clean
  ]) {
    const repairs: string[] = [];
    normalizeBar(raw, repairs);
    const sinkFlags = repairs.filter((r) => r.includes('-flag@'));
    assert.deepEqual(sinkFlags, wickFlagEntries(raw.d, raw.o, raw.h, raw.l, raw.c), `mismatch on ${raw.d}`);
  }
});

await leg('2. sds_worker_bars_repaired carries runId/sequenceRunId/sequence', async () => {
  const warns: Array<[string, any]> = [];
  const fetchBars = makeFetchBars(
    { symbol: 'T', interval: 'DAILY', runId: 'RUN-1', sequenceRunId: 'SEQ-9', sequence: '3', marketDate: '2026-01-05' },
    {
      fetcher: async () => ({ bars: [{ d: '2026-01-05', o: 100, h: 90, l: 100, c: 100 }] }) as any,
      log: { warn: (t: string, p: any) => { warns.push([t, p]); } },
    },
  );
  await fetchBars('T', 'DAILY');
  const hit = warns.find(([t]) => t === 'sds_worker_bars_repaired');
  assert.ok(hit, 'warn not emitted');
  assert.equal(hit[1].runId, 'RUN-1');
  assert.equal(hit[1].sequenceRunId, 'SEQ-9');
  assert.equal(hit[1].sequence, '3');
});

await leg('3. symbol_fetch_bars_repaired fires on wick + structural bars, carries runId', async () => {
  const warns: Array<[string, any]> = [];
  const orig = logger.warn;
  (logger as any).warn = (t: string, p: any) => { warns.push([t, p]); };
  try {
    await fetchDailyBarsRange('T', { from: '2026-01-01', to: '2026-01-31', interval: 'DAILY', runId: 'RUN-V' }, {
      fetcher: async () => ({
        bars: [
          { d: '2026-01-05', o: 100, h: 300, l: 100, c: 100, ac: 100 }, // 3.0x wick → flag
          { d: '2026-01-06', o: 100, h: 90, l: 100, c: 100, ac: 100 },  // h < body → :h structural
        ],
      }),
      warn: async () => {},
    });
  } finally {
    (logger as any).warn = orig;
  }
  const hit = warns.find(([t]) => t === 'symbol_fetch_bars_repaired');
  assert.ok(hit, 'symbol_fetch_bars_repaired not emitted');
  assert.ok(hit[1].entries.includes('2026-01-05:h-flag@3.0x'), JSON.stringify(hit[1]));
  assert.ok(hit[1].entries.includes('2026-01-06:h'), 'structural impossibility must surface');
  assert.equal(hit[1].flagged, 1);
  assert.equal(hit[1].structural, 1);
  assert.equal(hit[1].runId, 'RUN-V');
});

await leg('4. barsRepairedPayload ctx passthrough + default', () => {
  const p = barsRepairedPayload('T', ['d:h'], { runId: 'R', triggeredBy: 'st_worker' });
  assert.equal(p.runId, 'R');
  assert.equal(p.triggeredBy, 'st_worker');
  assert.equal(barsRepairedPayload('T', []).triggeredBy, 'backfill');
});

console.log(failures === 0 ? '\nAll legs PASS' : `\n${failures} leg(s) FAIL`);
process.exit(failures === 0 ? 0 : 1);
