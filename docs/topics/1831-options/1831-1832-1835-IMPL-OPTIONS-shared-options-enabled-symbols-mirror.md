**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1835  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-08  

# Implementation Plan — SHARED: SA Options-Enabled Mirror

## Architecture overview

Contract-only area: the `st-config/optionsEnabledSymbols` singleton doc is the read model consumed by the FE store watch and written by the BE sync script. Both sides import its doc id and shape from `@st/collections` (`shared/st-collections.ts`) — the existing single source for `st-` roots and `st-config` doc ids — so the path literal and field names can never drift between writer and readers.

## Boundary

- Covers: the `st-config` doc-id constant, the singleton doc's TypeScript shape, and the functions-side re-export.
- NOT scope: the sync script (BE), `StSymbol` flag fields (BE), `firestore.rules` (BE), store slice / filter plumbing (FE).
- Handoff: BE writes this shape; FE reads it. Any field rename here is a breaking change for both — keep the shape additive-only post-ship.

## Files

```
shared/st-collections.ts                       — modified: doc-id constant + doc type
functions/src/common/st-collections.ts         — modified: add constant to the @st/collections re-export list
shared/st-collections.spec.ts                  — spec coverage (doc-id + path helper)
```

## Modules

### 1. `shared/st-collections.ts` — `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` + `StOptionsEnabledSymbolsDoc` (new)

Beside the existing `st-config doc ids` block (`ST_CONFIG_STATUS_DOC`, `ST_CONFIG_RH_CREDENTIAL_CANARY_DOC`, `SIGNAL_REVIEW_CONFIG_DOC`):

```ts
/** Doc id for the options-enabled symbols mirror under st-config — the
 *  SA optionsEnabled=true set intersected with ST's onboarded universe,
 *  maintained by functions/scripts/options-enabled-sync.ts (#1831). */
export const ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC = 'optionsEnabledSymbols';

/** st-config/optionsEnabledSymbols — dropdown read model for the
 *  OPTIONS_ENABLED pseudo-filter. `symbols` is sorted/deduped/uppercase;
 *  `source` records which script mode last wrote it. */
export interface StOptionsEnabledSymbolsDoc {
  symbols: string[];
  updatedAt: string; // ISO
  source: 'manual' | 'sa-reconcile';
}
```

### 2. `functions/src/common/st-collections.ts` — re-export (modified)

Add `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` and `StOptionsEnabledSymbolsDoc` (type re-export) to the explicit `@st/collections` re-export list so BE modules keep importing from their canonical surface.

## Contracts

`st-config/optionsEnabledSymbols`:

```ts
{ symbols: string[], updatedAt: string, source: 'manual' | 'sa-reconcile' }
```

- `symbols` — canonical enabled ∩ onboarded set; sorted, deduped, uppercase. Absent doc = never synced = empty set (readers must treat missing doc as empty, not error).
- `source` — `'manual'` for positional-symbol and `--remove` runs, `'sa-reconcile'` for `--from-sa` runs.

## Decisions

- Doc shape lives in `@st/collections` rather than duplicating per side — the registry of `st-config` doc ids is already there; rejected a functions-local type (would let FE/BE drift silently).
- `source` as a small literal union rather than free string — only two writers exist; an open string invites typos.

## Sequence / phases

Single task — no phases:

1. Add constant + interface to `shared/st-collections.ts`; add to functions re-export list; tiny spec asserting `stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)` → `'st-config/optionsEnabledSymbols'` and the constant's literal value.

No cross-area blockers *from* this task, but BE and FE both block *on* it.

## Prior art / regression

- `ST_CONFIG_STATUS_DOC` / `SIGNAL_REVIEW_CONFIG_DOC` constant style and comment convention in `shared/st-collections.ts:61-78`.
- The explicit-name re-export list in `functions/src/common/st-collections.ts:18-40` — add names there, never `export *`.

## Verify relay

- `npx jest shared/st-collections.spec.ts` (or the shared spec target that exists) — new assertions pass.
- `cd functions && npm run build` — re-export compiles.

## Risks / open seams

- None structural — pure additions to an existing constants file. Watch that the re-export list stays explicit (a name collision with a legacy `*_COLLECTION` constant would fail loudly, which is the design).
