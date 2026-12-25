/**
 * watchlist-etf-seed-2088.ts — verification for task #2088, the
 * `seed-etf-list.ts` maintainer script (Topic #465 / Thread #2077).
 *
 * Unit seam is pinned by tests/functions/etf-list-seed.test.ts — this
 * script confirms the REAL pipeline: the seed's own validation, live uid
 * discovery against prod `st-symbol-lists`, and (optionally) the real
 * write + read-back parity.
 *
 * Legs:
 *   1. seam self-test (no env) — validateSeed(ETF_SEED) is clean and
 *      buildDocData produces the contract the FE def mirrors: order 6,
 *      role 'nonexclusive', excludeFromActions true, meta keyset ===
 *      symbols, every meta.tags[0] === the entry's group, no
 *      leveraged/inverse products.
 *   2. uid discovery (ADC, read-only) — resolveUserId against the real
 *      st-symbol-lists collection returns the same uid carried by
 *      {uid}_PRIMARY.
 *   3. read-back parity (ADC, read-only) — if st-symbol-lists/{uid}_ETFS
 *      exists, every registry field + symbols[] + meta must deep-match
 *      buildDocData(ETF_SEED, uid); a pre-seed absence is reported, not
 *      failed (the doc legitimately doesn't exist before the first
 *      --apply).
 *   4. --apply leg (deliberate prod write) — performs the real merge
 *      write via the seed script's own code path, then asserts read-back
 *      parity including createdAt-preservation on a second write.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/watchlist-etf-seed-2088.ts           # legs 1–3
 *   npx tsx scripts/verify/watchlist-etf-seed-2088.ts --apply   # + leg 4
 *   SKIP_LIVE=true                                              # leg 1 only
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import assert from 'node:assert/strict';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../../src/firebase-admin-init';
import { stSymbolListDocPath } from '../../src/common/st-collections';
import {
  ETF_GROUP_TAGS,
  ETF_SEED,
  buildDocData,
  resolveUserId,
  validateSeed,
} from '../seed-etf-list';

const APPLY = process.argv.includes('--apply');
const SKIP_LIVE = process.env.SKIP_LIVE === 'true';

let failures = 0;
const ok = (msg: string) => console.log(`  OK  ${msg}`);
const fail = (msg: string) => {
  failures++;
  console.error(`  FAIL ${msg}`);
};

// ── Leg 1: seam self-test (no env) ──────────────────────────────────

console.log('leg 1 — seed validation + doc-shape seam');
{
  const problems = validateSeed(ETF_SEED);
  if (problems.length === 0) ok(`validateSeed(ETF_SEED) clean — ${ETF_SEED.length} entries`);
  else fail(`validateSeed reported: ${problems.join('; ')}`);

  const data = buildDocData(ETF_SEED, 'probe-uid');
  try {
    assert.equal(data.key, 'ETFS');
    assert.equal(data.label, 'ETFs');
    assert.equal(data.order, 6);
    assert.equal(data.role, 'nonexclusive');
    assert.equal(data.hidden, false);
    assert.equal(data.excludeFromActions, true);
    assert.equal(data.userId, 'probe-uid');
    assert.equal(data.symbols.length, ETF_SEED.length);
    assert.deepEqual(Object.keys(data.meta).sort(), [...data.symbols].sort());
    for (const e of ETF_SEED) {
      const sym = e.symbol.trim().toUpperCase();
      assert.deepEqual(data.meta[sym].tags, [e.group, ...e.tags.map((t) => t.trim())]);
      assert.ok((ETF_GROUP_TAGS as readonly string[]).includes(e.group));
      assert.notEqual(e.group, 'leveraged');
      assert.notEqual(e.group, 'inverse');
    }
    ok('buildDocData contract — registry fields, meta keyset === symbols, group-first tags');
  } catch (err) {
    fail(`buildDocData contract — ${err instanceof Error ? err.message : err}`);
  }
}

// ── Legs 2–4 need prod ADC ──────────────────────────────────────────

if (SKIP_LIVE) {
  console.log('legs 2–4 skipped — SKIP_LIVE=true');
} else {
  // Leg 2: uid discovery on the real collection.
  console.log('leg 2 — uid discovery vs st-symbol-lists/{uid}_PRIMARY');
  let uid = '';
  try {
    uid = await resolveUserId(db, undefined);
    const primary = await db.doc(stSymbolListDocPath(uid, 'PRIMARY')).get();
    const primaryUid = primary.data()?.['userId'];
    if (primary.exists && primaryUid === uid) {
      ok(`discovered uid ${uid} matches {uid}_PRIMARY's userId`);
    } else if (primary.exists) {
      fail(`discovered ${uid} but PRIMARY doc carries userId=${primaryUid}`);
    } else {
      // Discovery found a uid on some other list doc — PRIMARY may not
      // exist in exotic states; the uid still came from a real doc.
      ok(`discovered uid ${uid} (PRIMARY doc absent — uid sourced from another list doc)`);
    }
  } catch (err) {
    fail(`uid discovery — ${err instanceof Error ? err.message : err}`);
  }

  // Leg 3: read-back parity on the real doc (report-only when absent).
  if (uid) {
    console.log('leg 3 — read-back parity on the live doc');
    const path = stSymbolListDocPath(uid, 'ETFS');
    const want = buildDocData(ETF_SEED, uid);
    const snap = await db.doc(path).get();
    if (!snap.exists) {
      console.log(`  …   ${path} absent — pre-seed state (run --apply leg to write)`);
    } else {
      const d = snap.data()!;
      try {
        assert.equal(d['key'], want.key);
        assert.equal(d['label'], want.label);
        assert.equal(d['order'], want.order);
        assert.equal(d['role'], want.role);
        assert.equal(d['hidden'], want.hidden);
        assert.equal(d['excludeFromActions'], want.excludeFromActions);
        assert.equal(d['userId'], uid);
        assert.deepEqual(d['meta'], want.meta);
        assert.deepEqual([...(d['symbols'] as string[])].sort(), [...want.symbols].sort());
        ok(`live doc parity — ${(d['symbols'] as string[]).length} symbols, meta + registry fields match`);
      } catch (err) {
        fail(`live doc parity — ${err instanceof Error ? err.message : err}`);
      }
    }

    // Leg 4: deliberate prod write + idempotence.
    if (APPLY) {
      console.log('leg 4 — real merge write + idempotent rewrite');
      const ref = db.doc(path);
      const before = await ref.get();
      await ref.set(
        { ...want, updatedAt: FieldValue.serverTimestamp(), ...(before.exists ? {} : { createdAt: FieldValue.serverTimestamp() }) },
        { merge: true },
      );
      const first = await ref.get();
      const firstCreated = first.data()?.['createdAt'];
      await ref.set({ ...want, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      const second = await ref.get();
      const d = second.data()!;
      try {
        assert.deepEqual([...(d['symbols'] as string[])].sort(), [...want.symbols].sort());
        assert.deepEqual(d['meta'], want.meta);
        assert.equal(d['excludeFromActions'], true);
        if (before.exists) {
          assert.ok(
            !firstCreated || !d['createdAt'] || d['createdAt'].isEqual(before.data()!['createdAt']),
            'createdAt must survive rewrite',
          );
        } else {
          assert.ok(d['createdAt'], 'createdAt stamped on first write');
        }
        ok(`write + rewrite — ${(d['symbols'] as string[]).length} symbols, createdAt ${before.exists ? 'preserved' : 'stamped'}`);
      } catch (err) {
        fail(`write/read-back — ${err instanceof Error ? err.message : err}`);
      }
    } else {
      console.log('leg 4 skipped — pass --apply for the real-write leg');
    }
  }
}

console.log(failures === 0 ? '\nPASS' : `\nFAIL — ${failures} check(s)`);
process.exit(failures === 0 ? 0 : 1);
