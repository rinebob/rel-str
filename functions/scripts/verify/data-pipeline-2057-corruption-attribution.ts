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
 *   4. backfillRepairsExtra: ctx passthrough (runId, triggeredBy default).
 *   5. normalizeBarsWithReport (#2071): OhlcBar mode normalizes/drops/warns
 *      with includeTotalInDropped + repairedExtra; raw mode passes bars
 *      through, rescues on `ip`, merges `extra`, omits `total` by default.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts
 *
 * PASS: every check prints PASS and exit 0. FAIL prints the leg + detail.
 */

import assert from 'node:assert/strict';
import { logger } from 'firebase-functions/v2';
import { normalizeBar, wickFlagEntries, normalizeBarsWithReport } from '../../src/symbol-data-sync/symbol-data-bar-helpers';
import { makeFetchBars } from '../../src/symbol-data-sync/sds-worker';
import { backfillRepairsExtra } from '../../src/symbol-data-sync/symbol-data-backfill';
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

await leg('4. backfillRepairsExtra ctx passthrough + default', () => {
  const p = backfillRepairsExtra({ runId: 'R', triggeredBy: 'st_worker' });
  assert.equal(p.runId, 'R');
  assert.equal(p.triggeredBy, 'st_worker');
  assert.equal(backfillRepairsExtra().triggeredBy, 'backfill');
});

await leg('5. normalizeBarsWithReport — OhlcBar + raw modes (#2071)', () => {
  const warns: Array<[string, any]> = [];
  const log = { warn: (t: string, p: any) => { warns.push([t, p]); } };
  const opts = {
    symbol: 'T', interval: 'DAILY', log,
    droppedEvent: 't_dropped', repairedEvent: 't_repaired',
  };

  // OhlcBar mode — normalize, drop placeholder, repair warn w/ extras.
  const kept = normalizeBarsWithReport(
    [
      { d: '2026-01-05', o: 100, h: 90, l: 100, c: 100 },   // :h structural
      { d: '2026-01-06', o: 0, h: 0, l: 0, c: 0.0001 },     // placeholder → dropped
    ],
    { ...opts, includeTotalInDropped: true, repairedExtra: { runId: 'R' } },
  );
  assert.equal(kept.length, 1);
  const d1 = warns.find(([t]) => t === 't_dropped');
  assert.equal(d1?.[1].dropped, 1);
  assert.equal(d1?.[1].total, 2);
  const r1 = warns.find(([t]) => t === 't_repaired');
  assert.ok(r1?.[1].entries.includes('2026-01-05:h'));
  assert.equal(r1?.[1].runId, 'R');

  // Raw mode — passthrough (no materialization), ip rescue, extra merge,
  // no `total` unless includeTotalInDropped.
  warns.length = 0;
  const good = { d: '2026-01-07', o: 100, h: 105, l: 98, c: 102 };
  const ipRescued = { d: '2026-01-08', c: 0.0001, ac: 0.0001, ip: 42.5 };
  const rawKept = normalizeBarsWithReport(
    [good, ipRescued, { d: '2026-01-09', c: 0.0001 }],
    { ...opts, raw: true, extra: { from: 'F', to: 'T2' } },
  );
  assert.equal(rawKept.length, 2);
  assert.equal(rawKept[0], good, 'raw mode returns the same bar objects');
  const d2 = warns.find(([t]) => t === 't_dropped');
  assert.equal(d2?.[1].dropped, 1);
  assert.equal(d2?.[1].total, undefined);
  assert.equal(d2?.[1].from, 'F');
  assert.ok(!warns.some(([t]) => t === 't_repaired'), 'clean raw bars emit no repaired warn');
});

console.log(failures === 0 ? '\nAll legs PASS' : `\n${failures} leg(s) FAIL`);
process.exit(failures === 0 ? 0 : 1);
