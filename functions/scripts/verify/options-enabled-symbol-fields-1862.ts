/**
 * Verification: StSymbol/StSymbolPatch optionsEnabled mirror fields (task #1862).
 *
 * The fields themselves are a compile-time contract — `satisfies` and
 * `@ts-expect-error` coverage lives in tests/functions/options-enabled-symbols-1862.test.ts
 * (enforced by `npm run typecheck:tests`). What remains runtime-checkable:
 *
 *   1. `FieldValue.delete()` exists on the installed firebase-admin SDK and
 *      produces a sentinel instance — the exact call the sync script's clear
 *      op will use. A firebase-admin upgrade that renamed/removed it would
 *      silently break clears; this fails loudly instead.
 *   2. Patch objects shaped per the writer contract carry the sentinel /
 *      flag + timestamp as built (what `.set(..., {merge:true})` receives).
 *
 * Usage: cd functions && npx tsx scripts/verify/options-enabled-symbol-fields-1862.ts
 *
 * No credentials, no Firestore — SDK-surface + object-shape checks only.
 * Pass: every check prints OK and the script exits 0.
 * Fail: the offending check prints FAIL with detail; exit 1.
 */

import { FieldValue } from 'firebase-admin/firestore';
import type { StSymbolPatch } from '../../src/common/st-collections';

let failures = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : ` — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
  if (!ok) failures++;
}

// ── Sentinel surface on the installed SDK ───────────────────────────────────

check('FieldValue.delete is a function', typeof FieldValue.delete, 'function');

const sentinel = FieldValue.delete();
check('delete() returns a FieldValue instance', sentinel instanceof FieldValue, true);

// ── Clear patch carries the sentinel (not false) ────────────────────────────

const clearPatch: StSymbolPatch = { optionsEnabled: FieldValue.delete() };
check('clear patch optionsEnabled is a sentinel', clearPatch.optionsEnabled instanceof FieldValue, true);
check('clear patch optionsEnabled is not a boolean', typeof clearPatch.optionsEnabled, 'object');

// ── Flag patch carries true + ISO stamp ─────────────────────────────────────

const flagPatch: StSymbolPatch = { optionsEnabled: true, optionsEnabledSyncedAt: '2026-12-08T00:00:00Z' };
check('flag patch optionsEnabled === true', flagPatch.optionsEnabled, true);
check('flag patch syncedAt parses as ISO', Number.isNaN(Date.parse(flagPatch.optionsEnabledSyncedAt as string)), false);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
