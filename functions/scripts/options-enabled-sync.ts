/**
 * options-enabled-sync — the single writer for both options-enabled mirror
 * artifacts (Topic #1831, task #1865):
 *
 *   - `st-symbols/{SYM}` — `optionsEnabled: true` + `optionsEnabledSyncedAt`
 *     stamps (absent = disabled; clears go through `FieldValue.delete()`,
 *     never write `false`)
 *   - `st-config/optionsEnabledSymbols` — `{symbols, updatedAt, source}`
 *     singleton read model (`source: 'manual'` for add/--remove runs)
 *
 * Usage (from `functions/`):
 *   npx tsx scripts/options-enabled-sync.ts AAPL MSFT     # additive
 *   npx tsx scripts/options-enabled-sync.ts --remove TSLA # unflag + strip
 *   npx tsx scripts/options-enabled-sync.ts --from-sa     # reconcile to SA's exact set
 *   $env:DRY_RUN="true" npx tsx scripts/options-enabled-sync.ts --from-sa  # plan only
 *
 * Env: Application Default Credentials (gcloud auth application-default
 * login) for Firestore admin access. `--from-sa` additionally needs the SA
 * transport env — `PARTNER_AUDIENCE`, `PARTNER_CALLER_SA`, and an identity
 * that can mint OIDC tokens (`GOOGLE_IMPERSONATE_SERVICE_ACCOUNT`, or ADC
 * running as the caller SA). The partner modules are dynamic-imported only
 * inside the `--from-sa` branch so their module-load env evaluation
 * (`CALLER_SA = process.env.PARTNER_CALLER_SA || …`) never runs for
 * add/--remove invocations.
 */
import { initializeApp, applicationDefault, getApps, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  ST_SYMBOLS_ROOT,
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC,
  stConfigDocPath,
  type StSymbolPatch,
  type StOptionsEnabledSymbolsDoc,
} from '../src/common/st-collections';
import type { PartnerListTrackedSymbolsResponse } from '../src/types/partner';

export interface WritePlan {
  /** st-symbols docs to stamp `optionsEnabled: true`. */
  flag: string[];
  /** st-symbols docs to clear via `FieldValue.delete()`. */
  clear: string[];
  /** named/SA-enabled symbols with no st-symbols doc. */
  skippedNoDoc: string[];
  /** singleton `symbols[]` after this run — sorted, deduped, uppercase. */
  nextArray: string[];
}

export type PlanMode =
  | { kind: 'add' | 'remove'; symbols: string[] }
  | { kind: 'from-sa'; saEnabled: string[] };

/** Parsed CLI shape — `from-sa` carries no symbols (SA set is fetched at runtime). */
export type ModeArg =
  | { kind: 'add' | 'remove'; symbols: string[] }
  | { kind: 'from-sa' };

const USAGE =
  'usage: options-enabled-sync.ts SYM [SYM...] | --remove SYM [SYM...] | --from-sa';

const norm = (syms: readonly string[]): string[] =>
  [...new Set(syms.map((s) => s.trim().toUpperCase()).filter(Boolean))].sort();

export function computeWritePlan(
  mode: PlanMode,
  existingDocs: ReadonlySet<string>,
  currentlyFlagged: ReadonlySet<string>,
): WritePlan {
  const existing = new Set([...existingDocs].map((s) => s.toUpperCase()));
  const flagged = new Set([...currentlyFlagged].map((s) => s.toUpperCase()));

  if (mode.kind === 'from-sa') {
    const sa = new Set(norm(mode.saEnabled));
    const target = [...sa].filter((s) => existing.has(s));
    return {
      flag: target.filter((s) => !flagged.has(s)).sort(),
      clear: [...flagged].filter((s) => !sa.has(s)).sort(),
      skippedNoDoc: [...sa].filter((s) => !existing.has(s)).sort(),
      nextArray: target.sort(),
    };
  }

  const named = new Set(norm(mode.symbols));
  if (mode.kind === 'add') {
    const addable = [...named].filter((s) => existing.has(s));
    return {
      flag: addable.filter((s) => !flagged.has(s)).sort(),
      clear: [],
      skippedNoDoc: [...named].filter((s) => !existing.has(s)).sort(),
      nextArray: [...new Set([...flagged, ...addable])].sort(),
    };
  }

  return {
    flag: [],
    clear: [...flagged].filter((s) => named.has(s)).sort(),
    skippedNoDoc: [...named].filter((s) => !existing.has(s)).sort(),
    nextArray: [...flagged].filter((s) => !named.has(s)).sort(),
  };
}

/** Provenance stamped on the singleton doc — which mode last wrote it. */
export function sourceForMode(mode: PlanMode): StOptionsEnabledSymbolsDoc['source'] {
  return mode.kind === 'from-sa' ? 'sa-reconcile' : 'manual';
}

/**
 * Fetch SA's exact `optionsEnabled=true` set (#1867). Dynamic import keeps
 * the partner modules' module-load env evaluation out of every other mode.
 */
export async function fetchSaEnabledSet(): Promise<string[]> {
  const { PARTNER_AUDIENCE, CALLER_SA, generateIdTokenWithEmail, fetchWithRetry } =
    await import('../src/partner-infrastructure');
  const { PartnerEndpointPath } = await import('../src/types/partner');
  // Audience is the base function URL — query params would fail the
  // invoker's aud check (partner-proxy.ts:236-240 precedent).
  const base = `${PARTNER_AUDIENCE.replace(/\/$/, '')}/${PartnerEndpointPath.TRACKED_SYMBOLS}`;
  const url = `${base}?optionsEnabled=true&limit=5000`;
  const idToken = await generateIdTokenWithEmail(base, CALLER_SA);
  const resp = await fetchWithRetry(url, { Authorization: `Bearer ${idToken}` });
  if (!resp.ok) {
    throw new Error(`partnerListTrackedSymbolsV2 upstream ${resp.status}: ${await resp.text()}`);
  }
  const data = (await resp.json()) as PartnerListTrackedSymbolsResponse & {
    total?: number;
  };
  // V2 returns element objects with a `.symbol` property, not plain strings
  // (replay-missing-symbols.ts precedent); tolerate both shapes.
  const saEnabled = (data.symbols as unknown[] ?? [])
    .map((s) => {
      if (typeof s === 'string') return s.trim();
      if (s && typeof s === 'object' && 'symbol' in s) return (s as { symbol: string }).symbol.trim();
      return null;
    })
    .filter((s): s is string => s !== null && s.length > 0);
  if (typeof data.total === 'number' && data.total > saEnabled.length) {
    // A short page makes `clear = flagged − sa` over-clear — refuse to
    // reconcile against an incomplete SA set rather than warn and proceed.
    throw new Error(`partnerListTrackedSymbolsV2 total=${data.total} exceeds the page (${saEnabled.length}) — raise the limit or paginate before reconciling`);
  }
  return saEnabled;
}

export function parseModeArgs(args: string[]): ModeArg {
  const hasRemove = args.includes('--remove');
  const hasFromSa = args.includes('--from-sa');
  if (hasRemove && hasFromSa) throw new Error(`${USAGE} (--remove and --from-sa are mutually exclusive)`);
  if (hasFromSa) {
    if (args.length > 1) throw new Error(`${USAGE} (--from-sa takes no symbols)`);
    return { kind: 'from-sa' };
  }
  const symbols = args.filter((a) => a !== '--remove');
  const unknown = symbols.filter((s) => s.startsWith('--'));
  if (unknown.length) throw new Error(`${USAGE} (unknown flag ${unknown[0]})`);
  if (!symbols.length) throw new Error(USAGE);
  return { kind: hasRemove ? 'remove' : 'add', symbols };
}

function printPlan(mode: ModeArg, named: string[], plan: WritePlan): void {
  const noOp = named.filter(
    (s) => !plan.flag.includes(s) && !plan.clear.includes(s) && !plan.skippedNoDoc.includes(s),
  );
  console.log(`mode:           ${mode.kind}`);
  console.log(`flag:           ${plan.flag.length ? plan.flag.join(', ') : '(none)'}`);
  console.log(`clear:          ${plan.clear.length ? plan.clear.join(', ') : '(none)'}`);
  console.log(`no-op:          ${noOp.length ? noOp.join(', ') : '(none)'}`);
  console.log(`skippedNoDoc:   ${plan.skippedNoDoc.length ? plan.skippedNoDoc.join(', ') : '(none)'}`);
  console.log(`final mirrored: ${plan.nextArray.length}`);
}

async function main(): Promise<void> {
  const mode = parseModeArgs(process.argv.slice(2));

  const db = getFirestore(getApps().length ? getApp() : initializeApp({ credential: applicationDefault() }));

  // `--from-sa` fetches SA's exact enabled set first (the plan input); the
  // probe set for doc-existence checks is the named or SA set respectively.
  let planMode: PlanMode;
  let named: string[];
  if (mode.kind === 'from-sa') {
    const saEnabled = await fetchSaEnabledSet();
    planMode = { kind: 'from-sa', saEnabled };
    named = norm(saEnabled);
    console.log(`saEnabled:      ${saEnabled.length} (from partnerListTrackedSymbolsV2)`);
  } else {
    planMode = mode;
    named = norm(mode.symbols);
  }

  const col = db.collection(ST_SYMBOLS_ROOT);
  const snaps = await db.getAll(...named.map((s) => col.doc(s)));
  const existingDocs = new Set(snaps.filter((s) => s.exists).map((s) => s.id));
  const flagSnap = await col.where('optionsEnabled', '==', true).get();
  const currentlyFlagged = new Set(flagSnap.docs.map((d) => d.id));

  const plan = computeWritePlan(planMode, existingDocs, currentlyFlagged);
  printPlan(mode, named, plan);

  if (process.env.DRY_RUN === 'true') {
    console.log('DRY_RUN — no writes');
    return;
  }

  const ops = plan.flag.length + plan.clear.length + 1;
  if (ops > 500) {
    throw new Error(`write plan exceeds the 500-op batch limit (${ops}) — split the run`);
  }

  const iso = new Date().toISOString();
  const batch = db.batch();
  for (const s of plan.flag) {
    const patch: StSymbolPatch = { optionsEnabled: true, optionsEnabledSyncedAt: iso };
    batch.set(col.doc(s), patch, { merge: true });
  }
  for (const s of plan.clear) {
    batch.update(col.doc(s), { optionsEnabled: FieldValue.delete(), optionsEnabledSyncedAt: iso });
  }
  const mirrorDoc: StOptionsEnabledSymbolsDoc = {
    symbols: plan.nextArray,
    updatedAt: iso,
    source: sourceForMode(planMode),
  };
  batch.set(db.doc(stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)), mirrorDoc);
  await batch.commit();
  console.log('committed.');
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('options-enabled-sync.ts');
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
