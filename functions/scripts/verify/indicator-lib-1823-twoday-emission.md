# Verify: nightly 2D st-signals emission (#1823)

**Script:** `indicator-lib-1823-twoday-emission.ts`
**Task:** #1823 — BE: 2D plumbing + nightly st-trend-rider emission writes `2D_*` st-signals records
**Thread:** #1086 (Two-Day Bars) / Blueprint #1818

## What it proves

`st-trend-rider.strategy` `execute()` — the exact entry point the Cloud Task
worker invokes per symbol each night — folds the loaded daily series via
shared `aggregateDailyToTwoDay` (start-anchored, end-dated pairs — the #1820
conformance contract) and runs V1/V2 last-bar detection on the folded series
with timeframe `'2D'`. Records persist through the unchanged
`persistSymbolSignals` path — `deriveTimeframe('2D_*') → '2D'` and the
worker's `barStatusByTimeframe['2D']` mapping were pre-staged in #1820.

Per symbol (default SPY, QQQ, MSFT — a ≥90-daily slice so the folded gate
is reachable):

1. Series loaded — ≥90 daily bars (`≥45` folded ⇒ the 2D arm is eligible).
2. `≥45` folded bars confirmed on the independent re-fold.
3. Every `2D_*` output's `signalType` matches `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`.
4. `deriveTimeframe(signalType)` → `'2D'` — the persisted record's `timeframe` field.
5. Every `barDate` is a real pair end-date of the independently re-folded series.
6. Every output action ∈ `{LONG, SHORT}`.
7. Emitted `2D_*` ⊆ the `detectAllStTrendRiderSignals` set restricted to the
   last folded index — nightly emission is last-bar-only, not full replay.

Post-deploy leg (informational until the first nightly runs): queries
`st-signals` for `symbol` + `timeframe == '2D'` docs; when present, every
`signalType` must match the 2D pattern and every `barDate` a pair end-date.
**0 docs is expected pre-deploy** — the count is printed, not asserted.

## Usage

```bash
cd functions
npx tsx scripts/verify/indicator-lib-1823-twoday-emission.ts
```

Env:

- `SYMBOLS=SPY,QQQ,MSFT` — override the symbol slice (each needs ≥90 daily bars).
- `PROJECT=rel-str` — Firebase project override.

Needs ADC (prod Firestore). READ-ONLY — no writes.

## Expected output

`N passed, 0 failed` — one FAIL-loud self-test leg (a synthetic firing
fixture MUST emit `2D_ST_TREND_RIDER_V1_LONG`), then 7 checks per symbol +
persisted-record checks only when `2D` docs exist. A line like
`SPY: 1870 daily → 935 2D bars, 0 2D_* signal(s): none tonight` is normal:
nightly emission is last-bar-only, so most nights emit nothing. The unit
spec (`tests/functions/st-cloud-function/st-trend-rider-two-day-1823.test.ts`)
pins the firing legs on synthetic firing shapes.

A FAIL on "every 2D_* barDate is a pair end-date" or "⊆ last-pair detectable
set" means the fold/detection wiring drifted — investigate before shipping.

## Post-deploy acceptance

After `firebase deploy --only functions` + one nightly run, re-run this
script: `st-signals timeframe='2D' docs` should be ≥0 (often still 0 —
last-bar-only), and any present docs pass the type/date legs. To see real
records sooner, run the worker path manually on a symbol whose last folded
pair is a signal bar (rare — check `dotMarkers` on the #1824 script output
for symbols with recent 2D upticks).
