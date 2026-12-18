**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #1997  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Domain:** INDICATOR-LIB  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# PRD: Persist All Signal Candidates

## Problem Statement

Every detected signal candidate currently passes through `partitionByIbs` (`shared/st-signal-filter.ts`) before persistence. Only the `emitted` half becomes `st-signals` docs; the `suppressed` half — candidates whose signal-bar IBS failed the directional threshold — reaches the `dotMarkers` payload for display but is **never persisted**. That makes suppression a permanent, lossy exclusion at the data layer: symbol-review history, the multi-day lookback enumeration, and any signal-success analysis cannot see what was filtered out.

The suppression verdict itself is also unproven: measured win/loss ratios for emitted vs suppressed signals are approximately equal, so the mechanism currently discards data for no demonstrated benefit. Suppression is being **deferred as a mechanism** — revisited later with real outcome data — not merely moved to another pipeline stage.

## Solution

Remove suppression from the **persistence** path: every detector candidate is written to `st-signals` as a normal doc, indistinguishable from today's emitted docs — no suppression verdict, flag, or status is stamped (the mechanism is too immature to permanently record its findings). Each doc keeps the signal bar's `indicators.ibs`, plus a new `indicators.ibsVersion` provenance scalar so docs remain comparable across the planned IBS calc change.

The **display** path is unchanged: `partitionByIbs` still splits candidates for the `dotMarkers` payload exactly as today — the `{ emitted, suppressed }` arrays stay populated, the 3-state zone-marker toggle keeps working, and suppressed candidates still render as ghost dots behind the 'suppressed'/'both' pills. Suppression thus survives purely as a display classification over the live payload, never as a data-layer exclusion. Because visual output is identical to today, the Pine mirror requires **no change** — BE/FE/Pine parity holds automatically.

## System Context

```mermaid
flowchart LR
  subgraph shared["shared/ — canonical engines"]
    DET["ZoneSignalCandidate detectors<br/>(uptick, zero-cross)"]
    ANN["partitionByIbs<br/>(unchanged — emitted + suppressed,<br/>ibs attached to each)"]
    DET --> ANN
  end
  ANN -->|"emitted ∪ suppressed"| EMIT["emitZoneSignals<br/>→ ZoneSignal records"]
  ANN -->|"emitted/suppressed arrays<br/>(as today)"| DM["dotMarkers payload<br/>(unchanged)"]
  EMIT --> SS[("st-signals")]
  DM --> FE["FE chart dots + ghost toggle<br/>(unchanged)"]
  DM --> PINE["Pine mirror<br/>(unchanged — parity preserved)"]
  SS --> CONS["Consumers: signal-review,<br/>multi-day lookback,<br/>histogram corpus"]
  SS -.->|"dormant coupling — see notes"| AP["auto-paper ingest<br/>(st-config/autoPaper enabled:false)"]
```

## User Stories

### US-1 — Complete signal corpus

As a signal analyst, I want every detected candidate persisted to `st-signals` so that history, review, and analysis surfaces reflect the complete set of what the detectors fired — including candidates the old filter would have hidden.

*Acceptance criteria:*
- A run that detects N candidates writes N `st-signals` docs (one per `{symbol, barDate, signalType}`), regardless of the signal bar's IBS.
- Candidates that would previously have been suppressed (long with `ibs < threshold`, short with `ibs > 1 − threshold`) produce docs identical in shape to emitted ones — same fields, same lifecycle (`INTERIM`/`CONFIRMED`), same upsert semantics.
- No doc carries a suppression verdict, flag, or status field.

### US-2 — Suppressed signals still inspectable in the UI

As a chart user, I want to keep viewing which candidates the IBS filter would have suppressed via the existing zone-marker toggle pills — rendered as ghost dots exactly as today — even though those same candidates now also persist as ordinary `st-signals` docs.

*Acceptance criteria:*
- The `dotMarkers` payload still carries populated `{ emitted, suppressed }` arrays — identical classification to today.
- The 3-state visibility selector behaves identically: `emitted` default, ghost dots under `suppressed`/`both`.
- The Pine mirror needs no change — web and Pine visual output remain identical (parity-audit contract still passes).

### US-3 — Provenance for a future revisit

As a future suppression researcher, I want each doc to carry the signal bar's `ibs` and the version of the algorithm that computed it so I can re-derive and evaluate a refined suppression mechanism against the full corpus later.

*Acceptance criteria:*
- Every new `st-signals` doc carries `indicators.ibs` (number, or `null` when IBS is unavailable) and `indicators.ibsVersion` (integer).
- Historical docs keep whatever `ibs` they were written with; nothing is backfilled or restamped.

## Implementation Decisions

### Emission pipeline

- `partitionByIbs` stays as the single shared partition point — every surface still flows through it (a new detector cannot bypass it). The **display consumers keep using the partition** exactly as today.
- The **record consumer stops discarding**: `emitZoneSignals` (`functions/src/st-cloud-function/strategies/signal-detection.ts`) maps `emitted ∪ suppressed` to `ZoneSignal` records instead of `emitted` alone — the minimal change that completes the corpus.
- `toZoneSignal` also stamps `indicators.ibsVersion` (integer, starting at `1`) beside the already-written `indicators.ibs`.
- Doc id / upsert / `status` lifecycle are unchanged — a candidate at a given `(symbol, barDate, signalType)` is either a doc or not; the emitted/suppressed split is a per-bar property of one candidate, so no id collision can arise.
- No suppression verdict, flag, or status on the doc — the record path deliberately does not persist which half a candidate came from; re-derivation from `ibs` + `direction` + threshold remains possible offline if ever needed.

### Display payload

- `dotMarkers` is **completely unchanged** — same `{ emitted, suppressed }` arrays, same classification, same marker fields (including per-dot `ibs`).
- The `ZoneMarkerVisibility` selector, `showSuppressedSignals` config, and suppressed-ghost rendering stay live — the suppressed pill keeps answering "which of these would the filter have hidden?"

### Pine parity

- **No Pine change required** — `rb-st-zones.pine`'s IBS filter/ghost rendering stays as-is because BE/FE visual output is byte-for-byte the same as today. The parity-audit contract continues unchanged.

### Conventions

- `AGENTS.md`'s "IBS filter is a structural pipeline stage" convention is updated at ship time: the partition remains the single shared stage, but it no longer gates persistence — it classifies for display only.
- `CONTEXT.md` already updated: `IBS`, `IBS Availability`, `IBS-Suppressed Signal` — suppressed signals now persist and still render as ghosts; the concept narrows to a display classification.

### Dormant coupling — auto-paper ingest

- `stAutoPaperIngest` reads `st-signals` and opens paper trades. It is config-gated and **currently disabled in prod** (`st-config/autoPaper.enabled: false`), so this change has no live trading effect. If it is ever re-enabled, it will ingest the now-complete corpus — including signals the old filter would have suppressed. That is an accepted consequence of "a signal is a signal"; refining that behavior belongs to the future suppression revisit, not this thread.

## Testing Decisions

### Shared / BE

- `st-signal-filter.spec.ts`: **unchanged** — partition semantics (threshold, EPSILON, pass-through) are untouched; only a spec asserting the partition still exists as the single classification stage, if not already covered.
- `signal-detection` specs: previously-suppressed fixtures now also produce `ZoneSignal` records; record count = emitted + suppressed; `ibsVersion` stamped on every record.
- Pine parity-audit: unchanged — display output is identical by construction.

### Verify

- Post-deploy verify script (read-only prod census): `st-signals` docs written after the change include candidates with `ibs` below the old long threshold / above the old short threshold — proof the emit path is complete — and all new docs carry `ibsVersion`.

## Out of Scope

- Any suppression verdict, flag, status, or suppressor identity on the `st-signals` doc.
- Filtered/"strategy view" read surfaces or shared re-derivation helpers (e.g. `isSuppressedByIbs`) — the dotMarkers payload already classifies for display; nothing else needs re-deriving.
- Backfill of historical suppressed candidates — forward-only; the pre-change corpus stays emitted-only.
- Any change to the `dotMarkers` payload, the visibility selector, ghost rendering, or the Pine mirror — all deliberately untouched.
- Refining or replacing the suppression algorithm itself (a future thread, informed by this corpus).
- Auto-paper ingest behavior on re-enable (noted under dormant coupling).

## Technical Context

- New docs are indistinguishable from emitted docs — every `st-signals` reader sees the widened corpus immediately. Note the subtle consequence: a doc and a ghost dot can describe the same candidate — the doc is persisted fact, the ghost is a display classification; nothing on the doc says which side of the partition it came from.
- The `dotMarkers` payload and all chart surfaces are unaffected — the visible change is confined to `st-signals`-driven surfaces (review lists, history, lookback, analysis), which gain the previously-invisible half of the corpus.
- `indicators.ibs` may be `null` on docs where IBS was unavailable at write time (developing bars, missing OHLC) — unchanged semantics.
- The multi-day lookback and signal-success analysis gain the previously-invisible half of the corpus, which is the motivation.

## Further Notes

### Prior art / references

- `shared/st-signal-filter.ts` — `partitionByIbs`, unchanged: still the single classification stage for display; the record path now consumes both halves.
- `functions/src/st-cloud-function/strategies/signal-detection.ts` — `emitZoneSignals`, the single emit composition and the only behavior-changing seam.
- `docs/topics/261-indicator-lib/261-1672-1727-DECISION-INDICATOR-LIB-shared-signal-engine.md` — the shared-engine decision this thread amends (filter gates persistence → filter classifies display; persistence is complete).
- AGENTS.md "Savant Trader — signal algorithms" section — convention text to update at ship.
