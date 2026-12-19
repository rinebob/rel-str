/**
 * @topic #553 — Paper Trading Infra (task #1975)
 *
 * Verify for the generalized doc-id floor — the #1774 'undefined'-id
 * ghost-doc hole existed on every `${itemsPath}/${id}` builder, at
 * `.collection(itemsPath).doc(id)` bypass sites, inside composite-id
 * mints (`liv_${id}` → 'liv_undefined'), and via id-first
 * `{ id, ...data }` spreads letting a stored `id` shadow the doc id.
 *
 *   npx tsx scripts/verify/paper-trading-1975-doc-id-floor.ts
 *     DRY — static pins, no credentials (run from functions/ or repo root;
 *     paths resolve against the repo root either way):
 *       1. every id-interpolating builder body calls assertStDocId
 *          (stConfig/stRunJob/stPortfolio/stScanner×2/stOrderTicket +
 *          analysis{Dataset,Slice}DocPath via stPaperTradingDocPath)
 *       2. GENERIC: every `export function` in shared/st-collections.ts /
 *          shared/paper-trading-ids.ts that interpolates `/${` carries
 *          the floor or delegates to a floored builder — a future
 *          unfloored builder fails here even if nobody pins it by name
 *       3. zero `.collection(<root>).doc(` bypasses left in
 *          functions/src + src on every affected root
 *       4. zero id-first `{ id: snap.id, ...data }` spreads in the
 *          repository files (snap.id stamped LAST wins over a stored id)
 *       5. orderTicketDocPath delegates to stOrderTicketDocPath;
 *          stTicketId refuses garbage segments at the mint
 *
 *   npx tsx scripts/verify/paper-trading-1975-doc-id-floor.ts --live
 *     Read-only prod census (needs ADC): enumerate docs under every
 *     affected root (st-paper-trading all anchors, st-portfolio,
 *     st-scanner, st-config, st-order-tickets, st-position-groups,
 *     st-strategy-instances, st-runs+jobs) and count garbage ids —
 *     exact literals ('undefined'/'null'/'NaN'/'[object Object]'/blank)
 *     plus composite mints ending in a garbage segment
 *     ('liv_undefined', 'uid_undefined'). Expected: 0.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ST_CONFIG_ROOT,
  ST_ORDER_TICKETS_ROOT,
  ST_POSITION_GROUPS_ROOT,
  ST_RUNS_ROOT,
  ST_STRATEGY_INSTANCES_ROOT,
} from '../../src/common/st-collections';
import {
  ST_PORTFOLIO_ANCHORS,
  ST_PORTFOLIO_ROOT,
  ST_SCANNER_LATEST_RUNS_ANCHOR,
  ST_SCANNER_PROPOSALS_ANCHOR,
  ST_SCANNER_ROOT,
  StPaperTradingKind,
  stPaperTradingItemsPath,
} from '../../../shared/st-collections';

const LIVE = process.argv.includes('--live');
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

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

const BAD_IDS = new Set(['undefined', 'null', 'NaN', '[object Object]', '']);
/** Composite-minted garbage: 'liv_undefined', 'uid_null', trailing segment. */
const BAD_ID_SUFFIX = /_(undefined|null|NaN|\[object Object\])$/;

function isBadId(id: string): boolean {
  return BAD_IDS.has(id) || BAD_ID_SUFFIX.test(id);
}

function src(path: string): string {
  return readFileSync(resolve(REPO_ROOT, path), 'utf-8');
}

/** Extract a function's body text (brace-matched from `function name(`). */
function fnBody(file: string, name: string): string {
  const i = file.indexOf(`function ${name}(`);
  if (i < 0) return '';
  const open = file.indexOf('{', i);
  let depth = 0;
  for (let j = open; j < file.length; j++) {
    if (file[j] === '{') depth++;
    else if (file[j] === '}') {
      if (--depth === 0) return file.slice(open, j);
    }
  }
  return '';
}

/** Every `export function NAME(` in a file. */
function exportedFns(file: string): string[] {
  return [...file.matchAll(/export function (\w+)\(/g)].map((m) => m[1]);
}

function dry(): void {
  console.log('── DRY: static pins ──────────────────────────────────────────');

  const colls = src('shared/st-collections.ts');
  const directBuilders = [
    'stConfigDocPath',
    'stRunJobDocPath',
    'stPortfolioDocPath',
    'stScannerProposalDocPath',
    'stScannerLatestRunDocPath',
    'stOrderTicketDocPath',
    'stStrategyInstanceDocPath',
    'stPositionGroupDocPath',
    'stSymbolListDocPath',
    'stRunJobsPath',
    'stPaperTradingDocPath',
  ];
  for (const b of directBuilders) {
    check(`${b} carries the assertStDocId floor`, fnBody(colls, b).includes('assertStDocId'));
  }

  const ids = src('shared/paper-trading-ids.ts');
  for (const b of ['analysisDatasetDocPath', 'analysisSliceDocPath']) {
    check(`${b} routes through stPaperTradingDocPath`, fnBody(ids, b).includes('stPaperTradingDocPath'));
  }
  check('analysisDatasetGcsPath carries the floor (GCS ghost-object class)', fnBody(ids, 'analysisDatasetGcsPath').includes('assertStDocId'));

  check('stTicketId mints carry the floor (liv_undefined class)', fnBody(src('shared/st-ids.ts'), 'stTicketId').includes('assertStDocId'));

  // GENERIC invariant — any exported fn interpolating a bare lowerCamel
  // param (`/${id}`) must floor it or delegate to a builder that does.
  // Anchor-map lookups (`/${anchor(kind)}`, `/${ST_FOO_ANCHOR}`) are not
  // caller-supplied ids. Catches builders added later without a named pin.
  for (const [file, text] of [
    ['shared/st-collections.ts', colls],
    ['shared/paper-trading-ids.ts', ids],
  ] as const) {
    const names = exportedFns(text);
    const unfloored = names.filter((n) => {
      const body = fnBody(text, n);
      if (!/\/\$\{\s*[a-z]\w*\s*\}/.test(body)) return false;
      if (body.includes('assertStDocId')) return false;
      // Delegation to a floored builder counts — check by name.
      return !names.some((o) => o !== n && body.includes(`${o}(`) && fnBody(text, o).includes('assertStDocId'));
    });
    check(`${file.split('/').pop()} — every bare-param-interpolating export is floored`, unfloored.length === 0, unfloored.join(', '));
  }

  check('screenshotIndexDocPath carries the floor', fnBody(src('functions/src/screenshot-capture/tracking.ts'), 'screenshotIndexDocPath').includes('assertStDocId'));

  const tracking = src('functions/src/screenshot-capture/tracking.ts');
  check(
    'orderTicketDocPath delegates to stOrderTicketDocPath',
    fnBody(tracking, 'orderTicketDocPath').includes('stOrderTicketDocPath'),
  );
  check(
    'tracking.ts no longer interpolates ST_ORDER_TICKETS_ROOT itself',
    !tracking.includes('${ST_ORDER_TICKETS_ROOT}'),
  );

  check(
    'strategyInstanceRef delegates to stStrategyInstanceDocPath',
    fnBody(src('functions/src/paper-trading/engine/strategy-instance-repository.ts'), 'strategyInstanceRef').includes('stStrategyInstanceDocPath'),
  );

  // Bypass sites — collection(root).doc(id) / doc(fs, ROOT, id) on the
  // affected roots. Templates: `.../${` interpolation counts too.
  const bypasses: [string, RegExp][] = [
    ['functions/src/paper-trading/analysis/dataset-writer.ts', /collection\(analysisDatasetsPath\(\)\)\s*\.doc\(/],
    ['functions/src/paper-trading/analysis/analysis-callables.ts', /collection\(analysisDatasetsPath\(\)\)\s*\.doc\(/],
    ['functions/src/paper-trading/analysis/analysis-dataset-task.ts', /collection\(analysisDatasetsPath\(\)\)\s*\.doc\(/],
    ['functions/src/paper-trading/repository.ts', /collection\(ST_ORDER_TICKETS_ROOT\)\s*\.doc\(/],
    ['src/app/features/savant-trader/services/analysis.service.ts', /doc\(this\.firestore,\s*analysis(Datasets|Slices)Path\(\),/],
    ['functions/src/order-tickets/st-order-ticket-writer.ts', /collection\(ST_ORDER_TICKETS_ROOT\)\s*\.doc\(/],
    ['src/app/features/savant-trader/services/order-ticket.service.ts', /doc\(this\.firestore,\s*ST_ORDER_TICKETS_ROOT,/],
    ['functions/src/screenshot-capture/lifecycle-capture.ts', /collection\(ST_SCREENSHOTS_COLLECTION\)\s*\.doc\(/],
    ['functions/src/screenshot-capture/capture-chart.ts', /collection\(ST_SCREENSHOTS_COLLECTION\)\s*\.doc\(/],
    ['src/app/features/savant-trader/services/strategy-builder.service.ts', /\$\{ST_STRATEGY_INSTANCES_ROOT\}\/\$\{/],
    ['src/app/features/savant-trader/services/strategy-manage.service.ts', /\$\{ST_STRATEGY_INSTANCES_ROOT\}\/\$\{/],
    ['functions/src/paper-trading/engine/strategy-instance-repository.ts', /collection\(ST_STRATEGY_INSTANCES_ROOT\)\s*\.doc\(/],
    ['functions/src/position-groups/st-position-group-writer.ts', /collection\(ST_POSITION_GROUPS_ROOT\)\s*\.doc\(/],
    ['functions/src/paper-trading/passes/auto-paper-ingest-pass.ts', /\.doc\(`\$\{ownerUid\}_\$\{listKey\}`\)/],
    ['functions/src/paper-trading/signal-review-callables.ts', /\.doc\(`\$\{ownerUid\}_\$\{listKey\}`\)/],
  ];
  for (const [file, re] of bypasses) {
    check(`${file.split('/').pop()} — zero items-path .doc() bypasses`, !re.test(src(file)));
  }

  // Id-stamp ordering — a stored `id` must never shadow the doc id.
  const stampFiles = [
    'functions/src/paper-trading/repository.ts',
    'functions/src/paper-trading/engine/stats-repository.ts',
    'functions/src/paper-trading/engine/position-repository.ts',
  ];
  for (const f of stampFiles) {
    const idFirst = (src(f).match(/\{\s*id:\s*\w+\.id,\s*\.\.\./g) ?? []).length;
    check(`${f.split('/').pop()} — 0 id-first spread(s) (expect 0)`, idFirst === 0, `${idFirst} found`);
  }

  // Verify-script literals with interpolated ids — only literal constants
  // may interpolate; a quick census flag for the audit trail.
  const purge = src('functions/scripts/purge-legacy-cohorts-1661.ts');
  check(
    'purge-legacy-cohorts asserts gid before the group write',
    purge.includes('assertStDocId(gid)'),
  );
}

async function live(): Promise<void> {
  console.log('── LIVE: read-only garbage-id census (ADC) ───────────────────');
  const { db } = await import('../../src/firebase-admin-init');

  const collections: string[] = [
    // paper-trading: every kind anchor's items
    ...Object.values(StPaperTradingKind).map((k) => stPaperTradingItemsPath(k)),
    // portfolio anchors
    ...Object.values(ST_PORTFOLIO_ANCHORS).map(
      (a) => `${ST_PORTFOLIO_ROOT}/${a}/items`,
    ),
    `${ST_SCANNER_ROOT}/${ST_SCANNER_PROPOSALS_ANCHOR}/items`,
    `${ST_SCANNER_ROOT}/${ST_SCANNER_LATEST_RUNS_ANCHOR}/items`,
    ST_CONFIG_ROOT,
    ST_ORDER_TICKETS_ROOT,
    ST_POSITION_GROUPS_ROOT,
    ST_STRATEGY_INSTANCES_ROOT,
  ];

  let total = 0;
  const hits: string[] = [];
  for (const path of collections) {
    const snap = await db.collection(path).get();
    for (const d of snap.docs) {
      total++;
      if (isBadId(d.id)) hits.push(`${path}/${d.id}`);
    }
  }

  // st-runs jobs live in a subcollection — enumerate run docs then jobs;
  // run ids themselves are census-checked too.
  const runs = await db.collection(ST_RUNS_ROOT).get();
  for (const r of runs.docs) {
    total++;
    if (isBadId(r.id)) hits.push(`${ST_RUNS_ROOT}/${r.id}`);
    const jobs = await r.ref.collection('jobs').get();
    for (const j of jobs.docs) {
      total++;
      if (isBadId(j.id)) hits.push(`${r.ref.path}/jobs/${j.id}`);
    }
  }

  console.log(`  scanned ${total} docs across ${collections.length} collections + st-runs jobs`);
  if (hits.length) {
    for (const h of hits.slice(0, 20)) console.log(`    GHOST: ${h}`);
  }
  check('zero garbage-id docs under every affected root (exact + composite)', hits.length === 0, `${hits.length} hits`);
}

async function main(): Promise<void> {
  dry();
  if (LIVE) await live();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
