# Paper Trading — As-Built & User Guide

**Topic:** #553 — Paper Trading Infra  
**Domain:** PAPER-TRADING  
**Type:** AS-BUILT  
**Status:** Living document — iterate to confirm feature coverage  
**Created:** 2026-10-01  
**Last Updated:** 2026-12-19  

**Threads covered:** Core Infra (#554–#569), Trade Exits (#652, #663–#676,
#720, #724), Signals Auto Paper Trade (#904), Historical Signal Replay
(#906), Trade Analysis & Forensics (#1059), Signal Selection (#1117 —
thread complete through #1975)  
**Purpose:** A full feature/capability inventory of paper trading as it exists
today — what it does, how to use it, and what outcome to expect. We iterate
on this doc to confirm the build matches intent; when confirmed, it stays as
the user guide.

---

## 1. What it is

A simulation layer running alongside live trading. Signals and strategy
instances produce **paper trades** — full lifecycle simulations priced off
real Robinhood market data but touching no real orders. Paper activity lives
in its own ledger (`paper-trading/{kind}/items/{id}` anchor docs) so it never
mixes with real positions.

Purpose per the vision: **execution practice** — did you make the move, react
correctly, stay patient. (Historical exit-policy comparison belongs to
backtesting, not here.)

## 2. The mental model

| Thing | What it is |
|---|---|
| **Paper account** | One per user. `cash`, `equity`, `realizedPnl`, `openTradeCount`. Starts at $0 — cash is tracked but never enforced; negative balances are permitted and visible. |
| **Paper trade** | A simulated position with legs, fills, marks, a governing exit run, and realized/unrealized P&L. Statuses: `PENDING` → `OPEN` → `CLOSED` / `EXPIRED` / `ASSIGNED` / `CANCELLED`. |
| **Trade source** | `STRATEGY` (engine instance), `SIGNAL` (accepted signal), `MANUAL` (enum exists; no producer yet). |
| **Cohort** | All trades spawned from one accepted signal — the equity trade plus option-expression trades. |
| **Exit variant / governing run** | One configured exit rule per trade (`trailing-{pct}`). Only trailing-stop is governing-eligible; `none` is a legacy inert key that can never fire. |
| **Strategy instance** | A saved strategy config (`symbol`, option type/side, delta + DTE bands, frequency, openTimePT, governingVariant) that opens paper positions on a schedule. |

## 3. Firestore layout

Paper docs live under one anchored root, renamed under the `st-` prefix
convention: `st-paper-trading/{kind-anchor}/items/{id}` (legacy:
`paper-trading/...`). Two kinds moved out to their own roots — cohorts →
`st-position-groups`, instances → `st-strategy-instances`.

| Anchor | Contents |
|---|---|
| `accounts` | One account doc per user (`cash`, `equity`, `realizedPnl`, `openTradeCount`) |
| `trades` | Every paper trade (legs, fills, marks, variantRuns, status) |
| `stats` | Nightly rollup docs — `all`, `inst-*`, `var-*`, `cohort-*`, `sig-*`, `sym-*` scopes, each with an equity curve |
| `raw-quotes` | Capture-time quote snapshots (entry/fill provenance) |
| `analysis-datasets` | Dataset index docs — run params + slice pointers (§8) |
| `analysis-slices` | `TradeAnalysisRow` payloads for a dataset slice |
| `signal-rejections` | Curation dispositions — rejected occurrences (§7) |

Sibling roots the lifecycle touches:

| Root | Contents |
|---|---|
| `st-order-tickets` | Universal order tickets — `{liv|pap}_{id}`; staged signal expressions live here until the fill pass |
| `st-position-groups` | Position-group lineage — a signal's equity trade + expression trades + staged tickets under one anchor |
| `st-signals` | Signal occurrence docs (nightly ingest) — the review pane reads *computed* candidates instead since #1767 |
| `st-runs` | Nightly run docs (`st-runs/{runId}/jobs/{SYM}`) |
| `st-config` | Config docs — `autoPaper` (auto-mint gate, disabled — §4d), `signalReview` |

## 4. How trades get created

### 4a. Signal → paper (single, per ticket)

**Where:** Signal Order page (`/trading/live`), per staged ticket.

**How:** A staged ticket with signal context shows **Accept as Paper**. Edit
the ticket first (quantity — the order ticket's sizing wins); the confirm
dialog previews exactly what will be submitted. On confirm, `paperSignalOrder`
fires with the ticket's `refId` as idempotency lineage.

**What happens:**

1. A **cohort** doc is created (`sig-{signalId}` scope lineage).
2. An **equity trade** fills immediately at the live RH equity quote → `OPEN`.
3. One **PENDING expression trade** per direction-mapped template (below) is
   queued — these resolve at the noon-PT expression fill pass.
4. The ticket gets a teal **PAPER** badge and stays in the ticket list as
   provenance. Bulk "remove selected" skips paper tickets.

**Expression templates** (fixed today, configurable later):

| Signal direction | Template | Expression | Option | Side | Delta | DTE |
|---|---|---|---|---|---|---|
| LONG | `csp-030-45` | CSP | Put | Short | 0.30 | 30–60 (target 45) |
| LONG | `lc-050-30` | LC | Call | Long | 0.50 | 20–45 (target 30) |
| SHORT | `sc-030-45` | SC | Call | Short | 0.30 | 30–60 (target 45) |
| SHORT | `lp-050-30` | LP | Put | Long | 0.50 | 20–45 (target 30) |

Every cohort trade gets one **governing variant run: `trailing-8`**
(8% reversal off the favorable water mark). Signal cohorts seed no shadow runs.

### 4b. Signal → paper (batch)

**Where:** Order Queue panel on `/trading/live`.

**How:** Check staged tickets → **Send N to paper** appears when checked
tickets are paper-eligible (STAGED status + signal context). Converts each
checked ticket through the same `paperSignalOrder` path; the button disables
while sending and shows a count of eligible tickets only.

### 4c. Strategy instances → engine trades

**Where:** Strategy Builder (`/options/strategy/build`), linked from the
dashboard header.

**How:** Create/edit an instance — symbol, option type/side, target delta,
DTE band, frequency, `openTimePT`, and the **Governing Variant** section
(family + param → a `trailing-{pct}` key; only trailing-stop is offered,
param must be a sane 0 < pct < 100). Saving writes the instance doc; the
engine picks it up on its lifecycle (`ACTIVE` opens new positions; `PAUSED`/
`STOPPED` manage existing only).

**What happens:** the nightly **selection pass** (after SDS close sync) picks
a contract from the overnight delta grid; the **open pass** (every 5 min,
6 AM–1 PM PT weekdays) opens the position at the instance's `openTimePT`,
respecting overnight-move limits. Positions open as `OPEN` engine trades
carrying the instance's governing variant (ineligible/missing keys warn and
default to `trailing-8`).

### 4d. Signal curation → paper (symbol-review pane, Thread #1117)

**Where:** `/signals/symbol-review` — the primary signal→paper path today.

**How:** per occurrence, the user **accepts** (list row, or click the dot on
the chart) or **rejects** (Shift+click the dot / row action). Accept writes a
curation claim and calls `generatePaperSignalTrades`, which mints via
`backfillSignalTrade` — the equity trade enters **at the signal bar's
close** regardless of when the accept happens (same `signal-bar-close`
convention as replay). Reject writes a durable `signal-rejection` doc.

**What the curated mint produces:** the equity trade + a pick ticket — it
stages **no expression tickets** today (the older `paperSignalOrder` path
does fan out to expressions). Signal-expression fan-out on accepts is
Thread #1829's work.

**Auto-mint is retired:** the #904 auto-ingest task (`stAutoPaperIngest`,
enqueued per run completion) is gated on `st-config/autoPaper.enabled` —
flipped off under #1652 and left that way; curated accepts replaced it.
Legacy auto-minted signal trades were wiped (#1651).

## 5. The lifecycle machinery (scheduled passes)

| Pass | Schedule | What it does |
|---|---|---|
| **Open pass timer** | Every 5 min, 6 AM–1 PM PT, Mon–Fri | Opens positions for instances whose `openTimePT` matches the slot. No-ops before 6:30 AM. |
| **Expression fill pass** | Noon PT, Mon–Fri | Resolves PENDING expression trades: RH chains → instruments → quotes → delta/DTE contract selection → entry fill → `OPEN`. |
| **Mark pass** | Every 30 min, 6:50 AM–1 PM PT, Mon–Fri (also `optionsMarkPassManual` callable) | Refreshes option marks on open engine positions AND open signal trades (same cadence so governing trailing stops have fresh marks). |
| **Nightly chain** (SDS consumer) | After nightly symbol-data sync | Per market date: **exit-eval pass** (global) → **signal settlement** (global) → per-instance **settlement + held-shares marking** → **stats rollup**. |
| **Stats pass** | End of nightly chain | Recomputes all stats scopes + equity curves. Batch, not realtime. |
| **Auto-paper ingest task** | Per run completion (Cloud Task) | `stAutoPaperIngest` — auto-mints signals to paper. **Gated off** (`st-config/autoPaper.enabled = false`, #1652); machinery stays deployed behind the config gate. |

### Settlement semantics (both sources, symmetric since #720/#724)

- A leg settles when `leg.expiration <= runDate` — a skipped night or
  midnight-boundary date mismatch retries automatically, never zombies.
- The settlement close is looked up **at the leg's expiration date**, walking
  back up to 7 calendar days for weekend/holiday expirations (a Saturday
  expiry settles at Friday's close). Never before the position's open date —
  a stale-close attempt errors loudly.
- **All legs OTM** → `EXPIRED_WORTHLESS`: premium fully realized, governing
  run exits at 0, marks dated to the *observed* trading day (honest dating:
  `closeDate`, `dailyUpdate.date`, `assignedAt`, exit events all carry the
  observed bar's date, not the run date).
- **Signal trades, any ITM leg** → cash settlement at net intrinsic
  (intrinsic buyback model — no held-shares seam for signal trades).
- **Engine trades, any ITM leg** → **loud error, stays eligible** (no
  brokerage outcome checker is wired — see #728). Deliberate: it refuses to
  fabricate `EXPIRED_WORTHLESS` for an ITM position.
- Engine `ASSIGNED` positions convert to held shares, marked by the
  held-shares pass each night.

### Exit evaluation

- One governing `trailing-{pct}` run per trade evaluates at each mark/nightly
  pass; a trigger closes the trade at the mark price, finalizes the run, and
  books realized P&L to the account.
- Other variant families (`initial-stop`, `time-stop`) have real evaluators
  but are not governing-eligible (product gate: one trailing stop per trade,
  mirroring a real broker). `limit-stddev` is a stub. Shadow/counterfactual
  runs exist in the eval machinery but nothing seeds them today —
  `SIGNAL_SHADOW_VARIANT_KEYS` is empty.

## 6. The dashboard (`/trading/paper`)

- **Header stats** — Cash, Equity, Realized P&L, Unrealized P&L, Capital
  Required, Open count. Negatives render red, never hidden.
- **Group by** — repivot the trades table: All / Strategy instance / Signal
  cohort / Exit variant / Expression / Symbol. Clicking a group's chart icon
  points the equity curve at that group's stats scope.
- **Trades table** — per trade: symbol, expression, legs, side, entry/exit,
  last mark, realized + unrealized P&L, status.
- **Cohort drill-down** — in cohort grouping, expand a group: trades grouped
  by expression, each with legs, last mark, and variant outcome.
- **Equity curve** — cumulative P&L for the selected stats scope. Populates
  only after the nightly stats pass has run at least once.
- **Close / cancel actions** (#670/#671) — per-row close (OPEN trades, at the
  live quote, confirm dialog) and cancel (PENDING) with a `CANCELLED` status
  chip; the strategy builder's governing-variant select is trailing-only
  with an 8% default (#672).
- **Strategy Builder link** — straight to instance management.

## 7. The signal-review pane (`/signals/symbol-review`) — Thread #1117

The curation surface: which detected signals become paper trades, decided
occurrence by occurrence. This replaced auto-minting as the primary
signal→paper path.

- **Queue picker** (`getSignalReviewQueue`) — symbols ranked by mintable
  occurrence counts; filter/sort; collapses to a rail once a symbol is open.
- **Per-symbol review** (`openSignalReview`) — the per-symbol open seam:
  computed occurrences (straight from the indicator engine — no `st-signals`
  doc required since #1767) + curation stamps + existing claims. The legacy
  `getSignalReviewBundle`/`listOccurrences` path is retired (#1768).
- **Occurrence list** — every detected occurrence with its disposition:
  undecided / accepted (minted) / rejected. Filter chips, month-band row
  shading, V1/V2 colored chips, cap of 150 rows + "Show N older".
- **Chart** — daily signal dots rendered from computed output (emitted +
  IBS-suppressed ghosts). Accepted dots gain a backing ring; rejected dots
  show a cross marker. Snap-to-bar cursor mode, row↔chart sync (click a row
  → chart jumps to that bar; go-to-date control; bar paging).
- **Accept** — row action or click the dot → claim + mint via
  `generatePaperSignalTrades`/`backfillSignalTrade` (§4d). Minted claims are
  idempotent per occurrence.
- **Reject** — Shift+click the dot or the row action → `setSignalRejection`
  writes a `signal-rejection` doc; the disposition propagates to every
  surface reading that symbol's occurrences.
- **Delete** — `deletePaperTrades` cascade-removes minted trades (curated
  deletes land under #1576).

## 8. The trade-analysis pipeline (`/trading/analysis`) — Threads #1059/#906

The forensics layer: ledger trades *and* modeled signal cohorts flattened to
`TradeAnalysisRow`s, written as CSV datasets, and inspected in a workbench.

- **Generation** — `generateTradeDataset` enqueues `analysisDatasetTask`,
  which runs a pass over the configured scope and `writeDataset`s the rows
  (dataset index doc + slice docs + CSV in storage; `fetchDatasetCsv`
  serves the file). Two passes:
  - **Live snapshot** (#1077) — current ledger trades snapshotted to rows:
    status, realized/unrealized, marks, excursions to date.
  - **Replay** (#1078) — SDS daily bars → the real detectors (zone V1/V2,
    uptick + zero-cross) → each detected signal walked forward on daily
    closes under the run's exit-registry grammar → one modeled row per
    signal. Entry at the signal bar's close (`entryConvention
    'signal-bar-close'`); signals that never trigger stay OPEN with a
    provisional return vs the last close. Excursions walk intraday h/l;
    `ind.*`/`strength.*` are the detector's own values at the signal index
    (causal — index-i indicators depend only on bars ≤ i). `barRange`
    bounds the data considered; `entryFilters` is provenance-only.
- **Row shape** — `signalType`, `direction`, `expression`, `entryDate`/
  `exitDate`, `tradeRetPct`/`symRetPct`, `mfePct`/`maePct` + dates,
  `ind.*`/`strength.*`, `analysisCohort`, `source` (`live` vs `replay`),
  `status`. Option-expression fan-outs and manual trades land as rows too —
  the `expression` field carries the code (`EQ`, `CSP`, …).
- **Workbench** — dataset library (persisted datasets + CSV load/parse),
  run-config (symbols, `barRange`, exit rule, entry filters), and the
  manifest-column table: multi-key sort chains, filters, quarantine bucket
  for malformed rows.
- **Options sibling** — the options-replay analyzer (Topic #1238) writes
  `st-options-analysis-results` and reuses this row machinery; it's a
  sibling surface, not this pane's pipeline.

## 9. Callable surface

| Callable | Direction | Purpose |
|---|---|---|
| `paperSignalOrder` | FE → BE | Accept a signal ticket as a paper cohort (equity fill now + PENDING expressions). Idempotent on `refId`. |
| `listPaperTrades` | FE → BE | All trades, optional filters: status, source, instance, cohort, signal, symbol, expression, variantKey. |
| `getPaperStats` | FE → BE | Stats docs — one scope or all. |
| `getPaperAccount` | FE → BE | Caller's account doc. |
| `listExitVariants` | FE → BE | Registry of variant configs (drives the builder's governing-variant picker). |
| `cancelPaperTrade` | FE → BE | Cancel a `PENDING` trade before its fill — wired on the dashboard (#671). |
| `closePaperTrade` | FE → BE | Close an `OPEN` trade at the live quote, whole unit — wired on the dashboard (#670). |
| `getSignalReviewQueue` | FE → BE | Symbol queue for the review pane — mintable-occurrence counts per symbol. |
| `openSignalReview` | FE → BE | Per-symbol review seam — computed occurrences + stamps + claims; no `st-signals` read. |
| `getSignalReviewBundle` | ~~FE → BE~~ | Retired (#1768) — persisted-occurrence join superseded by `openSignalReview` + computed candidates. |
| `setSignalRejection` | FE → BE | Write/toggle a `signal-rejection` disposition doc for an occurrence. |
| `generatePaperSignalTrades` | FE → BE | Curated mint — accepted occurrence → equity trade at signal-bar close (`backfillSignalTrade`). |
| `deletePaperTrades` | FE → BE | Cascade delete of minted trades (shipped with curated-dims ingest + PRIMARY/SECONDARY widening, #1576). |
| `generateTradeDataset` | FE → BE | Enqueue `analysisDatasetTask` for a run config (§8). |
| `fetchDatasetCsv` | FE → BE | Serve a dataset's CSV from storage. |
| `analysisDatasetTask` | Cloud Task | Dataset generation worker — live snapshot + replay passes. |
| `stAutoPaperIngest` | Cloud Task | Auto-mint on run completion — **gated off** (`st-config/autoPaper.enabled`). |

## 10. Usage walkthrough — what to do and what to expect

**Signal → paper:**
1. Signal Order page → stage tickets as usual.
2. Single: edit a ticket, click **Accept as Paper**, confirm the preview →
   teal PAPER badge; equity leg is `OPEN` at the live quote immediately.
   Batch: check staged tickets → **Send N to paper**.
3. `/trading/paper` → trade row appears, cash moved, cohort groupable.
4. After the noon-PT fill pass → expression trades flip `PENDING` → `OPEN`
   with a real selected contract.
5. Marks refresh every 30 min during market hours; the governing `trailing-8`
   evaluates against each new mark. A reversal past the stop closes the
   trade and books realized P&L.
6. Options that expire: settle nightly — OTM worthless (premium banked),
   signal-ITM at intrinsic, engine-ITM errors loudly (pending #728).

**Strategy instance:**
1. Strategy Builder → configure the strategy + governing variant → save.
2. Nightly selection picks a contract; the open pass opens it at `openTimePT`
   on the instance's frequency.
3. Same mark/eval/settle lifecycle as signal trades; group by "Strategy
   instance" on the dashboard to isolate it.

**Signal curation (review pane):**
1. `/signals/symbol-review` → the queue lists symbols by mintable count;
   pick one (or filter/sort the queue).
2. The pane shows the occurrence list + the daily chart with signal dots.
   Scan: hover dots for detail, click a row to snap the chart to that bar.
3. Accept a signal (row action or dot click) → equity trade mints at the
   signal bar's close; the row/dot flips to accepted. Reject (Shift+click)
   → rejection doc + cross marker, filtered from the undecided default.
4. `/trading/paper` → the new trade appears under its signal cohort;
   same lifecycle (marks, trailing-8, settlement) as everything else.

**Trade analysis:**
1. `/trading/analysis` → run-config (symbols, bar range, exit rule) →
   generate → the task writes a dataset; it lands in the library.
2. Open the dataset → the manifest table lists every `TradeAnalysisRow`;
   sort/filter/quarantine as needed. Replay rows sit beside live rows —
   `source` + `analysisCohort` distinguish them.

**Expected healthy outcomes:**
- No `OPEN` trade sits past its expiration date overnight.
- Weekend-expiry trades settle at the Friday close, dated to Friday.
- `openTradeCount` and realized P&L in the account header match the table.
- Equity curves render per scope after the first nightly stats pass.

## 11. Known limitations / not built yet

- **#728** — engine ITM settlement has no outcome checker: ITM engine trades
  refuse to settle (error, stay OPEN) rather than guess. Fix = wire a real
  brokerage checker or compute the outcome locally.
- **No manual option order entry** — `MANUAL` source exists in the enum but
  has no producer. Deferred follow-on thread.
- **No independent strategy launcher UI** — instances are managed in the
  existing Strategy Builder; a dedicated paper-strategy builder/launcher is
  a follow-on.
- **Auto-mint is retired, not broken** — `stAutoPaperIngest` stays deployed
  but gated off (`st-config/autoPaper.enabled = false`, #1652); the review
  pane's curated accepts are the signal→paper path now.
- **Curated mints are equity-only** — the review-pane mint produces no
  expression tickets; per-accept option-expression fan-out is Thread #1829
  (in planning).
- **Blueprint #1647 closed 2026-12-19** — all eight tasks shipped: #1754
  (daily-signal lifecycle — nightly `finalizeClosedPeriodSignals` sweep in
  `startStRun` flips closed-period INTERIM docs → CONFIRMED with
  `finalizedByRunId`/`finalizedAt` provenance; heals the stale corpus on
  the first post-deploy run), #1774 (`'undefined'` doc-id BUG —
  settlement-capture hole fixed, ghost doc deleted, `assertStDocId` floor
  added), #1975 (floor generalized — every doc-path builder asserts,
  `stTicketId` mint refuses `liv_undefined`-class composites, all `.doc(id)`
  bypasses routed). #1768 done — bundle seam retired.
- **No shadow/counterfactual variant runs** — single governing trailing stop
  per trade by design (variant-exit comparison belongs to backtesting).
- **Signal-trade assignment not modeled** — ITM signal legs cash-settle at
  intrinsic; no held-shares path for `SIGNAL` source.
- **Cash not enforced** — the account can go negative; that's information
  about over-trading, not a bug.
- **Equity curve lag** — stats are a nightly batch, not realtime.
- **Dashboard grouping is client-side** over the loaded trade list.
- **Exit policies on instances** — `ROLL` and `EXIT_AND_REPLACE` are
  config-only (stored, not enforced; Topic #139).

## 12. Ops notes

- Paper trading depends on Robinhood for **market data only** — fills/marks
  price off live RH MCP quotes and chains. The same `RH_CREDENTIAL_BUNDLE`
  secret powers it; when it expires (REAUTHORIZATION_REQUIRED) the mark pass
  and entry fills degrade until re-authorized.
- Engine nightly passes run as **SDS consumers** (`sds-consumer-dispatch`)
  after closing bars land — ordering is guaranteed, not schedule-raced.
- Production verify scripts live under `functions/scripts/verify/` and
  `scripts/verify/` (chain runners + README); each exercises the real pass
  against real data with scratch-doc cleanup.
