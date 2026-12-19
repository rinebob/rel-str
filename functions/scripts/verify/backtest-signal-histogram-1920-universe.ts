/**
 * backtest-signal-histogram-1920-universe.ts — verification for task
 * #1920, the histogram generator's universe/attr/dedupe helpers
 * (Topic #1900, Blueprint #1917, Thread #1901).
 *
 * The pure halves are pinned by
 * scripts/analysis/signal-histogram-universe.spec.ts — this script proves
 * the REAL read path against prod Firestore: `st-symbol-lists`
 * `{uid}_{KEY}` docs, the `st-config/optionsEnabledSymbols` singleton, and
 * `st-symbols/{sym}` attr docs all resolve into the artifact's attr table.
 *
 * Legs:
 *   1. live resolveUniverse — per-source counts non-zero, union consistent,
 *      lists[] tags valid + non-duplicated, marquee symbols present.
 *   2. live joinSymbolAttrs — real universe symbols get attr rows with
 *      lists[] carried; a planted fake symbol buckets all-UNCLASSIFIED;
 *      attr coverage reported (many ETFs legitimately lack marketCapTier).
 *   3. dedupeSignals — same-(sym,date,dir) collapse, cross-date/dir kept.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/backtest-signal-histogram-1920-universe.ts
 *     needs ADC (prod reads only — no writes, no ALLOW_PROD_WRITES).
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending check + detail, exits 1.
 */

import assert from 'node:assert/strict';
import { UNCLASSIFIED } from '@st/histogram-artifact';
import type { SignalHistogramRow } from '@st/histogram-artifact';
import { db } from '../../src/firebase-admin-init';
import {
  LIST_TAGS,
  dedupeSignals,
  joinSymbolAttrs,
  resolveUniverse,
} from '../analysis/signal-histogram-universe';

let failures = 0;
const ok = (name: string) => console.log(`  OK  ${name}`);
const fail = (name: string, detail: string) => {
  failures++;
  console.log(`  FAIL ${name}\n${detail}`);
};

async function main() {
  console.log('— leg 1: live resolveUniverse (st-symbol-lists + st-config) —');

  const u = await resolveUniverse(db);
  const { primary, secondary, optionsEnabled, union } = u.counts;
  console.log(`  counts: primary=${primary} secondary=${secondary} optionsEnabled=${optionsEnabled} union=${union}`);

  try {
    assert.ok(primary > 0, 'primary empty');
    assert.ok(secondary > 0, 'secondary empty');
    assert.ok(optionsEnabled > 0, 'optionsEnabled empty');
    assert.equal(union, u.symbolLists.size, 'union != map size');
    assert.ok(union >= Math.max(primary, secondary, optionsEnabled), 'union < a source');
    ok('source counts non-zero + union consistent');
  } catch (e) { fail('resolveUniverse counts', String(e)); }

  try {
    const valid = new Set<string>(LIST_TAGS);
    for (const [s, lists] of u.symbolLists) {
      assert.ok(lists.length >= 1, `${s}: no tags`);
      assert.equal(new Set(lists).size, lists.length, `${s}: dup tags ${lists}`);
      for (const l of lists) assert.ok(valid.has(l), `${s}: bad tag ${l}`);
    }
    const primaryTagged = [...u.symbolLists.values()].filter((l) => l.includes('PRIMARY')).length;
    assert.equal(primaryTagged, primary, `PRIMARY tag count ${primaryTagged} != primary ${primary}`);
    ok('lists[] tags valid, non-duplicated, internally consistent');
  } catch (e) { fail('lists[] invariants', String(e)); }

  try {
    for (const s of ['SPY', 'QQQ', 'AAPL']) {
      assert.ok(u.symbolLists.has(s), `${s} not in universe`);
    }
    ok('marquee symbols (SPY/QQQ/AAPL) resolved');
  } catch (e) { fail('marquee symbol presence', String(e)); }

  console.log('— leg 2: live joinSymbolAttrs (st-symbols) —');

  const slice = new Map([...u.symbolLists].slice(0, 25));
  for (const s of ['SPY', 'QQQ', 'AAPL']) {
    const lists = u.symbolLists.get(s);
    if (lists) slice.set(s, lists);
  }
  slice.set('ZZZ_NOT_A_SYMBOL_1920', ['PRIMARY']);
  const attrs = await joinSymbolAttrs(db, slice);

  try {
    assert.equal(Object.keys(attrs).length, slice.size, 'attr table size != universe slice');
    for (const [s, lists] of slice) {
      assert.deepEqual(attrs[s]?.lists, lists, `${s}: lists not carried`);
      assert.ok(typeof attrs[s]?.sector === 'string', `${s}: sector missing`);
    }
    ok('attr row per universe symbol, lists[] carried through');
  } catch (e) { fail('joinSymbolAttrs shape', String(e)); }

  try {
    assert.deepEqual(attrs.ZZZ_NOT_A_SYMBOL_1920, {
      sector: UNCLASSIFIED, industry: UNCLASSIFIED, marketCapTier: UNCLASSIFIED, lists: ['PRIMARY'],
    });
    ok('planted fake symbol → all-UNCLASSIFIED');
  } catch (e) { fail('missing-doc fallback', String(e)); }

  try {
    assert.notEqual(attrs.AAPL?.sector, UNCLASSIFIED, 'AAPL sector unclassified');
    assert.ok(attrs.AAPL?.sector, 'AAPL row absent');
    ok(`known symbol sanity — AAPL sector=${attrs.AAPL?.sector}`);
  } catch (e) { fail('known-symbol attrs', String(e)); }

  const populated = Object.values(attrs).filter((a) => a.marketCapTier !== UNCLASSIFIED).length;
  console.log(`  attr coverage in slice: marketCapTier populated ${populated}/${slice.size - 1} (ETFs legitimately unclassified)`);

  console.log('— leg 3: dedupeSignals (pure, real-contract rows) —');

  try {
    const rows: SignalHistogramRow[] = [
      { s: 'SPY', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'SPY', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },
      { s: 'SPY', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'SPY', d: '2026-08-17', dir: 'short', t: ['D_ST_TREND_RIDER_V2'] },
    ];
    const deduped = dedupeSignals(rows);
    assert.equal(deduped.length, 3);
    assert.deepEqual(deduped[0].t, ['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2'],
      'survivor carries the sorted type union');
    ok('same-(sym,date,dir) collapse w/ t-union; cross-date + cross-dir kept');
  } catch (e) { fail('dedupeSignals', String(e)); }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
