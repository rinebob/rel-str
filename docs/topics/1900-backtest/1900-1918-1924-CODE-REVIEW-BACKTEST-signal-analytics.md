**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1918  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1924  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Code Review — Task #1924: FE flex-chart-sandbox Chart|Signals view mode (Phase 3)

## Scope

- `src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.ts`
  (modified, +9) — `SignalHistogramComponent` import + `viewMode`
  signal + `setViewMode`
- `src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.html`
  (modified, +20) — header view-mode button group + `@if/@else` region
  swap wrapping the entire post-header chart region
- `src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.scss`
  (modified, +5) — `app-signal-histogram` flex rule mirroring
  `app-flex-chart`
- `src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.spec.ts`
  (modified, +45) — `MockSignalHistogramComponent` + stub-swap entry +
  3 view-mode specs

Review basis: IMPL-FE §Module 3 (mode host) + TEST-FE §sandbox
bullets + task #1924 acceptance criteria. Three axes run inline —
review sub-agents unavailable in this session (no API providers).

## Verdict

**PASS** — zero blocking findings (critical/major); three nits
documented. Two converging passes: pass 1 surfaced the host-sizing
need (handled in-loop) and the flat `@if` wrap (kept deliberately);
pass 2 re-checked every AC against the real diff and the spec diff.

## Axis 1 — Standards (repo conventions)

Holds on every check:

- OnPush component; `viewMode` is a plain `signal` + `setViewMode`
  setter — verbatim `dataMode`/`setDataMode` shape (the file's own
  convention).
- Toggle group is the `mode-real`/`mode-synthetic` pattern verbatim:
  `.interval-btns`, `role="group"`, `aria-label`, `type="button"`,
  `data-testid`, `[class.active]`, `(click)` handler.
- Region swap wraps the full post-header region (zigzag strip, debug
  readout, spinner/error, `app-flex-chart`) in a single
  `@if (viewMode() === 'chart')` with the histogram in `@else` —
  matches IMPL-FE §3 "chart region wraps in @if; histogram in the else
  branch" and its "no coupling" boundary (the store is only
  instantiated when the component renders in Signals mode).
- Spec uses a spec-local `@Component` stub with decorator metadata per
  the AGENTS.md hoisting rule; stub-swap via
  `TestBed.overrideComponent` mirrors the existing FlexChart swap.
- `app-signal-histogram { flex: 1; min-height: 0; display: block; }`
  mirrors the `app-flex-chart` host rule and the
  `app-options-contract-chart` precedent — without it the else-branch
  host collapses in the flex column.
- File sizes: sandbox .ts +9 (693), spec +45 — deltas trivial.

Findings:

- **NIT** — `resetSettings()` does not return `viewMode` to `'chart'`.
  Defensible: Reset restores *persisted settings* and `viewMode` is
  deliberately session-only (not in the settings blob) — but a user in
  Signals mode who hits Reset keeps the histogram surface while every
  other control reverts. Logged; revisit only if QA surprises.
- **NIT** — symbol/interval/indicator header controls stay live in
  Signals mode; typing a symbol still fires `loadBars$` behind the
  histogram. Matches IMPL-FE "in Signals mode they're irrelevant", and
  disabling them would be extra wiring — recorded as known.
- **NIT** — the `@if` wrapper's contents are not re-indented (flat
  wrap). Diverges from the file's other `@if` blocks but keeps the
  functional diff readable; a formatter pass could normalize later.

## Axis 2 — Spec conformance (task ACs vs TEST-FE)

| AC | Evidence |
|---|---|
| `view-signals` toggles to histogram; `view-chart` restores chart | `view-signals swaps the chart region…` + `view-chart restores…` specs — asserts `mock-signal-histogram` present, `mock-chart` + `debug-readout` absent, and restoration |
| Toggle follows `mode-real`/`mode-synthetic` pattern + testids | verbatim pattern clone (checked line-by-line); `view-mode buttons toggle the active class…` spec asserts initial `chart` active + flip |
| Existing specs pass unmodified | 47 prior specs untouched (only additive edits: import, mock class, one stub-swap line, 3 new specs) — 50/50 green |
| Real-data eyeball (soft) | dev server verified serving route 200 + committed asset 200 (3,255,515 B); user eyeball checklist handed off at implement end; formal eyeball items live in this task's QA |

TEST-FE §sandbox bullet — "mode toggle swaps regions —
`view-signals` → histogram rendered, chart region hidden; back to
`view-chart` → chart restored" — covered by the two region specs.

## Axis 3 — Thermo-nuclear (architectural stress)

- **No store coupling** — `SignalHistogramStore` is `providedIn: root`
  but only `inject`ed inside `SignalHistogramComponent`, which
  instantiates solely in the `@else` branch. Chart mode never touches
  the store or fetches the 3.2 MB asset — the toggle is genuinely
  zero-cost until used.
- **No lifecycle leaks** — toggling destroys `app-flex-chart` and
  recreates it on return; inputs (`chartData`, `config`) are
  signal-derived so the recreated chart restores identically. Internal
  flex-chart viewport state resets — acceptable for a dev-mode switch.
- **Bundle impact** — `SignalHistogramComponent` pulls Syncfusion
  ChartModule into the sandbox's lazy chunk; correct place (the
  surface is the sandbox page itself), no eager-bundle pollution.
- **Signal-only view state** — no store mutation in the view layer;
  `viewMode` is local UI state, honestly typed
  `'chart' | 'signals'`.

## Test results

- `npx jest src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.spec.ts --coverage=false` — **50/50 green** (47 prior + 3 new).
- Full suite — **361/361 suites, 23,875 tests** (this session).
- `npx tsc --noEmit` — no errors in the changed files (remaining errors are pre-existing foreign files in the shared tree).

## Deviations from plan

- None. The build matches IMPL-FE §Module 3 literally — including the
  deliberate non-persistence of `viewMode` (plan specifies
  `signal<'chart'|'signals'>('chart')`, i.e. not in the settings
  blob); a code comment records the decision.

## Follow-ups (non-blocking)

- QA eyeball items (carried from QA #1944 + this task's AC4): real
  `point.x` → category date on the real chart, scrollbar pan + label
  thinning over ~1,839 categories, grouped dual-direction columns,
  ~3.2 MB asset load cost, ejs-chart height fill inside the new
  `flex: 1` host (`options-contract-chart` binds `[height]`
  explicitly; the histogram doesn't — verify the chart fills, not
  collapses to a default).
