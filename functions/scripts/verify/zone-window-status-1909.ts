/**
 * zone-window-status-1909.ts — verification for task #1909, the zone-window
 * status writer (Topic #1896, Blueprint #1907, Thread #1897).
 *
 * The unit seam (`latestHtfWindowStatus` / `computeZoneWindowStatuses` /
 * `writeZoneWindowStatuses` payload + guard) is pinned by
 * tests/functions/zone-window-status.test.ts — this script confirms the REAL
 * pipeline short of the batch write: real cached bars from symbol-data feed
 * the real `computeIndicatorInterval` zone math, and a prod `st-symbols`
 * probe reports how many docs carry the stamped fields (empty until the
 * first post-deploy worker run — same precedent as #1002).
 *
 * Legs:
 *   1. seam self-test (no env) — computeZoneWindowStatuses produces the
 *      pinned anchoring; writeZoneWindowStatuses emits the 5-field merge
 *      patch through a stubbed dep; the prod-write guard fires when the
 *      dep seam is not injected; a deliberately-wrong expectation proves
 *      FAIL-loud.
 *   2. real compute (ADC) — getCachedBarsFromSymbolData pulls the actual
 *      SPY D/W/M bar cache, the DEFAULT computeInterval runs the real zone
 *      math, and the resulting statuses are in-vocabulary with sane
 *      barDates (weekly.barDate <= last daily bar date).
 *   3. prod coverage probe (ADC, read-only) — count st-symbols docs where
 *      weeklyZoneWindow exists; validate the shape of up to 5 stamped docs.
 *      Zero is a WARN (fields land post-deploy), not a FAIL — a stamped doc
 *      with a malformed field IS a fail.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/zone-window-status-1909.ts [SYMBOL] [YYYY-MM-DD]
 *     needs ADC for legs 2–3 (prod Firestore reads only — nothing is
 *     written; the write leg is exercised through an injected stub).
 *   SKIP_LIVE=true   run only the no-env seam leg.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import assert from 'node:assert/strict';
import {
  computeZoneWindowStatuses,
  writeZoneWindowStatuses,
} from '../../src/st-cloud-function/zone-window-status';
import type {
  IndicatorIntervalData,
  IndicatorDataPoint,
} from '../../src/st-cloud-function/indicator-computation';
import type { OhlcBar } from '../../src/common/market-data-types';

const SYMBOL = process.argv[2] ?? 'SPY';
const AS_OF = process.argv[3] ?? new Date().toISOString().slice(0, 10);

let failures = 0;
const ok = (name: string) => console.log(`  OK  ${name}`);
const fail = (name: string, detail: string) => {
  failures++;
  console.log(`  FAIL ${name}\n${detail}`);
};
const warn = (name: string, detail: string) => console.log(`  WARN ${name} — ${detail}`);
const check = (name: string, cond: boolean, detail = '') =>
  cond ? ok(name) : fail(name, detail);

function point(d: string, zoneV2: number | null): IndicatorDataPoint {
  return {
    d, zoneV1: null, zoneV2, diPlus: null, diMinus: null, diHist: null,
    htfDiHist: null, adx: null, bands: [], htfZoneV2: null,
  };
}
const bar = (d: string): OhlcBar => ({ d, o: 1, h: 1, l: 1, c: 1, v: 1 });
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VOCAB = new Set(['long', 'short', 'neutral']);

// ── Leg 1: seam self-test (no env) ────────────────────────────────────────────
console.log('leg 1 — seam self-test (no env)');
{
  const canned = (zoneV2: number | null) => (bars: OhlcBar[]): IndicatorIntervalData =>
    bars.map((b) => point(b.d, zoneV2));

  const statuses = computeZoneWindowStatuses(
    [bar('2026-01-02'), bar('2026-01-03')],
    [bar('2026-01-02')],
    [bar('2025-12-01'), bar('2026-01-05')],
    canned(-1),
  );
  check('weekly anchored on last daily bar',
    statuses.weekly?.status === 'short' && statuses.weekly?.barDate === '2026-01-02',
    JSON.stringify(statuses.weekly));
  check('monthly falls back past the weekly anchor',
    statuses.monthly?.status === 'short' && statuses.monthly?.barDate === '2025-12-01',
    JSON.stringify(statuses.monthly));

  // Stubbed dep captures the write — merge patch shape, uppercased doc id.
  const calls: { docId: string; patch: Record<string, unknown>; opts: unknown }[] = [];
  const dbStub = {
    collection: () => ({
      doc: (id: string) => ({
        set: async (patch: Record<string, unknown>, opts: unknown) => {
          calls.push({ docId: id, patch, opts });
        },
      }),
    }),
  } as unknown as FirebaseFirestore.Firestore;
  await writeZoneWindowStatuses('aapl', {
    weekly: { status: 'long', barDate: '2026-01-02' },
    monthly: { status: 'short', barDate: '2025-12-01' },
  }, { db: dbStub, fieldValue: { serverTimestamp: () => 'TS' } });
  check('write patch = 5 contract fields, merge:true, uppercased id',
    calls.length === 1 && calls[0].docId === 'AAPL' &&
    (calls[0].opts as { merge?: boolean })?.merge === true &&
    calls[0].patch['weeklyZoneWindow'] === 'long' &&
    calls[0].patch['weeklyZoneWindowBarDate'] === '2026-01-02' &&
    calls[0].patch['monthlyZoneWindow'] === 'short' &&
    calls[0].patch['monthlyZoneWindowBarDate'] === '2025-12-01' &&
    calls[0].patch['zoneWindowComputedAt'] === 'TS',
    JSON.stringify(calls));

  // Guard leg — no dep seam, cleared prod env → assertProdWritesAllowed fires.
  const KEYS = ['K_SERVICE', 'FIRESTORE_EMULATOR_HOST', 'ALLOW_PROD_WRITES'] as const;
  const saved: Record<string, string | undefined> = {};
  for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  let guarded = false;
  try {
    await writeZoneWindowStatuses('MSFT', {
      weekly: { status: 'long', barDate: '2026-01-02' }, monthly: null,
    });
  } catch {
    guarded = true;
  } finally {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  }
  check('prod-write guard fires with no dep seam', guarded);

  let caught = false;
  try {
    assert.equal(statuses.weekly?.status, 'WRONG-EXPECTATION');
  } catch {
    caught = true;
  }
  check('self-test leg FAILS loud', caught);
}

// ── Legs 2–3: real prod reads ─────────────────────────────────────────────────
if (process.env.SKIP_LIVE === 'true') {
  console.log('legs 2–3 skipped (SKIP_LIVE)');
} else {
  console.log(`leg 2 — real compute on ${SYMBOL} cached bars (asOf ${AS_OF})`);
  const { getCachedBarsFromSymbolData } = await import('../../src/st-cloud-function/data-loader');
  const { dailyBars, weeklyBars, monthlyBars } =
    await getCachedBarsFromSymbolData(SYMBOL, AS_OF);

  check(`${SYMBOL} daily cache non-empty`, dailyBars.length > 0,
    `daily=${dailyBars.length} weekly=${weeklyBars.length} monthly=${monthlyBars.length}`);
  check(`${SYMBOL} weekly+monthly caches non-empty`,
    weeklyBars.length > 0 && monthlyBars.length > 0,
    `weekly=${weeklyBars.length} monthly=${monthlyBars.length}`);

  const statuses = computeZoneWindowStatuses(dailyBars, weeklyBars, monthlyBars);
  console.log(`  → weekly: ${JSON.stringify(statuses.weekly)}  monthly: ${JSON.stringify(statuses.monthly)}`);
  check('weekly status in vocabulary', !!statuses.weekly && VOCAB.has(statuses.weekly.status),
    JSON.stringify(statuses.weekly));
  check('monthly status in vocabulary', !!statuses.monthly && VOCAB.has(statuses.monthly.status),
    JSON.stringify(statuses.monthly));
  check('weekly barDate is a date at/before last daily bar',
    !!statuses.weekly && DATE_RE.test(statuses.weekly.barDate) &&
    statuses.weekly.barDate <= dailyBars.at(-1)!.d,
    `${statuses.weekly?.barDate} vs last daily ${dailyBars.at(-1)?.d}`);
  check('monthly barDate is a date at/before last weekly bar',
    !!statuses.monthly && DATE_RE.test(statuses.monthly.barDate) &&
    statuses.monthly.barDate <= weeklyBars.at(-1)!.d,
    `${statuses.monthly?.barDate} vs last weekly ${weeklyBars.at(-1)?.d}`);

  console.log('leg 3 — prod st-symbols coverage probe (read-only)');
  const { db } = await import('../../src/firebase-admin-init');
  const stamped = await db
    .collection('st-symbols')
    .where('weeklyZoneWindow', '!=', null)
    .limit(5)
    .get();
  const stampedCount = await db
    .collection('st-symbols')
    .where('weeklyZoneWindow', '!=', null)
    .count().get();
  console.log(`  → stamped docs: ${stampedCount.data().count}`);
  if (stampedCount.data().count === 0) {
    warn('coverage 0', 'no docs stamped yet — fields land on the first post-deploy worker run');
  }
  let malformed = 0;
  for (const docSnap of stamped.docs) {
    const d = docSnap.data();
    if (!VOCAB.has(d.weeklyZoneWindow) || !DATE_RE.test(d.weeklyZoneWindowBarDate ?? '')) {
      malformed++;
      console.log(`  malformed doc ${docSnap.id}: ${JSON.stringify({
        weeklyZoneWindow: d.weeklyZoneWindow,
        weeklyZoneWindowBarDate: d.weeklyZoneWindowBarDate,
      })}`);
    }
  }
  check('stamped docs carry in-vocabulary status + barDate', malformed === 0);
}

console.log(failures === 0 ? 'PASS — all checks green' : `FAIL — ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
