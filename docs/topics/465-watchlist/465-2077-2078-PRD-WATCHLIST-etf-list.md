**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2078  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# PRD: ETF List — a seeded ETF symbol list with per-symbol tags

## Problem Statement

The list dropdown on trading surfaces (trading/gallery, chart-view, signal-review, swing-analysis nav) offers the triage buckets, the Options-enabled universe pseudo-filter, Monitor, and user lists — but nothing that scopes a surface to exchange-traded funds. ETFs trade differently from single-name stocks (sector/macro exposure, no single-issuer event risk) and the user wants to review and compare them as a group — including multiple ETFs covering the same sector or region. Today no maintained ETF membership exists anywhere in ST. A related usability gap: the dropdown panel caps at ~320px with an internal scrollbar, so lower options are only reachable by scrolling.

## Solution

Register a new system symbol list `ETFS` (label `ETFs`, `role: 'nonexclusive'`, order 6 — directly after MONITOR). A maintainer seed script writes `st-symbol-lists/{userId}_ETFS` carrying `symbols[]` (~90 curated ETFs across broad-market, style/dividend, sector, industry, region, country, currency, crypto, bond, commodity, real-estate, and thematic groups — plain ETFs only; leveraged/inverse products get a separate list in the immediate follow-up thread) plus a `meta` map of per-symbol tags reserved for a future grouping/filtering UI.

Because it is an ordinary registry list, every existing surface picks it up for free — the 'ETFs' option renders under the 'My lists' group wherever `filterOptionGroups` is consumed and standard membership filtering applies. Two deliberate additions around it: the shared `rh-select-menu` dropdown grows vertically with its content (bounded by the viewport) instead of clipping at 320px with a scrollbar, and a new `excludeFromActions` flag on the list definition suppresses the per-symbol toggle chip so membership stays curated. Maintenance is programmatic — the seed script re-runs idempotently, and "add to it in chat" means updating the script's array and re-running.

## System Context

```mermaid
flowchart LR
    Seed["seed-etf-list script<br/>(functions/scripts, idempotent)"]
    Doc["st-symbol-lists/{uid}_ETFS<br/>symbols[] · meta{SYM: {tags[]}}<br/>excludeFromActions: true"]
    Store["SymbolListStore<br/>watchLists$ → catalog computeds"]
    DD["List dropdowns — 'My lists' group<br/>trading/gallery · chart-view · signal-review · swing nav"]
    Apply["Existing list-membership filter<br/>(base set ∩ ETFS)"]
    Chips["SymbolListActionsComponent<br/>chip row"]

    Seed -->|"setDoc merge (re-run to maintain)"| Doc
    Doc --> Store --> DD --> Apply
    Chips -.->|"excludeFromActions suppresses the ETFS chip"| Doc
```

## User Stories

### US-1 — Filter a surface to ETFs

As a trader reviewing trading surfaces, I want an 'ETFs' option in the list dropdown, so that I can scope the surface to exchange-traded funds instead of single-name stocks.

*Acceptance criteria:*
- 'ETFs' renders under the 'My lists' group (after Monitor) on every surface consuming `filterOptionGroups` — trading/gallery, chart-view, signal-review, swing-analysis nav, scanner.
- Selecting 'ETFs' shows only members of the seeded list.
- The option is registry-driven: it appears only once the seed doc exists, the same as Monitor or a user list.

### US-2 — ETF membership coexists with triage filing

As a trader, I want an ETF to stay in its triage bucket while also belonging to the ETF list, so that filtering to ETFs never disturbs my PRIMARY/AVOID filing.

*Acceptance criteria:*
- `ETFS` is `role: 'nonexclusive'` — a symbol can be in ETFS and PRIMARY simultaneously.
- ETFS membership does not count toward 'Not triaged' (untriaged math reads exclusive keys only).
- `moveToList` among exclusive lists never strips ETFS membership.

### US-3 — No maintenance affordance

As the owner, I want no per-symbol add/remove chip for ETFS, so that ETF membership stays curated by the seed and cannot drift via incidental UI taps.

*Acceptance criteria:*
- `SymbolListActionsComponent` renders no ETFS chip on any surface (symbol rows, signal detail, symbol-nav).
- All other system chips render unchanged; ETFS still appears in filter dropdowns (suppression is not `hidden`).

### US-4 — Curated seed with per-symbol tags

As the owner, I want the list seeded with ~90 curated plain ETFs, each carrying a group tag plus specific tags, so that a future grouping/filtering UI needs no backfill.

*Acceptance criteria:*
- `symbols[]` contains the curated set; `meta` carries exactly one entry per symbol.
- Every `meta` entry has at least one group tag (`broad-market`, `sector`, `industry`, `region`, `country`, `currency`, `crypto`, `bond`, `commodity`, `real-estate`, `thematic`, `style`, `dividend`) and at least one specific tag (`technology`, `japan`, `long-treasury`, `gold`, …).
- No leveraged or inverse products — they ship as a separate list in the follow-up thread.
- Untracked symbols are permitted in the list — enrollment stays upstream with SA.

### US-5 — Dropdown grows vertically

As a trader opening the list dropdown, I want the menu to expand with its content instead of clipping at ~320px with an internal scrollbar, so that lower options — including 'ETFs' — are reachable without scrolling.

*Acceptance criteria:*
- The `rh-select-menu` panel renders all option groups without an internal scrollbar when content fits the viewport.
- Growth remains bounded by the viewport (no overflow off-screen) when content exceeds it — only then does scrolling apply.
- The change applies to every surface consuming the shared dropdown (list picker and derived picker alike).

### US-6 — Idempotent programmatic maintenance

As the owner, I want to re-run the seed script to add or update ETF entries, so that list maintenance is a one-command operation with no UI.

*Acceptance criteria:*
- Re-running the script is idempotent — same doc id, merge write, deduplicated/canonicalized symbols.
- The script's symbol array is the single editable source; updating it and re-running is the "add to it in chat" path.

## Implementation Decisions

### List registration

- New key `SYSTEM_LIST_KEYS.ETFS = 'ETFS'` and a `SYSTEM_LIST_DEFS` entry: `{ key: 'ETFS', label: 'ETFs', order: 6, role: 'nonexclusive', hidden: false, excludeFromActions: true }`.

### Schema changes

- `SymbolListDef` gains two optional fields: `excludeFromActions?: boolean` — suppresses the system-set toggle chip, independent of `hidden` (which only governs dropdown visibility); and `meta?: Record<string, { tags: string[] }>` — per-symbol tag map carried on the doc, ignored by all current readers.
- `SymbolListActionsComponent.systemActionLists` additionally filters out defs carrying `excludeFromActions`.
- The seed stamps the full canonical def metadata onto `{userId}_ETFS` so the materialized doc matches what `systemListDef` would produce.

### Seed contents

- ~90 ETFs spanning: broad-market US (SPY/IVV/VOO/RSP, QQQ/QQQM, DIA, VTI/ITOT/IWB, IWM/IJR/SCHA, IJH/MDY), style/dividend (SCHD, VYM, VIG, DGRO, VUG, MGK, VTV), the eleven SPDR sectors, industries incl. semiconductors (SMH, SOXX, **XSD**) and **metals/mining (XME, COPX, SIL, URA)**, dev/emerging regions, ~20 single countries, currencies + spot-bitcoin (IBIT, FBTC), the bond curve (SGOV → TLT, credit, muni, intl, EM), commodities, REITs, and thematics.
- Leveraged/inverse products are excluded — a separate leveraged/inverse list ships immediately after this Thread.
- Tag vocabulary: at least one group tag plus specific tags per symbol (see US-4).

### Maintenance path

- One maintainer script under `functions/scripts/` performs a direct `setDoc(..., { merge: true })` on `st-symbol-lists/{userId}_ETFS` — a deliberate prod write, consistent with the "explicit intent" carve-out for scripts (no shared write seam, no dep defaults involved). The userId resolution follows the same convention as the other seed/backfill scripts. The script's array is the single editable source — it is also the chat-maintenance path ("update the list in chat" = edit the array, re-run).

### Dropdown sizing

- `rh-select-menu`'s panel drops the fixed `max-height: 320px` in favor of content-driven height bounded by the viewport (e.g. a `vh`-based cap or the CDK overlay's own bounding) — scrolling only engages when content genuinely exceeds the viewport.

## Testing Decisions

- Good tests exercise external behavior only: the dropdown option set, chip visibility, and doc shape — not internal store plumbing.
- Unit: `symbol-list-defs` (ETFS def registered with expected metadata incl. `excludeFromActions`), `SymbolListActionsComponent.systemActionLists` (ETFS chip suppressed, other chips intact), `filterOptionGroups` (ETFS renders under 'My lists' after MONITOR, ordering preserved).
- Seed script: in-memory verify run asserting doc shape — symbols normalized/deduped, every `meta` key present in `symbols[]`, every entry carrying ≥1 group + ≥1 specific tag. Prior art: `functions/scripts/` backfill/verify conventions and `shared/st-collections.spec.ts` constant pinning.
- No backend surface changes, no new collections, no security-rule or index changes.

## Out of Scope

- Any maintenance UI for ETFS — add/remove/edit/reorder stays programmatic.
- Tag-driven sort/filter UX (sector/industry grouping, a type filter) — the `meta.tags` land now, the UI that consumes them is a follow-up thread.
- Leveraged/inverse ETFs — a separate list, the immediate next thread.
- Rename/delete affordances for the list.
- SA-side enrollment of untracked ETF symbols (a manual upstream request, not this Thread).
- Per-user divergence — one canonical seed shape; additional users' docs would be seeded identically.

## Technical Context

- The 'ETFs' option is registry-driven: it exists only after the seed doc materializes — nothing is hardcoded into the dropdown.
- Filtering applies over each surface's base set; seeded ETFs outside the tracked universe are inert until SA enrolls them.
- `meta` is schema-free extra data on the doc — declared optional on `SymbolListDef` for the writer's typecheck, consumed by no runtime reader today.

## Further Notes

### Existing pattern

- The `OPTIONS_ENABLED` pseudo-filter (`st-config/optionsEnabledSymbols`, Topic #1831) was the alternative shape considered and rejected — ETFS is a real Symbol List with togglable semantics (even though its chip is suppressed), not an attribute-derived universe filter.
- MONITOR is the nonexclusive system-list precedent ETFS follows — same role, same 'My lists' rendering, minus the chip.

### Reference source

- Registry model: `src/app/features/savant-trader/common/symbol-list-defs.ts` (`SymbolListDef`, `SYSTEM_LIST_DEFS`, `SYSTEM_LIST_KEYS`).
- Dropdown grouping: `SymbolListStore.filterOptionGroups`.
- Chip suppression point: `SymbolListActionsComponent.systemActionLists`.
