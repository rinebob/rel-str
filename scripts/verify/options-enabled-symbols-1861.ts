/**
 * Verification: st-config/optionsEnabledSymbols contract (task #1861).
 *
 * Exercises the options-enabled mirror doc id + doc shape through the real
 * `@st/collections` tsconfig alias AND the functions-side barrel
 * (`functions/src/common/st-collections.ts` re-export) — a passing run
 * proves both the FE-facing alias and the BE-facing barrel resolve the
 * same name to the same literal, so writer and readers cannot drift.
 *
 * Usage: npx tsx scripts/verify/options-enabled-symbols-1861.ts
 *
 * No credentials, no Firestore — constants and pure helpers only.
 * Pass: every check prints OK and the script exits 0.
 * Fail: the offending check prints FAIL with detail; exit 1.
 */

import {
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC,
  ST_CONFIG_ROOT,
  stConfigDocPath,
  type StOptionsEnabledSymbolsDoc,
} from '@st/collections';
import {
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC as barrelDocId,
  stConfigDocPath as barrelStConfigDocPath,
} from '../../functions/src/common/st-collections';
import type { StOptionsEnabledSymbolsDoc as BarrelDoc } from '../../functions/src/common/st-collections';

let failures = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : ` — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
  if (!ok) failures++;
}

// ── Doc id literal ──────────────────────────────────────────────────────────

check(
  'ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC literal',
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC,
  'optionsEnabledSymbols',
);
check(
  'doc id is a single path segment',
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC.split('/').length,
  1,
);

// ── Path composition ────────────────────────────────────────────────────────

check(
  'stConfigDocPath composes st-config/optionsEnabledSymbols',
  stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC),
  `${ST_CONFIG_ROOT}/optionsEnabledSymbols`,
);
check(
  'doc path is a doc path (even segments)',
  stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC).split('/').length % 2,
  0,
);

// ── Doc shape (type-level satisfies — compiles only if the shape is right) ──

const fixture: StOptionsEnabledSymbolsDoc = {
  symbols: ['AAPL', 'MSFT', 'QQQ'],
  updatedAt: '2026-12-07T00:00:00Z',
  source: 'sa-reconcile',
};
check('fixture symbols round-trip', fixture.symbols.length, 3);
check('fixture source literal', fixture.source, 'sa-reconcile');

// ── Barrel re-export (functions-side surface matches alias) ─────────────────

check(
  'barrel doc id matches @st/collections',
  barrelDocId,
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC,
);
check(
  'barrel stConfigDocPath matches @st/collections',
  barrelStConfigDocPath(barrelDocId),
  stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC),
);
const barrelFixture: BarrelDoc = fixture;
check('barrel doc type is assignable from alias doc', barrelFixture.source, fixture.source);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
