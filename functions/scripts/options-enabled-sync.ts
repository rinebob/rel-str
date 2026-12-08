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
 *   npx tsx scripts/options-enabled-sync.ts --from-sa     # lands with #1867
 *   $env:DRY_RUN="true" npx tsx scripts/options-enabled-sync.ts AAPL  # plan only
 *
 * Env: Application Default Credentials (gcloud auth application-default
 * login) for Firestore admin access. `--from-sa` additionally needs
 * PARTNER_AUDIENCE / PARTNER_CALLER_SA / impersonation env — see #1867.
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
  if (mode.kind === 'from-sa') {
    console.error('--from-sa transport lands with #1867 — add/--remove only for now');
    process.exit(1);
  }

  const db = getFirestore(getApps().length ? getApp() : initializeApp({ credential: applicationDefault() }));
  const named = norm(mode.symbols);

  const col = db.collection(ST_SYMBOLS_ROOT);
  const snaps = await db.getAll(...named.map((s) => col.doc(s)));
  const existingDocs = new Set(snaps.filter((s) => s.exists).map((s) => s.id));
  const flagSnap = await col.where('optionsEnabled', '==', true).get();
  const currentlyFlagged = new Set(flagSnap.docs.map((d) => d.id));

  const plan = computeWritePlan(mode, existingDocs, currentlyFlagged);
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
    source: 'manual',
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
