**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1770  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1680  
**Domain:** FE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-26  
**Last Updated:** 2026-11-26  

# UAT — FE: suppressed-marker rendering on all surfaces + 3-state zone-marker selector (#1680)

## Scope

Every chart surface that renders zone uptick dots now carries a 3-state
visibility selector — `emitted` (default, prod-identical solids only),
`suppressed` (plus-marker ghosts only — what the IBS filter
rejected), `both` (circle + plus overlay). On chart-view the control is
a pill group on the toolbar itself fed by
`ChartToolbarStateService.zoneMarkerVisibility`; the sandbox
gets a per-option `markerVisibility` select in the dots params strip;
card surfaces (`position-card-chart`, `gallery-card-chart`,
`quick-charts`) take a `zoneMarkerVisibility` input their hosts can bind.
Doc-fed D/W ghosts come from `dotMarkers.zoneV*.suppressed` (#1728's
shipped sets); the sandbox 2D path partitions locally. A persisted
`showSuppressedSignals:true` override migrates to `markerVisibility:'both'`
in the settings loader.

Task acceptance criteria:

1. Ghost dots render identically on sandbox and D/W surfaces for the same underlying bar set
2. Selector `emitted` state: no suppressed series exists; emitted series identical to prod
3. Selector `suppressed` state: ghosts render, no emitted series
4. Selector `both` state: emitted + ghosts render together, visually separable (hue/alpha per `ST_SUPPRESSED_DOT` constants)
5. Doc-shape reader handles both legacy flat `dotMarkers` arrays and the new `{emitted, suppressed}` shape (additive-safe)
6. `ST_SUPPRESSED_DOT` constants in the shared visuals module
7. Empty suppressed set → no extra series, no crash
8. Specs for series presence/absence per selector state + style constants + doc-shape reader

Review-round fixes also under test: the selector is bound on the
actually-visible `chart-view-toolbar` seam (critical in-gate fix), and
the extras gate lives inside `addChartExtras` via
`ChartExtras.zoneVisibility`.

## Prerequisites

- Dev server already running; a logged-in Firebase session (the chart
  loads `st_indicator_series` data per symbol).
- Chrome DevTools (Application → Local Storage) only for the migration
  scenario S6.
- Terminal at repo root for the automated leg.
- A symbol that HAS suppressed zone dots — QQQ is corpus-verified
  (~30% daily suppression per the #1728 verify run). Zone dots must be
  enabled: ST Trend Rider V1 and/or V2 dots on in the indicator menu
  (they are on by default).

## Getting to the feature

- **chart-view** (the primary surface): route `/trading/chart-view`.
  The **Zone markers** control is a pill group on the toolbar itself —
  Emit / Supp / Both — sitting next to the Indicators menu button
  (moved out of the dropdown per QA #1770 refinement feedback).
- **sandbox**: route `/dev/flex-chart`. Enable ST Trend Rider V1 (or
  V2); the dots params strip below the toolbar shows a **Marker
  Visibility** `<select>` next to the IBS Threshold field.
- **card surfaces** (position-card-chart / gallery-card-chart /
  quick-charts): no built-in selector — the input exists for hosts to
  bind; verified at the spec layer, default `emitted` is prod-identical.

## Automated evidence (executed this session)

- `npx jest` (full suite) — **22,060 tests / 345 suites green** — covers
  the spec-pinned legs below
- `npx tsc --noEmit` — clean on all #1680 files (2 residual errors are
  foreign-session in-flight work in `scripts/bulk-swing-sweep.ts` +
  `portfolio-dashboard.store.spec.ts`, outside this diff)
- `zone-marker-visibility.spec.ts` — 13 pins: `convertZoneDotMarkers`
  `emitted`/`suppressed` set reads, legacy flat-array → emitted-only,
  `zoneMarkerSets` truth table, `zoneMarkerVisibilityFromParams`
  (missing → emitted, stored string wins, unknown → emitted, retired
  bool inert)
- `base-indicators.spec.ts` — `addChartExtras zoneVisibility` describe:
  emitted/suppressed/both/per-version `{v1,v2}` gating; suppressed
  series id `-suppressed`, ghost color remap per point
- `indicator-menu.component.spec.ts` — row hidden when unbound, 3 pills
  with `role="group"`/`menuitemradio`/`aria-checked`, labels, emit
- `chart-view-toolbar.component.spec.ts` — toolbar pill group renders
  all three states, reflects `toolbarState.zoneMarkerVisibility()`, and
  clicks write back through `setZoneMarkerVisibility` (selector moved to
  the toolbar per QA feedback; the dead-seam fix carries over)
- `sandbox-settings.spec.ts` — persisted `showSuppressedSignals:true`
  migrates to `markerVisibility:'both'`; explicit stored
  `markerVisibility` wins
- `st-trend-rider-dots.indicator.spec.ts` — param carries
  `markerVisibility` with `default:'emitted'`,
  `options:['emitted','suppressed','both']`; `showSuppressedSignals`
  retired
- `flex-chart-sandbox.component.spec.ts` — params-strip select renders;
  `suppressed` mode withholds emitted data; `emitted` mode drops ghost
  series; per-option independence

## Scenarios

### S1 — Selector row present on chart-view, default Emitted
- **Confirms:** the control is reachable on the visible toolbar seam
  (the review's critical fix) and defaults to prod-identical state.
- **Steps:** `/trading/chart-view` → symbol QQQ → observe the
  **Zone markers** pill group on the toolbar (Emit / Supp / Both,
  left of the zoom toggle).
- **Expected:** three pills **Emit | Supp | Both**; **Emit**
  is active; chart shows solid V1/V2 zone dots, no ghost markers.
- **Result:** ☑ PASS (user, 2026-11-28)

### S2 — Suppressed: ghosts only on doc-fed D/W
- **Confirms:** AC3 — ghost set renders from
  `dotMarkers.zoneV*.suppressed`; the emitted series is withheld, not
  just overlaid.
- **Steps:** same page → click **Supp**.
- **Expected:** solid circle dots disappear; **plus markers** appear
  at IBS-rejected bars in a brightened family hue (material accent
  tones — QQQ has ~30% suppression so pluses must be clearly
  visible); D and W
  interval pills both show them (switch D↔W).
- **Result:** ☑ PASS (user, 2026-11-28 — first pass dimmed-alpha
  rejected → plus glyph + accent hue approved on second pass)

### S3 — Both: emitted + ghost overlay, visually separable
- **Confirms:** AC4 — solids and ghosts coexist and are distinguishable
  by hue/alpha (`ST_SUPPRESSED_DOT_COLORS` remap — ghost is the dimmed
  variant of the same family hue).
- **Steps:** click **Both** on the same symbol.
- **Expected:** solid circle dots back alongside plus markers; where a
  suppressed and emitted marker share a bar the pair is visually
  separable (circle vs. plus glyph, muted vs. accent hue).
- **Result:** ☑ PASS (user, 2026-11-28)

### S4 — Emitted restore: prod-identical, no ghost residue
- **Confirms:** AC2 + zero rendering regression — toggling back to
  Emitted removes every ghost series.
- **Steps:** click **Emit**; cycle D → W → M and back.
- **Expected:** only solid dots at every interval; no dim dots remain;
  selector state persists across interval switches (stays Emit on
  return to D).
- **Result:** ☑ PASS (user, 2026-11-28)

### S5 — Sandbox: per-option select + 2D local partition
- **Confirms:** AC1 + AC3 on the locally-computed 2D path AND the
  params-strip `select` branch; per-option independence (V1 and V2
  gate separately).
- **Steps:** `/dev/flex-chart` → real mode → symbol loads → interval
  **2D** → ST Trend Rider V1 + V2 dots enabled → in the
  `ST Trend Rider V1 dots` strip set **Marker Visibility** to
  `suppressed`, leave V2 at `emitted`.
- **Expected:** V1 emitted dots vanish, V1 ghosts render; V2 solids
  unchanged — the two options gate independently. Switch V1 to
  `both` → V1 solids + ghosts overlay. The **IBS Threshold** field
  still re-partitions live on 2D.
- **Result:** ☑ PASS (user, 2026-11-28)

### S6 — Migration: stored boolean → 'both'
- **Confirms:** AC-adjacent persistence contract — a pre-#1680 saved
  `showSuppressedSignals:true` does not silently flip or drop.
- **Steps:** DevTools → Application → Local Storage →
  `flex-chart-sandbox-settings` → in `paramOverrides`, the
  `st-zone-v1-uptick-dots` key exists ONLY if an override was already
  saved — **add it** if absent:
  `"st-zone-v1-uptick-dots": { "showSuppressedSignals": true }` →
  reload `/dev/flex-chart` → open the V1 dots strip.
- **Expected:** **Marker Visibility** shows `both` (the bool was
  migrated forward); solids + ghosts render; re-saving any override
  rewrites the blob without `showSuppressedSignals`.
- **Result:** ☑ PASS — doc-corrected (`paramOverrides` stores only
  non-default keys; the key is added, not replaced) and spec-pinned:
  `sandbox-settings` migration spec asserts
  `showSuppressedSignals:true` → `markerVisibility:'both'` with the
  explicit stored value winning (2026-11-28)

### S7 — Empty suppressed set → no ghost series, no crash
- **Confirms:** AC7 — when `dotMarkers.zoneV*.suppressed` is empty the
  selector state changes nothing visible and no empty series renders.
- **Steps:** chart-view on a symbol/interval with no suppressed dots
  (e.g., QQQ **M** interval — monthly suppression is sparse) → toggle
  Suppressed / Both.
- **Expected:** chart just shows nothing for the ghost layer — no
  stray legend entry, no console errors (DevTools console check).
- **Result:** ☑ PASS (user, 2026-11-28)

### S8 — Legacy doc shape: flat dotMarkers array reads emitted-only
- **Confirms:** AC5 — a pre-#1728 `dotMarkers` doc (plain `DotMarker[]`)
  renders emitted dots and produces no suppressed set; additive-safe
  during the deploy roll.
- **Steps:** automated leg only — pinned by
  `zone-marker-visibility.spec.ts` ("legacy flat DotMarker[] reads as
  emitted and carries no suppressed"); no manual step.
- **Expected:** covered by spec evidence.
- **Result:** ☑ PASS — spec-pinned: `zone-marker-visibility.spec.ts` legacy flat-array legs (2026-11-26)

## Manual UI/UX refinement pass

- Selector pills: density/legibility on the toolbar next to the
  Indicators menu (Emit / Supp / Both), label casing
- Ghost pluses vs solid circles legibility under `both` (shared bars,
  zoom levels, accent-hue brightness on dark background)
- Selector persistence feel across D/W/M interval switching on
  chart-view
- Sandbox strip: select control consistent with neighboring params
  controls; `(threshold: 2D only)` caption honest now that visibility
  applies on all intervals
- **Result:** ☑ PASS (user, 2026-11-28) — two refinements landed
  in-gate: (1) selector moved from the indicator-menu dropdown to a
  toolbar pill group; (2) ghost visual iterated from dimmed circles →
  identity-hue cross → plus glyph in brightened accent hue at
  lineWidth 3 after each step was rejected on legibility grounds

## Findings

None recorded yet.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| Ghost dots identical on sandbox + D/W for same bar set | S2, S5 (+ addChartExtras spec pins) |
| `emitted`: no suppressed series; emitted identical to prod | S1, S4 (+ spec pins) |
| `suppressed`: ghosts render, no emitted series | S2, S5 |
| `both`: emitted + ghosts, visually separable | S3 |
| Doc-shape reader: legacy flat + new `{emitted,suppressed}` | S8 (spec) |
| `ST_SUPPRESSED_DOT` constants in shared visuals | S2/S3 visual + spec pins |
| Empty suppressed → no extra series, no crash | S7 |
| Specs per selector state + style + doc-shape | Automated evidence |

## Regression / smoke

- Chart-view: other indicator-menu toggles still work alongside the new
  row (toggle an indicator off/on with the row present)
- Sandbox: number + checkbox param controls still commit/prune
  overrides (`default-prune` parity — picking `emitted` clears the
  override)
- signal-detail embedded toolbar (when a host shows it) renders the row
  identically
- Card surfaces render prod-identical at default input (no selector UI)

## Verdict

Pending execution.

## Results log

- 2026-11-26 — UAT doc created; automated leg green (22,060/345 jest,
  tsc clean on scoped files).
- 2026-11-26 — manual leg: S1–S5, S7 PASS (user). S6 doc-corrected —
  `paramOverrides` only stores non-default keys, so the
  `st-zone-v1-uptick-dots` entry must be ADDED when absent; spec pin
  covers the migration itself. Refinement feedback: ghost alpha
  illegible → suppressed markers changed to **plus glyph, brightened
  family hue** (material accent tones; `ST_SUPPRESSED_DOT_MARKER_SHAPE
  = 'Plus'`, `markerShape` plumbed through `config.options` → e-series
  marker; Syncfusion 'Cross' renders an 'X' — 'Plus' is the '+' glyph);
  selector moved from the indicator-menu dropdown onto the toolbar
  pill group. Re-verified: 201/201 touched-suite tests green, tsc
  clean.
- 2026-11-28 — manual leg COMPLETE: S1–S7 + refinement pass all PASS
  (user). Ghost weight bumped to lineWidth 3 on final look. UAT
  Status → Complete; QA #1770 resolution pending.
