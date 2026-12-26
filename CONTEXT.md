# Savant Trader Domain Glossary

## SA (SavantApi)

The SavantApi site/project — the data/API backend that owns corpus docs, GCS storage, and ingestion infrastructure. ST calls SA endpoints for data; SA owns the heavy data layer.

_Avoid_: Savant Architect, "the partner" (when SA itself is meant), backend

## ST (SavantTrader)

The SavantTrader site/project — this repo/app. The frontend + its Firebase functions layer. Consumes SA data and adds its own caching/UX.

_Avoid_: Savant Trader app vs SA confusion, frontend

## Signal Occurrence

One detected signal identified by its source run, symbol, timeframe, and signal type. A later detection is a different occurrence even when it has the same symbol.

## Canonical signal-type id

The interval-namespaced, direction-stripped identifier a histogram row carries in `t` (e.g. `D_ST_TREND_RIDER_V1`). Derived from the emitted `signalType` by stripping a trailing `_(LONG|SHORT)` (the row's `dir` already carries direction). Families embedding direction mid-string register explicit ids — `signalTypeId()` is the TR-family default, not a universal parser.

## Co-fire set

The `t: string[]` on a `SignalHistogramRow` — every canonical signal-type id that fired on the row's (symbol, date, direction). Sorted, ≥1 entry; >1 means detectors co-fired (e.g. V1+V2 same day). Produced by `dedupeSignals` unioning the collapsed rows' type sets.

## ACCEPT

A durable decision that a signal occurrence is a worthwhile trading candidate. Accepting creates an Order Ticket. Toggling accept off deletes the ticket.
_Avoid_: Approve, confirm

## Order Ticket

The root local order record created when a user accepts a signal or starts a manual order. It carries signal/provenance context, a stable `refId`, proposed order terms, and optional authorization. It is the local source of truth for the proposed order before Robinhood submission. After broker submission, Robinhood is authoritative for Broker Order lifecycle and fills.
_Avoid_: Order Intent, Order Draft, staged order

> **Note:** As of ADR-008, the Order Ticket concept is implemented as a **Order Ticket** — a lightweight Firestore document that preserves the signal-to-order link. It does not track broker lifecycle; RH is authoritative for order state, fills, and positions after submission.

## Trading Case

**Superseded by ADR-008.** The Trading Case was the durable lifecycle aggregate created when one signal was accepted. Its Order Ticket was the aggregate boundary and root of local provenance. The case contained the broker submission, Broker Order mirrors, Fill, Protective Stop, exits, replacement attempts, and current lifecycle metadata for that one accepted signal.

The replacement model uses a Order Ticket (one Firestore document per accepted signal that results in an order) and reads RH directly for positions, orders, fills, and stops. See ADR-008 for details.
_Avoid_: Trade, Order, Position, symbol history

## Case Summary

**Superseded by ADR-008.** The mutable metadata and progress projection stored on a Trading Case. It recorded the latest known lifecycle state, current outcome, active broker order IDs, last observed time, entry/protective-stop/exit states, filled and remaining quantities, and case progress.

The replacement model does not track lifecycle state locally. RH is authoritative for order state, fills, and positions. The Order Ticket stores fill results for convenience but does not maintain a mutable lifecycle summary.
_Avoid_: broker event log, observation collection

## Order Ticket

One Firestore document per accepted signal that results in an order submission. Written once at staging, updated once to record the RH order ID after submission, then never touched again. Stores only the signal-to-order link: signal context, refId (idempotency key), RH order ID, symbol, side, and account. Does not track broker lifecycle, fill results, or stop order IDs — RH is authoritative for all order state. Queryable by signal type, date, and symbol for signal success analysis. See ADR-008.
_Avoid_: Trading Case, Order Intent, Order Ticket

## Position Group

The lineage anchor that links a signal's spawned activity — one Firestore doc per accepted signal order (`st-position-groups/{SYM}-{YYMMDD}-grp-{NN}`) carrying `memberTicketIds`, `memberTradeIds`, `brokerOrderIds`, and open/closed rollups. Every spawned Order Ticket carries it via `origin.positionGroupId`; every member paper trade via `positionGroupId`. Distinct manual accepts mint separate groups; live Robinhood positions join via tax-lot `order_id` (equity) or `option_id`/`chain_id` (options). Replaces the legacy `cohortId` as the canonical grouping. Topic #984 / Task #1004. Members are artifact ids, not embedded position objects — when a multi-leg strategy executes, the group is the de-facto position spanning legs (one member trade per leg). Distinct from a Replay Position (the backtest-domain selection record).
_Avoid_: cohort (the legacy pre-#1004 name), strategy instance, ticket batch, positions array (members are id references)

## Symbol Position

The aggregate broker-reported holding for one account and symbol. A Symbol Position can be contributed to by multiple independent Trading Cases and owns aggregate quantity, exposure, protection coverage, and position-level exit management. When protection covers less than the aggregate quantity, the Symbol Position is protection-drifted and requires explicit user action to update the Protective Stop. It is distinct from each Trading Case and from each Broker Order.
_Avoid_: case position, entry position, order

## Preflight

A side-effect-free evaluation of exact proposed order terms, applicable risk and capacity rules, and the broker review. A material edit or expiration invalidates preflight.

## Order Authorization

Permission to dispatch one exact preflighted order ticket. It is distinct from accepting a signal occurrence.

## Review Flag

A dateless bookmark indicating the user wants to look at a symbol's chart. Independent of the accept/ticket lifecycle. Persists across runs.
_Avoid_: Review status, review decision

## Monitor

A non-exclusive symbol list (MONITOR; legacy Firestore doc name PAST_SIGNALS, migrated on load) for tracking symbols the user wants to keep an eye on. Can coexist with any exclusive list assignment. Membership is informational in the gallery — it does not action a card (#762 QA: monitoring ≠ a decision about the signal).
_Avoid_: Watch, watchlist

## Symbol List (Exclusive)

One of Primary, Secondary, Neutral, Avoid, or Hide. A symbol is in at most one exclusive list at a time. Mutually exclusive with each other but not with Review Flag or Monitor.
_Avoid_: Category, tag, bucket

## Stale Ticket

An order ticket whose `runId` or `marketDate` does not match the currently viewed run. Shown dimmed in the UI. Clicking accept on a stale ticket replaces it with a fresh ticket for the current run.

## Unfillable

The terminal verdict on a staged paper order ticket whose pinned recipe can never resolve — a static-history miss (e.g., `no_chain`/`no_match` when a signal-expression ticket's pick-doc cell doesn't exist for its `signalDate`). Distinct from `failed`, which is a retryable fault: a staged ticket with a transient error stays staged for the next fill pass, while `unfillable` settles permanently (no outgoing transitions; the FE displays it as FAILED). Signal-expression tickets are the only current producers.
_Avoid_: rejected (that's a user decision, not a fill verdict), dead (informal), failed (reserved for retryable faults)

## Stock-Only Mint

A signal accept through `generatePaperSignalTrades` whose symbol is not in `st-config/optionsEnabledSymbols` — the callable emits only the Position Group and the governing stock trade, skipping the signal-expression `pap_*` tickets that would otherwise mint and settle `unfillable` (no_chain/no_match). The check lives server-side so every accept surface gets the same behavior.
_Avoid_: partial accept (the stock leg fills normally — nothing is partial), gated accept (the accept isn't gated — only the expression emission is)

## Entry Basis

Which bar's marks a minted paper trade enters at — the `entryAsOf` instruction on a `SignalPick` (`shared/paper-trading-contracts.ts`, #2004, Thread #1946). `'signal-bar'` (absent/default) = entry at `signalBarDate` marks with marks backfilled from stored bars — symbol-review's backdated mints. `'action-day'` = entry at the action day's marks with no back history — the gallery lookback's mint. Request-only, never persisted: the trade doc's `signalBarDate` + entry fill date already carry the truth.
_Avoid_: backfill mode, entry date — the basis is a two-state instruction, not a mode flag or a single date

## Standing Exit Authorization

Permission to perform predefined risk-reducing actions when an exit policy condition occurs, including managing a protective stop and exiting a position.

## Broker Order

A broker instruction identified and state-managed by Robinhood. Submission does not imply a fill or an open position.

## Order List Window

The bounded page an orders call returns. `get_equity_orders`/`get_option_orders` list newest-first and paginate: when the response carries `data.next` there is more history — pass it back verbatim as `cursor`; when `next` is absent the list is complete. Consumers must walk pages to exhaustion (the client does, with a bounded cap + warn) or a resting order pushed past page 1 silently disappears from every downstream surface. Resting-state semantics differ by asset class: live equity orders report `confirmed`, live option orders report `unconfirmed` — filtering on `confirmed` alone would hide resting option orders. Option order records also differ in shape: no top-level `side` or `executions` — the order's direction is `direction` (`debit`→buy, `credit`→sell) and fills live under `legs[].executions`.
_Avoid_: full order history (implies unbounded — the API is windowed)

## Fill

Broker confirmation that some or all of a broker order traded, including confirmed quantity and price.

## Position

The current broker-reported holding for an instrument in the configured Agentic account. Every position is within RH Agent management scope regardless of origin.

## Protective Stop

A broker-held sell stop intended to reduce or close a long position if its stop price is reached.

## Synthetic Target

A cloud-evaluated exit policy. When the executable bid reaches its target, RH Agent cancels the protective stop, confirms cancellation, and submits a market exit for the remaining position.

## Update Stop

The operation of replacing one existing Protective Stop with a new stop order at a different price on the same position. Always targets a single broker order, never a symbol. Executed as cancel-then-place — the broker has no order-amend, and shares committed to a resting order cannot back a second order, so the replacement cannot be placed first. A Trailing Stop performs Update Stop repeatedly as the mark ratchets; the manual batch form (Update All Stops) applies a trail-% ratchet across an account's stops in one previewed pass.
_Avoid_: amend order, modify stop, replace order (implies a single broker call — no such operation exists)

## Allocation Unit

The configured base dollar exposure used to normalize position sizing and portfolio capacity. Capacity accounting may use fractional units so projected exposure is not rounded away.

## Allocation Bucket

A named strategy group that owns a funding target (`targetPct` of the current live account value) and aggregates every live trade attributed to it. Buckets are scoped to a single Robinhood account — each account has its own bucket set, Cash bucket, and Unassigned view; non-agentic accounts are manageable locally via manual assignment only. Trades attribute via the strategy name stamped on the Order Ticket — automatic for strategy-driven flows, manual via a bucket picker otherwise; unattributed live activity lands in the derived **Unassigned** pseudo-bucket and can be assigned post-hoc. A system-managed **Cash bucket** always exists and holds the uninvested remainder. Live trades only — buckets never contain paper trades. Reassignment between buckets is a mistake-correction path and is audit-recorded.

_Avoid_: Allocation Unit (per-trade sizing unit — different concept), position group, target weight

## Capacity Full

A derived condition where configured allocation capacity is unavailable after accounting for positions and active buy orders. It blocks new exposure but does not cancel or alter existing broker activity.

## Strategy Backtest Run

A UI-triggered, parameterized simulation of one or more strategies against historical data for one or more symbols. A run may span in-sample and out-of-sample windows and may generate many parameter permutations.

## Parameter Sweep

A set of strategy configurations produced by varying one or more numeric parameters across min/max/step ranges. Each permutation is a separate backtest task.

## Walk-Forward Window

An expanding-window partition of historical data into an in-sample optimization segment and an out-of-sample validation segment. The window advances by a configurable roll step.

## Signal Strategy

A strategy implementing the `StrategyAdapter` contract (`functions/src/rh-agent-cloud-function/strategies/base-strategy.ts`) that analyzes historical price/indicator data (`StrategyInput` bars) and emits a stateless, point-in-time LONG/SHORT/null `StrategyOutput`. Runs within the RH Agent's signal-detection worker pass; output feeds human review via ACR. Has no concept of managing a position over time. Examples: ST-Trend-Rider, Leap Drop, RSI Oversold Bounce, MACD Crossover. Tracked under `Topic: Trading Strategy Library`.

## Position-Lifecycle Strategy

A strategy that opens and manages options positions on a fixed schedule (daily/weekly) using option-chain contract-selection criteria (spread type, target delta, DTE) rather than price/indicator signal analysis. Owns the full position lifecycle itself: opening, periodic mark-to-market updates, and expiration settlement (expired worthless, cash-settled, or assigned). Runs under the Options Position Strategy Engine, independent of the RH Agent signal-detection worker and the ACR review flow. Examples: cash-secured put ladder, wheel, variance premium, iron condor. Tracked under `Topic: Options Position Strategy Engine`.

## Option Contract Selection Helper

A reusable engine that selects an option contract for each leg of a strategy based on target delta, target DTE, and side (long/short, call/put) on a given date.

## TradeStation-Style Report

A full backtest report containing equity curve, trade list, and performance metrics (initially Total Net Profit, Profit Factor, % Profitable, Win/Loss Ratio, Average Trade, Max Drawdown, Sharpe Ratio).

## Quality Designation

A user-assigned label on a backtest run that supplements the computed Calmar-based quality score.

## Options Contract Viewer

A dashboard page at `/rh-agent/option-chart` for requesting a historical options contract by OCC ID, inspecting its time-series data, and plotting it on a chart with underlying price overlay. Primary use is data validation; research overlays are a follow-on.

## OCC Contract ID

The Options Clearing Corporation symbol for a single option contract, encoding underlying symbol, expiration date, call/put, and strike price (e.g., `QQQ240719C00450000`). Used as the primary input for the options contract viewer.

## Contract Series

The daily time-series observations returned by the partner `partnerHistoricalOptionsContractV2` endpoint for one contract. Each observation includes date, mark, bid, ask, volume, open_interest, implied_volatility, and Greeks.

## Underlying Overlay

The underlying equity's daily close price rendered on the same chart pane as the option mark, using a secondary Y-axis. Auto-fetched on contract load; toggleable.

## Data Quality Flags

Summary indicators computed from the contract series: missing dates (gaps in the daily sequence), NaN implied volatility values, and zero-volume observations. Displayed in the viewer header to support validation.

## DTE

Days to expiration. Computed from the current date to the contract's expiration date. Displayed in the viewer header.

## Plotted Set

The session-scoped set of contracts whose Contract Series are rendered together on the `/options/chart` main pane — one mark-price line per contract plus the Underlying Overlay. Each entry is a `(openDate, contractId)` pair matching the Contract List row shape; the open date drives a span marker from open to expiration at the contract's strike, color-matched to its mark line. Contracts enter the Plotted Set from any feeder input (pasted pair list, catalog selection, future Contract List handoff) and can be removed individually. Multi-contract rendering normalizes every series onto a shared union-of-dates axis with null gaps. Restricted to a single underlying.
_Avoid_: selected contracts (ambiguous with catalog selection state), comparison list

## Spread Time Series Viewer

A dashboard page for requesting historical time series of multi-leg options spreads and plotting multiple spread price series simultaneously on a single chart with underlying price overlay. Supports two viewing modes: plain viewing mode for spreads constructed in the builder, and backtest plotting mode for positions output by strategy tests. Purpose is identifying price behavior patterns across spread types, expirations, and configurations relative to the underlying. Distinct from the Options Contract Viewer, which inspects a single contract.

## Spread

A multi-leg options position definition constructed in the spread builder: spreadType (vertical, straddle, strangle, iron_condor, or custom), symbol, legs (2-4, each with expiration/strike/optionType/direction), and an optional date range. A spread is the instrument being analyzed — like an option contract or a stock. It has a first trading date and expiration but no entry date, exit date, or provenance. Its full historical price series is relevant and viewed over the course of its life. Produced by manual construction in the builder.

## Position

A trading decision to open a spread at a specific entry date, with optional exit date, target, stop, and provenance metadata. A position represents a commitment to a trade — whether in a backtest, on paper, or live. The spread is the instrument; the position is the act of trading it. Viewed from entry forward; pre-entry history is less relevant. The price series is one property of the position.

## Backtest Position

A position produced by a backtest run. Carries a run reference (runId, permutationId, strategyId) as provenance, plus entry date, exit date, exit reason, P&L, and the full spread definition (legs with contract IDs, strikes, expirations). Corresponds to the existing `BacktestTrade` type in the backtest system. Backtest positions are the output of backtest runs, not manual construction.

## Spread Price

The computed historical price of a multi-leg spread on a given date: `sum(long leg marks) − sum(short leg marks)`. Positive indicates a debit spread; negative indicates a credit spread. Returned as a daily time series by the partner `partnerSpreadTimeSeries` and `partnerSpreadTimeSeriesBatch` endpoints.

## Spread List

A session-working list of spreads produced by the spread builder for the Spread Time Series Viewer. Each entry is a spread definition (spreadType, symbol, legs, optional date range). The list determines single vs. batch endpoint usage: one spread uses the single endpoint, multiple spreads use the batch endpoint.

## Working Buffer

The in-memory list of spreads being built in the spread builder dialog. Persists across dialog open/close (lives in the root-provided `SpreadViewerStore`). The working buffer is the source of truth for what gets loaded to the chart. It is distinct from a Named List — the buffer is ephemeral working state, the named list is persisted.

## Named List

A persisted spread list in Firestore (`spread-lists/{listId}`), owned by a user. A Named List can be opened to populate the working buffer, and the buffer can be saved back to a Named List via Save or Save As. Named Lists are the persistence mechanism; the working buffer is the editing surface.

## Dirty State

A derived condition where the working buffer differs from the last-saved snapshot of the currently-selected Named List. Computed by comparing the buffer against a snapshot stored in the store. When dirty, the dialog shows an "unsaved changes" indicator and prompts on close.

## Entry Date

The date a trader plans to open a spread position. In the spread builder, the entry date drives the parametric chain: it determines the underlying price reference (for ATM strike selection) and filters the contract catalog to contracts first observed near that date. Distinct from the spread's first trading date (which is a property of the data, not a user choice).

## Strike Distance

The width between spread legs, measured in strike points. In the spread builder, the strike distance field auto-computes secondary strikes from a primary (ATM) strike. Type-specific: vertical uses one distance (long → short), strangle uses one symmetric distance (ATM ± distance), iron condor uses one symmetric wing width. The distance is preserved when cloning a spread across expirations.

## Contract Length Bucket

A categorical label for a contract's lifespan from listing to expiration: `1d`, `3d`, `7d`, `14d`, `1mo`, `3mo`, `6mo`, `1yr`, etc. Grouped into Short / Medium / Long. Used as a filter on the contract catalog query to narrow results to a manageable set. Distinct from DTE (days to expiration from entry), which is derived per-spread after selection.

## Parametric Spread Template

The configuration in the spread builder form that defines a spread structure once, then generates variants across expirations: spread type, option type, entry date, strike distance, contract length bucket. The template is the "same spread" being compared across time — the structure is fixed, the strikes and expiration vary with the underlying price and entry date.

## Catalog Picker

The filtered contract catalog table in the spread builder dialog (left column). Displays contracts matching the form's filters (symbol, first-observed date window, strike range, length bucket, option type). Clicking a row populates the form's expiration and strike fields. The catalog picker is the primary leg selection mechanism — the parametric chain narrows the catalog, the user picks the actual contract. No silent "nearest available" guesswork.

## Position List

A session-working list of backtest positions produced by a backtest run for the Spread Time Series Viewer's backtest plotting mode. Each entry is a position object carrying its spread definition, entry date, exit date, provenance (run reference), and other trade metadata. Loaded from backtest output, not constructed manually.

## Hybrid Quote Provider

A provider abstraction in the Options Position Strategy Engine that supplies normalized option quotes from more than one upstream source. The engine consumes a single `OptionQuote` shape and does not know whether the quote came from Alpha Vantage EOD data or Robinhood MCP real-time data. Lets the strategy use cheap EOD data for contract selection and free RH MCP data for live marks on open positions.

## OptionQuote

The normalized option quote consumed by the Options Position Strategy Engine. Contains the fields needed to select a contract, value a position, and update P&L: contract identifier, expiration, strike, type, side, mark, bid, ask, last, volume, open interest, Greeks (delta, gamma, theta, vega), implied volatility, source, and timestamp. Source-specific adapters map upstream responses into this shape.

## OCC → RH Instrument Map

A persisted lookup from an OCC contract ID to the Robinhood MCP instrument UUID that represents the same contract. Built once when a candidate contract is identified from AV EOD data, then reused for live `get_option_quotes` calls while the position is open. Stored globally so any strategy instance can reuse the mapping for the same contract.

## Overnight Delta Simulation

A pre-entry analysis step that runs a Black-Scholes estimate of delta, mark, and theta for a candidate contract across a grid of hypothetical next-day underlying prices. Used to decide whether the contract still meets the strategy's target delta after an overnight move in the underlying. The grid covers ±10% of the prior close in 0.5% increments.

## Saved Swing Config

A persisted ZigZagConfig (the five detection params: devThreshold, leftDepth, rightDepth, allowZigZagOnOneBar, projectionPivots) stored as a flat `st-swing-configs` document keyed by `paramsId`. Selectable per slot (Large/Small) on the swing-analysis page; a config may be flagged as the per-slot default applied on page load. Colors are not persisted - slot colors are hardcoded in the UI. Distinct from a saved swing analysis (`st-swing-sets`), which stores computed results keyed `{symbol}_{paramsId}`.
_Avoid_: swing preset, named config, saved analysis

## Symbol List

A named, Firestore-backed grouping that classifies a tracked symbol. Under the registry model (Thread: unified-list-infra) every list — system or user-created — is a `st-symbol-lists/{userId}_{key}` doc carrying `{key, label, order, role, hidden, symbols[]}`; `key` is the immutable identifier, `label` is renameable cosmetics, and `role` drives behavior (`exclusive` lists strip each other on move; `nonexclusive` lists — MONITOR and all user lists — coexist freely). Managed by SymbolListStore / SymbolListService and toggled via the SymbolListActionsComponent chip row (chips render the fixed system set only). The Monitor toggle is membership-driven (`SymbolListStore.toggleMonitor`) — identical behavior on every surface; chip state reads membership, not the active filter. SymbolListStore is also the single owner of the tracked-symbols universe (`trackedSymbols` / `unlistedSymbols` / `loadTrackedSymbols`) and the ordered catalog computeds (`filterOptions`, `byKey`, `byRole`) every surface consumes. Used as a review filter in signal-review and as the swing-analysis nav-sequence filter.

## Symbol Profile

The per-symbol Firestore doc (`savant-trader/data/symbols/{symbol}`, type `StSymbolProfile`) written by SA's overview-sync pipeline — carries the display name plus sector, industry, exchange, market cap, cap tier, beta, P/E, 52-week range, MAs, dividend yield. `StSymbolProfile.name` is the single source of truth for a symbol's display name — the partner callable's `Company.company` field is the universe source only (which symbols are tracked), never a display-name source. SymbolListStore owns the session-cached `profilesBySymbol` map (`loadProfiles()`); a tracked symbol with no synced profile displays its ticker, not a partner name.

_Avoid_: company name from getTrackedSymbols, partner name

## Untriaged

A symbol in zero exclusive (triage) lists — the "Not triaged" pseudo-filter (`NO_MEMBERSHIP`). Non-exclusive memberships (MONITOR, user lists) do not count: a monitored-but-unfiled symbol still surfaces for triage review. Implemented via `EXCLUSIVE_SYMBOL_LIST_NAMES` today; once the registry lands `role` as data it becomes `role === 'exclusive'` driven. Distinct from "no filter applied" (`NONE`/`'ALL'` anchors).

_Avoid_: no memberships (former label), unlisted (ambiguous)

## User List

A non-exclusive symbol list created by the user (e.g. "coming earnings", "look for breakouts") — a registry doc with a generated slug key, user-supplied label, and `role: 'nonexclusive'`. A symbol may belong to many user lists at once. User lists appear in dropdowns, exports, and complement computations but not in the chip row (system set only). CRUD/reorder happens in the list-management UI (follow-on thread).

_Avoid_: custom list (fine but "user list" is the canonical term), folder
_Avoid_: watchlist (ambiguous - the lists ARE the watchlists), tag, folder

## ETF List

A seeded **system** symbol list (key `ETFS`, label `ETFs`, `role: 'nonexclusive'`, order 6 — after MONITOR) classifying exchange-traded funds — an overlay list: membership coexists with any triage bucket and never counts as filed. Backed by a `st-symbol-lists/{userId}_ETFS` registry doc whose `symbols[]` (~90 names across broad-market, sector, industry, region, country, currency, bond, commodity, real-estate, and thematic groups — plain ETFs only; leveraged/inverse get their own list in a follow-up) is written by a maintainer seed script — deliberately **no maintenance UI** (Thread: etf-list, Topic #465); `excludeFromActions` keeps it out of the chip row while it remains in every list-filter dropdown under 'My lists'. The doc also carries a `meta` map — `{ SYM: { tags: string[] } }` with a group tag plus specific tags (e.g. `XLK: ['sector','technology']`) — ignored by today's readers, reserved for a future grouping/filtering UI. Untracked ETFs are seeded anyway; universe enrollment stays upstream with SA.

_Avoid_: etf universe (it's a Symbol List, not an attribute-derived pseudo-filter like OPTIONS_ENABLED), leveraged/inverse list (planned as its own grouping — follow-up)

## Option Chain Grid

The single-session option chain browser (Topic: Current option pricing) that renders a full chain in the percent-change grid's matrix form — strikes as rows, expirations as columns — showing mark price, $/% change vs the prior session, delta, and IV per cell, with the full contract payload on hover. Supports CALLS / PUTS / BOTH layouts (BOTH shares a strike column, calls left / puts right) and per-side strike-order orientation (default high→low top→bottom). Distinct from the pct-change grid: same visual form, different data (one session's chain, not a start→target price comparison).

_Avoid_: percent change grid (that is the analysis tool), option chain table

## Gallery Card

The actionable unit of the Order Ticket Gallery view (`trading/gallery`; `dev/gallery` retained): one card per symbol+side aggregating that symbol's contributing Signal Occurrences from the viewed run. Carries signal details, a chart area, and the labeled action toolbar. **Trade** stages a whole-share quantity ticket (no decision writes) and opens it in the Order Ticket dialog for submission; **Reject** writes durable REJECT occurrence decisions, removes this run's staged tickets, and parks the card in Actioned — Restore on an actioned card resets it; **Paper** (disabled pending `GALLERY_MANUAL_PAPER_ENABLED`) stages and sends through the paper-trading callable. Cards carry a derived lifecycle status (rejected > failed > settled > resting > submitting > pending); settled/failed/rejected cards leave the actionable grid and collect in the Actioned section, each exposing the inverse of its sinking action (rejected→Restore, failed→Requeue; settled is terminal). Monitor list membership does not status a card — a watched symbol's fresh signal stays actionable. The ticket line deep-links to `trading/live?ticket=<id>`. Gallery orders are whole-share only — fractional orders are not permitted.

## Card Selection

The gallery view's session-scoped compare set (Topic #743, Thread: select-and-compare): a `Set` of Gallery Card keys (symbols) the user accumulates via a per-card checkbox left of the BUY/SELL badge. A header panel toggles **selected mode** — a subtract-only predicate applied after all existing filters to every rendered card (actionable grid and Actioned section alike); **view all** keeps the set but doesn't apply it; **clear** empties it. Selection survives in-session navigation (exempt from `resetForPage`) but dies on reload — nothing persists.

## Position Card

The review unit of the portfolio-v2 position gallery (`/portfolio-v2`, #926/#950-951): one card per live equity position, joining position+PnL, quote, live orders, symbol profile, and allocation bucket — each field degrades independently (`—`) rather than dropping the card. Deliberately separate from the signal gallery's Gallery Card — **positions and signals never mix** and the card models differ. Carries the PROTECTED @ price (pct) / UNPROTECTED badge (long-only protective-stop semantics: a sell stop on a shorted symbol is not protection) and an action row (Close/Stop emit for #953; Add/Detail/Orders are stubs). The Group dropdown re-sorts one flat grid — contiguous blocks ordered by dimension value (alphabetical; tier rank for cap-tier), market-cap desc within, `(Unassigned)`/`(Unknown)` sinks last; the expando render path stays dormant behind the view's `useExpandos` flag.

_Avoid_: signal card, gallery card (those mean the Order Ticket Gallery's signal unit)

## Session Resolution

The rule that maps "today" to an actual trading-session date for the Option Chain Grid. Before 1:00 PM PT (market close — the app standardizes on Pacific Time) resolves to the prior trading session; after 1 PM PT it tries today's date and falls back to prior sessions when no snapshot exists. Resolution walks back over weekends/holidays to the most recent session with a snapshot (cap: 7 calendar days).

_Avoid_: current day, today's date (a calendar date is not necessarily a trading session)

## Trading Workflow

A documented, ordered procedure for one trading use case (signal review, order placement, portfolio management, …) — a checklist-style doc with defined entry criteria, steps, and exit criteria, designed to keep the trader on task during daily operations. Lives as a markdown doc; a future in-app checklist UI may consume the same source. Tracked under `Topic: Navigation and Workflows` (#625) — renamed from `Topic: Trading Workflows` on 2026-10-01.

_Avoid_: runbook (that is the ops doc type), process, SOP, task list

## Workflow Handoff

The declared link from one Trading Workflow's exit output to another workflow's entry condition. Workflows chain rather than run in isolation — e.g., signal review produces order candidates that order placement consumes. A workflow doc's `Feeds:` field names the downstream workflow(s); its exit criteria name *what* is handed off.

## Workflow Template

The shared doc format every Trading Workflow doc follows — defined by the foundation Thread of Topic #625. A template exists to be validated: the foundation Thread proves it by writing one complete pilot workflow (signal review) before per-workflow Threads adopt it.

## Session Run-Sheet

The per-session-type overview doc that sequences Trading Workflows into a day's plan — the single artifact opened at session start. Lists daily workflows in order plus a triggered section for event-driven workflows (with their triggers). Build order of workflow docs is independent of their position in the run-sheet sequence.

_Avoid_: daily routine, session plan, checklist index

## Flex Chart

The shared chart component (`app-flex-chart`) that renders a candlestick price pane plus lower indicator panes. Every chart surface in the app is a flex-chart instance: quick charts, the signal-detail chart on chart-review, the swing-analysis page, and the flex-chart sandbox. Display behavior is driven by `FlexChartConfig` (pane split via `mainPanePercent`, theme via `appearance`, visible window via `initialZoomDays`).

## Quick Charts

The stacked Monthly/Weekly/Daily chart panel on the signal-review page (`app-quick-charts` inside `app-quick-charts-panel`). Shows a fixed window of bars per chart with no zoom toolbar, scrollbar, or mouse-wheel zoom — the visible window is not user-adjustable. Each chart occupies one `.qc-chart-cell` of configurable pixel height.

## Main Pane / Lower Pane

The two row kinds inside a `app-flex-chart` instance. The **main pane** renders price (candles + overlay indicators); **lower panes** render bounded/numeric indicators (trend strength, zones) in fixed slots `lower-1`…`lower-3`. `ChartDataAdapter.chartRows` divides vertical space between them via a configurable main-pane percentage (`FlexChartConfig.mainPanePercent`); active lower panes split the remainder evenly.

## Visible Window

The trailing slice of loaded bars a flex-chart displays, set by `FlexChartConfig.initialZoomDays` (bar count, despite the name). Distinct from the fetched dataset — the store always loads full history; the visible window is display-only. The Y-axis auto-fits to whatever bars fall inside the visible window.

## Trailing Stop

The only stop primitive. A policy attached to a Position that keeps a broker-held Protective Stop's trigger at a configured Trail Distance below the position's Water Mark. A static stop is the degenerate case — a Trailing Stop whose Water Mark never advances. Protection is enforced broker-side by the resting order at all times; the Trailing Stop's own machinery only tightens the trigger. Replaces the standalone "initial/static stop" concept.
_Avoid_: static stop, fixed stop, initial stop

## Water Mark

The most favorable price observed for a trailed Position since its Trailing Stop was armed. Seeds at the position's entry price and only moves in the favorable direction — for a long position, the highest price seen.

## Trail Distance

The percentage gap a Trailing Stop maintains between the Water Mark and the Trigger, configured per position.

## Trigger

The stop price a Trailing Stop's resting Protective Stop should carry: `waterMark × (1 − trailDistance)` for a long position. Compare "where the trigger is" (the resting order's actual stop price) against "where the trigger should be" (the derived value).

## Ratchet

The replacement of a resting Protective Stop with a new one at a raised Trigger after the Water Mark advances. Bounded by a minimum improvement threshold and a Ratchet Cooldown; the resting order continues to protect at its last trigger while a ratchet is deferred or fails.

## Ratchet Cooldown

The minimum elapsed time between consecutive Ratchets of one Trailing Stop, dampening order churn during fast favorable moves. Applies only to trigger raises — never to failure recovery or quantity corrections.

## Anchored VWAP

A VWAP variant that accumulates `typical price x volume` forward from a specific anchor bar instead of resetting per session. In ST the anchor bar is an Anchor Pivot's bar; the line extends to the latest bar while active. Two retracement scales (small/large) run side by side, each with a pivot-high and a pivot-low line.

## Anchor Pivot

A confirmed ZigZag Pivot whose bar seeds an Anchored VWAP line. Only confirmed pivots anchor - a projected (unconfirmed) pivot never does. A same-side pivot that replaces the current anchor is itself an anchor, and the replaced one was the live anchor until then. When a later same-side anchor confirms, the existing line continues through that anchor's Confirmation Bar and terminates there, and the new line starts on that same bar, so each terminated segment spans exactly one confirmation-bar-to-next-confirmation-bar interval.

## Confirmation Bar

The bar on which a ZigZag pivot first becomes knowable: `pivot bar + rightDepth`. An Anchored VWAP line is drawn only from its anchor's Confirmation Bar forward and never back to the pivot bar, which would show lines that could not have existed in real time. The VWAP itself still accumulates from the pivot bar.
_Avoid_: trigger bar (the existing ZigZag trigger dots mark where the deviation threshold was crossed, a different bar)

## History Window

The render filter for terminated Anchored VWAP segments. `historyStart` (optional date) selects an era - segments anchored on/after it render chronologically until `maxHistory` is reached. Unset, the most recent `maxHistory` segments render (oldest pruned first) so history runs to the latest bar. Detection itself is unaffected - the window only controls which segments draw.

## Option Order Ticket

An Order Ticket whose instrument is a single Robinhood option contract (`instrumentType = 'option'`). Carries the same signal provenance (signalContext, decisionIds) and bucket choice as an equity ticket, but its leg holds the Robinhood `option_id` plus `positionEffect` — the two values the broker order tools require. Staged lazily from the Option tab of the gallery Trade dialog rather than at Trade-click.
_Avoid_: option intent, contract order

## Contract Picker

The contract-choice UI on the Option tab: compact selects (expiration → strike → call/put) fed by `get_option_chains`/`get_option_instruments`, plus a paste field accepting contract details copied from the option-chain page. Either path resolves to a Robinhood `option_id` via `get_option_instruments`. Distinct from the OCC-contract-id selection used by the option-chain pages — the two instrument namespaces do not interoperate without a resolution step.
_Avoid_: option selector, chain picker

## Option Spread Order Ticket

An `OptionOrderTicket` whose `legs` array carries more than one leg — v1 scope is a two-leg **vertical debit spread** (same expiration, same call/put type, long + short legs, `positionEffect = open` on both). The RH wire is legs-oriented (`{option_id, side, position_effect, ratio_quantity}` per leg); `direction` is never sent — RH derives debit/credit from the legs. `quantity` is spread count; `price` is the net per-spread limit (debit). Requires the account's `option_level_3` + margin — `option_level_2` covers only single-leg strategies. Thread #2020 / Topic #942.
_Avoid_: multi-leg ticket (only OptionOrderTicket carries legs), combo order

## Leg Input Mode

One of three ways the Option tab's spread form produces its leg list: the **leg builder** (freeform per-leg side/type/expiry/strike selects, structure validated at submit), the **param builder** (type + DTE + target Δ pair → live leg resolution), and the **template list** (a `MANAGE_VARIANTS` cds/pds variant or strategy-manager session variant, expanded into the same param resolution). All three converge on one editable leg list — param/template output is inspectable and adjustable before submit.
_Avoid_: preset, strategy picker

## Live Leg Resolution

Deriving orderable contracts from Δ/DTE parameters against the **live** RH chain — nearest-DTE expiration → `get_option_instruments` → `get_option_quotes` → pick the contract nearest each target Δ — the same algorithm the BE signal-expression fill pass uses (`resolveLegLive` + `selectContractAtCoordinate`). Shared between FE and BE via `shared/` so the two paths cannot drift. Deliberately distinct from **pick-doc resolution** (`partnerOptionsDeltaPicksV1`): pick docs are corpus-materialized and yesterday-stale, so they answer "which contract fit this coordinate on date X" (replay/fill domains), never "which contract should I order now." Uses RH quote `delta`, not modeled greeks — Black-Scholes is not needed for selection. Thread #2020.
_Avoid_: delta pick (that's the pick-doc grid cell), strike guessing

## Savant Design System (savant-ds)

The shared design vocabulary for all Savant-* apps — design tokens plus SCSS pattern mixins shipped as a standalone package at `C:\aa\projects\savant-ds`, consumed by ST and SA via npm `file:` dependency. SCSS/CSS-only by design so both Angular versions consume it identically. The long-term replacement for per-feature visual language files and, eventually, for Angular Material.
_Avoid_: theme, style guide, daisyUI (rejected — Tailwind-coupled)

## Design Token

A named, single-source styling value exposed as a CSS custom property (`--ds-*` prefix) — color, spacing, typography, density, elevation. Tokens are the portable layer of the Savant Design System: framework- and version-agnostic, theme-swapped via `data-theme="dark"`.
_Avoid_: variable, constant, SCSS variable (tokens are emitted as CSS custom properties, not Sass vars)

## DS Gallery

The ST `/dev`-route showcase that renders every element the design system owns, each annotated with "seen in" provenance naming the source surfaces it generalizes. Doubles as the element inventory and the source of screenshots for mockups in planning docs.
_Avoid_: storybook, styleguide page, component library

## Theme

The app's active color token set — `dark` (default) or `light` (fallback). Swapped by the `data-theme` attribute on `<html>`, chosen via a header toggle, persisted in `localStorage`, and applied at bootstrap before first paint. Distinct from Palette: a theme is the mode, a palette is the color values within a mode.
_Avoid_: dark mode (describes only one variant), skin

## Brand Accent

The swappable neon hue that carries the app's identity — applied to accent surfaces, borders, headings, and glow effects, never to neutral surfaces. Surfaces stay a hue-free grey ramp in both themes; the accent is the only color that changes when the palette changes. Distinct from Direction Colors and status/feedback colors, which are semantic and do not swap with the accent.
_Avoid_: primary color (that's the Material name being replaced), highlight

## Direction Colors

The semantic up/down (long/short) color pair exposed as the `--ds-up` / `--ds-down` design tokens and consumed by badges, edges, pills, strips, banners, and P&L cells. User-pickable as a pair on `/dev/ds`; their values are preserved from the existing palette by default and are intentionally kept visually distinct from the Brand Accent.
_Avoid_: bullish/bearish colors, buy/sell colors (those are order-side labels, not the token names)

## Analysis Dataset

A versioned CSV of trade rows (one row per trade, ~45 cols: identity, provenance, outcomes, excursion, `ind.*` signal snapshot, `strength.*` computed context) generated on demand and stored in GCS (`analysis-datasets/{id}.csv`) with a metadata index doc carrying origin, params, provenance, row count, tags, and notes. Two producers: a **live snapshot** (export of `paper-trading/trades/items`) and a **replay run** (signals regenerated from SDS bars, walked through an exit rule). Snapshots are append-only — a new generation is a new dataset, never an overwrite. Thread #1059.
_Avoid_: materialized analysis collection (rejected — the CSV is the substrate), report

## Slice

A named, saved filter predicate over Analysis Dataset columns (e.g., `signalType=V2_LONG & zoneV2=4`), persisted as JSON in GCS (`analysis-slices/{id}.json`) and applicable to any dataset — the vehicle for testing whether a single-symbol finding generalizes.
_Avoid_: saved query, view

## Trade Row

One flattened record per paper trade in an Analysis Dataset — the analysis grain. `tradeRetPct` is direction-aware (shorts profit when the symbol falls); `symbolMovePct` is direction-neutral. Live rows carry ledger-observed entry/exit/marks; replay rows observe only OHLC + regenerated indicators, with entry/exit/outcomes modeled under the run's recorded conventions. Analysis views compute on `status=CLOSED` rows only — open trades are quarantined, not excluded from the file.
_Avoid_: observation (that's raw inputs), ledger entry

## Tracked Symbol Universe

The upstream-owned set of symbols ST's data pipeline syncs and scans — ~925 names fetched via `partnerListTrackedSymbolsV2` and cached at `app/trackedSymbolsCache`. Read-only from ST; membership changes happen upstream (adds arrive via `partner-symbol-added` Pub/Sub → backfill → `rh-agent-symbols` enable). Distinct from user symbol lists, which are locally writable triage buckets layered on top.
_Avoid_: watchlist, symbol list, tracked list (ambiguous without "universe")

## Zone Window Status

The sign of a symbol's most recent higher-timeframe `zoneV2` value — `long` (> 0), `short` (< 0), or `neutral` (= 0) — mirroring what the zone-window indicators plot on the chart (green dot = long window open, red = short, both = neutral). Persisted per symbol on `st-symbols/{SYM}` as `weeklyZoneWindow` / `monthlyZoneWindow` (+ `*BarDate`, `zoneWindowComputedAt`), stamped by `stProcessSymbol` on every worker run. Surfaced to users as derived `zw:{tf}-{status}` filter keys in the list-picker — pseudo-lists like `OPTIONS_ENABLED`: an attribute of the universe, not a Symbol List (no per-user doc, no membership to toggle). `barDate` records which HTF bar produced the status — it is always "as of the last worker run".
_Avoid_: zone window state (ambiguous with the on-chart window open/close rendering), zone list (collides with Symbol List vocabulary)

## Derived List Filter

A pseudo-filter over the Tracked Symbol Universe whose membership derives from symbol attributes (worker-written `st-symbols` fields) rather than a `st-symbol-lists` doc — e.g. `zw:w-long`, `zw:w-short`. Selected via the **derived-filter dropdown**, the second picker beside the list dropdown on the four list surfaces; the list pick decides the pool and the derived pick narrows it by intersection (`list ∩ derived`). Single-select + neutral "none" per surface, session-scoped (app-wide pick persistence is deferred to Topic #1983). `OPTIONS_ENABLED` is attribute-derived too but deliberately stays in the list picker's `Universe` group (committed vocabulary), not in the derived dropdown.
_Avoid_: pseudo-filter (names the class, not the dropdown concept), zone filter (ambiguous with on-chart zone indicators)

## Untracked Symbol

A symbol returned by a scan (or entered manually) that is absent from the Tracked Symbol Universe — the scanner badges it "new". Untracked symbols have no synced `symbol-data` bars and no list memberships; they can still be filed into triage lists (membership ≠ tracking — universe enrollment stays upstream, ADR-011) and chart via on-demand RH historicals.
_Avoid_: unknown symbol, foreign symbol

## Scan Recipe

A named, code-versioned `preview_scan` bundle — filter set (unit-corrected expression filters, optional `symbol` scope), result columns, and sort — surfaced as a menu item on the Scanner page. Encodes the scanner field-guide corrections (fraction thresholds, ANY_OF/IN_LIST scoping); users pick recipes, never raw filters.
_Avoid_: screen (RH's word), saved scan (that's the RH-account entity)

## Curation Proposal

The persisted artifact of a Scanner compare run (`st-scanner/proposals/items/{id}`): recipe, timestamp, matched count, and the four buckets — add candidates (matched ∧ untracked), drop candidates (tracked ∧ failed), dead/uncovered (tracked ∧ absent from scanner), no-data (tracked ∧ returned-but-blank). Proposals are the output; applying them to the universe is a deferred decision.
_Avoid_: diff, recommendation, plan

## Dead Symbol

A tracked-universe symbol the Robinhood scanner never returns even when explicitly scoped via `symbol ANY_OF` — delisted/acquired or unsupported. Surfaced in its own proposal bucket, separate from quality failures (verify before dropping).
_Avoid_: invalid symbol, missing symbol

## Scan Latest Run

The most recent discovery-scan result for one Scan Recipe, persisted as a single doc per recipe (`st-scanner/latest-runs/items/{recipeId}`) and overwritten each time a discovery path completes. Carries the full matched row set plus run metadata (ranAt, matched count, truncation flag). Only discovery scans write it — a prune evaluation never replaces it. It is the read model for viewing scan output outside the Scanner page's session.
_Avoid_: scan history (one layer deep, not a history), cached scan (ambiguous), proposal (that's the compare artifact)

## Chart View

The generic symbol-list chart viewer page at `trading/chart-view`, repurposed from the former chart-review page (`signals/charts`). Presents a list-source selector and symbol list in the left pane with three D/W/M Flex Charts in the detail pane. Decoupled from ST signal runs — any list source can feed the pane, and non-tracked symbols render via ephemeral RH OHLCV data.
_Avoid_: chart review (the retired name), signal charts


## Active Chart

The chart a toolbar action targets on a multi-chart surface (Chart View's D/W/M panes). In single-chart mode the active chart is the selected interval; in the triple layout it is the last-clicked cell (`activeChartInterval` + `setActiveChart`, marked by `.active-chart` styling). Range pills and the indicator badge both act on the active chart.
_Avoid_: focused chart, selected chart (the interval pill selects a mode, the active chart is the action target)

## Bar-Count Range

A chart range preset expressed as a literal number of bars (`25`, `50`, `100`) rather than a calendar window (`6M`, `1Y`, `5Y`) — the pill sets the visible window to the last N bars of whatever interval the chart renders. Per-chart state (#1616): each D/W/M chart owns its selection, applied to the Active Chart.
_Avoid_: recent (the retired preset), window (a zone/indicator concept)
## Backtest Template

A named, developer-curated strategy configuration registered as its own strategyId in the backtest strategy registry — e.g., "sell one 45DTE 20Δ put daily, hold to expiration" (`csp-45-20`). Several templates share one adapter implementation, differing only in default parameters (DTE band, target delta, validation tolerance). Distinct from a Parametric Spread Template (a spread-builder form configuration) — same word, different domain object.
_Avoid_: preset, strategy variant

## Selection Replay

The run shape used by template-driven options backtests: for each trading day in the entry window (start date through the latest available data day), record the contract the template's rules would have opened — sourced from SA Pick Documents, not computed locally. There is no portfolio mark-to-market simulation; each selected contract's own Contract Series is its lifecycle history, and exits are modeled later at analysis time, not during the run.
_Avoid_: simulation, paper-trade replay (the engine's live instance path)

## Pick Document

An SA-produced JSON document for one `{symbol, option type, target delta, expiration rule}` coordinate (e.g., `{QQQ, put, −0.15Δ, nearestDte:30}`) covering a date range — `days` maps every trading date to that day's pick (`contractId`, expiration, strike, actual delta, IV, mark, bid/ask, volume, open interest, underlying close) plus `pickCount`/`missCount` coverage stats. It is the per-day answer to "what contract does this rule pick" — the contract-selection primitive; single- or multi-leg positions are built by matching pick docs. **Direction-neutral**: a pick identifies the contract, never the order side — BTO/STO comes from the strategy consuming it. Carries a `gridVersion`.
_Avoid_: pick list, selection file, chain snapshot

## Contract List

The persisted output of a Selection Replay: one row per entry date carrying either a Replay Position (`legs[]` of resolved contracts — a single-leg template produces exactly one) or a `no-selection` marker for a day any leg's Pick Document reports a miss, with per-leg miss detail (which coordinate failed + its SA miss status). Reviewable as a table; each row links to the contract's Contract Series. Distinct from Selected Positions (the Spread Time Series Viewer's session-working list).
_Avoid_: trade list (no simulated trades exist yet), picks

## Symbol IV Series

A per-symbol daily implied-volatility time series produced by SA as part of its corpus ingest. Not consumed by Selection Replay (Pick Documents already carry per-day IV); available for later analysis surfaces.
_Avoid_: IV index (implies an exchange product like VIX), realized vol

## Result Set

A saved performance-analysis output produced by evaluating an exit strategy over every contract in a Contract List — computed over each contract's Contract Series and persisted as one result doc per (Contract List × exitId) under `st-options-analysis-results`. The analyzer evaluates the whole Exit Registry over a Contract List (the exit-event matrix): each `(contract, exitId)` pair produces an independent trade record (`exit`/`expired`/`error`) plus a per-exit-type aggregate. Many Result Sets can share one Contract List; comparing them across exit types is the analysis goal.
_Avoid_: report (that's the rendered artifact), experiment

## Exit Registry

The code-curated catalog of exit strategies (`shared/options-analysis-registry.ts`) — each entry is an `exitId` + evaluator `kind` + params (e.g., target-90, stop-200, dte-21, expiry). Every registered strategy is evaluated independently over each contract's full series through expiry; one strategy firing never truncates another's scan. Versioned via `EXIT_REGISTRY_VERSION` so result docs record which rule set produced them.
_Avoid_: rules engine (implies a runtime DSL — entries are code, not data)

## Replay Template

A named selection-recipe **shape** in the code-curated template registry (`shared/options-replay-templates.ts`): an id, display name/description, leg roles with delta/DTE **bands**, and a credit/debit structure — e.g., "put credit spread: short leg 15–35Δ, long leg 5–15Δ, legs share expiry." A run consumes a Template Variant (the concrete point inside the bands), never the bare shape. Templates are immutable, generated data — no user-editing surface, no Firestore store; the registry library is extended by code, and one-off custom variants travel inline on the run request. Distinct from a Backtest Template (the strategy-registry id) and a Parametric Spread Template (the spread-builder dialog's form configuration) — three different objects sharing the word.
_Avoid_: template doc, Firestore template, strategy preset

## Template Variant

One concrete instantiation of a Replay Template — every leg's coordinate pinned to a specific grid value inside the template's bands (e.g., "20Δ/5Δ @ 45DTE" from the put-credit-spread template). The unit a run actually resolves: `optionsReplayStart` accepts a variant id or an inline variant definition and stamps the resolved variant onto the run doc so the record stays self-describing. Enumerated from a template's bands at run/sweep time and discretized by the pick-doc grid (19 delta cells × 10 DTEs × 2 types).
_Avoid_: template (that's the shape), permutation (that's a backtest-simulator concept)

## Template Leg

One element of a Replay Template or Template Variant. Two kinds: an **option leg** is an independent pick-doc coordinate ({option type, delta or delta-band, expiry rule}) plus an order side (BTO/STO) stamped at selection time; a **stock leg** is long/short the underlying itself, marked at the underlying price — no Pick Document, always resolves. Each option leg resolves against its own Pick Document cell and need not share type or expiry with siblings, so verticals, condors, calendars, diagonals, and covered-call hybrids (stock + option) are all expressible. Long option legs span the full grid (all deltas, all DTEs — LEAPs are a variant value, not a separate template); short legs carry low-delta bands by convention. Naked short templates exist for backtest completeness — blocking them from live/paper execution is a separate mechanism, not a registry omission. Credit/debit character for same-type same-expiry option legs derives from delta ordering (the higher-|Δ| leg is the pricier one); for calendars/diagonals the family recipe fixes it by expiry structure. Legs are atomic on option legs: a Replay Position exists only when every option leg picks on the entry date.
_Avoid_: pick (that's one day's resolved contract), leg row

## Replay Position

One Contract List row — `{entryDate, legs[]}` — recording the position the Template Variant's recipe would have opened that day. The row IS the position: the unit that Result Set evaluation (exits, MAE/MFE) and review surfaces consume — never leg-granular. Exists only when every Template Leg picked that day (atomicity), otherwise the row is a `no-selection` marker carrying per-leg miss detail (which coordinate failed + its SA miss status). Its daily mark is `Σ long leg marks − Σ short leg marks`, with a leg's contribution frozen at intrinsic settlement after its own expiry — the single series fed to the Exit Registry. Distinct from a Position Group — the execution-side lineage anchor over live/paper artifacts; a Replay Position is a would-be selection record.
_Avoid_: spread row, leg group, position group (that's the st- ledger entity)

## Minted Option Leg

A `PositionLeg` union member (`shared/options-replay-contracts.ts`, Thread #1963) for engine-minted option positions — strategy-instance/paper-ledger legs carrying only real stored fields (`contractId`, `optionType`, `side`, `strike`, `expiration`, `openDate`, optional `closeDate`/`quantity`/`premium`/`outcome`). Discriminated by `minted: true` (`PositionOptionLeg` holds `minted?: never` — mutual exclusion is compile-time); `isMintedOptionLeg` narrows. Every emit surface treats it identically to a pick-doc leg (reads only shared contract fields); display sites branch on it and render `—` for absent entry-day snapshot cells (delta/IV/mark/bid-ask/volume/OI/underlyingClose) — those fields are never fabricated.
_Avoid_: pick-doc leg (the snapshot-carrying `PositionOptionLeg` variant), synthetic leg

## Manage Template

A spread **shape** for the Strategy Manage domain (`shared/manage-variant-contracts.ts`, Topic #137 Thread #1510): an id, display name, an ALL-CAPS `code` used as the instance-ID SPREAD segment, and `ManageTemplateLeg[]` slots in template-defined order — each slot a `role` + `side` (+ option type and delta/DTE **bands** for option slots), with no concrete coordinate pinned — e.g., "call debit spread: long 35–55Δ, short 25–45Δ, 25–45 DTE." Same shape-vs-concrete split as Replay Template / Template Variant, but manage templates drive live/paper instance IDs rather than pick-doc enumeration. Most templates arrive via the external catalog artifact; ad hoc variants compose in-app.
_Avoid_: template (overloaded — Backtest Template, Replay Template, Parametric Spread Template are different objects)

## Manage Variant

A Manage Template bound to concrete per-leg Δ/DTE — the named recipe a Manage Instance runs: `{id, name, templateId, dte, legs: VariantLeg[]}` where legs reuse the canonical `VariantLeg` union (`OptionLeg`/`StockLeg`) from `options-replay-contracts.ts` in template-defined order — e.g., "call debit spread 50-40 30" (long 50Δ, short 40Δ, 30 DTE). Stop type is NOT part of a variant — it binds at instantiation, so one variant can run under different stops. Registry variants arrive via the external catalog artifact; ad hoc variants are ephemeral (exported to JSON, never persisted) and are embedded whole on the instance doc.
_Avoid_: strategy (that's the loose UI noun), template variant (that's the replay-domain instantiation)

## Manage Instance

`variant × symbol × stopType` — a doc on `st-strategy-instances/{id}` (`shared/manage-instance-contracts.ts`) that gates whether the engine's noon-PT routine opens positions: `{id, variantRef, variant (embedded snapshot), symbol, mode, trigger, stopType, runState, userId, ...}`. The ID is `{SYM}-{SPREAD}-{DTE}-{ΔLEGS}-{STOP}` ALL CAPS — unique by construction (no duplicates; re-running toggles `runState`, never a new doc). `runState` is `UNSTARTED→ACTIVE⇄STOPPED` — deliberately NOT `lifecycleState` (new wire field, no enum reinterpretation; STOPPED inherits the legacy "no new opens, positions still managed" semantics and is restartable). `mode` is `paper|real` (v1 paper-only); `trigger` is `daily|signal` (daily = opens every noon-PT routine; signal = opens when an ST signal fires for the symbol at that routine). `stopType` is `ALL` for paper (every registered exit tracked observationally) and exactly one concrete code for real (`ALL` on real is an invariant violation — `isValidModeStopType`). Distinct from `StrategyInstanceConfig`/`StStrategyInstance` — the legacy scheduled-trader schema the manage model replaces on the same root.
_Avoid_: strategy instance config (the legacy schema), run (that's a backtest/replay doc)

## Grant Lineage

A Robinhood OAuth grant and every credential store holding a copy of its current refresh token — the KMS-backed `rh-agent-credentials/bundle` doc, the local DPAPI file, or an env-secret bundle. Robinhood rotates the refresh token on each refresh, so a lineage is single-writer: the first store to refresh invalidates every sibling copy (a **lineage fork** — e.g. `export-credential-bundle` → `upload-rh-credential` seeding a second store — kills all siblings on the next refresh). Copying a live grant between stores forks the lineage; each store must either own a distinct grant or the fork must be managed. Bug #1658 / Topic #657.
_Avoid_: credential copy, token sync, shared credentials (implies safe sharing — it is not)

## Internal Bar Strength (IBS)

A bounded 0–1 measure of where a bar's close sits within its high–low range — `(C−L)/(H−L)` — expressing late-bar momentum: 1.0 = closed at the bar's high, 0.0 = at its low, 0.5 = midpoint (also the value for zero-range bars, where H = L). Computed on the signal bar and stamped on every `st-signals` doc (`indicators.ibs` + `ibsVersion`) as provenance. It *was* a directional emission filter (long required IBS ≥ `ibsThreshold`, short ≤ `1 − ibsThreshold`) until Thread #1996 moved suppression off the persistence path — emitted/suppressed win rates measured equal, so every candidate now persists; `partitionByIbs` still classifies for display (ghost dots behind the toggle) but nothing is excluded at write time. Thread #1665 (filter) + Thread #1996 (display-only suppression) / Topic #261.
_Avoid_: oscillator (IBS is not a standalone plotted indicator — it is a display classifier + doc provenance inside the signal algo)

## IBS Availability

Whether an IBS value is meaningful enough to classify a signal. The IBS function returns `undefined` while a bar is still developing and too young — a daily bar before the configured activation time (default 12:00 ET), a weekly bar before mid-week (default Wednesday). Completed bars always return a value. `undefined` lands in `emitted` (can't evaluate, don't judge) and persists as `indicators.ibs: null`.
_Avoid_: cutoff (implies disabling evaluation — the value is absent, not bypassed), Developing Daily IBS (availability is about WHEN a value exists, not a separate IBS variant)

## IBS-Suppressed Signal

An ST Trend Rider candidate signal that satisfied the zone state machine but failed the IBS threshold on its signal bar. Since Thread #1996 it is **persisted** — a normal `st-signals` doc like any emitted candidate (the doc carries no verdict; suppression is a display classification, not a data exclusion). In the `dotMarkers` payload it still lands in `suppressed[]` and renders as a hollow/dimmed ghost dot when the visibility toggle selects `suppressed`/`both`, so the filter's kill rate stays visually evaluable.
_Avoid_: filtered signal (ambiguous with other filters), rejected signal (implies it was excluded — it persists), non-persisted signal (pre-#1996 meaning)
## Liquidation Net Mark

The signed dollar value a multi-leg option position would liquidate for at current marks — `Σ(legValueSign × mark × multiplier × quantity)` with LONG +1 / SHORT −1 (`shared/options-position-math.ts` `netMarkValue`, #1710). Credit structures mark negative (a liability — what it costs to close); debit structures mark positive (an asset). The live position-lifecycle convention and the sign-inverse of the backtest's cost-to-close series (`options-analysis/position-net.ts` `signFor`: SHORT +1 / LONG −1) — same Σ shape, opposite pole; the two spaces are never interchangeable. An `undefined` netMark means unpriceable — a missing leg mark never zero-fills.
_Avoid_: currentValue (the legacy unsigned Σ lastMark — superseded), mark (that's per-leg), cost-to-close (the backtest's opposite-sign convention — same magnitude, flipped sign)

## Signed Entry Premium

The cash flow at position open expressed in liquidation space — `−entryNetMark` (`shared/options-position-math.ts` `signedEntryPremium`): positive for credit structures (premium received), negative for debits (premium paid). The uniform P&L identity is `unrealizedPnl = signedEntryPremium + netMark = netMark − entryNetMark` — one formula for every posture, no credit/debit branching. Supersedes the unsigned `premiumCollected` convention (cash-in only, 0 for debits) for lifecycle math.
_Avoid_: premiumCollected (unsigned legacy field — not a signed value), credit/debit (a posture label, not the number)

## Canonical Variant Display Name

The derived display string for a Manage Variant — `'{template name, lowercase} {dte} {optionΔs joined}'`, dte-first (e.g., `call debit spread 30 50-40`), produced by the single generator `variantDisplayName` (`shared/manage-variant-display.ts`, #1711). The generator derives only when the structure is truthful — template resolves, legs conform to its slots (arity + option/stock kind + credit/debit direction), one uniform `dte`, and every Δ renders canonically; otherwise the authored `variant.name` stands as the honest label (custom and malformed variants keep their name). Supersedes reading stored `name` strings at display seams — the fix for stored variants seeded with shuffled segments (`50-40 30`, deltas-first).
_Avoid_: variant.name (the stored string — authoritative only as the fallback), suggestedName (the create dialog's private preview — a second impl slated to consume this generator in #1717)

## Position Mark

The order-level exit price stamped on `marks[date].mark` by the unified position-grain mark pass — `orderPriceForLiquidationValue(netMark, order, legs)` (`paper-trading/ledger.ts`, #1712): the position's signed liquidation net mark, sign-flipped for SHORT orders and divided by `qty × multiplier` so it lands in order-price space — the price eval/settlement fills the whole order at. Positive for both postures (a SHORT exit mark is the cost to buy the order back; a LONG exit mark is the sale value). Distinct from Liquidation Net Mark, which stays in per-unit signed liquidation space (credits negative, debits positive) and never reaches `marks[]`.
_Avoid_: netMark (the liquidation-space Σ — sign-inverted for credits and not scaled to an order price), lastMark (per-leg quote price), markPrice (generic alias — say Position Mark)

## First-Fire

The intraday evidence of an exit rule's first crossing for a live manage position — `firstFiredAt` (ISO tick timestamp) + `firstFiredMark` (the tick's Position Mark at the cross), stamped by the per-tick shadow-eval on the analysis record and sticky thereafter: later ticks never move it, the EOD scan carries it forward on rebuild, and a re-cross after a scan 'open' rewrite resolves the exit at the ORIGINAL fire's date/mark rather than stamping a second "first" (#1713). Tick-grain vs the record's day-grain `exitDate` — first-fire says when the rule first *saw* the condition intraday; exitDate says which market day the outcome resolves to.
_Avoid_: exitDate (day-grain resolution, not intraday evidence), terminalMark (the mark the economics resolved at — equals firstFiredMark on fired records, means something else on 'open' records)

## Leg In

The two-phase execution pattern for a two-leg spread order ticket: fire the long (debit) leg first, then the short (credit) leg only after the long fills — never submit the short uncovered. Persisted on the spread ticket as `legIn` (`st-order-tickets`), with `phase` running `pending` → `longSubmitted` → `longFilled` → `shortSubmitted` → `filled`; `failed` = the long never landed (terminal, short never fires) and `incomplete` = the long filled but the short never landed (manual-unwind flag, never auto-resolved). Per-leg `orderId` is the resume-on-reopen anchor — an in-flight leg can be re-polled after a session restart without server machinery.
_Avoid_: multi-leg order (implies one atomic broker order — this is deliberately sequential), spread order submission (the leg-in is the execution lifecycle, not the ticket's order terms)

## Pre-window W/M bars

Weekly/monthly `symbol-data` bars dated BEFORE the sync lookback windows (monthly ~8y, weekly ~7y, daily ~7y). SA only re-serves the window, and the writer is union-merge — so bars older than the window are never re-pulled and survive whatever basis they were first ingested on. They are also invisible to the daily-basis audit (no daily coverage to compare against). Healing requires an explicit deep SA pull (the partner serves full history on request; the window is our constant, not their limit). #1955.

_Avoid_: assuming re-pulls fix old bars — they silently don't reach them
