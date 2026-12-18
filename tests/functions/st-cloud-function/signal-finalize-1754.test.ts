/**
 * #1754 — finalizeClosedPeriodSignals: the lifecycle finalize seam.
 *
 * Emission is last-bar only, so a signal written mid-period is never
 * re-touched after its bar closes — `status` freezes at INTERIM. The
 * nightly GLOBAL sweep flips INTERIM → CONFIRMED for every doc whose
 * referenced period (barDate's day / week / month) has fully ended
 * relative to the run date — independent of symbol enabled-state.
 *
 * Provenance lands on finalizedByRunId/finalizedAt — never runIds
 * (detection-only; auto-paper ingest + dashboard run views query it via
 * array-contains).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  finalizeClosedPeriodSignals,
  type SignalFinalizeDb,
} from '../../../functions/src/st-cloud-function/signal-persister';

type DocData = Record<string, unknown>;

/** In-memory db satisfying SignalFinalizeDb — stores plain field merges
 *  (finalize writes no transforms); counts batch commits. */
function createFakeDb(docs: Record<string, DocData>): { db: SignalFinalizeDb; store: Record<string, DocData>; commits: () => number } {
  const store = docs;
  let commitCount = 0;
  const db: SignalFinalizeDb = {
    collection: () => ({
      where: (field, op, value) => ({
        get: async () => ({
          docs: Object.entries(store)
            .filter(([, d]) => op === '==' && d[field] === value)
            .map(([id, d]) => ({
              id,
              ref: { id } as FirebaseFirestore.DocumentReference,
              data: () => d,
            })),
        }),
      }),
    }),
    batch: () => {
      const pending: [FirebaseFirestore.DocumentReference, DocData][] = [];
      return {
        update: (ref, fields) => pending.push([ref, fields]),
        commit: async () => {
          commitCount++;
          for (const [ref, fields] of pending) {
            const id = (ref as { id: string }).id;
            store[id] = { ...store[id], ...fields };
          }
        },
      };
    },
  };
  return { db, store, commits: () => commitCount };
}

const signalDoc = (overrides: DocData = {}): DocData => ({
  symbol: 'AAMI',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  timeframe: 'D',
  status: 'INTERIM',
  barDate: '2026-12-15',
  marketDate: '2026-12-15',
  runIds: ['2026-12-15_tue_090000_pdr'],
  ...overrides,
});

describe('finalizeClosedPeriodSignals (#1754)', () => {
  it('flips every closed-period INTERIM globally; open-period, CONFIRMED, and undecidable docs untouched', async () => {
    const { db, store } = createFakeDb({
      'AAMI_2026-12-15_D_ST_TREND_RIDER_V2_LONG': signalDoc(), // yesterday — closed
      'AAMI_2026-12-16_D_ST_TREND_RIDER_V2_LONG': signalDoc({ barDate: '2026-12-16' }), // today — open
      'AAMI_2026-12-09_W_ST_TREND_RIDER_V1_LONG': signalDoc({
        signalType: 'W_ST_TREND_RIDER_V1_LONG', timeframe: 'W', barDate: '2026-12-09',
      }), // last week — closed
      'AAMI_2026-12-16_W_ST_TREND_RIDER_V1_LONG': signalDoc({
        signalType: 'W_ST_TREND_RIDER_V1_LONG', timeframe: 'W', barDate: '2026-12-16',
      }), // this week — open
      'AAMI_2026-11-20_M_ST_TREND_RIDER_V1_SHORT': signalDoc({
        signalType: 'M_ST_TREND_RIDER_V1_SHORT', timeframe: 'M', barDate: '2026-11-20',
      }), // last month — closed
      'DELIST_2026-10-01_D_ST_TREND_RIDER_V1_LONG': signalDoc({
        symbol: 'DELIST', barDate: '2026-10-01',
      }), // disabled/delisted symbol — still finalized (global sweep)
      'AAMI_2026-12-10_D_ST_TREND_RIDER_V2_SHORT': signalDoc({
        signalType: 'D_ST_TREND_RIDER_V2_SHORT', barDate: '2026-12-10', status: 'CONFIRMED',
      }), // already final — untouched
      'AAMI_bad_doc': signalDoc({ timeframe: 'bogus' }), // undecidable — counted, untouched
      'AAMI_bad_date': signalDoc({ barDate: 'not-a-date' }), // undecidable — must not throw
    });

    const { finalized, undecidable } = await finalizeClosedPeriodSignals(
      '2026-12-16', '2026-12-16_wed_220000_nightly', db,
    );

    assert.equal(finalized, 4);
    assert.equal(undecidable, 2);
    for (const id of [
      'AAMI_2026-12-15_D_ST_TREND_RIDER_V2_LONG',
      'AAMI_2026-12-09_W_ST_TREND_RIDER_V1_LONG',
      'AAMI_2026-11-20_M_ST_TREND_RIDER_V1_SHORT',
      'DELIST_2026-10-01_D_ST_TREND_RIDER_V1_LONG',
    ]) {
      assert.equal(store[id].status, 'CONFIRMED', id);
      // Detection provenance untouched — finalize stamps dedicated fields.
      assert.equal(store[id].finalizedByRunId, '2026-12-16_wed_220000_nightly', id);
      assert.ok('finalizedAt' in store[id], id);
      assert.deepEqual(store[id].runIds, ['2026-12-15_tue_090000_pdr'], id);
    }
    assert.equal(store['AAMI_2026-12-16_D_ST_TREND_RIDER_V2_LONG'].status, 'INTERIM');
    assert.equal(store['AAMI_2026-12-16_W_ST_TREND_RIDER_V1_LONG'].status, 'INTERIM');
    assert.equal(store['AAMI_2026-12-10_D_ST_TREND_RIDER_V2_SHORT'].status, 'CONFIRMED');
    assert.equal(store['AAMI_bad_doc'].status, 'INTERIM');
    assert.equal(store['AAMI_bad_date'].status, 'INTERIM');
    // Untouched docs never gain finalize fields.
    assert.equal(store['AAMI_2026-12-16_D_ST_TREND_RIDER_V2_LONG'].finalizedByRunId, undefined);
  });

  it('chunks commits under the Firestore batch cap', async () => {
    const docs: Record<string, DocData> = {};
    for (let i = 0; i < 450; i++) {
      const day = String((i % 28) + 1).padStart(2, '0');
      docs[`AAMI_2026-10-${day}_${i}`] = signalDoc({ barDate: `2026-10-${day}` });
    }
    const { db, commits } = createFakeDb(docs);
    const { finalized } = await finalizeClosedPeriodSignals('2026-12-16', 'run-x', db);
    assert.equal(finalized, 450);
    assert.equal(commits(), 2); // 400 + 50 — no single oversized commit
  });

  it('returns zeros and skips the batch when nothing is closed', async () => {
    const { db, commits } = createFakeDb({
      'AAMI_2026-12-16_D_ST_TREND_RIDER_V2_LONG': signalDoc({ barDate: '2026-12-16' }),
    });
    const { finalized, undecidable } = await finalizeClosedPeriodSignals('2026-12-16', 'run-x', db);
    assert.equal(finalized, 0);
    assert.equal(undecidable, 0);
    assert.equal(commits(), 0);
  });
});
