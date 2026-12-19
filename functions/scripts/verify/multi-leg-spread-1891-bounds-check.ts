/**
 * #1891 QA diagnostic — SA spread-mark sanity vs theoretical bounds.
 *
 * For each real emitted SpreadDefinition, calls the deployed
 * getSpreadTimeSeriesBatch handler → prod SA and checks the returned
 * `mark`/`bid`/`ask` against the hard theoretical bound of the shape:
 *   vertical:     |value| ≤ |K1-K2|                    (width cap)
 *   straddle:     value = C+P ≥ 0                      (no cap)
 *   strangle:     value = P(K_lo)+C(K_hi) ≥ 0          (no cap)
 *   iron_condor:  |value| ≤ putWing + callWing         (two vertical premia)
 * Flags any observation violating the bound — a negative mark is the
 * known signed convention, but a |mark| > bound is a WRONG number, not
 * a convention.
 * Read-only wrt Firestore; live SA calls. Run:
 *   cd functions && npx tsx scripts/verify/multi-leg-spread-1891-bounds-check.ts
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { convertOptionsContractListDoc } from '../../../src/app/features/savant-trader/backtest/services/options-replay-firestore-converter';
import { rowsToMixedEntries } from '../../../src/app/features/savant-trader/utils/contract-list-emit.util';
import { isSpreadEntry } from '../../../shared/options-contract-contracts';
import {
  spreadRecordKey,
  type SpreadDefinition,
} from '../../../shared/spread-definition.utils';
import { OptionType } from '../../../shared/options-common';
import { SpreadType } from '../../../shared/spread-contracts';
import { handleGetSpreadTimeSeriesBatch } from '../../src/spread.callables';
import { callPartnerSpreadTimeSeriesBatch } from '../../src/spread-proxy';

const LISTS = [
  'verify-1499-1795009336321-inline-custom-legs-succe',
  '2026-11-23_mon_052552_manual_7xamn1_QQQ',
  'gaolrx',
];

function theoreticalBound(def: SpreadDefinition): number | null {
  const strikes = (t: OptionType) =>
    def.legs.filter((l) => l.optionType === t).map((l) => l.strike);
  switch (def.spreadType) {
    case SpreadType.VERTICAL:
      return Math.abs(def.legs[0].strike - def.legs[1].strike);
    case SpreadType.IRON_CONDOR: {
      const p = strikes(OptionType.PUT).sort((a, b) => a - b);
      const c = strikes(OptionType.CALL).sort((a, b) => a - b);
      return p[1] - p[0] + (c[1] - c[0]);
    }
    default:
      return null; // straddle/strangle/custom — no upper bound
  }
}

async function emittedDefs(db: FirebaseFirestore.Firestore, id: string) {
  const snap = await db.collection('st-options-contract-lists').doc(id).get();
  if (!snap.exists) return [];
  const ui = convertOptionsContractListDoc(id, snap.data()!);
  const { entries } = rowsToMixedEntries(ui.rows, {
    symbol: ui.symbol,
    templateId: ui.templateId,
  });
  const queue = new Map<string, SpreadDefinition>();
  for (const e of entries.filter(isSpreadEntry)) {
    queue.set(spreadRecordKey(e.spread.legs), e.spread);
  }
  return [...queue.values()];
}

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: 'rel-str' });
  const db = getFirestore();
  const all: SpreadDefinition[] = [];
  for (const id of LISTS) {
    const defs = await emittedDefs(db, id);
    console.log(`${id}: ${defs.length} distinct defs`);
    all.push(...defs);
  }
  const dedup = new Map<string, SpreadDefinition>();
  for (const d of all) dedup.set(spreadRecordKey(d.legs), d);
  const defs = [...dedup.values()];
  console.log(`\n${defs.length} distinct defs total — querying live SA…\n`);

  for (let i = 0; i < defs.length; i += 200) {
    const chunk = defs.slice(i, i + 200);
    const resp = await handleGetSpreadTimeSeriesBatch(
      { data: { spreads: chunk } },
      { callSpreadBatch: callPartnerSpreadTimeSeriesBatch },
    );
    for (const r of resp.results) {
      const def = chunk[r.index];
      if (!r.ok) {
        console.log(`  [${def.symbol} ${def.spreadType}] FAIL ${r.error ?? '?'}`);
        continue;
      }
      const bound = theoreticalBound(def);
      const marks = r.series.map((o) => parseFloat(o.mark));
      const lo = Math.min(...marks);
      const hi = Math.max(...marks);
      const strikes = def.legs
        .map((l) => `${l.optionType[0].toUpperCase()}${l.strike}${l.direction[0]}`)
        .join(' ');
      const over = bound !== null && Math.abs(lo) > bound + 0.01 || bound !== null && Math.abs(hi) > bound + 0.01;
      const bidAskBad = r.series.some(
        (o) => o.bid !== undefined && o.ask !== undefined && parseFloat(o.bid) > parseFloat(o.ask),
      );
      console.log(
        `  ${over ? '!!VIOLATION!!' : '  '} ${def.symbol} ${def.spreadType.padEnd(12)} [${strikes}] ` +
          `bound=${bound ?? '∞'} mark=[${lo.toFixed(2)} … ${hi.toFixed(2)}]` +
          `${bidAskBad ? '  bid>ask!' : ''}  n=${r.series.length}`,
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
