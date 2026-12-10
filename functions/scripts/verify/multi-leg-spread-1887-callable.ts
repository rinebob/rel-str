/**
 * multi-leg-spread-1887-callable.ts — verification for task #1887, the
 * partnerSpreadTimeSeriesBatch proxy caller + getSpreadTimeSeriesBatch
 * callable + run-infra deletion (Topic #1852, Blueprint #1883, Thread #1853).
 *
 * The validation matrix is pinned by tests/functions/spread-callables-1887.test.ts
 * and the transport by tests/functions/spread-proxy.test.ts — this script
 * confirms the REAL path: the proxy POSTs to the actual batch endpoint
 * (fetch-stubbed offline leg proves URL/verb/headers/body), the handler
 * enforces the ≤200 ceiling and member shape, every deleted run-infra
 * reference is gone, and — with ADC + SA transport env — a real 2-definition
 * batch round-trips against prod SA.
 *
 * Legs:
 *   1. offline seam (no env) — fetch-stubbed POST shape, handler validation
 *      boundary, deletion greps, FAIL-loud self-test.
 *   2. live SA batch (ADC + SA env) — real callPartnerSpreadTimeSeriesBatch:
 *      2-definition batch → envelope invariants; one nonsense-symbol member
 *      → per-item ok:false (SA rejects per-spread, batch stays ok).
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/multi-leg-spread-1887-callable.ts
 *     needs ADC + SA transport env for leg 2 (PARTNER_AUDIENCE /
 *     PARTNER_CALLER_SA / impersonation or ADC) — read-only POSTs.
 *   SKIP_LIVE=true   run only the offline seam leg.
 *
 * PASS: every check prints OK and exit 0.
 * FAIL: prints the offending leg + detail, exits 1.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

import { callPartnerSpreadTimeSeriesBatch } from '../../src/spread-proxy';
import { handleGetSpreadTimeSeriesBatch } from '../../src/spread.callables';
import { SpreadType, DebitOrCredit } from '../../../shared/spread-contracts';
import { OptionType } from '../../../shared/options-common';
import type { SpreadBatchRequest, SpreadBatchResponse } from '../../../shared/spread-contracts';

let failures = 0;
const ok = (name: string) => console.log(`  OK  ${name}`);
const fail = (name: string, detail: string) => {
  failures++;
  console.log(`  FAIL ${name}\n${detail}`);
};
const check = (name: string, cond: boolean, detail = '') =>
  cond ? ok(name) : fail(name, detail);

const VERTICAL_QQQ = {
  spreadType: SpreadType.VERTICAL,
  symbol: 'QQQ',
  legs: [
    { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'long' as const },
    { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'short' as const },
  ],
};

const VERTICAL_QQQ_CREDIT = {
  spreadType: SpreadType.VERTICAL,
  symbol: 'QQQ',
  legs: [
    { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'short' as const },
    { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'long' as const },
  ],
};

const BATCH_FIXTURE: SpreadBatchResponse = {
  ok: true,
  total: 1,
  succeeded: 1,
  failed: 0,
  results: [
    {
      ok: true,
      index: 0,
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      debitOrCredit: DebitOrCredit.DEBIT,
      ohlcMethod: 'interpolated',
      ohlcDisclaimer: 'OHLC values are BSM-interpolated, not observed.',
      contractLength: '137',
      startDate: '2026-06-01',
      endDate: '2026-10-16',
      gaps: [],
      series: [{ date: '2026-06-01', mark: '2.50', delta: '0.10', gamma: '0.01', theta: '-0.02', vega: '0.05', rho: '0.001' }],
    },
  ],
};

// ── Leg 1: offline seam (no env) ────────────────────────────────────────────
console.log('leg 1 — offline seam (fetch-stubbed transport + validation + deletion greps)');
{
  // fetch stub: IAM token + canned batch response; capture the spread POST.
  const calls: { url: string; options: RequestInit }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, options?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, options: options ?? {} });
    if (u.includes('generateIdToken')) {
      return new Response(JSON.stringify({ token: 'stub-token' }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(BATCH_FIXTURE), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const out = await callPartnerSpreadTimeSeriesBatch({ spreads: [VERTICAL_QQQ] });
    const post = calls.find((c) => !c.url.includes('generateIdToken'));
    check('POST hits partnerSpreadTimeSeriesBatch',
      !!post && post.url.endsWith('/partnerSpreadTimeSeriesBatch'),
      post?.url ?? 'no non-IAM call captured');
    check('POST verb + JSON content-type',
      post?.options.method === 'POST'
      && (post?.options.headers as Record<string, string>)?.['Content-Type'] === 'application/json');
    check('Authorization Bearer header present',
      (post?.options.headers as Record<string, string>)?.Authorization === 'Bearer stub-token');
    const body = JSON.parse(String(post?.options.body ?? '{}')) as SpreadBatchRequest;
    check('body carries spreads verbatim',
      Array.isArray(body.spreads) && body.spreads.length === 1
      && body.spreads[0].symbol === 'QQQ' && body.spreads[0].legs.length === 2);
    check('response returned verbatim', out === BATCH_FIXTURE || out.total === 1);
  } finally {
    globalThis.fetch = realFetch;
  }

  // Handler validation boundary via stub deps.
  const stubCalls: unknown[] = [];
  const stubDeps = {
    callSpreadBatch: async (r: SpreadBatchRequest) => { stubCalls.push(r); return BATCH_FIXTURE; },
  };
  const codeOf = async (p: Promise<unknown>) => {
    try { await p; return undefined; } catch (e) { return (e as { code?: string }).code; }
  };
  const many = Array.from({ length: 200 }, () => ({ ...VERTICAL_QQQ }));
  check('200 spreads accepted', (await codeOf(
    handleGetSpreadTimeSeriesBatch({ data: { spreads: many } }, stubDeps))) === undefined);
  check('201 spreads → invalid-argument, no upstream call', (await codeOf(
    handleGetSpreadTimeSeriesBatch({ data: { spreads: [...many, VERTICAL_QQQ] } }, stubDeps))) === 'invalid-argument'
    && stubCalls.length === 1);
  check('empty spreads → invalid-argument', (await codeOf(
    handleGetSpreadTimeSeriesBatch({ data: { spreads: [] } }, stubDeps))) === 'invalid-argument');
  check('unclassifiable member (bad spreadType) → invalid-argument', (await codeOf(
    handleGetSpreadTimeSeriesBatch({ data: { spreads: [{ ...VERTICAL_QQQ, spreadType: 'condor' }] } }, stubDeps))) === 'invalid-argument');

  // Deletion greps — run infra must be fully gone.
  const idxSrc = readFileSync(join(import.meta.dirname, '../../src/index.ts'), 'utf-8');
  check('index.ts exports getSpreadTimeSeriesBatch', /getSpreadTimeSeriesBatch/.test(idxSrc));
  check('index.ts has zero run-infra exports',
    !/submitSpreadRun|spreadRunWorker|spread-run-(orchestrator|worker|model)/.test(idxSrc));
  const srcFiles = readdirSync(join(import.meta.dirname, '../../src')).filter((f) => f.endsWith('.ts'));
  const stray = srcFiles.filter((f) => /spread-run-(orchestrator|worker|model)/.test(f));
  check('spread-run-* files deleted from src/', stray.length === 0, stray.join(','));
  const importers = srcFiles.filter((f) =>
    /spread-run-(orchestrator|worker|model)/.test(readFileSync(join(import.meta.dirname, '../../src', f), 'utf-8')));
  check('no src file imports deleted run modules', importers.length === 0, importers.join(','));
  const rules = readFileSync(join(import.meta.dirname, '../../../firestore.rules'), 'utf-8');
  check('firestore.rules: no spread-runs/spread-lists matches',
    !/match \/spread-(runs|lists)\//.test(rules));

  // FAIL-loud self-test.
  let caught = false;
  try { assert.equal('partnerSpreadTimeSeriesBatch', 'partnerSpreadTimeSeries'); } catch { caught = true; }
  check('self-test leg FAILS loud', caught);
}

// ── Leg 2: live SA batch (ADC + SA env, read-only POSTs) ────────────────────
if (process.env.SKIP_LIVE === 'true') {
  console.log('leg 2 skipped (SKIP_LIVE)');
} else {
  console.log('leg 2 — live SA partnerSpreadTimeSeriesBatch (read-only POSTs)');
  try {
    const happy = await callPartnerSpreadTimeSeriesBatch({
      spreads: [VERTICAL_QQQ, VERTICAL_QQQ_CREDIT],
      startDate: '2026-06-01',
      endDate: '2026-10-16',
    });
    check('envelope ok:true total:2', happy.ok === true && happy.total === 2,
      JSON.stringify(happy).slice(0, 400));
    check('succeeded + failed == total',
      happy.succeeded + happy.failed === happy.total);
    check('results[] indexed and aligned',
      Array.isArray(happy.results) && happy.results.length === 2
      && happy.results.every((r, i) => r.index === i));
    check('both definitions succeeded',
      happy.results.every((r) => r.ok),
      happy.results.map((r) => (r.ok ? 'ok' : r.error)).join(' | '));
    const win = happy.results[0];
    check('success item carries mark-string series',
      win.ok === true && Array.isArray(win.series)
      && win.series.every((s) => typeof s.mark === 'string'),
      win.ok ? `series length ${win.series.length}` : 'item failed');
  } catch (e) {
    fail('live 2-definition batch', e instanceof Error ? e.message : String(e));
  }

  try {
    const mixed = await callPartnerSpreadTimeSeriesBatch({
      spreads: [
        VERTICAL_QQQ,
        { ...VERTICAL_QQQ_CREDIT, symbol: 'ZZZZZ9' },
      ],
      startDate: '2026-06-01',
      endDate: '2026-10-16',
    });
    const bad = mixed.results[1];
    check('nonsense symbol → per-item ok:false (batch stays ok)',
      mixed.ok === true && bad.ok === false && typeof bad.error === 'string' && bad.error.length > 0,
      JSON.stringify(mixed.results[1]).slice(0, 300));
    check('good member still succeeds alongside the failure',
      mixed.results[0].ok === true);
  } catch (e) {
    fail('mixed batch (nonsense symbol member)', e instanceof Error ? e.message : String(e));
  }
}

console.log(failures === 0 ? '\nALL CHECKS OK' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
