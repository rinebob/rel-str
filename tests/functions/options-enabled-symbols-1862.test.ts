/**
 * @topic #1831 — Options-Enabled Symbols, Thread #1832 (task #1862)
 *
 * Pins the StSymbol/StSymbolPatch `optionsEnabled` mirror contract:
 *
 *   - `optionsEnabled` is present only when `true` — absent = disabled or
 *     never-flagged, matching SA semantics where a missing field matches
 *     neither `=true` nor `=false`.
 *   - `optionsEnabledSyncedAt` carries the ISO stamp of the last sync run.
 *   - `StSymbolPatch` admits the FieldValue delete sentinel for the flag
 *     (same pattern as `promotion.rejectReason`) so `--remove`/`--from-sa`
 *     clears never write `false` — a persisted `false` would diverge from
 *     the absent-means-disabled contract.
 *
 * The negative assertions (`optionsEnabled: false`) are compile-time only —
 * `@ts-expect-error` pins them through `npm run typecheck:tests` (tsc); tsx
 * strips types and cannot enforce them at runtime.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FieldValue } from '../../functions/src/firebase-admin-init';

import type { StSymbol, StSymbolPatch } from '../../functions/src/common/st-collections';

describe('StSymbol optionsEnabled mirror fields (#1862)', () => {
  it('carries optionsEnabled + optionsEnabledSyncedAt when flagged', () => {
    const doc = {
      symbol: 'AAPL',
      enabled: true,
      createdAt: '2026-01-01T00:00:00Z',
      optionsEnabled: true,
      optionsEnabledSyncedAt: '2026-12-08T00:00:00Z',
    } satisfies StSymbol;
    assert.equal(doc.optionsEnabled, true);
    assert.equal(doc.optionsEnabledSyncedAt, '2026-12-08T00:00:00Z');
  });

  it('absent fields satisfy StSymbol — disabled/never-flagged carries no keys', () => {
    const doc = {
      symbol: 'MSFT',
      enabled: true,
      createdAt: '2026-01-01T00:00:00Z',
    } satisfies StSymbol;
    assert.equal('optionsEnabled' in doc, false);
  });

  it('StSymbolPatch stamps the flag + sync timestamp together', () => {
    const patch: StSymbolPatch = {
      optionsEnabled: true,
      optionsEnabledSyncedAt: '2026-12-08T00:00:00Z',
    };
    assert.equal(patch.optionsEnabled, true);
  });

  it('StSymbolPatch admits FieldValue.delete() for optionsEnabled — clears never write false', () => {
    const patch: StSymbolPatch = { optionsEnabled: FieldValue.delete() };
    assert.ok(patch.optionsEnabled instanceof FieldValue);
  });

  it('optionsEnabled: false is not a valid patch or doc value', () => {
    // @ts-expect-error — clears go through FieldValue.delete(), never `false`
    const badPatch: StSymbolPatch = { optionsEnabled: false };
    // @ts-expect-error — a persisted `false` would diverge from absent-means-disabled
    const badDoc: StSymbol = { symbol: 'TSLA', enabled: true, createdAt: '2026-01-01T00:00:00Z', optionsEnabled: false };
    void badPatch;
    void badDoc;
  });
});
