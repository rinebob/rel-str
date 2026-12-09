**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1835  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-07  

# Implementation Plan — BE: SA Options-Enabled Mirror

## Architecture overview

One on-demand admin script owns both mirror artifacts so they cannot drift: `functions/scripts/options-enabled-sync.ts` writes the `optionsEnabled` flag on `st-symbols/{SYM}` docs AND the `st-config/optionsEnabledSymbols` singleton array in a single `WriteBatch` (~131 ops for the ~130-symbol set — under the 500-op limit, atomic). Three modes: additive positional symbols, `--remove`, and `--from-sa` full reconcile against `partnerListTrackedSymbolsV2?optionsEnabled=true`. The reconcile math is a pure exported function (`computeWritePlan`) so `tests/functions/` exercises the diff without Firestore.

`firestore.rules` gains `'optionsEnabledSymbols'` in the `st-config` read allow-list so the FE watch can read it.

## Boundary

- Covers: `StSymbol`/`StSymbolPatch` flag fields, the sync script (all three modes), the SA fetch inside the script, `firestore.rules`, `tests/functions/` coverage.
- NOT scope: the shared doc-id constant + doc type (SHARED area — this plan imports them), the FE store/filter plumbing (FE area), any scheduler/cron (explicitly out of scope in the PRD).
- Cross-area handoffs: depends on SHARED for `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` + `StOptionsEnabledSymbolsDoc`; FE depends on this plan's rules change before its watch can read the doc.

## Files

```
functions/src/common/st-collections.ts                    — modified: StSymbol + StSymbolPatch flag fields
functions/scripts/options-enabled-sync.ts                 — NEW: additive / --remove / --from-sa sync script
functions/src/types/partner.ts                            — modified only if an optionsEnabled response field type is missing (check first)
firestore.rules                                           — modified: st-config read allow-list
tests/functions/options-enabled-sync.test.ts              — NEW: computeWritePlan diff-table suite + mode-parse tests
firestore.rules spec (tests/functions/firestore-rules-*.test.ts precedent) — extended for the new allow-list entry if a rules spec exists
```

## Modules

### 1. `functions/src/common/st-collections.ts` — `StSymbol` + `StSymbolPatch` (modified)

```ts
export interface StSymbol {
  // ...existing fields...
  /** Mirror of SA's optionsEnabled flag — present only when true (absent =
   *  disabled/never-flagged, matching SA semantics where a missing field
   *  matches neither =true nor =false). Written by options-enabled-sync. */
  optionsEnabled?: boolean;
  /** ISO timestamp of the last sync run that stamped/cleared the flag. */
  optionsEnabledSyncedAt?: string;
}
```

`StSymbolPatch` must admit the delete sentinel for clears — follow the `promotion.rejectReason` precedent:

```ts
export type StSymbolPatch = Omit<Partial<StSymbol>, 'promotion' | 'optionsEnabled'> & {
  promotion?: { /* unchanged */ };
  optionsEnabled?: boolean | FieldValue;
};
```

### 2. `functions/scripts/options-enabled-sync.ts` — new

Flat admin script per the `backfill-orphan-st-symbols.ts` convention: `initializeApp`/`applicationDefault`, `getFirestore`, run via `npx tsx scripts/options-enabled-sync.ts` from `functions/`.

CLI:

```text
npx tsx scripts/options-enabled-sync.ts AAPL MSFT        # additive
npx tsx scripts/options-enabled-sync.ts --remove TSLA    # unflag + strip from array
npx tsx scripts/options-enabled-sync.ts --from-sa        # reconcile to SA's exact set
$env:DRY_RUN="true" npx tsx scripts/options-enabled-sync.ts --from-sa   # plan only
```

Exported pure seam (the unit-test target):

```ts
export interface WritePlan {
  flag: string[];            // st-symbols docs to set optionsEnabled=true
  clear: string[];           // st-symbols docs to FieldValue.delete() the flag
  skippedNoDoc: string[];    // named/SA-enabled symbols with no st-symbols doc
  nextArray: string[];       // singleton symbols[] after this run (sorted, deduped, uppercase)
}
export function computeWritePlan(
  mode: { kind: 'add' | 'remove'; symbols: string[] } | { kind: 'from-sa'; saEnabled: string[] },
  existingDocs: Set<string>,        // st-symbols doc ids that exist
  currentlyFlagged: Set<string>,    // docs already carrying optionsEnabled
): WritePlan
```

- `add`: flag named ∩ existing; `nextArray` = flagged ∪ named ∩ existing. `skippedNoDoc` = named − existing.
- `remove`: clear named ∩ flagged; `nextArray` = flagged − named.
- `from-sa`: flag = saEnabled ∩ existing; clear = flagged − saEnabled; `skippedNoDoc` = saEnabled − existing; `nextArray` = flag set.
- All comparisons uppercase-normalized; idempotent inputs produce empty diff lists.

`--from-sa` transport (per `partner-proxy.ts:234-241`):

```ts
const base = `${PARTNER_AUDIENCE.replace(/\/$/, '')}/${PartnerEndpointPath.TRACKED_SYMBOLS}`;
const url = `${base}?optionsEnabled=true&limit=5000`;
const idToken = await generateIdTokenWithEmail(base, CALLER_SA);  // aud = base URL — query params fail the invoker's aud check (401 observed)
const resp = await fetchWithRetry(url, { Authorization: `Bearer ${idToken}` });
```

`CALLER_SA` = `process.env.PARTNER_CALLER_SA` (module-load const in `partner-infrastructure.ts:10` — the script must export env vars **before** the import chain evaluates; document required env in the header comment: `PARTNER_AUDIENCE`, `PARTNER_CALLER_SA`, `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` or ADC for `GoogleAuth`).

Writes: one `WriteBatch` — `set(doc, patch, {merge:true})` per flag op, `FieldValue.delete()` per clear op, `set(cfgDoc, {symbols, updatedAt, source}, {merge:false})`. Output report: added / removed / already-flagged (no-op) / skipped-no-doc / final mirrored count.

### 3. `firestore.rules` — modified

`st-config` block (~line 318): `docId in ['status', 'autoPaper']` → `docId in ['status', 'autoPaper', 'optionsEnabledSymbols']`. The doc carries no `userId`, so it must ride the singleton allow-list like `status`/`autoPaper` — otherwise the FE watch gets `permission-denied`.

## Contracts

- `st-config/optionsEnabledSymbols` — shape per SHARED IMPL (`StOptionsEnabledSymbolsDoc`). `source`: `'manual'` for add/remove runs, `'sa-reconcile'` for `--from-sa`.
- `st-symbols/{SYM}.optionsEnabled` — `true` or absent, never `false`.
- SA response fields consumed: `partnerListTrackedSymbolsV2` `symbols[]` elements are **objects** carrying `.symbol` (verified live — the `string[]` typing on `PartnerListTrackedSymbolsResponse` is wrong for this variant; extract per the `replay-missing-symbols.ts` precedent). Envelope carries `total`/`limit`/`offset` — warn if `total` exceeds the returned page.

## Decisions

- One writer owns both artifacts in one batch — rejected splitting flag writes and array maintenance into separate passes (drift window) and rejected transaction-per-doc (unnecessary; batch is atomic and under the limit).
- `--from-sa` rebuilds `nextArray` from the SA set rather than incrementally patching — the array's truth is enabled ∩ onboarded, not append-history.
- Script reuses `partner-infrastructure` transport rather than a second OIDC path — same SA, same auth model.
- `DRY_RUN` env flag per the backfill-script precedent — prints the WritePlan without committing.

## Sequence / phases

1. **Phase 1 — types + rules**: `StSymbol`/`StSymbolPatch` fields; `firestore.rules` allow-list. (Unblocks FE read path; no behavior change yet.)
2. **Phase 2 — script**: `computeWritePlan` + mode parsing + Firestore writes + report; tests land with it.
3. **Phase 3 — `--from-sa` transport**: SA fetch wired into the from-sa mode.

FE is blocked on SHARED + Phase 1 (rules) for reads and on the script existing only for real data — FE can build against a hand-stamped doc.

## Prior art / regression

- `functions/scripts/backfill-orphan-st-symbols.ts` — admin-script skeleton (init, env-var config, `npx tsx` usage header, service-account impersonation note).
- `functions/src/partner-proxy.ts:234-241` — `generateIdTokenWithEmail` + URL construction pattern.
- `functions/src/common/st-collections.ts:150-160` — `StSymbolPatch` FieldValue-delete precedent (`rejectReason`).
- `tests/functions/` deps-injected suites (e.g. `symbol-added-gate.test.ts`, `fetch-with-retry.test.ts`) — harness style.
- `firestore.rules` test file convention if `tests/functions/firestore-rules-indexes-1012.test.ts` covers rules text — extend it for the new doc id.

## Verify relay

- `npx jest tests/functions/options-enabled-sync.test.ts` — diff table all pass.
- `cd functions && npm run build` — types + script compile.
- `$env:DRY_RUN="true"; npx tsx scripts/options-enabled-sync.ts --from-sa` — prints plan, writes nothing (requires SA env vars).
- Rules: `firebase deploy --only firestore:rules` manually at ship time (or whatever deploy path the repo uses for rules).

## Risks / open seams

- **`PARTNER_CALLER_SA` module-load ordering** — `partner-infrastructure.ts` reads env at import time; the script must set env before imports evaluate or document the ordering requirement.
- **Response field name** — confirm the tracked-symbols row's symbol field (`symbol` vs `ticker`) and that `optionsEnabled` is present on each row in `PartnerListTrackedSymbolsResponse` before coding the fetch.
- **`optionable` ≠ `optionsEnabled`** — SA's probe result is a different field; never conflate in the script or tests.
- Mirror freshness is manual — a disabled symbol stays mirrored until someone runs `--remove`/`--from-sa` (PRD-accepted).
