# verify: multi-leg-spread-1890-emit-qa

QA artifact for Task #1890 — runs the **real FE read+emit path** against live
prod contract-list docs: `convertOptionsContractListDoc` (v2 verbatim / v1 →
`v1RowsToPositionRows` shim) → `rowsToMixedEntries` (leg-count →
`PlottedContractEntry`/`PlottedSpreadEntry`/rejected). Prints per-list
entry/spread/rejected counts and sample labels.

## Run

```powershell
cd functions
npx tsx scripts/verify/multi-leg-spread-1890-emit-qa.ts
```

Needs ADC (read-only — no writes, no `ALLOW_PROD_WRITES`).

## Expected output (prod, 2026-12-10)

| List | rows | contracts | spreads | rejected |
|---|---|---|---|---|
| `2026-11-23_mon_052224_manual_gaolrx_QQQ` (v2 multi) | 223 | 0 | 194 | 17 `unsupported-spread` |
| `2026-11-23_mon_053305_manual_8t70qv_SNDK` (v2 1-leg) | 209 | 187 | 0 | 0 |
| `QQQ-PCS-45-10-20-ALL` (v1 → shim) | 28 | 19 | 0 | 0 |
| `verify-1499-…-cov-45-20-stock-leg-stoc` | 12 | 0 | 0 | 11 `stock-legs` |
| `verify-1499-…-inline-custom-legs-succe` | 12 | 0 | 12 | 0 |

The `gaolrx` rejects are real data: 17 rows carry 0-width pairs (same
strike + same expiration, opposite sides — e.g. `2026-04-30` short/long 645),
which SA's classification table rejects. The cov list's 12 rows collapse to
11 rejects because `2026-11-09` shares a leg-set signature across two pick
days. Counts drift only if the docs change.
