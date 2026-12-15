/**
 * #1650 — BE Task: signal-review callables (Thread #1117).
 *
 * Verifies `handleGetSignalReviewQueue` end-to-end through the real
 * handler. The legacy `getSignalReviewBundle` seam was retired at #1768
 * — its checks went with it; the queue is the surviving surface here.
 *
 * DRY stage — fixture deps:
 *   1. queue: PRIMARY ∪ SECONDARY dedupe + date/stamp merges; missing
 *      ownerUid → failed-precondition (never a silent user pick)
 *
 * LIVE stage (`--live`, needs ADC + GOOGLE_CLOUD_PROJECT=rel-str):
 *   2. prod deps: ownerUid resolves, queue returns real list members
 *
 *   cd functions
 *   npx tsx scripts/verify/paper-trading-signal-review-callables-1650.ts [--live]
 */

import { getFirestore } from 'firebase-admin/firestore';
import {
  handleGetSignalReviewQueue,
  signalReviewProdDeps,
  type SignalReviewQueueDeps,
} from '../../src/paper-trading/signal-review-callables';

const LIVE = process.argv.includes('--live');
const AUTH = { auth: { uid: 'verify-1650' } };

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) {
    passed++;
    console.log(`OK   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function codeIs(err: unknown, code: string) {
  return (err as { code?: string }).code === code;
}

interface Fx {
  members?: Record<string, string[]>;
  dates?: Record<string, string>;
  state?: { lastOpenedAt: Record<string, string> };
  ownerUid?: string | null;
}

function fx(o: Fx) {
  const deps: SignalReviewQueueDeps = {
    listMembers: async (k) => o.members?.[k] ?? [],
    getSymbolSignalDates: async () => new Map(Object.entries(o.dates ?? {})),
    getReviewState: async () => o.state ?? { lastOpenedAt: {} },
    getOwnerUid: async () => (o.ownerUid === undefined ? 'u1' : o.ownerUid),
  };
  return { deps };
}

async function dry() {
  console.log('— queue —');
  {
    const { deps } = fx({
      members: { PRIMARY: ['AAPL', 'MSFT'], SECONDARY: ['MSFT', 'QQQ'] },
      dates: { AAPL: '2026-11-20' },
      state: { lastOpenedAt: { QQQ: '2026-11-21T15:00:00Z' } },
    });
    const res = await handleGetSignalReviewQueue({ ...AUTH, data: {} }, deps);
    const bySym = new Map(res.rows.map((r) => [r.symbol, r]));
    check(
      'PRIMARY ∪ SECONDARY deduped — all members appear',
      res.rows.length === 3 && ['AAPL', 'MSFT', 'QQQ'].every((s) => bySym.has(s)),
    );
    check(
      'lastDailySignalDate merged; absent for unsignaled members',
      bySym.get('AAPL')?.lastDailySignalDate === '2026-11-20' &&
        bySym.get('MSFT')?.lastDailySignalDate === undefined,
    );
    check(
      'lastOpenedAt merged; absent until first visit',
      bySym.get('QQQ')?.lastOpenedAt === '2026-11-21T15:00:00Z' &&
        bySym.get('AAPL')?.lastOpenedAt === undefined,
    );
  }
  {
    const { deps } = fx({ ownerUid: null });
    const err = await handleGetSignalReviewQueue({ ...AUTH, data: {} }, deps)
      .then(() => null)
      .catch((e) => e);
    check('missing ownerUid → failed-precondition (no silent user pick)', codeIs(err, 'failed-precondition'));
  }
}

async function live() {
  console.log('LIVE — real Firestore (st-symbol-lists / st-config)');
  getFirestore(); // ensure ADC app is up
  const deps = signalReviewProdDeps();

  const ownerUid = await deps.getOwnerUid();
  check('st-config/autoPaper.ownerUid resolves', typeof ownerUid === 'string' && ownerUid.length > 0,
    String(ownerUid));
  if (!ownerUid) return;

  const queue = await handleGetSignalReviewQueue({ ...AUTH, data: {} }, deps);
  check('queue returns real list members', queue.rows.length > 0, `${queue.rows.length} rows`);
}

dry()
  .then(() => (LIVE ? live() : Promise.resolve()))
  .then(() => {
    console.log(`\n=== ${passed} passed, ${failed} failed ===`);
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch((err) => {
    console.error('verify crashed:', err);
    process.exit(1);
  });
