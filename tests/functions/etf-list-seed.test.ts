/**
 * Unit tests for the ETF-list seed maintainer script — task #2088
 * (Topic #465 / Thread #2077).
 *
 * Seams under test (pure, no Firestore):
 *   - validateSeed   — seed-array integrity guard
 *   - buildDocData   — the st-symbol-lists/{uid}_ETFS doc shape
 *   - resolveUserId  — --uid override vs st-symbol-lists discovery
 *
 * The script's `main()` and its Firebase init are not exercised here —
 * the live write path is covered by the dry-run/apply verify relay in
 * functions/scripts/verify/watchlist-etf-seed-2088.ts.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ETF_GROUP_TAGS,
  ETF_SEED,
  buildDocData,
  resolveUserId,
  validateSeed,
  type EtfSeedEntry,
} from '../../functions/scripts/seed-etf-list';

const entry = (symbol: string, group: string, tags: string[] = ['us']): EtfSeedEntry => ({
  symbol,
  group,
  tags,
});

// ── validateSeed ────────────────────────────────────────────────────

describe('validateSeed', () => {
  it('accepts the real production seed — the fixture is the data itself', () => {
    assert.deepEqual(validateSeed(ETF_SEED), []);
  });

  it('rejects an empty seed — guards a botched edit', () => {
    assert.ok(validateSeed([]).length > 0);
  });

  it('rejects an entry whose group is not a known group tag', () => {
    const problems = validateSeed([entry('SPY', 'bogus-group')]);
    assert.ok(problems.some((p) => p.includes('SPY') && p.includes('bogus-group')));
  });

  it('rejects an entry with no specific tag', () => {
    const problems = validateSeed([entry('SPY', 'broad-market', [])]);
    assert.ok(problems.some((p) => p.includes('SPY')));
  });

  it('flags duplicate and non-normalized symbols', () => {
    const problems = validateSeed([
      entry('SPY', 'broad-market'),
      entry(' spy ', 'broad-market'),
    ]);
    assert.ok(problems.some((p) => p.toLowerCase().includes('dup') || p.includes('SPY')));
  });

  it('the seed carries only plain ETFs — no leveraged or inverse products', () => {
    for (const e of ETF_SEED) {
      assert.notEqual(e.group, 'leveraged');
      assert.notEqual(e.group, 'inverse');
      assert.ok(!e.tags.includes('leveraged') && !e.tags.includes('inverse'), e.symbol);
    }
  });
});

// ── buildDocData ────────────────────────────────────────────────────

describe('buildDocData', () => {
  const data = buildDocData(ETF_SEED, 'uid-1');

  it('stamps the registry metadata the FE def will mirror', () => {
    assert.equal(data.key, 'ETFS');
    assert.equal(data.label, 'ETFs');
    assert.equal(data.order, 6);
    assert.equal(data.role, 'nonexclusive');
    assert.equal(data.hidden, false);
    assert.equal(data.excludeFromActions, true);
    assert.equal(data.userId, 'uid-1');
  });

  it('symbols[] is normalized — trimmed, uppercased, deduped', () => {
    const messy: EtfSeedEntry[] = [entry(' spy ', 'broad-market'), entry('SPY', 'broad-market')];
    assert.deepEqual(buildDocData(messy, 'u').symbols, ['SPY']);
  });

  it('meta tags = [group, ...specific] and every meta key is in symbols[]', () => {
    const symSet = new Set(data.symbols);
    for (const [sym, m] of Object.entries(data.meta)) {
      assert.ok(symSet.has(sym), `meta key ${sym} missing from symbols[]`);
      const seedEntry = ETF_SEED.find((e) => e.symbol.toUpperCase() === sym)!;
      assert.deepEqual(m.tags, [seedEntry.group, ...seedEntry.tags.map((t) => t.trim())]);
    }
    assert.equal(Object.keys(data.meta).length, data.symbols.length);
  });

  it('spot-checks — group-first tags land on the doc', () => {
    assert.deepEqual(data.meta['XME'].tags, ['industry', 'metals-mining']);
    assert.equal(data.meta['EWJ'].tags[0], 'country');
    assert.ok(data.symbols.includes('URA'));
  });
});

// ── resolveUserId ───────────────────────────────────────────────────

/** Minimal Firestore stand-in — resolveUserId only needs
 *  collection().where().get() returning {docs:[{data()}]}. */
const mockDb = (docs: Array<Record<string, unknown>>) => ({
  collection: () => ({
    where: () => ({
      limit: () => ({
        get: async () => ({ docs: docs.map((d) => ({ data: () => d })) }),
      }),
    }),
  }),
});

describe('resolveUserId', () => {
  it('prefers the --uid override and never touches Firestore', async () => {
    const db = mockDb([]); // empty — would throw if it were consulted
    assert.equal(await resolveUserId(db as never, 'explicit-uid'), 'explicit-uid');
  });

  it('falls back to the userId carried by an existing st-symbol-lists doc', async () => {
    const db = mockDb([{ userId: 'discovered-uid' }]);
    assert.equal(await resolveUserId(db as never, undefined), 'discovered-uid');
  });

  it('throws when neither a --uid nor a discoverable userId exists', async () => {
    await assert.rejects(() => resolveUserId(mockDb([]) as never, undefined), /userId/);
  });
});

// ── seed integrity invariants (beyond validateSeed) ─────────────────

describe('ETF_SEED', () => {
  it('carries ~90–120 curated ETFs', () => {
    assert.ok(ETF_SEED.length >= 80 && ETF_SEED.length <= 120, `got ${ETF_SEED.length}`);
  });

  it('every group used appears in the vocabulary', () => {
    for (const e of ETF_SEED) {
      assert.ok((ETF_GROUP_TAGS as readonly string[]).includes(e.group), `${e.symbol}: ${e.group}`);
    }
  });
});
