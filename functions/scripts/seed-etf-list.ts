/**
 * seed-etf-list — the maintainer script for the ETFS system symbol list
 * (Topic #465 / Thread #2077 / task #2088).
 *
 * Writes `st-symbol-lists/{userId}_ETFS` — the registry doc the FE `ETFS`
 * entry in SYSTEM_LIST_DEFS reads — as a single `set(..., {merge:true})`:
 * `symbols[]` plus a per-symbol `meta.tags` map (`[group, ...specific]`).
 * `createdAt` is preserved on rewrite; `updatedAt` refreshes every run.
 *
 * Maintaining the list = edit ETF_SEED below and re-run — there is no
 * maintenance UI by design (`excludeFromActions` keeps the filing chips
 * off; the list is curated, not user-edited). Plain ETFs only — no
 * leveraged/inverse products (their own list is a follow-up thread).
 *
 * Usage (from `functions/`):
 *   npx tsx scripts/seed-etf-list.ts --dry-run            # print shape, no write
 *   npx tsx scripts/seed-etf-list.ts --apply [--uid UID]  # deliberate prod write
 *
 * `--uid` overrides uid discovery; otherwise the script scans
 * `st-symbol-lists` for a doc carrying a `userId` field and reuses it —
 * the resolved uid is printed before any write. Env: Application Default
 * Credentials. `--apply` writes prod `rel-str` — the direct-script-write
 * carve-out in PROD-WRITE-SAFETY.md (explicit intent, not a dep-seam
 * default), which is why the write requires the flag.
 */

import { initializeApp, applicationDefault, getApps, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  ST_SYMBOL_LISTS_ROOT,
  stSymbolListDocPath,
} from '../src/common/st-collections';

export interface EtfSeedEntry {
  symbol: string;
  /** The group tag — first element of `meta.tags`. */
  group: string;
  /** Specific tags appended after the group tag. */
  tags: string[];
}

/** Group-tag vocabulary — the first tag on every meta entry. */
export const ETF_GROUP_TAGS = [
  'broad-market',
  'style',
  'dividend',
  'sector',
  'industry',
  'region',
  'country',
  'currency',
  'crypto',
  'bond',
  'commodity',
  'real-estate',
  'thematic',
] as const;

export const ETF_SEED: readonly EtfSeedEntry[] = [
  // ── Broad market US ──
  { symbol: 'SPY', group: 'broad-market', tags: ['us-large'] },
  { symbol: 'IVV', group: 'broad-market', tags: ['us-large'] },
  { symbol: 'VOO', group: 'broad-market', tags: ['us-large'] },
  { symbol: 'RSP', group: 'broad-market', tags: ['us-large', 'equal-weight'] },
  { symbol: 'QQQ', group: 'broad-market', tags: ['us-large', 'nasdaq-100'] },
  { symbol: 'DIA', group: 'broad-market', tags: ['us-large', 'dow'] },
  { symbol: 'VTI', group: 'broad-market', tags: ['us-total'] },
  { symbol: 'IWM', group: 'broad-market', tags: ['us-small'] },
  { symbol: 'IJR', group: 'broad-market', tags: ['us-small'] },
  { symbol: 'SCHA', group: 'broad-market', tags: ['us-small'] },
  { symbol: 'IJH', group: 'broad-market', tags: ['us-mid'] },
  { symbol: 'MDY', group: 'broad-market', tags: ['us-mid'] },
  // ── Style / dividend ──
  { symbol: 'VUG', group: 'style', tags: ['growth', 'us-large'] },
  { symbol: 'MGK', group: 'style', tags: ['growth', 'mega-cap'] },
  { symbol: 'VTV', group: 'style', tags: ['value', 'us-large'] },
  { symbol: 'SCHD', group: 'dividend', tags: ['us', 'quality'] },
  { symbol: 'VYM', group: 'dividend', tags: ['us', 'high-yield'] },
  { symbol: 'VIG', group: 'dividend', tags: ['us', 'growth'] },
  { symbol: 'DGRO', group: 'dividend', tags: ['us', 'growth'] },
  // ── Sectors (S&P 500 SPDRs) ──
  { symbol: 'XLK', group: 'sector', tags: ['us', 'technology'] },
  { symbol: 'XLF', group: 'sector', tags: ['us', 'financials'] },
  { symbol: 'XLE', group: 'sector', tags: ['us', 'energy'] },
  { symbol: 'XLV', group: 'sector', tags: ['us', 'health-care'] },
  { symbol: 'XLI', group: 'sector', tags: ['us', 'industrials'] },
  { symbol: 'XLP', group: 'sector', tags: ['us', 'consumer-staples'] },
  { symbol: 'XLY', group: 'sector', tags: ['us', 'consumer-discretionary'] },
  { symbol: 'XLU', group: 'sector', tags: ['us', 'utilities'] },
  { symbol: 'XLC', group: 'sector', tags: ['us', 'communication'] },
  { symbol: 'XLB', group: 'sector', tags: ['us', 'materials'] },
  // ── Industries ──
  { symbol: 'SMH', group: 'industry', tags: ['us', 'semiconductors'] },
  { symbol: 'XSD', group: 'industry', tags: ['us', 'semiconductors'] },
  { symbol: 'FDN', group: 'industry', tags: ['us', 'internet'] },
  { symbol: 'KRE', group: 'industry', tags: ['us', 'regional-banks'] },
  { symbol: 'XBI', group: 'industry', tags: ['us', 'biotech'] },
  { symbol: 'IBB', group: 'industry', tags: ['us', 'biotech'] },
  { symbol: 'XOP', group: 'industry', tags: ['us', 'oil-gas-exploration'] },
  { symbol: 'OIH', group: 'industry', tags: ['us', 'oil-services'] },
  { symbol: 'XHB', group: 'industry', tags: ['us', 'homebuilders'] },
  { symbol: 'IYT', group: 'industry', tags: ['us', 'transportation'] },
  { symbol: 'GDX', group: 'industry', tags: ['gold-miners'] },
  { symbol: 'GDXJ', group: 'industry', tags: ['gold-miners', 'junior'] },
  { symbol: 'XME', group: 'industry', tags: ['metals-mining'] },
  { symbol: 'COPX', group: 'industry', tags: ['copper-miners'] },
  { symbol: 'SIL', group: 'industry', tags: ['silver-miners'] },
  { symbol: 'URA', group: 'industry', tags: ['uranium'] },
  // ── Regions ──
  { symbol: 'EFA', group: 'region', tags: ['dev-ex-us'] },
  { symbol: 'VEA', group: 'region', tags: ['dev-ex-us'] },
  { symbol: 'EEM', group: 'region', tags: ['emerging'] },
  { symbol: 'VWO', group: 'region', tags: ['emerging'] },
  { symbol: 'IEMG', group: 'region', tags: ['emerging'] },
  { symbol: 'VGK', group: 'region', tags: ['europe'] },
  { symbol: 'VPL', group: 'region', tags: ['asia-pacific'] },
  // ── Countries ──
  { symbol: 'EWJ', group: 'country', tags: ['japan'] },
  { symbol: 'EWG', group: 'country', tags: ['germany'] },
  { symbol: 'EWU', group: 'country', tags: ['uk'] },
  { symbol: 'EWQ', group: 'country', tags: ['france'] },
  { symbol: 'EWC', group: 'country', tags: ['canada'] },
  { symbol: 'EWA', group: 'country', tags: ['australia'] },
  { symbol: 'EWY', group: 'country', tags: ['korea'] },
  { symbol: 'EWT', group: 'country', tags: ['taiwan'] },
  { symbol: 'FXI', group: 'country', tags: ['china'] },
  { symbol: 'INDA', group: 'country', tags: ['india'] },
  { symbol: 'EWZ', group: 'country', tags: ['brazil'] },
  { symbol: 'EWW', group: 'country', tags: ['mexico'] },
  // ── Currencies / crypto ──
  { symbol: 'UUP', group: 'currency', tags: ['usd-bull'] },
  { symbol: 'FXE', group: 'currency', tags: ['euro'] },
  { symbol: 'FXY', group: 'currency', tags: ['yen'] },
  { symbol: 'FXB', group: 'currency', tags: ['gbp'] },
  { symbol: 'FXF', group: 'currency', tags: ['chf'] },
  { symbol: 'FXA', group: 'currency', tags: ['aud'] },
  { symbol: 'IBIT', group: 'crypto', tags: ['bitcoin'] },
  { symbol: 'FBTC', group: 'crypto', tags: ['bitcoin'] },
  // ── Bonds ──
  { symbol: 'AGG', group: 'bond', tags: ['us', 'aggregate'] },
  { symbol: 'SHV', group: 'bond', tags: ['us', 'treasury', 'bills'] },
  { symbol: 'SGOV', group: 'bond', tags: ['us', 'treasury', 'bills'] },
  { symbol: 'IEF', group: 'bond', tags: ['us', 'treasury', 'intermediate'] },
  { symbol: 'TLT', group: 'bond', tags: ['us', 'treasury', 'long'] },
  { symbol: 'TIP', group: 'bond', tags: ['us', 'tips'] },
  { symbol: 'LQD', group: 'bond', tags: ['us', 'corporate', 'investment-grade'] },
  { symbol: 'HYG', group: 'bond', tags: ['us', 'corporate', 'high-yield'] },
  { symbol: 'MUB', group: 'bond', tags: ['us', 'municipal'] },
  { symbol: 'BNDX', group: 'bond', tags: ['international', 'aggregate'] },
  { symbol: 'EMB', group: 'bond', tags: ['emerging', 'sovereign'] },
  // ── Commodities / real estate ──
  { symbol: 'GLD', group: 'commodity', tags: ['gold'] },
  { symbol: 'SLV', group: 'commodity', tags: ['silver'] },
  { symbol: 'USO', group: 'commodity', tags: ['oil'] },
  { symbol: 'DBA', group: 'commodity', tags: ['agriculture'] },
  { symbol: 'PDBC', group: 'commodity', tags: ['broad'] },
  { symbol: 'VNQ', group: 'real-estate', tags: ['us', 'reit'] },
  { symbol: 'IYR', group: 'real-estate', tags: ['us', 'reit'] },
  // ── Thematic ──
  { symbol: 'ARKK', group: 'thematic', tags: ['innovation'] },
  { symbol: 'ICLN', group: 'thematic', tags: ['clean-energy'] },
  { symbol: 'TAN', group: 'thematic', tags: ['solar'] },
  { symbol: 'LIT', group: 'thematic', tags: ['lithium-battery'] },
  { symbol: 'BOTZ', group: 'thematic', tags: ['robotics'] },
  { symbol: 'HACK', group: 'thematic', tags: ['cybersecurity'] },
  { symbol: 'SKYY', group: 'thematic', tags: ['cloud'] },
  { symbol: 'FINX', group: 'thematic', tags: ['fintech'] },
];

/** The doc shape written to `st-symbol-lists/{uid}_ETFS`. `createdAt` is
 *  attached by the caller only when the doc doesn't exist yet (merge keeps
 *  the original). Timestamps are FieldValue.serverTimestamp() on write. */
export interface EtfListDocData {
  key: 'ETFS';
  label: 'ETFs';
  order: 6;
  role: 'nonexclusive';
  hidden: false;
  excludeFromActions: true;
  symbols: string[];
  meta: Record<string, { tags: string[] }>;
  userId: string;
}

/** Seed integrity guard — returns a list of problems (empty = valid). */
export function validateSeed(seed: readonly EtfSeedEntry[]): string[] {
  const problems: string[] = [];
  if (seed.length === 0) {
    problems.push('ETF_SEED is empty — refusing to write an empty list');
    return problems;
  }
  const seen = new Set<string>();
  for (const e of seed) {
    const sym = e.symbol.trim().toUpperCase();
    if (!sym) {
      problems.push(`blank symbol in entry ${JSON.stringify(e)}`);
      continue;
    }
    if (!(ETF_GROUP_TAGS as readonly string[]).includes(e.group)) {
      problems.push(`${sym}: unknown group tag '${e.group}'`);
    }
    if (e.tags.length === 0) {
      problems.push(`${sym}: no specific tags — needs ≥1 besides the group`);
    }
    if (seen.has(sym)) {
      problems.push(`${sym}: duplicate seed entry`);
    }
    seen.add(sym);
  }
  return problems;
}

/** Build the merge payload — normalized symbols + `[group, ...specific]` tags. */
export function buildDocData(seed: readonly EtfSeedEntry[], userId: string): EtfListDocData {
  const symbols: string[] = [];
  const meta: Record<string, { tags: string[] }> = {};
  const seen = new Set<string>();
  for (const e of seed) {
    const sym = e.symbol.trim().toUpperCase();
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);
    symbols.push(sym);
    meta[sym] = { tags: [e.group, ...e.tags.map((t) => t.trim()).filter(Boolean)] };
  }
  return {
    key: 'ETFS',
    label: 'ETFs',
    order: 6,
    role: 'nonexclusive',
    hidden: false,
    excludeFromActions: true,
    symbols,
    meta,
    userId,
  };
}

/** `--uid` wins; else reuse the userId stamped on any existing
 *  st-symbol-lists doc. Throws rather than guess. */
export async function resolveUserId(
  db: Pick<Firestore, 'collection'>,
  uidOverride: string | undefined,
): Promise<string> {
  if (uidOverride) return uidOverride.trim();
  const snap = await db
    .collection(ST_SYMBOL_LISTS_ROOT)
    .where('userId', '!=', '')
    .limit(1)
    .get();
  const uid = snap.docs[0]?.data()['userId'];
  if (typeof uid === 'string' && uid) return uid;
  throw new Error(
    `no userId found on any ${ST_SYMBOL_LISTS_ROOT} doc — pass --uid explicitly`,
  );
}

const USAGE =
  'usage: seed-etf-list.ts --dry-run | --apply [--uid UID]';

interface CliArgs {
  apply: boolean;
  dryRun: boolean;
  uid?: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { apply: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') args.apply = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--uid') args.uid = argv[++i];
    else throw new Error(`unknown arg '${a}'\n${USAGE}`);
  }
  if (args.apply === args.dryRun) throw new Error(`pick exactly one of --dry-run / --apply\n${USAGE}`);
  return args;
}

/** Group histogram for the report. */
function histogram(seed: readonly EtfSeedEntry[]): string {
  const counts = new Map<string, number>();
  for (const e of seed) counts.set(e.group, (counts.get(e.group) ?? 0) + 1);
  return [...counts.entries()].map(([g, n]) => `    ${g}: ${n}`).join('\n');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  const problems = validateSeed(ETF_SEED);
  if (problems.length > 0) {
    throw new Error(`ETF_SEED failed validation:\n  ${problems.join('\n  ')}`);
  }

  const db = getFirestore(
    getApps().length ? getApp() : initializeApp({ credential: applicationDefault() }),
  );
  const uid = await resolveUserId(db, args.uid);
  const data = buildDocData(ETF_SEED, uid);
  const path = stSymbolListDocPath(uid, 'ETFS');

  console.log(`resolved uid:  ${uid}`);
  console.log(`doc path:      ${path}`);
  console.log(`symbols:       ${data.symbols.length}`);
  console.log(`groups:\n${histogram(ETF_SEED)}`);

  if (args.dryRun) {
    console.log('\n--dry-run — doc shape (no write):');
    console.log(JSON.stringify({ ...data, symbols: `${data.symbols.length} entries` }, null, 2).slice(0, 4000));
    return;
  }

  const ref = db.doc(path);
  const existing = await ref.get();
  await ref.set(
    {
      ...data,
      updatedAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true },
  );

  const back = await ref.get();
  const d = back.data()!;
  console.log('\nwritten. read-back:');
  console.log(`  symbols.length:       ${(d['symbols'] as string[]).length}`);
  console.log(`  order / role:         ${d['order']} / ${d['role']}`);
  console.log(`  excludeFromActions:   ${d['excludeFromActions']}`);
  console.log(`  meta entries:         ${Object.keys(d['meta'] ?? {}).length}`);
  console.log(`  createdAt preserved:  ${existing.exists ? 'yes' : 'n/a (new doc)'}`);
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('seed-etf-list.ts');
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
