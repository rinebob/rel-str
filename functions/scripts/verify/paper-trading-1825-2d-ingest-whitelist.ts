/**
 * paper-trading-1825-2d-ingest-whitelist.ts — verify the auto-paper ingest
 * allowlist admits the 2D_* trend-rider family (task #1825, Blueprint
 * #1818, Thread #1086; #553 paper-trading pipeline).
 *
 * #1823 made the nightly worker emit `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`
 * st-signals records; this task whitelists them for paper ingest. The mint
 * path shares `MINTABLE_SIGNAL_TYPE_RE`/`signalTradeDesc`, which previously
 * gated on `D_` only — and would have dedupe-collided a 2D twin onto its
 * same-barDate D tradeId. This script proves:
 *
 *   - SELF-TEST (offline, FAIL-loud): the default scope carries all four
 *     2D types, each maps to a `2D`-suffixed desc, D/2D twins mint distinct
 *     tradeIds, and W_/M_ still throw.
 *   - END-TO-END (offline): `runAutoPaperIngestFill` on a D+2D same-barDate
 *     fixture mints TWO trades — `signalTimeframe '2D'` stamped, distinct
 *     tradeIds (`-EQV1L` vs `-EQV1L2D`).
 *   - LIVE CONFIG (prod, read-only): the real `st-config/autoPaper` doc —
 *     whether a configured `signalTypes` override would mask the new
 *     defaults.
 *   - POST-DEPLOY (informational): recent `paper-trading` trade docs with
 *     a `*2D` desc — the "first live 2D ingest eyeballed" artifact (0
 *     expected until the first post-deploy 2D firing night).
 *
 * Usage:
 *   npx tsx scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts
 *     run from functions/ — needs ADC (prod Firestore), READ-ONLY.
 *   SKIP_LIVE=true   run only the offline legs (1–2) — no ADC needed.
 *
 * PASS: every check prints PASS and the summary shows 0 failures.
 */

import 'dotenv/config';

import {
  AUTO_PAPER_DEFAULT_SIGNAL_TYPES,
  resolveAutoPaperScope,
  runAutoPaperIngestFill,
  type AutoPaperIngestFillDeps,
} from '../../src/paper-trading/passes/auto-paper-ingest-pass';
import {
  signalTradeDesc,
  MINTABLE_SIGNAL_TYPE_RE,
} from '@paper-trading/ids';
import {
  ST_CONFIG_ROOT,
  AUTO_PAPER_CONFIG_DOC,
  stPaperTradingItemsPath,
} from '../../src/common/st-collections';
import { StPaperTradingKind } from '../../src/common/st-collections';
import { StSignalDirection, type StSignalEntry } from '../../src/st-cloud-function/signals';
import type { AutoPaperConfig } from '../../src/common/st-collections';
import type { ApplyFillResult, EntryFillInput } from '../../src/paper-trading/ledger';

const SKIP_LIVE = process.env.SKIP_LIVE === 'true';
const TWO_D_TYPES = [
  '2D_ST_TREND_RIDER_V1_LONG',
  '2D_ST_TREND_RIDER_V1_SHORT',
  '2D_ST_TREND_RIDER_V2_LONG',
  '2D_ST_TREND_RIDER_V2_SHORT',
];

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function main(): Promise<number> {
  console.log('#1825 auto-paper 2D whitelist audit\n');

  // ── Leg 1: allowlist + desc contract (offline, FAIL-loud) ──────────────
  const scope = resolveAutoPaperScope({ enabled: true, lists: ['*'] });
  check('default scope carries all four 2D_* types',
    TWO_D_TYPES.every((t) => scope.signalTypes.includes(t)),
    `missing: ${TWO_D_TYPES.filter((t) => !scope.signalTypes.includes(t)).join(', ')}`);
  check('AUTO_PAPER_DEFAULT_SIGNAL_TYPES = 4 D + 4 2D',
    AUTO_PAPER_DEFAULT_SIGNAL_TYPES.length === 8
    && TWO_D_TYPES.every((t) => AUTO_PAPER_DEFAULT_SIGNAL_TYPES.includes(t)),
    `got: ${AUTO_PAPER_DEFAULT_SIGNAL_TYPES.join(', ')}`);

  for (const t of TWO_D_TYPES) {
    const dTwin = `D_${t.slice(3)}`;
    const desc = (() => { try { return signalTradeDesc(t); } catch { return '<threw>'; } })();
    check(`signalTradeDesc('${t}') is a distinct 2D desc`,
      desc !== '<threw>' && desc !== signalTradeDesc(dTwin) && desc.endsWith('2D'),
      `got ${desc} vs D-twin ${(() => { try { return signalTradeDesc(dTwin); } catch { return '<threw>'; } })()}`);
  }
  check('W_/M_ types still throw (non-trend-rider families unadmitted)',
    !MINTABLE_SIGNAL_TYPE_RE.test('W_ST_TREND_RIDER_V1_LONG')
    && !MINTABLE_SIGNAL_TYPE_RE.test('M_ST_TREND_RIDER_V2_SHORT'));

  // ── Leg 2: end-to-end mint (offline, fake deps) ─────────────────────────
  const V1L = 'D_ST_TREND_RIDER_V1_LONG';
  const TD = '2D_ST_TREND_RIDER_V1_LONG';
  const BARDATE = '2026-10-08';
  const fills: { tradeId: string; tradeOverrides: NonNullable<EntryFillInput['tradeOverrides']> }[] = [];
  const base: StSignalEntry = {
    signalType: V1L,
    direction: StSignalDirection.LONG,
    status: 'CONFIRMED',
    timeframe: 'D',
    barDate: BARDATE,
    marketDate: '2026-10-08',
    indicators: {},
  };
  const deps: AutoPaperIngestFillDeps = {
    listCandidates: async () => ['AAPL'],
    listMembers: async () => ['AAPL'],
    getSignals: async () => ({
      [V1L]: base,
      [TD]: { ...base, signalType: TD, timeframe: '2D' },
    }),
    getSymbolMeta: async () => ({}),
    getEquityQuotes: async () => ({ results: [{ quote: { symbol: 'AAPL', last_trade_price: 250 } }] }),
    getTrade: async () => null,
    applyEntryFill: async (input) => {
      fills.push({ tradeId: input.tradeId, tradeOverrides: input.tradeOverrides ?? {} });
      return {} as ApplyFillResult;
    },
    writeRawQuote: async () => {},
    now: () => new Date('2026-10-09T20:00:00Z'),
  };
  const summary = await runAutoPaperIngestFill(
    { runId: 'self-test', marketDate: '2026-10-08' },
    { global: false, lists: ['PRIMARY'], signalTypes: [V1L, TD] },
    deps,
  );
  check('D + 2D same-barDate mint two distinct trades (no dedupe collision)',
    summary.created === 2 && new Set(fills.map((f) => f.tradeId)).size === 2,
    `created=${summary.created} ids=${fills.map((f) => f.tradeId).join(', ')}`);
  const td = fills.find((f) => f.tradeOverrides.signalType === TD);
  check('2D mint stamps signalTimeframe 2D + 2D desc on tradeId',
    !!td && td.tradeOverrides.signalTimeframe === '2D' && td.tradeId.endsWith('-EQV1L2D'),
    `got: ${td ? td.tradeId + '/' + td.tradeOverrides.signalTimeframe : 'no 2D fill'}`);

  if (SKIP_LIVE) {
    console.log('  (legs 3–4 skipped — SKIP_LIVE=true)');
  } else {
    const { db } = await import('../../src/firebase-admin-init');

    // ── Leg 3: live config (prod, read-only) ────────────────────────────
    const cfgSnap = await db
      .collection(ST_CONFIG_ROOT)
      .doc(AUTO_PAPER_CONFIG_DOC)
      .get();
    const cfg = (cfgSnap.exists ? cfgSnap.data() : null) as AutoPaperConfig | null;
    if (!cfg) {
      check('st-config/autoPaper exists', false, 'doc missing — ingest is config-gated off anyway');
    } else {
      const override = Array.isArray(cfg.signalTypes) && cfg.signalTypes.length > 0;
      const effective = override ? cfg.signalTypes! : [...AUTO_PAPER_DEFAULT_SIGNAL_TYPES];
      check('effective ingest scope admits 2D_*',
        TWO_D_TYPES.every((t) => effective.includes(t)),
        override
          ? `config signalTypes OVERRIDE masks the new defaults: ${cfg.signalTypes!.join(', ')} — hand-edit the doc to admit 2D_*`
          : 'defaults apply');
      console.log(`  ····  autoPaper: enabled=${cfg.enabled} lists=${JSON.stringify(cfg.lists)} ` +
        `signalTypes=${override ? 'OVERRIDE ' + JSON.stringify(cfg.signalTypes) : '(defaults)'}`);
    }

    // ── Leg 4: post-deploy artifact scan (informational) ────────────────
    const trades = await db
      .collection(stPaperTradingItemsPath(StPaperTradingKind.TRADE))
      .where('signalType', 'in', TWO_D_TYPES)
      .get();
    const twoDTrades = trades.docs.map((d) => d.id);
    console.log(`  ····  trade docs with a 2D_* signalType: ${twoDTrades.length}` +
      (twoDTrades.length ? ` — ${twoDTrades.join(' | ')}` : ' (0 expected until first post-deploy 2D firing night)'));
    if (twoDTrades.length) {
      console.log('        ↳ QA flag — eyeball the first live 2D ingest before it compounds (AC3).');
    }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  return fail === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error(e);
  process.exit(1);
});
