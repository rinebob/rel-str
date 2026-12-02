**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #1648  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1805  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# Code Review — #1805 FE-IMPL: signal reject flow + go-to date + row-to-chart navigation on /signals/symbol-review

## Verdict: PASS

Three-axis review (Standards + Spec + Thermo-nuclear), two converging passes. 2 majors found in pass 1 — both remediated in-gate; pass 2 surfaced 2 fresh defects introduced by the remediation itself (rejected-ghost merge, suppressed-stream double-count) — also remediated and spec-pinned. No criticals, no majors outstanding.

## Scope

| Area | Files |
|---|---|
| Contracts | `shared/paper-trading-contracts.ts` — `SignalRejectionDoc`, `SetSignalRejection{Request,Response}`, `OpenSignalReviewResponse.rejections`, `SignalReviewComputedOccurrence.rejected` |
| Collections | `shared/st-collections.{ts,spec.ts}` — `StPaperTradingKind.SIGNAL_REJECTION` → `signal-rejections` anchor (rules wildcard `{anchor}` already covers it) |
| BE callable | `functions/src/paper-trading/signal-review-callables.ts`, `functions/src/index.ts`, `tests/functions/paper-trading/signal-review-callables.test.ts` — `listRejections` dep, `handleSetSignalRejection`, `setSignalRejection` onCall |
| Store | `signal-review.store.{ts,spec.ts}` — `rejections` on open record, `disposition` stamped post-patch in the join, `visibleOccurrences` 4-way filter, `toggleReject`, cross-pending guards, hoisted pending/error closures |
| Occurrence list | `occurrence-list.component.{ts,html,scss,spec.ts}` — reject button, `.rejected` shading, row-click nav emit, cross-disable affordances |
| Dot pipeline | `utils/chart-indicators/{base-indicators,chart-indicators}.{ts,spec.ts}` — `DotDisposition`, `dotDispositionKey`, `partitionByDisposition`, `addAcceptedDots` ring, `addRejectedDots` cross ghost, `markerSize` seam |
| Flex chart | `flex-chart.{types,component.ts,component.html,component.spec.ts}`, `services/chart-lifecycle-facade.service.ts` — `goToIndex`/`goToDate`/`goToXIndex`, `markerSize` binding |
| Signal detail | `signal-detail.component.{ts,spec.ts}` — `dotDispositions` input → daily extras, `navigateToBarDate` (daily cell), `goToActiveChartDate` (active cell) |
| Page | `symbol-review.component.{ts,html,scss,spec.ts}` — `.occ-filter` select, go-to-date control, `onReject`/`onRowNavigate`/`onGoToDate`, `dotDispositions` computed |

Foreign session (#1799 iv30 overlay) touches `flex-chart.component.ts`, `base-indicators.ts`, the `chart-indicators.ts` barrel, `signal-detail.component.ts`, and `constants.ts` (foreign `PROMOTE_TO_TRACKED`) — excluded from this review; hunk-granular staging required at ship.

## AC accounting (Spec axis)

| AC | Verdict | Evidence |
|---|---|---|
| 1. Go-to-date positions the active chart at nearest bar; out-of-range documented | met | `.list-tools` date input → `onGoToDate` → `SignalDetailComponent.goToActiveChartDate` (active cell, pager parity) → `FlexChart.goToDate` — `findIndex(b.date >= date)` lands a between-bars/weekend date on the next session's bar, off-end clamps to bound; fully-visible window is a documented no-op |
| 2. Reject persists (BE record), rejected leave default view, dots stop emitting | met | `SIGNAL_REJECTION` anchored kind (`st-paper-trading/signal-rejections/items/{signalDedupeKey}`), `setSignalRejection` callable idempotent doc-id write/delete, `toggleReject` confirmed-not-optimistic + `confirmedPatches`, default `undecided` filter drops the row, `partitionByDisposition` pulls the dot out of the emitted series |
| 3. 4-way filter + distinct shading + composes with IBS toggle | met | `.occ-filter` select (Not determined/Accepted/Rejected/All) → `occurrenceFilter` → `visibleOccurrences` on the join-stamped `disposition`; `.checked` primary vs `.rejected` error-container fills; filter runs after the suppressed opt-in (candidates feed the join, filter rides the join) |
| 4. Accepted backing highlight + rejected cross marker, legible at pane size | met | `-accepted` Circle sibling inserted BEFORE the emitted series (halo under the real dot, `markerSize` seam), `-rejected` Cross ghost in suppressed-grey (`lineWidth: 3`) — same glyph family as IBS-suppressed |
| 5. Row click pans + highlights; single + triple; target documented | met | `onRowNavigate` → `snappedBarDate` (`.bar-hit` ring on every same-bar row) + `navigateToBarDate` → DAILY cell (row grain; documented on the method + the dead-window no-op) |
| 6. Specs: rejection persist + filter + dot conversion + nav; jest + tsc green | met | 37/37 callable tsx (incl. claim-refusal + trim), 167 focused jest, tsc app+spec clean |
| 7. Picker width reduction | met | row gap 6→4, date col 96→80px, side padding→8px, `.list-tools` wraps, pane 340→300px |

## Findings — all remediated in-gate

### Pass 1

| # | Severity | Axis | Finding | Remediation |
|---|---|---|---|---|
| 1 | major | TN | **Concurrent mint+reject race** — confirmed-not-optimistic rows don't flip disposition mid-flight, so a row could mint while a reject is in flight (and vice versa), landing claim + ruling on one occurrence | Cross-pending guards in both mutators (`signal-review.store.ts:445-447,497-499`), cross-disable in the list template (checkbox `isRejectPending`, reject btn `isPending`), and the server-side floor: `handleSetSignalRejection` refuses `failed-precondition` when a PaperTrade claims the dedupe key (`signal-review-callables.ts:291-297`). Specs: BE claim-refusal, list cross-disable ×2, store cross-pending ×2 |
| 2 | major | TN | **Tri-state disposition derived twice** — store join, page `dotDispositions`, and `partitionByDisposition` each re-derived accepted/rejected/undecided; a drift silently mis-renders. Suppressed dots also bypassed the partition — a rejected suppressed dot kept the suppressed 'Plus' ghost instead of the 'X' | `disposition` stamped once post-patch in the occurrences join (`checked` wins over `rejected`); `visibleOccurrences` + page `dotDispositions` both read it; suppressed streams partition too — rejected suppressed dots join the shared 'X' ghost |
| 3 | minor | Std + TN | Disposition key built in two places with different orders (`${signalType}|${d}` page-side vs `${d}|${signalType}` lookup-side — a real mis-render bug found by the review, not just duplication) | `dotDispositionKey(d, signalType)` exported from `base-indicators`, re-exported via the barrel; both sites call it |
| 4 | minor | Std | Pending/error bookkeeping closures duplicated between `toggle`/`toggleReject` | `withMethods` factory → body with hoisted `setRowPending`/`setRowError`/`patchRow`; `dropKey` module-level |
| 5 | minor | Std | `handleSetSignalRejection` keyed on untrimmed `signalType` — stray space lands a doc the join can't resolve | `trimmedType` before `signalDedupeKey` (mint-sibling parity); spec: padded input lands the same doc |
| 6 | minor | Spec | `res.rejections` unguarded — an open response predating the field's deploy throws into `openError` | `?? []` + comment (functions deploy before FE); spec pins the disjoint-`rejections` shape |
| 7 | minor | Std | Rejection doc contract minimal (no kind/id/stamps) — invisible to console debugging | `SignalRejectionDoc` self-describing (`kind`, `id`, `symbol`, `signalType`, `barDate`, `rejectedAt`, `rejectedBy`, `createdAt`, `updatedAt`); deliberately outside the `PaperTradingDoc` union (documented why) |
| 8 | minor | Spec | `dotDispositions` input → extras → config never asserted end-to-end | New `curation dispositions` describe in signal-detail spec — drives the real `responseFor` → `addChartExtras` → daily config path |
| 9 | minor | Std | Nav methods silent about the unmounted-chart window | JSDoc on `navigateToBarDate`/`goToActiveChartDate` — no-ops while `viewChildren` is empty; `.bar-hit` still lands; queuing rejected as not worth the state |
| 10 | nit | Std | `options.color` redundant — scatter uses `pointColorMapping` | Dropped; accent rides on each point (`addAcceptedDots`/`addRejectedDots` both map `color` onto points) |
| 11 | nit | Std | `.rejected` SCSS comment claimed the state unreachable | Corrected — guards make checked+rejected unreachable, not rejected itself |
| 12 | nit | Spec | `as Promise<void>` casts on the rejection dep fetches | Dropped — the prod deps return the real types |

### Pass 2 — 2 new findings (remediation regressions)

The serial re-check caught two defects introduced by the pass-1 remediation itself:

| # | Severity | Finding | Remediation |
|---|---|---|---|
| 13 | major | **`addRejectedDots` replaced instead of merging** — the emitted and suppressed blocks both write the `-rejected` sibling id; the suppressed block's `filter(i => i.id !== cfg.id)` wiped the emitted stream's ghosts. The new wiring spec caught it (`rejected.data` length 1, expected 2) | `addRejectedDots` merges into an existing same-id config (`base-indicators.ts:240-247`); JSDoc documents why this builder alone merges |
| 14 | moderate | **`[...p.emitted, ...p.accepted]` double-counted** — `accepted ⊆ emitted` in `partitionByDisposition`, so accepted suppressed dots appeared twice in the Plus ghost | Both suppressed blocks pass `p.emitted` (`base-indicators.ts:369,374`) |

Plus one spec-seam fix (HTML comments inside `<input>`/`<button>` opening tags — JIT parse failure; moved outside) and a stale contract comment ("dots stop rendering" → "leave the emitted series, rendered as 'X' ghosts").

## Deferred (documented, not blocking)

- **`addAcceptedDots`/`addRejectedDots`/`addSuppressedDots`/`addUptickDots` share ~80% structure** — consolidating to one parameterized sibling-builder is the right shape, but the merge-vs-replace semantics found in pass 2 make the naive merge risky; flagged for a cleanup task.
- **Nav during the unmounted-chart window is a silent no-op** — documented on the methods; queuing the target needs state not worth the complexity for the brief window.
- **File-size sprawl** — `signal-review.store.ts` and `signal-detail.component.ts` keep growing per task; same deferred note as #1802's review.

## Test results

- Focused: signal-review-callables 37 tsx, store 45, page 46, occurrence-list 16, signal-detail 35, base-indicators 15 — **all green**
- Full suite: **22,520 pass / 2 fail** — both resolved: `st-collections.spec.ts` kind-set pin updated for the new anchor (expected); `manage-exit-scan-pass` options-strategy flake (Google oauth fetch — foreign to this change, 44/44 on retry)
- `tsc --noEmit`: clean on `tsconfig.app.json` + `tsconfig.spec.json`
- functions esbuild: clean
