import { logger } from 'firebase-functions/v2';
import { FieldValue } from 'firebase-admin/firestore';
import { callPartnerTimeSeries, type PartnerInterval } from '../partner-proxy';
import { persistWarning } from '../logging/warn';
import { ENABLE_CONSOLE_LOGGING, RsCloudFunctionName, RS_SYMBOL_CACHE_COLLECTION, RS_SYMBOL_CACHE_SYMBOLS_SUBCOL } from './webhooks-config';
import { db } from '../firebase-admin-init';
import { isValidPrice } from '../common/market-data-types';
import { wickFlagEntries, isFlagEntry } from '../symbol-data-sync/symbol-data-bar-helpers';
import { effectiveClose, findPrevTradingBar, isWeekendDay } from './rs-bars';

export type PartnerBar = {
  d?: string;
  t?: number;
  ac?: number;
  c?: number;
  pc?: number;
  cp?: number;
  ip?: number;
  ipc?: number;
  it?: string;
};

export interface RsSymbolCacheDoc {
  dailyBars: PartnerBar[] | null;
  weeklyBars: PartnerBar[] | null;
  monthlyBars: PartnerBar[] | null;
  fetchedAt: FirebaseFirestore.Timestamp;
  runId?: string;
}

/** Range-based options for historical windows.
 *
 *  New call sites should prefer explicit `from`/`to` only.
 *
 *  All callers must resolve any duration presets (e.g. "last N days" or
 *  "N years back") into explicit calendar windows before constructing this
 *  options object.
 */
export interface FetchRangeOptions {
  interval?: PartnerInterval;
  from: string;      // YYYY-MM-DD UTC
  to: string;        // YYYY-MM-DD UTC
  adjusted?: boolean;
  runId?: string;    // caller's run id — stamped onto corruption warn-logs (#2057)
}

async function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

export interface FetchDailyBarsDeps {
  fetcher?: typeof callPartnerTimeSeries;
  warn?: typeof persistWarning;
}

export async function fetchDailyBarsRange(
  symbol: string,
  opts: FetchRangeOptions,
  deps?: FetchDailyBarsDeps,
): Promise<PartnerBar[]> {
  const interval: PartnerInterval = opts.interval ?? 'DAILY';

  // Call partner API for the explicit [from,to] window provided by the caller.
  const fromIso = String(opts.from).slice(0, 10);
  const toIso = String(opts.to).slice(0, 10);

  const req: any = {
    symbol,
    interval,
    from: fromIso,
    to: toIso,
    adjusted: opts.adjusted ?? true,
  };

  let data: any;
  try {
    data = await (deps?.fetcher ?? callPartnerTimeSeries)(req);
  } catch (e: any) {
    logger.error('callPartnerTimeSeries_failed', {
      symbol,
      interval,
      from: fromIso,
      to: toIso,
      message: e?.message,
      status: e?.response?.status,
      statusText: e?.response?.statusText,
      url: e?.response?.url,
    });
    throw e;
  }

  if (ENABLE_CONSOLE_LOGGING) {
    const rawBars = Array.isArray(data?.bars) ? data.bars : [];
    logger.info(
      `partner_timeseries_raw_payload symbol=${symbol} interval=${interval} from=${fromIso} to=${toIso} bars=${rawBars.length}`,
      {
        symbol,
        interval,
        from: fromIso,
        to: toIso,
        limit: (req as any).limit,
        barsCount: rawBars.length,
        // bars: rawBars,
      },
    );
  }

  const bars = Array.isArray(data?.bars) ? data.bars : [];
  if (bars.length > 0) {
    if (ENABLE_CONSOLE_LOGGING) {
      const firstT = Number((bars as any[])[0]?.t);
      const lastT = Number((bars as any[])[(bars as any[]).length - 1]?.t);
      const firstDay = Number.isFinite(firstT) ? new Date(firstT).toISOString().slice(0, 10) : undefined;
      const lastDay = Number.isFinite(lastT) ? new Date(lastT).toISOString().slice(0, 10) : undefined;
      logger.info(
        `partner_timeseries_response symbol=${symbol} interval=${interval} from=${fromIso} to=${toIso} bars=${(bars as any[]).length} firstDay=${firstDay || 'n/a'} lastDay=${lastDay || 'n/a'}`,
        {
          symbol,
          interval,
          from: fromIso,
          to: toIso,
          bars: (bars as any[]).length,
          firstDay,
          lastDay,
        },
      );
    }
    try {
      for (const b of bars as any[]) {
        const day = String(b?.d || '');
        if (!day) continue;
        const todayClose = effectiveClose(b);
        const cp = Number(b?.cp);
        const issues: string[] = [];
        if (!isValidPrice(todayClose)) issues.push('close_nonpositive_or_nonfinite');
        if (!Number.isFinite(cp) && isValidPrice(todayClose)) issues.push('cp_nonfinite');
        if (issues.length) {
          try {
            await (deps?.warn ?? persistWarning)('sa_bar_anomaly', {
              function: RsCloudFunctionName.PROCESS_DATA_READY,
              symbol,
              day,
              issues,
              window: { from: fromIso, to: toIso },
            });
          } catch {}
        }
      }
    } catch {}

    try {
      const cutoff = '2025-12-26';
      const tailBars = (bars as any[]).filter((b) => typeof b?.d === 'string' && b.d >= cutoff);
      if (tailBars.length > 0 && ENABLE_CONSOLE_LOGGING) {
        logger.info('partner_timeseries_tail_bars_from_cutoff', {
          symbol,
          interval,
          from: fromIso,
          to: toIso,
          cutoff,
          tailCount: tailBars.length,
          // tailBars,
        });
      }
    } catch {}
  } else {
    logger.info('partner_timeseries_response_empty', {
      symbol,
      interval,
      from: fromIso,
      to: toIso,
      bars: 0,
    });
  }

  // Positional scans (prev-close, pct-by-day) are order-dependent — sort
  // for every interval, not just DAILY (#1965 review).
  if (bars.length > 0) {
    bars.sort((a: any, b: any) => String(a?.d || '').localeCompare(String(b?.d || '')));
  }

  // Apply DAILY normalization
  if (interval === 'DAILY' && bars.length > 0) {
    let derivedCount = 0;
    for (let i = 0; i < bars.length; i++) {
      const curr = bars[i] as any;
      const day = String(curr?.d || '');
      if (!day || isWeekendDay(day)) continue;
      const prev = findPrevTradingBar(bars, i);
      const todayClose = effectiveClose(curr);
      const prevClose = effectiveClose(prev);
      if (isValidPrice(todayClose) && isValidPrice(prevClose)) {
        if (!Number.isFinite(Number(curr?.cp))) {
          curr.cp = Number((((todayClose - prevClose) / prevClose) * 100).toFixed(6));
          derivedCount++;
        }
        if (!Number.isFinite(Number(curr?.ch))) {
          curr.ch = Number((todayClose - prevClose).toFixed(6));
        }
        if (!Number.isFinite(Number(curr?.pc))) {
          curr.pc = Number(prevClose.toFixed(6));
        }
      }
    }
    if (derivedCount > 0) logger.info('partner_timeseries_derived_cp', { symbol, interval, derivedCount });
  }

  // Drop bars with no usable close AND no usable intraday price — SA's
  // 0.0001 placeholder rows carry no data (#1965). A real `ac` or `ip`
  // rescues the bar (same rescue semantics as normalizeBar, #1955);
  // effectiveClose checks ac and c independently so a placeholder `ac`
  // can't shadow a real `c`.
  const usable = (bars as PartnerBar[]).filter(
    (b) => isValidPrice(effectiveClose(b)) || isValidPrice(b?.ip),
  );
  if (usable.length !== bars.length) {
    logger.warn('symbol_fetch_bars_dropped', {
      symbol,
      interval,
      from: fromIso,
      to: toIso,
      dropped: bars.length - usable.length,
    });
  }

  // Wick sanity on this ingest surface too — #1938 stored OhlcBar via
  // normalizeBar, but the rs-symbol-cache path kept raw PartnerBars and
  // propagated corrupt o/h/l silently (m7). Flag-not-clip: the bars pass
  // through untouched, the warn-log is what surfaces an upstream incident.
  // Field gating mirrors normalizeBar exactly — raw `c` preferred over `ac`
  // so the flag basis can't diverge from o/h/l's (#1955), invalid o/h/l
  // substitute the close; flag math is shared in wickFlagEntries (#2057).
  // Structural impossibles (h < body, l > body) get the same :h/:l entry
  // convention as normalizeBar's repair sink — here as entries, not edits.
  const entries: string[] = [];
  for (const b of usable as Array<Record<string, any>>) {
    const cN = Number(b?.c);
    const acN = Number(b?.ac);
    const eff = isValidPrice(cN) ? cN : acN;
    if (!isValidPrice(eff)) continue;
    const g = (v: any) => {
      const n = Number(v);
      return isValidPrice(n) ? n : eff;
    };
    const o = g(b.o), h = g(b.h), l = g(b.l);
    const bodyMax = Math.max(o, eff);
    const bodyMin = Math.min(o, eff);
    const d = typeof b.d === 'string'
      ? b.d.slice(0, 10)
      : Number.isFinite(Number(b.t))
        ? new Date(Number(b.t)).toISOString().slice(0, 10)
        : '';
    if (!d) continue;
    if (h < bodyMax) entries.push(`${d}:h`);
    if (l > bodyMin) entries.push(`${d}:l`);
    entries.push(...wickFlagEntries(d, o, h, l, eff));
  }
  if (entries.length > 0) {
    const flagged = entries.filter(isFlagEntry).length;
    logger.warn('symbol_fetch_bars_repaired', {
      symbol,
      interval,
      from: fromIso,
      to: toIso,
      structural: entries.length - flagged,
      flagged,
      entries: entries.slice(0, 10),
      runId: opts.runId,
    });
  }

  return usable;
}

/**
 * Fetch bars for a single interval (DAILY/WEEKLY/MONTHLY) for a symbol over a
 * fixed lookback window anchored on `marketDate` and cache the normalized
 * PartnerBar array into Firestore under
 * `rs-symbol-cache/{marketDate}/symbols/{symbol}`.
 *
 * Other cached intervals for the same `{marketDate, symbol}` are preserved by
 * reading any existing cache doc and only overwriting the bars field for the
 * requested interval.
 */
export async function fetchAndCacheSymbolSeries(
  marketDate: string,
  symbol: string,
  days: number,
  runId: string | undefined,
  interval: PartnerInterval,
): Promise<RsSymbolCacheDoc> {
  const clampedDays = Math.max(1, days);

  // Anchor the window on marketDate (UTC calendar days).
  const baseDate = new Date(`${marketDate}T00:00:00.000Z`);
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error(`fetchAndCacheSymbolSeries_invalid_marketDate: ${marketDate}`);
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const fromDate = new Date(baseDate.getTime() - (clampedDays - 1) * msPerDay);

  const ymd = (d: Date): string => d.toISOString().slice(0, 10);
  const from = ymd(fromDate);
  const to = ymd(baseDate);

  const bars = await fetchDailyBarsRange(symbol, { from, to, interval, runId });

  const cacheRef = db
    .collection(RS_SYMBOL_CACHE_COLLECTION)
    .doc(marketDate)
    .collection(RS_SYMBOL_CACHE_SYMBOLS_SUBCOL)
    .doc(symbol);

  const existingSnap = await cacheRef.get();
  const existing = (existingSnap.exists ? (existingSnap.data() as Partial<RsSymbolCacheDoc>) : {}) || {};

  const cacheDoc: RsSymbolCacheDoc = {
    dailyBars: interval === 'DAILY' ? (bars ?? null) : (existing.dailyBars ?? null),
    weeklyBars: interval === 'WEEKLY' ? (bars ?? null) : (existing.weeklyBars ?? null),
    monthlyBars: interval === 'MONTHLY' ? (bars ?? null) : (existing.monthlyBars ?? null),
    fetchedAt: FieldValue.serverTimestamp() as FirebaseFirestore.Timestamp,
    runId,
  };

  await cacheRef.set(cacheDoc, { merge: false });
  return cacheDoc;
}

export async function fetchAllSymbols(
  symbols: string[],
  concurrency = Number(process.env.PARTNER_SYMBOL_CONCURRENCY) || 8,
  opts: FetchRangeOptions,
  minMsBetweenCalls = Number(process.env.PARTNER_SYMBOL_MIN_MS_BETWEEN_CALLS) || 0
): Promise<Map<string, PartnerBar[]>> {
  const out = new Map<string, PartnerBar[]>();
  const queue = symbols.slice();

  async function worker(wid: number) {
    while (queue.length) {
      const sym = queue.shift()!;
      try {
        const bars = await fetchDailyBarsRange(sym, {
          from: opts.from,
          to: opts.to,
          interval: opts.interval,
        });
        out.set(sym, bars);
      } catch (e: any) {
        logger.error('symbol_fetch_failed', { symbol: sym, message: e?.message, status: e?.response?.status });
      } finally {
        if (minMsBetweenCalls > 0) await sleep(minMsBetweenCalls);
      }
    }
  }

  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, symbols.length)) }, (_, idx) => worker(idx));
  await Promise.all(workers);
  return out;
}
