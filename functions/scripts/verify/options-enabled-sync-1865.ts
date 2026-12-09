/**
 * options-enabled-sync-1865.ts — verification for task #1865, the
 * options-enabled-sync writer (Topic #1831, Blueprint #1859, Thread #1832).
 *
 * The unit seam (`computeWritePlan` + `parseModeArgs`) is pinned by
 * tests/functions/options-enabled-sync.test.ts — this script confirms the
 * REAL pipeline end-to-end short of the batch commit: it drives the actual
 * CLI under DRY_RUN against prod Firestore, so every read + plan + report
 * line is exercised for real (the batch write itself is thin SDK glue the
 * TEST doc deliberately leaves to manual runs).
 *
 * Legs:
 *   1. seam self-test (no env) — computeWritePlan/parseModeArgs produce the
 *      pinned shapes; a deliberately-wrong expectation proves FAIL-loud.
 *   2. add DRY_RUN (ADC) — `options-enabled-sync.ts AAPL {GHOST}`: exit 0,
 *      ghost lands in skippedNoDoc, AAPL resolves (flag or no-op), report
 *      prints `final mirrored` + `DRY_RUN — no writes`.
 *   3. remove DRY_RUN (ADC) — `--remove {GHOST}`: exit 0, ghost skipped.
 *   4. --from-sa reconcile (SA env) — since #1867 the transport is wired:
 *      exit 0, `saEnabled:` count from the live SA call, `mode: from-sa`,
 *      `final mirrored` count, `DRY_RUN — no writes`.
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/options-enabled-sync-1865.ts
 *     needs ADC for legs 2–4 (prod Firestore reads only — nothing is
 *     written); leg 4 additionally needs the SA transport env
 *     (PARTNER_AUDIENCE / PARTNER_CALLER_SA / impersonation or ADC).
 *   SKIP_LIVE=true   run only the no-env seam leg.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + captured stdout/stderr, exits 1.
 */

import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { computeWritePlan, parseModeArgs } from '../options-enabled-sync';

const GHOST = 'ZZZVERIFYNODOC1865';
const REAL = 'AAPL';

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

// ── Leg 1: seam self-test (no env) ────────────────────────────────────────────
console.log('leg 1 — seam self-test (no env)');
{
  const plan = computeWritePlan(
    { kind: 'add', symbols: [REAL, GHOST] },
    new Set([REAL]),
    new Set([REAL]),
  );
  check('add plan shape', plan.flag.length === 0 && plan.clear.length === 0 &&
    plan.skippedNoDoc.join(',') === GHOST && plan.nextArray.join(',') === REAL);
  const rm = computeWritePlan(
    { kind: 'remove', symbols: ['TSLA'] },
    new Set(['TSLA']),
    new Set(['TSLA', 'AAPL']),
  );
  check('remove plan shape', rm.clear.join(',') === 'TSLA' && rm.nextArray.join(',') === 'AAPL');
  check('parseModeArgs rejects conflicting flags',
    (() => { try { parseModeArgs(['--remove', 'TSLA', '--from-sa']); return false; } catch { return true; } })());
  let caught = false;
  try {
    assert.deepEqual(plan.flag, ['WRONG-EXPECTATION']);
  } catch {
    caught = true;
  }
  check('self-test leg FAILS loud', caught);
}

// ── Legs 2–4: real CLI under DRY_RUN ──────────────────────────────────────────
if (process.env.SKIP_LIVE === 'true') {
  console.log('legs 2–4 skipped (SKIP_LIVE)');
} else {
  console.log('leg 2 — add DRY_RUN against prod (read-only)');
  {
    const r = runSync([REAL, GHOST]);
    check('exit 0', r.code === 0, r.stderr || r.stdout);
    check('mode: add', /^mode:\s+add/m.test(r.stdout), r.stdout);
    check('ghost in skippedNoDoc', new RegExp(`skippedNoDoc:\\s+.*${GHOST}`).test(r.stdout), r.stdout);
    check(`${REAL} not skipped`, !new RegExp(`skippedNoDoc:\\s+.*${REAL}`).test(r.stdout), r.stdout);
    check('final mirrored count printed', /final mirrored:\s+\d+/.test(r.stdout), r.stdout);
    check('no writes', /DRY_RUN — no writes/.test(r.stdout), r.stdout);
  }

  console.log('leg 3 — remove DRY_RUN against prod (read-only)');
  {
    const r = runSync(['--remove', GHOST]);
    check('exit 0', r.code === 0, r.stderr || r.stdout);
    check('mode: remove', /^mode:\s+remove/m.test(r.stdout), r.stdout);
    check('ghost in skippedNoDoc', new RegExp(`skippedNoDoc:\\s+.*${GHOST}`).test(r.stdout), r.stdout);
    check('no writes', /DRY_RUN — no writes/.test(r.stdout), r.stdout);
  }

  console.log('leg 4 — --from-sa reconcile DRY_RUN (wired by #1867)');
  {
    const r = runSync(['--from-sa']);
    check('exit 0', r.code === 0, `code=${r.code} stderr=${r.stderr} stdout=${r.stdout}`);
    check('mode: from-sa', /^mode:\s+from-sa/m.test(r.stdout), r.stdout);
    check('saEnabled count printed', /saEnabled:\s+[1-9]\d*/.test(r.stdout), r.stdout);
    check('final mirrored count printed', /final mirrored:\s+\d+/.test(r.stdout), r.stdout);
    check('no writes', /DRY_RUN — no writes/.test(r.stdout), r.stdout);
  }
}

console.log(failures === 0 ? 'PASS — all checks green' : `FAIL — ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
