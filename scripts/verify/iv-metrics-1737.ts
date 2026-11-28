/**
 * Verification: SA IV metrics surface (task #1750).
 *
 * Two modes:
 *
 *  - dry (default): offline checks through REAL seams —
 *      (a) handler leg: `handleGetIvMetrics`/`handleGetIvRank` with
 *          stubbed deps — validation rejects (invalid-argument, zero dep
 *          calls), param forwarding, passthrough, error-code mapping;
 *      (b) proxy leg: `callPartnerIvMetrics`/`callPartnerIvRank` with bad
 *          inputs — PartnerHttpError(400) thrown before any fetch/OIDC.
 *    No creds, no network.
 *  - --live: same handlers wired to the REAL proxy callers — OIDC token
 *    exchange → upstream fetch → verbatim response, the exact path the
 *    deployed onCall wrappers take minus the HTTPS framework. Doubles as
 *    the upstream allowlist confirmation: a 401/403 means SA hasn't
 *    granted our caller invoker/allowlist yet — SA-side, not a code
 *    defect.
 *
 * Checks (dry):
 *  1. Happy-path passthrough — stubbed dep payload returns verbatim AND
 *     the handler forwards normalized params (symbol uppercased, dates,
 *     whitelist metrics / sort,dir,minN) with exactly one dep call.
 *  2. Validation-before-proxy — every invalid input throws
 *     `invalid-argument` with `deps.calls === 0` (handler seam) and
 *     `PartnerHttpError(400)` before any fetch (proxy seam, IMPL §4).
 *  3. Error mapping — OPTIONS_NOT_ENABLED → failed-precondition, 404 →
 *     not-found, 429 → resource-exhausted, 503 → unavailable, 400 →
 *     invalid-argument, generic → internal.
 *
 * Checks (--live):
 *  4. getIvMetrics QQQ (~90d, metrics=[iv30,ivRank360,ivN360]) → ok:true,
 *     rows>0, every row carries date+iv30, rows date-ascending, metrics
 *     echo round-trips.
 *  5. getIvRank (sort=ivRank360, dir=desc, minN=20) → ok:true,
 *     count === rows.length, param echoes, every row ivN360 >= 20,
 *     ivRank360 present on ranked rows, all present rank-family fields
 *     finite numbers (absent-key semantics: missing = absent key), desc
 *     sort order.
 *
 * Run:  npx tsx scripts/verify/iv-metrics-1737.ts         (dry — offline)
 *       npx tsx scripts/verify/iv-metrics-1737.ts --live  (needs ADC or
 *         GOOGLE_IMPERSONATE_SERVICE_ACCOUNT)
 * Pass: all OK. Fail: FAIL lines + exit 1. A 401/403 FAIL line reads
 * "upstream allowlist/onboarding gap — SA-side, not a code defect".
 */

import { handleGetIvMetrics, handleGetIvRank } from '../../functions/src/iv-metrics.callables';
import type { IvMetricsCallablesDeps } from '../../functions/src/iv-metrics.callables';
import { callPartnerIvMetrics, callPartnerIvRank } from '../../functions/src/iv-metrics-proxy';
import { PartnerHttpError } from '../../functions/src/partner-infrastructure';
import type {
  IvMetricsRequest, IvMetricsResponse, IvRankRequest, IvRankResponse,
} from '../../shared/iv-metrics-contracts';

const LIVE = process.argv.includes('--live');

let checks = 0;
let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  checks++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

function codeOf(e: unknown): string {
  return (e as { code?: string })?.code ?? '(no code)';
}

function req(data: unknown): { data: unknown } {
  return { data };
}

const METRICS_PARAMS = {
  symbol: 'qqq', // lower-case on purpose — asserts the handler's .toUpperCase()
  from: '2026-10-01',
  to: '2026-10-31',
  metrics: ['iv30', 'ivRank360', 'ivN360'] as const,
};

const METRICS_RESPONSE: IvMetricsResponse = {
  ok: true,
  symbol: 'QQQ',
  from: METRICS_PARAMS.from,
  to: METRICS_PARAMS.to,
  metrics: [...METRICS_PARAMS.metrics],
  rows: [
    { date: '2026-10-30', iv30: 0.21, ivRank360: 0.42, ivN360: 812 },
    { date: '2026-10-31', iv30: 0.22, ivRank360: 0.44, ivN360: 799 },
  ],
  timestamp: '2026-11-28T00:00:00.000Z',
  processingTimeMs: 12,
};

const RANK_PARAMS = { sort: 'ivRank360', dir: 'desc', minN: 20 } as const;

const RANK_RESPONSE: IvRankResponse = {
  ok: true,
  count: 1,
  sort: 'ivRank360',
  dir: 'desc',
  minN: 20,
  rows: [
    {
      symbol: 'QQQ',
      asOfDate: '2026-10-31',
      ivRank360: 0.44,
      ivN30: 640, ivN60: 655, ivN180: 701, ivN360: 799,
      updatedAt: '2026-11-28T00:00:00.000Z',
    },
  ],
  timestamp: '2026-11-28T00:00:00.000Z',
  processingTimeMs: 9,
};

interface StubDeps extends IvMetricsCallablesDeps {
  metricsCalls: number;
  rankCalls: number;
  lastMetricsParams?: IvMetricsRequest;
  lastRankParams?: IvRankRequest;
}

function makeDeps(opts: { err?: unknown } = {}): StubDeps {
  const deps: StubDeps = {
    metricsCalls: 0,
    rankCalls: 0,
    callIvMetrics: async (p: IvMetricsRequest) => {
      deps.metricsCalls++;
      deps.lastMetricsParams = p;
      if (opts.err) throw opts.err;
      return METRICS_RESPONSE;
    },
    callIvRank: async (p: IvRankRequest) => {
      deps.rankCalls++;
      deps.lastRankParams = p;
      if (opts.err) throw opts.err;
      return RANK_RESPONSE;
    },
  };
  return deps;
}

async function expectReject(
  name: string,
  fn: () => Promise<unknown>,
  deps: StubDeps,
  which: 'metrics' | 'rank',
): Promise<void> {
  try {
    await fn();
    check(`reject: ${name} → invalid-argument`, false, 'no error thrown');
  } catch (e) {
    const calls = which === 'metrics' ? deps.metricsCalls : deps.rankCalls;
    check(`reject: ${name} → invalid-argument, 0 dep calls`,
      codeOf(e) === 'invalid-argument' && calls === 0,
      `code=${codeOf(e)} calls=${calls}`);
  }
}

async function expectProxyReject(
  name: string,
  fn: () => Promise<unknown>,
): Promise<void> {
  try {
    await fn();
    check(`proxy reject: ${name} → PartnerHttpError(400)`, false, 'no error thrown');
  } catch (e) {
    const err = e as PartnerHttpError;
    check(`proxy reject: ${name} → PartnerHttpError(400) before fetch`,
      err instanceof PartnerHttpError && err.status === 400,
      `${err.name} status=${(err as { status?: number }).status}`);
  }
}

async function dryLeg(): Promise<void> {
  console.log('── dry: handler seam (stubbed deps) + proxy seam (no fetch) ──');

  // 1. Happy-path passthrough + param forwarding through the real handlers.
  const deps = makeDeps();
  try {
    const m = await handleGetIvMetrics(req({ ...METRICS_PARAMS }), deps);
    check('getIvMetrics returns dep payload verbatim', m === METRICS_RESPONSE);
    const p = deps.lastMetricsParams;
    check('handler forwards normalized metrics params',
      p?.symbol === 'QQQ' && p.from === METRICS_PARAMS.from && p.to === METRICS_PARAMS.to
        && JSON.stringify(p.metrics) === JSON.stringify(METRICS_PARAMS.metrics),
      JSON.stringify(p));
    const r = await handleGetIvRank(req({ ...RANK_PARAMS }), deps);
    check('getIvRank returns dep payload verbatim', r === RANK_RESPONSE);
    const rp = deps.lastRankParams;
    check('handler forwards rank params',
      rp?.sort === 'ivRank360' && rp.dir === 'desc' && rp.minN === 20,
      JSON.stringify(rp));
    check('exactly one dep call per handler',
      deps.metricsCalls === 1 && deps.rankCalls === 1,
      `metrics=${deps.metricsCalls} rank=${deps.rankCalls}`);
  } catch (e) {
    check('happy path completes', false, `${(e as Error).name}: ${(e as Error).message}`);
  }

  // 2a. Validation-before-dep — every bad input dies at invalid-argument
  //     with zero dep calls.
  const mCases: Array<[string, unknown]> = [
    ['missing symbol', { from: '2026-10-01', to: '2026-10-31' }],
    ['blank symbol', { symbol: '   ', from: '2026-10-01', to: '2026-10-31' }],
    ['non-string symbol', { symbol: 42, from: '2026-10-01', to: '2026-10-31' }],
    ['non-ticker symbol', { symbol: 'BAD SYMBOL!', from: '2026-10-01', to: '2026-10-31' }],
    ['malformed from', { symbol: 'QQQ', from: '10/01/2026', to: '2026-10-31' }],
    ['impossible date', { symbol: 'QQQ', from: '2026-02-30', to: '2026-10-31' }],
    ['inverted range', { symbol: 'QQQ', from: '2026-10-31', to: '2026-10-01' }],
    ['>10y span', { symbol: 'QQQ', from: '2000-01-01', to: '2026-10-31' }],
    ['metrics not an array', { symbol: 'QQQ', from: '2026-10-01', to: '2026-10-31', metrics: 'iv30' }],
    ['metrics unknown member', { symbol: 'QQQ', from: '2026-10-01', to: '2026-10-31', metrics: ['iv30', 'bogus'] }],
    ['data is an array', [{ symbol: 'QQQ' }]],
  ];
  for (const [name, data] of mCases) {
    const d = makeDeps();
    await expectReject(`getIvMetrics ${name}`, () => handleGetIvMetrics(req(data), d), d, 'metrics');
  }

  const rCases: Array<[string, unknown]> = [
    ['sort outside whitelist', { sort: 'marketCap' }],
    ['sort wrong window', { sort: 'ivRank90' }],
    ['non-string sort', { sort: ['ivRank360'] }],
    ['dir outside asc|desc', { dir: 'up' }],
    ['minN negative', { minN: -1 }],
    ['minN non-integer', { minN: 1.5 }],
    ['minN not a number', { minN: '20' }],
    ['data is an array', [{ sort: 'ivRank360' }]],
  ];
  for (const [name, data] of rCases) {
    const d = makeDeps();
    await expectReject(`getIvRank ${name}`, () => handleGetIvRank(req(data), d), d, 'rank');
  }

  // 2b. Proxy seam (IMPL §4 dry list) — PartnerHttpError(400) thrown
  //     before any fetch/OIDC, so these are genuinely offline.
  await expectProxyReject('metrics missing symbol',
    () => callPartnerIvMetrics({} as IvMetricsRequest));
  await expectProxyReject('metrics malformed date',
    () => callPartnerIvMetrics({ symbol: 'QQQ', from: '10/01/2026', to: '2026-10-31' }));
  await expectProxyReject('metrics inverted range',
    () => callPartnerIvMetrics({ symbol: 'QQQ', from: '2026-10-31', to: '2026-10-01' }));
  await expectProxyReject('metrics >10y span',
    () => callPartnerIvMetrics({ symbol: 'QQQ', from: '2000-01-01', to: '2026-10-31' }));
  await expectProxyReject('rank bad sort',
    () => callPartnerIvRank({ sort: 'marketCap' as IvRankRequest['sort'] }));
  await expectProxyReject('rank bad dir',
    () => callPartnerIvRank({ dir: 'up' as IvRankRequest['dir'] }));
  await expectProxyReject('rank negative minN',
    () => callPartnerIvRank({ minN: -1 }));

  // 3. Error mapping at the handler seam (both handlers share
  //    mapPartnerError — exercised here on getIvRank; the callables spec
  //    pins the same table on getIvMetrics).
  for (const [name, err, want] of [
    ['OPTIONS_NOT_ENABLED', new PartnerHttpError('opts', 404, 'OPTIONS_NOT_ENABLED'), 'failed-precondition'],
    ['404', new PartnerHttpError('nope', 404), 'not-found'],
    ['429', new PartnerHttpError('slow', 429), 'resource-exhausted'],
    ['503', new PartnerHttpError('down', 503), 'unavailable'],
    ['400', new PartnerHttpError('bad', 400), 'invalid-argument'],
    ['generic Error', new Error('boom'), 'internal'],
  ] as Array<[string, unknown, string]>) {
    const d = makeDeps({ err });
    try {
      await handleGetIvRank(req({}), d);
      check(`map: ${name} → ${want}`, false, 'no error thrown');
    } catch (e) {
      check(`map: ${name} → ${want}`, codeOf(e) === want, `code=${codeOf(e)}`);
    }
  }
}

function isAllowlistGap(e: unknown): e is PartnerHttpError {
  return e instanceof PartnerHttpError && (e.status === 401 || e.status === 403);
}

async function liveLeg(): Promise<void> {
  console.log('── live: real OIDC + SA calls through the handler seam ──');

  // The handler wraps PartnerHttpError → HttpsError — capture the raw
  // upstream error inside the dep so the allowlist check sees the true
  // status (a mapped HttpsError loses it: 403 → invalid-argument).
  let rawErr: unknown;
  const liveDeps: IvMetricsCallablesDeps = {
    callIvMetrics: async (p) => {
      try { return await callPartnerIvMetrics(p); } catch (e) { rawErr = e; throw e; }
    },
    callIvRank: async (p) => {
      try { return await callPartnerIvRank(p); } catch (e) { rawErr = e; throw e; }
    },
  };

  // 4. getIvMetrics — QQQ, rolling ~90-day window, whitelist fields.
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  try {
    const res = await handleGetIvMetrics(
      req({ symbol: 'QQQ', from, to, metrics: ['iv30', 'ivRank360', 'ivN360'] }),
      liveDeps);
    check('live metrics ok:true', res.ok === true);
    check('metrics echo round-trips',
      JSON.stringify([...(res.metrics ?? [])].sort())
        === JSON.stringify([...METRICS_PARAMS.metrics].sort()),
      `metrics=${JSON.stringify(res.metrics)}`);
    check('rows returned', res.rows.length > 0, `${res.rows.length} rows`);
    check('every row carries date + iv30',
      res.rows.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && typeof row.iv30 === 'number'));
    check('rows date-ascending',
      res.rows.every((row, i) => i === 0 || row.date >= res.rows[i - 1].date));
  } catch (e) {
    if (isAllowlistGap(rawErr)) {
      check('live metrics', false,
        `HTTP ${rawErr.status} — upstream allowlist/onboarding gap — SA-side, not a code defect`);
    } else {
      check('live metrics', false, `${(e as Error).name}: ${(e as Error).message}`);
    }
  }

  // 5. getIvRank — screener table with sort/dir/minN.
  try {
    const res = await handleGetIvRank(req({ ...RANK_PARAMS }), liveDeps);
    check('live rank ok:true', res.ok === true);
    check('count matches rows', res.count === res.rows.length,
      `count=${res.count} len=${res.rows.length}`);
    check('param echoes', res.sort === 'ivRank360' && res.dir === 'desc' && res.minN === 20,
      `sort=${res.sort} dir=${res.dir} minN=${res.minN}`);
    check('rows returned', res.rows.length > 0, `${res.rows.length} rows`);
    if (res.rows.length > 0) {
      check('every row honors minN on ivN360',
        res.rows.every((row) => row.ivN360 >= 20),
        `min ivN360=${Math.min(...res.rows.map((row) => row.ivN360))}`);
      check('rows carry ivRank*/ivN* field family',
        res.rows.every((row) => typeof row.ivN30 === 'number' && typeof row.ivN360 === 'number')
          && res.rows.some((row) => typeof row.ivRank360 === 'number'));
      // Absent-key semantics fail-capably: every present rank-family key
      // must be a finite number — a synthesized null/string/NaN fails.
      const rankKeys = [
        'ivRank30', 'ivRank60', 'ivRank180', 'ivRank360',
        'ivPct30', 'ivPct60', 'ivPct180', 'ivPct360',
        'ivN30', 'ivN60', 'ivN180', 'ivN360',
      ] as const;
      check('present rank-family fields are finite numbers (absent = absent key)',
        res.rows.every((row) => rankKeys.every((k) =>
          !Object.hasOwn(row, k) || Number.isFinite(row[k as keyof typeof row]))));
      check('sorted desc on ivRank360',
        res.rows.every((row, i) =>
          i === 0 || row.ivRank360 === undefined || res.rows[i - 1].ivRank360 === undefined
            || (res.rows[i - 1].ivRank360 as number) >= row.ivRank360));
    }
  } catch (e) {
    if (isAllowlistGap(rawErr)) {
      check('live rank', false,
        `HTTP ${rawErr.status} — upstream allowlist/onboarding gap — SA-side, not a code defect`);
    } else {
      check('live rank', false, `${(e as Error).name}: ${(e as Error).message}`);
    }
  }
}

async function main(): Promise<void> {
  await dryLeg();
  if (LIVE) await liveLeg();
  console.log('');
  console.log(`${checks - failures}/${checks} checks passed${LIVE ? ' (dry + live)' : ' (dry — pass --live for real SA calls)'}`);
  if (failures > 0) process.exit(1);
}

void main();
