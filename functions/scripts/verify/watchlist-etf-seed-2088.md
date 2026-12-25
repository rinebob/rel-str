# Verify guide — #2088 ETF List seed script

Task [#2088](https://github.com/rinebob/rel-str/issues/2088) — `functions/scripts/seed-etf-list.ts` writes the `st-symbol-lists/{uid}_ETFS` registry doc (98 curated ETFs + `meta.tags`) via merge.

## Scripts

| Script | Pipeline stage |
|---|---|
| [`watchlist-etf-seed-2088.ts`](watchlist-etf-seed-2088.ts) | seed validation → uid discovery → doc write → read-back parity |

## `watchlist-etf-seed-2088.ts`

```text
npx tsx scripts/verify/watchlist-etf-seed-2088.ts [--apply]
SKIP_LIVE=true npx tsx scripts/verify/watchlist-etf-seed-2088.ts
```

Run from `functions/`. Requires ADC (`gcloud auth application-default login`) for legs 2–4; `SKIP_LIVE=true` runs only the no-env seam leg.

| Flag / env | Effect |
|---|---|
| *(none)* | Legs 1–3: seam self-test, live uid discovery, live doc read-back parity (read-only; a pre-seed absent doc is reported, not failed) |
| `--apply` | Adds leg 4: performs the **deliberate prod merge write** through the same code path as the seed script, then rewrites to prove idempotence + `createdAt` preservation |
| `SKIP_LIVE=true` | Leg 1 only — no Firestore access |

**Pass:** every leg prints `OK` and the script exits 0 with `PASS`.
**Fail:** a `FAIL` line names the leg + detail (e.g. tag mismatch, uid disagreement, live-doc parity diff) and the script exits 1.

Leg 4 is the documented deliberate-write path — it writes exactly one doc (`{uid}_ETFS`), merge-only, never deleting fields it doesn't own.

## Order

Standalone — no upstream verify scripts feed it. Run after editing `ETF_SEED` in `seed-etf-list.ts`, before shipping list changes.
