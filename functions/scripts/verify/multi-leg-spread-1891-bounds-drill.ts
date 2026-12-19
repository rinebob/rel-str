/** #1891 drill — which dates carry the out-of-bounds marks on QQQ P670s/P640l. */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { convertOptionsContractListDoc } from '../../../src/app/features/savant-trader/backtest/services/options-replay-firestore-converter';
import { rowsToMixedEntries } from '../../../src/app/features/savant-trader/utils/contract-list-emit.util';
import { isSpreadEntry } from '../../../shared/options-contract-contracts';
import {
  spreadRecordKey,
  type SpreadDefinition,
} from '../../../shared/spread-definition.utils';
import { handleGetSpreadTimeSeriesBatch } from '../../src/spread.callables';
import { callPartnerSpreadTimeSeriesBatch } from '../../src/spread-proxy';

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: 'rel-str' });
  const db = getFirestore();
  const snap = await db
    .collection('st-options-contract-lists')
    .doc('2026-11-23_mon_052552_manual_7xamn1_QQQ')
    .get();
  const ui = convertOptionsContractListDoc(snap.id, snap.data()!);
  const { entries } = rowsToMixedEntries(ui.rows, {
    symbol: ui.symbol,
    templateId: ui.templateId,
  });
  const def = entries
    .filter(isSpreadEntry)
    .map((e) => e.spread)
    .find(
      (d: SpreadDefinition) =>
        d.legs.some((l) => l.strike === 670 && l.direction === 'short') &&
        d.legs.some((l) => l.strike === 640 && l.direction === 'long'),
    );
  console.log('def legs:', JSON.stringify(def?.legs));
  const resp = await handleGetSpreadTimeSeriesBatch(
    { data: { spreads: [def] } },
    { callSpreadBatch: callPartnerSpreadTimeSeriesBatch },
  );
  const r = resp.results[0];
  if (!r.ok) throw new Error(r.error);
  const s = r.series;
  console.log(`n=${s.length} first=${s[0].date} last=${s[s.length - 1].date}`);
  const bad = s.filter((o) => Math.abs(parseFloat(o.mark)) > 30);
  console.log(`violations: ${bad.length}`);
  for (const o of bad.slice(0, 15)) {
    console.log(
      `  ${o.date} mark=${o.mark} bid=${o.bid} ask=${o.ask} open=${o.open} high=${o.high} low=${o.low} Δ=${o.delta}`,
    );
  }
  if (bad.length > 15) console.log(`  … last: ${bad[bad.length - 1].date} mark=${bad[bad.length - 1].mark}`);
  // where in the series do violations sit?
  const idxs = bad.map((o) => s.indexOf(o));
  console.log(`violation index range: ${Math.min(...idxs)} … ${Math.max(...idxs)} of ${s.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
