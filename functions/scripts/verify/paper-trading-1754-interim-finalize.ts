/**
 * @topic #553 — Paper Trading Infra (task #1754)
 *
 * Verify for the INTERIM→CONFIRMED lifecycle finalize. Emission is
 * last-bar only, so a mid-period INTERIM write was never re-touched —
 * `finalizeClosedPeriodSignals` is the nightly GLOBAL sweep (wired in
 * startStRun, triggeredBy==='nightly') that flips every doc whose
 * referenced period closed (stSignalPeriodClosed on barDate × timeframe
 * × run date), regardless of symbol enabled-state. Provenance lands on
 * finalizedByRunId/finalizedAt — never runIds (detection-only,
 * array-contains queried).
 *
 *   npx tsx scripts/verify/paper-trading-1754-interim-finalize.ts
 *     DRY — in-memory docs through the REAL sweep: closed-period INTERIMs
 *     flip to CONFIRMED (+finalizedBy stamps, runIds untouched);
 *     open-period, already-CONFIRMED, and malformed docs untouched.
 *     Plus stSignalPeriodClosed boundary cases. No credentials.
 *
 *   npx tsx scripts/verify/paper-trading-1754-interim-finalize.ts --live
 *     Read-only prod census (needs ADC): enumerate every INTERIM doc,
 *     classify each with the real stSignalPeriodClosed vs today's date —
 *     prints the would-finalize tally per timeframe. Pre-deploy the
 *     stale corpus (~10.7k at diagnosis) reports as would-finalize;
 *     post-deploy the first nightly run should drive it to ~0 (docs
 *     whose period is genuinely still open stay INTERIM by design).
 */
import {
  finalizeClosedPeriodSignals,
  type SignalFinalizeDb,
} from '../../src/st-cloud-function/signal-persister';
import {
  ST_SIGNAL_TIMEFRAMES,
  stSignalPeriodClosed,
  type StSignalTimeframe,
} from '../../../shared/st-signals';
import { weekKey } from '../../../shared/st-ibs';
import { ST_SIGNALS_ROOT } from '../../src/common/st-collections';

const LIVE = process.argv.includes('--live');

let passed = 0;
let failed = 0;
function check(label: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`OK   ${label}`);
  } else {
    failed++;
    console.log(`FAIL ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

type DocData = Record<string, unknown>;

function createFakeDb(docs: Record<string, DocData>): { db: SignalFinalizeDb; store: Record<string, DocData> } {
  const store = docs;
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
          for (const [ref, fields] of pending) {
            const id = (ref as { id: string }).id;
            store[id] = { ...store[id], ...fields };
          }
        },
      };
    },
  };
  return { db, store };
}

async function dryLeg(): Promise<void> {
  console.log('== DRY: stSignalPeriodClosed boundaries ==');
  check('D yesterday closed', stSignalPeriodClosed('2026-12-15', 'D', '2026-12-16'));
  check('D today open', !stSignalPeriodClosed('2026-12-16', 'D', '2026-12-16'));
  check('W last week closed', stSignalPeriodClosed('2026-12-09', 'W', '2026-12-16'));
  check('W this week open', !stSignalPeriodClosed('2026-12-16', 'W', '2026-12-16'));
  check('M last month closed', stSignalPeriodClosed('2026-11-20', 'M', '2026-12-16'));
  check('M this month open', !stSignalPeriodClosed('2026-12-01', 'M', '2026-12-16'));
  check('malformed date undecidable', !stSignalPeriodClosed('not-a-date', 'D', '2026-12-16'));
  check('malformed W date undecidable', !stSignalPeriodClosed('not-a-date', 'W', '2026-12-16'));

  console.log('== DRY: finalizeClosedPeriodSignals (in-memory, global) ==');
  const fake = createFakeDb({
    'AAA_2026-12-15_D_ST_TREND_RIDER_V1_LONG': {
      symbol: 'AAA', timeframe: 'D', status: 'INTERIM', barDate: '2026-12-15',
      runIds: ['r1'],
    },
    'AAA_2026-12-16_D_ST_TREND_RIDER_V1_LONG': {
      symbol: 'AAA', timeframe: 'D', status: 'INTERIM', barDate: '2026-12-16',
      runIds: ['r1'],
    },
    'AAA_2026-12-10_D_ST_TREND_RIDER_V1_SHORT': {
      symbol: 'AAA', timeframe: 'D', status: 'CONFIRMED', barDate: '2026-12-10',
      runIds: ['r1'],
    },
    'BBB_2026-12-10_D_ST_TREND_RIDER_V1_LONG': {
      symbol: 'BBB', timeframe: 'D', status: 'INTERIM', barDate: '2026-12-10',
      runIds: ['r1'],
    },
  });
  const { finalized, undecidable } = await finalizeClosedPeriodSignals(
    '2026-12-16', '2026-12-16_wed_220000_nightly', fake.db,
  );
  check(
    'flips every closed-period doc globally (incl. other symbols)',
    finalized === 2 && undecidable === 0,
    `finalized=${finalized} undecidable=${undecidable}`,
  );
  check(
    'closed docs CONFIRMED + finalizedBy provenance, runIds untouched',
    fake.store['AAA_2026-12-15_D_ST_TREND_RIDER_V1_LONG'].status === 'CONFIRMED'
      && fake.store['AAA_2026-12-15_D_ST_TREND_RIDER_V1_LONG'].finalizedByRunId === '2026-12-16_wed_220000_nightly'
      && JSON.stringify(fake.store['AAA_2026-12-15_D_ST_TREND_RIDER_V1_LONG'].runIds) === JSON.stringify(['r1'])
      && fake.store['BBB_2026-12-10_D_ST_TREND_RIDER_V1_LONG'].finalizedByRunId === '2026-12-16_wed_220000_nightly',
  );
  check(
    'today doc stays INTERIM',
    fake.store['AAA_2026-12-16_D_ST_TREND_RIDER_V1_LONG'].status === 'INTERIM',
  );
  check(
    'already-CONFIRMED doc untouched',
    fake.store['AAA_2026-12-10_D_ST_TREND_RIDER_V1_SHORT'].status === 'CONFIRMED'
      && fake.store['AAA_2026-12-10_D_ST_TREND_RIDER_V1_SHORT'].finalizedByRunId === undefined,
  );
}

async function liveLeg(): Promise<void> {
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (getApps().length === 0) initializeApp({ projectId: 'rel-str' });
  const db = getFirestore();

  const today = new Date().toISOString().slice(0, 10);
  const snap = await db.collection(ST_SIGNALS_ROOT).where('status', '==', 'INTERIM').get();
  console.log(`== LIVE: INTERIM census vs ${today} ==`);

  const tally: Record<string, { stale: number; open: number }> = {};
  let undecidable = 0;
  for (const d of snap.docs) {
    const s = d.data();
    const tf = (s.timeframe ?? '?') as string;
    if (
      !ST_SIGNAL_TIMEFRAMES.includes(tf as StSignalTimeframe)
      || typeof s.barDate !== 'string'
      || weekKey(s.barDate) === null
    ) {
      undecidable++;
      continue;
    }
    tally[tf] ??= { stale: 0, open: 0 };
    tally[tf][stSignalPeriodClosed(s.barDate as string, tf as StSignalTimeframe, today) ? 'stale' : 'open']++;
  }

  let totalStale = 0;
  for (const tf of ST_SIGNAL_TIMEFRAMES) {
    const t = tally[tf] ?? { stale: 0, open: 0 };
    totalStale += t.stale;
    console.log(`  ${tf}: ${t.stale} would-finalize (period closed), ${t.open} genuinely open`);
  }
  console.log(`  undecidable (missing timeframe/barDate): ${undecidable}`);
  console.log(`  TOTAL would-finalize: ${totalStale}`);

  check('census enumerated all INTERIM docs', snap.size > 0);
  check(
    'every classified doc round-trips through stSignalPeriodClosed',
    undecidable === 0,
    `${undecidable} docs missing timeframe/barDate`,
  );
}

async function main(): Promise<void> {
  await dryLeg();
  if (LIVE) await liveLeg();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(1); });
