# Verification — #1920 BE universe resolution + attr join + dedupe

Task #1920 (Topic #1900 / Blueprint #1917 / Thread #1901): the histogram
generator's input helpers — `resolveUniverse` (PRIMARY ∪ SECONDARY ∪
`st-config/optionsEnabledSymbols`), `joinSymbolAttrs` (`st-symbols` →
sector/industry/marketCapTier with `UNCLASSIFIED` fallbacks), and
`dedupeSignals` (one row per symbol/date/direction across merged V1+V2).

The pure halves are unit-pinned by
`scripts/analysis/signal-histogram-universe.spec.ts` (stub `db`, no env).
The script below proves the **real** read path against prod Firestore.

## `backtest-signal-histogram-1920-universe.ts`

```powershell
cd functions
npx tsx scripts/verify/backtest-signal-histogram-1920-universe.ts
```

**Env:** needs ADC (prod reads only — no writes, no `ALLOW_PROD_WRITES`).
No flags, no args.

**Legs:**

1. **resolveUniverse** — per-source counts non-zero; `union` equals the
   map size and ≥ every source; every `lists[]` tag is a valid
   `PRIMARY`/`SECONDARY`/`OPTIONS_ENABLED`, non-duplicated; the PRIMARY
   tag count equals the primary count; SPY/QQQ/AAPL present.
2. **joinSymbolAttrs** — a 25-symbol universe slice (+ SPY/QQQ/AAPL
   pinned in) produces an attr row per symbol with `lists[]` carried;
   planted `ZZZ_NOT_A_SYMBOL_1920` buckets all-`UNCLASSIFIED`; AAPL's
   sector is populated; marketCapTier coverage is reported (ETFs
   legitimately unclassified — informational, not a gate).
3. **dedupeSignals** — same-(sym,date,dir) collapse on real-contract
   rows; cross-date and cross-direction rows kept.

**PASS:** `ALL CHECKS PASSED`, exit 0.
**FAIL:** the offending check prints `FAIL` + detail, exit 1.

Reference numbers as of 2026-12-09 (drift expected — counts are sanity
bounds, not pinned): primary=215, secondary=81, optionsEnabled=130,
union=349.
