/**
 * indicator-lib-2017-emit-all-candidates.ts — post-deploy census for the
 * emit-all-candidates widening (task #2017, Blueprint #2014, Thread #1996,
 * Topic #261).
 *
 * #2016 changed `emitZoneSignals` to persist EVERY signal candidate —
 * emitted ∪ suppressed (the IBS partition is display-only classification
 * on the records path now) — and stamps `indicators.ibsVersion =
 * IBS_ALGO_VERSION` on every new `st-signals` doc. This script audits the
 * live corpus against that contract:
 *
 *   - SELF-TEST (offline, FAIL-loud): fabricated zone fixtures fire a
 *     suppressed-class LONG (close at bar low → ibs ≈ 0 < T) and a
 *     suppressed-class SHORT (close at bar high → ibs ≈ 1 > 1−T) through
 *     the real `detectAllStTrendRiderSignals` emit path — both MUST still
 *     produce stamped ZoneSignals. Pre-#2016 emitted-only code yields
 *     zero output for both, so a reverted emit can never print all-PASS.
 *     A third leg pins the doc-side re-derivation predicate against the
 *     canonical `partitionByIbs` on the same fixtures.
 *   - RECOMPUTE: per symbol, rebuild the V1/V2 candidate sets on the D/W/2D
 *     series exactly as the nightly `execute()` does (same normalizeBars,
 *     same fold, same detect calls) → expected signalType sets per
 *     (timeframe, barDate) plus the suppressed-class ground truth.
 *   - CENSUS: `st-signals` docs with `marketDate >= SINCE` (default today).
 *     a. stamp leg — `indicators.ibsVersion === IBS_ALGO_VERSION` on every
 *        doc asserted (per stamped doc; unstamped docs are pre-deploy
 *        corpus — the stamp itself is the deploy boundary).
 *     b. parity leg — per (timeframe,barDate) group containing a stamped
 *        doc, persisted signalTypes == recomputed emitted∪suppressed set
 *        (a missing suppressed-class member is the exact #2016 regression).
 *     c. re-derivation count — docs classified would-be-suppressed via
 *        `direction` + `indicators.ibs` + T=0.5 — the docs that exist only
 *        because of #2016.
 *   - EXPECT_LIVE=1 — post-deploy assertion mode: window docs exist and
 *     are ALL stamped, and formerly-suppressible docs are present whenever
 *     the recompute says suppressed candidates fired on persisted
 *     barDates. Default mode stays green pre-deploy so run-all doesn't
 *     break before the function ships (mirrors #1823's convention).
 *
 * Read-only — no ALLOW_PROD_WRITES needed.
 *
 * Usage:
 *   npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts
 *     run from functions/ — needs ADC (prod Firestore).
 *   SYMBOLS=SPY,QQQ,MSFT   override the default slice.
 *   SINCE=YYYY-MM-DD        marketDate floor for the audit window
 *                           (default: today's PT market date).
 *   EXPECT_LIVE=1           assert deploy has happened (post-deploy mode).
 *   PROJECT=rel-str         Firebase project override.
 *
 * PASS: every check prints PASS and the summary shows 0 failures.
 */

import 'dotenv/config';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { getCachedBarsFromSymbolData } from '../../src/st-cloud-function/data-loader';
import { getMarketDatePT } from '../../src/common/pt-date-utils';
import { StSignalDirection } from '../../src/st-cloud-function/signals';
import {
  normalizeBars,
  ibsFilterFromConfig,
  metadata,
  type DatedOHLCV,
} from '../../src/st-cloud-function/strategies/st-trend-rider/st-trend-rider.strategy';
import { detectAllStTrendRiderSignals } from '../../src/st-cloud-function/strategies/signal-detection';
import { detectZoneUptickCandidates } from '@st/signal-detect';
import { partitionByIbs } from '@st/signal-filter';
import { IBS_ALGO_VERSION } from '@st/ibs';
import { computeStTrendBands } from '@st/trend-bands';
import { computeStZone } from '@st/zone';
import { computeStZoneV2 } from '@st/zone-v2';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';
import { ST_SIGNALS_ROOT } from '../../src/common/st-collections';

const PROJECT_ID = process.env.PROJECT || 'rel-str';
const SYMBOLS = (process.env.SYMBOLS || 'SPY,QQQ,MSFT')
  .split(',')
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
// marketDate is PT-stamped (getMarketDatePT) — a UTC default would be one
// day ahead during the US evening, exactly when post-nightly runs happen.
const TODAY = getMarketDatePT();
const SINCE = process.env.SINCE || TODAY;
const EXPECT_LIVE = process.env.EXPECT_LIVE === '1';
const FULL_HISTORY = '9999-12-31';
// Same IBS ctx the nightly builds: ibsFilterFromConfig over the strategy's
// defaultConfig (currently {} → defaults). If defaultConfig ever gains
// ibsThreshold, the recompute + re-derivation track it instead of pinning
// a literal.
const IBS_CTX = ibsFilterFromConfig(metadata.defaultConfig);
const THRESHOLD = IBS_CTX.threshold ?? 0.5;
const TIMEFRAMES = ['D', 'W', '2D'] as const;
type Tf = (typeof TIMEFRAMES)[number];
const TREND_RIDER_TYPE = /_ST_TREND_RIDER_/;

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

/**
 * Doc-side re-derivation of the emitted/suppressed classification —
 * mirrors partitionByIbs semantics exactly (long: suppressed iff ibs < T;
 * short: suppressed iff ibs > 1−T+EPS; null/undefined ibs → emitted
 * pass-through). The census counts docs that would have been dropped
 * pre-#2016.
 *
 * Direction vocabularies differ by source: candidates/ZoneSignal.action
 * carry the StSignalDirection enum ('LONG'/'SHORT') while persisted docs
 * store the normalized TradeSide ('long'/'short') — normalize here so both
 * domains classify correctly.
 */
function wouldBeSuppressed(
  direction: string | undefined,
  ibs: number | null | undefined,
  threshold = THRESHOLD,
): boolean {
  if (typeof ibs !== 'number' || !Number.isFinite(ibs)) return false;
  const d = direction?.toLowerCase();
  if (d === 'long') return ibs < threshold;
  if (d === 'short') return ibs > 1 - threshold + Number.EPSILON;
  return false;
}

interface SignalDoc {
  signalType?: string;
  timeframe?: string;
  direction?: string;
  barDate?: string;
  marketDate?: string;
  indicators?: Record<string, number | string | null>;
}

async function main(): Promise<number> {
  console.log(
    `#2017 emit-all-candidates census — symbols: ${SYMBOLS.join(', ')} ` +
      `(project ${PROJECT_ID}, marketDate >= ${SINCE}${EXPECT_LIVE ? ', EXPECT_LIVE' : ''})\n`,
  );

  // ── Self-test (offline, FAIL-loud) ────────────────────────────────────
  // Fabricated zone fixtures through the REAL emit path — no zone engine
  // involved, so the firing is deterministic. A reverted emitted-only emit
  // returns [] for the suppressed fixtures → this leg can never pass
  // vacuously.
  const mkBars = (last: { high: number; low: number; close: number }) => [
    { open: 100, high: 101, low: 99, close: 100.5, volume: 0, date: '2026-12-16' },
    { open: 100, high: 101, low: 99, close: 99.2, volume: 0, date: '2026-12-17' },
    { open: 100, high: last.high, low: last.low, close: last.close, volume: 0, date: '2026-12-18' },
  ];
  // Self-test ctx pins `now` AFTER the fixture dates — without it, running
  // on 2026-12-18 before 12:00 ET makes the last bar "developing" → ibs
  // undefined → suppressed legs can't fire (flakes loud, but flakes).
  const SELF_CTX = { ...IBS_CTX, now: new Date('2026-12-20T12:00:00Z') };
  {
    // Long uptick at index 2 (zone 2→1→3, window>0), close at bar low.
    const bars = mkBars({ high: 106, low: 99, close: 99.4 });
    const out = detectAllStTrendRiderSignals([2, 1, 3], [2, 1, 3], bars, 'V1', 'D', SELF_CTX);
    const sig = out.find((s) => s.signalType === 'D_ST_TREND_RIDER_V1_LONG');
    check('self-test: suppressed-class LONG still emits a record',
      sig !== undefined, `got: ${out.map((s) => s.signalType).join(', ') || 'nothing'}`);
    check('self-test: suppressed LONG carries failing ibs + ibsVersion stamp',
      typeof sig?.indicators?.ibs === 'number' && (sig.indicators.ibs as number) < THRESHOLD
        && sig?.indicators?.ibsVersion === IBS_ALGO_VERSION,
      `ibs=${sig?.indicators?.ibs} ibsVersion=${sig?.indicators?.ibsVersion}`);
    check('self-test: doc re-derivation agrees with canonical partition (LONG fixture)',
      wouldBeSuppressed('long', sig?.indicators?.ibs as number | null)
        && partitionByIbs(
          detectZoneUptickCandidates([2, 1, 3], [2, 1, 3], 'V1', 'D'),
          bars, 'D', SELF_CTX,
        ).suppressed.length === 1);
  }
  {
    // Short downtick at index 2 (zone -2→-1→-3, window<0), close at bar high.
    const bars = mkBars({ high: 106, low: 99, close: 105.6 });
    const out = detectAllStTrendRiderSignals([-2, -1, -3], [-2, -1, -3], bars, 'V1', 'D', SELF_CTX);
    const sig = out.find((s) => s.signalType === 'D_ST_TREND_RIDER_V1_SHORT');
    check('self-test: suppressed-class SHORT still emits a record',
      sig !== undefined, `got: ${out.map((s) => s.signalType).join(', ') || 'nothing'}`);
    check('self-test: suppressed SHORT carries failing ibs + ibsVersion stamp',
      typeof sig?.indicators?.ibs === 'number' && (sig.indicators.ibs as number) > 1 - THRESHOLD
        && sig?.indicators?.ibsVersion === IBS_ALGO_VERSION,
      `ibs=${sig?.indicators?.ibs} ibsVersion=${sig?.indicators?.ibsVersion}`);
    check('self-test: doc re-derivation agrees with canonical partition (SHORT fixture)',
      wouldBeSuppressed('short', sig?.indicators?.ibs as number | null)
        && partitionByIbs(
          detectZoneUptickCandidates([-2, -1, -3], [-2, -1, -3], 'V1', 'D'),
          bars, 'D', SELF_CTX,
        ).suppressed.length === 1);
  }
  {
    // Emitted-class control: same long firing, close at bar HIGH → ibs≥T.
    const bars = mkBars({ high: 106, low: 99, close: 105.8 });
    const out = detectAllStTrendRiderSignals([2, 1, 3], [2, 1, 3], bars, 'V1', 'D', SELF_CTX);
    const sig = out.find((s) => s.signalType === 'D_ST_TREND_RIDER_V1_LONG');
    check('self-test: emitted-class LONG emits and re-derives as emitted',
      sig !== undefined && !wouldBeSuppressed('long', sig.indicators?.ibs as number | null),
      `ibs=${sig?.indicators?.ibs}`);
  }
  {
    // Boundary pin — the predicate's real call sites feed the UPPERCASE
    // StSignalDirection enum (ZoneSignal.action) and lowercase persisted
    // direction; both must classify (a case-only match on 'long'/'short'
    // would silently zero every suppressible count — review F-1).
    check('self-test: wouldBeSuppressed accepts the uppercase StSignalDirection enum',
      wouldBeSuppressed(StSignalDirection.LONG, THRESHOLD - 0.01)
        && wouldBeSuppressed(StSignalDirection.SHORT, 1 - THRESHOLD + 0.01)
        && !wouldBeSuppressed(StSignalDirection.LONG, THRESHOLD)
        && !wouldBeSuppressed(StSignalDirection.SHORT, 1 - THRESHOLD));
  }
  console.log('');

  if (getApps().length === 0) initializeApp({ projectId: PROJECT_ID });
  const db = getFirestore();

  let windowDocs = 0;
  let stampedDocs = 0;
  let unstampedDocs = 0;
  let suppressibleDocs = 0;
  let expectedSuppressibleAtPersistedBars = 0;
  let stampedMissingIbs = 0;

  for (const symbol of SYMBOLS) {
    const { dailyBars, weeklyBars } = await getCachedBarsFromSymbolData(symbol, FULL_HISTORY);
    check(`${symbol}: series loaded`, dailyBars.length >= 45, `${dailyBars.length} daily`);
    if (dailyBars.length < 45) continue;

    // ── Recompute: same normalize + fold + detect the nightly runs ─────
    // The fold feeds RAW cached bars ({d,o,h,l,c}) exactly like execute()'s
    // foldToTwoDay field-map — if the cache ever ships long-form bars this
    // diverges (same prior-art assumption as #1823).
    // CAUSALITY ASSUMPTION: zone/bands at bar i depend only on bars ≤ i, so
    // a full-history recompute reproduces the candidates the nightly saw
    // when barDate was its last bar. The one exception is the CURRENT last
    // bar — still mutable intraday — so parity skips those groups below.
    const series: Partial<Record<Tf, DatedOHLCV[]>> = {
      D: normalizeBars(dailyBars),
      W: normalizeBars(weeklyBars ?? []),
      '2D': normalizeBars(aggregateDailyToTwoDay(dailyBars)),
    };
    const expected = new Map<string, Set<string>>();
    const expectedSuppressed = new Map<string, Set<string>>();
    const lastBarLine: string[] = [];
    const mutableBarDates = new Set<string>();
    let missingIndex = 0;
    for (const tf of TIMEFRAMES) {
      const ohlcv = series[tf] ?? [];
      if (ohlcv.length < 45) {
        lastBarLine.push(`${tf}:<45`);
        continue;
      }
      const lastDate = ohlcv[ohlcv.length - 1]?.date;
      if (lastDate) mutableBarDates.add(`${tf}|${lastDate}`);
      const bands = computeStTrendBands(ohlcv);
      const z1 = computeStZone(ohlcv, bands).zone;
      const z2 = computeStZoneV2(ohlcv, bands).zone;
      const all = [
        ...detectAllStTrendRiderSignals(z1, z1, ohlcv, 'V1', tf, IBS_CTX),
        ...detectAllStTrendRiderSignals(z2, z2, ohlcv, 'V2', tf, IBS_CTX),
      ];
      let lastEmitted = 0;
      let lastSuppressed = 0;
      for (const s of all) {
        if (typeof s.index !== 'number') {
          missingIndex++; // index is set by toZoneSignal — absent = emit-path drift; fail loud below
          continue;
        }
        const barDate = ohlcv[s.index]?.date;
        if (!barDate) continue;
        const key = `${tf}|${barDate}`;
        (expected.get(key) ?? expected.set(key, new Set()).get(key)!).add(s.signalType);
        if (wouldBeSuppressed(s.action, s.indicators?.ibs as number | null)) {
          (expectedSuppressed.get(key) ?? expectedSuppressed.set(key, new Set()).get(key)!).add(s.signalType);
        }
        if (s.index === ohlcv.length - 1) {
          if (wouldBeSuppressed(s.action, s.indicators?.ibs as number | null)) lastSuppressed++;
          else lastEmitted++;
        }
      }
      lastBarLine.push(`${tf}:${lastEmitted}e/${lastSuppressed}s`);
    }
    check(`${symbol}: every recomputed signal carries its bar index`, missingIndex === 0, `${missingIndex}`);

    // ── Census: persisted docs in the audit window ──────────────────────
    const snap = await db.collection(ST_SIGNALS_ROOT).where('symbol', '==', symbol).get();
    const docs = snap.docs
      .map((d) => d.data() as SignalDoc)
      .filter((d) => typeof d.marketDate === 'string' && d.marketDate >= SINCE);
    // Scope to the Trend Rider family — the emit path under audit. A doc
    // from another signal family sharing (tf,barDate) would false-FAIL
    // the parity leg; count them informationally instead.
    const trDocs = docs.filter((d) => TREND_RIDER_TYPE.test(d.signalType ?? ''));
    const nonTr = docs.length - trDocs.length;
    const groups = new Map<string, SignalDoc[]>();
    let symStamped = 0;
    let symUnstamped = 0;
    let symSuppressible = 0;
    for (const d of trDocs) {
      const stamped = d.indicators?.ibsVersion === IBS_ALGO_VERSION;
      if (stamped) {
        symStamped++;
        if (!d.indicators || !('ibs' in d.indicators)) stampedMissingIbs++;
      } else {
        symUnstamped++;
      }
      if (stamped && wouldBeSuppressed(d.direction, d.indicators?.ibs as number | null)) symSuppressible++;
      const key = `${d.timeframe ?? '?'}|${d.barDate ?? '?'}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(d);
    }
    windowDocs += trDocs.length;
    stampedDocs += symStamped;
    unstampedDocs += symUnstamped;
    suppressibleDocs += symSuppressible;

    // Parity per group containing a stamped doc — pre-#2016 corpus (all
    // unstamped) is legacy and not held to the widened contract. Groups on
    // the CURRENT last bar are skipped: that bar is still mutating
    // intraday, so the recompute can't reproduce persist-time state.
    for (const [key, members] of groups) {
      if (!members.some((d) => d.indicators?.ibsVersion === IBS_ALGO_VERSION)) continue;
      if (!TIMEFRAMES.includes(key.split('|')[0] as Tf)) {
        // No non-D/W/2D emit path exists — a stamped doc here is an anomaly
        // (wrong-timeframe write), not a skip.
        check(`${symbol} ${key}: stamped doc on a timeframe the strategy never emits`,
          false, `${members.length} doc(s)`);
        continue;
      }
      if (mutableBarDates.has(key)) {
        console.log(`  ····  ${symbol} ${key}: last bar still developing — parity deferred (${members.length} doc(s))`);
        continue;
      }
      const persisted = new Set(members.map((d) => d.signalType ?? ''));
      const exp = expected.get(key);
      const same = exp !== undefined
        && persisted.size === exp.size
        && [...persisted].every((t) => exp.has(t));
      expectedSuppressibleAtPersistedBars += expectedSuppressed.get(key)?.size ?? 0;
      check(`${symbol} ${key}: persisted == recomputed emitted∪suppressed`,
        same,
        `persisted {${[...persisted].join(',')}} vs expected {${[...(exp ?? [])].join(',') || 'barDate not reproducible'}}`);
    }

    console.log(
      `  ····  ${symbol}: window ${trDocs.length} TR doc(s) — stamped ${symStamped}, unstamped ${symUnstamped}, ` +
      `would-be-suppressed ${symSuppressible}${nonTr ? ` (+${nonTr} non-TR doc(s) out of scope)` : ''} ` +
      `| last-bar candidates ${lastBarLine.join(' ')}\n`,
    );
  }

  // ── Window-level legs ─────────────────────────────────────────────────
  check('every stamped doc carries the indicators.ibs field (null allowed — pass-through class)',
    stampedMissingIbs === 0, `${stampedMissingIbs} stamped doc(s) missing ibs`);

  if (EXPECT_LIVE) {
    check('EXPECT_LIVE: window has post-deploy docs', windowDocs > 0, `${windowDocs} docs`);
    check('EXPECT_LIVE: every window doc stamped ibsVersion', unstampedDocs === 0,
      `${unstampedDocs}/${windowDocs} unstamped`);
    check('EXPECT_LIVE: suppressible docs cover every recompute-expected suppressed member',
      suppressibleDocs >= expectedSuppressibleAtPersistedBars,
      `expected ${expectedSuppressibleAtPersistedBars} suppressed member(s), got ${suppressibleDocs}`);
  } else {
    console.log(
      `  ····  corpus: ${windowDocs} window doc(s) — ${stampedDocs} stamped, ${unstampedDocs} unstamped, ` +
      `${suppressibleDocs} would-be-suppressed (stamped only)\n` +
      `        0 stamped expected until emit-all deploys + nightly fires — rerun with EXPECT_LIVE=1 post-deploy`,
    );
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  return fail === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error(e);
  process.exit(1);
});
