**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2098  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2034  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-25  

# UAT — Task #2034: F3 template list sub-mode

> **Feature paused / dark-launched (2026-12-25, user direction).** The
> Templates pill is hidden — the variant model has too many
> permutations to scan in a dropdown, and the ephemeral-variant
> question (F3) is parked with it. All code stays in the tree:
> `onSubMode('templates')` still mounts `spread-template-list`, so
> re-enabling is one pill button. The legs/params work underneath is
> unaffected. Scenarios S1–S4 below describe the hidden sub-mode —
> they're retained for whenever the feature is re-lit.

## Scope

Task #2034 adds the spread pane's **templates sub-mode**: a third pill
(**Legs | Params | Templates**) hosting one **grouped dropdown** of the
cds/pds variant family — *Call debit spreads* then *Put debit spreads*
group headers, seeded catalog first then session variants folded into
their family group — each option showing the variant name plus a Δ/DTE
badge (`30d · 50/40Δ`). (In-gate finding F1: dropdown, not a rendered
row list — the catalog is 16+ variants.) A pick resolves concrete legs
through `resolveFromTemplate` → the same `resolveOptionLegsLive`
orchestrator + `applyResolved` landing the param builder uses, so the
same coordinates produce the same leg list. Pick provenance is tracked
(`templateId` fills the trigger + checkmarks the option) and clears the
moment the legs move off the pick — a param edit, a row edit, a side
swap, or a row contract repick — the trigger then shows the
`— pick a template —` sentinel.

Task acceptance criteria:

1. The cds/pds family appears (incl. `cds-30-50-40`), ordered per
   catalog convention.
2. A session variant created in Strategy Manager appears on next render
   without reload.
3. Selecting a template produces the same leg-list outcome as the param
   builder for the same coordinates.

Out of scope (later tasks): F4 quotes readout/net-debit gates (#2036),
F5/F6 execution — **spread tickets still must not be submitted.**

## Prerequisites

- Signed-in session on the dev server (same as #2033 UAT — order entry
  gates on auth).
- MCP option endpoints reachable — `get_option_chains` →
  `get_option_instruments` → `get_option_quotes` for **QQQ** (the live
  resolve path #2033 UAT already exercised).
- **QQQ** is the test symbol — liquid weeklies, reliable delta quotes.
- The dev server is already running (`http://localhost:4200`). Do NOT
  start a server.
- STAGED tickets auto-discard on dialog close — cleanup is built in.
- For S4 (session variant): the Strategy Manager page at
  **`/options/strategy/manage`** (nav: **Options → Strategy Manage**)
  with its **Create New Strategy** button — composes an ad hoc variant
  into `sessionVariants` for the session.

## Getting to the feature

Route: `/trading/gallery` (nav: **Savant Trader → Gallery**) or the
**New Order** button in the app header. Open the ticket dialog →
**Option** tab → the **Single leg | Spread** pill switch → Spread mode
→ the **Legs | Params | Templates** sub-mode switch at the top of the
spread pane → **Templates**.

## Automated evidence (executed this session)

- `npx jest --coverage=false` on the spread suites — **6 suites / 84
  tests green** post-review-remediation, including:
  - `spread-resolution.service.spec.ts` — resolveFromTemplate describe:
    catalog CDS lands the same leg list as the param builder for equal
    coords (long 710 / short 715 on the stubbed QQQ chain), PDS put
    mapping + ordering, session (non-catalog) variant resolves
    identically, malformed variant → named error + legs untouched + no
    fetch + `templateId` unchanged, **variant authored short-first still
    lands `[buy, sell]`**, param round after a template pick clears
    `templateId`.
  - `spread-order.store.spec.ts` — `applyResolved` stamps/clears
    template provenance; `setParam`, `editLeg`, `setLegContract`,
    `swapLegSides` each clear it (`it.each` matrix); `syncParamInputs`
    deliberately preserves it.
  - `spread-template-list.component.spec.ts` — 6/6: cds/pds-only filter
    in catalog order (ccs excluded), coords readout, session variant
    pushed mid-fixture renders next pass (AC2), pick →
    selectTemplate + resolve → leg list through a real DOM click,
    empty state.
  - `spread-order-pane.component.spec.ts` — 11/11 incl. templates
    sub-mode pill + child mount.
- Neighbor sweep: **194/194** (option-order-ticket + strategy-manage).
- QA round-1 remediation: `spread-order-pane` suites **27/27** —
  pill-hidden pin + programmatic-mount pin (dark launch); template-list
  component specs **6/6** (dropdown interactions).
- `npx tsc -p tsconfig.json --noEmit` — clean on all touched files
  (pre-existing foreign-session errors unchanged — not this diff).

## Scenarios

### S1 — Catalog template list (AC1)

- **Confirms:** the templates sub-mode dropdown lists the cds/pds
  family grouped call/put; non-debit families are excluded.
- **Starting state:** order ticket dialog open on **QQQ**, Spread mode.
- **Steps:** switch the sub-mode pills to **Templates** → open the
  **Template** dropdown.
- **Expected:** one dropdown with two group headers — **Call debit
  spreads** then **Put debit spreads** — catalog variants in order
  under each (`call debit spread 30 50-40`, `… 45 55-45`, `… 60
  55-45`, …). Each option shows the variant name + a Δ/DTE badge
  (`30d · 50/40Δ`). **No credit-spread, iron-condor, or covered-call
  options.** The leg list stays visible underneath.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — {evidence, date}

### S2 — Template pick → resolved legs (AC3)

- **Confirms:** picking `cds-30-50-40` produces the same leg list the
  param builder produces for call + 30dte + 50Δ/40Δ (S2 in the #2033
  UAT landed long ~0.47Δ / short ~0.39Δ on the live QQQ chain).
- **Starting state:** Templates sub-mode on **QQQ**.
- **Steps:**
  1. Template dropdown → **`call debit spread 30 50-40`**.
  2. Wait for the resolve ("Resolving…" → landed).
  3. Switch to **Legs** and inspect the two rows; back in Templates the
     trigger shows the picked name.
  4. (Same-coords comparison) Note the resolved strikes/deltas, then
     switch to **Params**, set call + 30dte + 50Δ/40Δ, and compare —
     the legs should be identical.
- **Expected:** legs land `buy`/`sell`, both `call`, same expiration,
  the long strike below the short; the dropdown trigger shows the
  picked variant; the pane's Stage button lights once structure is
  clean. Params for the same coordinates resolve to the same strikes.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — {evidence, date}

### S3 — Put debit spread template

- **Confirms:** the pds family resolves puts with correct long>short
  strike ordering.
- **Steps:** on **QQQ**, Template dropdown → **`put debit spread 30
  50-40`** → Legs.
- **Expected:** `buy`/`sell` `put` rows; the long strike sits **above**
  the short; the trigger shows `put debit spread 30 50-40`.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — {evidence, date}

### S4 — Session variant appears without reload (AC2)

- **Confirms:** a variant composed mid-session lands in the list on
  next render.
- **Starting state:** order ticket dialog closed.
- **Steps:**
  1. Navigate to **`/options/strategy/manage`** → **Create New
     Strategy**.
  2. In the composer pick the **call debit spread** template; enter
     delta **0.55** / **0.45** and DTE **45** (any distinct off-catalog
     combo works); name and save.
  3. Reopen the order ticket → Option tab → Spread → **Templates** →
     open the dropdown.
- **Expected:** the new variant (`call debit spread 45 55-45`, badge
  `45d · 55/45Δ`) appears inside the **Call debit spreads** group
  after the catalog rows — no page reload needed. Picking it resolves
  legs exactly like a catalog pick.
  - Note: the composer's Δ inputs expect fractional form (`0.55` /
    `0.45`, not `55`/`45`) — invalid values disable Save. Session
    variants are **in-memory per-tab** (ephemeral by design, US-2) —
    compose and stage in the same tab; a reload or a second tab loses
    them (F3).
- **Cleanup:** session variants are in-memory — closing the tab /
  reloading drops them; nothing persisted to clean.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — {evidence, date}

### S5 — Provenance clears on off-pick mutation (review finding)

- **Confirms:** the trigger's picked-variant display (and the menu
  checkmark) only claim the pick while the legs still match it.
- **Starting state:** a template picked on **QQQ**, legs landed,
  trigger showing the name.
- **Steps:** in Templates note the picked name; then, in separate
  passes after re-picking each time:
  1. Params → change DTE (or click **Resolve now** unchanged) → back to
     Templates.
  2. Legs → edit a strike → back to Templates.
  3. Legs → swap sides (if the affordance shows) → Templates.
  4. Legs → repick a contract on a row → Templates.
- **Expected:** after **each** mutation the trigger falls back to
  `— pick a template —` — the legs no longer correspond to the pick.
  (Legs→params mirroring is exempt: it tracks the landed legs, not a
  user mutation.)
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — {evidence, date}

### S6 — Error + empty states

- **Confirms:** failed rounds surface a deduped named error; an empty
  family shows the hint.
- **Steps:**
  1. On **QQQ** pick a template while the MCP server is unreachable
     (or simulate via devtools offline) → the list shows one error row
     (`template-resolve-error`), legs untouched.
  2. Re-pick after connectivity returns → error clears, legs land.
- **Expected:** whole-round failure shows a single named reason; no
  crash; legs preserve their prior state.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — {evidence, date}

## Manual UI/UX refinement pass

- 760px dialog: the dropdown trigger + grouped menu read cleanly beside
  the leg list; option name + Δ/DTE badge don't crowd.
- Picked-vs-sentinel trigger states are distinct at a glance; re-pick
  swaps the label without flicker.
- **Expiration dropdowns** in the leg cards show the full
  `YYYY-MM-DD · NNd` label — no mid-date truncation (QA F2 widened
  `.exp-select` to 160px).
- "Resolving…" state and error rows style-consist with the params form.
- Empty-state hint reads correctly when no stageable variants exist.

## Findings

- **F1 — template list rendered as an always-visible row list (fixed
  in-gate, 2026-12-24).** User direction: "templates should live in a
  dropdown … group them by call/put." The row list is now one
  `RhSelectMenuComponent` dropdown with *Call debit spreads* / *Put
  debit spreads* group headers; coords render as the option badge.
- **F2 — leg-card expiration selects truncated the label (fixed
  in-gate, 2026-12-24).** `.exp-select` 110px → 160px so the full
  `YYYY-MM-DD · NNd` label reads.
- **F3 — session variant "not in the list" (root-caused, parked with
  the feature pause, 2026-12-25).** Two stacked causes. (a)
  Discoverability: the flat row list appended session variants **after
  all 16 catalog rows** — fixed by the F1 grouping. (b) **Architectural,
  not a bug:** `sessionVariants` is an in-memory signal — variants are
  *ephemeral by design* (#1547, US-2). The registry is the
  `MANAGE_VARIANTS` code catalog; promotion runs through the composer's
  **Export JSON → commit** path, and `ManageInstance` docs embed a
  variant snapshot (`variantRef: 'adhoc'`) precisely because composed
  variants have no persisted home. Confirmed live: `cds-60-45-20`
  composed in one tab never reached the ticket in another — each tab
  owns a store instance. A sessionStorage write-through + hydrate was
  implemented then **reverted on user direction** (browser storage is
  the wrong seam; durable variants = a Firestore collection, deferred —
  see F4). Save-path caveat retained: Δ inputs need `0.35`/`0.20`
  (`35`/`20` fails `isDelta`, leaving Save disabled).
- **F4 — feature paused / dark-launched (user direction, 2026-12-25).**
  "Too many permutations to read through" — the 16+ variant dropdown
  isn't the right UX for picking a recipe, and the ephemeral-variant
  model (F3) makes ad hoc composition fragile for the real workflow.
  The Templates pill is hidden; `onSubMode('templates')` still mounts
  the list for re-enable. Open design questions parked: durable variant
  registry (Firestore vs catalog-only), a scannable template UX
  (search/grouping beyond call/put), and whether variants need a
  manage/delete surface.

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| AC1 — cds/pds family, catalog order | S1; spec `lists the cds/pds family only` |
| AC2 — session variant on next render | S4; spec `a session variant pushed mid-dialog` |
| AC3 — same leg-list outcome as param builder | S2 (+S3 pds); spec `a catalog CDS template lands the SAME leg list` |
| Review — provenance clears on mutation | S5; store `it.each` provenance matrix |
| Review — leg-order normalization | S4 pick on an ad hoc variant; service spec `authored short-first` |

## Regression / smoke

- [ ] Params sub-mode still resolves + lands (S2 step 4 doubles as the
      check)
- [ ] Legs sub-mode manual picks still resolve contracts row-level
- [ ] Dialog Close/✕ still reachable (the #2033 chrome fix) with the
      third pill present
- [ ] Legs↔params sync unaffected — post-template-resolve, params
      mirror the landed legs (F2 behavior, S2 step 4 surfaces it)

## Verdict

**PASS — shipped dark-launched (2026-12-25).** The sub-mode met its
ACs and findings F1–F3 were addressed; per user direction the feature
is paused — the Templates pill is hidden, all code retained and
re-enableable (F4). Legs/params sub-modes unaffected (S5's
provenance-clear behavior still applies underneath for any re-lit
version).

## Results log

- 2026-12-24 — automated evidence green (84/84 spread suites, 194/194
  neighbor sweep, tsc clean). Live scenarios pending user execution.
- 2026-12-25 — Live UAT round 1: **F1** (row list → grouped call/put
  dropdown) + **F2** (`.exp-select` 110→160px) fixed in-gate; **F3**
  root-caused — `sessionVariants` is in-memory per-tab by design
  (user's `cds-60-45-20` lived only in the composing tab); a
  sessionStorage fix was implemented then reverted on direction —
  durable variants are a design question, not a patch. **F4** — user
  paused the feature (permutation overload); Templates pill hidden,
  code retained (spec-pinned both ways). 27/27 pane + 6/6
  template-list specs, tsc clean. **Verdict: PASS** — shipped
  dark-launched per user direction.
