/**
 * signal-histogram-generate.ts — #1921 generator for the committed
 * signal-date-histogram artifact (Topic #1900, Blueprint #1917,
 * Thread #1901).
 *
 * Recomputes every daily V1+V2 zone signal the nightly pipeline would
 * have emitted across the resolved universe (PRIMARY ∪ SECONDARY ∪
 * st-config/optionsEnabledSymbols), dedupes per (symbol,date,direction),
 * joins st-symbols attrs, and writes the committed
 * src/assets/data/signal-histogram.json the FE histogram reads.
 *
 * Pipeline per symbol (mirrors two-day-signal-count-1088.ts exactly):
 *   getCachedBarsFromSymbolData → ≥90-bar gate → computeIndicatorInterval
 *   → generateZoneSignals(dData, bars, 'V1'|'V2', 'D').emitted
 *   ('D' only; emitted partition only — suppressed candidates excluded
 *   per PRD; the IBS partition uses wall-clock now like prod, so today's
 *   developing bar varies marginally by run time)
 *
 * Read-only against prod Firestore — no writes, no ALLOW_PROD_WRITES.
 * The script IS the refresh path: rerun + recommit the asset.
 *
 * Usage (from functions/):
 *   npx tsx scripts/analysis/signal-histogram-generate.ts
 *   SYMBOLS=SPY,QQQ  npx tsx ...   (dev slice — bypasses universe
 *                                  resolution; lists[] tags are empty.
 *                                  Default OUT redirects to .devin/tmp/ so
 *                                  a slice can't clobber the committed asset)
 *   OUT=<path>       npx tsx ...   (default ../src/assets/data/
 *                                   signal-histogram.json)
 *   PROJECT=rel-str  npx tsx ...   (accepted for #1088 parity; inert —
 *                                   firebase-admin-init initializes the app
 *                                   at import time, ADC picks the project)
 */
import 'dotenv/config';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { writeFileSync, statSync, renameSync } from 'node:fs';

import { getCachedBarsFromSymbolData } from '../../src/st-cloud-function/data-loader';
import {
  computeIndicatorInterval,
  generateZoneSignals,
} from '../../src/st-cloud-function/indicator-computation';
import type {
  HistogramListTag,
  SignalHistogramRow,
} from './signal-histogram-universe';
import { signalTypeId } from '@st/histogram-artifact';
import {
  assembleArtifact,
  dedupeSignals,
  joinSymbolAttrs,
  resolveUniverse,
} from './signal-histogram-universe';

const PROJECT_ID = process.env.PROJECT || 'rel-str';
if (getApps().length === 0) initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

const SLICE = process.env.SYMBOLS
  ? process.env.SYMBOLS.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
  : null;
const OUT = process.env.OUT
  || (SLICE ? '../.devin/tmp/signal-histogram-slice.json' : '../src/assets/data/signal-histogram.json');

async function main(): Promise<void> {
  const marketDate = new Date().toISOString().slice(0, 10);
  let symbolLists: Map<string, HistogramListTag[]>;
  let counts: { primary: number; secondary: number; optionsEnabled: number };

  if (SLICE) {
    console.log(`SYMBOLS slice (${SLICE.length}) — universe resolution bypassed (dev loop; lists[] empty)`);
    symbolLists = new Map(SLICE.map((s) => [s, []]));
    counts = { primary: 0, secondary: 0, optionsEnabled: 0 };
  } else {
    const u = await resolveUniverse(db);
    symbolLists = u.symbolLists;
    counts = u.counts;
    console.log(`Universe: primary=${counts.primary} secondary=${counts.secondary} optionsEnabled=${counts.optionsEnabled} union=${u.counts.union}`);
  }

  const rows: SignalHistogramRow[] = [];
  let processed = 0;
  let skipped = 0;

  for (const symbol of symbolLists.keys()) {
    try {
      const { dailyBars } = await getCachedBarsFromSymbolData(symbol, marketDate);
      // ≥90 daily bars — stricter than prod's ≥45; inherited from #1088.
      if (dailyBars.length < 90) {
        skipped++;
        continue;
      }
      const dData = computeIndicatorInterval(dailyBars);
      for (const version of ['V1', 'V2'] as const) {
        const sets = generateZoneSignals(dData, dailyBars, version, 'D');
        for (const sig of sets.emitted) {
          // Type id flows from the emitted signalType, not the loop
          // variable — a future detector slotting into this loop tags
          // correctly for free (#1980).
          rows.push({ s: symbol, d: sig.d, dir: sig.direction, t: [signalTypeId(sig.signalType)] });
        }
      }
      processed++;
      if (processed % 25 === 0) {
        console.log(`  …${processed}/${symbolLists.size} (${rows.length} rows so far)`);
      }
    } catch (err) {
      skipped++;
      console.log(`  SKIP ${symbol} — ${(err as Error).message}`);
    }
  }

  const signals = dedupeSignals(rows);
  const attrs = await joinSymbolAttrs(db, symbolLists);
  const artifact = assembleArtifact(signals, attrs, {
    ...counts,
    resolved: processed,
  });

  // tmp + rename — a mid-write crash must not leave a truncated committed asset.
  const tmpOut = `${OUT}.tmp`;
  writeFileSync(tmpOut, JSON.stringify(artifact));
  renameSync(tmpOut, OUT);
  const sizeKb = (statSync(OUT).size / 1024).toFixed(0);
  const dates = signals.map((r) => r.d).sort();

  console.log(`\nProcessed ${processed}, skipped ${skipped} (no cache or <90 daily bars).`);
  console.log(`Signals: ${signals.length} rows (${rows.length} pre-dedupe)`);
  console.log(`Date range: ${dates[0] ?? 'n/a'} → ${dates[dates.length - 1] ?? 'n/a'}`);
  console.log(`Wrote ${OUT} (${sizeKb} KB, ${Object.keys(attrs).length} symbols in attr table)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
