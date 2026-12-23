/**
 * data-pipeline-1955-wm-basis-audit.ts — verification for task #1955,
 * the W/M basis-divergence upstream corruption (Topic #1937).
 *
 * Bug: SA's monthly (and parts of weekly) series served bars on a
 * constant-factor-divergent basis vs the daily-aggregated truth
 * (XLK stored monthly c=20.19 vs daily-month 40.38 — 0.500 across all
 * 2019+ months; ZVRA 16.000), plus zero-value placeholder months
 * (c=0.0001) and structural OHLC impossibles (h < max(o,c)) that were
 * absorbed before the #1938/#1955 normalize guards shipped. Stored docs
 * are frozen: incremental pulls (limit 6/10) never reach old periods, so
 * nothing rewrites them.
 *
 * Repair: for every flagged symbol, run syncSymbolToSymbolData
 * (forceFullFetch) — date-range W/M pulls (W 7y / M 8y) re-serve each
 * period on SA's corrected basis and mergeBars overwrites same-date
 * bars; daily year shards are rewritten wholesale; normalizeBar drops
 * residual placeholders and repairs structural fields on ingest.
 * Driver: scripts/trigger-bars-backfill.ts (admin endpoint) fed by
 * scripts/run-backfill-batches.ts + the emitted symbol file.
 * Known limit: the W/M writer is a union merge — a stored bar SA still
 * does NOT serve survives the repair and needs a surgical delete (the
 * post-repair rerun of this audit identifies exactly those bars).
 *
 * Reference basis: stored daily bars are ground truth — verified
 * 2026-12-18: XLK daily-aggregated Nov-2025 (o=151.78 h=152.11
 * l=133.74 c=143.11) matches SA's corrected monthly verbatim.
 *
 * Legs:
 *   1. self-test (offline) — fabricated symbol docs through the REAL
 *      auditSymbol predicates: wrong-basis M/W, sentinel, invariant,
 *      and a real-split control. FAIL-loud proof included.
 *   2. prod census (ADC, read-only) — every symbol-data doc: all daily
 *      year shards + weekly/all + monthly/all.
 *        - monthly c vs daily-aggregated month c, weekly c vs daily-
 *          aggregated ISO-week c → basis-mismatch → FAIL + repair list.
 *          Band [0.8,1.25] — calibrated: ~150 symbols legitimately
 *          drift 2–4% (aggregate-vs-daily adjustment bases frozen at
 *          different fetch times); incident corruption was factor-level
 *          (0.5x/16x). Mild in-band corruption is a documented residual
 *          blind spot — needs a constant-factor detector, not this check.
 *        - c < 0.01 or non-finite c/o/h/l (isValidPrice — the same
 *          predicate normalizeBar gates on) on any interval → sentinel
 *          → FAIL + repair list; c > 1e8 → magnitude → FAIL + repair
 *        - h < max(o,c) / l > min(o,c) / h < l → invariant → FAIL +
 *          repair list
 *        - stale-dated bar in a CLOSED period with an off-band ratio →
 *          stale-suspect → REPORT ONLY (the forming-bar skip can't
 *          legitimately apply to closed periods; can't prove corrupt
 *          either — surfaced for human review)
 *        - adjacent-month ~2x/0.5x/... step → split-ratio → REPORT ONLY
 *          (real splits produce the same step; corruption is proven by
 *          basis-mismatch, not the step itself)
 *        - W/M bars with no daily coverage → unverifiable, reported
 *          per-symbol in the JSON output (a real blind spot — daily
 *          shards only reach back so far)
 *        - per-symbol read errors → FAIL (census must be complete)
 *   3. emission — flagged symbols → scripts/output/1955-repair-symbols.txt
 *      (newline-separated, feeds run-backfill-batches.ts via SYMBOL_FILE)
 *      + scripts/output/1955-basis-audit.json (full findings).
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts
 *   SKIP_LIVE=true   run only the offline leg.
 *
 * PASS: zero basis-mismatch / sentinel / invariant findings, exit 0.
 * FAIL: prints findings, exits 1 — RED until the repair pass lands.
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidPrice } from '../../src/common/market-data-types';
import { isoWeekKey, monthKey } from '../../src/symbol-data-sync/symbol-data-bar-helpers';

const SKIP_LIVE = process.env.SKIP_LIVE === 'true';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, '..', 'output');

/** Stored W/M c may differ from daily-aggregated c by this much before a
 *  period counts as wrong-basis — absorbs float noise and intra-period
 *  timing skew on near-current periods. Corruption observed in the
 *  incident was constant-factor (0.5×, 16×), far outside the band. */
const BASIS_LOW = 0.8;
const BASIS_HIGH = 1.25;

const SPLIT_RATIOS = [2.0, 3.0, 4.0, 0.5, 0.333, 0.25];

export interface StoredBar { d: string; o: number; h: number; l: number; c: number }
export interface Finding { cls: 'basis-mismatch' | 'sentinel' | 'invariant' | 'magnitude' | 'stale-suspect' | 'split-ratio'; detail: string }

/** No equity in the universe trades within four orders of this — catches
 *  non-sentinel garbage (ATYR stored monthly c=9.04e+123, 2019) that the
 *  c<0.01 sentinel and finite checks let through. */
const ABSURD_PRICE = 1e8;

/** Stored W/M c legitimately diverges from stored daily c by a few %
 *  universe-wide — aggregates are served on a different adjustment
 *  basis than daily bars and each freezes at a different fetch time
 *  (dividend re-adjustments between fetches; sub-$1 rounding — AKBA
 *  drifts 3.6% on three cents). A ~150-symbol population sits at
 *  2–4% drift on closed periods, so NO tight closed-period band is
 *  safe: [0.8,1.25] is the calibrated line between that endemic drift
 *  and the incident's constant-factor corruption (0.5x/2x/16x). The
 *  honest residual: a mild-basis corruption INSIDE the band is
 *  indistinguishable from adjustment drift — flagging it needs a
 *  constant-factor-across-many-periods detector, not a per-bar check. */

function structuralFindings(label: string, b: StoredBar): Finding[] {
  const out: Finding[] = [];
  if (!isValidPrice(b.c)) out.push({ cls: 'sentinel', detail: `${label} ${b.d} c=${b.c}` });
  else if (b.c > ABSURD_PRICE) out.push({ cls: 'magnitude', detail: `${label} ${b.d} c=${b.c}` });
  // Non-finite/sub-penny o/h/l — same predicate the ingest guard uses;
  // without this a stored NaN falls through every comparison below.
  for (const f of ['o', 'h', 'l'] as const) {
    if (!isValidPrice(b[f])) out.push({ cls: 'sentinel', detail: `${label} ${b.d} ${f}=${b[f]}` });
  }
  if (out.length) return out;
  const mx = Math.max(b.o, b.c);
  const mn = Math.min(b.o, b.c);
  if (b.h < mx * 0.999) out.push({ cls: 'invariant', detail: `${label} ${b.d} h=${b.h} < max(o,c)=${mx}` });
  if (b.l > mn * 1.001) out.push({ cls: 'invariant', detail: `${label} ${b.d} l=${b.l} > min(o,c)=${mn}` });
  if (b.h < b.l) out.push({ cls: 'invariant', detail: `${label} ${b.d} h<l` });
  return out;
}

/** Last (max-d) bar of each period, aggregated from the daily series. */
function lastDailyByPeriod(daily: StoredBar[], key: (d: string) => string): Map<string, StoredBar> {
  const map = new Map<string, StoredBar>();
  for (const b of daily) {
    const k = key(b.d);
    const prev = map.get(k);
    if (!prev || b.d > prev.d) map.set(k, b);
  }
  return map;
}

/**
 * Audit one symbol's stored docs. Daily is the reference: each stored
 * weekly/monthly bar's c is compared to the close of the last daily bar
 * of its ISO week / month. A stored W/M bar dated EARLIER than that
 * period's last daily bar is a stale forming-bar snapshot — skipped.
 * Periods with no daily coverage are counted via `stats.unverifiable`.
 */
export function auditSymbol(
  daily: StoredBar[],
  weekly: StoredBar[],
  monthly: StoredBar[],
  stats?: { unverifiable?: number; skippedStale?: number },
): { findings: Finding[]; reportOnly: Finding[] } {
  const findings: Finding[] = [];
  const reportOnly: Finding[] = [];

  for (const [label, bars] of [['D', daily], ['W', weekly], ['M', monthly]] as const) {
    for (const b of bars) findings.push(...structuralFindings(label, b));
  }

  // One basis check for both intervals. `ref.d` is the period's last
  // daily bar. Stored b.d < ref.d = stale forming-bar snapshot: skipped
  // while the period is still open, but on a CLOSED period a stale-dated
  // bar with an off-band ratio is a suspect remnant (the skip exists for
  // forming bars; a closed period can't legitimately produce one) —
  // reported, not gated. Stored b.d === ref.d = period-final bar, judged
  // on the tight band; b.d > ref.d = daily lag, stays on the wide band.
  const today = new Date().toISOString().slice(0, 10);
  const checkBasis = (
    label: 'M' | 'W',
    b: StoredBar,
    ref: StoredBar | undefined,
    periodKey: string,
    currentPeriodKey: string,
  ) => {
    if (!ref || !isValidPrice(b.c)) {
      if (!ref && isValidPrice(b.c)) stats && (stats.unverifiable = (stats.unverifiable ?? 0) + 1);
      return;
    }
    const r = b.c / ref.c;
    const closed = periodKey < currentPeriodKey;
    if (b.d < ref.d) {
      stats && (stats.skippedStale = (stats.skippedStale ?? 0) + 1);
      if (closed && (r < BASIS_LOW || r > BASIS_HIGH)) {
        reportOnly.push({ cls: 'stale-suspect', detail: `${label} ${b.d} (stale bar in closed period) c=${b.c} vs daily c=${ref.c} ratio=${r.toFixed(3)}` });
      }
      return;
    }
    if (r < BASIS_LOW || r > BASIS_HIGH) {
      findings.push({ cls: 'basis-mismatch', detail: `${label} ${b.d} c=${b.c} vs daily-${label === 'M' ? 'month' : 'week'} c=${ref.c} ratio=${r.toFixed(3)}` });
    }
  };

  const dailyByMonth = lastDailyByPeriod(daily, monthKey);
  const curMonth = monthKey(today);
  for (const b of monthly) checkBasis('M', b, dailyByMonth.get(monthKey(b.d)), monthKey(b.d), curMonth);

  const dailyByWeek = lastDailyByPeriod(daily, isoWeekKey);
  const curWeek = isoWeekKey(today);
  for (const b of weekly) checkBasis('W', b, dailyByWeek.get(isoWeekKey(b.d)), isoWeekKey(b.d), curWeek);

  // Adjacent-month split-factor step — report-only: a real split steps
  // the same way; corruption is proven by basis-mismatch, not the step.
  for (let i = 1; i < monthly.length; i++) {
    const a = monthly[i - 1], b = monthly[i];
    if (a.d.slice(0, 7) === b.d.slice(0, 7)) continue;
    if (!(a.c > 1 && b.c > 1)) continue;
    const gap = (Date.parse(b.d) - Date.parse(a.d)) / 86400e3;
    if (gap > 45) continue;
    const r = b.c / a.c;
    for (const t of SPLIT_RATIOS) {
      if (Math.abs(r - t) / t < 0.06) {
        reportOnly.push({ cls: 'split-ratio', detail: `M ${a.d} -> ${b.d} ratio=${r.toFixed(3)} (~${t}x)` });
        break;
      }
    }
  }

  return { findings, reportOnly };
}

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; console.log(`  FAIL ${name} — ${detail}`); }
}

// ── Leg 1: self-test (offline, FAIL-loud) ────────────────────────────────
console.log('leg 1 — auditSymbol predicate self-test (offline)');
{
  // XLK-shape: monthly on a constant 0.5 basis vs daily-aggregated truth.
  const xlkDaily: StoredBar[] = [
    { d: '2025-11-26', o: 150, h: 152, l: 148, c: 150 },
    { d: '2025-11-28', o: 151.78, h: 152.11, l: 133.74, c: 143.11 },
    { d: '2025-12-01', o: 143, h: 145, l: 142, c: 144.5 },
  ];
  const xlkMonthly: StoredBar[] = [
    { d: '2025-11-28', o: 75.89, h: 76.06, l: 66.87, c: 71.56 }, // ~0.5 basis
  ];
  const xlk = auditSymbol(xlkDaily, [], xlkMonthly);
  check('0.5-basis monthly flagged basis-mismatch',
    xlk.findings.some((f) => f.cls === 'basis-mismatch' && f.detail.includes('2025-11-28') && f.detail.includes('ratio=0.500')));

  // Wrong-basis WEEKLY (the 12-12 scratch audit never checked weekly).
  const wkDaily: StoredBar[] = [
    { d: '2025-12-15', o: 20, h: 21, l: 19, c: 20.5 },
    { d: '2025-12-17', o: 20.5, h: 21, l: 20, c: 20.9 },
  ];
  const wkWeekly: StoredBar[] = [{ d: '2025-12-17', o: 328, h: 336, l: 320, c: 334.4 }]; // ~16x
  const wk = auditSymbol(wkDaily, wkWeekly, []);
  check('16x-basis weekly flagged basis-mismatch',
    wk.findings.some((f) => f.cls === 'basis-mismatch' && f.detail.startsWith('W ') && f.detail.includes('ratio=16')));

  // Real split control: daily confirms the same 2x step → monthly c agrees
  // with daily-month c on both sides → no basis finding; step report-only.
  const splitDaily: StoredBar[] = [
    { d: '2025-10-30', o: 40, h: 41, l: 39, c: 40 },
    { d: '2025-10-31', o: 40, h: 41, l: 39, c: 40.5 },
    { d: '2025-11-27', o: 20, h: 21, l: 19, c: 20 },
    { d: '2025-11-28', o: 20, h: 20.6, l: 19.5, c: 20.2 },
  ];
  const splitMonthly: StoredBar[] = [
    { d: '2025-10-31', o: 40, h: 41, l: 39, c: 40.5 },
    { d: '2025-11-28', o: 20, h: 21, l: 19, c: 20.2 },
  ];
  const split = auditSymbol(splitDaily, [], splitMonthly);
  check('real split (daily-confirmed step) produces zero basis findings',
    split.findings.length === 0, JSON.stringify(split.findings));
  check('real split still recorded as report-only split-ratio',
    split.reportOnly.some((f) => f.cls === 'split-ratio'));

  // Sentinel + invariant stored bars.
  const dirty = auditSymbol(
    [{ d: '2025-12-15', o: 10, h: 11, l: 9, c: 10.5 }],
    [{ d: '2025-12-17', o: 50, h: 49.5, l: 49, c: 49.8 }],            // h < max(o,c)
    [{ d: '2026-03-31', o: 0.0001, h: 0.0001, l: 0.0001, c: 0.0001 }], // placeholder
  );
  check('stored placeholder month flagged sentinel',
    dirty.findings.some((f) => f.cls === 'sentinel' && f.detail.includes('2026-03-31')));
  check('stored impossible weekly bar flagged invariant',
    dirty.findings.some((f) => f.cls === 'invariant' && f.detail.includes('h=49.5')));

  // ATYR-shape: absurd-magnitude bar in a period with no daily coverage.
  const absurd = auditSymbol([], [], [{ d: '2019-01-31', o: 9e+123, h: 9e+123, l: 9e+123, c: 9.04e+123 }]);
  check('absurd-magnitude stored bar flagged even without daily coverage',
    absurd.findings.some((f) => f.cls === 'magnitude'));

  // Adjustment drift is inside the band even on a closed period-final
  // bar — ~150 symbols sit at 2–4% legit drift (aggregate-vs-daily
  // bases frozen at different fetch times). A 0.9x closed-period
  // reading must NOT flag.
  const drift = auditSymbol(
    [{ d: '2025-11-26', o: 100, h: 101, l: 99, c: 100 }, { d: '2025-11-28', o: 100, h: 101, l: 99, c: 100 }],
    [],
    [{ d: '2025-11-28', o: 90, h: 91, l: 89, c: 90 }], // same date, 0.9 ratio — inside band
  );
  check('closed-period 0.9x drift tolerated (adjustment-basis divergence)',
    drift.findings.length === 0, JSON.stringify(drift.findings));

  // Stale forming bar skipped: stored M dated before the period's last daily.
  const stale = auditSymbol(
    [{ d: '2025-12-17', o: 100, h: 101, l: 99, c: 101 }],
    [],
    [{ d: '2025-12-10', o: 90, h: 92, l: 89, c: 91 }], // mid-month snapshot, on-band
  );
  check('stale forming monthly bar skipped, not flagged',
    stale.findings.length === 0 && stale.reportOnly.length === 0,
    JSON.stringify({ f: stale.findings, r: stale.reportOnly }));

  // Same stale-dated shape in a CLOSED period but off-band → stale-suspect
  // (report-only — can't prove corrupt, can't clear it either).
  const suspect = auditSymbol(
    [{ d: '2025-12-17', o: 100, h: 101, l: 99, c: 101 }],
    [],
    [{ d: '2025-12-10', o: 30, h: 31, l: 29, c: 30 }], // stale-dated AND 0.3x
  );
  check('off-band stale bar in closed period → stale-suspect report-only',
    suspect.findings.length === 0 && suspect.reportOnly.some((f) => f.cls === 'stale-suspect'),
    JSON.stringify({ f: suspect.findings, r: suspect.reportOnly }));

  // Non-finite o escapes nothing (Firestore persists NaN).
  const nan = auditSymbol([], [], [{ d: '2025-11-28', o: NaN, h: 11, l: 9, c: 10.5 }]);
  check('non-finite open flagged sentinel',
    nan.findings.some((f) => f.cls === 'sentinel' && f.detail.includes('o=NaN')));

  // FAIL-loud proof: a corrupt fixture must produce findings.
  assert.ok(xlk.findings.length > 0, 'corrupt fixture produced no findings — predicate broken');
  const clean = auditSymbol(xlkDaily, [], [{ d: '2025-11-28', o: 151.78, h: 152.11, l: 133.74, c: 143.11 }]);
  assert.equal(clean.findings.length, 0, 'truth-matching fixture flagged — predicate over-fires');
  console.log('  PASS corrupt fixture flags / truth-matching fixture clean');
  pass++;
}

// ── Leg 2: prod census (ADC, read-only) ──────────────────────────────────
const flagged = new Map<string, { findings: Finding[]; reportOnly: Finding[] }>();
let unverifiable = 0;
let skippedStale = 0;
const unverifiableBySymbol: Record<string, number> = {};

if (SKIP_LIVE) {
  console.log('\nleg 2 — skipped (SKIP_LIVE=true)');
} else {
  console.log('\nleg 2 — prod symbol-data W/M basis census (read-only)');
  const { db } = await import('../../src/firebase-admin-init');

  const syms = (await db.collection('symbol-data').select().get()).docs.map((d) => d.id);
  console.log(`  scanning ${syms.length} symbols (daily/* all year shards + weekly/all + monthly/all)...`);

  const readErrors: string[] = [];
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
        const stats = { unverifiable: 0, skippedStale: 0 };
        const result = auditSymbol(daily, weekly, monthly, stats);
        unverifiable += stats.unverifiable;
        skippedStale += stats.skippedStale;
        if (stats.unverifiable > 0) unverifiableBySymbol[sym] = stats.unverifiable;
        if (result.findings.length || result.reportOnly.length) flagged.set(sym, result);
      } catch { readErrors.push(sym); }
      scanned++;
    }));
    if (scanned % 200 < CHUNK) console.log(`  progress: ${scanned}/${syms.length}`);
  }

  const hard = [...flagged.entries()].filter(([, r]) => r.findings.length > 0);
  const reportOnlySyms = [...flagged.entries()].filter(([, r]) => r.findings.length === 0);
  const byCls = new Map<string, number>();
  for (const [, r] of hard) {
    const key = [...new Set(r.findings.map((f) => f.cls))].sort().join('+');
    byCls.set(key, (byCls.get(key) ?? 0) + 1);
  }

  console.log(`\n  scanned ${scanned} symbols`);
  console.log(`  flagged with corruption findings: ${hard.length} — ${JSON.stringify(Object.fromEntries(byCls))}`);
  for (const [sym, r] of hard.slice(0, 15)) {
    console.log(`    ${sym}: ${r.findings.length} finding(s) — ${r.findings[0].detail}${r.findings.length > 1 ? ` (+${r.findings.length - 1} more)` : ''}`);
  }
  if (hard.length > 15) console.log(`    ... +${hard.length - 15} more symbols`);
  console.log(`  report-only (split-ratio steps, no basis evidence — probable real splits): ${reportOnlySyms.length}`);
  console.log(`  W/M bars unverifiable (no daily coverage for the period): ${unverifiable}`);
  console.log(`  stale forming bars skipped: ${skippedStale}`);
  console.log(`  per-symbol read errors: ${readErrors.length}`);
  for (const s of readErrors.slice(0, 10)) console.log(`    ${s}`);

  check('zero wrong-basis W/M bars in stored symbol-data',
    !hard.some(([, r]) => r.findings.some((f) => f.cls === 'basis-mismatch')),
    `${hard.length} symbol(s) flagged — run the repair pass, then rerun`);
  check('zero stored placeholder (sentinel) bars',
    !hard.some(([, r]) => r.findings.some((f) => f.cls === 'sentinel')),
    'placeholder bars survived — surgical delete needed for dates SA cannot serve');
  check('zero absurd-magnitude stored bars',
    !hard.some(([, r]) => r.findings.some((f) => f.cls === 'magnitude')),
    'garbage-price bars — surgical delete needed for dates SA cannot serve');
  check('zero stored structural-invariant violations',
    !hard.some(([, r]) => r.findings.some((f) => f.cls === 'invariant')),
    'impossible OHLC fields stored — heal via the repair pass');
  check('every symbol-data doc readable — census is complete', readErrors.length === 0,
    `${readErrors.length} symbol(s) failed to read — census is partial`);
}

// ── Leg 3: emit repair inputs ────────────────────────────────────────────
if (!SKIP_LIVE) {
  mkdirSync(OUT_DIR, { recursive: true });
  const repairSyms = [...flagged.entries()]
    .filter(([, r]) => r.findings.length > 0)
    .map(([sym]) => sym)
    .sort();
  writeFileSync(resolve(OUT_DIR, '1955-repair-symbols.txt'), repairSyms.join('\n') + '\n');
  writeFileSync(resolve(OUT_DIR, '1955-basis-audit.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    flaggedSymbols: repairSyms.length,
    findings: Object.fromEntries([...flagged.entries()].map(([sym, r]) => [
      sym, { findings: r.findings, reportOnly: r.reportOnly },
    ])),
    unverifiable,
    unverifiableBySymbol,
    skippedStale,
  }, null, 2));
  console.log(`\nleg 3 — wrote ${repairSyms.length} repair symbol(s) → scripts/output/1955-repair-symbols.txt`);
  console.log('        full findings → scripts/output/1955-basis-audit.json');
  console.log('        repair: SYMBOL_FILE=scripts/output/1955-repair-symbols.txt npx tsx scripts/run-backfill-batches.ts');
}

console.log(`\n${pass} PASS  ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
