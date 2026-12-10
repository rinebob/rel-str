# Savant Trader Cloud Function

Firebase Cloud Functions for the Robinhood AI Trading Agent.

## Overview

Event-driven daily scan that:
1. Triggers on `partner-data-ready` Pub/Sub (`runType: "intraday-snapshot"`)
2. Fetches a bulk intraday snapshot from SavantAPI for all monitored symbols
3. Enqueues one Cloud Tasks job per symbol for parallel analysis
4. Each worker reads historical OHLCV bars from `symbol-data/{symbol}` subcollections, injects the intraday snapshot as an in-memory partial bar, executes the selected ST trend-rider strategy, and persists signal entries to the canonical `st-signals` occurrence docs (#984; the legacy run-ids/signal-history writes were retired in #1019)
5. Signals appear in the Angular dashboard for grouped review and triage

The retired Claude bridge and executor prototypes are preserved in archive documents. Direct MCP execution is not yet implemented.

## Architecture

```
SDS completion (sds-consumer-dispatch.ts)
    �
    ?
stTriggerDaily (manual) / SDS consumer dispatch (automatic)
    +- callPartnerIntradaySnapshotV2(symbols)  [one bulk POST]
    +- createDailyRun(marketDate, 'pdr')
    +- createJobAndEnqueue(symbol, intraday)   [� N symbols]
            �
            ?
    Cloud Tasks Queue (max 20 concurrent)
            �
            ?
    stProcessSymbol (per symbol)
            +- loadSymbolBars(symbol, marketDate)  [symbol-data]
            +- inject intraday snapshot as partial bar  [in-memory only]
            +- executeStrategy('st-trend-rider')  // ST Trend Rider
            �      +- compute V1/V2 zone signals
            �      +- return LONG/SHORT signals
            +- persistSignals()  [st-signals/{SYM}_{barDate}_{type} — sole signal record since #1019]
                        �
                        ?
            Angular Dashboard (grouped review / triage)
```

## Files

| File | Exports | Purpose |
|------|---------|---------|
| `st-collections.ts` | Collection constants, `StSymbol`, `StSymbolProfile`, `StOverviewFields` | Firestore paths and symbol document shapes |
| `signals.ts` | `StSignalType`, `StSignalDirection`, `StSignalEntry`, `StSignalHistoryDoc`, `StRunIdDoc` | Signal enums and signal document shapes |
| `st-runs.ts` | `StRunStatus`, `StJobStatus`, `StDailyRun`, `StJob`, `StStatus`, `StWatchedSymbol`, `StTriggeredBy` | Run/job status and run record types |
| `opportunities.ts` | `StTradeAction` | Trade action and opportunity types |
| `st-shared-types.ts` | `SymbolJobPayload`, `IntradaySnapshot` | Cross-cutting payloads and snapshots |
| `st-shared.ts` | `getMarketDate`, `getDeadlineISO`, `loadEnabledSymbols`, `createDailyRun`, `createJobAndEnqueue`, `fetchIntradaySnapshots` | Shared helpers used by triggers and manual callable |
| `trigger.ts` | `stTriggerDaily` | HTTP admin trigger with `?date` override (PDR Pub/Sub trigger deleted � Savant Trader now triggered by SDS completion via sds-consumer-dispatch.ts) |
| `worker.ts` | `stProcessSymbol` | Cloud Tasks worker: reads bars, executes strategy, persists signals |
| `callables.ts` | `stManualRun` | HTTPS callable for dashboard "Run Now" button |
| `dashboard-callables.ts` | `stGetStatus`, `stGetRunHistory`, `stGetSymbolsWithSignals` | Dashboard status, run history, and grouped-review symbol query |
| `signal-date-writer.ts` | `SignalDateWriter` | Persists canonical `st-signals` occurrence docs + `st-symbols` gate fields (#984; legacy subcollection writes retired #1019) |
| `zone-window-status.ts` | `computeZoneWindowStatuses`, `writeZoneWindowStatuses` | Per-symbol weekly/monthly zone-window status (sign of latest HTF zoneV2) merged onto `st-symbols` each worker run — feeds the FE "Zone window" virtual lists |
| `overview-sync-orchestrator.ts` / `overview-sync-worker.ts` | `stOverviewSync`, `stOverviewSyncSymbol` | Enqueues company-overview backfill tasks |
| `seed-admin.ts` | `clearStSymbolsAdmin`, `seedAllSymbolsFromPartner` | Symbol list management |
| `strategies/` | `base-strategy`, `signal-detection`, `st-trend-rider.strategy` | Strategy adapter, signal state machine, and concrete trend-rider strategy |

## Firestore Collections

| Collection | Doc ID | Purpose |
|-----------|--------|---------|
| `st-symbols` | `{symbol}` | Monitored symbols with `enabled`, overview, last-signal, and zone-window fields (#1159 — canonical) |
| ~~`savant-trader/data/symbols/{symbol}/run-ids`~~ | `{runId}` | ~~Per-run signal entries~~ retired in #1019 — superseded by `runIds[]` on st-signals |
| ~~`savant-trader/data/symbols/{symbol}/signal-history`~~ | `{barDate}` | ~~EOD signal entries~~ retired in #1019 — superseded by st-signals |
| `st-signals` | `{SYM}_{barDate}_{signalType}` | Canonical signal occurrence docs (#984) — sole signal record since #1019 |
| `st-runs` | PDR: `marketDate`; manual: `{marketDate}_manual_{ts}` | Run metadata and counters (#1159 — canonical; legacy `savant-trader/data/runs` archived+deleted at ship) |
| `st-runs/{runId}/jobs` | `{symbol}` | Per-symbol job status (#1159) |
| `st-config/status` | `status` | Agent status singleton (#1008 — canonical since #1013; the legacy `savant-trader/data/status` mirror + root were deleted) |
| ~~`savant-trader/data/symbol-meta`~~ | `{symbol}` | ~~Symbol-level classification/tags~~ deleted in #1013 — was empty |
| ~~`savant-trader/data/occurrence-decisions`~~ | `{symbol}_{marketDate}` | ~~Daily PACR review decisions~~ deleted in #1013 — ticket existence is the decision (#1009/#1017) |
| `st-symbol-lists` | `{listName}` | User-defined watchlists (#1008 — canonical since #1013; the legacy `savant-trader/data/symbol-lists` mirror + root were deleted) |

## Setup

### 1. Seed Symbol List

Clear existing symbols, then seed the full universe from SavantAPI:
```bash
curl -X POST https://<region>-rel-str.cloudfunctions.net/clearStSymbolsAdmin
curl -X POST https://<region>-rel-str.cloudfunctions.net/seedAllSymbolsFromPartner
```

### 2. Deploy Functions

```bash
cd functions
npm run build
firebase deploy --only functions
```

## Manual Testing

Trigger a run with a historical date to test against cached data:

```bash
curl "https://rhagenttriggerdaily-<hash>-uc.a.run.app?date=2026-06-13"
```

## Signal Strategy

**ST Trend Rider** � fires when the ST zone crosses into a higher (lower) zone on the same timeframe:
- **Daily** zone V1/V2 context
- **Weekly** zone V1/V2 context
- Both V1 (�3) and V2 (�4) zone classifications are computed; a signal can fire independently from each

A signal is generated when the last bar completes a zone transition:
- **LONG** uptick: same-timeframe zone rises and is already positive
- **SHORT** downtick: same-timeframe zone falls and is already negative

Signal type format: `{D|W}_ST_TREND_RIDER_{V1|V2}_{LONG|SHORT}`

## Data Contracts

### `OhlcBar`

Canonical compact OHLCV bar used by `symbol-data` storage and all indicator/signal computation. Field names are single-letter to keep Firestore documents small.

| Field | Type | Description |
|-------|------|-------------|
| `d` | `string` | Bar date in `YYYY-MM-DD` format (UTC market date) |
| `o` | `number` | Open price |
| `h` | `number` | High price |
| `l` | `number` | Low price |
| `c` | `number` | Close price |
| `v` | `number` | *(Optional)* Volume |

The SDS pipeline (`symbolDataSync` Pub/Sub subscriber) populates `symbol-data/{symbol}` subcollections with D/W/M `OhlcBar` data. Workers read these and never mutate the stored bars; intraday snapshots are injected in-memory only at worker read time.

## Security Model

| Function Type | Examples | Authentication |
|---------------|----------|----------------|
| `onCall` dashboard callables | `stGetSymbolsWithSignals`, `rhAgentGetSymbolIndicatorSeries`, `stManualRun` | Require a signed-in Firebase Auth user. CORS is restricted to `RH_AGENT_ALLOWED_ORIGINS`. |
| `onRequest` admin endpoints | `stTriggerDaily`, `clearStSymbolsAdmin`, `seedAllSymbolsFromPartner` | HTTP endpoints intended for admin/internal use. Protect at the network layer (IP allowlist, Cloud IAM, or admin token) before exposing them. |
| Scheduled functions | `stOverviewSync` | Invoked by Cloud Scheduler; no direct external access. |

## Local Development

```bash
# Terminal 1
npm run emulators:start

# Terminal 2
cd functions && npm run build:watch

# Terminal 3
ng serve
```

## Status

- **Signal generation** � active through the event-driven Cloud Functions architecture
- **Direct Robinhood MCP authentication and execution** � planned under the Phase A workflow; not yet implemented
- **Legacy Claude bridge and executor** � executable source removed and preserved in archive documents
