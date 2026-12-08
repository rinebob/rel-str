/**
 * @topic #137 — Strategy Builder UI
 * @task #1544 — BE: Exit-scan pass over position marks
 *
 * Daily pass (after the last mark tick) — the EOD finalizer for the
 * `(instanceId, exitId)` exit matrix the manage page's analysis view
 * consumes: one `AnalysisResultDoc` per pair under
 * `st-options-analysis-results/{instanceId}_{exitId}`.
 *
 * #1715 — no longer the primary evaluator. The per-tick shadow-eval
 * (`shadow-eval-pass`) owns intraday records; this pass reconciles and
 * finalizes against the prior doc instead of rebuilding blind:
 * - terminal priors ('exit'/'expired') carry verbatim — frozen, never
 *   re-derived;
 * - fresh 'open' priors (lastBarDate === today, expiry still future)
 *   carry verbatim — the tick's verdict stands (no duplicate eval);
 * - stale/missing/error records for OPEN positions re-evaluate via the
 *   SA daily series — the RH-outage fallback: a dead tick path still
 *   produces a full matrix;
 * - positions at/past expiry always evaluate — the official close is
 *   the only honest intrinsic input;
 * - non-OPEN positions (settled last night) are finalized, not dropped:
 *   series eval when contractIDs survive (catches a mid-life fire),
 *   intrinsic-at-own-expiry fallback when they don't;
 * - prior records for positions no longer visible carry verbatim —
 *   reconcile never shrinks the matrix.
 *
 * Accepted tradeoffs of carrying the tick's verdict:
 * - A terminal 'exit' born from a bad tick mark is permanent — nothing
 *   downstream re-derives it. Deliberate: the tick is primary.
 * - A rule crossing on the official close (after the last mark tick)
 *   isn't caught until the next day's eval — stamped a day late, with
 *   the correct series-derived date.
 * - A manual `optionsMarkPass` call landing mid-scan can lose a
 *   last-writer-wins race on `trades[]` — the scheduled writers are
 *   disjoint by ≥27 min; manual calls are rare. Whole-doc `set()` is
 *   kept over a per-doc transaction for simplicity.
 * - Prior records never shrink — the matrix accumulates one row per
 *   position ever seen. At ~1 position/day/instance the 1 MiB doc
 *   ceiling is years out; an orphan-eviction rule is a future task.
 *
 * v1 scope: `listActiveManageInstances` already gates to `mode:'paper'`
 * (and paper ⇒ `stopType:'ALL'`), so every registry rule runs per
 * position. The real-mode path (`stopType` → one configured rule) is a
 * schema-only future seam — the STOP_CODES vocabulary is still a
 * placeholder (`T8`), so non-paper instances evaluate nothing today.
 * New registry entries auto-apply (the pass iterates `EXIT_STRATEGIES`
 * and stamps `registryVersion`).
 *
 * Mark semantics — a position's daily "mark" is its signed cost-to-close:
 *   mark(d) = Σ_i (side_i === 'short' ? +mark_i(d) : −mark_i(d))
 * — identical to a single contract's price for one-leg positions (buy
 * back a short = +mark, sell a long = −mark). `entryMark` is the signed
 * net premium at open (credit > 0, debit < 0). The series is the
 * inner-join of the legs' SA contract series: a date missing from ANY
 * leg can't price the package and drops out. NOTE: the registry rules
 * are credit-native (`target-pct-premium` fires when the mark decays
 * toward 0) — debit entries produce mechanically-correct scans whose
 * pct thresholds read through the negative sign; a debit-aware rule
 * family is a registry-side task, not a pass concern.
 *
 * Outcome mapping mirrors `buildPickRecords`: fired → 'exit';
 * reached-expiry-bar → 'expired' (net intrinsic + max per-leg
 * assignmentDistancePct — per-leg flags generalized to the package);
 * last bar short of a still-future expiry → 'open'; truncated past
 * expiry / fetch failure / missing entry-day bar → 'error'. Positions
 * whose legs can't produce ANY net bar are skipped with a log (AC:
 * missing-marks skip).
 *
 * Series source: `callPartnerHistoricalOptionsContractV2` per leg —
 * Google-SA fetch, no RH MCP session, so the timer needs no
 * RH credential at all.
 */

import { db } from '../../../firebase-admin-init';
import {
  ST_OPTIONS_ANALYSIS_RESULTS_ROOT,
  stOptionsAnalysisResultDocId,
} from '@st/collections';
import { EXIT_REGISTRY_VERSION, EXIT_STRATEGIES } from '@options-analysis/registry';
import type {
  AnalysisResultDoc,
  AnalysisTradeRecord,
} from '@options-analysis/contracts';
import type { PartnerHistoricalOptionsContractV2Response } from '@options-contract/contracts';
import type { ExitScanBar } from '../../../options-analysis/exit-evaluators';
import { aggregateExitType } from '../../../options-analysis/aggregate';
import { callPartnerHistoricalOptionsContractV2 } from '../../../options-contract-proxy';
import { getCachedBarsFromSymbolData } from '../../../st-cloud-function/data-loader';
import { calendarDaysBetween } from '../../../common/pt-date-utils';
import { assertProdWritesAllowed } from '../../../common/prod-write-guard';
import { listActiveManageInstances } from '../manage-instance-reader';
import type { ActiveManageInstances, RunnableManageInstance } from '../manage-instance-reader';
import { listAllPositions } from '../position-repository';
import { carryFirstFire, closeOnOrBefore, isTerminalRecord } from '../analysis-record-utils';
import {
  baseRecord,
  buildNetSeries,
  legDistancePct,
  legIntrinsic,
  netMark,
  parseMark,
  placeholderExcursion,
  positionExitRecord,
} from './manage-exit-scan-records';
// Re-export the record-building half — moved to a sibling for file size;
// the shim (`export *`) keeps the import surface stable.
export { buildNetSeries, netMark, positionExitRecord } from './manage-exit-scan-records';
import type { Position, PositionLeg } from '../types';
import { PositionStatus } from '../types';
import { strategyInstanceDailyAnalysisRef } from '../strategy-instance-repository';
import { createLogger } from '../logging';

const logger = createLogger('ManageExitScan');

// ── Types ───────────────────────────────────────────────────────────────────

/** Position of any status with embedded legs — `listAllPositions`
 *  spreads `legs` onto `Position` at read time (no N+1). */
export type ManagePosition = Position & { legs: PositionLeg[] };

/** Per-position result — one trade record per exitId, plus the net
 *  series summary for observability. */
export interface ManageExitScanResult {
  instanceId: string;
  symbol: string;
  /** Positions run through the SA-series evaluator this scan. */
  positionsScanned: number;
  positionsSkipped: number;
  /** Positions whose every rule record carried forward (#1715 — fresh
   *  tick-eval or terminal priors; no series work). */
  positionsCarried: number;
  /** Non-OPEN positions given a verdict this scan (settled positions the
   *  reconcile finalizes instead of dropping). */
  positionsFinalized: number;
  exitsEvaluated: number;
  resultDocIds: string[];
  recordedAt: string;
}

export interface ManageExitScanDeps {
  listActiveInstances?: () => Promise<ActiveManageInstances>;
  /** All positions for the instance (any status) — the reconcile decides
   *  per position×rule: carry fresh/terminal priors, evaluate stale ones,
   *  finalize settled ones. Default `listAllPositions` (unfiltered). */
  listPositions?: (instanceId: string) => Promise<ManagePosition[]>;
  /** One leg contract's daily series — default SA partner endpoint. */
  fetchSeries?: (input: {
    symbol: string;
    contractID: string;
    startDate: string;
    endDate: string;
  }) => Promise<PartnerHistoricalOptionsContractV2Response>;
  /** Underlying daily closes for the expiry fields — default cached bars
   *  trimmed to the run's market date (not wall-clock). */
  loadUnderlyingClose?: (symbol: string, marketDate: string) => Promise<ReadonlyMap<string, number>>;
  /** Result-doc reader — default `st-options-analysis-results/{id}` get.
   *  The reconcile reads every rule's prior doc up front to carry the
   *  tick-eval's verdicts and sticky first-fire fields (#1713). */
  readResultDoc?: (docId: string) => Promise<AnalysisResultDoc | null>;
  /** Result-doc writer — default `st-options-analysis-results/{id}` set. */
  writeResultDoc?: (docId: string, doc: AnalysisResultDoc) => Promise<void>;
  /** Observability — default stamps `manageExitScanResult` on
   *  `daily-analysis/latest`. */
  writeResult?: (instanceId: string, result: ManageExitScanResult) => Promise<void>;
  now?: () => Date;
}


// ── Reconcile (#1715) ───────────────────────────────────────────────────────

/** Does this position×rule need an evaluator verdict this scan?
 *  Terminal priors are frozen; a fresh tick 'open' stands; a settled
 *  position needs a verdict only once it's past expiry (an early CLOSED
 *  with a future expiry just carries its last record). A position still
 *  OPEN at/past expiry always evaluates — the close is the finalizer. */
function needsVerdict(
  prior: AnalysisTradeRecord | undefined,
  open: boolean,
  expiration: string,
  today: string,
): boolean {
  if (isTerminalRecord(prior)) return false;
  if (!open) return expiration <= today;
  if (expiration <= today) return true;
  if (prior === undefined) return true;
  return !(prior.outcome === 'open' && prior.lastBarDate === today);
}

/** Finalize a settled position without the SA series — every leg priced
 *  at its own expiry's underlying close (handles multi-expiry). Used when
 *  the series path can't reach a verdict (missing contractID, fetch
 *  failure, truncated history). */
function finalizeExpiredRecord(
  position: ManagePosition,
  instance: RunnableManageInstance,
  exitId: string,
  prior: AnalysisTradeRecord | undefined,
  underlyingClose: ReadonlyMap<string, number>,
): AnalysisTradeRecord {
  const base = baseRecord(position, instance, exitId);
  const errorOut = (error: string): AnalysisTradeRecord => ({
    ...base,
    outcome: 'error',
    error,
    daysHeld: 0,
    mae: prior?.mae ?? { value: base.entryMark, date: base.pickDate },
    mfe: prior?.mfe ?? { value: base.entryMark, date: base.pickDate },
    ...carryFirstFire(prior),
  });

  const intrinsics: number[] = [];
  const distances: number[] = [];
  let lastExpiry = '';
  for (const leg of position.legs) {
    const close = closeOnOrBefore(underlyingClose, leg.expiration);
    if (close === undefined) {
      return errorOut(`underlying close missing for expiry ${leg.expiration} — cannot finalize`);
    }
    intrinsics.push(legIntrinsic(leg, close));
    distances.push(legDistancePct(leg, close));
    if (leg.expiration > lastExpiry) lastExpiry = leg.expiration;
  }
  const intrinsic = netMark(position.legs, intrinsics);
  const distancePct = Math.max(...distances);
  if (!Number.isFinite(intrinsic) || !Number.isFinite(distancePct)) {
    return errorOut('non-finite expiry economics — cannot finalize');
  }
  return {
    ...base,
    outcome: 'expired',
    expiredItm: intrinsic > 0,
    intrinsicAtExpiry: intrinsic,
    assignmentDistancePct: distancePct,
    terminalMark: intrinsic,
    daysHeld: calendarDaysBetween(position.openDate, lastExpiry),
    mae: prior?.mae ?? { value: base.entryMark, date: base.pickDate },
    mfe: prior?.mfe ?? { value: base.entryMark, date: base.pickDate },
    ...carryFirstFire(prior),
  };
}

// ── Pass ────────────────────────────────────────────────────────────────────

async function defaultReadResultDoc(docId: string): Promise<AnalysisResultDoc | null> {
  const snap = await db.collection(ST_OPTIONS_ANALYSIS_RESULTS_ROOT).doc(docId).get();
  return snap.exists ? (snap.data() as AnalysisResultDoc) : null;
}

async function defaultWriteResultDoc(docId: string, doc: AnalysisResultDoc): Promise<void> {
  assertProdWritesAllowed('manage-exit-scan-pass.writeResultDoc');
  await db.collection(ST_OPTIONS_ANALYSIS_RESULTS_ROOT).doc(docId).set(doc);
}

async function defaultWriteResult(
  instanceId: string,
  result: ManageExitScanResult,
): Promise<void> {
  assertProdWritesAllowed('manage-exit-scan-pass.writeResult');
  await strategyInstanceDailyAnalysisRef(instanceId, db)
    .doc('latest')
    .set({ manageExitScanResult: result }, { merge: true });
}

/** Scan one position's net series under every registry rule → records
 *  grouped per exitId. `fetchSeries` failures degrade that position to
 *  'error' records (never abort the pass). Returns null when the
 *  position can't be priced at all (missing contractID, or opened
 *  today — the EOD corpus can't carry an entry-day bar yet) so the
 *  caller logs + skips rather than writing error noise. */
export async function scanPosition(
  position: ManagePosition,
  instance: RunnableManageInstance,
  rules: typeof EXIT_STRATEGIES,
  today: string,
  underlyingClose: ReadonlyMap<string, number>,
  deps: Pick<ManageExitScanDeps, 'fetchSeries'>,
): Promise<Map<string, AnalysisTradeRecord> | null> {
  const fetchSeries = deps.fetchSeries ?? callPartnerHistoricalOptionsContractV2;

  if (position.legs.length === 0) return null;
  if (position.openDate >= today) return null;
  if (position.legs.some((l) => !l.contractID)) return null;

  const errorRecords = (error: string): Map<string, AnalysisTradeRecord> => {
    const out = new Map<string, AnalysisTradeRecord>();
    for (const rule of rules) {
      const base = baseRecord(position, instance, rule.exitId);
      out.set(rule.exitId, {
        ...base,
        outcome: 'error',
        error,
        daysHeld: 0,
        ...placeholderExcursion(base.entryMark, base.pickDate),
      });
    }
    return out;
  };

  const expiration = position.legs.reduce(
    (min, l) => (l.expiration < min ? l.expiration : min),
    position.legs[0].expiration,
  );
  // Multi-expiry structures (calendar/diagonal) aren't expressible in
  // the terminal-value model — intrinsic of a still-open far leg isn't
  // its expiry-day worth. Same-expiry legs only for v1.
  if (position.legs.some((l) => l.expiration !== expiration)) {
    return errorRecords('multi-expiry position — unsupported in v1');
  }
  const endBound = expiration < today ? expiration : today;

  const perLegBars: ExitScanBar[][] = [];
  for (const leg of position.legs) {
    let resp: PartnerHistoricalOptionsContractV2Response;
    try {
      resp = await fetchSeries({
        symbol: position.symbol,
        contractID: leg.contractID as string,
        startDate: position.openDate,
        endDate: endBound,
      });
    } catch (e) {
      return errorRecords(`leg series fetch failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (resp.ok === false) return errorRecords('leg series fetch returned ok:false');
    perLegBars.push(
      (resp.series ?? [])
        .map((o) => ({ date: o.date.slice(0, 10), mark: parseMark(o.mark) }))
        .filter(
          (b): b is { date: string; mark: number } =>
            b.mark !== undefined && b.date >= position.openDate && b.date <= endBound,
        ),
    );
  }

  const netSeries = buildNetSeries(position.legs, perLegBars);
  const out = new Map<string, AnalysisTradeRecord>();
  for (const rule of rules) {
    out.set(
      rule.exitId,
      positionExitRecord(
        position,
        instance,
        rule.exitId,
        rule,
        netSeries,
        expiration,
        underlyingClose,
        today,
      ),
    );
  }
  return out;
}

/** Per-instance body — a failure here must not abort the day's scan for
 *  the remaining instances (the once-daily timer has no retry). */
async function scanInstance(
  instance: RunnableManageInstance,
  marketDate: string,
  deps: Required<
    Pick<
      ManageExitScanDeps,
      'listPositions' | 'loadUnderlyingClose' | 'readResultDoc' | 'writeResultDoc' | 'writeResult' | 'now'
    >
  > &
    Pick<ManageExitScanDeps, 'fetchSeries'>,
): Promise<void> {
  // v1 paper-only: the reader already gates modes — a non-paper
  // instance here means a direct/manual invocation; the real-mode
  // stopType→rule mapping is a v2 seam (STOP_CODES is a placeholder).
  const rules = instance.mode === 'paper' ? EXIT_STRATEGIES : [];
  if (rules.length === 0) {
    logger.warn(`exit-scan ${instance.id}: non-paper mode — no rules evaluated (v2 seam)`);
    return;
  }

  const positions = await deps.listPositions(instance.id);
  const underlyingClose = await deps.loadUnderlyingClose(instance.symbol, marketDate);
  if (underlyingClose.size === 0) {
    logger.warn(`exit-scan ${instance.id}: no underlying closes — expired outcomes degrade to error`);
  }

  // Reconcile baseline (#1715): every rule's prior doc up front. The tick
  // is the primary evaluator — terminal and fresh priors carry verbatim;
  // the series path only fills what the tick didn't (or couldn't).
  // An unreadable prior doc is *not* treated as absent: rebuilding blind
  // then `set()`-ing over it would permanently erase firstFired*/sticky
  // evidence on a transient read failure — that rule's doc write is
  // skipped instead, leaving the existing doc standing.
  const priorReads = await Promise.all(
    rules.map(async (rule) => {
      const docId = stOptionsAnalysisResultDocId(instance.id, rule.exitId);
      try {
        return { exitId: rule.exitId, doc: await deps.readResultDoc(docId), unreadable: false };
      } catch (e) {
        logger.warn(
          `exit-scan ${instance.id}: prior doc ${docId} unreadable — write skipped, existing doc stands: ${e instanceof Error ? e.message : String(e)}`,
        );
        return { exitId: rule.exitId, doc: null, unreadable: true };
      }
    }),
  );
  const priorsByExit = new Map<string, Map<string, AnalysisTradeRecord>>();
  const unreadableExits = new Set<string>();
  const staleRegistryExits = new Set<string>();
  for (const { exitId, doc, unreadable } of priorReads) {
    priorsByExit.set(
      exitId,
      new Map((doc?.trades ?? []).map((t) => [t.contractId, t] as const)),
    );
    if (unreadable) {
      unreadableExits.add(exitId);
    } else if (doc !== null && doc.registryVersion !== EXIT_REGISTRY_VERSION) {
      // Rules were re-parameterized since this doc's records were
      // derived — every record re-evaluates under the current registry
      // (including terminals: the doc re-stamps the new version).
      staleRegistryExits.add(exitId);
    }
  }

  const recordsByExit = new Map<string, AnalysisTradeRecord[]>(
    rules.map((r) => [r.exitId, []]),
  );
  const seen = new Set<string>();
  let scanned = 0;
  let skipped = 0;
  let carriedPositions = 0;
  let finalizedPositions = 0;

  for (const position of positions) {
    if (!Array.isArray(position.legs) || position.legs.length === 0) continue;
    // Share/mixed legs can't price — the adapter erases `kind`
    // (share → type CALL, strike 0, expiration ''), so '' is the marker.
    // Skip outright for parity with the tick's non-option skip;
    // evaluating emits 'error' rows daily that never terminate.
    if (position.legs.some((l) => l.expiration === '')) {
      skipped++;
      continue;
    }
    seen.add(position.id);
    const open = position.status === PositionStatus.OPEN;
    const expiration = position.legs.reduce(
      (min, l) => (l.expiration < min ? l.expiration : min),
      position.legs[0].expiration,
    );
    try {
      const priorOf = (exitId: string) => priorsByExit.get(exitId)?.get(position.id);
      const stale = new Set(
        rules
          .filter(
            (r) =>
              staleRegistryExits.has(r.exitId) ||
              needsVerdict(priorOf(r.exitId), open, expiration, marketDate),
          )
          .map((r) => r.exitId),
      );
      if (stale.size === 0) {
        let carried = 0;
        for (const rule of rules) {
          const prior = priorOf(rule.exitId);
          if (prior) {
            recordsByExit.get(rule.exitId)?.push(prior);
            carried++;
          }
        }
        if (carried > 0) carriedPositions++;
        else skipped++;
        continue;
      }

      // Any rule needing a verdict fetches the position's series once;
      // rebuilt records land only for stale rules — the rest carry.
      let rebuilt: Map<string, AnalysisTradeRecord> | null = null;
      try {
        rebuilt = await scanPosition(
          position,
          instance,
          rules,
          marketDate,
          underlyingClose,
          deps,
        );
      } catch (e) {
        logger.warn(
          `exit-scan ${instance.id}: position ${position.id} scan failed — ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      let produced = 0;
      let carriedAny = false;
      for (const rule of rules) {
        const prior = priorOf(rule.exitId);
        if (!stale.has(rule.exitId)) {
          if (prior) {
            recordsByExit.get(rule.exitId)?.push(prior);
            carriedAny = true;
          }
          continue;
        }
        let rec = rebuilt?.get(rule.exitId);
        // Settled positions AT/PAST expiry fall back to intrinsic when the
        // series path can't reach a verdict — the matrix finalizes on real
        // closes, not error noise. The expiry gate stays even under a
        // registry-version re-eval: an early-CLOSED with a future expiry
        // is not finalizable (closeOnOrBefore would stamp 'expired'
        // prematurely off the latest bar).
        if (!open && expiration <= marketDate && (rebuilt === null || rec?.outcome === 'error')) {
          rec = finalizeExpiredRecord(position, instance, rule.exitId, prior, underlyingClose);
        }
        if (rec === undefined) {
          // OPEN position the series can't cover (no contractID, opened
          // today) — carry whatever the prior says rather than drop the row.
          if (prior) {
            recordsByExit.get(rule.exitId)?.push(prior);
            carriedAny = true;
          }
          continue;
        }
        if (rec.outcome === 'error' && prior) {
          // Keep excursion evidence across the outage — the tick's
          // errorRecord does the same; a placeholder mae/mfe loses it.
          rec.mae = prior.mae;
          rec.mfe = prior.mfe;
        }
        if (prior?.firstFiredAt !== undefined && rec.firstFiredAt === undefined) {
          Object.assign(rec, carryFirstFire(prior));
        }
        recordsByExit.get(rule.exitId)?.push(rec);
        produced++;
      }
      // Exclusive outcome buckets: skipped = nothing written or carried;
      // finalized = settled position produced verdicts; carried = no new
      // verdicts (all priors); scanned = open position evaluated.
      if (produced === 0 && !carriedAny) {
        skipped++;
      } else if (produced === 0) {
        carriedPositions++;
      } else if (!open) {
        finalizedPositions++;
      } else {
        scanned++;
      }
    } catch (e) {
      logger.warn(
        `exit-scan ${instance.id}: position ${position.id} reconcile failed — ${e instanceof Error ? e.message : String(e)}`,
      );
      skipped++;
    }
  }

  // Orphans — prior records for positions no longer in the repo listing
  // carry verbatim; reconcile never shrinks the matrix.
  for (const rule of rules) {
    const priorMap = priorsByExit.get(rule.exitId);
    if (!priorMap) continue;
    for (const [contractId, rec] of priorMap) {
      if (!seen.has(contractId)) recordsByExit.get(rule.exitId)?.push(rec);
    }
  }

  const generatedAt = deps.now().toISOString();
  const written = await Promise.all(
    rules.map(async (rule) => {
      const docId = stOptionsAnalysisResultDocId(instance.id, rule.exitId);
      if (unreadableExits.has(rule.exitId)) return null;
      const records = recordsByExit.get(rule.exitId) ?? [];
      await deps.writeResultDoc(docId, {
        contractListDocId: instance.id,
        runId: instance.id,
        symbol: instance.symbol,
        templateId: instance.variant.templateId ?? '',
        exitId: rule.exitId,
        registryVersion: EXIT_REGISTRY_VERSION,
        status: 'success',
        trades: records,
        aggregate: aggregateExitType(rule.exitId, records.length, records),
        generatedAt,
      });
      return docId;
    }),
  );
  const docIds = written.filter((d): d is string => d !== null);

  try {
    await deps.writeResult(instance.id, {
      instanceId: instance.id,
      symbol: instance.symbol,
      positionsScanned: scanned,
      positionsSkipped: skipped,
      positionsCarried: carriedPositions,
      positionsFinalized: finalizedPositions,
      exitsEvaluated: rules.length,
      resultDocIds: docIds,
      recordedAt: generatedAt,
    });
  } catch (e) {
    logger.warn(`exit-scan ${instance.id}: result write failed — ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The pass — every ACTIVE manage instance → open positions → one
 *  result doc per (instance, exitId). */
export async function runManageExitScan(
  marketDate: string,
  deps: ManageExitScanDeps = {},
): Promise<void> {
  const listActive = deps.listActiveInstances ?? listActiveManageInstances;
  const resolved = {
    listPositions:
      deps.listPositions ??
      (async (instanceId: string) =>
        (await listAllPositions(instanceId)) as ManagePosition[]),
    loadUnderlyingClose:
      deps.loadUnderlyingClose ??
      (async (symbol: string, md: string) => {
        const { dailyBars } = await getCachedBarsFromSymbolData(symbol, md);
        return new Map<string, number>(dailyBars.map((b) => [b.d, b.c]));
      }),
    readResultDoc: deps.readResultDoc ?? defaultReadResultDoc,
    writeResultDoc: deps.writeResultDoc ?? defaultWriteResultDoc,
    writeResult: deps.writeResult ?? defaultWriteResult,
    now: deps.now ?? (() => new Date()),
    fetchSeries: deps.fetchSeries,
  };

  const instances = await listActive();
  for (const instance of [...instances.daily, ...instances.signal]) {
    try {
      await scanInstance(instance, marketDate, resolved);
    } catch (e) {
      logger.warn(
        `exit-scan ${instance.id}: instance scan failed — ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
