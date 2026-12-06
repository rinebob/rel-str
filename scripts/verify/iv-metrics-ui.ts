/**
 * Verification: SA IV metrics FE surface (task #1801, Thread #1785).
 *
 * Two modes:
 *
 *  - dry (default): offline contract-shape asserts through REAL FE seams —
 *    no network, no mocks of the code under test:
 *      (a) contract artifacts: IV_RANK_WINDOWS + the column registry
 *          (IV_RANK_COLUMNS gates) + EarningsResult/IvRankRow/IvMetricsRow
 *          field sets exercised via the converters that consume them;
 *      (b) ivN-gate semantics: ivRankCellText renders '—' below the
 *          contract floors (rank needs ivN>=2, pct needs ivN>0), never 0;
 *      (c) membership intersect: intersectRankRows — members ∩ snapshot,
 *          canonical casing, drops in both directions;
 *      (d) ?iv=1 deep-link: ivRankRowDeepLink emits the exact args
 *          chart-view consumes (`params.get('iv') === '1'`);
 *      (e) marker + overlay converters: earningsMarkerInputs label shape,
 *          resolveEarningsMarkers am/pm/last-bar, iv30Points absent-iv30
 *          drop.
 *  - --live: real calls —
 *      (a) getIvRank via callPartnerIvRank (ADC) → rows > 0;
 *      (b) st-symbol-lists PRIMARY∪SECONDARY for the heaviest userId →
 *          intersectRankRows on real data → non-empty;
 *      (c) getIvMetrics QQQ via callPartnerIvMetrics → series rows,
 *          iv30 present, fed through iv30Points;
 *      (d) get_earnings_results AAPL via the local RH MCP executor →
 *          results[] row shape the client's parse expects; QQQ pinned
 *          as the zero-earnings contract (ETF → success, results[]).
 *
 * Checks (dry):
 *  1. IV_RANK_WINDOWS = [30,60,180,360]; IV_RANK_COLUMNS = 13 cols —
 *     symbol + {ivRankW gate ivNW>=2, ivPctW gate ivNW>0, ivNW ungated}
 *     per window (the contract's own floors).
 *  2. ivN-gate via ivRankCellText — below-floor rank/pct → '—', absent →
 *     '—', ivN always renders, numeric formatting (int vs .1).
 *  3. intersectRankRows — wire-casing lookup, member-canonical symbols,
 *     non-member rows and no-data members both dropped.
 *  4. compareRows — numeric desc/asc + missing-values sort last.
 *  5. ivRankRowDeepLink → {symbol, iv:1} — the only fields the
 *     chart-view consumer reads are `symbol` and `iv === '1'`.
 *  6. earningsMarkerInputs — label `date · AM|PM · Q{q} {year}` + EPS
 *     segment (actual+est, actual-only, null-drop); EarningsResult field
 *     set (eps/report/year/quarter) round-trips the converter.
 *  7. resolveEarningsMarkers — am→report bar, pm→next trading bar, pm on
 *     last bar→skip; every point at EARNINGS_MARKER_Y.
 *  8. iv30Points — sorted by date, rows without iv30 dropped (gap, not 0).
 *
 * Checks (--live):
 *  9.  getIvRank — rows>0, every row carries symbol + ivN30..360 numbers
 *      + asOfDate.
 * 10. st-symbol-lists: PRIMARY∪SECONDARY symbols for the userId with the
 *     largest union → intersectRankRows(liveRows, members) non-empty.
 * 11. getIvMetrics QQQ ~90d [iv30] → rows>0, date+numeric iv30, asc;
 *     iv30Points returns same count.
 * 12. get_earnings_results AAPL via local executor → results[] rows with
 *     report.date + timing∈{am,pm} + eps object (the fields
 *     RobinhoodMcpClient.getEarningsResults normalizes).
 * 13. get_earnings_results QQQ → success:true with results[] empty —
 *     the documented zero-earnings contract (ETF, matches UAT S3).
 *
 * Run:  npx tsx scripts/verify/iv-metrics-ui.ts         (dry — offline)
 *       npx tsx scripts/verify/iv-metrics-ui.ts --live  (needs ADC or
 *         GOOGLE_IMPERSONATE_SERVICE_ACCOUNT for the SA calls + Firestore,
 *         and the RH MCP executor at 127.0.0.1:3456 for the earnings leg)
 * Pass: all OK. Fail: FAIL lines + exit 1. A 401/403 on the SA legs reads
 * "upstream allowlist gap — SA-side, not a code defect"; an unreachable
 * executor fails only the earnings leg.
 */

import '@angular/compiler'; // JIT for the Angular-dependent seam modules

import { IV_RANK_WINDOWS } from '../../shared/iv-metrics-contracts';
import type { EarningsResult } from '../../src/app/core/robinhood-mcp/types/robinhood-mcp.types';
import type { IvMetricsRow, IvRankRow } from '../../shared/iv-metrics-contracts';

const LIVE = process.argv.includes('--live');

let checks = 0;
let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  checks++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

const bar = (d: string): { x: Date } => {
  const [y, m, dd] = d.split('-').map(Number);
  return { x: new Date(y, m - 1, dd) };
};
const datePt = (d: string): Date => bar(d).x;

const rankRow = (symbol: string, over: Partial<IvRankRow> = {}): IvRankRow => ({
  symbol,
  asOfDate: '2026-11-27',
  ivN30: 35, ivN60: 55, ivN180: 160, ivN360: 250,
  ivRank30: 40, ivRank60: 50, ivRank180: 60, ivRank360: 70,
  ivPct30: 41, ivPct60: 51, ivPct180: 61, ivPct360: 71,
  updatedAt: '2026-11-28T03:02:18.000Z',
  ...over,
});

const earn = (
  date: string,
  timing: 'am' | 'pm',
  eps: { estimate: number | null; actual: number | null } = { estimate: 0.57, actual: 0.66 },
): EarningsResult => ({
  symbol: 'QQQ',
  year: 2025,
  quarter: 4,
  eps,
  report: { date, timing, verified: true },
});

async function dryLeg(): Promise<void> {
  console.log('── dry: contract-shape asserts through real FE seams ──');

  const {
    intersectRankRows, compareRows,
  } = await import('../../src/app/features/savant-trader/stores/iv-rank.store');
  const {
    IV_RANK_COLUMNS, ivRankCellText, ivRankRowDeepLink,
  } = await import('../../src/app/features/savant-trader/pages/iv-rank/iv-rank.component');
  const { iv30Points, earningsMarkerInputs } = await import(
    '../../src/app/features/savant-trader/utils/chart-indicators/iv-overlay'
  );
  const {
    resolveEarningsMarkers, EARNINGS_MARKER_Y,
  } = await import(
    '../../src/app/features/shared/components/flex-chart/indicators/earnings-markers.indicator'
  );

  // 1. Contract artifacts — windows + column registry.
  check('IV_RANK_WINDOWS', JSON.stringify(IV_RANK_WINDOWS) === '[30,60,180,360]');
  check('IV_RANK_COLUMNS = 1 + 3 per window',
    IV_RANK_COLUMNS.length === 1 + IV_RANK_WINDOWS.length * 3,
    `${IV_RANK_COLUMNS.length} cols`);
  for (const w of IV_RANK_WINDOWS) {
    const rank = IV_RANK_COLUMNS.find((c) => c.field === `ivRank${w}`)!;
    const pct = IV_RANK_COLUMNS.find((c) => c.field === `ivPct${w}`)!;
    const n = IV_RANK_COLUMNS.find((c) => c.field === `ivN${w}`)!;
    check(
      `ivRank${w} gates ivN${w}>=2`,
      rank.gateNField === `ivN${w}` && rank.gateMinN === 2,
    );
    check(
      `ivPct${w} gates ivN${w}>0`,
      pct.gateNField === `ivN${w}` && pct.gateMinN === 1,
    );
    check(`ivN${w} ungated`, n.gateNField === undefined && n.gateMinN === undefined);
  }

  // 2. ivN-gate semantics — the contract: rank trustworthy iff ivN>=2,
  //    pct iff ivN>0; absent keys and sub-floor values render '—', never 0.
  const r30 = IV_RANK_COLUMNS.find((c) => c.field === 'ivRank30')!;
  const p30 = IV_RANK_COLUMNS.find((c) => c.field === 'ivPct30')!;
  const n30 = IV_RANK_COLUMNS.find((c) => c.field === 'ivN30')!;
  check('rank below ivN>=2 → —',
    ivRankCellText({ ...rankRow('A', { ivN30: 1 }), symbol: 'A' }, r30) === '—');
  check('pct below ivN>0 → —',
    ivRankCellText({ ...rankRow('A', { ivN30: 0 }), symbol: 'A' }, p30) === '—');
  check('rank at floor renders', ivRankCellText(rankRow('A'), r30) === '40');
  check('absent key → —', ivRankCellText({ symbol: 'A' }, r30) === '—');
  check('ivN renders raw', ivRankCellText(rankRow('A'), n30) === '35');
  check('non-integer formats .1',
    ivRankCellText({ ...rankRow('A', { ivRank30: 40.25 }), symbol: 'A' }, r30) === '40.3');

  // 3. Intersect — members ∩ snapshot, canonical casing, drops both ways.
  const inter = intersectRankRows(
    [{ ...rankRow('zzz'), symbol: 'zzz' }, rankRow('AAA'), rankRow('NOTMEMBER')],
    ['AAA', 'ZZZ', 'NOROW'],
  );
  check('intersect keeps member∩snapshot only',
    JSON.stringify(inter.map((r) => r.symbol)) === '["AAA","ZZZ"]',
    JSON.stringify(inter.map((r) => r.symbol)));
  check('non-member snapshot row dropped', !inter.some((r) => r.symbol === 'NOTMEMBER'));
  check('display rows carry member casing not wire casing',
    inter.find((r) => r.symbol === 'ZZZ')?.ivRank360 === 70);

  // 4. Sort seam — missing sorts last; dir flips order.
  const a = rankRow('AAA'), b = rankRow('BBB', { ivRank360: 99 }), missing = rankRow('ZZZ', { ivRank360: undefined });
  check('compareRows desc orders high first',
    compareRows(b, a, 'ivRank360', 'desc') < 0);
  check('compareRows asc orders low first',
    compareRows(b, a, 'ivRank360', 'asc') > 0);
  check('missing value sorts last both dirs',
    compareRows(missing, a, 'ivRank360', 'asc') > 0 &&
    compareRows(missing, a, 'ivRank360', 'desc') > 0);
  check('symbol sort is case-insensitive',
    compareRows(rankRow('aaa'), rankRow('BBB'), 'symbol', 'asc') < 0);

  // 5. ?iv=1 deep-link — emitted args vs the consume-side contract
  //    (`params.get('iv') === '1'` in chart-view).
  const link = ivRankRowDeepLink('QQQ');
  check('deep-link carries symbol + iv=1',
    link.symbol === 'QQQ' && link.iv === 1 && String(link.iv) === '1');

  // 6. Earnings converter — EarningsResult field set round-trips; label
  //    carries date + timing + quarter + EPS segment.
  const inputs = earningsMarkerInputs([earn('2026-01-28', 'pm'), earn('2026-01-29', 'am', { estimate: null, actual: null })]);
  check('label = date · timing · quarter · EPS',
    inputs[0].label === '2026-01-28 · PM · Q4 2025 · EPS $0.66 (est $0.57)',
    inputs[0].label);
  check('null EPS → no segment',
    inputs[1].label === '2026-01-29 · AM · Q4 2025',
    inputs[1].label);
  check('input x is a Date at report-date midnight',
    inputs[0].x instanceof Date && inputs[0].x.getTime() === datePt('2026-01-28').getTime());
  check('input timing preserved', inputs[0].timing === 'pm');

  // 7. Marker resolution — am→report bar, pm→next bar, last-bar pm skipped.
  const bars = ['2026-01-26', '2026-01-27', '2026-01-28', '2026-01-29', '2026-01-30'].map(bar);
  const markers = resolveEarningsMarkers(bars, [
    { x: datePt('2026-01-28'), timing: 'am', label: 'am' },
    { x: datePt('2026-01-28'), timing: 'pm', label: 'pm' },
    { x: datePt('2026-01-30'), timing: 'pm', label: 'lastbar' },
  ]);
  check('am lands on report bar', markers.find((m) => m.label === 'am')?.index === 2);
  check('pm lands on next trading bar', markers.find((m) => m.label === 'pm')?.index === 3);
  check('pm on last bar is skipped (cannot land honestly)',
    !markers.some((m) => m.label === 'lastbar'));
  check('every marker at EARNINGS_MARKER_Y',
    markers.every((m) => m.y === EARNINGS_MARKER_Y && EARNINGS_MARKER_Y === 0.05));

  // 8. iv30Points — IvMetricsRow field set; absent iv30 dropped (gap, not 0).
  const rows: IvMetricsRow[] = [
    { date: '2026-01-27', iv30: 0.22 },
    { date: '2026-01-28' },                 // absent iv30
    { date: '2026-01-26', iv30: 0.25 },     // out of order input
    { date: '2026-01-29', iv30: 0.30 },
  ];
  const pts = iv30Points(rows);
  check('iv30Points drops rows without iv30', pts.length === 3, `${pts.length} pts`);
  check('iv30Points sorts by date',
    pts.every((p, i) => i === 0 || p.x.getTime() > pts[i - 1].x.getTime()));
  check('point y is the raw decimal (0.24 ≈ 24%, never transformed)',
    pts[0].y === 0.25 && pts[2].y === 0.30);
}

// ── --live ───────────────────────────────────────────────────────────────────

function isAllowlistGap(e: unknown): boolean {
  const s = (e as { status?: number })?.status;
  return s === 401 || s === 403;
}

const RH_EXECUTOR = 'http://127.0.0.1:3456/api/rh/tools';

async function liveLeg(): Promise<void> {
  console.log('── live: real SA calls (ADC) + Firestore lists + local RH executor ──');

  const { callPartnerIvRank, callPartnerIvMetrics } = await import(
    '../../functions/src/iv-metrics-proxy'
  );
  const { db } = await import('../../functions/src/firebase-admin-init');
  const { ST_SYMBOL_LISTS_ROOT } = await import(
    '../../functions/src/common/st-collections'
  );
  const { intersectRankRows } = await import(
    '../../src/app/features/savant-trader/stores/iv-rank.store'
  );
  const { iv30Points } = await import(
    '../../src/app/features/savant-trader/utils/chart-indicators/iv-overlay'
  );

  // 9. getIvRank — real upstream call.
  let liveRankRows: IvRankRow[] = [];
  try {
    const res = await callPartnerIvRank({ sort: 'ivRank360', dir: 'desc', minN: 20 });
    const rows = (res as { rows?: IvRankRow[] }).rows ?? [];
    liveRankRows = rows;
    check('live rank rows > 0', rows.length > 0, `${rows.length} rows`);
    check('rank rows carry symbol + ivN{W} numbers + asOfDate',
      rows.every((r) =>
        typeof r.symbol === 'string' &&
        typeof r.ivN30 === 'number' && typeof r.ivN60 === 'number' &&
        typeof r.ivN180 === 'number' && typeof r.ivN360 === 'number' &&
        typeof r.asOfDate === 'string'));
  } catch (e) {
    check('live getIvRank', false,
      isAllowlistGap(e)
        ? 'upstream allowlist gap — SA-side, not a code defect'
        : `${(e as Error).name}: ${(e as Error).message}`);
  }

  // 10. PRIMARY∪SECONDARY memberships → the real intersect on real data.
  //     Lists are per-user docs `{userId}_{key}` (+ bare legacy docs) —
  //     take the userId with the largest union (the interactive owner).
  try {
    const snap = await db
      .collection(ST_SYMBOL_LISTS_ROOT)
      .where('key', 'in', ['PRIMARY', 'SECONDARY'])
      .get();
    const byUser = new Map<string, Set<string>>();
    for (const d of snap.docs) {
      const data = d.data() as { userId?: string; key?: string; symbols?: unknown };
      const owner = typeof data.userId === 'string' && data.userId ? data.userId : '(legacy)';
      const set = byUser.get(owner) ?? new Set<string>();
      for (const s of Array.isArray(data.symbols) ? data.symbols : []) {
        if (typeof s === 'string') set.add(s.trim().toUpperCase());
      }
      byUser.set(owner, set);
    }
    const members = [...byUser.values()].reduce((a, b) => (b.size > a.size ? b : a), new Set<string>());
    check('list members loaded (PRIMARY∪SECONDARY)',
      members.size > 0, `${members.size} members across ${snap.size} list docs`);
    const display = intersectRankRows(liveRankRows, [...members].sort());
    check('live intersect non-empty (members ∩ snapshot render)',
      display.length > 0, `${display.length} display rows`);
  } catch (e) {
    check('live intersect', false, `${(e as Error).name}: ${(e as Error).message}`);
  }

  // 11. getIvMetrics — QQQ ~90d, iv30 only; fed through the FE converter.
  try {
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const res = await callPartnerIvMetrics({ symbol: 'QQQ', from, to, metrics: ['iv30'] });
    const rows = (res as { rows?: IvMetricsRow[] }).rows ?? [];
    check('live metrics rows > 0', rows.length > 0, `${rows.length} rows`);
    check('every row carries date + numeric iv30',
      rows.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && typeof r.iv30 === 'number'));
    const pts = iv30Points(rows);
    check('iv30Points over live rows = row count (all iv30 present)',
      pts.length === rows.length, `${pts.length} pts`);
  } catch (e) {
    check('live getIvMetrics', false,
      isAllowlistGap(e)
        ? 'upstream allowlist gap — SA-side, not a code defect'
        : `${(e as Error).name}: ${(e as Error).message}`);
  }

  // 12. get_earnings_results — local RH MCP executor (the upstream the
  //     deployed rhApi proxies; same transport as the #1304 live script).
  //     AAPL for rows>0 (QQQ is an ETF — success with results[] empty is
  //     the documented zero-earnings contract, asserted below it).
  try {
    const res = await fetch(`${RH_EXECUTOR}/get_earnings_results`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args: { symbol: 'AAPL' } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      check('live earnings http', false, `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    } else {
      const body = (await res.json()) as {
        success?: boolean;
        error?: string;
        parsed?: { data?: { results?: unknown[] } };
      };
      check('earnings tool success', body.success === true, body.error ?? '');
      const results = body.parsed?.data?.results ?? [];
      check('earnings results[] rows', results.length > 0, `${results.length} rows`);
      check('rows carry report{date, timing∈am|pm} + eps + year/quarter — the client parse surface',
        (results as Array<Record<string, unknown>>).every((r) => {
          const report = r['report'] as Record<string, unknown> | undefined;
          const eps = r['eps'] as Record<string, unknown> | undefined;
          return (
            typeof report?.['date'] === 'string' &&
            (report['timing'] === 'am' || report['timing'] === 'pm') &&
            typeof eps === 'object' &&
            'estimate' in (eps ?? {}) && 'actual' in (eps ?? {}) &&
            typeof r['year'] === 'number' && typeof r['quarter'] === 'number'
          );
        }));
    }
  } catch (e) {
    check('live earnings', false,
      `RH MCP executor unreachable at ${RH_EXECUTOR} — start it and re-run ` +
      `(${(e as Error).message})`);
  }

  // 13. Zero-earnings contract — an ETF symbol returns success with an
  //     empty results[] (AC3: silent, not an error).
  try {
    const res = await fetch(`${RH_EXECUTOR}/get_earnings_results`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args: { symbol: 'QQQ' } }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json()) as {
      success?: boolean; parsed?: { data?: { results?: unknown[] } };
    };
    check('QQQ (ETF) → success:true, empty results[] — zero-earnings is silent',
      res.ok && body.success === true &&
      Array.isArray(body.parsed?.data?.results) &&
      body.parsed.data.results.length === 0);
  } catch (e) {
    check('live zero-earnings', false, `${(e as Error).message}`);
  }
}

async function main(): Promise<void> {
  await dryLeg();
  if (LIVE) await liveLeg();
  console.log(`\n${checks} checks, ${failures} failures${LIVE ? ' (live)' : ' (dry)'}`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
