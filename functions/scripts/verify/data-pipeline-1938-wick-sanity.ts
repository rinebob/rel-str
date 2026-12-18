/**
 * data-pipeline-1938-wick-sanity.ts — verification for task #1938,
 * the giant-upper-wick upstream corruption (Topic #1937).
 *
 * Bug: SA's partnerTimeSeriesV2 served corrupt `h` values (TTMI h=126.5
 * vs c=63.79 → +98%; 481/928 symbols flagged) which flowed silently into
 * stored symbol-data bars. Fix: normalizeBar repairs wick fields anchored
 * to the bar's own body — structural impossibles (h < max(o,c),
 * l > min(o,c)) always repaired; magnitude wicks >1.5× body are FLAGGED
 * for the caller's warn-log but stored as served — a real bar can exceed
 * the bound (VTYX 2026-01-06: real h=25 vs body 10.05 → 2.5×, verified
 * against SA's own feed), so clipping would falsify real history while
 * corrupt stored wicks self-heal on upstream re-pull. SDS and backfill
 * callers warn-log every repair/flag entry — the incident's failure was
 * silent propagation, and the flag surfaces an upstream anomaly same-day.
 *
 * Legs:
 *   1. seam self-test (no env) — SA-shaped raw bars through the REAL
 *      normalizeBar: implausible wicks flagged (served value preserved),
 *      structural impossibles repaired, boundary kept. FAIL-loud proof
 *      included.
 *   2. prod census (ADC, read-only) — every symbol-data doc: ALL bars in
 *      ALL daily year shards + weekly/all + monthly/all. Buckets:
 *        - daily wick >50% outside KNOWN_REAL_SPIKES and the
 *          heal-windowed KNOWN_UPSTREAM_ANOMALIES → FAIL
 *        - weekly/monthly wick >50% → report-only (frequently legit)
 *        - either 5–50% → report-only context
 *        - weekly docs with consecutive same-ISO-week bars → report
 *          (#1941 dup-period class)
 *        - per-symbol read errors → FAIL (a skipped symbol hides
 *          corruption — census must be complete to mean anything)
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-1938-wick-sanity.ts
 *   SKIP_LIVE=true   run only the offline leg.
 *
 * PASS: every check prints PASS and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import assert from 'node:assert/strict';
import {
  isoWeekKey,
  normalizeBar,
} from '../../src/symbol-data-sync/symbol-data-bar-helpers';

const SKIP_LIVE = process.env.SKIP_LIVE === 'true';

/** Upper-wick % that counts as unambiguous corruption on a DAILY bar. */
const CATASTROPHIC_WICK_PCT = 50;
/** Report-only band — legit volatile bars live here; observed, not gated. */
const ELEVATED_WICK_PCT = 5;

/** Stored daily bars verified against SA's feed despite >50% wicks —
 *  tolerated by the census gate. Each entry was probed upstream and SA
 *  re-serves the identical value, so the stored bar is served-truth (most
 *  are real microcap spikes — MNPR/RZLT recur, VIR/EDRY ran on huge vol).
 *  Add entries only after verifying the served value against upstream
 *  (or an independent source). */
const KNOWN_REAL_SPIKES = new Set([
  'VTYX:2026-01-06', // h=25 vs body 10.05 — real spike, 7.9M vol
  'AOUT:2020-08-24', 'AVDL:2022-10-05', 'EDRY:2020-08-03',
  'MNPR:2019-12-20', 'MNPR:2023-05-30',
  'RZLT:2019-09-10', 'RZLT:2021-05-27',
  'SEZL:2023-09-14', 'SRRK:2022-06-17',
  'TRVI:2020-03-31', 'VIR:2021-01-27', 'WVE:2022-08-11',
]);

/** Bars SA is serving with the #1938 incident signature RIGHT NOW —
 *  stored == upstream verbatim. Tolerated ONLY inside the heal window:
 *  daily bars sit in the fetch horizon, so once SA stops serving the bad
 *  value a re-pull overwrites ours. A bar older than the window that
 *  still flags = unhealed residual → FAIL (needs targeted cleanup).
 *  Add `SYMBOL:date` entries while an upstream anomaly is live; remove
 *  once the stored bar heals.
 *  First live catch: SITM + ELVN 2026-12-17 (h=472 on $165, l=2.31 on
 *  $50) — SA corrected within ~25 min and stored bars healed on the next
 *  re-serve; entries removed same day. */
const KNOWN_UPSTREAM_ANOMALIES = new Set<string>([]);
const HEAL_WINDOW_DAYS = 30;

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; console.log(`  FAIL ${name} — ${detail}`); }
}

interface StoredBar { d: string; o: number; h: number; l: number; c: number; barStatus?: number }
function upperWickPct(b: StoredBar): number {
  const body = Math.max(b.o, b.c);
  return body > 0 ? ((b.h - body) / body) * 100 : 0;
}
function lowerWickPct(b: StoredBar): number {
  const body = Math.min(b.o, b.c);
  return body > 0 ? ((body - b.l) / body) * 100 : 0;
}

// ── Leg 1: seam self-test (offline, FAIL-loud) ──────────────────────────
console.log('leg 1 — normalizeBar wick-sanity self-test (offline)');
{
  const repairs: string[] = [];
  const ttmLike = normalizeBar(
    { d: '2026-12-09', o: 64, h: 126.5, l: 63, c: 63.79 },
    repairs,
  );
  check('incident-shape bar flagged with the served value preserved',
    ttmLike?.h === 126.5 && repairs.includes('2026-12-09:h-flag@2.0x'));
  check('incident-shape bar: real o/l/c preserved',
    ttmLike?.o === 64 && ttmLike?.l === 63 && ttmLike?.c === 63.79);

  const realSpike = normalizeBar(
    { d: '2026-01-06', o: 7.9, h: 25, l: 7.08, c: 10.05 },
    [],
  );
  check('VTYX-shape real spike survives intact', realSpike?.h === 25 && realSpike?.c === 10.05);

  const elvnRepairs: string[] = [];
  const elvnLike = normalizeBar(
    { d: '2026-12-17', o: 50.94, h: 51.73, l: 2.3133, c: 50.49 },
    elvnRepairs,
  );
  check('ELVN-shape corrupt low flagged, served value preserved',
    elvnLike?.l === 2.3133 && elvnRepairs.some((r) => r.includes(':l-flag@')));

  const structural = normalizeBar(
    { d: '2026-12-09', o: 100, h: 95, l: 105, c: 98 },
    [],
  );
  check('structural impossibles repaired', structural?.h === 100 && structural?.l === 98);

  // FAIL-loud proof: an implausible wick must be flagged, not silent.
  const silent = normalizeBar({ d: '2026-12-09', o: 64, h: 126.5, l: 63, c: 63.79 }, []);
  assert.ok(silent !== null && silent.h === 126.5, 'h mutated — flag-only contract broken');
  const flagSink: string[] = [];
  normalizeBar({ d: '2026-12-09', o: 64, h: 126.5, l: 63, c: 63.79 }, flagSink);
  assert.ok(flagSink.some((r) => r.includes(':h-flag@')), 'implausible h unflagged — FAIL-loud broken');
  console.log('  PASS implausible wicks always reach the repairs sink');
  pass++;
}

// ── Leg 2: prod census (ADC, read-only) ─────────────────────────────────
if (SKIP_LIVE) {
  console.log('\nleg 2 — skipped (SKIP_LIVE=true)');
} else {
  console.log('\nleg 2 — prod symbol-data wick census (read-only)');
  const { db } = await import('../../src/firebase-admin-init');

  const syms = (await db.collection('symbol-data').select().get()).docs.map((d) => d.id);
  console.log(`  scanning ${syms.length} symbols (daily/* all year shards + weekly/all + monthly/all)...`);

  const catastrophicDaily: string[] = [];
  const liveAnomalies: string[] = [];
  const catastrophicWeekly: string[] = [];
  const catastrophicMonthly: string[] = [];
  const elevated: string[] = [];
  const readErrors: string[] = [];
  let dupWeekly = 0;
  let scanned = 0;
  const CHUNK = 40;

  for (let i = 0; i < syms.length; i += CHUNK) {
    await Promise.all(syms.slice(i, i + CHUNK).map(async (sym) => {
      try {
        const root = db.collection('symbol-data').doc(sym);
        const [dSnap, wSnap, mSnap] = await Promise.all([
          root.collection('daily').get(),
          root.collection('weekly').doc('all').get(),
          root.collection('monthly').doc('all').get(),
        ]);
        const daily: StoredBar[] = dSnap.docs.flatMap((d) => d.data()?.bars ?? []);
        const weekly: StoredBar[] = wSnap.exists ? (wSnap.data()?.bars ?? []) : [];
        const monthly: StoredBar[] = mSnap.exists ? (mSnap.data()?.bars ?? []) : [];
        const wick = (b: StoredBar) => Math.max(upperWickPct(b), lowerWickPct(b));
        const fmt = (tf: string) => (b: StoredBar) =>
          `${tf} ${b.d} o=${b.o} h=${b.h} l=${b.l} c=${b.c} (+${wick(b).toFixed(0)}%)`;
        const badD = daily.filter((b) => {
          if (wick(b) <= CATASTROPHIC_WICK_PCT) return false;
          const key = `${sym}:${b.d}`;
          if (KNOWN_REAL_SPIKES.has(key)) return false;
          if (KNOWN_UPSTREAM_ANOMALIES.has(key)
            && (Date.now() - Date.parse(b.d)) / 86400000 <= HEAL_WINDOW_DAYS) {
            liveAnomalies.push(`${sym}: ${fmt('D')(b)}`);
            return false;
          }
          return true;
        });
        const badW = weekly.filter((b) => wick(b) > CATASTROPHIC_WICK_PCT);
        const badM = monthly.filter((b) => wick(b) > CATASTROPHIC_WICK_PCT);
        const mid = [...daily, ...weekly, ...monthly].filter((b) =>
          wick(b) > ELEVATED_WICK_PCT && wick(b) <= CATASTROPHIC_WICK_PCT);
        if (badD.length) catastrophicDaily.push(`${sym}: ${badD.map(fmt('D')).join('; ')}`);
        if (badW.length) catastrophicWeekly.push(`${sym}: ${badW.map(fmt('W')).join('; ')}`);
        if (badM.length) catastrophicMonthly.push(`${sym}: ${badM.map(fmt('M')).join('; ')}`);
        if (mid.length) elevated.push(`${sym}: ${mid.length} bar(s) 5–50% wick`);
        const keys = weekly.map((b) => isoWeekKey(b.d));
        for (let k = 1; k < keys.length; k++) {
          if (keys[k] === keys[k - 1]) { dupWeekly++; break; }
        }
      } catch { readErrors.push(sym); }
      scanned++;
    }));
    if (scanned % 200 < CHUNK) console.log(`  progress: ${scanned}/${syms.length}`);
  }

  console.log(`\n  catastrophic DAILY wicks (>50%): ${catastrophicDaily.length} symbol(s)`);
  for (const h of catastrophicDaily.slice(0, 20)) console.log(`    ${h}`);
  if (catastrophicDaily.length > 20) console.log(`    ... +${catastrophicDaily.length - 20} more`);
  console.log(`  live upstream anomalies tolerated (inside ${HEAL_WINDOW_DAYS}d heal window): ${liveAnomalies.length} bar(s)`);
  for (const h of liveAnomalies) console.log(`    ${h}`);
  console.log(`  catastrophic WEEKLY wicks (>50%, report-only — frequently legit): ${catastrophicWeekly.length} symbol(s)`);
  for (const h of catastrophicWeekly.slice(0, 10)) console.log(`    ${h}`);
  if (catastrophicWeekly.length > 10) console.log(`    ... +${catastrophicWeekly.length - 10} more`);
  console.log(`  catastrophic MONTHLY wicks (>50%, report-only): ${catastrophicMonthly.length} symbol(s)`);
  for (const h of catastrophicMonthly.slice(0, 10)) console.log(`    ${h}`);
  if (catastrophicMonthly.length > 10) console.log(`    ... +${catastrophicMonthly.length - 10} more`);
  console.log(`  elevated (5–50%, report-only): ${elevated.length} symbol(s)`);
  console.log(`  weekly docs with consecutive same-ISO-week bars (#1941 class): ${dupWeekly}`);
  console.log(`  per-symbol read errors: ${readErrors.length}`);
  for (const s of readErrors.slice(0, 10)) console.log(`    ${s}`);

  check('no catastrophic daily wicks in stored symbol-data', catastrophicDaily.length === 0,
    `${catastrophicDaily.length} symbol(s) — upstream corruption or residual damage`);
  check('every symbol-data doc readable — census is complete', readErrors.length === 0,
    `${readErrors.length} symbol(s) failed to read — census is partial`);
}

console.log(`\n${pass} PASS  ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
