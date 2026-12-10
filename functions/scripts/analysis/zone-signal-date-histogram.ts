/**
 * Zone signal date histogram — ad-hoc analysis (unticketed).
 *
 * Reads every st-signals occurrence doc for the Trend Rider family
 * (signalType contains 'ST_TREND_RIDER') and buckets signals by barDate.
 *
 * Console: top dates by distinct-symbol count + a monthly rollup.
 * CSV:     one row per barDate — total, distinctSymbols, long/short,
 *          v1/v2, and per-timeframe (D/2D/W) counts.
 *
 * Output: .devin/tmp/zone-signal-dates-{today}.csv
 *
 * Usage (from functions/):
 *   npx tsx scripts/analysis/zone-signal-date-histogram.ts [outDir]
 *
 * Requires: ADC (rel-str). Read-only — never writes.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { db } from '../../src/firebase-admin-init';
import { ST_SIGNALS_ROOT } from '../../src/common/st-collections';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
);
const today = new Date().toLocaleDateString('en-CA', {
  timeZone: 'America/Los_Angeles',
});
const outDir = process.argv[2] ?? path.join(REPO_ROOT, '.devin', 'tmp');
const outPath = path.join(outDir, `zone-signal-dates-${today}.csv`);

interface DayBucket {
  total: number;
  symbols: Set<string>;
  long: number;
  short: number;
  v1: number;
  v2: number;
  d: number;
  twoD: number;
  w: number;
}

async function main() {
  const snap = await db.collection(ST_SIGNALS_ROOT).get();
  const docs = snap.docs
    .map((d) => d.data() as {
      symbol?: string;
      signalType?: string;
      barDate?: string;
      direction?: string;
      timeframe?: string;
      status?: string;
    })
    .filter((d) => (d.signalType ?? '').includes('ST_TREND_RIDER') && d.barDate);

  const byDate = new Map<string, DayBucket>();
  const byType: Record<string, number> = {};
  const byStatus: Record<string, number> = {};

  for (const doc of docs) {
    const b =
      byDate.get(doc.barDate!) ??
      { total: 0, symbols: new Set<string>(), long: 0, short: 0, v1: 0, v2: 0, d: 0, twoD: 0, w: 0 };
    b.total++;
    if (doc.symbol) b.symbols.add(doc.symbol);
    if (doc.direction === 'SHORT') b.short++; else b.long++;
    if (doc.signalType!.includes('_V2_')) b.v2++; else b.v1++;
    if (doc.timeframe === 'W') b.w++;
    else if (doc.timeframe === '2D') b.twoD++;
    else b.d++;
    byDate.set(doc.barDate!, b);
    byType[doc.signalType!] = (byType[doc.signalType!] ?? 0) + 1;
    byStatus[doc.status ?? '?'] = (byStatus[doc.status ?? '?'] ?? 0) + 1;
  }

  const dates = [...byDate.keys()].sort();
  const ranked = [...byDate.entries()].sort(
    (a, b) => b[1].symbols.size - a[1].symbols.size || a[0].localeCompare(b[0]),
  );

  console.log(`st-signals scanned: ${snap.size} docs, ${docs.length} zone signals`);
  console.log(`status: ${JSON.stringify(byStatus)}`);
  console.log('by signalType:', JSON.stringify(byType, null, 0));
  console.log(`\ndate range: ${dates[0]} → ${dates[dates.length - 1]} (${dates.length} distinct dates)`);

  console.log('\n── Top 25 dates by distinct symbols firing ──');
  console.log('date        symbols  signals  long  short  v1  v2   D  2D   W');
  for (const [date, b] of ranked.slice(0, 25)) {
    console.log(
      `${date}  ${String(b.symbols.size).padStart(6)}  ${String(b.total).padStart(7)}` +
      `  ${String(b.long).padStart(4)}  ${String(b.short).padStart(5)}` +
      `  ${String(b.v1).padStart(3)}  ${String(b.v2).padStart(3)}` +
      `  ${String(b.d).padStart(3)}  ${String(b.twoD).padStart(2)}  ${String(b.w).padStart(3)}`,
    );
  }

  // D-only ranking — W signals all share the week-open Monday barDate, so
  // they inflate same-date counts mechanically; D is the honest view.
  console.log('\n── Top 25 dates by D-timeframe signals ──');
  console.log('date        D_signals  long  short  v1  v2  (of which symbols)');
  const dByDate = new Map<string, { n: number; long: number; short: number; v1: number; v2: number; syms: Set<string> }>();
  for (const doc of docs) {
    if (doc.timeframe !== 'D') continue;
    const r = dByDate.get(doc.barDate!) ?? { n: 0, long: 0, short: 0, v1: 0, v2: 0, syms: new Set<string>() };
    r.n++;
    if (doc.direction === 'SHORT') r.short++; else r.long++;
    if (doc.signalType!.includes('_V2_')) r.v2++; else r.v1++;
    if (doc.symbol) r.syms.add(doc.symbol);
    dByDate.set(doc.barDate!, r);
  }
  const dTop = [...dByDate.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
  for (const [date, r] of dTop.slice(0, 25)) {
    console.log(
      `${date}  ${String(r.n).padStart(9)}  ${String(r.long).padStart(4)}  ${String(r.short).padStart(5)}` +
      `  ${String(r.v1).padStart(3)}  ${String(r.v2).padStart(3)}  ${String(r.syms.size).padStart(4)}`,
    );
  }

  // Monthly rollup — ASCII histogram
  const byMonth = new Map<string, number>();
  for (const [date, b] of byDate) {
    const m = date.slice(0, 7);
    byMonth.set(m, (byMonth.get(m) ?? 0) + b.total);
  }
  const months = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(...months.map(([, n]) => n), 1);
  console.log('\n── Monthly signal totals ──');
  for (const [m, n] of months) {
    console.log(`${m}  ${String(n).padStart(5)}  ${'█'.repeat(Math.round((n / max) * 60))}`);
  }

  // Full per-date CSV
  const lines = [
    'barDate,total,distinctSymbols,long,short,v1,v2,D,2D,W',
    ...dates.map((date) => {
      const b = byDate.get(date)!;
      return [date, b.total, b.symbols.size, b.long, b.short, b.v1, b.v2, b.d, b.twoD, b.w].join(',');
    }),
  ];
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, lines.join('\n'));
  console.log(`\n${dates.length} date rows → ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
