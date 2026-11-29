**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1346  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# PRD: Add to Tracked — filing an untracked symbol enrolls it in the tracked universe

## Problem Statement

The scanner surfaces discovered symbols outside the tracked universe (the "new" badge). The user triages them by filing into PRIMARY or SECONDARY — but the symbol never becomes *tracked*: no nightly bar sync, no signals, no pipeline processing. The tracked universe is owned upstream by SavantAPI (SA) and enumerated via `partnerListTrackedSymbolsV2`; ST's symbol lists are a purely local triage layer that never touches enrollment. There is currently no user-initiated path from "interesting scanner hit" to "tracked symbol" — the chart-view "Add to tracked" button is a stub, and every symbol that enters the pipeline today does so via SA-side onboarding only. Meanwhile the user has to wait indefinitely for SA to discover and onboard the same symbol, or track it manually elsewhere.

## Solution

**Filing into an interest list is the promote gesture.** When the user files an untracked symbol into PRIMARY or SECONDARY — from the scanner row menu or the chart-view filing chips — a single action both records the list membership and enrolls the symbol in the SA tracked universe. SA onboards it through the normal path (backfill → `partner-symbol-added` publish), and ST's existing consumer pipeline handles everything downstream. The symbol stays in the list the user chose; no second gesture, no separate "track" button.

Two list axes stay cleanly separated: **lists** are the user's triage (local, reversible, free), **tracking** is the pipeline's universe (SA-owned, enrollment is a durable upstream commitment). The feature is a one-way door — filing to PRIMARY/SECONDARY from untracked = "I want this in the pipeline."

## System Context

```mermaid
flowchart LR
    subgraph UI["User surfaces"]
        SCAN["Scanner row list menu"]
        CV["Chart-view filing chips<br/>(unhidden for untracked)"]
        OTHER["Other chip surfaces<br/>(signal-review, signal-detail — tracked only)"]
    end

    SCAN & CV & OTHER -->|toggleSymbolInList| SLS["SymbolListStore"]
    SLS -->|"moveToList (all lists)"| LISTS[("st-symbol-lists docs")]
    SLS -->|"sidecar: untracked && target ∈ {PRIMARY, SECONDARY}"| CALL["promoteToTracked callable"]
    CALL -->|"partnerAddTrackedSymbol (new)"| SA["SavantAPI"]
    SA -->|"backfill D/W/M, then publish"| PS[("partner-symbol-added<br/>(source: 'manual-add')")]
    PS --> CONS["processSymbolAdded<br/>(existing consumer)"]
    CONS --> SD["symbol-data backfill"]
    CONS --> EN["st-symbols upgrade<br/>enabled:true (pending doc written at call time)"]
    CONS --> OV["symbol overview"]
    CONS --> RUN["single-symbol ST run"]
    SA --> UNIV["partnerListTrackedSymbolsV2"]
    UNIV --> BADGE["tracked badge / sync universe"]
```

## User Stories

### US-1 — File-and-track from the scanner

As a trader triaging scanner results, I want filing a "new" symbol into PRIMARY or SECONDARY to enroll it in the tracked universe, so that it picks up nightly sync and signal processing without any extra step.

*Acceptance criteria:*
- Assigning an untracked symbol to PRIMARY or SECONDARY from the scanner row menu triggers exactly one enrollment call.
- The symbol's list membership is written exactly as for a tracked symbol — same moveToList semantics.
- The symbol stays filed in the chosen list; enrollment never moves or re-files it.

### US-2 — File-and-track from chart view

As a trader who clicked through a scanner hit to chart view, I want the filing chips available on untracked symbols so I can file-and-track from chart view without returning to the scanner.

*Acceptance criteria:*
- The `app-symbol-list-actions` chips render for untracked symbols on chart view (previously hidden behind the tracked gate).
- Filing an untracked symbol to PRIMARY/SECONDARY from chart view triggers enrollment identically to the scanner path.
- The dead "Add to tracked" stub button and its "coming soon" snackbar are removed — the chips are the gesture.

### US-3 — No enrollment on non-interest lists

As a trader, I want suppression and neutral filings to never enroll a symbol, so that permanent pipeline spend only follows genuine interest.

*Acceptance criteria:*
- Filing to NEUTRAL, AVOID, HIDE, NEW, MONITOR, or any non-exclusive/user list triggers no enrollment call.
- Toggling a symbol *out* of PRIMARY/SECONDARY (un-assign) triggers no enrollment and does not untrack a previously enrolled symbol.

### US-4 — No duplicate enrollment for tracked symbols

As a trader, I want filing an already-tracked symbol to behave exactly as today (list write only), so that no redundant calls hit the SA endpoint.

*Acceptance criteria:*
- If the symbol is already in the tracked universe (per the session's trackedSymbols set), no enrollment call fires.
- A symbol with an in-flight enrollment (`pending`) does not re-call on repeated filings during the same session or a later session.

### US-5 — Pending state is durable and quiet

As a trader, I want enrollment to proceed silently in the background while I keep triaging, with a durable record of the request, so nothing is lost if I navigate away or the session ends.

*Acceptance criteria:*
- On enrollment, a `st-symbols/{SYM}` record exists with `enabled:false`, `source:'manual-add'`, and a `promotion.status:'pending'` marker with `requestedAt`.
- When `partner-symbol-added` lands, the same record is upgraded to `enabled:true` (existing consumer merge).
- No blocking UI, no success snackbars — the list chip is the visual feedback; a failure produces a snackbar.
- Within the session, pending symbols are marked so the UI can show a "tracking" affordance and skip repeat calls.

### US-6 — Rejections are surfaced

As a trader, I want to know if SA refuses to track a symbol (delisted, non-equity, unsupported), so I don't assume it's in the pipeline when it isn't.

*Acceptance criteria:*
- A synchronous reject from the enrollment call marks the pending record `promotion.status:'rejected'` and surfaces a snackbar with the reason when available.
- A rejected symbol can be re-attempted by a subsequent PRIMARY/SECONDARY filing (a `rejected` status does not dedupe).

### US-7 — Manually promoted symbols skip the NEW inbox

As a trader, I want a symbol I promoted while filed in PRIMARY/SECONDARY to stay only in my chosen list, so the SA-side publish doesn't clobber my triage with a NEW membership.

*Acceptance criteria:*
- The `partner-symbol-added` consumer skips the NEW-inbox landing when the publish's `source` indicates a manual/ST-initiated add.
- SA-initiated onboarding continues to land in NEW exactly as today.

### US-8 — Promoted-then-unfiled symbols stay consistent with convention

As a trader, if I promote a symbol and later remove all its exclusive-list memberships, I want it swept to NEW on the next sweep like any other tracked-but-untriaged symbol.

*Acceptance criteria:*
- No special handling is needed — the existing `sweep-unlisted-to-new` job treats a manually promoted symbol identically to any tracked symbol.

### US-9 — Pipeline completes end-to-end for promoted symbols

As a trader, I want a promoted symbol to receive the same treatment as an SA-onboarded symbol — bar backfill, enablement, overview, and a first ST run — so it behaves indistinguishably once enrolled.

*Acceptance criteria:*
- `processSymbolAdded` performs its full existing sequence for `source:'manual-add'` publishes, minus the NEW-landing gate.
- The symbol appears in `partnerListTrackedSymbolsV2` after SA's documented window and shows the `tracked` badge on the next universe refresh.

## Implementation Decisions

### Enrollment trigger — one seam in `SymbolListStore`

- The enrollment call is a **sidecar inside `SymbolListStore.toggleSymbolInList`**, gated on `target ∈ {PRIMARY, SECONDARY} && !trackedSymbols.includes(symbol) && no pending enrollment`. One seam covers every surface (scanner menu, chart-view chips, and any future surface) — this is ADR-011's deferred "list + track" upgrade: a store-method change, not a UI redesign.
- The enrollment fires **after the membership write succeeds**; the list write path is unchanged. A failed filing does not enroll.
- Firing an enrollment never blocks the list write or the UI — it's async fire-and-record.

### ST callable → SA endpoint

- A new ST callable `promoteToTracked` wraps the SA endpoint. ST writes the pending `st-symbols` doc at call time and returns the SA accept/reject synchronously to the caller when the endpoint is synchronous.
- The SA endpoint contract (path, auth via the existing OIDC service-account proxy pattern, schema, semantics) is specified in `docs/dev-notes/SA-REQUEST-add-to-tracked-endpoint.md`. **Implementation is gated on SA delivering that endpoint** — the callable and transport details finalize when SA confirms.

### Pending record in `st-symbols`

- At enrollment: `st-symbols/{SYM}` = `{ enabled:false, source:'manual-add', promotion:{ requestedAt, status:'pending' } }` (create-if-absent; if a pending doc exists, the call is deduped; if `rejected`, a new attempt may proceed).
- On `partner-symbol-added`: the existing consumer merges `{ enabled:true, source }` — upgrading the pending doc in place. `createdAt`/markers survive the merge.
- Session-local `Set<string>` of pending symbols in `SymbolListStore` powers the "tracking" affordance and same-session dedup without a new Firestore read path.

### Consumer change — NEW-landing gate

- `processSymbolAdded` skips `addSymbolToDefaultList` for a manually promoted symbol (the symbol is already filed where the user put it; writing NEW would create a dual exclusive-list membership).
- **Amendment (1779 review, 2026-11-28):** the gate keys on the `st-symbols` doc's **`promotion` marker presence**, not the publish `source` — `normalizeSource` maps missing/unknown sources to `MANUAL_ADD`, so source alone cannot distinguish SA-initiated adds. The upgrade merge stamps `promotion.status:'enrolled'`; `addSymbolToDefaultList` also self-gates on the marker (write-leg invariant covering the promote-publish race + non-consumer callers).
- All other consumer steps (symbol-data backfill, st-symbols enable, overview, single-symbol run) run unchanged for manual adds.

### Chart-view surface

- Flip the `isTrackedSymbol` gate that hides `app-symbol-list-actions` for untracked symbols so chips render regardless of tracking state (a zero-membership untracked symbol simply has no active chips).
- Remove the "Add to tracked" stub button and its snackbar handler — chips subsume it.

### Source attribution

- `StSymbolSource.MANUAL_ADD` (`'manual-add'`) — the enum slot already exists — flows ST callable → SA endpoint request → `partner-symbol-added` publish → `st-symbols.source`. SA carrying `source` through the publish is a contract requirement (see the SA feature-request doc).

## Testing Decisions

### Store seam — `SymbolListStore`

- Spec the sidecar gate as pure observable behavior on `toggleSymbolInList`: enrollment fires only for PRIMARY/SECONDARY targets on untracked symbols; never for NEUTRAL/AVOID/HIDE/NEW/MONITOR/user lists; never for already-tracked or pending symbols; fires only after the membership write resolves. Prior art: `symbol-list.store.spec.ts` (existing moveToList toggle specs, serialized-write specs) and `symbol-nav.feature.spec.ts`.

### Pending record + dedup

- Pending doc shape asserted at the service boundary (`st-symbols` write payload); `rejected` → retry allowed, `pending` → deduped. Prior art: `symbol-list.service.spec.ts` (moveToList merge specs).

### Consumer gate — `processSymbolAdded`

- Spec that `source:'manual-add'` publishes skip the NEW-list write while still performing enable/backfill/overview/run; `partner-add` source behavior unchanged. Prior art: the existing symbol-added consumer specs under `functions/`.

### Chart-view gate

- Update the existing spec asserting "untracked symbols show no filing chips" to the inverted behavior; stub-button removal cleans its spec. Prior art: `chart-view.component.spec.ts`.

### What makes a good test here

- Test the gate at the store seam (external behavior: "does an enrollment call fire?"), not inside moveToList. Test the consumer branch at the publish boundary (`source` value → NEW write skipped/present). Don't spec SA's transport — it's mocked at the callable seam and contract-verified against the SA doc when it exists.

## Out of Scope

- **Undo / demote** — removing a symbol from the tracked universe requires a second SA endpoint; deferred (flagged as a future ask in the SA feature-request doc). Unfiling a promoted symbol changes lists only, never tracking.
- **Bulk promote** — no multi-select enrollment; per-symbol user gestures only.
- **Enrollment from other lists** — NEUTRAL, AVOID, HIDE, NEW, MONITOR, and user lists never enroll.
- **Tracked-badge immediacy** — the badge derives from `partnerListTrackedSymbolsV2` (session fetch + server-side TTL cache); no effort is spent making it flip mid-session beyond the session-local "tracking" affordance.
- **ST-side-only interim enrollment** — writing st-symbols + running the consumer steps without SA enrollment was explicitly rejected: it produces a "tracked" symbol outside the real universe that silently decays.
- **SA-side onboarding changes** — backfill depth, publish timing, and reject taxonomy are SA's; ST consumes the existing publish shape.

## Technical Context

- **End-to-end latency:** SA add→`partner-symbol-added` publish is expected ~1–2 minutes (to be confirmed by SA). ST's downstream steps (symbol-data backfill, overview, first run) complete shortly after the publish; chart data and signals are not instant — the user keeps triaging and the symbol is ready by the time they look.
- **Badge freshness:** the tracked badge comes from the cached universe (once per session fetch + up to ~600s server-side TTL). A newly promoted symbol shows "tracking" in-session via the pending marker and flips to `tracked` on the next universe load.
- **Universe is the enrollment point:** nightly SDS enumerates `partnerListTrackedSymbolsV2`; a symbol not enrolled there gets no sync regardless of ST-side state — which is why this feature goes through SA rather than a local shortcut.

## Further Notes

### References

- SA feature-request doc: `docs/dev-notes/SA-REQUEST-add-to-tracked-endpoint.md` — contract spec sent to SA; ST implementation finalizes when SA confirms.
- ADR-011 (`docs/adr/ADR-011_scanner-row-actions-untracked-bars.md`) — deferred "list + track" as a store-method upgrade; this PRD is that upgrade.
- `StSymbolSource.MANUAL_ADD` — enum slot pre-exists in `functions/src/common/st-collections.ts`.
- Existing consumer: `functions/src/symbol-data-sync/symbol-data-symbol-added.ts` (`processSymbolAdded`).

### Terminology

- **Promote / enroll** — the act of moving a symbol into the SA tracked universe (this feature).
- **Pending** — enrollment requested, publish not yet received (`promotion.status:'pending'`).
- **Interest lists** — PRIMARY and SECONDARY: the only exclusive lists that trigger enrollment.
