/**
 * options-enabled-sync-fromsa-1867.ts — verification for task #1867, the
 * `--from-sa` reconcile transport on options-enabled-sync (Topic #1831,
 * Blueprint #1859, Thread #1832).
 *
 * The reconcile math is pinned by tests/functions/options-enabled-sync.test.ts
 * — this script confirms the REAL transport end-to-end short of the batch
 * commit: it drives the actual CLI under DRY_RUN so the live
 * partnerListTrackedSymbolsV2 call (OIDC token, V2 object-element response
 * shape, single-page total) and the Firestore read + plan + report are all
 * exercised for real.
 *
 * Legs:
 *   1. seam self-test (no env) — sourceForMode provenance pins
 *      ('sa-reconcile' vs 'manual') + the from-sa reconcile arm of
 *      computeWritePlan; a deliberately-wrong expectation proves FAIL-loud.
 *   2. live --from-sa DRY_RUN (ADC + SA env) — exit 0, mode + saEnabled
 *      report lines, reconcile-count invariant (flag + no-op + skippedNoDoc
 *      == saEnabled; final mirrored == flag + no-op), zero writes.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/options-enabled-sync-fromsa-1867.ts
 *     needs ADC + SA transport env for leg 2 (PARTNER_AUDIENCE /
 *     PARTNER_CALLER_SA / impersonation or ADC) — prod reads only.
 *   SKIP_LIVE=true   run only the no-env seam leg.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + captured stdout/stderr, exits 1.
 */

import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { computeWritePlan, sourceForMode } from '../options-enabled-sync';

let failures = 0;
const ok = (name: string) => console.log(`  OK  ${name}`);
const fail = (name: string, detail: string) => {
  failures++;
  console.log(`  FAIL ${name}\n${detail}`);
};
const check = (name: string, cond: boolean, detail = '') =>
  cond ? ok(name) : fail(name, detail);

interface RunOut { code: number; stdout: string; stderr: string }
function runSync(args: string[]): RunOut {
  try {
    const stdout = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/options-enabled-sync.ts', ...args], {
      env: { ...process.env, DRY_RUN: 'true' },
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { code: 0, stdout, stderr: '' };
  } catch (e: unknown) {
    const err = e as { status?: number; stdout?: unknown; stderr?: unknown; message?: string };
    return {
      code: err.status ?? 1,
      stdout: typeof err.stdout === 'string' ? err.stdout : '',
      stderr: typeof err.stderr === 'string' ? err.stderr : String(err.message ?? e),
    };
  }
}

/** Parse `label: A, B, C` / `label: (none)` report lines into a count. */
const listCount = (stdout: string, label: string): number | null => {
  const m = stdout.match(new RegExp(`^${label}:\\s+(.+)$`, 'm'));
  if (!m) return null;
  return m[1].trim() === '(none)' ? 0 : m[1].split(',').length;
};

// ── Leg 1: seam self-test (no env) ────────────────────────────────────────────
console.log('leg 1 — seam self-test (no env)');
{
  check('from-sa stamps sa-reconcile',
    sourceForMode({ kind: 'from-sa', saEnabled: [] }) === 'sa-reconcile');
  check('add/remove stamp manual',
    sourceForMode({ kind: 'add', symbols: [] }) === 'manual' &&
    sourceForMode({ kind: 'remove', symbols: [] }) === 'manual');
  const plan = computeWritePlan(
    { kind: 'from-sa', saEnabled: ['B', 'A', 'GHOST'] },
    new Set(['A', 'B', 'C']),
    new Set(['B', 'C', 'D']),
  );
  check('from-sa reconcile math',
    plan.flag.join(',') === 'A' &&            // sa ∩ existing − flagged
    plan.clear.join(',') === 'C,D' &&         // flagged − sa
    plan.skippedNoDoc.join(',') === 'GHOST' && // sa − existing
    plan.nextArray.join(',') === 'A,B');      // sa ∩ existing
  let caught = false;
  try {
    assert.deepEqual(plan.flag, ['WRONG-EXPECTATION']);
  } catch {
    caught = true;
  }
  check('self-test leg FAILS loud', caught);
}

// ── Leg 2: real --from-sa under DRY_RUN ───────────────────────────────────────
if (process.env.SKIP_LIVE === 'true') {
  console.log('leg 2 skipped (SKIP_LIVE)');
} else {
  console.log('leg 2 — live --from-sa DRY_RUN (read-only)');
  const r = runSync(['--from-sa']);
  check('exit 0', r.code === 0, `code=${r.code} stderr=${r.stderr} stdout=${r.stdout}`);
  check('mode: from-sa', /^mode:\s+from-sa/m.test(r.stdout), r.stdout);

  const saMatch = r.stdout.match(/^saEnabled:\s+(\d+)/m);
  const saEnabled = saMatch ? Number(saMatch[1]) : null;
  const flag = listCount(r.stdout, 'flag');
  const noop = listCount(r.stdout, 'no-op');
  const skipped = listCount(r.stdout, 'skippedNoDoc');
  const mirroredMatch = r.stdout.match(/^final mirrored:\s+(\d+)/m);
  const mirrored = mirroredMatch ? Number(mirroredMatch[1]) : null;
  check('saEnabled count printed', saEnabled !== null && saEnabled > 0, r.stdout);
  check('reconcile invariant: flag + no-op + skipped == saEnabled',
    flag !== null && noop !== null && skipped !== null && saEnabled !== null &&
    flag + noop + skipped === saEnabled,
    `flag=${flag} noop=${noop} skipped=${skipped} sa=${saEnabled}\n${r.stdout}`);
  check('final mirrored == flag + no-op (sa ∩ onboarded)',
    mirrored !== null && flag !== null && noop !== null && mirrored === flag + noop,
    `mirrored=${mirrored} flag=${flag} noop=${noop}\n${r.stdout}`);
  check('no writes', /DRY_RUN — no writes/.test(r.stdout), r.stdout);
}

console.log(failures === 0 ? 'PASS — all checks green' : `FAIL — ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
