/**
 * #1891 QA diagnostic — is the SA spread series a real two-leg net?
 *
 * For a chosen def, fetches the spread series via the batch handler and
 * EACH leg's own contract series via partnerHistoricalOptionsContractV2,
 * then on common dates checks whether
 *   spread.mark ≈ -(short.mark) + long.mark   (credit → negative space)
 * or the single-leg hypotheses (spread.mark ≈ short.mark, ≈ long.mark).
 * Also prints the per-leg prints on the worst outlier dates so we can
 * see whether an impossible mark comes from a bad LEG print upstream.
 * Read-only. Run:
 *   cd functions && npx tsx scripts/verify/multi-leg-spread-1891-leg-net-check.ts
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { convertOptionsContractListDoc } from '../../../src/app/features/savant-trader/backtest/services/options-replay-firestore-converter';
import { rowsToMixedEntries } from '../../../src/app/features/savant-trader/utils/contract-list-emit.util';
import { isSpreadEntry } from '../../../shared/options-contract-contracts';
import type { SpreadDefinition } from '../../../shared/spread-definition.utils';
import { handleGetSpreadTimeSeriesBatch } from '../../src/spread.callables';
import { callPartnerSpreadTimeSeriesBatch } from '../../src/spread-proxy';
import { callPartnerHistoricalOptionsContractV2 } from '../../src/options-contract-proxy';

const LIST = '2026-11-23_mon_052552_manual_7xamn1_QQQ';
// legs to check: [shortStrike, longStrike] put verticals — the -189
// violator plus a well-behaved control.
const TARGETS: [number, number][] = [
  [670, 640],
  [620, 580], // sign-flipper — P620s/P580l
  [580, 555], // control — looked sane in the bounds run
];

async function defsAndRows(db: FirebaseFirestore.Firestore) {
  const snap = await db.collection('st-options-contract-lists').doc(LIST).get();
  const ui = convertOptionsContractListDoc(snap.id, snap.data()!);
  const { entries } = rowsToMixedEntries(ui.rows, {
    symbol: ui.symbol,
    templateId: ui.templateId,
  });
  return { entries, rows: ui.rows };
}

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: 'rel-str' });
  const db = getFirestore();
  const { entries, rows } = await defsAndRows(db);

  for (const [shortK, longK] of TARGETS) {
    const entry = entries.filter(isSpreadEntry).find((e) => {
      const d = e.spread;
      return (
        d.legs.some((l) => l.strike === shortK && l.direction === 'short') &&
        d.legs.some((l) => l.strike === longK && l.direction === 'long')
      );
    });
    if (!entry) {
      console.log(`!! no def for ${longK}/${shortK}`);
      continue;
    }
    const def = entry.spread;
    // find the position row matching this leg-set to grab leg contractIds
    const row = rows.find(
      (r: any) =>
        r.kind === 'position' &&
        r.legs?.some((l: any) => l.strike === shortK && l.side === 'short') &&
        r.legs?.some((l: any) => l.strike === longK && l.side === 'long'),
    ) as any;
    const legIds = new Map<number, string>();
    for (const l of row?.legs ?? []) legIds.set(l.strike, l.contractId);
    console.log(
      `\n=== ${def.symbol} put vert ${longK}l/${shortK}s exp ${def.legs[0].expiration} ` +
        `legs: ${legIds.get(longK) ?? '?'} + ${legIds.get(shortK) ?? '?'}`,
    );

    const resp = await handleGetSpreadTimeSeriesBatch(
      { data: { spreads: [def] } },
      { callSpreadBatch: callPartnerSpreadTimeSeriesBatch },
    );
    const item = resp.results[0];
    if (!item.ok) {
      console.log('  spread fetch failed:', item.error);
      continue;
    }
    const spread = new Map(item.series.map((o) => [o.date, parseFloat(o.mark)]));

    // fetch each leg's own series
    const legs: Record<number, Map<string, number>> = {};
    for (const k of [shortK, longK]) {
      const cid = legIds.get(k);
      if (!cid) {
        console.log(`  no contractId for strike ${k}`);
        continue;
      }
      const r = await callPartnerHistoricalOptionsContractV2({
        symbol: def.symbol,
        contractID: cid,
      });
      legs[k] = new Map(
        (r.series ?? []).map((o: any) => [String(o.date).slice(0, 10), parseFloat(o.mark)]),
      );
    }

    // compare on common dates
    const diffs: { net: number[]; shortOnly: number[]; longOnly: number[] } = {
      net: [],
      shortOnly: [],
      longOnly: [],
    };
    const bound = Math.abs(shortK - longK);
    const worst: { date: string; s: number; sh: number; lg: number }[] = [];
    for (const [date, sMark] of spread) {
      const sh = legs[shortK]?.get(date);
      const lg = legs[longK]?.get(date);
      if (sh === undefined || lg === undefined) continue;
      diffs.net.push(Math.abs(sMark - (lg - sh)));
      diffs.shortOnly.push(Math.abs(sMark - -sh));
      diffs.longOnly.push(Math.abs(sMark - lg));
      if (Math.abs(sMark) > bound + 0.01) worst.push({ date, s: sMark, sh, lg });
    }
    const mae = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
    console.log(
      `  common dates=${diffs.net.length}  MAE spread-vs-(long−short)=${mae(diffs.net).toFixed(3)}` +
        `  vs-(−short)=${mae(diffs.shortOnly).toFixed(3)}  vs-long=${mae(diffs.longOnly).toFixed(3)}`,
    );
    console.log(`  bound=${bound} — |mark| violations: ${worst.length}`);
    for (const w of worst.slice(0, 8)) {
      console.log(
        `    ${w.date} spread=${w.s.toFixed(2)}  short(${shortK})=${w.sh.toFixed(2)}  long(${longK})=${w.lg.toFixed(2)}`,
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
