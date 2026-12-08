**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1833  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# PRD: SA Options-Enabled Mirror

## Problem Statement

SA flags each tracked symbol with `optionsEnabled` — the eligibility gate for the options-chain corpus, IV metrics, and every options-scoped partner endpoint (each returns `403 OPTIONS_NOT_ENABLED` outside the set). ST maintains no mirror of that flag: nothing in `st-symbols`, `st-symbol-lists`, or the FE stores knows which tracked symbols are options-eligible. The one surface that needs it today (the IV-rank table) infers eligibility transiently from SA's `getIvRank` snapshot — an accident of that endpoint's response, not a maintained artifact.

The user wants a maintained, **non-exclusive** "Options enabled" list — a universe attribute, not a triage list — selectable in every list-filter dropdown, so any surface can scope to exactly the ~130 symbols that have options data.

## Solution

Mirror SA's options-enabled set in Firestore with two artifacts maintained by a single on-demand script, and surface the set as a pseudo-filter in the existing list-filter dropdowns:

- **Per-symbol flag** on `st-symbols/{SYM}` — `optionsEnabled: true` when enabled (absent = disabled, matching SA's semantics where a missing field matches neither `=true` nor `=false`), plus `optionsEnabledSyncedAt` for audit. Per-symbol surfaces get a one-doc read.
- **Singleton list doc** `st-config/optionsEnabledSymbols` — `{symbols: string[], updatedAt, source}` — the dropdown surfaces' read model: one doc, live-watched.
- **On-demand sync script** (`functions/scripts/`, admin-SDK convention) — runs only when the user invokes it; the SA set changes rarely so no scheduler is warranted. Additive mode stamps a hand-supplied symbol list; `--remove` unflags; `--from-sa` reconciles the whole mirror from `partnerListTrackedSymbolsV2?optionsEnabled=true` in both directions and reports SA-enabled symbols lacking `st-symbols` docs.
- **FE**: `SymbolListStore` live-watches the singleton doc into an `optionsEnabledSymbols` slice; a new `OPTIONS_ENABLED` pseudo-filter (same seam as `NO_MEMBERSHIP` "Not triaged") appears in a `Universe` group in `filterOptionGroups`, so "Options enabled" shows up in every list-filter dropdown; each consumer's filter-apply path gains a set-membership branch.

## System Context

```mermaid
flowchart LR
    SA["SA partnerListTrackedSymbolsV2<br/>?optionsEnabled=true"] -->|on-demand pull| SCRIPT["options-enabled-sync.ts<br/>(functions/scripts, on-demand)"]
    SCRIPT -->|stamps flag| SS["st-symbols/{SYM}<br/>optionsEnabled + syncedAt"]
    SCRIPT -->|reconciles array| CFG["st-config/optionsEnabledSymbols<br/>{symbols, updatedAt, source}"]
    CFG -->|live doc watch| STORE["SymbolListStore<br/>optionsEnabledSymbols slice"]
    STORE --> GROUPS["filterOptionGroups<br/>Universe group → 'Options enabled'"]
    GROUPS --> DD["List-filter dropdowns<br/>scanner · chart-view · signal-review ·<br/>gallery · symbol-nav"]
    DD --> APPLY["filter-apply branches:<br/>symbol ∈ optionsEnabledSymbols"]
    SS -.->|per-symbol reads (future)| SURFACES["per-symbol surfaces"]
```

## User Stories

### US-1 — Add symbols to the mirror by hand

As the maintainer, I want to run the sync script with a list of symbols, so that symbols I enabled in SA join the ST mirror without any scheduled infrastructure.

*Acceptance criteria:*
- `tsx options-enabled-sync.ts AAPL MSFT` sets `optionsEnabled: true` + `optionsEnabledSyncedAt` on `st-symbols/AAPL` and `st-symbols/MSFT`, and adds both to the `st-config/optionsEnabledSymbols` `symbols` array.
- Symbols that already carry the flag are idempotent — re-running produces no duplicate array entries and no rewritten flag.
- A named symbol with no `st-symbols` doc is reported in the script output (skipped, not silently dropped) — the flag is never stamped on a nonexistent doc.

### US-2 — Reconcile the mirror from SA

As the maintainer, I want to run the script with `--from-sa`, so that the ST mirror is reset to SA's exact `optionsEnabled=true` set — additions and removals both handled.

*Acceptance criteria:*
- The script calls `partnerListTrackedSymbolsV2?optionsEnabled=true&limit=5000` via the existing partner-infrastructure (OIDC token, `fetchWithRetry`).
- Every symbol in the SA response ends up flagged in `st-symbols` and present in the singleton doc's array.
- Every locally flagged symbol **absent** from the SA response has its flag cleared and is removed from the singleton array — removals reconcile symmetrically.
- SA-enabled symbols lacking `st-symbols` docs are listed in the output as skipped.
- The singleton doc's `symbols` array after reconcile equals the enabled ∩ onboarded set — sorted, deduped, uppercase.

### US-3 — Remove symbols from the mirror

As the maintainer, I want `--remove SYM […]` so I can unflag a symbol without a full SA reconcile.

*Acceptance criteria:*
- `optionsEnabled` is cleared on the named `st-symbols` docs (field deleted or set absent — never left as `false`) and the symbols are removed from the singleton array.
- Removing a symbol that was never flagged is a no-op reported as such.

### US-4 — Filter any surface to options-enabled symbols

As a user, I want to select "Options enabled" in any list-filter dropdown, so that the surface shows only symbols eligible for options data.

*Acceptance criteria:*
- A `Universe` group containing "Options enabled" appears in the list-filter dropdown on every surface that renders `filterOptionGroups` (scanner, chart-view toolbar, gallery header, signal-review header, swing-analysis symbol-nav) — alongside the existing `Triage` and `My lists` groups.
- Selecting it scopes the displayed symbols/rows to members of the singleton doc's array — the same membership applied on every surface.
- The option is always present, like "Not triaged"; an un-synced or empty mirror yields an empty view, not an error.
- The filter selection persists and validates like any other `SymbolListFilter` value — a stale `OPTIONS_ENABLED` selection is never rejected as a dead list key.

### US-5 — See mirror updates live

As a user with a surface open, I want mirror changes to appear without reloading, so that running the sync script takes effect immediately.

*Acceptance criteria:*
- The `optionsEnabledSymbols` slice reflects a singleton-doc write on the next Firestore snapshot — no app reload, no manual refresh.
- Selecting "Options enabled" before any sync run shows the empty state, not a loading hang or stale data.

### US-6 — Distinguish disabled from never-flagged

As the maintainer, I want flag semantics that match SA's — a missing flag means "not options-enabled" — so the mirror can't accumulate stale `true` values.

*Acceptance criteria:*
- `st-symbols` docs carry `optionsEnabled` only when `true`; disables/removals delete the field rather than write `false`.
- `untriagedSymbols`-style complements and the `OPTIONS_ENABLED` filter treat absent flags as not-enabled.

## Implementation Decisions

### Firestore persistence

- `StSymbol` gains `optionsEnabled?: boolean` and `optionsEnabledSyncedAt?: string` (ISO). Present-only-when-true; absence is the disabled state. The `StSymbolPatch` merge-write path stamps/clears it.
- New singleton doc `st-config/optionsEnabledSymbols`: `{symbols: string[], updatedAt: string, source: string}`. `symbols` is the canonical enabled ∩ onboarded set — sorted, deduped, uppercase. Doc id registered beside the existing `st-config` doc-id constants.
- `firestore.rules`: add `optionsEnabledSymbols` to the `st-config` singleton read allow-list (next to `'status'`, `'autoPaper'`). `st-symbols` already allows authed read / backend-only write — no rules change needed there.

### Sync script

- New `functions/scripts/options-enabled-sync.ts` — flat admin script per the `functions/scripts/` convention (`applicationDefault()`, project `rel-str`), modeled on `backfill-orphan-st-symbols.ts`.
- Modes: default additive (positional symbols), `--remove`, `--from-sa`. All modes write both artifacts in the same pass — one writer owns the flag and the list doc, so they cannot drift.
- `--from-sa` transport reuses `functions/src/partner-infrastructure` (`generateIdTokenWithEmail`, `fetchWithRetry`, `PartnerEndpointPath.TRACKED_SYMBOLS`) — same pattern as `tracked-symbols-proxy.ts`.
- Batch writes (500-doc Firestore limit is far above the ~130-symbol set; batch anyway for atomicity).
- Output reports: added, removed, already-flagged (no-op), skipped-no-doc, and the final mirrored count.

### FE state

- `SymbolListStore` gains `optionsEnabledSymbols: string[]` plus an `optionsEnabledStatus` readiness flag (`idle | loading | ready | error`, mirroring `trackedStatus`) — loaded lazily via a `loadOptionsEnabledSymbols()` guard, same dedupe pattern as `loadTrackedSymbols`. Backed by a live `docData` watch on the singleton doc — one doc read per session, changes propagate to every open surface.
- Universe metadata stays in `SymbolListStore` (it already owns `trackedSymbols`/`unlistedSymbols`) — no new store; the consumers are the same surfaces that inject this store.

### Filter plumbing

- New `OPTIONS_ENABLED` pseudo-filter constant beside `NO_MEMBERSHIP` in the shared constants; `SymbolListFilter`'s open string union already admits it. `isLiveListFilter` treats it as always-valid (same as `'ALL'` and `NO_MEMBERSHIP`) so a persisted selection never flushes to `'ALL'`.
- `filterOptionGroups` appends a third group `{label: 'Universe', options: [{value: OPTIONS_ENABLED, label: 'Options enabled'}]}` after `Triage` — ahead of `My lists`. Always present regardless of mirror contents.
- Each filter-apply path gains a branch `filter === OPTIONS_ENABLED → symbol ∈ optionsEnabledSymbols`: `utils.ts` `filterByList` (scanner/gallery path), `chart-view.component`, `chart-view-viewport.service`, `signal-review.facade`, `symbol-nav.feature`. Each branch is a set-membership check — mirrors the `NO_MEMBERSHIP` precedent.

### Naming

- Field name `optionsEnabled` matches SA's upstream field exactly — the mirror keeps upstream's vocabulary so `optionable` (SA's separate probe result) is never conflated with it. Domain term captured in `CONTEXT.md` ("Options-Enabled Universe").

## Testing Decisions

### Script

- Unit-test the reconcile/diff logic as a pure seam: given a current flagged set and an SA response, assert the exact write plan (adds, clears, no-ops, skipped-no-doc). Mode parsing covered per-mode. Tooling-script bar per repo scope discipline — correct and readable, not over-hardened. Prior art: `tests/functions/` suites exercising deps-injected handlers (e.g. `tracked-symbols-callables.test.ts`, `symbol-added-gate.test.ts`).

### FE store + filter

- `symbol-list.store.spec.ts` prior art: spec the new slice (watch → set, error → status), and `filterOptionGroups` emitting the `Universe` group with the option. `isLiveListFilter` accepts `OPTIONS_ENABLED`.
- One consumer-apply spec per surface's filter path — at minimum `utils.ts` `filterByList` (`OPTIONS_ENABLED` → membership; absent flag → excluded) plus one surface spec per consumer following the existing `NO_MEMBERSHIP` spec precedent in each file.

## Out of Scope

- **Scheduled/event-driven sync** — SA changes the set rarely; the user triggers the script by hand. Revisit if freshness complaints emerge.
- **`optionable` probe mirroring** — SA's separate availability-probe field; distinct concept, no ST consumer yet.
- **Per-symbol UI affordances** (badges, chips, "options-enabled" indicators on symbol rows/cards) — the flag enables them later, but nothing renders them in v1.
- **IV-rank rescoping** — the IV table keeps its current `getIvRank`-snapshot ∩ list-membership behavior.
- **Admin UI for managing the mirror** — script-only by design.
- **Symbol pickers / non-filter dropdowns** — "all dropdowns" means the `SymbolListFilter` list-filter family, not symbol-entry pickers.

## Technical Context

- **Freshness is manual.** The mirror is only as fresh as the last script run — SA-side enables/disables do not propagate until someone runs it. `--from-sa` is the truth-reset.
- **Universe intersection.** SA-enabled symbols that never onboarded into ST (no `st-symbols` doc) are excluded from the mirror and reported by the script — they are outside ST's tracked universe anyway.
- **Set size.** ~130 symbols today; the singleton doc and per-user dropdown rendering are trivially sized.
- **SA endpoint is server-to-server** (OIDC service-account, no CORS) — the script is the only caller; no FE→SA path exists or is needed.

## Further Notes

### Reference Source

- Data source contract: `av-proxy-api/docs/partner/partner-options-enabled-symbols.md` — endpoint params, response fields (`optionsEnabled`, `optionable`, `optionableCheckedAt`, `optionsEnabledHistory`, `companyInfo`), filter semantics (absent field matches neither `=true` nor `=false`), and auth model.
- SA gating: options-corpus, `partnerIvMetricsV2`, `partnerIvRankV2`, `partnerSwingSetsV2` return `403 OPTIONS_NOT_ENABLED` for non-enabled symbols — this list is the authoritative eligibility set.

### Prior Art

- `NO_MEMBERSHIP` "Not triaged" pseudo-filter — the exact seam `OPTIONS_ENABLED` follows (`common/constants.ts`, `SymbolListStore.filterOptionGroups`, per-surface apply branches).
- `trackedSymbols`/`loadTrackedSymbols` — the store's existing universe slice + deduped lazy-load pattern the new slice mirrors.
- `functions/scripts/backfill-orphan-st-symbols.ts` — the admin-script convention for `st-symbols` maintenance.
- `tracked-symbols-proxy.ts` / `pick-doc-client.ts` — partner-transport conventions (OIDC, retry, `PartnerHttpError`).
