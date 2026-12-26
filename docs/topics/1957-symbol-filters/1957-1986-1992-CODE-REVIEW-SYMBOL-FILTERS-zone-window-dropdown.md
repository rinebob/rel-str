**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1986  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1992  
**Domain:** SYMBOL-FILTERS  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# Code Review — #1992: FE: four headers second dropdown + page bindings

## Scope reviewed

The user-facing Window dropdown lands on all five surfaces, each bound to
the apply seam its earlier task built:

- **Four headers** — `chart-view-toolbar`, `signal-review-header`,
  `gallery-header`, `portfolio-gallery-header` each gain a uniform seam:
  `derivedGroups` input, `derivedFilter` input (default `DERIVED_ANY`),
  `derivedChange` output, and a second `rh-select-menu` labeled **Window**
  carrying `DERIVED_FILTER_SENTINEL_OPTIONS` ('Any window' neutral) +
  the group options.
- **Page bindings** — chart-view →
  `viewportService.setActiveDerivedFilter` (groups via
  `viewportService.derivedFilterOptionGroups`); the other three pages →
  `facade.setActiveDerivedFilter` / `facade.derivedFilterOptionGroups`
  (seams built in #1989/#1990).
- **symbol-nav** — second native `<select>` (`data-testid="nav-derived-filter"`)
  bound directly to `lists.derivedFilterOptionGroups()` +
  `store.navDerivedFilter()` → `setNavDerivedFilter` (the #1991 seam,
  now wired). Component injects stores; no page wiring.
- **Specs** — rows added to the two existing header twins; two new spec
  twins (`signal-review-header`, `portfolio-gallery-header`) following
  the `overrideComponent` stub convention; one nav-select row added at
  review; page-spec mocks extended with the three new facade/store
  members.

**Shared-tree caveat:** `chart-view.component.ts` and
`chart-view.component.spec.ts` carry foreign hunks (MM in `git status` —
`OPTIONS_ENABLED`-era work from other sessions). Only the
`DerivedListFilter` import + `derivedFilterOptionGroups` mock field in
the spec are this task's; `chart-view.component.ts` is entirely foreign.
Ship must hunk-split stage — same temp-index technique as #1991.

## Pass sequence

```text
First pass complete — Standards: 1 MAJOR (MockToolbarComponent missing
  the 3 new bound members — suite passed via JIT binding tolerance,
  real contract gap), 4 minors (`as unknown as` cast in menuByLabel,
  'DERIVED_ANY' string literals ×3, dead derivedFilterOptionGroups
  passthrough bypassed, nav select duplication), nits; Spec: PASS —
  all 3 ACs met; Thermo: 0 majors, 3 minors (pick-persistence NOT
  uniform — session claim corrected, nav [attr.selected] latent
  desync + missing-key display lie, zero nav-select binding coverage)
Second pass complete — in-gate remediation applied: MockToolbarComponent
  +3 members, menuByLabel generic (cast gone), derivedGroups routed
  through viewportService passthrough, DERIVED_ANY constant in 3 page
  mocks, nav-select spec row added at binding layer, session-file
  persistence claim corrected; re-ran all touched suites 197/197 green
Convergence: PASS — major resolved, remaining items are accepted minors
  with owners or documented divergences
```

## Standards axis

Verdict: clean post-remediation. The four-header seam is genuinely
uniform — identical input/output names, same sentinel import, same menu
placement after the List menu. Shared contracts imported from single
owners (`DerivedListFilter`, `DERIVED_ANY`,
`DERIVED_FILTER_SENTINEL_OPTIONS`, `RhSelectOptionGroup`). Spec twins
follow the established per-surface convention (real-menu for
chart-view-toolbar, decorated stubs elsewhere). Page specs' facade mocks
now match the real facade contract.

| Severity | Finding | Disposition |
|---|---|---|
| **major** | `MockToolbarComponent` in `chart-view.component.spec.ts` didn't declare `derivedGroups`/`derivedFilter`/`derivedChange` — page binds all three; suite passed only because JIT tolerates undeclared bindings | **Fixed in-gate** — mock declares all three. |
| minor | `menuByLabel` helper used `as unknown as` to read menu options | **Fixed** — helper made generic over the option value type; cast removed. |
| minor | `'DERIVED_ANY'` string literals in 3 facade mocks (signal-review, gallery-view, portfolio-gallery-view) | **Fixed** — `DERIVED_ANY` constant imported in all three. |
| minor | chart-view bound `derivedGroups` to `symbolListStore.derivedFilterOptionGroups()` directly, bypassing the `viewportService` passthrough #1991 built | **Fixed** — page now binds through `viewportService.derivedFilterOptionGroups()` so the viewport service remains the surface's single seam. |
| minor | Nav derived `<select>` duplicates rh-select-menu behavior in native form | Accepted — deliberate: nav already renders a native `nav-filter` select for its list pick; mirroring it keeps the nav row dependency-free. Divergence documented, not a defect. |
| nit | Second menus sit beside List with no aria-labeling distinction beyond the `Window` label | Accepted — label is visible text; matches sibling menu convention. |

## Spec axis

All three ACs met:

- **Second dropdown on all four headers emitting `key | DERIVED_ANY`** —
  each header spec twin has a `derived filter (#1992)` describe driving
  `derivedChange` through the real rendered menu (or stub-contract
  equivalent); pages wire the output to the surface's apply seam.
- **Groups/sentinel options** — `DERIVED_FILTER_SENTINEL_OPTIONS` +
  `derivedGroups` input verified per header; 'Any window' emits
  `DERIVED_ANY` (clears the pick).
- **Nav select** — `nav-derived-filter` bound to the #1991
  `navDerivedFilter` seam; PRD's "same dropdown idiom as the list
  filter" intent satisfied via the native-select idiom nav already uses.

| Severity | Finding | Disposition |
|---|---|---|
| minor | Nav `<select>` had zero spec coverage at the binding layer (change → `setNavDerivedFilter`, options rendered from groups) | **Fixed in-gate** — added `derived window select renders sentinel + zw groups and narrows the nav sequence (#1992)` in `swing-analysis-page.component.spec.ts`; mock `derivedFilterOptionGroups` now derives from spec-planted `zw:*` keys. |

## Thermo-nuclear axis

Architecture endorsed: per-surface apply seam stays the single write
path — the dropdown emits, the store/service decides; headers remain
dumb views. No state-shape violations; derived pick lives beside the
list pick on each surface exactly as #1989–#1991 designed.

| Severity | Finding | Disposition |
|---|---|---|
| minor | **Pick persistence is NOT uniform** — `gallery-ui.store.resetForPage()` and `portfolio-gallery-ui.store` reset `derivedFilter` → `DERIVED_ANY` on page enter (mirroring their page-local `listFilter` lifetime); `group.store`, `chart-view-viewport`, and nav persist session-wide | Corrected — the implement-time claim of "uniform persistence" was wrong; session file amended. The divergence is **deliberate-by-construction**: each surface's derived pick mirrors its own list-pick lifetime. Whether to unify (persist everywhere vs reset everywhere) is a product call — **open item** recorded on the Thread; no code change in this task. |
| minor | Nav `<select>` `[attr.selected]` can desync from `navDerivedFilter()` if the pick changes programmatically; and an absent `zw:*` key leaves the select displaying "Any window" while the pick is a dead key (nav renders empty) | Accepted — the same latent desync exists on the sibling `nav-filter` select (pre-existing idiom); the dead-key display lie resolves itself whenever groups recompute. Real but cosmetic; flagged for a future nav cleanup, not this task. |
| minor | Zero binding-layer coverage for nav select | **Fixed** (see Spec axis). |

## Test results

- Touched specs post-remediation: **197/197** across 9 suites — the 4
  header twins, 4 page specs, `swing-analysis-page` (incl. new
  nav-derived row).
- Full suite: **376/376 suites, 25,289/25,289** ran green on the
  pre-remediation diff; touched-suite re-run confirms remediation is
  green (mock + binding changes are spec/template-only — no impl logic
  moved).

## Verdict

**PASS** — the one major (mock contract gap) is resolved; remaining
findings are accepted minors with owners or documented divergences.

## Open items / deferrals

- **Post-review descope (QA, 2026-12-25):** the swing-analysis nav
  `<select>` was removed — the Window filter doesn't apply to that
  surface (user direction). The `navDerivedFilter`/`navSequence` seam
  shipped in #1991 stays dormant; `symbol-nav.component.ts` and the
  nav-derived spec row reverted. This doc's nav-select findings are
  thereby moot.
- **Pick-persistence unification** — reset-on-enter (gallery, portfolio)
  vs session-persist (signal-review, chart-view, nav). Product decision;
  Thread #1958 carries the question.
- **Nav select `[attr.selected]` idiom** — latent desync shared with
  `nav-filter`; candidate for a small nav cleanup task.
- **#1869** still owns adding `OPTIONS_ENABLED ∩ derived` spec rows when
  its viewport branch commits (carried from #1991).

## Ship caution

`chart-view.component.ts` + `chart-view.component.spec.ts` interleave
foreign hunks. Staging must hand-split (temp-index technique from the
#1991 ship): keep the `DerivedListFilter` import, the
`derivedFilterOptionGroups` mock field, the `[derivedGroups]` /
`(derivedChange)` template bindings, and the `MockToolbarComponent`
member additions; drop everything else in those two files.
