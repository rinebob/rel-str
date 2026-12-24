**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2079  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Implementation Plan — BE: ETF List seed script

## Architecture overview

One maintainer script, `functions/scripts/seed-etf-list.ts`, writes the `st-symbol-lists/{userId}_ETFS` registry doc — the `symbols[]` array plus the `meta` tag map — via a single `setDoc(..., { merge: true })`. It resolves the target `userId` by discovery (scan `st-symbol-lists` for a doc already carrying `userId`, e.g. the user's PRIMARY doc) with a `--uid` override. The script's embedded seed array is the single editable source — maintaining the list = edit the array, re-run.

```mermaid
flowchart LR
    A["ETF_SEED source array<br/>{symbol, group, tags[]}"] --> V[validate + normalize]
    V --> W["setDoc merge →<br/>st-symbol-lists/{uid}_ETFS"]
    U["uid discovery<br/>(st-symbol-lists scan · --uid override)"] --> W
    W --> R[read-back report]
```

## Boundary

Covers: the seed script, its embedded ~90-symbol seed data, validation/normalization, uid discovery, and the doc write + read-back report.

NOT scope: deployed Cloud Functions (nothing deploys); FE defs/chip/scss work (FE area); a recurring sync or scheduler — the doc is maintained by hand; SA-side enrollment of untracked ETF symbols; security rules (existing `st-symbol-lists` rules already cover the doc).

## Files

```
functions/scripts/seed-etf-list.ts   — NEW: seed data + validation + uid discovery + merge write + read-back
```

No other files. The script imports Firebase Admin from the functions workspace's existing bootstrap (same pattern as sibling `functions/scripts/*.ts`).

## Modules

### 1. `functions/scripts/seed-etf-list.ts` — new

- **`ETF_SEED`** — `ReadonlyArray<{ symbol: string; group: string; tags: string[] }>`, ~90 plain ETFs. `group` is the group tag; `meta.tags` = `[group, ...tags]` (group tag first, then specific tags). Groups: `broad-market`, `style`, `dividend`, `sector`, `industry`, `region`, `country`, `currency`, `crypto`, `bond`, `commodity`, `real-estate`, `thematic`. No leveraged/inverse products.
- **Validate** — every entry's `group` ∈ the group-tag vocabulary; every entry has ≥1 specific tag; every `meta` key appears in `symbols[]`; symbols normalized (trim → uppercase → dedupe). Fail fast with the offending symbols listed.
- **`resolveUserId()`** — `--uid` arg wins; else scan `st-symbol-lists` for the first doc carrying a `userId` field and reuse it. Throws if none found (never guesses).
- **Write** — `db.collection('st-symbol-lists').doc(`${uid}_ETFS`)` `.set(docShape, { merge: true })`; `createdAt` preserved on rewrite (merge keeps it since we don't resend it — write it only when the doc doesn't already exist, or send `updatedAt` always and `createdAt` only on create).
- **Report** — print count, group histogram, and a read-back of the written doc's `symbols.length` + `order`/`role`/`excludeFromActions` for eyeball confirmation.
- **Flags** — `--dry-run` prints the doc shape without writing; `--apply` (or plain run) writes. Default to writing only with an explicit apply flag to keep prod writes deliberate — the script's header documents that it writes prod `rel-str`.

## Contracts

Doc shape written (the FE-side contract — mirror of what `systemListDef('ETFS')` produces plus seed data):

```ts
{
  key: 'ETFS',
  label: 'ETFs',
  order: 6,
  role: 'nonexclusive',
  hidden: false,
  excludeFromActions: true,
  symbols: string[],
  meta: { [SYM: string]: { tags: string[] } },
  userId: string,
  createdAt: Timestamp,   // create only
  updatedAt: Timestamp,   // every run
}
```

Path: `st-symbol-lists/{userId}_ETFS` — two segments for the collection + composite doc id (odd total segments is correct for a doc path: collection/doc).

## Decisions

- Direct `setDoc` in the script over a callable/admin function — maintenance is a hand-run operation; no deployed surface needed. Prod-write guard: direct script writes are the documented "explicit intent" carve-out (no dep-seam default involved).
- uid discovery over hardcoding — self-maintaining, keeps personal identifiers out of the repo; `--uid` escape hatch for the odd case.
- `merge: true` + field-level control over a full replace — preserves `createdAt` and any hand-edits outside `symbols`/`meta` while keeping the write idempotent.
- Plain `setDoc` over a transaction — single writer, last-write-wins is correct for a curated list.

## Sequence / phases

- **P1** (single phase): script skeleton + bootstrap → seed array + validation → uid discovery → merge write + read-back → dry-run flag.

No cross-area dependencies — the doc can be written before or after the FE def ships.

## Prior art / regression

- `functions/scripts/backfill-*.ts` / `seed-*.ts` — bootstrap, arg parsing, and report conventions.
- `addToList` in `symbol-list.service.ts` — the canonical metadata stamp the doc must match (registry fields + `userId` + timestamps).
- Regression: none — new doc, new script; no existing path writes `{userId}_ETFS`.

## Verify relay

- `npx tsx functions/scripts/seed-etf-list.ts --dry-run` — prints the doc shape + validation report.
- `npx tsx functions/scripts/seed-etf-list.ts --apply` — writes; then re-run to confirm idempotence (same doc id, no duplicate symbols).
- Console or a `get()` read-back — confirm `symbols.length`, `order: 6`, `role: 'nonexclusive'`, `excludeFromActions: true`, `meta` populated.

## Risks / open seams

- uid discovery finds the wrong uid in a multi-user world — flagged in report output (print the resolved uid before writing); `--uid` overrides.
- `meta`/`excludeFromActions` need no rules change — `st-symbol-lists` rules gate on `userId` ownership only (verified in `firestore.rules`), and the Admin SDK write bypasses rules entirely. FE reads are already scoped to the owner's docs.
- Untracked ETF symbols are inert on surfaces until SA enrolls them — expected, documented in the PRD.
