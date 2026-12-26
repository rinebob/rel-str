**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2092  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Task:** #2094  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-25  
**Last Updated:** 2026-12-25  

# Code Review — #2094 FE: Selection UI (card checkbox + header panel + page wiring)

## Scope

T2 of the `select-and-compare` thread — the UI surface over T1's engine (#2093, shipped). Reviewed diff scoped to selection-related hunks in 10 files; foreign uncommitted work in the same files (#1992 Window/derived dropdown in header + page; #2082 paper-wrap/hasMintable in card) was explicitly excluded from all three axes.

## Axes summary

- **Standards — PASS, no violations.** Signal inputs/outputs, OnPush, `booleanAttribute`, `ReadonlySet` input conventions (mirrors `busyKeys`/`mintedKeys`), `import type` for `SelectionMode`, shared pill SCSS (no duplication), all `--mat-sys`/`--ds` tokens, `data-testid`/`aria-label`/`role="group"` conventions honored, specs use `componentRef.setInput` + real DOM assertions. 4 nits.
- **Spec — faithful.** Every IMPL §§3–6 criterion MET (checkbox before `.side-badge`, union member, `selectedKeys`, panel buttons/disabled/active rules, page bindings + `'select'` case, empty-state branch order and copy). Every T2 test target covered; PRD US-1–US-4, US-7 UI surfaces satisfied; US-5/US-6 engine-level (T1). No scope creep.
- **Thermo-nuclear — no critical/major.** `[checked]`+`(change)` uncontrolled pattern verified sound (single emit, no DOM/signal drift path); `selectedKeys().has()` per-card is the established computed-memoized convention; predicate-inside-`_visibleCards` confirmed the right judo; accessibility adequate. 3 minors + 2 nits — minors remediated in-gate.

## Findings by severity

### Remediated in-gate (minor)

- **`toggleCardSelected` could strand a disabled-but-active "Selected (0)" pill** (`gallery-ui.store.ts:120`) — unchecking the last card in 'selected' mode left an empty grid whose copy told the user to "check cards" while none rendered. Fix: emptying the set while in 'selected' mode snaps `selectionMode` to `'all'` — the same invariant `clearSelection` already enforces. This also closes the wrong-message window where `selectionEmpty` could outrank `dataPending` in the empty-state chain (the empty-set-in-selected-mode state is no longer reachable via UI). Store spec added; one T1 facade spec's end-state updated to the new semantics (actioned card repopulates on last uncheck).
- **`selectedAllHidden` copy blamed filters alone** (`gallery-view.component.html`) — dead keys (checked symbols with no card in this run) fire the same state. Copy now reads "Selected cards are hidden by the current filters or aren't in this run." — satisfying the facade comment's own warning.
- **Actioned-section checkbox unspec'd** (Spec LOW) — added page spec asserting checked binding + emit inside `data-testid="gallery-actioned"`.
- **Flat-grid `[selected]` binding unspec'd** (Thermo nit) — folded a `cb.checked` assertion into the flat-grid select spec.
- **Stale `#758` docblock** (Standards nit) — header docblock still promised "Bulk-selection actions land here in #758"; updated to describe the landed selection panel.

### Accepted nits (no action)

- Page spec now ~648 lines (accumulating spec; uniform growth).
- `SelectionMode` union hand-redeclared in the page spec's mock type (harmless; consistent with the file's inline emit-typing style).
- `.active` + `:disabled` coexisting on `Selected (0)` — unreachable after the snap-to-all fix.

### Out of scope

- `selectionEmpty`-before-`dataPending` precedence: kept per IMPL ordering; the only UI-reachable wrong-message window was the uncheck-last case, now closed by snap-to-all. `selectionEmpty` remains reachable via `setSelectionMode('selected')` on an empty set (defensive branch).
- Portfolio-gallery parity: selection is gallery-only by design (PRD scope).

## Test results

- Touched suites: `gallery-ui.store`, `gallery.facade`, `gallery-card`, `gallery-group`, `gallery-header`, `gallery-view` — all green post-remediation (incl. 8 new T2 specs: 2 card, 1 group, 4 header, 6 page, +1 store snap spec).
- Full suite: 376/376 suites, 25,310 tests green (post-remediation run).
- `tsc -p tsconfig.app.json --noEmit`: clean.

## Passes

```text
First pass complete — 3 axes: Standards clean (4 nits); Spec faithful (all T2 criteria MET, 1 LOW coverage note); Thermo no blockers (3 minors + 2 nits)
Second pass complete — all findings captured; foreign hunks confirmed excluded; union's single switch site handles 'select'; remediation re-verified against diff — no gaps
Convergence: PASS — no critical/major findings; in-gate remediation green
```

## Verdict

**PASS** — all three axes clean of critical/major findings; in-gate remediations verified.
