**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1830  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1830  
**Domain:** PAPER-TRADING  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-04  
**Last Updated:** 2026-12-04  

# PRD: Signal Option Expressions — accept-time fan-out into option positions

## Problem Statement

Accepting a signal on `/signals/symbol-review` mints a single 1-share
equity trade and nothing else. The signal is never expressed as options —
the strategy dashboard's **Signals** population (built for exactly this
cohort) stays permanently empty, and we cannot answer the question the
curation workflow exists to answer: **did expressing this signal as a
debit spread or a long call outperform simply owning shares?**

The machinery for option expressions already exists in halves: a curated
variant registry (`REPLAY_VARIANTS`, 21 seeded configurations), a
staged-ticket + scheduled-fill pipeline (`pap_*` tickets →
`expressionFillPass`), and an exit-variant evaluation system — but the
batched curated accept path (`generatePaperSignalTrades` →
`backfillSignalTrade`) mints no staged tickets, no position group, and no
option positions. The two halves are not connected.

## Solution

On every signal accept, fan out into a **cohort of positions** — the
equity trade plus one option position per entry in a curated
direction-keyed default list — all anchored to one **position group**
created at accept. Positions are priced and entered at **signal-day**
data regardless of when the curator clicks accept (accept latency is an
artifact; the cohort always measures the signal from its own day).

- **LONG signal** → `cds-45-40-15` (call debit spread) + `lc-30-20` (long call)
- **SHORT signal** → `pds-45-40-15` (put debit spread) + `lp-45-30` (long put)
- **Every accept** → the equity stock position (baseline) mints exactly
  as today, resized to the same $1,000 notional as each option position.

Each option expression becomes a **staged `pap_*` ticket** written at
accept; a fill step resolves each leg at its coordinate *as of the signal
day*, mints the option trade sized to $1,000 notional, and joins it to
the accept's position group. The group is the tracking/viewing anchor —
its members are the stock + option positions so the cohort's charts can
be viewed together.

Exits: the stock position uses the existing exit machinery (governing
`trailing-8` + shadow variant set — already seeded at mint). Option
positions carry no variant runs of their own — they exit when the
group's stock position's governing exit fires, or at expiration,
whichever comes first.

## System Context

```mermaid
flowchart LR
  A["accept on /signals/symbol-review<br/>(manual — any latency")] --> M["backfillSignalTrade"]
  M --> G["groups.create()<br/>QQQ-YYMMDD-grp-NN"]
  M --> EQ["equity trade<br/>signal-day close · $1000<br/>positionGroupId"]
  M --> T1["staged ticket: CDS|PDS<br/>legs[] + variantId + groupId"]
  M --> T2["staged ticket: LC|LP<br/>legs[] + variantId + groupId"]
  T1 --> F["signal-expression fill"]
  T2 --> F
  F -->|"signalDay = today"| RH["RH live chain<br/>selectContractAtCoordinate"]
  F -->|"signalDay in past"| PD["SA pick docs<br/>partnerOptionsDeltaPicksV1<br/>days[signalDate]"]
  RH --> P["option position minted<br/>qty = floor($1000/netDebit)"]
  PD --> P
  P --> J["groups.addMembers(groupId)"]
  EQ --> X["nightly eval-pass<br/>trailing-8 governing"]
  X -->|"fires"| CE["cohort exit:<br/>group's option members close"]
  P -->|"expiry"| S["signal-settlement-pass"]
```

## User Stories

### US-1 — Accept fans out into a position cohort

As a signal curator, when I accept a signal, I want the system to open
the $1,000 stock position plus one staged ticket per default-list option
variant, so that every accepted signal produces a comparable cohort
without any extra clicks.

*Acceptance criteria:*
- Accepting a LONG signal writes: position group doc, equity trade at
  signal-day close (~$1,000 of shares), pick ticket, and two staged
  `pap_*` tickets — `cds-45-40-15` and `lc-30-20` — each carrying
  `origin.positionGroupId`, a frozen `legs[]` coordinate snapshot, and
  `expressionVariantId` provenance.
- Accepting a SHORT signal writes the same shape with `pds-45-40-15` +
  `lp-45-30`.
- A re-accept / resumed mint does not double-stage tickets (ids seeded
  on `{dedupeKey, variantId}`) nor mint a second group.

### US-2 — Signal-day fill regardless of accept latency

As an analyst, I want option positions filled at the option chain as it
existed on the signal day, so a signal accepted three days late produces
the same cohort as one accepted on the spot.

*Acceptance criteria:*
- When the signal day is a past date, each leg resolves via the SA
  delta-pick cell doc (`days[signalDate]`): contract, mark, bid/ask, IV,
  and `underlyingClose` — which cross-checks the equity entry.
- When the signal day is today, legs resolve against the live RH chain
  (`selectContractAtCoordinate`) — the real venue.
- A leg whose pick-doc entry is `no_chain`/`no_match` (or which has no
  selectable contract same-day) makes its ticket `unfillable` —
  permanent, never retried (a historical chain is static).
- Option positions minted at a past signal day forward-walk like the
  equity trade: marks seeded per trading day from the AV EOD provider
  for the minted contractId through to the mark pass's live quotes.

### US-3 — $1,000 notional per position

As an analyst, I want every position sized at $1,000 notional so cohort
performance comparisons are clean.

*Acceptance criteria:*
- Equity: `1000 / signal-day close` shares — **fractional**, no floor
  (RH supports fractional shares; a $1,500 stock mints 0.66 shares).
- Options: `floor(1000 / net debit per contract)` contracts — computed
  at fill from the resolved marks; contracts are indivisible, so if one
  contract's debit exceeds $1,000 (computed qty 0) the ticket is flagged
  oversize rather than minted.

### US-4 — One position group per accept

As a reviewer, I want the stock and option positions of one accept
joined under one position group, so I can view the cohort's charts
together and trace every position back to its signal.

*Acceptance criteria:*
- `groups.create()` runs at accept before any emits; the equity trade
  carries `positionGroupId` in dims and every ticket carries
  `origin.positionGroupId`.
- Filled option trades join the group via `groups.addMembers` at fill;
  `memberTradeIds`/`memberTicketIds` enumerate the whole cohort.
- Unfillable tickets remain visible in the group (member ticket rows)
  with their miss reason.

### US-5 — Cohort exit semantics

As the system, I want option positions to exit when the stock position's
governing exit fires or at expiration — whichever first — so the cohort
measures the signal over the same holding window.

*Acceptance criteria:*
- The equity trade's existing governing variant (`trailing-8`) +
  `CURATED_VARIANT_KEYS` shadow set are unchanged.
- When the equity trade's governing exit fires, all OPEN option trades
  sharing the `positionGroupId` close at that day's mark in the same
  eval pass.
- An option position reaching expiration before the stock exits settles
  via `signal-settlement-pass` normally.
- Option positions carry no variant runs of their own.

### US-6 — Cohort visible on the strategy dashboard

As an analyst, I want the minted option positions listed under the
dashboard's **Signals** population, so the feature's output lands on the
surface built for it.

*Acceptance criteria:*
- Minted positions are `source=SIGNAL` trades with option legs —
  `listAllPositions` (post-#1718) returns them under Signals and All.
- The position group's members are navigable from a position row (or
  the group id is at least queryable for a follow-up viewer).

## Implementation Decisions

### Default variant lists

- `SIGNAL_EXPRESSION_VARIANT_LISTS: Record<TradeSide, readonly string[]>`
  in `shared/` beside `REPLAY_VARIANTS` — LONG `['cds-45-40-15',
  'lc-30-20']`, SHORT `['pds-45-40-15', 'lp-45-30']`. Code-curated like
  the registry itself; a drift-guard spec (the #1494 validator pattern)
  pins every id resolving to a real variant with on-grid legs.
- **Debit structures only** — every member is defined-risk (max loss =
  debit paid). No credit/naked, no calendars/diagonals/straddles/
  straddles/covered-call, no LEAP. Rationale in the discovery doc
  (`553-1829-1830-DISCOVERY-PAPER-TRADING-paper-trading-infra-signal-option-expressions.md`).

### Mint changes (`backfillSignalTrade` / `generatePaperSignalTrades`)

- `groups.create()` runs per accept before emits — the **#1703 parity**
  task, absorbed as this thread's phase-0 prerequisite (already
  ticketed; its ACs are a subset of US-4).
- Equity sizing changes from 1 share to exactly $1,000 of **fractional**
  shares (`1000/close` — RH supports fractional) — a deliberate breaking
  change to the equity cohort's qty, flagged here so it isn't smuggled.
- After the pick ticket, one staged ticket per list entry:
  `terms.expressionLegs: {type, side, targetDelta, targetDte}[]`
  (frozen at accept — "the ticket IS the pending expression") +
  `expressionVariantId` provenance + `dollarAmount: 1000` +
  `signalDate` + `origin.positionGroupId`.
- Ticket idSeed = `{signalDedupeKey}:{variantId}` — idempotent across
  re-accept and mint-resume.

### Fill path

- Staged signal tickets fill through a signal-day-aware branch of the
  expression-fill machinery: **`signalDate == today`** → the existing
  live path (`get_option_chains` → `selectContractAtCoordinate` →
  `get_option_quotes`, RH venue). **`signalDate` in the past** → per-leg
  pick-doc lookup (`partnerOptionsDeltaPicksV1`, one cell per leg
  coordinate; the variant validator already pins legs on the pick grid).
- Multi-leg mint: one ticket → one `PaperTrade` with N option legs —
  all-or-nothing per ticket (a partial spread is a different position).
- Miss semantics: pick-doc `no_chain`/`no_match` or no same-day contract
  → ticket `unfillable`, permanent — no retry, no next-day attempt.
- Backfill marks: positions minted at a past date seed `marks[date]` per
  trading day via the AV EOD provider per contractId until the live mark
  pass takes over — mirrors the equity forward-walk.
- Timing: historical fills need no market-hours alignment — they may run
  at accept (async continuation) or in a light frequent pass; the
  noon-PT cadence of `expressionFillPass` is a constraint of the live
  path, not this one. Implementation detail left to blueprint.

### Cohort exit

- A new eval seam on the governing-exit commit: when `applyExitFill`
  fires on an equity trade carrying `positionGroupId`, close every OPEN
  option trade in that group at the same day's mark. Option positions
  get no `variantRuns` — the stock's exit is their exit signal.
- A stock position whose forward-walk already exited before accept does
  not suppress the fan-out: the whole cohort mints at signal day and the
  option members close at the stock's (historical) exit date — full
  cohort lifetime simulated.

## Testing Decisions

- `backfill-signal-trade` specs (deps seam exists): group created before
  emits, tickets carry groupId + legs[] + variantId, dedupe-seeded ids,
  resume emits no second group/tickets, $1,000 share sizing.
- Fill-pass specs: per-leg pick-doc resolution, all-or-nothing mint,
  `no_chain`/`no_match` → unfillable (no retry), same-day live path,
  qty = floor(1000/netDebit) incl. oversize-qty-0 edge, mark backfill
  window.
- Cohort-exit specs: governing fire → group members closed at same mark;
  expiry-first path; already-exited stock still fans out.
- Registry drift spec: every list id resolves + legs on-grid (#1494
  pattern).

## Out of Scope

- Credit/naked/undefined-risk structures (`sc`, `sng`, `pcs`, `ccs`),
  neutrals (IC/IB/calendars/straddles/strangles), covered call (stock-leg
  collision), LEAPs — the curated lists are fixed; a config UI or
  accept-time picker is explicitly deferred.
- Group-level stats, rollups, or group-level actions — the group is a
  tracking/viewing anchor only.
- Variant-run exits on option positions (shadow measurement) — a later
  thread may attach shadow runs once the cohort exists.
- Real-money semantics: margin modeling, partial fills, liquidity
  checks beyond the pick/miss statuses.
- Signals dated before pick-doc coverage (2026-01-01) — permanently
  `unfillable` for the option legs.

## Technical Context

- Pick-doc coverage begins **2026-01-01**; earlier signal days have no
  cells (`no_chain`-equivalent gap).
- Backfilled fills price at **AV/SA EOD marks**, not literal RH fills —
  cent-level differences vs the venue are expected; same-day accepts use
  real RH quotes. A same-day and a late accept of identical signals can
  differ in premium beyond timing alone.
- All fills are **EOD-close-based** — the equity leg uses the SDS close,
  option legs use pick-doc/AV EOD marks; nothing fills intraday.
- `unfillable` is terminal — historical data is static, so retry can
  never change the answer.

## Further Notes

### Provider roles (why three sources)

- **SA pick docs** — the historical *selection+entry* oracle:
  pre-computed contract at a coordinate per day (grid-aligned variant
  legs resolve by cell key, not by re-running selection).
- **RH live chain** — same-day selection+entry only (no historical
  surface exists on RH).
- **AV EOD provider** — per-contractId historical *marks* for the
  signal→accept window; pick docs re-pick per day and cannot mark a
  fixed contract forward.

### Existing machinery reused

- `groups.create()`/`addMembers`, `origin.positionGroupId`,
  `memberTicketIds/memberTradeIds` — `paperSignalOrder` parity.
- `variantRuns` + `trailing-8` governing + `CURATED_VARIANT_KEYS` —
  equity exit path unchanged.
- Staged `pap_*` tickets + `terms.expressionTemplate` precedent —
  `expressionLegs` is the multi-leg generalization of the same idea.
- `expressionFillPass`'s contract-selection machinery for the same-day
  live branch.
