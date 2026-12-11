// QA #1890 — automated acceptance: real prod contract-list docs through the
// real FE read path (convertOptionsContractListDoc) and emit seam
// (rowsToMixedEntries). READ-ONLY — no prod writes.
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { convertOptionsContractListDoc } from '../src/app/features/savant-trader/backtest/services/options-replay-firestore-converter';
import { rowsToMixedEntries } from '../src/app/features/savant-trader/utils/contract-list-emit.util';
import { isSpreadEntry } from '@options-contract/contracts';

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: 'rel-str' });
  const db = getFirestore();
  const ids = [
    '2026-11-23_mon_052224_manual_gaolrx_QQQ',        // v2 PCS multi-leg
    '2026-11-23_mon_053305_manual_8t70qv_SNDK',       // v2 single-leg (narrow)
    'QQQ-PCS-45-10-20-ALL',                          // v1 legacy
    'verify-1499-1795009328510-cov-45-20-stock-leg-stoc', // v2 stock-leg → reject
    'verify-1499-1795009336321-inline-custom-legs-succe', // v2 custom multi-leg
  ];
  for (const id of ids) {
    const snap = await db.collection('st-options-contract-lists').doc(id).get();
    if (!snap.exists) { console.log(`${id}: MISSING`); continue; }
    const ui = convertOptionsContractListDoc(id, snap.data()!);
    const { entries, rejected } = rowsToMixedEntries(ui.rows, ui.legMetas, ui.templateId);
    const contracts = entries.filter((e) => !isSpreadEntry(e));
    const spreads = entries.filter((e) => isSpreadEntry(e));
    console.log(`\n=== ${id} [${ui.templateId}] rows=${ui.rows.length} legMetas=${ui.legMetas.length}`);
    console.log(`    entries=${entries.length}  contracts=${contracts.length}  spreads=${spreads.length}  rejected=${rejected.length}`);
    for (const s of spreads.slice(0, 3)) {
      console.log(`    spread: ${(s as any).label}  legs=${(s as any).legs?.length}  markerDates=${(s as any).markerDates?.length}`);
    }
    for (const c of contracts.slice(0, 2)) {
      console.log(`    contract: ${(c as any).contractId}  markers=${(c as any).markerDates?.length}`);
    }
    for (const r of rejected.slice(0, 3)) {
      console.log(`    rejected: ${r.label}  reason=${r.reason}  raw=${r.raw}`);
    }
  }
}
main();
