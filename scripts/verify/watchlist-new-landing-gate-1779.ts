/**
 * Verification: processSymbolAdded NEW-landing gate on the promotion
 * marker (#465 Thread #1345, task #1779).
 *
 * Two modes:
 *
 *  - dry (default): offline checks through the REAL per-symbol seam
 *    `handleAddedSymbol` with in-memory deps — pending/rejected/enrolled
 *    markers all skip the NEW-list write and stamp enrolled (requestedAt
 *    carried, rejectReason dropped); a marker-free symbol still lands in
 *    NEW for every `source` variant including absent (SA-initiated
 *    regression pin); non-ok backfill writes nothing; a failing list
 *    write does not fail the symbol.
 *    No creds, no network.
 *  - --live: real-Firestore leg — `handleAddedSymbol` runs against prod
 *    `st-symbols` + `st-symbol-lists` through `prodAddedSymbolDeps`,
 *    with ONLY the Firestore legs real (readSymbol/writeSymbol/
 *    addToNewList); the history backfill, overview fetch, and ST-run
 *    trigger are stubbed because the real ones enqueue real work and
 *    burn SA calls. Seeds + deletes three test docs:
 *      ZZZGATE1 — promotion.status:'pending' marker → NEW untouched,
 *                 doc upgraded enabled+enrolled (requestedAt preserved)
 *      ZZZGATE2 — no marker → lands in NEW (regression), doc enabled
 *      ZZZGATE3 — promotion.status:'rejected' + rejectReason → NEW
 *                 untouched, enrolled stamp drops rejectReason
 *    Teardown restores prod state (docs deleted, ZZZGATE2 arrayRemoved
 *    from the NEW list).
 *
 * Run:  npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts         (dry — offline)
 *       npx tsx scripts/verify/watchlist-new-landing-gate-1779.ts --live  (needs ADC or
 *         GOOGLE_IMPERSONATE_SERVICE_ACCOUNT; creates+deletes 3 prod st-symbols
 *         docs and touches the NEW list for ZZZGATE2 only)
 * Pass: all OK. Fail: FAIL lines + exit 1.
 */

import {
  handleAddedSymbol,
  prodAddedSymbolDeps,
  addSymbolToDefaultList,
  type AddedSymbolDeps,
} from '../../functions/src/symbol-data-sync/symbol-data-symbol-added';
import type { SymbolAddedPayloadV1 } from '../../functions/src/common/st-symbol-added-helpers';
import {
  DEFAULT_SYMBOL_LIST_NAME,
  ST_SYMBOL_LISTS_ROOT,
  ST_SYMBOLS_ROOT,
  StSymbolSource,
  type StSymbol,
  type StSymbolPatch,
} from '../../functions/src/common/st-collections';
import { db, FieldValue } from '../../functions/src/firebase-admin-init';

const LIVE = process.argv.includes('--live');

const BODY: SymbolAddedPayloadV1 = {
  version: 'v1',
  symbols: ['X'],
  addedAtUTC: '2026-11-28T20:00:00Z',
  status: 'ready',
  availableIntervals: ['D', 'W', 'M'],
  source: 'manual-add',
};

let checks = 0;
let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  checks++;
  if (ok) {
    console.log(`OK   ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

interface SeededDeps extends AddedSymbolDeps {
  listCalls: string[];
  writes: Array<{ symbol: string; doc: StSymbolPatch }>;
  runCalls: string[];
  overviewCalls: string[];
}

function memDeps(
  docs: Record<string, Partial<StSymbol>>,
  opts: { syncStatus?: string; listFails?: boolean } = {},
): SeededDeps {
  const listCalls: string[] = [];
  const writes: SeededDeps['writes'] = [];
  const runCalls: string[] = [];
  const overviewCalls: string[] = [];
  return {
    listCalls,
    writes,
    runCalls,
    overviewCalls,
    readSymbol: async (symbol) => docs[symbol],
    writeSymbol: async (symbol, doc) => {
      writes.push({ symbol, doc });
      // Simulate Firestore merge:true — deep-merge promotion, sentinels delete.
      const prev = docs[symbol];
      const merged: Partial<StSymbol> = { ...prev, ...doc };
      if (doc.promotion) {
        const promotion = { ...(prev?.promotion ?? {}) } as Record<string, unknown>;
        for (const [k, v] of Object.entries(doc.promotion)) {
          if (v instanceof FieldValue) delete promotion[k];
          else promotion[k] = v;
        }
        merged.promotion = promotion as StSymbol['promotion'];
      }
      docs[symbol] = merged;
    },
    syncSymbol: async () => ({ status: opts.syncStatus ?? 'ok', dailyCount: 5, weeklyCount: 1, monthlyCount: 1 }),
    addToNewList: async (symbol) => {
      listCalls.push(symbol);
      if (opts.listFails) throw new Error('list blew up');
    },
    writeOverview: async (symbol) => { overviewCalls.push(symbol); },
    triggerRun: async (symbol) => { runCalls.push(symbol); },
  };
}

async function dryChecks(): Promise<void> {
  // ── Gate: pending marker ──────────────────────────────────────────────
  {
    const docs = {
      ZZZT: {
        symbol: 'ZZZT',
        enabled: false,
        createdAt: '2026-11-28T19:00:00Z',
        promotion: { requestedAt: '2026-11-28T19:00:00Z', status: 'pending' as const },
      },
    };
    const deps = memDeps(docs);
    const res = await handleAddedSymbol('ZZZT', BODY, deps);
    check('pending marker → NEW-list write skipped', res.ok === true && deps.listCalls.length === 0);
    check('pending marker → enrolled stamp, requestedAt carried',
      docs.ZZZT.promotion?.status === 'enrolled'
        && docs.ZZZT.promotion?.requestedAt === '2026-11-28T19:00:00Z');
    check('pending marker → enabled:true + overview + run still fire',
      deps.writes[0]?.doc.enabled === true && deps.overviewCalls.length === 1 && deps.runCalls.length === 1);
  }

  // ── Regression: marker-free publishes still land in NEW ───────────────
  for (const source of [undefined, 'partner-universe', 'some-new-sa-source']) {
    const deps = memDeps({});
    const res = await handleAddedSymbol('NEWSYM', { ...BODY, source }, deps);
    check(`no marker (source=${source}) → NEW-landing preserved`,
      res.ok === true && deps.listCalls.length === 1 && deps.writes[0]?.doc.promotion === undefined);
  }

  // ── Rejected marker: SA published anyway → upgrade, NEW skipped ───────
  {
    const docs = {
      RJCT: {
        symbol: 'RJCT',
        enabled: false,
        promotion: { requestedAt: '2026-11-28T19:30:00Z', status: 'rejected' as const, rejectReason: 'upstream said no' },
      },
    };
    const deps = memDeps(docs);
    const res = await handleAddedSymbol('RJCT', BODY, deps);
    const promotion = docs.RJCT.promotion;
    check('rejected marker → NEW skipped + enrolled + rejectReason dropped',
      res.ok === true && deps.listCalls.length === 0
        && promotion?.status === 'enrolled'
        && promotion?.requestedAt === '2026-11-28T19:30:00Z'
        && promotion?.rejectReason === undefined);
  }

  // ── Already-enrolled: idempotent republish ────────────────────────────
  {
    const docs = {
      DONE: { symbol: 'DONE', enabled: true, promotion: { requestedAt: 't0', status: 'enrolled' as const } },
    };
    const deps = memDeps(docs);
    const res = await handleAddedSymbol('DONE', BODY, deps);
    check('enrolled marker → republish still skips NEW',
      res.ok === true && deps.listCalls.length === 0 && docs.DONE.promotion?.status === 'enrolled');
  }

  // ── Preserved behavior pins ───────────────────────────────────────────
  {
    const deps = memDeps({}, { syncStatus: 'partial' });
    const res = await handleAddedSymbol('ZZZT', BODY, deps);
    check('non-ok backfill → ok:false, zero writes and zero follow-ups',
      res.ok === false && deps.writes.length === 0 && deps.listCalls.length === 0);
  }
  {
    const deps = memDeps({}, { listFails: true });
    const res = await handleAddedSymbol('OKSYM', BODY, deps);
    check('NEW-list write failure does not fail the symbol',
      res.ok === true && deps.listCalls.length === 1 && deps.runCalls.length === 1);
  }
  {
    const deps = memDeps({});
    await handleAddedSymbol('SRC', { ...BODY, source: 'partner-universe' }, deps);
    check('partner-universe source written into the merge',
      deps.writes[0]?.doc.source === StSymbolSource.PARTNER_UNIVERSE);
  }
}

// ── --live leg: real Firestore gate behavior ────────────────────────────

const GATE1 = 'ZZZGATE1'; // pending marker
const GATE2 = 'ZZZGATE2'; // no marker → NEW-landing regression
const GATE3 = 'ZZZGATE3'; // rejected marker

/** Deps with real Firestore legs; backfill/overview/run stubbed (the real
 *  ones enqueue real ST-run tasks and burn SA calls). */
function liveDeps(): SeededDeps {
  const real = prodAddedSymbolDeps(db);
  const listCalls: string[] = [];
  const writes: SeededDeps['writes'] = [];
  const runCalls: string[] = [];
  const overviewCalls: string[] = [];
  return {
    listCalls,
    writes,
    runCalls,
    overviewCalls,
    readSymbol: real.readSymbol,
    writeSymbol: async (symbol, doc) => { writes.push({ symbol, doc }); await real.writeSymbol(symbol, doc); },
    syncSymbol: async () => ({ status: 'ok', dailyCount: 5, weeklyCount: 1, monthlyCount: 1 }),
    addToNewList: async (symbol) => { listCalls.push(symbol); await real.addToNewList(symbol); },
    writeOverview: async (symbol) => { overviewCalls.push(symbol); },
    triggerRun: async (symbol) => { runCalls.push(symbol); },
  };
}

async function newListSymbols(): Promise<string[]> {
  const snap = await db.collection(ST_SYMBOL_LISTS_ROOT).doc(DEFAULT_SYMBOL_LIST_NAME).get();
  const data = snap.data();
  return Array.isArray(data?.symbols) ? data.symbols : [];
}

async function liveChecks(): Promise<void> {
  const symbols = [GATE1, GATE2, GATE3];
  for (const s of symbols) {
    const snap = await db.collection(ST_SYMBOLS_ROOT).doc(s).get();
    if (snap.exists) {
      console.log(`aborting live leg — ${s} doc exists; refusing to touch it`);
      process.exit(1);
    }
  }
  check('live: all three gate docs absent (safe to seed)', true);

  // Snapshot whether the NEW list doc pre-exists — if the run creates it,
  // teardown must delete it outright rather than leave an empty doc behind.
  const newListExisted = (await db.collection(ST_SYMBOL_LISTS_ROOT)
    .doc(DEFAULT_SYMBOL_LIST_NAME).get()).exists;

  const seeded: string[] = [];
  try {
    // Seed pending + rejected marker docs (the shapes promoteToTracked writes).
    await db.collection(ST_SYMBOLS_ROOT).doc(GATE1).set({
      symbol: GATE1, enabled: false, source: StSymbolSource.MANUAL_ADD,
      createdAt: '2026-11-28T19:00:00Z',
      promotion: { requestedAt: '2026-11-28T19:00:00Z', status: 'pending' },
    });
    seeded.push(GATE1);
    await db.collection(ST_SYMBOLS_ROOT).doc(GATE3).set({
      symbol: GATE3, enabled: false, source: StSymbolSource.MANUAL_ADD,
      createdAt: '2026-11-28T19:30:00Z',
      promotion: { requestedAt: '2026-11-28T19:30:00Z', status: 'rejected', rejectReason: 'verify seed' },
    });
    seeded.push(GATE3);
    check('live: marker docs seeded', true);

    const deps = liveDeps();
    const r1 = await handleAddedSymbol(GATE1, BODY, deps);
    check('live: pending-marker publish processed ok', r1.ok === true);
    const gate1Doc = (await db.collection(ST_SYMBOLS_ROOT).doc(GATE1).get()).data() as StSymbol;
    check('live: pending → enabled:true + enrolled + requestedAt preserved',
      gate1Doc?.enabled === true
        && gate1Doc?.promotion?.status === 'enrolled'
        && gate1Doc?.promotion?.requestedAt === '2026-11-28T19:00:00Z');

    const r3 = await handleAddedSymbol(GATE3, BODY, deps);
    const gate3Doc = (await db.collection(ST_SYMBOLS_ROOT).doc(GATE3).get()).data() as StSymbol;
    check('live: rejected marker → enrolled, rejectReason dropped',
      r3.ok === true
        && gate3Doc?.promotion?.status === 'enrolled'
        && gate3Doc?.promotion?.rejectReason === undefined);

    // Write-leg invariant: call addSymbolToDefaultList DIRECTLY on a marker
    // doc — the inner gate must skip the NEW write even without the
    // consumer's presence check (covers the promote-publish race window
    // and non-consumer callers like replay-missing-symbols).
    await addSymbolToDefaultList(GATE1);
    const listAfterGate = await newListSymbols();
    check('live: direct list-write on marker doc is gated (write-leg invariant)',
      !listAfterGate.includes(GATE1));

    const r2 = await handleAddedSymbol(GATE2, BODY, deps);
    seeded.push(GATE2);
    check('live: marker-free publish processed ok + landed in NEW list',
      r2.ok === true && deps.listCalls.includes(GATE2));

    const listAfter = await newListSymbols();
    check('live: NEW list contains marker-free symbol, NOT the marker symbols',
      listAfter.includes(GATE2) && !listAfter.includes(GATE1) && !listAfter.includes(GATE3));
  } finally {
    // Teardown: delete test docs + restore the NEW list to its prior state
    // (arrayRemove GATE2; delete the doc entirely if this run created it).
    for (const s of seeded) {
      await db.collection(ST_SYMBOLS_ROOT).doc(s).delete();
    }
    if (newListExisted) {
      await db.collection(ST_SYMBOL_LISTS_ROOT).doc(DEFAULT_SYMBOL_LIST_NAME)
        .set({ symbols: FieldValue.arrayRemove(GATE2) }, { merge: true });
    } else {
      await db.collection(ST_SYMBOL_LISTS_ROOT).doc(DEFAULT_SYMBOL_LIST_NAME).delete();
    }
    const leftovers = [];
    for (const s of seeded) {
      if ((await db.collection(ST_SYMBOLS_ROOT).doc(s).get()).exists) leftovers.push(s);
    }
    const listAfterCleanup = newListExisted ? await newListSymbols() : [];
    check('live: all test docs deleted + NEW list restored',
      leftovers.length === 0 && !listAfterCleanup.includes(GATE2),
      leftovers.length ? `leftover docs: ${leftovers.join(',')}` : '');
  }
}

async function main(): Promise<void> {
  await dryChecks();
  if (LIVE) {
    await liveChecks();
    console.log(`\n--live run complete: ${checks} checks, ${failures} failures`);
  } else {
    console.log(`\ndry run complete: ${checks} checks, ${failures} failures`);
  }
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('verify script crashed:', err);
  process.exit(1);
});
