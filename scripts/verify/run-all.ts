/**
 * Run all registered verification scripts in this directory.
 * Runs each script in order and reports pass/fail.
 *
 * Usage:
 *   npx tsx scripts/verify/run-all.ts [accountNumber]
 *
 * If accountNumber is omitted, uses the ACCOUNT_NUMBER env var. Scripts that
 * require it are skipped (reported as SKIPPED) when no account is supplied;
 * scripts that need no credentials always run.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const accountNumber = process.argv[2] ?? process.env.ACCOUNT_NUMBER;

// Repo root derived from this file's location — needsPath entries are
// repo-relative and must not depend on the caller's cwd.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

interface VerifyScript {
  name: string;
  file: string;
  cwd?: string;
  needsAccount?: boolean;
  needsAdc?: boolean;
  needsGh?: boolean;
  /** Requires a WRITE-capable GitHub credential: GITHUB_WRITE_TOKEN env or
   *  an authenticated gh CLI (its token has repo write scope). A read-only
   *  GITHUB_READ_TOKEN alone must skip, not fail mid-write. */
  needsGhWrite?: boolean;
  needsEnv?: string;
  /** Repo-relative path that must exist for the script to run (sibling checkout). */
  needsPath?: string;
  /** Repo-relative paths that must all exist for the script to run. */
  needsPaths?: string[];
}

const scripts: VerifyScript[] = [
  { name: 'list orders', file: 'savant-trader-broker-orders-list.ts', needsAccount: true },
  { name: 'list positions', file: 'savant-trader-broker-positions-list.ts', needsAccount: true },
  { name: 'paper-trading contracts', file: 'paper-trading-contracts-560-ids.ts', needsAccount: false },
  { name: 'st-collections paths', file: 'data-pipeline-st-collections-997.ts', needsAccount: false },
  { name: 'st- type shapes', file: 'data-pipeline-st-types-998.ts', needsAccount: false },
  { name: 'st- id builders + mappers', file: 'data-pipeline-st-ids-999.ts', needsAccount: false },
  {
    name: 'optionsEnabledSymbols contract',
    file: 'options-enabled-symbols-1861.ts',
    needsAccount: false,
  },
  {
    name: 'design-system package skeleton',
    file: 'design-system-package-1034.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system token layer',
    file: 'design-system-tokens-1035.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system page mixins',
    file: 'design-system-page-mixins-1036.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system dialog/feedback mixins',
    file: 'design-system-dialog-mixins-1037.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system index forwards + surface verify',
    file: 'design-system-index-verify-1038.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system consumption wiring',
    file: 'design-system-consumption-1039.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system vl delegation shim',
    file: 'design-system-vl-shim-1040.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system data-display mixins',
    file: 'design-system-data-display-1052.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system ds gallery',
    file: 'design-system-ds-gallery-1041.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system sa consumption',
    file: 'design-system-sa-consumption-1042.ts',
    needsAccount: false,
    needsPath: '../av-proxy-api',
  },
  {
    name: 'design-system inventory catalog',
    file: 'design-system-inventory-1043.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system widget contract',
    file: 'design-system-widgets-1112.ts',
    needsAccount: false,
    needsPaths: ['../savant-ds', '../av-proxy-api'],
  },
  {
    name: 'design-system signals/review widget migration',
    file: 'design-system-widget-migration-1114.ts',
    needsAccount: false,
  },
  {
    name: 'design-system chart/gallery widget migration',
    file: 'design-system-widget-migration-1115.ts',
    needsAccount: false,
  },
  {
    name: 'design-system foundation-mixin migration',
    file: 'design-system-foundation-migration-1171.ts',
    needsAccount: false,
  },
  {
    name: 'design-system theme token layer',
    file: 'design-system-theme-tokens-1204.ts',
    needsAccount: false,
    needsPath: '../savant-ds',
  },
  {
    name: 'design-system theme plumbing',
    file: 'design-system-theme-plumbing-1207.ts',
    needsAccount: false,
  },
  {
    name: 'design-system mat-sys bridge',
    file: 'design-system-mat-sys-bridge-1209.ts',
    needsAccount: false,
  },
  {
    name: 'design-system palette lock',
    file: 'design-system-palette-lock-1211.ts',
    needsAccount: false,
  },
  // Retired post-delete (#1019 ship): 1000 dual-write, 1001 backfill,
  // 1019 reader-equivalence, 1159 runs/symbols parity — all read the
  // deleted savant-trader/data/symbols evidence and would pass vacuously
  // or fail by design. (#1158 ship): analysis-anchors parity — read the
  // deleted paper-trading analysis anchors evidence and would fail by
  // design.
  {
    name: 'st-order-tickets canonical shape',
    file: 'verify/data-pipeline-st-order-tickets-1002.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'st-position-groups shape + cohort parity',
    file: 'verify/data-pipeline-st-position-groups-1004.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'legacy roots inventory + parity',
    file: 'verify/data-pipeline-legacy-roots-1013.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  { name: 'paper-trading trade-exits contracts', file: 'paper-trading-contracts-665.ts', needsAccount: false },
  { name: 'signal-expression contracts', file: 'paper-trading-signal-expr-contracts-1842.ts', needsAccount: false },
  {
    name: 'swing config library',
    file: 'swing-analysis-misc-fixes-605-config-library.ts',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'portfolio allocation round-trip',
    file: 'portfolio-allocation-586-roundtrip.ts',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'lifecycle-tree contract',
    file: 'dev-tools-lifecycle-contracts-637.ts',
    needsAccount: false,
  },
  {
    name: 'gh sub-issue retrofit',
    file: 'dev-tools-retrofit-subissues-1524.ts',
    needsAccount: false,
    needsGh: true,
  },
  {
    name: 'gh-lifecycle fetch shell',
    file: 'dev-tools-gh-lifecycle-639-fetch.ts',
    needsAccount: false,
    needsGh: true,
  },
  {
    name: 'gh-lifecycle callable',
    file: 'dev-tools-gh-lifecycle-640-callable.ts',
    needsAccount: false,
    needsGh: true,
  },
  {
    name: 'gh-lifecycle labels read',
    file: 'dev-tools-gh-lifecycle-1528-labels-read.ts',
    needsAccount: false,
    needsGh: true,
  },
  {
    name: 'gh-lifecycle labels write',
    file: 'dev-tools-gh-lifecycle-1529-labels-write.ts',
    needsAccount: false,
    needsGhWrite: true,
  },
  {
    name: 'gh-lifecycle topic index',
    file: 'dev-tools-gh-lifecycle-1635-index.ts',
    needsAccount: false,
    needsGh: true,
  },
  {
    name: 'gh-lifecycle per-topic subtree',
    file: 'dev-tools-gh-lifecycle-1636-topic-tree.ts',
    needsAccount: false,
    needsGh: true,
  },
  {
    name: 'workflow template conventions',
    file: 'workflows-template-647.ts',
    needsAccount: false,
  },
  {
    name: 'paper-trading ledger',
    file: 'verify/paper-trading-ledger-561.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading engine migration',
    file: 'verify/paper-trading-engine-migration-562.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading exit eval pass',
    file: 'verify/paper-trading-exit-eval-563.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading signal→paper path',
    file: 'verify/paper-trading-signal-order-564.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading read APIs + stats scopes',
    file: 'verify/paper-trading-read-apis-565.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading pending cancel',
    file: 'verify/paper-trading-cancel-666.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading live-quote close',
    file: 'verify/paper-trading-close-667.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading signal marks',
    file: 'verify/paper-trading-signal-marks-676.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading signal settlement',
    file: 'verify/paper-trading-signal-settlement-720.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading engine settlement parity',
    file: 'verify/paper-trading-engine-settlement-724.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'paper-trading trade-exits composed',
    file: 'verify/paper-trading-trade-exits-669.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'rh-mcp probe manifest',
    file: 'verify/rh-mcp-manifest-681.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: false,
  },
  {
    name: 'rh-mcp catalog drift (offline)',
    file: 'verify/rh-mcp-drift-682.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: false,
  },
  {
    name: 'rh-mcp probe runner (offline)',
    file: 'verify/rh-mcp-runner-683.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: false,
  },
  {
    name: 'rh-mcp KMS credential repository',
    file: 'verify/rh-mcp-kms-repository-804.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
    needsEnv: 'RH_CREDENTIAL_KEY_NAME',
  },
  {
    name: 'rh-mcp credential upload flow',
    file: 'verify/rh-mcp-upload-806.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
    needsEnv: 'RH_CREDENTIAL_KEY_NAME',
  },
  {
    name: 'rh-mcp cloud API auth gate',
    file: 'verify/rh-mcp-cloud-api-807.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: false,
  },
  {
    name: 'rh-mcp KMS repo rewire (passes)',
    file: 'verify/rh-mcp-kms-repo-1639.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
    needsEnv: 'RH_CREDENTIAL_KEY_NAME',
  },
  {
    name: 'rh-mcp tool inventory (canonical doc)',
    file: 'verify/rh-mcp-tool-inventory-690.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: false,
  },
  {
    name: 'auto-paper signal-trade contracts',
    file: 'paper-trading-auto-paper-916-contracts.ts',
    needsAccount: false,
  },
  {
    name: 'auto-paper ingest inputs (prod read)',
    file: 'verify/paper-trading-auto-paper-916-inputs.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'auto-paper enqueue + gates',
    file: 'verify/paper-trading-auto-paper-917-gates.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'auto-paper ingest dry-run (prod read)',
    file: 'verify/paper-trading-auto-paper-918-ingest.ts',
    cwd: 'functions',
    needsAccount: false,
    needsAdc: true,
  },
  { name: 'options plotted-pairs parser', file: 'options-plotted-pairs-1262.ts' },
  {
    name: 'contract availability proxy (live SA)',
    file: 'options-contract-availability-1336.ts',
    needsAccount: false,
    needsAdc: true,
  },
  {
    // Dry leg only — `--live` (real SA calls) runs manually; see the .md.
    name: 'iv-metrics callables (dry handler seam)',
    file: 'iv-metrics-1737.ts',
    needsAccount: false,
  },
  {
    // Dry leg only — `--live` (SA calls + Firestore + RH executor) runs
    // manually; see the .md.
    name: 'iv-metrics-ui FE seams (dry contracts/gate/intersect/deep-link)',
    file: 'iv-metrics-ui.ts',
    needsAccount: false,
  },
  {
    // Dry leg only — `--live` (real Firestore + SA call) runs manually; see the .md.
    name: 'add-to-tracked callable (dry handler seam)',
    file: 'watchlist-add-to-tracked-1778.ts',
    needsAccount: false,
  },
  {
    // Dry leg only — `--live` (real prod st-symbols race leg) runs manually; see the .md.
    name: 'promoteToTracked pending-write clobber fix (dry handler seam)',
    file: 'watchlist-promote-clobber-1787.ts',
    needsAccount: false,
  },
  {
    // Dry leg only — `--live` (real Firestore) runs manually; see the .md.
    name: 'symbol-added NEW-landing gate (dry handler seam)',
    file: 'watchlist-new-landing-gate-1779.ts',
    needsAccount: false,
  },
  {
    name: 'selection-replay contracts',
    file: 'options-backtest-selection-replay-1275-contracts.ts',
    needsAccount: false,
  },
  {
    name: 'selection-replay registry + collections',
    file: 'options-backtest-selection-replay-1276-registry-collections.ts',
    needsAccount: false,
  },
  {
    name: 'selection-replay coordinate-selection parity (live SA)',
    file: 'options-backtest-selection-replay-1497-selection-parity.ts',
    needsAccount: false,
    needsAdc: true,
  },
  {
    name: 'backtest-analytics registry + contracts',
    file: 'options-backtest-analytics-1367-registry-contracts.ts',
    needsAccount: false,
  },
  {
    name: 'backtest-analytics results collection',
    file: 'options-backtest-analytics-1368-results-collection.ts',
    needsAccount: false,
  },
  {
    name: 'scan latest-run contract + paths + rules',
    file: 'scanner-chart-view-latest-run-1254.ts',
    needsAccount: false,
  },
  {
    name: 'get_equity_historicals contract parity (offline)',
    file: 'savant-trader-scanner-row-actions-1304-contracts.ts',
    needsAccount: false,
  },
  // Live stage intentionally unregistered — needs the RH MCP executor at
  // 127.0.0.1:3456; run scripts/verify/savant-trader-scanner-row-actions-1304-live.ts
  // directly (same convention as run-drift-check.ts for #682).
  {
    name: 'manage instance + variant contracts',
    file: 'strat-manage-contracts-1538.ts',
    needsAccount: false,
  },
  {
    name: 'manage variant catalog',
    file: 'strat-manage-variant-catalog-1541.ts',
    needsAccount: false,
  },
  {
    name: 'manage instance id',
    file: 'strat-manage-instance-id-1542.ts',
    needsAccount: false,
  },
  {
    name: 'manage variant identity',
    file: 'strat-manage-variant-identity-1711.ts',
    needsAccount: false,
  },
  {
    name: 'manage open pass',
    file: 'strat-manage-open-pass-1539.ts',
    needsAccount: false,
  },
  {
    name: 'manage contract list',
    file: 'strat-manage-contract-list-1543.ts',
    needsAccount: false,
  },
  {
    name: 'manage exit scan',
    file: 'strat-manage-exit-scan-1544.ts',
    needsAccount: false,
  },
  {
    name: 'manage open callable',
    file: 'strat-manage-open-callable-1545.ts',
    needsAccount: false,
  },
  {
    name: 'unified position mark pass',
    file: 'strat-manage-mark-pass-1712.ts',
    needsAccount: false,
  },
  {
    name: 'per-tick shadow exit-eval',
    file: 'strat-manage-shadow-eval-1713.ts',
    needsAccount: false,
  },
  {
    name: 'spread batch + plotted-entry contracts',
    file: 'multi-leg-spread-1885-contracts.ts',
    needsAccount: false,
  },
  {
    name: 'spread-definition utils',
    file: 'multi-leg-spread-1886-utils.ts',
    needsAccount: false,
  },
];

function ghCliHasAuth(): boolean {
  const r = spawnSync('gh', ['auth', 'token'], { stdio: 'pipe', shell: true });
  return r.status === 0 && (r.stdout ?? '').toString().trim().length > 0;
}

function hasGhAuth(): boolean {
  return !!process.env.GITHUB_READ_TOKEN || ghCliHasAuth();
}

function hasGhWriteAuth(): boolean {
  return !!process.env.GITHUB_WRITE_TOKEN || ghCliHasAuth();
}

function hasAdc(): boolean {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return true;
  const adcPath = `${process.env.APPDATA ?? ''}/gcloud/application_default_credentials.json`;
  try {
    return existsSync(adcPath);
  } catch {
    return false;
  }
}

let passed = 0;
let failed = 0;
let skipped = 0;

for (const script of scripts) {
  if (script.needsAccount && !accountNumber) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs <accountNumber> arg or ACCOUNT_NUMBER env)`);
    skipped++;
    continue;
  }
  if (script.needsGh && !hasGhAuth()) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs GITHUB_READ_TOKEN or authenticated gh CLI)`);
    skipped++;
    continue;
  }
  if (script.needsGhWrite && !hasGhWriteAuth()) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs GITHUB_WRITE_TOKEN or authenticated gh CLI)`);
    skipped++;
    continue;
  }
  if (script.needsAdc && !hasAdc()) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs Google Application Default Credentials)`);
    skipped++;
    continue;
  }
  if (script.needsEnv && !process.env[script.needsEnv]) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs ${script.needsEnv})`);
    skipped++;
    continue;
  }
  if (script.needsPath && !existsSync(path.resolve(REPO_ROOT, script.needsPath))) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs ${script.needsPath} checkout)`);
    skipped++;
    continue;
  }
  const missingPaths = script.needsPaths?.filter(
    (requiredPath) => !existsSync(path.resolve(REPO_ROOT, requiredPath)),
  ) ?? [];
  if (missingPaths.length > 0) {
    console.log(`\n--- ${script.name} --- SKIPPED (needs ${missingPaths.join(', ')} checkout)`);
    skipped++;
    continue;
  }
  console.log(`\n--- ${script.name} ---`);
  const args = script.needsAccount ? [accountNumber as string] : [];
  const result = runScript(script.file, args, script.cwd);
  if (result) {
    passed++;
  } else {
    failed++;
  }
}

console.log(`\n=== Summary: ${passed} passed, ${failed} failed, ${skipped} skipped ===`);
process.exit(failed > 0 ? 1 : 0);

function runScript(file: string, args: string[], cwd?: string): boolean {
  const scriptPath = cwd ? `scripts/${file}` : `scripts/verify/${file}`;
  const result = spawnSync('npx', ['tsx', scriptPath, ...args], {
    stdio: 'inherit',
    shell: true,
    ...(cwd ? { cwd } : {}),
  });
  return result.status === 0;
}
