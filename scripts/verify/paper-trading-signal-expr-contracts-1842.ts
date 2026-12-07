/**
 * Verification: signal-expression shared contracts (task #1842,
 * Thread #1829) — the curated fan-out variant lists, the multi-leg
 * staged-ticket terms fields, and the terminal `unfillable` ticket
 * state + its writer transition.
 *
 * Exercises the REAL code paths (registry validator, terms validator,
 * StOrderTicketWriter transitions) — storage is a minimal in-memory
 * doc store behind the writer's deps seam; no credentials needed.
 *
 * Usage: npx tsx scripts/verify/paper-trading-signal-expr-contracts-1842.ts
 *
 * Pass: every check prints OK and the script exits 0.
 */

import {
  REPLAY_VARIANTS,
  SIGNAL_EXPRESSION_VARIANT_LISTS,
  validateSignalExpressionLists,
} from '../../shared/options-replay-templates';
import {
  ST_TICKET_STATES,
  validateStTicketTerms,
} from '../../shared/st-order-tickets';
import { OptionType } from '../../shared/options-common';
import { TradeSide } from '../../shared/common';
import { StOrderTicketWriter } from '../../functions/src/order-tickets/st-order-ticket-writer';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures++;
}

function threw(fn: () => void): boolean {
  try { fn(); return false; } catch { return true; }
}

// ── 1. Lists + drift guard ─────────────────────────────────────────────────

check('lists pin LONG/SHORT defaults',
  JSON.stringify(SIGNAL_EXPRESSION_VARIANT_LISTS) ===
    JSON.stringify({ long: ['cds-45-40-15', 'lc-30-20'], short: ['pds-45-40-15', 'lp-45-30'] }));

const listErrs = validateSignalExpressionLists();
check('validateSignalExpressionLists() clean on shipped lists', listErrs.length === 0,
  listErrs.join('; '));

check('guard flags a credit variant', validateSignalExpressionLists(
  { long: ['pcs-45-20-5'], short: ['lp-45-30'] }, REPLAY_VARIANTS,
).some((e) => e.includes('pcs-45-20-5') && e.includes('debit')));

check('guard flags an unknown id', validateSignalExpressionLists(
  { long: ['xx-99-99'], short: ['lp-45-30'] }, REPLAY_VARIANTS,
).some((e) => e.includes('xx-99-99')));

// ── 2. Terms fields + optionLike ───────────────────────────────────────────

const signalTerms = {
  symbol: 'QQQ',
  side: 'buy' as const,
  dollarAmount: 1000,
  expressionLegs: [
    { kind: 'option' as const, type: OptionType.CALL, targetDelta: 0.4, dte: 45, side: TradeSide.LONG },
    { kind: 'option' as const, type: OptionType.CALL, targetDelta: 0.15, dte: 45, side: TradeSide.SHORT },
  ],
  expressionVariantId: 'cds-45-40-15',
  signalDate: '2026-11-20',
};
check('signal-expression terms validate (dollarAmount notional)',
  !threw(() => validateStTicketTerms(signalTerms)));

check('expressionLegs terms are option-like (integer qty rule)',
  threw(() => validateStTicketTerms({ ...signalTerms, dollarAmount: undefined, quantity: 1.5 })));

// ── 3. unfillable state + writer transition ────────────────────────────────

check('unfillable in ST_TICKET_STATES', ST_TICKET_STATES.includes('unfillable'));

const store = new Map<string, Record<string, unknown>>();
const refPaths = new WeakMap<object, string>();
const NOW = '2026-12-04T12:00:00.000Z';

const makeRef = (path: string) => {
  const ref = {
    path,
    get: async () => ({
      exists: store.has(path),
      data: () => store.get(path),
    }),
    update: async (fields: Record<string, unknown>) => {
      if (!store.has(path)) throw new Error('missing doc');
      store.set(path, { ...store.get(path), ...fields });
    },
  };
  refPaths.set(ref, path);
  return ref;
};

const fakeDb = {
  collection: (path: string) => ({
    doc: (id: string) => makeRef(`${path}/${id}`),
    where: (field: string, _op: string, value: unknown) => ({
      get: async () => ({
        docs: [...store.entries()]
          .filter(([p]) => p.startsWith(`${path}/`))
          .filter(([, d]) => d[field] === value)
          .map(([p]) => ({ id: p.split('/').pop()!, data: () => store.get(p) })),
      }),
    }),
  }),
  doc: (path: string) => makeRef(path),
  runTransaction: async <T>(fn: (txn: unknown) => Promise<T>): Promise<T> => {
    const txn = {
      get: async (ref: object) => ({
        exists: store.has(refPaths.get(ref)!),
        data: () => store.get(refPaths.get(ref)!),
      }),
      update: (ref: object, fields: Record<string, unknown>) => {
        const p = refPaths.get(ref)!;
        if (!store.has(p)) throw new Error('missing doc');
        store.set(p, { ...store.get(p), ...fields });
      },
    };
    return fn(txn);
  },
};

const writer = new StOrderTicketWriter({
  db: fakeDb as never,
  logger: { warn: () => {}, error: () => {} } as never,
});

async function main(): Promise<void> {
  const path = 'st-order-tickets/pap_verify-1842';
  store.set(path, {
    id: 'pap_verify-1842',
    mode: 'paper',
    state: 'staged',
    origin: { type: 'signal' },
    terms: signalTerms,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const res = await writer.markUnfillable(
    'pap_verify-1842',
    { category: 'no_match', message: 'no pick at coordinate on signal day' },
    NOW,
  );
  check('staged → unfillable applies', res.applied === true && res.from === 'staged');
  const doc = store.get(path)!;
  check('unfillable doc stamps lastError + terminalAt',
    doc.state === 'unfillable' &&
      (doc.lastError as { category?: string }).category === 'no_match' &&
      doc.terminalAt === NOW);

  const fill = await writer.markFilled(
    'pap_verify-1842',
    { averagePrice: 2.5, filledQty: 4, filledAt: NOW },
    NOW,
  );
  check('unfillable → filled rejected (terminal)',
    fill.applied === false && store.get(path)!.state === 'unfillable');

  console.log('');
  console.log(failures === 0 ? 'PASS' : `FAIL (${failures} checks failed)`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
