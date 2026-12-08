/**
 * Verification: firestore.rules st-config read allow-list += optionsEnabledSymbols (task #1863).
 *
 * The FE options-enabled watch (#1866) reads `st-config/optionsEnabledSymbols` as
 * an authed client — the doc carries no `userId`, so without the allow-list entry
 * every read falls through to `request.auth.uid == resource.data.userId` and is
 * denied. This pins the allow-list membership on the real `firestore.rules` text:
 *
 *   1. The `match /st-config/{docId}` block exists and lists
 *      'optionsEnabledSymbols' in the docId allow-list.
 *   2. The existing singletons 'status' + 'autoPaper' are still listed
 *      (regression — a list rewrite must not drop them).
 *   3. 'rhCredentialCanary' is NOT in the list — it's admitted per-owner via
 *      its `userId` field; conflating the two admission modes is a defect.
 *   4. The per-user fallthrough (`request.auth.uid == resource.data.userId`)
 *      is still present — per-user trading config docs stay user-scoped.
 *   5. The allow-list sits in the `allow read` clause (not a write rule).
 *
 * Live enforcement only takes effect after `firebase deploy --only firestore:rules`
 * — this proves the declaration, not deployed behavior.
 *
 * Usage: cd functions && npx tsx scripts/verify/options-enabled-symbols-rules-1863.ts
 *
 * No credentials, no Firestore — rules-text assertions only.
 * Pass: every check prints OK and the script exits 0.
 * Fail: the offending check prints FAIL with detail; exit 1.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const rules = readFileSync(resolve(here, '../../../firestore.rules'), 'utf8');

let failures = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const ok = actual === expected;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : ` — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
  if (!ok) failures++;
}

const block = rules.match(/match \/st-config\/\{docId\} \{[\s\S]*?\n    \}/);
check('st-config match block exists', !!block, true);

if (block) {
  const text = block[0];
  const readClause = text.match(/allow read:[\s\S]*?;/);
  check('allow read clause exists', !!readClause, true);

  const allowList = readClause?.[0].match(/docId in \[([^\]]+)\]/)?.[1] ?? '';
  check('optionsEnabledSymbols in docId allow-list', allowList.includes("'optionsEnabledSymbols'"), true);
  check('status still in docId allow-list', allowList.includes("'status'"), true);
  check('autoPaper still in docId allow-list', allowList.includes("'autoPaper'"), true);
  check('rhCredentialCanary NOT in allow-list (admitted via userId)', allowList.includes("'rhCredentialCanary'"), false);
  check('per-user fallthrough preserved', text.includes('request.auth.uid == resource.data.userId'), true);
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
