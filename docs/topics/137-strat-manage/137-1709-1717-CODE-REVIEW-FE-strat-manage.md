**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** Live Position Lifecycle  
**Thread Slug:** live-position-lifecycle  
**Issue:** #1709  
**Thread Parent:** #1690  
**Topic Parent:** #137  
**Task:** #1717  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# CODE-REVIEW: FE multi-leg expand + row links + variantDisplayName binding (#1717)

FE Blueprint: dashboard + manage surface remediation
Thread: Live Position Lifecycle

## Scope reviewed

`src/app/features/savant-trader/pages/options-strategy-dashboard/options-strategy-dashboard.component.{ts,html,scss,spec.ts}` —
per-row leg-detail expander (`expandedPosIds` Set, `leg-detail-row` colspan
14/10) on the open AND closed tables; actions-cell `manage`/`analysis` links
(`_blank` + `noopener`, `encodeURIComponent`, absent when `instanceId` empty);
+6 specs.
`src/app/features/savant-trader/pages/strategy-manage/strategy-manage.component.{ts,html,spec.ts}` —
variant cell + filter haystack + sort key all routed through a crash-guarded
`variantName()` (canonical `variantDisplayName`, authored-name fallback);
`?instance=` deep link seeds `filterText` via `ActivatedRoute.snapshot`; +5 specs.
`src/app/features/savant-trader/pages/strategy-manage/manage-create-strategy.component.{ts,spec.ts}` —
`suggestedName` delegates to `variantDisplayName` on a lite `ManageVariant`
built from `legsFromInputs` (shared with `draftVariant`; deliberately not
`draftVariant` itself — `name()→suggestedName→draftVariant` would cycle); +2 specs.

Not in scope: `strategy-manage.component.html` credential-canary banner +
its specs and `strategy-manage.{service,store}.ts` — foreign-session work
sharing the same files; they appear in the raw `git diff` of these paths but
are untouched by this task and must NOT be staged into its commit.

## Pass sequence

```text
First pass complete — Spec axis: all 3 ACs MET; minors only (filter/sort
still on stored name — same as Standards/thermo M1; share-leg rendering
nit; legless-row spec gap; contractID/outcome fields unused). Standards:
1 MAJOR — variant filter haystack + sortValue still use stored
variant.name while the cell renders canonical (stale-named rows
unsearchable/missorted); minors — share legs render 'long call 0',
leg-map literal duplicated in suggestedName/draftVariant,
variantDisplayName throws on malformed variant inside the template
binding, colspan magic numbers, expander missing aria-label, foreign
credential banner rides the same files. Thermo: same MAJOR converged;
minors — ?instance= doesn't seed the mode tab (latent: real-mode
disabled), non-manage instanceIds ('QQQM-WHEEL') deep-link to a
zero-match filter (honest but a dead end), track leg.id crashes on
empty ids (NG0955), direction-violating inputs now suggest the bare
template label (deliberate).
Second pass complete — serial coverage check over the post-remediation
diff: every hunk accounted to an axis finding or an AC. M1 fixed —
variantName() now feeds cell, haystack, AND sort key (try/catch →
authored-name fallback); share legs render 'stock ×N' (no strike/expr);
track $index immune to empty ids; aria-label + aria-hidden glyph;
legsFromInputs computed shared by lite/draft paths; new pins — canonical
filter fragment hits / stored fragment misses, discriminating canonical
sort order (dte-first vs deltas-first pair), malformed-variant fallback,
legless row renders no expander.
Convergence: PASS — the single MAJOR fixed in-gate and spec-pinned;
remaining items are documented minors/nits plus flags on foreign work
sharing the files.
```

## Verdict

**PASS** — after in-gate fixes. 95/95 focused specs (40 dashboard +
35 manage + 20 create-strategy), tsc clean on all touched files. Full
suite: 22,436 passing; the lone failing suite
(`iv-rank.component.spec.ts`) is an untracked new-file set mid-edit by
the parallel IV session (#1798) — foreign, unrelated to this change.

## Findings — fixed in gate

### Major

- **[All three axes] Variant column display diverged from filter +
  sort.** The cell bound `variantDisplayName(instance.variant)` while
  `visibleInstances`' filter haystack (`strategy-manage.component.ts`)
  and `sortValue('variant')` still used stored `variant.name` — on
  exactly the stale-convention docs this task exists to fix ('call debit
  spread 50-40 30' stored → 'call debit spread 30 50-40' displayed),
  typing the visible fragment matched nothing and Variant sort ordered
  by invisible data. Fixed: `variantName()` feeds all three reads;
  spec-pinned (canonical fragment matches, stored fragment doesn't;
  discriminating canonical sort order).

### Minor

- **Share legs rendered `long call 0`.** The BE adapter emits stock legs
  as `type:'call', strike:0, expiration:''`; the detail row printed the
  raw fields. Fixed: `leg.strike`-gated stock branch (`long stock ×3`),
  matching `legSummary`'s `!leg.strike → 'L 3sh'` convention.
- **`track leg.id` could crash the table.** Share legs emit `id: ''`;
  two empty ids in one position → NG0955 duplicate-key throw. Fixed:
  `track $index`.
- **`variantDisplayName` throws on malformed variants.** Called per-row
  in a template binding — one bad embedded doc would break the whole
  table render. Fixed: `variantName()` try/catch → `v.name` fallback;
  spec-pinned.
- **Expander a11y.** Accessible name was the `▸` glyph. Fixed:
  `aria-label` + `aria-hidden` on the glyph span.
- **Leg-map literal duplicated** between `suggestedName`'s lite variant
  and `draftVariant`. Fixed: shared `legsFromInputs` computed — lite and
  draft construction provably can't drift.
- **Legless-row spec gap.** `Position.legs` is optional; template
  guarded but unpinned. Fixed: spec asserts no expander, no detail row,
  no crash.
- **Unused `component` var** in the new manage describe. Removed.

## Findings — deferred / documented

- **`?instance=` seeds the filter but not the mode tab.** A real-mode
  instance's deep link lands on an empty filtered Paper table. Latent
  today — real-mode creation is disabled; flagged for the task that
  enables it.
- **Non-manage instanceIds ('QQQM-WHEEL', signal-era ids) deep-link to
  a zero-match manage filter + empty analysis page.** Links render
  whenever `instanceId` is non-empty rather than gating on the
  `SYMBOL-TEMPLATE-…` grammar — the honest filtered page is a better
  dead-end than hidden links for ids that might exist. Documented as an
  impl choice; tighten if UAT disagrees.
- **colspan 14/10 magic numbers** match today's column counts; they
  will silently drift on the next column change (accepted — the tables
  already hardcode their column sets).
- **`?instance=` is a string-literal contract across two files** —
  matches the `?results=`/`?ticket=` precedent; no shared constant.
- **`tr.expanded` overrides the group-band bg** — banding discontinuity
  at the expanded row; cosmetic.
- **`expandedPosIds` never prunes** ids of positions removed by
  reload/filter — bounded, trivial.
- **Direction-violating inputs now suggest the bare template label**
  ('call debit spread') instead of the invalid full name — deliberate;
  the form can't submit an un-mintable recipe anyway.
- **Foreign work shares the diff files** — the credential-canary banner
  (html + specs) and `strategy-manage.{service,store}.ts` changes belong
  to a parallel session. Ship-time staging must be hunk-precise on
  `strategy-manage.component.{html,spec.ts}` — only the
  variantName/`?instance=` hunks belong to this task.

## AC ledger

| AC | Verdict | Evidence |
|---|---|---|
| Multi-leg rows expose all legs; primary leg anchors sort | MET | expander + `leg-detail-row` (open+closed), `legs ?? []` + `legs?.length` guard; sort keys unchanged |
| Row → manage instance + analysis page links | MET | `manageLink`/`analysisLink` real routes, `_blank`+`noopener`, no links when `instanceId` empty; `?instance=` consumed by manage page |
| Manage table binds canonical variantDisplayName — CDS name correct | MET | `variantName()` on cell+filter+sort; stale-name regression pin |
