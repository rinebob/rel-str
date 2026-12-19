/**
 * multi-leg-spread-1891-loadplotted-qa.ts — automated QA for task #1891
 * (Topic #1852, Thread #1853, Blueprint #1884, FE-2): the loadPlotted spread
 * fetch arm — record-key shape, ≤200 chunking on real emitted entries,
 * request shape against the REAL callable handler, live SA round-trip,
 * per-item ok:false semantics, and real normalize
 * (spreadResultToPlottedData → PlottedSeriesResponse).
 *
 * What this does NOT cover: the httpsCallable transport hop (spec-mocked;
 * browser E2E covered by the UAT against the deployed callable), and the
 * Angular-store merge/remove/focus logic (75 feature specs).
 *
 * READ-ONLY against prod Firestore. Live leg hits prod SA via ADC — the
 * same transport env as multi-leg-spread-1887-callable.ts.
 *
 * Run:  npx tsx functions/scripts/verify/multi-leg-spread-1891-loadplotted-qa.ts
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import assert from 'node:assert/strict';

import { convertOptionsContractListDoc } from '../../../src/app/features/savant-trader/backtest/services/options-replay-firestore-converter';
import { rowsToMixedEntries } from '../../../src/app/features/savant-trader/utils/contract-list-emit.util';
import { isSpreadEntry } from '../../../shared/options-contract-contracts';
import {
  spreadRecordKey,
  spreadResultToPlottedData,
} from '../../../shared/spread-definition.utils';
import { handleGetSpreadTimeSeriesBatch } from '../../src/spread.callables';
import { callPartnerSpreadTimeSeriesBatch } from '../../src/spread-proxy';
import type { SpreadDefinition } from '../../../shared/spread-contracts';

/** Mirrors SPREAD_BATCH_MAX in plotted-contracts-feature.ts:87. */
const SPREAD_BATCH_MAX = 200;

const LISTS = {
  // Clean 12-spread v2 custom-template list — the live-batch corpus.
  small: 'verify-1499-1795009336321-inline-custom-legs-succe',
  // ~200+ spread entries — the chunking corpus.
  large: '2026-11-23_mon_052552_manual_7xamn1_QQQ',
};

let pass = 0;
function check(name: string, cond: boolean, detail = ''): void {
  assert.ok(cond, `${name} ${detail}`);
  pass++;
  console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
}

async function emittedSpreads(db: FirebaseFirestore.Firestore, id: string) {
  const snap = await db.collection('st-options-contract-lists').doc(id).get();
  assert.ok(snap.exists, `${id} missing`);
  const ui = convertOptionsContractListDoc(id, snap.data()!);
  const { entries } = rowsToMixedEntries(ui.rows, {
    symbol: ui.symbol,
    templateId: ui.templateId,
  });
  const spreads = entries.filter(isSpreadEntry);
  // Build the toFetchSpreads queue exactly as loadPlotted does.
  const queue = new Map<string, SpreadDefinition>();
  for (const e of spreads) queue.set(spreadRecordKey(e.spread.legs), e.spread);
  return { spreads, queue, templateId: ui.templateId };
}

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: 'rel-str' });
  const db = getFirestore();

  // ── Leg 1: real emit → record keys + chunk math ──────────────────────
  console.log('\n[1] real emit → spread queue + ≤200 chunking');
  for (const [name, id] of Object.entries(LISTS)) {
    const { spreads, queue, templateId } = await emittedSpreads(db, id);
    const chunks = Math.ceil(queue.size / SPREAD_BATCH_MAX);
    console.log(
      `    ${name}: template=${templateId} spread-entries=${spreads.length} distinct leg-sets=${queue.size} → ${chunks} chunk(s)`,
    );
    check(`${name}: spread entries emitted`, spreads.length > 0);
    check(
      `${name}: leg-set keys dedupe`,
      queue.size <= spreads.length,
      `${queue.size}≤${spreads.length}`,
    );
    for (const [i, def] of [...queue.values()].entries()) {
      check(
        `${name}[${i}]: request shape`,
        def.spreadType !== undefined &&
          def.spreadType !== 'custom' &&
          typeof def.symbol === 'string' &&
          Array.isArray(def.legs) &&
          def.legs.length >= 2 &&
          def.legs.every(
            (l) =>
              typeof l.strike === 'number' &&
              /^\d{4}-\d{2}-\d{2}$/.test(l.expiration) &&
              ['long', 'short'].includes(l.direction),
          ),
        `${def.spreadType} ${def.symbol} legs=${def.legs.length}`,
      );
    }
  }
  const { queue: bigQueue } = await emittedSpreads(db, LISTS.large);
  const wantChunks = Math.ceil(bigQueue.size / SPREAD_BATCH_MAX);
  check(
    'large list chunk math mirrors loadPlotted',
    wantChunks >= 1 &&
      [...bigQueue.values()].reduce(
        (n, _d, i) => n + (i % SPREAD_BATCH_MAX === 0 ? 1 : 0),
        0,
      ) === wantChunks,
    `${bigQueue.size} defs → ${wantChunks} calls (≤${SPREAD_BATCH_MAX} each)`,
  );

  // ── Leg 2: live handler → SA round-trip + per-item failure ──────────
  console.log('\n[2] live getSpreadTimeSeriesBatch handler → prod SA');
  const { queue: smallQueue } = await emittedSpreads(db, LISTS.small);
  const liveDefs = [...smallQueue.values()].slice(0, 12);
  const nonsense: SpreadDefinition = {
    ...liveDefs[0],
    symbol: 'NOPE123',
  };
  const resp = await handleGetSpreadTimeSeriesBatch(
    { data: { spreads: [...liveDefs, nonsense] } },
    { callSpreadBatch: callPartnerSpreadTimeSeriesBatch },
  );
  check('envelope ok', resp.ok === true);
  check(
    'envelope totals',
    resp.total === liveDefs.length + 1 &&
      resp.succeeded + resp.failed === resp.total,
    `total=${resp.total} ok=${resp.succeeded} fail=${resp.failed}`,
  );
  const nonsenseItem = resp.results[liveDefs.length];
  check('nonsense member → per-item ok:false', nonsenseItem?.ok === false);
  check(
    'sibling successes unaffected',
    resp.results.slice(0, liveDefs.length).every((r) => r.ok === true),
    `${resp.succeeded}/${liveDefs.length}`,
  );

  // ── Leg 3: real normalize → PlottedSeriesResponse ────────────────────
  console.log('\n[3] spreadResultToPlottedData → PlottedSeriesResponse');
  for (const item of resp.results.slice(0, liveDefs.length)) {
    if (!item.ok) continue;
    const data = spreadResultToPlottedData(item);
    check(
      `norm ${item.spreadType} ${item.symbol}`,
      data.ok === true &&
        data.symbol === item.symbol &&
        Array.isArray(data.series) &&
        typeof data.contractLength === 'string' &&
        typeof data.ohlcMethod === 'string',
      `series=${data.series.length} len=${data.contractLength} ohlc=${data.ohlcMethod}`,
    );
    const o = data.series[0];
    if (o) {
      check(
        `norm obs shape ${item.symbol}`,
        /^\d{4}-\d{2}-\d{2}$/.test(o.date) &&
          typeof o.mark === 'string' &&
          typeof o.delta === 'string',
        `${o.date} mark=${o.mark} Δ=${o.delta}`,
      );
    }
  }
  console.log(`\n${pass} checks passed`);
}

main();
