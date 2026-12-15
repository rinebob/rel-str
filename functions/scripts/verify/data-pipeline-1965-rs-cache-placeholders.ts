/**
 * data-pipeline-1965-rs-cache-placeholders.ts — verification for task #1965,
 * the rs-symbol-cache / pairs zero-value guard (Topic #1937, follow-up to
 * #1955).
 *
 * Bug: the rs-symbol-cache ingest surface stored raw SA PartnerBar[] with
 * only `> 0` positivity checks, so 0.0001-class placeholder bars (SA's
 * "no data" marker) passed through into `rs-symbol-cache/{marketDate}/
 * symbols/{symbol}` docs and fed RS/pairs percent-change math (~-99.99%
 * phantom rows). Fix: `MIN_VALID_PRICE`/`isValidPrice` shared constant,
 * unpriceable bars dropped at `fetchDailyBarsRange` (the choke point),
 * `rs-bars.ts` helpers skip sub-penny bars in prev-close scans and per-day
 * pct maps, same rescue semantics as normalizeBar — a real `ac` or `ip`
 * keeps the bar.
 *
 * Unit seams are pinned by tests/functions/rs-cache-zero-value-guard-1965.test.ts
 * — this script confirms the guard against REAL prod cache docs: it reads
 * `rs-symbol-cache/{marketDate}/symbols/{symbol}` docs and replays the new
 * drop semantics in memory, FAILing if any placeholder bar would survive.
 * Read-only — nothing is written to prod. Any pre-existing placeholder bars
 * found are reported (audit count) for a purge decision; new writes are
 * already guarded.
 *
 * Legs:
 *   1. seam self-test (no env) — isValidPrice/effectiveClose/
 *      findPrevTradingClose/pctByDay on synthetic bars incl. a deliberately
 *      wrong expectation proving FAIL-loud.
 *   2. prod audit + replay (ADC, read-only) — count placeholder bars across
 *      rs-symbol-cache docs, replay the drop on every stored doc, FAIL if a
 *      placeholder survives the replay.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/data-pipeline-1965-rs-cache-placeholders.ts [--all] [--dates N]
 *     default: the 5 most recent marketDate docs, full symbols scan
 *     --all: every marketDate doc (slow — hundreds of date docs)
 *     --dates N: scan the N most recent marketDate docs
 *     needs ADC for leg 2 (prod Firestore reads only).
 *   SKIP_LIVE=true   run only the no-env seam leg.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import assert from 'node:assert/strict';
import { db } from '../../src/firebase-admin-init';
import { isValidPrice, MIN_VALID_PRICE } from '../../src/common/market-data-types';
import {
  effectiveClose,
  findPrevTradingClose,
  pctByDay,
} from '../../src/webhooks/rs-bars';
import type { PartnerBar } from '../../src/webhooks/symbol-fetch';

const SKIP_LIVE = process.env.SKIP_LIVE === 'true';
const ALL = process.argv.includes('--all');
const datesIdx = process.argv.indexOf('--dates');
const DATES_N = datesIdx >= 0 ? Number(process.argv[datesIdx + 1]) : 5;

const INTERVAL_FIELDS = ['dailyBars', 'weeklyBars', 'monthlyBars'] as const;

function leg1() {
  console.log('--- leg 1: seam self-test (rs-bars helpers) ---');

  assert.equal(MIN_VALID_PRICE, 0.01);
  assert.equal(isValidPrice(0.0001), false);
  assert.equal(isValidPrice(0.01), true);
  console.log('  OK isValidPrice: 0.0001 rejected, 0.01 accepted');

  assert.equal(effectiveClose({ c: 0.0001, ac: 142.55 }), 142.55);
  assert.equal(effectiveClose({ ac: 0.0001, c: 142.55 }), 142.55);
  assert.ok(!isValidPrice(effectiveClose({ c: 0.0001 })));
  console.log('  OK effectiveClose: ac rescue + reverse-shadow rescue; bare placeholder is invalid');

  const bars: PartnerBar[] = [
    { d: '2026-01-05', ac: 100 },
    { d: '2026-01-06', c: 0.0001 },
    { d: '2026-01-07', ac: 110 },
  ];
  assert.equal(findPrevTradingClose(bars, 2), 100);
  console.log('  OK findPrevTradingClose: placeholder prev skipped → last real close');

  const m = pctByDay(bars);
  assert.ok(!m.has('2026-01-06'));
  assert.equal(m.get('2026-01-07'), 10);
  console.log('  OK pctByDay: placeholder day absent, next day vs last real close');

  // FAIL-loud proof: an intentionally wrong expectation throws.
  assert.throws(() => assert.equal(findPrevTradingClose(bars, 2), 101));
  console.log('  OK fail-loud: wrong expectation throws');
}

/** Replays the fetchDailyBarsRange drop predicate on a stored bar.
 *  Mirrors symbol-fetch.ts's `isValidPrice(effectiveClose(b)) || isValidPrice(b?.ip)`
 *  — keep in sync if the drop rule changes (#1965 review). */
function survivesDrop(b: PartnerBar): boolean {
  return isValidPrice(effectiveClose(b)) || isValidPrice(b?.ip);
}

async function leg2() {
  console.log('--- leg 2: prod rs-symbol-cache audit + replay (read-only) ---');
  const col = db.collection('rs-symbol-cache');
  const allDates = (await col.select().get()).docs.map((d) => d.id).sort();
  const dates = ALL ? allDates : allDates.slice(-DATES_N);
  console.log(`  scanning ${dates.length} marketDate docs${ALL ? ' (all)' : ` (latest ${DATES_N}; --all for full)`}...`);

  let docsScanned = 0;
  let barsScanned = 0;
  let placeholders = 0;
  const examples: string[] = [];
  const failures: string[] = [];

  for (const date of dates) {
    const symDocs = await col.doc(date).collection('symbols').get();
    for (const doc of symDocs.docs) {
      const data = doc.data() as { dailyBars?: PartnerBar[] | null; weeklyBars?: PartnerBar[] | null; monthlyBars?: PartnerBar[] | null };
      docsScanned++;
      for (const field of INTERVAL_FIELDS) {
        const bars = data[field];
        if (!Array.isArray(bars)) continue;
        for (const b of bars) {
          barsScanned++;
          const eff = effectiveClose(b);
          if (!isValidPrice(eff) && !isValidPrice(b?.ip)) {
            placeholders++;
            if (examples.length < 10) {
              examples.push(`${date}/${doc.id}/${field} d=${b?.d ?? '?'} c=${b?.c} ac=${b?.ac}`);
            }
          }
          if (isValidPrice(eff) && survivesDrop(b) === false) {
            failures.push(`${date}/${doc.id}/${field} d=${b?.d}: valid close dropped by replay`);
          }
          if (!isValidPrice(eff) && survivesDrop(b) === true) {
            failures.push(`${date}/${doc.id}/${field} d=${b?.d}: placeholder survives replay`);
          }
        }
      }
    }
  }

  console.log(`  ${docsScanned} cache docs, ${barsScanned} bars scanned — ${placeholders} placeholder bars found`);
  for (const ex of examples) console.log(`    e.g. ${ex}`);
  for (const f of failures.slice(0, 10)) console.log(`  FAIL ${f}`);
  assert.equal(failures.length, 0, `${failures.length} replay mismatches — see FAIL lines above`);
  console.log(`  OK replay: no placeholder bar survives the drop predicate`);
  if (placeholders > 0) {
    console.log(`  NOTE: ${placeholders} pre-existing placeholder bars live in rs-symbol-cache — new writes are guarded; a purge is a separate decision`);
  } else {
    console.log('  OK audit: zero pre-existing placeholder bars in scanned docs');
  }
}

async function main() {
  leg1();
  if (SKIP_LIVE) {
    console.log('SKIP_LIVE=true — skipping prod audit');
    return;
  }
  await leg2();
  console.log('\nPASS — data-pipeline-1965-rs-cache-placeholders');
}

main().catch((e) => {
  console.error('FAIL:', e?.message ?? e);
  process.exit(1);
});
