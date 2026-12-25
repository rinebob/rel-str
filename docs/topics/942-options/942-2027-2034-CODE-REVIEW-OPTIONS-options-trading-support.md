**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2027  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2034  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Code Review — Task #2034: F3 template list sub-mode

## Verdict: PASS

Three axes converged on **round 2** — every finding from round 1 was
remediated in-gate with spec coverage; the second pass confirmed all
three majors closed and no new findings.

## What was reviewed

Uncommitted #2034 diff (working tree vs HEAD):

- `src/app/features/savant-trader/services/spread-resolution.service.ts`
  (+spec) — `resolveFromTemplate` + shared `resolveRound` /
  `draftFromCoord` extraction (round-1 remediation)
- `src/app/features/savant-trader/components/option-order-ticket/
  spread-order-pane/spread-template-list/` — NEW component
  (ts/html/scss/spec, 71/21/67/178 lines)
- `spread-order-pane.component.{ts,html,spec.ts}` — `SubMode` +
  `'templates'`, third pill, host element, StrategyManageStore stub
- `src/app/features/savant-trader/stores/spread-order.store.{ts,spec.ts}`
  — templateId provenance lifecycle (round-1 remediation)
- `src/app/features/savant-trader/utils/spread-leg.util.ts` —
  `isStageableSpreadVariant` + `STAGEABLE_TEMPLATE_IDS` (round-1
  remediation)

## Pass sequence

```text
First pass complete — 3 axes (Standards / Spec / Thermo-nuclear) run in
parallel: 3 majors (resolveFromTemplate duplicated resolveFromParams'
~30-line scaffold; templateId never cleared → stale .selected
provenance; variant leg order unnormalized vs the store's [long, short]
invariant), ~7 minors (stageable rule drift/name collision, untyped
mocks, `as` cast, stale "F3 lands" comments, template-coords showing
raw id, missing provenance/normalization spec pins), assorted nits.
Second pass complete — all findings remediated in-gate and re-verified
(84/84 spread specs, 194/194 neighbor sweep, tsc clean on owned
files); no new findings.
Convergence: PASS — every finding accounted for; remaining items are
documented forward notes (resolutionErrors 3-line dup — extract when a
third sub-mode needs it; pane at ~475 lines — F4-F6 growth should
extract leg-resolution plumbing).
```

## Axes summary

### Standards (rel-str-coding-guidelines + AGENTS.md + Fowler baseline)

- **Duplication (fixed, major):** `resolveFromTemplate` replicated
  `resolveFromParams`' cancel→seq→loading→orchestrate→map→land scaffold.
  Extracted private `resolveRound(coords, symbol, marketDate, templateId)`
  + module-level `draftFromCoord(coord, r)` — the params mapper was
  re-deriving side/type the coordinate already states, so both callers
  now share one mapper (~60 → ~35 lines, divergent-mapper drift seam
  deleted).
- **Rule enumerated in a third place (fixed):** cds/pds stageability was
  hardcoded in the component alongside `MANAGE_TEMPLATES` and
  `spreadKind`. Moved to `isStageableSpreadVariant` +
  `STAGEABLE_TEMPLATE_IDS` in `spread-leg.util.ts` — one definition the
  UI filter and any future service-side check share.
- **signalStore stub convention: verified.** `{ provide:
  StrategyManageStore, useValue: { variants: signal(...) } }` matches
  ~45 established `useValue` partial-surface stubs.
- Nits fixed: untyped `jest.Mock` → sibling-convention
  `jest.Mock<Promise<…>, […]>`; `(n as HTMLElement)` cast →
  `querySelectorAll<HTMLElement>`; `stageable` renamed to avoid
  collision with `store.stageable()`; stale "Templates land/arrive in
  F3" comments updated.

### Spec (task ACs + IMPL-FE §3 + TEST-FE)

- **AC1 — cds/pds family appears ordered per catalog: MET.**
  `templates()` = `manage.variants().filter(isStageableSpreadVariant)`;
  variants computed preserves `MANAGE_VARIANTS` order then session
  appends. Spec asserts exact ids `['cds-30-50-40','pds-30-50-40']` +
  ccs exclusion.
- **AC2 — session variant on next render without reload: MET.** Live
  `variants` computed; spec pushes a session variant mid-fixture and
  asserts it renders at index 2 (TEST-FE edge case covered verbatim).
- **AC3 — same leg-list outcome as param builder: MET.** By
  construction both paths call the same `resolveRound` →
  `resolveOptionLegsLive` → `applyResolved`; by spec the template
  describe asserts the same concrete strikes (710/715) the param
  specs assert for equal Δ/DTE coordinates.
- Full path traced: DOM click → `onPick` → `selectTemplate` →
  `resolveOptionLegsLive` → `applyResolved` — exercised in one spec
  with only the MCP client stubbed (TEST-FE highest seam).
- Malformed variant (non-2-option-legs) → named error, legs untouched,
  zero MCP calls — spec'd.
- **Fixed (round 1):** added pins for variant authored short-first →
  lands `[buy, sell]`; param round after template pick →
  `templateId` cleared; malformed pick → `templateId` unchanged.
- Noted (accepted): template pick landing legs re-fires the pane's
  legs→params sync effect (shared F2 behavior, out of F3 scope);
  failed-round errors render only inside the templates sub-mode —
  same convention as params form (known UX limitation, not a defect).

### Thermo-nuclear (Dr. Reed)

- **Major (fixed):** the shared `resolveRound` extraction — code-judo
  move that makes the param/template equivalence structural, not
  documented.
- **Major (fixed):** `templateId` survived edits that invalidated it —
  pick template → edit params → re-resolve → `.selected` still shown
  for coordinates the legs no longer match. Semantic now fixed:
  `applyResolved(drafts, null, templateId)` stamps provenance on
  template rounds and clears on param rounds; `setParam`, `editLeg`,
  `setLegContract`, `swapLegSides` all clear on user mutation;
  `syncParamInputs` deliberately preserves (the mirror tracks landed
  legs). Seven new store/service specs pin the lifecycle.
- **Major (fixed):** unnormalized variant leg order — a session variant
  authored `[short, long]` would have landed `[sell, buy]`, violating
  the store's documented `[long, short]` invariant. `resolveRound`
  normalizes coords long-first before resolving — enforced at the
  single landing point.
- **Verified clean (round 1 question):** the transient `stale` flag
  between `selectTemplate` and `applyResolved` does NOT re-fire the
  legs→params sync effect (effect deps are legs/results only) — the
  interim stale correctly disables Stage against outdated legs.
- **Lifecycle:** template-list injects root `StrategyManageStore`
  read-only (`variants` computed) — no leak across dialog reopenings;
  pane-scoped service destroyed per dialog is fine (post-destroy
  writes land on a dead store, matching the stage path's precedent).
- **Minor (fixed):** `template-coords` rendered the raw registry id —
  now shows `30d · 50/40Δ` (long-then-short, normalized like the
  resolution path).
- **Nit (accepted):** `resolutionErrors` 3-line computed duplicated
  verbatim from params-form — a coin-flip extraction; defer until a
  third sub-mode needs it.

## Test results

- Spread suites post-remediation: **6 suites / 84 tests — green**
  (resolution 22 incl. reversed-order + provenance specs; store incl.
  `it.each` provenance-clearing matrix + `syncParamInputs` pin;
  template-list 6; pane 11 incl. templates sub-mode render).
- Neighbor sweep: **9 suites / 194 tests — green** (option-order-ticket
  + strategy-manage).
- Full `savant-trader` run: 4488/4489 — the one failure is
  `option-chart-dom.spec.ts`, a known foreign-session break
  (uncommitted iv30/ohlc edits outside this diff; documented in prior
  session notes).
- `npx tsc -p tsconfig.json --noEmit` — clean on all touched files
  (pre-existing foreign-session errors in bulk-swing-sweep /
  portfolio-dashboard unchanged — not this diff).

## Findings ledger

| # | Severity | Finding | Disposition |
|---|---|---|---|
| 1 | major | `resolveFromTemplate` duplicated param-round scaffold | fixed — `resolveRound` + `draftFromCoord` extraction, one landing point |
| 2 | major | `templateId` never cleared → stale `.selected` provenance | fixed — `applyResolved` stamps/clears; 4 user mutators clear; `syncParamInputs` preserves; 7 specs |
| 3 | major | unnormalized variant leg order breaks `[long, short]` invariant | fixed — `resolveRound` sorts coords long-first + reversed-variant spec |
| 4 | minor | stageable rule enumerated in 3rd place + `stageable` name collision | fixed — `isStageableSpreadVariant` + `STAGEABLE_TEMPLATE_IDS` in shared util |
| 5 | minor | untyped `jest.Mock` in new spec | fixed — sibling-convention typed mocks |
| 6 | minor | `as HTMLElement` cast / stale "F3 lands" comments | fixed — generic querySelectorAll; comments updated |
| 7 | minor | `template-coords` showed raw variant id | fixed — `coordsLabel` renders `30d · 50/40Δ` |
| 8 | minor | missing pins: provenance lifecycle, order normalization | fixed — 8 new specs across service + store suites |
| 9 | nit | `resolutionErrors` 3-line verbatim dup | accepted — extract when a third sub-mode needs it |
| 10 | nit | pane ~475 lines | forward note — F4-F6 should extract leg plumbing |
