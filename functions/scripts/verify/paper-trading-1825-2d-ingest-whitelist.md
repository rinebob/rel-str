# paper-trading-1825-2d-ingest-whitelist — guide

Verify the auto-paper ingest allowlist admits the `2D_*` trend-rider
signal family (task #1825, Blueprint #1818, Thread #1086).

## What it proves

- **Self-test legs (offline, FAIL-loud):** `resolveAutoPaperScope`
  defaults carry all four `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` types;
  `signalTradeDesc` maps each to a `2D`-suffixed desc (`EQV1L2D` etc.)
  distinct from the `D_` twin (`EQV1L`) — the tradeId-collision guard;
  `W_`/`M_` types still throw. Without these legs a dead/dropped allowlist
  could pass vacuously on a quiet ingest window.
- **End-to-end mint (offline, fake deps):** `runAutoPaperIngestFill` on a
  D+2D same-barDate fixture mints TWO trades — the pair bar end-dates on a
  daily bar, so only the desc suffix prevents dedupe collision. Pins
  `signalTimeframe: '2D'` on the 2D trade.
- **Live config (prod, read-only):** reads the real `st-config/autoPaper`
  doc — FAILs if a configured `signalTypes` override masks the new
  defaults (that doc is hand-edited; an override listing only `D_*` types
  would silently keep 2D out).
- **Post-deploy artifact scan (informational):** trade docs with
  `signalType ∈ 2D_*` — the "first live 2D ingest eyeballed" artifact
  (AC3). 0 is expected until the first post-deploy 2D firing night;
  when non-zero, eyeball the minted cohorts before they compound.

## Command

```bash
cd functions
npx tsx scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts
```

Env:

- `SKIP_LIVE=true` — run only the offline legs (1–2); no ADC needed.

Legs 3–4 need ADC (prod Firestore). READ-ONLY — no writes.

## Expected output

`N passed, 0 failed` (10 checks) plus status lines like
`autoPaper: enabled=false lists=["PRIMARY","SECONDARY"] signalTypes=(defaults)`
and `trade docs with a 2D_* signalType: 0`.

A FAIL on "effective ingest scope admits 2D_*" means someone set a
`signalTypes` override on the prod config doc — hand-edit it to include
the 2D types or remove the override.

## Post-deploy acceptance

After `firebase deploy --only functions` + the first nightly that emits a
`2D_*` record on an admitted symbol, re-run: the artifact-scan line should
report the minted `*-EQV*2D` trade ids — eyeball one before it compounds.
