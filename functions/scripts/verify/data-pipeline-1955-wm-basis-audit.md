# data-pipeline-1955-wm-basis-audit

Verification for task **#1955** — stored weekly/monthly bars on a
constant-factor-divergent basis vs the daily-aggregated truth (Topic
#1937, SA upstream corruption; ~238 symbols flagged by the 2026-12-12
scratch audit, XLK = 0.500 across all 2019+ months, ZVRA = 16.000).

## What it checks

Leg 1 (offline): fabricated symbol docs through the real `auditSymbol`
predicates — wrong-basis monthly, wrong-basis **weekly** (the scratch
audit never checked weekly), sentinel placeholder, structural
impossible, real-split control, stale forming-bar skip.

Leg 2 (prod, read-only): every `symbol-data` doc — all daily year
shards + `weekly/all` + `monthly/all`:

| Class | Predicate | Verdict |
|---|---|---|
| `basis-mismatch` | W/M `c` vs last daily bar's `c` for that ISO week / month, outside [0.8, 1.25] | FAIL + repair list |

**Band calibration:** stored W/M `c` legitimately diverges from stored
daily `c` by a few % universe-wide (~150 symbols sit at 2–4% on closed
periods) — aggregates are served on a different adjustment basis than
daily bars and each freezes at a different fetch time (dividend
re-adjustments between fetches; sub-$1 rounding: AKBA drifts 3.6% on
three cents). A tighter band false-positives on that endemic drift;
[0.8, 1.25] separates it from the incident's factor-level corruption
(0.5×/16×). **Documented residual:** a mild-basis corruption inside the
band is indistinguishable from adjustment drift — catching it needs a
constant-factor-across-many-periods detector, not a per-bar check.
| `sentinel` | `!isValidPrice` on `c` **or** `o`/`h`/`l` — same predicate `normalizeBar` gates on; also catches stored `NaN` (Firestore persists it) | FAIL + repair list |
| `magnitude` | `c > 1e8` — absurd-price garbage (ATYR 9e+123) that `isValidPrice` passes | FAIL + repair list |
| `invariant` | `h < max(o,c)`, `l > min(o,c)`, `h < l` | FAIL + repair list |
| `stale-suspect` | stale-dated bar (`b.d <` last daily `d`) in a **closed** period with an off-band ratio | report only — the forming-bar skip can't legitimately apply to a closed period; suspicious, not provable |
| `split-ratio` | adjacent-month ~2x/0.5x/… step | report only — real splits step the same way |
| unverifiable | W/M period with no daily coverage | counted, reported per-symbol in the JSON — a real blind spot (daily shards only reach back so far); these bars could still be corrupt |
| skipped stale | stored W/M bar older than the period's last daily bar | skipped while the period is open (forming-bar snapshot); closed periods → `stale-suspect` |

**Trust assumption:** stored daily bars are the reference basis —
verified once concretely (XLK daily-aggregated Nov-2025 matched SA's
corrected monthly verbatim) and guarded structurally here (sentinel /
invariant classes run on daily too), but a coherently wrong-basis daily
series is undetectable by construction. If SA's daily basis is ever in
doubt, verify it against an independent source before trusting the
census.

Leg 3: emits `scripts/output/1955-repair-symbols.txt` (feeds
`run-backfill-batches.ts`) + `scripts/output/1955-basis-audit.json`.

## Repair path

```powershell
cd functions
# 1. RED — produce the flagged list
npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts
# 2. Repair — forceFullFetch date-range re-pull, 50/batch, via the
#    symbolDataSyncAdminHttp endpoint → symbolDataSyncSymbol tasks
$env:SYMBOL_FILE="scripts/output/1955-repair-symbols.txt"
npx tsx scripts/run-backfill-batches.ts
# 3. GREEN — rerun the audit
npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts
```

`forceFullFetch` pulls 7y W / 8y M by date range — covering the frozen
periods the incremental `limit:6/10` pulls never reach. Same-date bars
are overwritten on SA's corrected basis; normalize drops placeholders
and repairs structural fields on ingest.

**Residual class:** the W/M writer is a *union* merge — a stored bar SA
still doesn't serve survives. The post-repair rerun lists exactly those
bars; they need a surgical delete (see the 6 absorbed-placeholder docs
in the issue body).

## Usage

```powershell
cd functions
npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts
SKIP_LIVE=true npx tsx scripts/verify/data-pipeline-1955-wm-basis-audit.ts   # offline leg only
```

PASS = zero basis-mismatch / sentinel / invariant findings. Expect RED
until the repair pass completes — that is the test for the repair.
