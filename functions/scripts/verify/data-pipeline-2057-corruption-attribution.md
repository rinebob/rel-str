# data-pipeline-2057-corruption-attribution

Verification for **#2057** (Topic #1937): the `*_bars_repaired` warn-logs
carried no run attribution — a corruption burst could not be traced to the
SA run that served it — and the rs-symbol-cache ingest path
(`symbol-fetch.ts`) had no wick flag at all (the m7 gap from the #1938
review: corrupt `o`/`h`/`l` propagated silently into `rs-symbol-cache`
docs feeding the strategies).

Fix: `sds_worker_bars_repaired` gains `runId` / `sequenceRunId` /
`sequence`; `symbol_data_backfill_bars_repaired` gains `runId` /
`triggeredBy` via a new optional `ctx` on `syncSymbolToSymbolData`
(threaded from `st_worker` → `{runId, triggeredBy}`, `symbolDataSyncSymbol`
→ `{runId: syncRunId}`, `symbol_added` → `triggeredBy: 'symbol_added'`).
`symbol-fetch.ts` computes the shared `wickFlagEntries` (extracted from
`normalizeBar`, same `IMPLAUSIBLE_WICK_RATIO`, same post-repair flag math)
over raw PartnerBars and warn-logs `symbol_fetch_bars_repaired`.
Flag-not-clip everywhere — bars are never modified on this path.

Unit seams: `tests/functions/corruption-detect-2057.test.ts`
(run via `npm --prefix functions run test:sds`).

## Script

`scripts/verify/data-pipeline-2057-corruption-attribution.ts`

### Usage

```powershell
cd functions
npx tsx scripts/verify/data-pipeline-2057-corruption-attribution.ts
```

No env needed — all legs are injected-seam offline checks:

1. `wickFlagEntries` produces the identical flag entries `normalizeBar`'s
   repairs sink produces on the same raw bars — incl. the structural-
   impossibility case (repair precedes flag, no flag emitted).
2. `makeFetchBars` with an injected SA fetcher serving a repair-triggering
   bar → `sds_worker_bars_repaired` payload carries `runId` /
   `sequenceRunId` / `sequence`.
3. `fetchDailyBarsRange` with an injected fetcher serving an implausible-
   wick bar → `logger.warn('symbol_fetch_bars_repaired')` fires with the
   flag entry; a clean bar emits nothing.
4. `backfillRepairsExtra` ctx passthrough + `'backfill'` default — feeds
   the shared warn path's `repairedExtra` (live input, #2071).
5. `normalizeBarsWithReport` (#2071) — OhlcBar mode normalizes/drops/warns
   with `includeTotalInDropped` + `repairedExtra`; raw mode passes bars
   through, rescues on `ip`, merges `extra`, omits `total` by default.

### Post-deploy check (manual)

After the next live SDS run / rs-cache fill, Cloud Logging should show the
attribution fields on any `*_bars_repaired` entries:

```powershell
gcloud logging read "jsonPayload.message=(\"sds_worker_bars_repaired\" OR \"symbol_data_backfill_bars_repaired\" OR \"symbol_fetch_bars_repaired\")" --limit=20 --format=json
```

Note: these logs are silent when SA serves clean data — zero entries is
the expected steady state, not a wiring failure.

### Expected output

```text
PASS  1. wickFlagEntries == normalizeBar flag sink on same inputs
PASS  2. sds_worker_bars_repaired carries runId/sequenceRunId/sequence
PASS  3. symbol_fetch_bars_repaired fires on implausible wick
PASS  4. backfillRepairsExtra ctx passthrough + default
PASS  5. normalizeBarsWithReport — OhlcBar + raw modes (#2071)

All legs PASS
```

Exit 0 on PASS, 1 on any FAIL.

### Out of scope (per the issue)

- GCP log-based metric + alert policy (stretch item — needs a channel
  decision; the log lines are now shaped for it).
- Clipping flagged bars (flag-not-clip is the #1938 decision).
- `currentPrice` / intraday.latest sanity, close-time bar pull.
