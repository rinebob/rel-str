/**
 * Verify for #1919 — SHARED artifact contract + `aggregateSignalRows`.
 *
 * No Firestore involved: this task's entire runtime surface is the shared
 * pure module, so "for real" means running the real `shared/` code under
 * tsx against an artifact-shaped payload — the same shape the BE
 * generator (#1921) will write and the FE store (#1922) will read.
 *
 *   FAIL (exit 1):
 *   - artifact literals don't satisfy the contract / JSON round-trip
 *     changes the shape
 *   - version/UNCLASSIFIED constants drift from the contract
 *   - aggregateSignalRows buckets mismatch hand-computed expectations —
 *     unfiltered, per-dimension filtered, cross-filtered, attr-table miss
 *
 * Usage (from functions/):
 *   npx tsx scripts/verify/backtest-signal-histogram-1919-aggregate.ts
 *
 * Read-only — never writes. Exit 0 on all checks pass.
 */
import {
  SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  SIGNAL_HISTOGRAM_TYPES,
  UNCLASSIFIED,
} from '@st/histogram-artifact';
import type {
  SignalHistogramArtifact,
} from '@st/histogram-artifact';
import { aggregateSignalRows } from '@st/histogram-aggregate';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── 1. Artifact-shaped payload (mirrors real symbol patterns: an ETF,
//    a mega-cap, a bank, a symbol missing capTier, one attr-table miss) ──
const artifact: SignalHistogramArtifact = {
  version: SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  generatedAt: '2026-12-09T00:00:00.000Z',
  signalTypes: SIGNAL_HISTOGRAM_TYPES,
  universe: { primary: 215, secondary: 81, optionsEnabled: 130, union: 340, resolved: 330 },
  symbols: {
    SPY: { sector: 'ETF', industry: 'Index', marketCapTier: UNCLASSIFIED, lists: ['PRIMARY', 'OPTIONS_ENABLED'] },
    NVDA: { sector: 'Technology', industry: 'Semiconductors', marketCapTier: 'mega', lists: ['PRIMARY'] },
    JPM: { sector: 'Financials', industry: 'Banks', marketCapTier: 'mega', lists: ['SECONDARY'] },
    SMCI: { sector: 'Technology', industry: 'Hardware', marketCapTier: 'mid', lists: ['OPTIONS_ENABLED'] },
    // XLK intentionally absent — signals exist, attr table miss
  },
  signals: [
    { s: 'NVDA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
    { s: 'SMCI', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
    { s: 'JPM', d: '2026-08-17', dir: 'short', t: ['D_ST_TREND_RIDER_V2'] },
    { s: 'SPY', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },
    { s: 'XLK', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
    { s: 'NVDA', d: '2026-08-18', dir: 'short', t: ['D_ST_TREND_RIDER_V2'] },
    { s: 'NVDA', d: '2026-08-19', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
  ],
};

// ── 2. Contract / round-trip ──
check('version constant', SIGNAL_HISTOGRAM_ARTIFACT_VERSION === 2, String(SIGNAL_HISTOGRAM_ARTIFACT_VERSION)); // literal pin — guards the constant itself
check('UNCLASSIFIED sentinel', UNCLASSIFIED === 'unclassified', UNCLASSIFIED);
const roundTripped = JSON.parse(JSON.stringify(artifact)) as SignalHistogramArtifact;
check('JSON round-trip preserves shape', eq(roundTripped, artifact));

// ── 3. Unfiltered buckets — hand-computed ──
const all = aggregateSignalRows(artifact.signals, artifact.symbols, {});
check(
  'unfiltered buckets',
  eq(all, [
    { date: '2026-08-17', longs: 2, shorts: 1, longSymbols: ['NVDA', 'SMCI'], shortSymbols: ['JPM'] },
    { date: '2026-08-18', longs: 2, shorts: 1, longSymbols: ['SPY', 'XLK'], shortSymbols: ['NVDA'] },
    { date: '2026-08-19', longs: 1, shorts: 0, longSymbols: ['NVDA'], shortSymbols: [] },
  ]),
  `${all.length} buckets`,
);

// ── 4. Per-dimension filters ──
const tech = aggregateSignalRows(artifact.signals, artifact.symbols, { sectors: new Set(['Technology']) });
check(
  'sector=Technology',
  eq(tech.map((b) => [b.date, b.longs, b.shorts]), [
    ['2026-08-17', 2, 0],
    ['2026-08-18', 0, 1],
    ['2026-08-19', 1, 0],
  ]),
);
const mega = aggregateSignalRows(artifact.signals, artifact.symbols, { marketCapTiers: new Set(['mega']) });
check(
  'capTier=mega',
  eq(mega.map((b) => [b.date, b.longs, b.shorts]), [
    ['2026-08-17', 1, 1],
    ['2026-08-18', 0, 1],
    ['2026-08-19', 1, 0],
  ]),
);
const secondary = aggregateSignalRows(artifact.signals, artifact.symbols, { lists: new Set(['SECONDARY']) });
check(
  'lists=SECONDARY',
  eq(secondary.map((b) => [b.date, b.longs, b.shorts]), [['2026-08-17', 0, 1]]),
);

// ── 5. Attr-table miss → UNCLASSIFIED, never dropped ──
const uncl = aggregateSignalRows(artifact.signals, artifact.symbols, { sectors: new Set([UNCLASSIFIED]) });
check(
  'sector=unclassified catches attr miss (XLK)',
  eq(uncl, [
    { date: '2026-08-18', longs: 1, shorts: 0, longSymbols: ['XLK'], shortSymbols: [] },
  ]),
);
const capUncl = aggregateSignalRows(artifact.signals, artifact.symbols, { marketCapTiers: new Set([UNCLASSIFIED]) });
check(
  'capTier=unclassified catches SPY + XLK',
  eq(capUncl.map((b) => [b.date, b.longs, b.shorts]), [['2026-08-18', 2, 0]]),
);

// ── 6. Cross-filter AND ──
const cross = aggregateSignalRows(artifact.signals, artifact.symbols, {
  sectors: new Set(['Technology']),
  marketCapTiers: new Set(['mid']),
});
check(
  'Technology ∧ mid → SMCI only',
  eq(cross.map((b) => [b.date, b.longs]), [['2026-08-17', 1]]),
);

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
