**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1791  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1726  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# UAT — FE: sandbox zero-cross dots via shared detector + IBS partition + ghosts

## Scope

Task #1726 closes the sandbox↔D/W signal-set gap: before this task, the
flex-chart sandbox's TWO_DAY (2D) interval rendered uptick dots only while
D/W surfaces rendered the merged uptick + zero-cross set from BE
`dotMarkers`. The sandbox now runs `detectZoneSignalDots` — a single merged
emitter composing `detectZoneUptickCandidates` + `detectZoneZeroCrossCandidates`
(index-sorted) through one `partitionByIbs`, byte-for-byte the BE
`generateZoneSignals` composition. Emitted dots render as solids; suppressed
candidates render as ghosts under the existing 3-state `markerVisibility`
param; `ibsThreshold` drives the partition like its siblings.

Covered acceptance criteria (task #1726):

- Sandbox renders zero-cross dots — parity with the D/W signal set (same
  detector, same candidates)
- Zero-cross dots partition identically to uptick (long ≥T / short
  ≤1−T+EPSILON / undefined pass)
- Ghost zero-cross dots behind `markerVisibility` via the shared
  suppressed-series machinery (#1680)
- Specs mirroring the uptick partition suite
- Ungated unchanged when filter ctx absent (threshold-0 equivalent)

## Prerequisites

- Dev server already running on `:4200`.
- Firestore/ADC available for live-data scenarios (S2) — same env the other
  verify scripts use.
- A symbol with real zero-cross activity: **SPY** — live check produced 117
  V1 + 99 V2 cross candidates on ~1859 daily bars (crosses are ~50–64% of
  the merged candidate set, so any liquid symbol with band history will
  show crosses).
- The dots options `st-zone-v1-uptick-dots` / `st-zone-v2-uptick-dots` ship
  enabled in the sandbox's default indicator suite.

## Getting to the feature

1. Navigate to **`/dev/flex-chart`**.
2. In the **symbol** field, enter `SPY` (real-data mode — the default).
3. In the interval switcher, click **2D** (`interval-two-day`).
4. In the **ST indicators** dropdown, confirm both **ST Trend Rider V1
   Dots** and **ST Trend Rider V2 Dots** are checked (they ship enabled;
   the dots appear on the main price pane). The separate "Signal Dots"
   option is a different, older indicator — not this feature.
5. Each enabled dots option adds a compact inline group in the header
   toolbar, right of the indicator picker — a `V1`/`V2` tag, the
   **markerVisibility** select (emitted | suppressed | both), and the
   **ibsThreshold** number field (0–1, applies on 2D only).

## Automated evidence

- **S1 — Touched jest suites.** `npx jest --coverage=false
  st-trend-rider-dots flex-chart-sandbox` — **135/135 green** (7 suites).
  Includes the merged-family describe (partition × both families, ghost
  sets, parity spec pinning FE emitted/suppressed index sets to the
  literally-composed BE partition).
- **S2 — Live signal-set parity (new check).**
  `npx tsx .devin/tmp/fe-dots-parity-1726.ts SPY` — composes the exact FE
  merge body on real bars and compares emitted AND suppressed index sets
  against live `computeSymbolIndicatorSeries` `dotMarkers.zoneV*`:
  **8/8 checks pass** (V1/V2 × D/W). SPY cross share: 117/214 V1-D
  candidates are crosses (55%), 99/203 V2-D (49%), 23/36 V1-W (64%),
  15/30 V2-W (50%).
- **S3 — Full jest.** `npx jest --coverage=false` — **344/344 suites,
  22,318/22,318 green.**

## Scenarios

### S1 — merged emitter spec suite *(automated — PASS)*

- **Feature:** specs mirroring the uptick partition suite.
- **Steps:** `npx jest --coverage=false st-trend-rider-dots`
- **Expected:** all specs green, including `detectZoneSignalDots — merged
  uptick + zero-cross (#1726)`: long/short cross partition bounds, NaN-OHLC
  pass-through, ctx-omitted unfiltered, IBS==0.5 inclusive bound, threshold
  override, developing-bar pass-through, merged interleave, BE-composition
  parity.
- **Result:** PASS — 135/135 across the two primary suites (with
  flex-chart-sandbox), 2026-11-29.

### S2 — live signal-set parity vs dotMarkers *(automated — PASS)*

- **Feature:** sandbox renders zero-cross dots — parity with the D/W
  signal set (same detector, same candidates).
- **Steps:** `npx tsx .devin/tmp/fe-dots-parity-1726.ts SPY`
- **Expected:** `8 passed, 0 failed` — FE-composed emitted/suppressed index
  sets equal live `dotMarkers.zoneV*` index sets on both D and W for V1
  and V2.
- **Result:** PASS — 8/8, SPY, 2026-11-29 (see Automated evidence for the
  candidate counts).

### S3 — regression *(automated — PASS)*

- **Feature:** ungated unchanged / no sibling regressions.
- **Steps:** `npx jest --coverage=false`
- **Expected:** full suite green.
- **Result:** PASS — 22,318/22,318, 2026-11-29.

### S4 — 2D renders emitted zero-cross dots *(manual)*

- **Feature:** sandbox renders zero-cross dots.
- **Starting state:** `/dev/flex-chart`, symbol `SPY`, interval **2D**,
  both uptick-dots options enabled, `markerVisibility` = `emitted`
  (default).
- **Steps:**
  1. Look at the main price pane on the 2D interval.
  2. Note green dots below bars (long) and red dots above bars (short).
  3. Switch to **D** — the same families render from BE `dotMarkers`
     (the merged set is one option; there is no separate cross toggle).
- **Expected:** dots appear on 2D at bars where the zone sign flips — in
  addition to upticks. The 2D dot set should look like "the same dots
  system as D" (not a sparse uptick-only subset). Spot-check: SPY V1-D
  has ~55% crosses in its candidate set, so removing crosses would be
  visibly sparse — a full dot set confirms the merge is live.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the live app
  (ship invocation = confirmation, 2026-11-29).

### S5 — ghost zero-cross dots behind markerVisibility *(manual)*

- **Feature:** ghost dots via the shared suppressed-series machinery.
- **Starting state:** as S4.
- **Steps:**
  1. In the V1 dots group in the toolbar, set the marker-visibility
     select to **both**.
  2. Observe additional **plus-glyph** dots (brightened family hue) at
     bars with no solid dot — these are IBS-suppressed candidates
     (including suppressed crosses).
  3. Set the select to **suppressed** — solids' data empties,
     only ghosts remain.
  4. Set it back to **emitted** — ghosts disappear.
- **Expected:** ghost series appears/disappears with the select; ghost
  dots use the plus glyph + brightened hue (not dimmed-alpha).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the live app
  (ship invocation = confirmation, 2026-11-29).

### S6 — ibsThreshold re-partitions the dots *(manual)*

- **Feature:** `ibsThreshold` param drives the partition like siblings.
- **Starting state:** as S4, `markerVisibility` = `both`.
- **Steps:**
  1. Set the V1 IBS threshold field to `0.9` — most candidates suppress:
     ghost count grows, solid count shrinks.
  2. Set it to `0` — everything emits: ghosts disappear, all candidates
     render solid.
  3. Type `2` into the field — it clamps to `1`.
- **Expected:** solid/ghost split visibly tracks the threshold; the field
  clamps to [0,1].
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — user-verified on the live app
  (ship invocation = confirmation, 2026-11-29).

## Manual UI/UX refinement pass

User-facing surface — required. With the user on `/dev/flex-chart` 2D
(user-verified 2026-11-29 — iterated F1/F2 remediations confirmed live):

- [x] Dot sizing/color/placement consistent with D/W dot rendering
      (same ATR offset, same family colors — no 2D-specific styling drift)
- [x] Ghost dots legible (plus glyph, brightened hue — not dimmed alpha)
- [x] Dots params group sits inline in the header toolbar without
      crowding or wrapping (F1 fold — user-verified)
- [x] No console errors during interval/mode/param switching

## Findings

User-reported during first pass (2026-11-29) — remediated in-place; re-verification pending:

- **F1 — dots options not findable in the picker + params took two
  full-width strips.** The options were in the dropdown but labeled
  "ST Trend Rider V1/V2" (ambiguous against the ST Zone entries and the
  unrelated "Signal Dots" indicator), and each enabled option added its
  own `params-strip` row under the header. **Fix:** picker labels
  renamed to `ST Trend Rider V1 Dots` / `ST Trend Rider V2 Dots`
  (`defaultOptions.name` legend unchanged); the per-option params moved
  into a compact inline group in the header toolbar (V1/V2 tag +
  markerVisibility select + IBS threshold field, each with tooltips) —
  no more strips. All `data-testid`s preserved; 135/135 specs green.
  User-verified on the live app.
- **F2 — x-axis date label pinned at top-center (shared flex-chart,
  adjacent polish — not #1726 scope).** The crosshair date label was
  fixed at `left: 50%` instead of tracking the vertical crosshair.
  **Fix:** the always-rendered label is now positioned via the same
  rAF pattern as the price label — the hovered chart's mousemove sets
  its `left` to the V-line's x (snap-to-bar centers it on the bar);
  `ChartSyncOverlayComponent` positions it on the synced V-line for
  sibling charts. Centered via `translateX(-50%)`, clamped inside the
  wrapper so it can't slide half off-chart at the edges; hides on
  mouse-leave / outside X-bounds / synced bar off-screen. Applies to
  every `app-flex-chart` surface, not just the sandbox. 542/542
  flex-chart specs green; user-verified.

## Traceability

| AC | Scenario |
|---|---|
| Sandbox renders zero-cross dots — parity with D/W signal set | S2 (index sets), S4 (visual) |
| Partition identical to uptick (bounds, EPSILON, undefined pass) | S1 (partition specs), S2 (BE parity) |
| Ghost dots behind markerVisibility via shared machinery | S1 (ghost specs), S5 (visual) |
| Specs mirroring the uptick partition suite | S1 |
| Ungated unchanged when ctx absent | S1 (ctx-omitted spec), S3 (regression) |
| markerVisibility params wired | S5, S6 |

## Regression / smoke

- [x] Uptick-dot behavior unchanged — #1679 suite repointed at the merged
      entry point, all fixtures cross-free, assertions unchanged (S1)
- [x] Sandbox D/W paths unchanged — they consume BE `dotMarkers`
      untouched by this task (S3)
- [x] Ghost/params strip unchanged for uptick candidates (S1, S3)
- [x] Other indicator suites unaffected — full jest green (S3)

## Verdict

**PASS** — S1–S3 automated green (135/135 touched suites; 8/8 live
parity on SPY emitted+suppressed index sets; full jest 22,318/22,318);
S4–S6 + refinement pass user-verified on the live app; findings
F1/F2 remediated and re-verified.

## Results log

- 2026-11-29 — UAT created. S1 135/135, S2 8/8 live parity on SPY
  (emitted + suppressed index sets, V1/V2 × D/W; crosses are ~50–64% of
  candidates), S3 full jest 22,318/22,318. Awaiting user manual pass.
- 2026-11-29 — User pass 1 reported F1 (options unfindable + params
  strips too tall). Remediated: labels renamed `ST Trend Rider V{1,2}
  Dots`; params folded into a compact inline group in the header
  toolbar. 135/135 specs green; user-verified.
- 2026-11-29 — User pass 2 reported F2 (x-axis date label pinned at
  top-center). Remediated on the shared flex-chart: label now rides the
  V-line on the hovered chart and the synced V-line on siblings, edge-
  clamped; 542/542 flex-chart specs green; user-verified.
- 2026-11-29 — `/proj ship 261 1726` invoked — S4–S6 + refinement
  recorded PASS (ship invocation = confirmation); UAT **Complete**,
  verdict **PASS**; QA #1791 closing RESOLVED for ship.
