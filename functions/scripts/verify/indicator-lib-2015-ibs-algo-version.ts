/**
 * #2015 — SHARED Task: IBS_ALGO_VERSION export (Thread #1996, Topic #261).
 *
 * Verifies the single surface this task adds:
 *
 *   1. `@st/ibs` BE alias — this file imports the constant through the
 *      functions/tsconfig paths mapping; the script running at all proves
 *      the backend emit path (#2016 `toZoneSignal` → `indicators.ibsVersion`)
 *      can reach it through the same alias it will use.
 *   2. Value contract — a positive integer, currently 1. The hard pin is
 *      deliberate: bumping it is an act tied to a computeIbs semantics
 *      change + PRD, not a casual edit.
 *   3. Neighbor exports intact — computeIbs still resolves and behaves
 *      (one smoke leg) so the new export didn't break the module surface.
 *
 * Pure constant surface: read-only, no env, no Firestore.
 *
 *   npx tsx scripts/verify/indicator-lib-2015-ibs-algo-version.ts
 */

import { computeIbs, IBS_ALGO_VERSION } from '@st/ibs';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) {
    passed++;
    console.log(`OK   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('— IBS_ALGO_VERSION export —');
check('import resolves via @st/ibs (script reaching this line)', IBS_ALGO_VERSION >= 0, String(IBS_ALGO_VERSION));
check('is a number', typeof IBS_ALGO_VERSION === 'number', typeof IBS_ALGO_VERSION);
check('positive integer', Number.isInteger(IBS_ALGO_VERSION) && IBS_ALGO_VERSION > 0, String(IBS_ALGO_VERSION));
check('currently 1 (bump = deliberate PRD act)', IBS_ALGO_VERSION === 1, String(IBS_ALGO_VERSION));

console.log('— neighbor surface intact —');
check(
  'computeIbs still resolves via @st/ibs',
  computeIbs({ high: 110, low: 100, close: 108, date: '2026-11-20' }, 'D', { now: new Date('2026-11-23T13:00:00Z') }) === 0.8,
);

console.log(`\n=== ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
