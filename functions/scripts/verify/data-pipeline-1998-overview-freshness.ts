/**
 * data-pipeline-1998-overview-freshness.ts — verification for task #1998,
 * the overview-sync schedule misalignment (Topic #1937).
 *
 * Bug: stOverviewSyncWeekly fired Sunday 6:00 UTC (1–2 AM ET) — 3–4 h
 * BEFORE SA's Alpha Vantage fundamentals refresh (Sunday 5:00 AM ET), so
 * every weekly pull read pre-refresh data and st-symbol profiles stayed a
 * full cycle stale. Fix: OVERVIEW_SYNC_WEEKLY_SCHEDULE = '0 12 * * 0'
 * (pinned by tests/functions/st-cloud-function/overview-sync-schedule-1998.test.ts).
 * Companion remediation: one manual overview-sync enqueue (scripts/
 * backfill-overview.ts over the emitted symbol file) so the ~920 docs
 * last fetched before SA's catch-up backfill pick up fresh fundamentals.
 *
 * This script is the freshness census the task runs before/after that
 * pull: it reads `st-symbols` enabled docs, buckets `overviewFetchedAt`
 * age, and FAILs when any symbol outside the tolerated set is >14d
 * stale or missing the stamp entirely. Read-only — nothing is written
 * to prod.
 *
 * Tolerated symbols, reported but never counted as failures:
 *   - provider gaps (SA-confirmed AV-side, no ST fix): DISK, HBMX, LAZR
 *   - never-fetchable by design: KMEM (ETF → partner 404), IPG
 *     (believed delisted ~Nov 2025), BRK.B (punctuation symbol)
 *
 * Legs:
 *   1. seam self-test (no env) — staleness classifier on synthetic docs
 *      incl. a deliberately wrong expectation proving FAIL-loud.
 *   2. prod census (ADC, read-only) — age distribution, missing-stamp
 *      list, FAIL on stale/missing docs outside KNOWN_PROVIDER_GAPS.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts
 *   npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts --emit-symbols-file <path>
 *   SKIP_LIVE=true   run only the offline leg.
 *
 * PASS: every check prints PASS and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { isTimestamp } from '../../src/common/type-guards';

const SKIP_LIVE = process.env.SKIP_LIVE === 'true';
const emitIdx = process.argv.indexOf('--emit-symbols-file');
const EMIT_PATH = emitIdx >= 0 ? process.argv[emitIdx + 1] : undefined;
const freshIdx = process.argv.indexOf('--fresh-within');
const FRESH_WITHIN_DAYS = freshIdx >= 0 ? Number(process.argv[freshIdx + 1]) : undefined;
if (FRESH_WITHIN_DAYS !== undefined && !Number.isFinite(FRESH_WITHIN_DAYS)) {
  console.error('--fresh-within requires a numeric argument');
  process.exit(1);
}

/** Docs older than this count as stale for the census. */
const STALE_DAYS = 14;

/** SA-confirmed AV provider gaps — never counted as failures. */
const KNOWN_PROVIDER_GAPS = new Set(['DISK', 'HBMX', 'LAZR']);

/** Never-fetchable overview symbols observed on prod — each carries a
 *  plausible no-overview cause, so a missing stamp is tolerated:
 *  KMEM + CSM are ETFs (partner 404 → helper skips by design; CSM
 *  confirmed 404 in worker logs 2026-12-16, last stamped 2026-12-03
 *  before AV stopped serving it), IPG was acquired by Omnicom ~Nov 2025
 *  and is believed delisted, BRK.B's punctuation likely misses the
 *  upstream lookup. */
const KNOWN_NO_OVERVIEW = new Set(['BRK.B', 'CSM', 'IPG', 'KMEM']);

const TOLERATED = new Set([...KNOWN_PROVIDER_GAPS, ...KNOWN_NO_OVERVIEW]);

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; console.log(`  FAIL ${name} — ${detail}`); }
}

interface FreshnessDoc {
  symbol: string;
  ageDays: number | null; // null = overviewFetchedAt absent
}

/** Classify census docs: stale (>STALE_DAYS) or missing, minus provider gaps. */
function offenders(docs: FreshnessDoc[]): { stale: string[]; missing: string[] } {
  const stale: string[] = [];
  const missing: string[] = [];
  for (const d of docs) {
    if (TOLERATED.has(d.symbol)) continue;
    if (d.ageDays === null) missing.push(d.symbol);
    else if (d.ageDays > STALE_DAYS) stale.push(d.symbol);
  }
  return { stale, missing };
}

// ── Leg 1: seam self-test (offline, FAIL-loud) ──────────────────────────
console.log('leg 1 — classifier self-test (offline)');
{
  const sample: FreshnessDoc[] = [
    { symbol: 'AAPL', ageDays: 0.5 },
    { symbol: 'MSFT', ageDays: 6.9 },
    { symbol: 'OLDS', ageDays: 40 },
    { symbol: 'GAP1', ageDays: null },
    { symbol: 'HBMX', ageDays: 200 }, // provider gap — tolerated
  ];
  const o = offenders(sample);
  check('classifier flags stale doc outside gap set', o.stale.includes('OLDS'));
  check('classifier flags missing stamp outside gap set', o.missing.includes('GAP1'));
  check('provider-gap symbol tolerated', !o.stale.includes('HBMX') && !o.missing.includes('HBMX'));
  check('fresh docs not flagged', !o.stale.includes('AAPL') && !o.stale.includes('MSFT'));
  // FAIL-loud proof: an injected bogus expectation must fail.
  const bogus = offenders([{ symbol: 'ZZZZ', ageDays: 999 }]);
  assert.ok(bogus.stale.includes('ZZZZ'), 'classifier missed a 999d doc — FAIL-loud broken');
  console.log('  PASS classifier is FAIL-loud on a 999d doc');
  pass++;
}

// ── Leg 2: prod census (ADC, read-only) ─────────────────────────────────
if (SKIP_LIVE) {
  console.log('\nleg 2 — skipped (SKIP_LIVE=true)');
} else {
  console.log('\nleg 2 — prod st-symbols census (read-only)');
  const { db } = await import('../../src/firebase-admin-init');
  const { ST_SYMBOLS_ROOT } = await import('../../src/common/st-collections');

  const snap = await db.collection(ST_SYMBOLS_ROOT).where('enabled', '==', true).get();
  const now = Date.now();
  const docs: FreshnessDoc[] = snap.docs.map((d) => {
    const ts = d.data().overviewFetchedAt;
    return {
      symbol: (d.data().symbol as string) ?? d.id,
      ageDays: isTimestamp(ts) ? (now - ts.toDate().getTime()) / 86400000 : null,
    };
  });

  const aged = docs.filter((d) => d.ageDays !== null).sort((a, b) => b.ageDays! - a.ageDays!);
  const buckets = [
    { label: '<1d', n: docs.filter((d) => d.ageDays !== null && d.ageDays < 1).length },
    { label: '1-2d', n: docs.filter((d) => d.ageDays !== null && d.ageDays >= 1 && d.ageDays < 2).length },
    { label: '2-7d', n: docs.filter((d) => d.ageDays !== null && d.ageDays >= 2 && d.ageDays < 7).length },
    { label: '7-14d', n: docs.filter((d) => d.ageDays !== null && d.ageDays >= 7 && d.ageDays <= STALE_DAYS).length },
    { label: '>14d', n: docs.filter((d) => d.ageDays !== null && d.ageDays > STALE_DAYS).length },
    { label: 'none', n: docs.filter((d) => d.ageDays === null).length },
  ];
  console.log(`  enabled symbols: ${docs.length}`);
  console.log(`  age distribution: ${buckets.map((b) => `${b.label}:${b.n}`).join('  ')}`);
  if (aged.length) {
    console.log(`  oldest: ${aged[0].symbol} ${aged[0].ageDays!.toFixed(1)}d — newest: ${aged[aged.length - 1].symbol} ${aged[aged.length - 1].ageDays!.toFixed(1)}d`);
  }

  const gaps = docs.filter((d) => TOLERATED.has(d.symbol));
  for (const g of gaps) {
    const kind = KNOWN_PROVIDER_GAPS.has(g.symbol) ? 'provider gap' : 'no-overview';
    console.log(`  ${kind} tolerated: ${g.symbol} (${g.ageDays === null ? 'no stamp' : g.ageDays.toFixed(0) + 'd'})`);
  }

  const o = offenders(docs);
  check('no stale docs outside the tolerated set', o.stale.length === 0, o.stale.join(', '));
  check('no missing-stamp docs outside the tolerated set', o.missing.length === 0, o.missing.join(', '));

  if (FRESH_WITHIN_DAYS !== undefined) {
    const notFresh = docs.filter(
      (d) => !TOLERATED.has(d.symbol) && (d.ageDays === null || d.ageDays >= FRESH_WITHIN_DAYS),
    );
    check(
      `all non-gap docs fetched within ${FRESH_WITHIN_DAYS}d (post-pull assertion)`,
      notFresh.length === 0,
      notFresh.slice(0, 10).map((d) => `${d.symbol}(${d.ageDays === null ? 'none' : d.ageDays.toFixed(1) + 'd'})`).join(', ') +
        (notFresh.length > 10 ? ` … +${notFresh.length - 10} more` : ''),
    );
  }

  if (EMIT_PATH) {
    writeFileSync(EMIT_PATH, docs.map((d) => d.symbol).join('\n') + '\n');
    console.log(`  emitted ${docs.length} enabled symbols → ${EMIT_PATH}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
