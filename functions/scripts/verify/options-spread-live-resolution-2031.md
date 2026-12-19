# options-spread-live-resolution-2031

Verify for task **#2031** (SHARED Blueprint S2, Thread #2020, Topic
#942): dry-run of `resolveOptionLegsLive` (`shared/option-live-resolution.ts`,
shipped in #2030) against a recorded live-chain fixture.

## What it covers

The script replays the PRD's CDS example set — marketDate `2026-12-17`,
symbol `QQQ`, legs long-50Δ / short-40Δ call at DTE 30 — through the
shared orchestrator with fetcher stubs serving the recorded chain from
`signal-expression-fill.test.ts`'s `LIVE_*` blocks (expirations
`2026-12-19` + `2027-01-16`; calls 560/580/600 @ 2027-01-16 with deltas
0.41/0.31/0.16). It then prints each resolved leg's
`contractId / optionId / strike / expiration / mark / delta` and checks:

- **leg 1 (50Δ)** resolves to `QQQ270116C00560000` / `inst-560c`
  (Δ0.41, nearest to 0.50, mark 6.00);
- **leg 2 (40Δ)** resolves to `QQQ270116C00580000` / `inst-580c` —
  0.41 is nearer to 0.40 but already taken by leg 1, proving cross-leg
  `excludeContractIds` dedup;
- **per-`{type|dte}` chain cache**: one expirations call + one
  instruments round + one quotes round per distinct coordinate;
- **nearest-DTE ordering**: the 2027-01-16 (DTE 30) expiration fetches
  before the stale 2026-12-19 (DTE 2) one;
- **per-leg `no_contract`**: a put leg at the same coordinate fails
  (`0 candidates`) without masking the resolved calls.

## Usage

```powershell
cd functions
npx tsx scripts/verify/options-spread-live-resolution-2031.ts
```

No flags. **Dry-only** — no credentials, no Firestore, no network, no
prod writes; `ALLOW_PROD_WRITES` is never needed.

## Pass / fail

- **Pass**: `=== 15 passed, 0 failed ===`, exit 0. Resolved-leg lines
  printed above the checks.
- **Fail**: any `FAIL` line (name + observed value) and exit 1 —
  regression in the orchestrator, the selection algorithm, or fixture
  drift vs `signal-expression-fill.test.ts`.
