/**
 * @topic #1831 — Options-Enabled Symbols, Thread #1832 (task #1865)
 *
 * Diff-table spec for `computeWritePlan` + `parseModeArgs` — the pure seams
 * of `functions/scripts/options-enabled-sync.ts` (the single writer for both
 * options-enabled mirror artifacts):
 *
 *   - add: flag named ∩ existing (minus already-flagged), nextArray = flagged ∪ named∩existing
 *   - remove: clear named ∩ flagged, nextArray = flagged − named
 *   - from-sa: flag = SA∩existing − flagged, clear = flagged − SA, nextArray = SA∩existing
 *   - skippedNoDoc: named/SA symbols with no st-symbols doc
 *   - all outputs sorted/deduped/uppercase; idempotent inputs → empty diffs
 *
 * The batch commit is thin Firestore glue and is deliberately untested (TEST
 * doc: "tests the seam, not the emulator"); the real read path is exercised
 * by scripts/verify/options-enabled-sync-1865.ts via DRY_RUN.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeWritePlan,
  parseModeArgs,
  sourceForMode,
  type WritePlan,
} from '../../functions/scripts/options-enabled-sync';

const S = (arr: string[]) => new Set(arr);
const sorted = (p: WritePlan) => ({
  ...p,
  flag: [...p.flag],
  clear: [...p.clear],
  skippedNoDoc: [...p.skippedNoDoc],
  nextArray: [...p.nextArray],
});

describe('computeWritePlan — add mode', () => {
  it('flags named symbols that exist and are not yet flagged', () => {
    const plan = computeWritePlan(
      { kind: 'add', symbols: ['AAPL', 'MSFT'] },
      S(['AAPL', 'MSFT']),
      S([]),
    );
    assert.deepEqual(sorted(plan), {
      flag: ['AAPL', 'MSFT'],
      clear: [],
      skippedNoDoc: [],
      nextArray: ['AAPL', 'MSFT'],
    });
  });

  it('is idempotent — re-running on already-flagged docs produces an empty diff', () => {
    const plan = computeWritePlan(
      { kind: 'add', symbols: ['AAPL', 'MSFT'] },
      S(['AAPL', 'MSFT']),
      S(['AAPL', 'MSFT']),
    );
    assert.deepEqual(sorted(plan), {
      flag: [],
      clear: [],
      skippedNoDoc: [],
      nextArray: ['AAPL', 'MSFT'],
    });
  });

  it('skips symbols with no st-symbols doc and never stamps them', () => {
    const plan = computeWritePlan(
      { kind: 'add', symbols: ['GHOST'] },
      S(['AAPL']),
      S([]),
    );
    assert.deepEqual(sorted(plan), {
      flag: [],
      clear: [],
      skippedNoDoc: ['GHOST'],
      nextArray: [],
    });
  });

  it('mixed input — existing unflagged flags, ghost skips, flagged no-ops', () => {
    const plan = computeWritePlan(
      { kind: 'add', symbols: ['AAPL', 'GHOST', 'MSFT'] },
      S(['AAPL', 'MSFT']),
      S(['MSFT']),
    );
    assert.deepEqual(sorted(plan), {
      flag: ['AAPL'],
      clear: [],
      skippedNoDoc: ['GHOST'],
      nextArray: ['AAPL', 'MSFT'],
    });
  });

  it('normalizes case and dedupes before set math', () => {
    const plan = computeWritePlan(
      { kind: 'add', symbols: ['aapl', ' Aapl ', 'AAPL'] },
      S(['AAPL']),
      S([]),
    );
    assert.deepEqual(sorted(plan), {
      flag: ['AAPL'],
      clear: [],
      skippedNoDoc: [],
      nextArray: ['AAPL'],
    });
  });

  it('preserves existing flagged symbols not named in this run', () => {
    const plan = computeWritePlan(
      { kind: 'add', symbols: ['MSFT'] },
      S(['AAPL', 'MSFT']),
      S(['AAPL']),
    );
    assert.deepEqual(sorted(plan).nextArray, ['AAPL', 'MSFT']);
  });
});

describe('computeWritePlan — remove mode', () => {
  it('clears flagged symbols named for removal', () => {
    const plan = computeWritePlan(
      { kind: 'remove', symbols: ['TSLA'] },
      S(['TSLA']),
      S(['TSLA', 'AAPL']),
    );
    assert.deepEqual(sorted(plan), {
      flag: [],
      clear: ['TSLA'],
      skippedNoDoc: [],
      nextArray: ['AAPL'],
    });
  });

  it('is a no-op when the symbol was never flagged', () => {
    const plan = computeWritePlan(
      { kind: 'remove', symbols: ['NVDA'] },
      S(['NVDA']),
      S(['AAPL']),
    );
    assert.deepEqual(sorted(plan), {
      flag: [],
      clear: [],
      skippedNoDoc: [],
      nextArray: ['AAPL'],
    });
  });

  it('reports a ghost removal as skippedNoDoc with nextArray unchanged', () => {
    const plan = computeWritePlan(
      { kind: 'remove', symbols: ['GHOST'] },
      S(['AAPL']),
      S(['AAPL']),
    );
    assert.deepEqual(sorted(plan), {
      flag: [],
      clear: [],
      skippedNoDoc: ['GHOST'],
      nextArray: ['AAPL'],
    });
  });
});

describe('computeWritePlan — from-sa mode', () => {
  it('reconciles symmetrically — flags SA-enabled∩existing, clears flagged−SA', () => {
    const plan = computeWritePlan(
      { kind: 'from-sa', saEnabled: ['A', 'B', 'C'] },
      S(['A', 'B', 'C', 'D', 'E']),
      S(['B', 'D']),
    );
    assert.deepEqual(sorted(plan), {
      flag: ['A', 'C'],
      clear: ['D'],
      skippedNoDoc: [],
      nextArray: ['A', 'B', 'C'],
    });
  });

  it('excludes SA-enabled symbols with no st-symbols doc', () => {
    const plan = computeWritePlan(
      { kind: 'from-sa', saEnabled: ['A', 'GHOST'] },
      S(['A']),
      S([]),
    );
    assert.deepEqual(sorted(plan), {
      flag: ['A'],
      clear: [],
      skippedNoDoc: ['GHOST'],
      nextArray: ['A'],
    });
  });

  it('empty SA response clears every flagged doc — deliberate symmetric reconcile', () => {
    const plan = computeWritePlan(
      { kind: 'from-sa', saEnabled: [] },
      S(['A', 'B']),
      S(['A', 'B']),
    );
    assert.deepEqual(sorted(plan), {
      flag: [],
      clear: ['A', 'B'],
      skippedNoDoc: [],
      nextArray: [],
    });
  });
});

describe('sourceForMode — singleton provenance (#1867)', () => {
  it('manual modes stamp source: manual', () => {
    assert.equal(sourceForMode({ kind: 'add', symbols: [] }), 'manual');
    assert.equal(sourceForMode({ kind: 'remove', symbols: [] }), 'manual');
  });

  it('from-sa stamps source: sa-reconcile', () => {
    assert.equal(sourceForMode({ kind: 'from-sa', saEnabled: [] }), 'sa-reconcile');
  });
});

describe('parseModeArgs', () => {
  it('positional symbols parse as add mode', () => {
    assert.deepEqual(parseModeArgs(['AAPL', 'MSFT']), {
      kind: 'add',
      symbols: ['AAPL', 'MSFT'],
    });
  });

  it('--remove parses as remove mode with the remaining symbols', () => {
    assert.deepEqual(parseModeArgs(['--remove', 'TSLA', 'NVDA']), {
      kind: 'remove',
      symbols: ['TSLA', 'NVDA'],
    });
  });

  it('--from-sa parses as the reconcile sentinel', () => {
    assert.deepEqual(parseModeArgs(['--from-sa']), { kind: 'from-sa' });
  });

  it('rejects conflicting --remove + --from-sa', () => {
    assert.throws(() => parseModeArgs(['--remove', 'TSLA', '--from-sa']), /usage/i);
  });

  it('rejects --from-sa with trailing symbols', () => {
    assert.throws(() => parseModeArgs(['--from-sa', 'AAPL']), /usage/i);
  });

  it('rejects empty args', () => {
    assert.throws(() => parseModeArgs([]), /usage/i);
  });

  it('rejects --remove with no symbols', () => {
    assert.throws(() => parseModeArgs(['--remove']), /usage/i);
  });

  it('rejects unknown flags', () => {
    assert.throws(() => parseModeArgs(['--bogus', 'AAPL']), /usage/i);
  });
});
