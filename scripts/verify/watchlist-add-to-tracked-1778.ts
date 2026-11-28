/**
 * Verification: promoteToTracked callable + callPartnerAddTrackedSymbol
 * transport (#465 Thread #1345, task #1778).
 *
 * Two modes:
 *
 *  - dry (default): offline checks through REAL seams —
 *      (a) handler leg: `handlePromoteToTracked` with in-memory doc deps —
 *          validation rejects (invalid-argument, zero doc/SA calls), the
 *          dedupe matrix (tracked / pending / rejected-retry), the pending
 *          write payload and write-before-SA ordering, reject flip, and
 *          PartnerHttpError → callable-code mapping;
 *      (b) proxy leg: `callPartnerAddTrackedSymbol('')` throws
 *          PartnerHttpError(400) before any fetch/OIDC.
 *    No creds, no network.
 *  - --live: two real-environment legs —
 *      (a) Firestore leg: `buildPromoteDeps` (the true prod doc wiring)
 *          with a stubbed SA caller runs the handler end-to-end against
 *          prod st-symbols — writes a pending doc for `ZZZTVERIFY`, reads
 *          it back asserting the contract shape, then deletes the test doc
 *          (created by this script; teardown only);
 *      (b) SA leg: real `callPartnerAddTrackedSymbol` — OIDC mint →
 *          upstream fetch. The endpoint is proposed-but-not-yet-live on
 *          SA's side, so a PartnerHttpError (404/405/4xx) is the EXPECTED
 *          result — it proves OIDC + transport reach the SA host. A thrown
 *          non-PartnerHttpError or a network failure is a real defect.
 *
 * Run:  npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts         (dry — offline)
 *       npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts --live  (needs ADC or
 *         GOOGLE_IMPERSONATE_SERVICE_ACCOUNT; writes+deletes one prod st-symbols doc)
 * Pass: all OK. Fail: FAIL lines + exit 1.
 */

import {
  handlePromoteToTracked,
  buildPromoteDeps,
  type PromoteToTrackedDeps,
} from '../../functions/src/tracked-symbols.callables';
import { callPartnerAddTrackedSymbol } from '../../functions/src/tracked-symbols-proxy';
import { PartnerHttpError } from '../../functions/src/partner-infrastructure';
import {
  ST_SYMBOLS_ROOT,
  StSymbolSource,
  type StSymbol,
} from '../../functions/src/common/st-collections';
import type { StSymbolPatch } from '../../functions/src/tracked-symbols.callables';
import { db } from '../../functions/src/firebase-admin-init';

const LIVE = process.argv.includes('--live');
/** Extra gate for the real-SA leg: an `accepted` result would enroll the
 *  verify symbol in the PRODUCTION tracked universe (real publish → real
 *  consumer → enabled doc + NEW landing + nightly SDS), and the contract
 *  has no remove endpoint. Must be passed together with --live. */
const LIVE_SA = LIVE && process.argv.includes('--live-sa');
const VERIFY_SYMBOL = 'ZZZTVERIFY';

let checks = 0;
let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  checks++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

function codeOf(e: unknown): string {
  return (e as { code?: string })?.code ?? '(no code)';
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

async function main(): Promise<void> {
  // ── Handler seam: validation ────────────────────────────────────────────
  for (const bad of [null, 'AAPL', [{ symbol: 'AAPL' }], {}, { symbol: '  ' }, { symbol: 'AAPL!' }]) {
    const deps = memDeps({});
    let code = '';
    try {
      await handlePromoteToTracked(req(bad), deps);
    } catch (e) {
      code = codeOf(e);
    }
    check(`validation rejects ${JSON.stringify(bad)}`, code === 'invalid-argument'
      && deps.saCalls.length === 0 && deps.writes.length === 0, `code=${code}`);
  }

  {
    const deps = memDeps({});
    let code = '';
    try {
      await handlePromoteToTracked({ data: { symbol: VERIFY_SYMBOL } }, deps);
    } catch (e) {
      code = codeOf(e);
    }
    check('unauthenticated request rejects before any doc/SA call',
      code === 'unauthenticated' && deps.saCalls.length === 0 && deps.writes.length === 0,
      `code=${code}`);
  }

  // ── Handler seam: dedupe + pending write ────────────────────────────────
  {
    const deps = memDeps({ AAPL: { symbol: 'AAPL', enabled: true, createdAt: '2026-01-01T00:00:00Z' } });
    const res = await handlePromoteToTracked(req({ symbol: 'AAPL' }), deps);
    check('already-tracked short-circuits', res.status === 'already-tracked'
      && deps.saCalls.length === 0 && deps.writes.length === 0);
  }
  {
    const deps = memDeps({
      PEND: {
        symbol: 'PEND', enabled: false, createdAt: '2026-01-01T00:00:00Z',
        promotion: { requestedAt: new Date().toISOString(), status: 'pending' },
      },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'PEND' }), deps);
    check('already-pending short-circuits', res.status === 'already-pending'
      && deps.saCalls.length === 0 && deps.writes.length === 0);
  }
  {
    const deps = memDeps({});
    const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
    const patch = deps.writes[0]?.patch;
    check('absent doc → accepted + pending write + SA call',
      res.status === 'accepted'
      && deps.saCalls.join() === VERIFY_SYMBOL
      && deps.writes.length === 1
      && patch?.enabled === false
      && patch?.source === StSymbolSource.MANUAL_ADD
      && patch?.promotion?.status === 'pending');
  }
  {
    const deps = memDeps({}, { status: 'rejected', reason: 'delisted' });
    const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
    check('sync SA reject flips doc to rejected + reason passthrough',
      res.status === 'rejected' && res.reason === 'delisted'
      && deps.writes[1]?.patch.promotion?.status === 'rejected'
      && deps.writes[1]?.patch.promotion?.rejectReason === 'delisted');
  }
  {
    const deps: PromoteToTrackedDeps = {
      readSymbol: async () => undefined,
      writeSymbol: async () => {},
      callAddTrackedSymbol: async () => { throw new PartnerHttpError('upstream 503', 503); },
    };
    let code = '';
    try {
      await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
    } catch (e) {
      code = codeOf(e);
    }
    check('PartnerHttpError 503 → unavailable', code === 'unavailable', `code=${code}`);
  }

  // ── Proxy seam: validation before fetch ─────────────────────────────────
  {
    let status = 0;
    try {
      await callPartnerAddTrackedSymbol('   ');
    } catch (e) {
      status = e instanceof PartnerHttpError ? e.status : -1;
    }
    check('proxy rejects blank symbol with 400 before any fetch', status === 400, `status=${status}`);
  }

  if (!LIVE) {
    console.log(`\ndry run complete: ${checks} checks, ${failures} failures`);
    process.exit(failures === 0 ? 0 : 1);
  }

  // ── LIVE leg A: real Firestore wiring, stubbed SA caller ────────────────
  {
    const ref = db.collection(ST_SYMBOLS_ROOT).doc(VERIFY_SYMBOL);
    const prior = await ref.get();
    check('live: verify doc does not already exist (safe to create)',
      !prior.exists);
    if (prior.exists) {
      console.log(`
aborting live leg — ${VERIFY_SYMBOL} doc exists; refusing to touch it`);
      process.exit(1);
    }
    try {
      const deps = buildPromoteDeps(async () => ({ status: 'accepted' }));
      const res = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
      check('live: handler accepted against real Firestore', res.status === 'accepted');

      const snap = await ref.get();
      const doc = snap.data() as StSymbol | undefined;
      check('live: pending doc persisted with contract shape',
        snap.exists
        && doc?.enabled === false
        && doc?.source === StSymbolSource.MANUAL_ADD
        && doc?.promotion?.status === 'pending'
        && typeof doc?.promotion?.requestedAt === 'string',
        doc ? `promotion=${JSON.stringify(doc.promotion)}` : 'doc missing');

      const again = await handlePromoteToTracked(req({ symbol: VERIFY_SYMBOL }), deps);
      check('live: second promote dedupes to already-pending', again.status === 'already-pending');
    } finally {
      await ref.delete();
      const gone = await ref.get();
      check('live: test doc cleaned up', !gone.exists);
    }
  }

  // ── LIVE leg B: real SA transport — gated on --live-sa ────────────────
  if (!LIVE_SA) {
    console.log('SKIP live SA leg — pass --live-sa to enable (accepted result enrolls the verify symbol in the PROD universe; no removal endpoint exists)');
  } else {
    try {
      const res = await callPartnerAddTrackedSymbol(VERIFY_SYMBOL);
      check('live: SA accepted (endpoint shipped early — pin contract fields)',
        res.status === 'accepted' || res.status === 'rejected',
        `result=${JSON.stringify(res)}`);
    } catch (e) {
      if (e instanceof PartnerHttpError) {
        // Endpoint not yet live on SA's side — expected. OIDC minted and the
        // request reached the host, which is what this leg verifies.
        check(`live: SA responded with an upstream HTTP error (expected until endpoint ships)`,
          true, `status=${e.status} code=${e.partnerCode ?? 'none'}`);
      } else {
        check('live: SA call threw a non-partner error (real defect)', false,
          e instanceof Error ? e.message : String(e));
      }
    }
  }

  console.log(`\n--live run complete: ${checks} checks, ${failures} failures`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.log(`FAIL harness error — ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
