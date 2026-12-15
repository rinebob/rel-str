# data-pipeline-1965-rs-cache-placeholders

Verification for **#1965** (Topic #1937, follow-up to #1955): the
rs-symbol-cache / pairs ingest surface accepted SA `0.0001` zero-value
placeholder bars — only `> 0` checks existed. The fix applies the same
`< MIN_VALID_PRICE` (0.01) "placeholder = no data" semantics the
`symbol-data` path got in #1955: shared `isValidPrice`, a drop at the
`fetchDailyBarsRange` choke point (with `symbol_fetch_bars_dropped` warn
log), `rs-bars.ts` helpers that skip unpriceable bars in prev-close scans
and per-day pct maps, and ac/ip rescue — a real `ac` or `ip` keeps the bar.

Unit seams: `tests/functions/rs-cache-zero-value-guard-1965.test.ts`
(run via `npm --prefix functions run test:sds`).

## Script

`scripts/verify/data-pipeline-1965-rs-cache-placeholders.ts`

### Usage

```powershell
cd functions
npx tsx scripts/verify/data-pipeline-1965-rs-cache-placeholders.ts [--all] [--dates N]
```

| Flag | Effect |
|---|---|
| (default) | scans the **5 most recent** `rs-symbol-cache` marketDate docs, all symbols |
| `--all` | scans every marketDate doc — slow (hundreds of date docs) |
| `--dates N` | scans the N most recent marketDate docs |
| `SKIP_LIVE=true` | runs only the no-env seam leg (leg 1) |

Requires ADC for leg 2 (prod Firestore **reads only** — nothing written).

### Legs

1. **Seam self-test** — `isValidPrice`/`effectiveClose`/
   `findPrevTradingClose`/`pctByDay` on synthetic bars; a deliberately
   wrong expectation proves the script FAILs loudly.
2. **Prod audit + replay** — counts placeholder bars across scanned
   `rs-symbol-cache` docs, then replays the new drop predicate on every
   stored bar and FAILs if any placeholder would survive it. The
   placeholder count itself is **informational** (pre-existing pollution —
   purge is a separate decision), not a failure.

### Expected output

- PASS: both legs print `OK`, ends with
  `PASS — data-pipeline-1965-rs-cache-placeholders`, exit 0.
- FAIL: prints the leg + offending doc path (`{date}/{symbol}/{field} d=…`),
  exit 1.
- **Empty collection is a valid result:** `rs-symbol-cache` can hold zero
  docs between pipeline runs — the audit then reports `0 docs, 0 bars`
  which passes trivially; re-run after a refresh for live coverage.
