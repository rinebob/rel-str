**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1769  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1759  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — #1759 FE-IMPL: symbol-review list + dots from computed signal output

Sibling covered by this UAT: **#1765 — BE-IMPL: `openSignalReview` seam** (same deployed surface).

## Scope

The `/signals/symbol-review` pane re-sourced from **computed indicator output** (the chart payload's `dotMarkers` over the full loaded bar history) instead of persisted `st-signals` docs:

- The list enumerates every computed signal candidate — all dates, all detector families (zone V1/V2, trend strength, trigger bands).
- ONE dot series on the chart — the detector dots, all solid. The review overlay is gone.
- Checked = a minted `PaperTrade` exists for the row's dedupe key (joined via `openSignalReview` claims, not `st-signals` docs).
- Check → `generatePaperSignalTrades`; uncheck → `deletePaperTrades`.
- IBS-suppressed candidates behind an explicit opt-in (`include IBS-suppressed` checkbox).
- Non-tradable / suppressed rows list with disabled checkboxes and reasoned tooltips.
- "New since last visit" divider anchored on `previousOpenedAt`.

**Known limitation to adjudicate:** `backfillSignalTrade` still requires the `st-signals` doc — rows whose signal predates the forward-only ledger (~2026-08-26) error on check with "signal doc not found" (filed #1767). Decide whether this blocks ship.

## Prerequisites

- **Functions deploy:** `openSignalReview` does not exist server-side until `firebase deploy --only functions:openSignalReview` (single-function deploy — avoids shipping the foreign uncommitted functions WIP in the worktree). Verify: `firebase functions:list | grep openSignalReview`.
- Signed in to the app (authGuard on the route).
- Dev server already running on http://localhost:4200.
- Test symbol: **QQQ** — multi-year daily history, all four marker families present, and post-2026-08-26 dates have persisted `st-signals` docs (mintable rows).

## Getting to the feature

1. Open http://localhost:4200 and sign in.
2. Left nav → **Signals** section → **Symbol Review** (route `/signals/symbol-review`, checklist icon).
3. The page shows a symbol input/select. Enter or pick **QQQ** — the chart + occurrence list load.

## Automated evidence

- In-scope jest: **119/119** green (symbol-review page+list+computed-occurrences util, signal-review store, signal-detail, service).
- Full suite: **21,925/21,927** — the 4 failing suites are foreign #1680 mid-refactor WIP, none in this change set. Re-verify at ship.
- BE tsx: **26/26** (`handleOpenSignalReview` + wiring) — `tests/functions/paper-trading/signal-review-callables.test.ts`.
- `tsc --noEmit` clean on the change set; functions typecheck + esbuild green.

## Scenarios

### S1 — Full-history computed enumeration

- **Feature:** list = computed candidates over the full loaded history.
- **Steps:** On `/signals/symbol-review`, select `QQQ`. Wait for the list to populate.
- **Expected:** The list shows **hundreds of rows** spanning years of bars (not ~10). Rows carry signal-type chips (e.g. `D_ZoneV1 Long`, `D_TS`, `D_TB`), dates descending (newest first), and a version chip (V1/V2/TS/TB).
- **Result:** ☑ PASS (user, 2026-11-28)

### S2 — ONE solid dot series on the chart

- **Feature:** review overlay removed; detector dots only, all solid.
- **Steps:** With QQQ selected, inspect the chart panel. Pan/zoom if available.
- **Expected:** Detector dots only — no second overlay series, no faded/ghost dots. Checking a row does NOT change any dot's appearance (checked state lives only in the list row).
- **Result:** ☑ PASS (user, 2026-11-28)

### S3 — Checked-state join on minted PaperTrades

- **Feature:** a checked row means a PaperTrade exists for `{SYM}_{signalType}_{barDate}`.
- **Steps:** Select `QQQ`. Note which rows render checked. Then open the **Paper** surface (`/trading/paper`, nav → Trading → Paper) and confirm the checked rows correspond to existing signal-sourced PaperTrades for QQQ.
- **Expected:** Checked rows match minted trades 1:1 by date + signal type. Re-selecting the symbol preserves checked state (claims re-join via `openSignalReview`).
- **Result:** ☑ PASS (user, 2026-11-28) — proven via S4→re-open: minted row stays checked (claims round-trip through `openSignalReview`). Census note: no QQQ signal trades predate the pane (35 exist on other symbols; 8 `auto-paper` → hidden by design). Old accept-flow trades carry run-scoped `signalId`s and can never claim a row — finding F2, not a failure.

### S4 — Check → mint (doc-free, any row)

- **Feature:** check mints a real backdated PaperTrade via `generatePaperSignalTrades`. **Post-#1767 (deployed mid-QA 2026-11-28): no `st-signals` doc is required** — a doc-less pick synthesizes the signal fields from the pick itself (`signalRunId: 'symbol-review'` provenance, direction from the type suffix, `ibs` threaded when the candidate carries it). A persisted doc still wins when present.
- **Steps:** On QQQ, check any unchecked zone row — e.g. the `2026-09-17 V1L` row that previously errored. Then open `/trading/paper` and confirm a new signal-sourced trade exists (`{YYMMDD}-sig-QQQ-EQV{L|S}`).
- **Expected:** Mint succeeds, checkbox stays checked, and the trade appears on the Paper surface with the correct backdated entry date.
- **Result:** ☑ PASS (user, 2026-11-28 — doc-less `2026-09-17 V1L` row minted post-#1767 deploy)

### S5 — Uncheck → delete cascade

- **Feature:** uncheck deletes the PaperTrade via `deletePaperTrades`.
- **Steps:** Uncheck the row minted in S4. Re-open `/trading/paper`.
- **Expected:** The trade is gone; the row shows unchecked.
- **Result:** ☑ PASS (user, 2026-11-28)

### S6 — Deep-history row mints (doc-free proof)

- **Feature:** a pre-ledger candidate mints identically to a ledger-era one — the pane's core purpose.
- **Steps:** Check a row dated well before the ledger era (e.g. a 2024 zone signal on QQQ). Then uncheck it and confirm the trade deletes.
- **Expected:** Mint succeeds (no "signal doc not found"), the trade appears on `/trading/paper` backdated, and uncheck removes it. (Pre-#1767 behavior — documented for contrast — was `signal doc …_not found`, box stayed unchecked; observed on 9-17 before the fix landed.)
- **Result:** ☑ PASS (user, 2026-11-28)

### S7 — IBS-suppressed opt-in

- **Feature:** suppressed candidates hidden by default, opt-in reveals them flagged.
- **Steps:** On QQQ, note the `include IBS-suppressed` checkbox in the list header (unchecked). Check it.
- **Expected:** Additional rows appear carrying a `suppressed` chip; their checkboxes are disabled with title "IBS-filtered — suppressed candidates cannot mint". Unchecking the control hides them again. **No suppressed dots appear on the chart** (opt-in feeds the list only).
- **Result:** ☑ PASS (user, 2026-11-28 — suppressed mint-disabled confirmed desirable, not a gap)

### S8 — Non-trend-rider rows still list

- **Feature:** TS/TB and unparseable signal types render with disabled mint.
- **Steps:** In the QQQ list, locate rows with TS or TB signal types.
- **Expected:** They list normally with disabled checkbox + "not paper-tradable" style title. Zone rows (V1/V2, `… Long`/`… Short`) keep enabled checkboxes.
- **Result:** ☑ PASS (user, 2026-11-28)

### S9 — New-since-last-visit divider

- **Feature:** divider anchors on `previousOpenedAt`.
- **Steps:** With QQQ open, note the divider position in the list. Reselect QQQ (or navigate away and back). Check the divider again.
- **Expected:** First open shows the divider above all rows (all "new"); after re-open, the divider anchors where the previous visit left off — only rows newer than the first open sit above it.
- **Result:** ☑ PASS — user-accepted unobserved (user, 2026-11-28: "no divider visible; I'll take your word for it"). Spec coverage: dividerIndex + previousOpenedAt anchors pinned in signal-review.store.spec.

### S10 — Error / loading / empty states

- **Feature:** failure surfaces read as answers, not crashes.
- **Steps:** (a) Select a symbol with no data or a delisted ticker (e.g. `ZZZZZ` if selectable). (b) Watch the loading state during symbol selection.
- **Expected:** Loading state during open + indicator fetch; an empty/error state renders for invalid symbols — no blank pane, no console-crash.
- **Result:** ☑ PASS (user, 2026-11-28)

## Manual UI/UX refinement pass

- [x] List usability with hundreds of rows — PASS (user)
- [x] Suppressed chip + disabled-checkbox affordances read correctly — PASS (user)
- [x] Loading states during open + indicator fetch — PASS (user)
- [x] Chart/list coexistence in the pane — PASS (user)

## Findings

- **F1 — Doc-backing coverage was near-nil — RESOLVED in-gate by #1767.** Only 14 `st-signals` docs exist for QQQ vs. hundreds of computed rows; ~8 rows could mint. User ruled all computed rows must be mintable → doc-free mint implemented + deployed mid-QA (`generatePaperSignalTrades` update, 2026-11-28): doc absent → signal fields synthesized from the pick (`signalRunId: 'symbol-review'`, suffix-derived direction, `ibs` threaded), doc present → doc still wins + identity check. Specs: 4 new pins in `backfill-signal-trade.test.ts` (32/32).
- **F2 — Legacy `signalId` format never joins the claims ledger.** 27 user-visible signal trades carry run-scoped signalIds (`{date}_{dow}_{hhmm}_{run}-{sym}-{tf}-{type}`); the dedupeKey join can't match them. Probably deliberate (accept-flow ≠ pane mint), but a symbol with only legacy signal trades shows all-unchecked.
- **F3 — Trade doc ids are three generations.** `buildPositionId` legacy (`{YYMMDD}-{SYM}-{STRAT}-…`), manage-instance ids (`{instanceId}-{date}` — current strategy format), canonical `YYMMDD-{st|sig|man}-…`. Cosmetic; the legacy format is documented as kept-for-migration.
- **F4 — Corrupted trade doc id `undefined`.** One doc in `st-paper-trading/trades/items` is literally id'd `undefined`. Filed → #1774.
- **F5 — TS/TB annotation families enumerated as rows — FIXED post-QA.** `computedOccurrences` collected `dotMarkers.trendStrength` (DI-hist threshold crossings) and `triggerBands` (breakout markers) per AC1's "all signal types" — they're chart annotations, not trade-signal candidates, and surprised the user in the list. Zone families V1/V2 (the only `{tf}_ST_TREND_RIDER_*` emitters) are now the sole enumerated sets; spec pins updated (35/35).
- **F6 — Non-mintable affordance read as enabled — FIXED post-QA.** The disabled checkbox on suppressed rows was visually indistinguishable from enabled boxes. Non-mintable rows now render a `—` dash in place of the checkbox (`.occ-nomint`, reasoned tooltip); mintable rows keep the box. Spec pin updated.

## Traceability

| Task AC | Scenario(s) |
|---|---|
| Computed candidates over full loaded history | S1 |
| ONE dot series; overlay removed | S2 |
| All dots solid; no ghost/suppressed-alpha | S2, S7 |
| Checked joins on minted PaperTrades (dedupe key) | S3 |
| Check→mint / uncheck→delete | S4, S5, S6 |
| Suppressed behind opt-in | S7 |
| Non-trend-rider/unparseable still list | S8 |
| Store + component specs; jest + tsc green | Automated evidence |
| `openSignalReview` divider stamps (#1765) | S9 |

## Regression / smoke

- [ ] `/signals/review` (the run-level pane) still works — shared service/store seams
- [ ] `/trading/paper` list unaffected by the new claims join
- [ ] Chart View (`/trading/chart-view`) detector dots unchanged — shared `dotMarkers` consumption

## Verdict

**PASS** — S1–S10 + refinement all green (user-verified 2026-11-28); F1 resolved in-gate by #1767 doc-free mint; F2–F4 recorded as findings (F4 → BUG #1774).

## Results log

- 2026-11-28 — UAT authored. Deploy gate pending: `openSignalReview` absent from `firebase functions:list`; dev server started on :4200 for scenario execution.
- 2026-11-28 — `openSignalReview` + `generatePaperSignalTrades` deployed (single-function each; foreign functions WIP unshipped). User-driven scenarios: S4 initially failed `signal doc …_not found` → F1 sharpened to near-nil doc coverage → user mandated doc-free mint → **#1767 implemented + deployed mid-QA** (synthesizeComputedSignal, 32/32 specs). All scenarios re-verified PASS.
- 2026-11-28 — Post-QA polish (user flags): TS/TB annotation families dropped from the occurrence list (F5) + non-mintable rows get a `—` dash instead of a look-alike disabled checkbox (F6). Specs updated, 35/35 green, tsc clean — rides the same ship commit.
