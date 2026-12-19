**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1959  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Domain:** SYMBOL-FILTERS  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# PRD: Zone-Window Dropdown

## Problem Statement

The zone-window pseudo-filters (`zw:w-long` / `zw:w-short` — "Long window
open" / "Short window open") currently live inside the shared list
dropdown as the `Zone window (W)` group, alongside Triage, Universe, My
lists, and Scan. Picking one *replaces* the list selection — so the user
can see "who is in a long weekly zone window" OR "who is in PRIMARY", but
never "PRIMARY members who are in a long window". The user wants to apply
long/short zone filtering **on top of every list**: the window state
narrows the list rather than substituting for it.

The user is also planning more "zone-window-like" pseudo-filters (other
window families, IV-rank-style attribute filters). These need a permanent
home of their own — a second dropdown dedicated to attribute-derived
filters — so each new family is a data row, not another group crammed
into the list picker.

## Solution

A **second dropdown** sits beside the existing list filter on every
surface that shows it. It is single-select across the whole "derived
filters" family: grouped options (today `Zone window (W)` → Long window
open / Short window open; future families append their own group) plus a
neutral "none" option.

The two picks compose by **intersection**: the list dropdown decides the
pool (PRIMARY, a named list, Not triaged, Options enabled, …); the
derived dropdown keeps only the members of that pool that also satisfy
the selected pseudo-filter. `PRIMARY ∩ long-W` = PRIMARY members in a
long weekly zone window. Empty intersection = empty surface — no
fallback, no error.

Behavior:

- `zw:*` options **move out** of the list picker's `Zone window (W)`
  group into the new dropdown. The rest of the list picker is unchanged —
  including `Universe` → Options enabled, which stays put (decided: it is
  a committed list-picker pseudo-filter, not part of this family).
- **Single-select**: exactly one derived filter (or none) active per
  surface. Multi-select/compound intersections are deliberately deferred.
- The selection is **session-scoped** — nothing persists it (nothing
  persists the list pick today either; app-wide persistence is the
  planned Topic #1983 audit, deliberately out of this thread).

## System Context

```mermaid
flowchart LR
    subgraph Pickers["Header pickers (all 4 surfaces)"]
        L["List dropdown<br/>Triage / Universe / My lists / Scan"]
        D["Derived dropdown<br/>Zone window (W) + future families"]
    end
    L --> POOL["Pool = list pick"]
    D --> DER["Derived set = pseudo-filter pick"]
    POOL --> OUT["Pool ∩ Derived<br/>(no derived = pool)"]
    DER --> OUT
    OUT --> SURFACES["chart-view · signal-review<br/>gallery · portfolio-v2"]
```

## User Stories

### US-1 — Intersected browsing

As a trader, I want to pick `PRIMARY` in the list dropdown and
`Long window open` in the derived dropdown, so that I see only PRIMARY
members currently in a long weekly zone window.

*Acceptance criteria:*
- On all four surfaces (chart-view symbol nav, signal-review queue,
  gallery cards, portfolio-v2 cards), the rendered set equals
  `list ∩ derived` — verified against real membership on at least one
  real list + real window state.
- `Not triaged ∩ long-W`, `Options enabled ∩ long-W`, and a named list
  `∩ short-W` produce the expected narrowed sets.
- Empty intersection renders an empty surface — no fallback to the full
  pool, no error/snackbar.

### US-2 — Independent dropdowns

As a trader, I want the two dropdowns to work independently, so that I
can still use either one alone.

*Acceptance criteria:*
- Derived on "none" = today's behavior exactly (pool only).
- Picking a derived filter never mutates the list pick, and vice versa.
- The list dropdown no longer shows the `Zone window (W)` group; the
  derived dropdown shows `Long window open` / `Short window open` under
  that group label plus the neutral option.

### US-3 — Independent state, no persistence (v1)

As a trader, I want each surface's derived pick to live on that surface,
so that switching surfaces doesn't smuggle state and the feature stays
honest about its scope.

*Acceptance criteria:*
- The derived pick is per-surface signal state; reload resets to none
  (same as the list pick today).
- Selecting a derived filter on one surface does not leak to the others.

### US-4 — Family-ready structure

As the maintainer, I want each future "zone-window-like" filter family to
be a data row in one registry, so that adding it requires no picker or
per-surface code.

*Acceptance criteria:*
- The derived dropdown renders its options from a single derived-filter
  registry in the shared store; the zw members already derivable from
  `symbolLists` keep working there.
- New families appear as new labeled groups without touching the four
  headers' structure.

## Implementation Decisions

### Vocabulary + store

- A neutral sentinel for the derived slot (no derived filter = none,
  renders the full pool).
- `symbol-list.store`: the `Zone window (W)` group spread moves out of
  `filterOptionGroups`; a new `derivedFilterOptionGroups` computed emits
  the zw groups (and future families) for the second dropdown. `symbolLists`
  keeps deriving `zw:*` membership — the apply paths resolve derived keys
  against the same registry.

### Apply paths — `list ∩ derived` on all four surfaces

- `shouldShowInListFilter` + the group builders + card contexts gain an
  optional `derivedSymbols?: ReadonlySet<string>` parameter; `undefined`
  = no narrowing (no signature break).
- `group.store` gains `activeDerivedFilter` and threads the set into the
  filtered-candidates/group builders — the signal-review queue follows
  the narrowed set.
- `gallery.facade` / `portfolio-gallery.facade` thread the same set into
  card contexts.
- `chart-view-viewport.service` gains an `activeDerived` signal;
  `viewportSymbols` post-filters the resolved source set. `willLeaveActiveList`
  needs no new branch (zw membership is toggle-invariant — same proof as
  OPTIONS_ENABLED).
- `symbol-nav.feature` intersects its resolved set.

### Headers + pages

- Each of the four headers gains a `derivedGroups` input + `derivedChange`
  output + a second `rh-select-menu` rendered beside the list picker
  (label TBD, e.g. "Window"); pages bind to the new per-surface state.

### Persistence

- None in this thread — session-scoped per-surface signals only.
  `isLiveListFilter` needs NO change for this feature (it is a catalog
  liveness check, not a persistence mechanism).

## Testing Decisions

### Specs per seam

- Store spec: `derivedFilterOptionGroups` shape; `filterOptionGroups` no
  longer contains zw groups.
- Apply-path specs beside the existing NO_MEMBERSHIP / OPTIONS_ENABLED
  rows in each spec twin: `list ∩ derived` including both exclusion
  directions, empty-intersection → empty, `undefined` derived → pool.
- Header specs: second menu renders, `derivedChange` emits.
- Viewport spec: derived post-filter on each source type; NO_MEMBERSHIP
  ∩ zw row.

### Live UAT

- One real surface pass: PRIMARY ∩ long-W on chart-view nav + gallery
  cards on a day with real open windows; reload restore check.

## Out of Scope

- **Persistence of either pick** — app-wide settings persistence is
  Topic #1983 (planned audit + unified implementation). This thread is
  session-scoped.
- **Scan sources** (chart-view): derived filter does not narrow scan
  picks this round — noted for a follow-up.
- **Multi-select / compound derived filters** (e.g. long-W ∩ short-W,
  or two families at once): deferred — v1 is single-select + none.
- **Universe / Options enabled** moving into the derived dropdown: it
  stays in the list picker by decision.
- Monthly/other zone-window families themselves: the dropdown is their
  home; emitting new families is separate work.
- **Mobile layout** of the dual-dropdown header: desktop-first, same as
  the current header.

## Technical Context

- `zw:*` membership derives from `st-symbols` profile fields
  (`weeklyZoneWindow` / `monthlyZoneWindow`) written by the nightly
  worker — window state is as fresh as the last SDS run, not realtime.
- Nothing persists the list pick today (`isLiveListFilter` is a catalog
  liveness check, not persistence) — the derived pick matches: reload
  resets both. Persistence, when it comes, lands via Topic #1983.

## Further Notes

### Existing seams

- `filterOptionGroups` emission order today: Triage → Universe → My
  lists → Zone window (W) → Scan.
- `ZONE_WINDOW_FILTERS` spec array + `groupLabel` + `isZoneWindowFilter`/
  `zoneWindowFilterSpec` helpers already exist — the derived registry
  builds on them.
- `isLiveListFilter` is a catalog-liveness check (does the picked key
  still exist) — no persistence plumbing exists to extend.

### Ship hazard

- Chart-view files (`chart-view.component.{ts,html,spec.ts}`) carry
  interleaved foreign hunks from parallel work — hunk-level staging is
  required at ship time on those paths.
