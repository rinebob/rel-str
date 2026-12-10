**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1902  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# PRD: Historical Signal Date Histogram

## Problem Statement

ST Trend Rider zone signals (V1/V2) almost certainly cluster on the same dates across symbols — stocks are correlated, so a market turn should flip many zones together. If true, a day where 200 symbols fire "long" is effectively one market bet, not 200 independent signals. Today there is no way to see this: the persisted `st-signals` record only covers ~Aug 2026 onward, and no surface aggregates signal dates across the universe.

The user wants to test the clustering hypothesis visually, and — more importantly — to see whether signal *timing* is consistent across market segments (sector, industry, market cap, list membership). Without per-segment filtering, a pooled histogram may just look spread out and random.

## Solution

### Stream A — Signal history dataset (offline generator)

An offline script recomputes daily Trend Rider signals over the full bar history (2019 → present) for every symbol in the universe — PRIMARY ∪ SECONDARY ∪ {optionsEnabled} — using the canonical shared detection engine (the same code chart-view dots and BE signal records run through, including the IBS filter stage). Output is a committed JSON asset: one row per emitted signal `{symbol, date, direction}` plus a symbol-attribute table `{sector, industry, marketCapTier, listMemberships}`. Refresh is a manual rerun + recommit — expected cadence monthly/quarterly, whenever the user wants a fresh read.

### Stream B — Histogram display (flex-chart sandbox)

A dedicated dev surface where the histogram *is* the main chart: columns counting distinct symbols per day, longs above the zero line, shorts below. A broad-market or sector ETF price series overlays it on the price axis (default SPY; user picks the overlay symbol — its daily bars define the x-domain). Filter controls for sector, industry, and market cap tier (same dropdown pattern as the list filters) re-aggregate the rows client-side; hovering a date can show which symbols fired.

## System Context

```mermaid
flowchart LR
    SD[(symbol-data bars<br/>2019→)] --> GEN[Offline generator script<br/>shared signal engine + IBS filter]
    LISTS[(st-symbol-lists<br/>PRIMARY, SECONDARY)] --> GEN
    SYMS[(st-symbols<br/>optionsEnabled, sector,<br/>industry, marketCapTier)] --> GEN
    GEN --> ASSET[Committed asset<br/>signal-histogram.json<br/>per-signal rows + attrs]
    ASSET --> SANDBOX[Flex-chart sandbox<br/>histogram surface]
    ETF[Overlay symbol bars<br/>SPY default] --> SANDBOX
    SANDBOX --> UI[Filters: sector / industry /<br/>cap tier / list → re-aggregate]
```

## User Stories

### US-1 — Generate the dataset

As an analyst, I want to run one command that recomputes every universe symbol's daily zone signals over full history and writes the committed JSON asset, so that the histogram reflects the current universe and latest bars.

*Acceptance criteria:*
- Running the script with ADC produces (or updates) the JSON asset and prints per-symbol totals + grand totals.
- The asset contains one row per emitted signal — `{symbol, date, direction}` — deduped so a symbol counts at most once per direction per day regardless of how many detector firings landed on that bar.
- Only daily-timeframe, IBS-emitted signals appear (V1 + V2 merged family: uptick + zero-cross); `W_`/`2D_` types and suppressed candidates are absent.
- The universe = PRIMARY ∪ SECONDARY ∪ {optionsEnabled:true}, resolved at generation time.
- The asset carries per-symbol attributes: sector, industry, marketCapTier, and list memberships; symbols missing an attribute land in an "unclassified" bucket.

### US-2 — View the histogram

As an analyst, I want to see the per-date count of signaling symbols as columns — longs above zero, shorts below — over the full 2019→now range, so that clustered dates are immediately visible.

*Acceptance criteria:*
- The histogram renders on a dev-only surface in the flex-chart sandbox and is never reachable from a prod surface.
- Each trading day shows long count above the zero line and short count below it; dates can carry both.
- Counts are distinct symbols per direction per day, not raw detector firings.
- Zoom/pan across the full history works via the chart's existing controls.

### US-3 — Overlay a market reference

As an analyst, I want a broad-market or sector ETF price series overlaid on the histogram, so that I can see whether signal clusters line up with market turns.

*Acceptance criteria:*
- The user can pick the overlay symbol (SPY default); its daily bars define the chart's x-domain.
- The overlay renders on the price axis distinct from the signal-count axis.
- Choosing a symbol with shallow history legitimately clips the visible range — no fabricated dates.

### US-4 — Filter by sector

As an analyst, I want to select one or more sectors, so that the histogram re-aggregates to only those symbols' signals and I can compare timing across sectors.

*Acceptance criteria:*
- A sector multi-select lists every sector present in the attribute table (plus "unclassified"), in the same dropdown style as the list filters.
- Changing the selection re-aggregates the histogram without reloading data.

### US-5 — Filter by industry

As an analyst, I want to select one or more industries, so that I can check whether signal timing is consistent within an industry.

*Acceptance criteria:*
- An industry multi-select re-aggregates client-side, composable with the sector filter.

### US-6 — Filter by market cap tier

As an analyst, I want to filter by marketCapTier (mega/large/mid/small/micro), so that I can see whether large caps signal differently than small caps.

*Acceptance criteria:*
- A cap-tier multi-select re-aggregates client-side; symbols without a tier land in "unclassified".

### US-7 — Filter by list membership

As an analyst, I want to filter by PRIMARY vs SECONDARY membership, so that I can check whether the two lists signal differently.

*Acceptance criteria:*
- A membership filter distinguishes PRIMARY-only, SECONDARY-only, and dual-member symbols client-side.

### US-8 — Inspect a date

As an analyst, I want to see which symbols fired on a clustered date, so that I can sanity-check a spike.

*Acceptance criteria:*
- Hovering/selecting a date reveals the contributing symbols split by direction.

### US-9 — Regenerate on demand

As an analyst, I want regeneration to be a manual script rerun plus a commit, so that there's no scheduled pipeline to maintain for a quarterly-looked-at chart.

*Acceptance criteria:*
- No scheduler, Cloud Function, or Firestore write is introduced; refresh = rerun script + recommit asset.
- The asset records its generation timestamp, displayed on the surface.

## Implementation Decisions

### Architecture

- **Offline generator + committed asset.** A script under `functions/scripts/` does the recompute and writes the JSON to an assets path the dev server serves. No new Firestore collections, no security-rules changes, no prod writes, no scheduled work — the artifact is regenerated manually (monthly/quarterly cadence). This decision supersedes an earlier considered design (Firestore collection + nightly append) — rejected as too much permanent infrastructure for an occasionally-viewed dev chart.
- **Single compute path.** The generator composes the same pipeline the nightly worker and chart dots use: cached `symbol-data` bars → indicator computation → the shared zone detectors (uptick + zero-cross, V1 + V2) → the shared IBS partition → emitted set. No reimplementation of signal logic; divergence between this dataset and prod dots is a defect.
- **Display is dev-gated.** The histogram surface lives on the flex-chart sandbox and is unreachable from prod surfaces, using the existing dev-indicator gating precedent (`DEV_INDICATOR_TYPES`/`ST_DEV_INDICATOR_OPTIONS`) or an equivalently dev-only component — blueprint decides the exact seam.

### Data semantics

- **Counting unit:** distinct symbols per direction per day. A symbol firing multiple detector paths (V1 uptick + V2 zero-cross) on one bar counts once per direction.
- **Scope:** daily timeframe only. `W_` signals share week-open barDates (mechanical same-day clustering) and `2D_` shares pair boundaries — both excluded.
- **Emitted only:** IBS-suppressed candidates are excluded; the histogram shows what would actually have painted as dots.
- **Universe:** PRIMARY ∪ SECONDARY ∪ {optionsEnabled:true} at generation time (~296 symbols today; optionsEnabled populates as the #1831 mirror lands).

### Artifact shape

- Per-signal rows `{symbol, date, direction}` + a `symbol → {sector, industry, marketCapTier, lists[]}` table — the only shape that supports arbitrary client-side regrouping and free per-date drill-down.
- Estimated ~25–30k rows over 7 years (~1MB) — acceptable for a committed dev asset.
- Attributes joined at generation time from `st-symbols`; missing values → "unclassified". Verified coverage: sector 290/293, industry 290/293, marketCapTier 254/293 (gaps are ETFs).

### Overlay

- The overlay symbol's daily bars are the chart dataset (existing sandbox bar-loading path); the ETF price renders on the price axis while counts render on their own axis. Deep-history symbols (SPY/QQQ verified 2019→) show the full range.

## Testing Decisions

### Generator

- Unit tests on the aggregation seam with in-memory signal fixtures: per-symbol/direction/day dedupe, direction bucketing, universe union semantics, attribute join + unclassified fallback, JSON shape/versioning. Prior art: `tests/functions/options-enabled-sync.test.ts` (node:test spec for a script's pure seam).
- A verify-style smoke leg per `functions/scripts/verify/` convention: small fixed universe → assert row counts/dates against known signal bars.

### Frontend

- Unit tests on the client-side re-aggregation util (the real logic seam): filter composition (sector ∩ industry ∩ capTier ∩ lists), both-direction dates, unclassified bucketing, zero-row results.
- Component specs follow jest-preset-angular conventions in AGENTS.md — decorator-based mock components, `jest.fn()`, macrotask flush for async paths.

## Out of Scope

- `W_` and `2D_` signal types; IBS-suppressed (ghost) candidates.
- Nightly/scheduled regeneration, Firestore persistence of the dataset, security-rules changes.
- Statistical tests (permutation tests, p-values) — the deliverable is the visual.
- Clicking a cluster into per-symbol charts or trade actions; backtest integration.
- Rendering on any prod surface.

## Technical Context

- **Staleness:** the asset reflects its generation timestamp and goes stale as new bars/signals land — regeneration is a manual script rerun; the surface shows the stamp.
- **Coverage floor:** `symbol-data` daily bars start 2019 (verified 20/20 sample); no earlier history exists.
- **Attribute gaps:** ~13% of the universe lacks marketCapTier (mostly ETFs) — they aggregate under "unclassified" rather than disappearing.
- **Overlay bound:** a shallow-history overlay symbol clips the visible range; deep-history ETFs show 2019→.

## Further Notes

### Motivating observation

A one-off scan of stored `st-signals` (Aug–Dec 2026, ~14.8k docs) already shows the effect this feature visualizes: top dates carry ~150–245 daily signals across ~100–200 distinct symbols and are 100% long-direction. The stored record's short history is why the recompute exists.

### Prior art

- `functions/scripts/two-day-signal-count-1088.ts` — offline per-symbol recompute pattern from `symbol-data` (bar loading, indicator compute, `generateZoneSignals`, IBS partition, per-symbol loop).
- `functions/scripts/analysis/signal-trades-export.ts` — read-only analysis script + artifact-to-disk conventions.
- `st-trend-rider-dots.indicator.ts` + `indicator-registry.ts` — the dev-indicator gating pattern (`DEV_INDICATOR_TYPES`, `ST_DEV_INDICATOR_OPTIONS`) and the external-data series precedent (`iv30Data`, `'custom'` type, `'column'` series).
