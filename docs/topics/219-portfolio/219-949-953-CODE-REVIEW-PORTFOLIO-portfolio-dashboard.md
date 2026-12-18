**Topic:** Portfolio Dashboard  
**Topic Slug:** portfolio-dashboard  
**Thread:** Extend Gallery UI to Portfolio Page  
**Thread Slug:** portfolio-gallery-view  
**Issue:** #949  
**Thread Parent:** #926  
**Topic Parent:** #219  
**Task:** #953  
**Domain:** PORTFOLIO  
**Type:** CODE REVIEW  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-18  

# Code Review — position card actions + open-orders popup (#953)

Three-axis gate review (Standards / Spec / Thermo-nuclear, run as
parallel sub-agents) of task #953's change set: Close + Stop dialog
wiring on the v1 data contracts (`DsDialogService`), the read-only
Orders hover/focus popup with stop/limit classification, the four
facade action seams, and dialog-close → refresh/reconcile. Reviewed
against IMPL §7 and the TEST doc's task-4 section.

All findings marked **fixed** were remediated in this session and
re-verified before the verdict; severities are as filed by the
reviewing axes.

## Pass record

- `First pass complete — Standards: 5 minor / 3 nit; Spec: all §7 criteria met, 1 doc-staleness item; Thermo: 1 major / 4 minor / 6 nit — findings consolidated, in-gate remediation started`
- `Second pass complete — every finding re-checked against the post-fix diff; no new findings, no uncovered surface`
- `Convergence: PASS — two passes converged; remaining items are deferred minors, not blockers`

## Standards

### Fixed in-gate

- **minor → fixed — `peakContext` was a verbatim copy of v1's private**
  (`portfolio-dashboard.component.ts:190`). Extracted
  `peakContextFor(section, symbol)` into `utils/position-peak.util.ts`;
  both the v1 table and the gallery facade delegate to it — same
  "share the predicate, don't copy it" discipline as
  `isStopLossProtecting`.
- **minor → fixed — `orderLineLabel` dropped the limit leg on
  protective stop-limits** (`position-cards.util.ts`). A protective
  `stop_limit` (or `limit`-typed + `stopPrice`) now renders
  `STOP LIMIT @ $trigger / $limit · qty`; the stop-limit wire shape
  keys on the same rule `isUpdatableStopOrder` applies, so a stray
  `price` on a `stop_market` row is not misread as a limit leg.
  Two new spec cases pin both protective forms.
- **minor → fixed — popup trigger had half-implemented disclosure
  semantics** (`position-card.component.html`): `aria-expanded` is now
  linked via `aria-controls` to a per-card popup `id`, the panel is
  `role="group"` + `aria-label="Open orders"`, and Escape dismisses.
- **minor → fixed — `peakContext` read the agentic-gated `account()`
  while the sibling seams read raw `selectedAccount()`** — now reads
  `selectedAccount()` inside the shared util, matching v1 verbatim.

### Accepted / deferred

- **minor — Orders button disabled during refresh but the popup still
  opens on hover** — deliberate; the panel is read-only information,
  not an action. Documented in the template comment.
- **nit — `orderLabel(o, { stop: true })` allocates per row per CD
  pass** — trivial at this scale.
- **nit — gallery's `openThenRefresh` drops v1's `config` passthrough**
  — no caller needs it today.
- **nit — `withPnl`-style position fixtures are triplicated across
  feature specs** — pre-existing pattern, not introduced here.

## Spec

**All IMPL §7 acceptance criteria met** (criterion-by-criterion
verified against the diff and the v1 contracts):

- Close → `ClosePositionDialogComponent` on `{position, currentPrice,
  accountNumber}`, `close(true)` → `refresh()` — exact v1 parity.
- Stop → `updatableStops` candidates when protected, add-mode
  fallback (sanctioned by §7's own "where the candidate logic
  identifies one" wording); `peak`/`peaksPending` carried on the real
  `StopLossDialogData` contract; `close(true)` → orders-scope
  `reconcileOrders` (#1397).
- Add/Detail — rendered, disabled, tooltip, no dead emitters.
- Orders popup — hover AND focus, non-modal, read-only, symbol-scoped,
  classified by the badge's own `isStopLossProtecting` predicate,
  `STOP @ price · qty` / `TYPE SIDE qty @ price` rows, empty state.
- No-ops when position vanished; `actionsDisabled` bound in both flat
  and grouped paths (`cardAction` forwarded through the group —
  closes the #951 review note).

All task-4 test-plan items are covered (hover/focus parity,
classification, contracts, afterClosed routing, edge cases), and the
specs go beyond the plan on add-fallback and stale-card no-op.

### Fixed in-gate

- **Doc staleness — IMPL §7 and the TEST doc said `MatDialog`** and
  "on close → `refresh()`" for the Stop dialog; the codebase
  de-materified to `DsDialogService` and the real Stop contract is
  orders-scope reconcile. Added an as-built annotation to IMPL §7.

### Notes for QA

- A card protected by a *non-updatable* stop (e.g. stop-limit) shows
  the "Update Stop" label but opens the dialog in **add** mode per the
  §7 fallback — spec-conformant, worth an eyeball.

## Thermo-nuclear

### Fixed in-gate

- **major → remediated — `openThenRefresh`/`peakContext` were
  drift-by-copy re-implementations of v1 privates.** `peakContext` is
  now a shared util (both sites delegate). `openThenRefresh` stays a
  deliberate fork under the thread's "fork the presentational shell,
  share the stores" design rule — the gallery's copy lacks v1's
  `config` passthrough because nothing needs it — and both files now
  carry cross-reference comments so the contract can't silently drift.
- **minor → fixed — 6px dead zone made the popup un-hoverable** — a
  transparent `::after` hit-bridge now spans the anchor↔popup gap.
- **minor → fixed — `updatableStops` was a `computed` wrapping a
  `computed`** — the facade now re-exposes the store's signal
  directly.
- **minor → fixed — ARIA hybrid** (see Standards).
- **nit → fixed — no Escape dismissal** — `keydown.escape` on the
  anchor.
- **nit → fixed — `limit`+`stopPrice` rows under-read the type** —
  folded into the `stopLimit` wire-shape rule (see Standards).

### Deferred (recorded, not blocking)

- **minor — popup can clip at the scroll viewport's top edge** — the
  panel always opens upward with no flip; recoverable by scrolling.
  Fixing this properly wants CDK `ConnectedPositionStrategy` — out of
  weight for a read-only panel. If the hover-panel pattern spreads,
  promote it to a shared directive/overlay first.
- **nit — no DOM-click spec on `.action-stop` in the view spec** (the
  emit path is covered; a click test would additionally pin the
  template binding).
- **nit — no spec for popup behavior while `actionsDisabled`** —
  deliberate behavior, documented.

### Positive notes

- Passing `{stop}` from `classifyCardOrders` rather than re-deriving
  the predicate is the right shape — badge and row can never disagree.
- `equityPositionFor`/`peakContext` returning event-time snapshots
  (not signals) is the correct granularity for dialog data.
- The stale-card guard + spec is the edge case most implementations
  miss.
- `afterClosed` self-completes — no subscription leak;
  `reconcileOrders`/`refresh` rejections are swallowed correctly.
- Fixtures use real types — no `as never`/`as any`.

## Test results

- Portfolio-gallery suites: **9/9 files, 180 tests green** (includes
  5 new review-added cases).
- Full `portfolio-dashboard` feature: **37/37 suites, 763 tests
  green** — covers the v1 component touched by the `peakContextFor`
  extraction.
- Full repo suite run at review open: **363/363 suites, 24,465 tests
  green**; `tsc --noEmit` clean on all touched paths (pre-existing
  foreign errors elsewhere: `scripts/bulk-swing-sweep.ts`,
  `portfolio-dashboard.store.spec.ts` — outside this diff).

## Verdict

**PASS.** No critical or major findings remain open — the single major
(drift-by-copy) was remediated in-gate by extracting `peakContextFor`
and documenting the intentional `openThenRefresh` fork; all minor/nit
items are either fixed or recorded as deferred above.
