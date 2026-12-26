/**
 * Verification: promoteToTracked pending write must not clobber a
 * just-enabled st-symbols doc (#465, BUG #1787).
 *
 * The defect: `handlePromoteToTracked`'s pending write hard-coded
 * `enabled:false` in the merge patch. A partner-symbol-added publish
 * processed between the dedupe `readSymbol` and the `writeSymbol` enabled
 * the doc, then the pending write regressed it to `enabled:false` —
 * silently dropping the symbol from every enabled scan (and overwriting
 * the consumer's `enrolled` stamp). The fix writes `enabled:false` only
 * on doc CREATE; for an existing doc the merge omits `enabled`, so a
 * mid-flight consumer enable survives.
 *
 * Two modes:
 *
 *  - dry (default): three offline legs through the REAL handler seam —
 *      (a) existing non-enabled doc → pending patch OMITS `enabled`
 *          (merge preserves whatever landed);
 *      (b) absent doc → pending patch carries `enabled:false` (create
 *          still gets explicit not-enabled);
 *      (c) the race, in-memory: a merge-applying writeSymbol + a doc
 *          flipped to enabled:true between read and write — the final
 *          doc stays enabled:true with a pending marker.
 *    No creds, no network.
 *  - --live: the same race against REAL prod Firestore via
 *    `buildPromoteDeps` — a scratch st-symbols doc (ZZZTVER1787) is
 *    seeded enabled:false/rejected, flipped to enabled:true inside the
 *    handler's read→write window, then read back asserting the merge
 *    preserved enabled:true. Refuses to run if the doc exists; deletes
 *    it on teardown.
 *
 * Run:  npx tsx scripts/verify/watchlist-promote-clobber-1787.ts         (dry — offline)
 *       npx tsx scripts/verify/watchlist-promote-clobber-1787.ts --live  (needs ADC;
 *         writes+deletes one prod st-symbols doc)
 * Pass: all OK. Fail: FAIL lines + exit 1.
 */

import {
  handlePromoteToTracked,
  buildPromoteDeps,
  type PromoteToTrackedDeps,
  type StSymbolPatch,
} from '../../functions/src/tracked-symbols.callables';
import {
  ST_SYMBOLS_ROOT,
  StSymbolSource,
  type StSymbol,
} from '../../functions/src/common/st-collections';
import { db } from '../../functions/src/firebase-admin-init';

const LIVE = process.argv.includes('--live');
const VERIFY_SYMBOL = 'ZZZTVER1787';

let checks = 0;
let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  checks++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

function req(data: unknown): { data: unknown; auth: { uid: string } } {
  return { data, auth: { uid: 'verify-script' } };
}

interface DocWrite { symbol: string; patch: StSymbolPatch; }

function memDeps(
  docs: Record<string, StSymbol>,
  result: { status: 'accepted' } | { status: 'rejected'; reason?: string } = { status: 'accepted' },
): PromoteToTrackedDeps & { saCalls: string[]; writes: DocWrite[] } {
  const saCalls: string[] = [];
  const writes: DocWrite[] = [];
  return {
    saCalls,
    writes,
    readSymbol: async (symbol) => docs[symbol],
    writeSymbol: async (symbol, patch) => { writes.push({ symbol, patch }); },
    callAddTrackedSymbol: async (symbol) => { saCalls.push(symbol); return result; },
  };
}

const REJECTED_DOC: StSymbol = {
  symbol: VERIFY_SYMBOL,
  enabled: false,
  createdAt: '2026-01-01T00:00:00Z',
  source: StSymbolSource.MANUAL_ADD,
  promotion: {
    requestedAt: '2026-11-27T00:00:00Z',
    status: 'rejected',
    rejectReason: 'delisted',
  },
};

async function main(): Promise<void> {
  // ── Dry leg (a): existing doc → pending patch omits `enabled` ───────────
  {
    const deps = memDeps({ [VERIFY_SYMBOL]: { ...REJECTED_DOC } });
    const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
    const patch = deps.writes[0]?.patch;
    check('existing doc → pending patch omits `enabled` (#1787 contract)',
      res.status === 'accepted'
      && deps.writes.length === 1
      && patch != null
      && !('enabled' in patch)
      && patch.promotion?.status === 'pending');
  }

  // ── Dry leg (b): absent doc → patch still writes enabled:false ─────────
  {
    const deps = memDeps({});
    const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
    check('absent doc → create still writes enabled:false',
      res.status === 'accepted'
      && deps.writes[0]?.patch?.enabled === false);
  }

  // ── Dry leg (c): the race — consumer enable lands between read+write ────
  {
    const docs: Record<string, StSymbol> = { [VERIFY_SYMBOL]: { ...REJECTED_DOC } };
    const deps: PromoteToTrackedDeps = {
      readSymbol: async (symbol) => {
        const snap = docs[symbol];
        // The partner-symbol-added consumer wins the window between the
        // handler's dedupe read and its pending write.
        docs[symbol] = { ...docs[symbol], enabled: true };
        return snap;
      },
      // Merge-write semantics: omitted top-level fields are preserved.
      writeSymbol: async (symbol, patch) => {
        docs[symbol] = { ...docs[symbol], ...patch } as StSymbol;
      },
      callAddTrackedSymbol: async () => ({ status: 'accepted' }),
    };
    const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
    check('race: mid-flight consumer enable survives the pending write',
      res.status === 'accepted'
      && docs[VERIFY_SYMBOL].enabled === true
      && docs[VERIFY_SYMBOL].promotion?.status === 'pending',
      `enabled=${docs[VERIFY_SYMBOL].enabled} promotion=${docs[VERIFY_SYMBOL].promotion?.status}`);
  }

  if (!LIVE) {
    console.log(`\ndry run complete: ${checks} checks, ${failures} failures`);
    process.exit(failures === 0 ? 0 : 1);
  }

  // ── Live leg: the race against real prod Firestore ─────────────────────
  {
    const ref = db.collection(ST_SYMBOLS_ROOT).doc(VERIFY_SYMBOL);
    const prior = await ref.get();
    check('live: verify doc does not already exist (safe to create)', !prior.exists);
    if (prior.exists) {
      console.log(`\naborting live leg — ${VERIFY_SYMBOL} doc exists; refusing to touch it`);
      process.exit(1);
    }
    try {
      await ref.set(REJECTED_DOC);
      const base = buildPromoteDeps(async () => ({ status: 'accepted' }));
      const deps: PromoteToTrackedDeps = {
        ...base,
        readSymbol: async (symbol) => {
          const snap = await base.readSymbol(symbol);
          // The consumer's enabled:true merge lands inside the
          // read→write window — the #1787 race, against real Firestore.
          await ref.set({ enabled: true }, { merge: true });
          return snap;
        },
      };
      const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
      check('live: handler accepted against real Firestore', res.status === 'accepted');

      const snap = await ref.get();
      const doc = snap.data() as StSymbol | undefined;
      check('live: enabled:true survives the pending write; marker is pending',
        doc?.enabled === true
        && doc?.promotion?.status === 'pending'
        && doc?.promotion?.rejectReason === undefined,
        doc ? `enabled=${doc.enabled} promotion=${JSON.stringify(doc.promotion)}` : 'doc missing');
    } finally {
      await ref.delete();
      const gone = await ref.get();
      check('live: test doc cleaned up', !gone.exists);
    }
  }

  console.log(`\nlive run complete: ${checks} checks, ${failures} failures`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('verify crashed:', e);
  process.exit(1);
});
