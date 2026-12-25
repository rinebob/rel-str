**Topic:** Watchlist management  
**Topic Slug:** watchlist  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2101  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Task:** #2088  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-25  
**Last Updated:** 2026-12-25  

# UAT — #2088 BE-IMPL: seed-etf-list.ts (ETF list maintainer script)

## Scope

**Where this lives:** backend tooling — `functions/scripts/seed-etf-list.ts`,
a maintainer script run by hand against prod (Application Default
Credentials). There is deliberately **no UI** — the ETFS list is curated,
not user-edited (`excludeFromActions`, shipped in #2086, keeps the filing
chips off), so maintenance is: edit the `ETF_SEED` array, re-run the script.

**What this task added (#2088):** the seed writer for the
`st-symbol-lists/{uid}_ETFS` registry doc — the same doc the FE `ETFs`
dropdown entry reads through the `toDef` passthrough. The script writes
98 curated plain-ETF symbols plus a per-symbol `meta.tags` map
(`[group, ...specific]` — 12 group tags from broad-market through
thematic) as a single `set(..., {merge:true})`: `createdAt` stamps on
first write and survives rewrites, `updatedAt` refreshes every run.
`--dry-run` prints the doc shape and writes nothing; `--apply` is the
explicit prod write (the PROD-WRITE-SAFETY direct-script-write
carve-out). `resolveUserId` finds the account uid from any existing
`st-symbol-lists` doc, or takes `--uid` — it throws rather than guesses.
`validateSeed` refuses a botched edit (empty seed, unknown group tag, no
specific tags, duplicate symbol) before any Firestore call.

**Why a script:** seeding the curated list is a one-time-ish maintenance
act, not a product feature — a Firestore document write with integrity
guards, not a UI. The live doc is already seeded (98 symbols confirmed
in prod) and every tracked ETF symbol is enrolled in `st-symbols` with
backfilled `symbol-data` — verified end-to-end this session.

**Route:** none — the user-visible surface (`/trading/chart-view` list
dropdown → `ETFs`) belongs to #2086's UAT; only S4 below re-touches it.

## Getting to the feature

This task ships a **backend maintainer script**, not a UI surface — the
script writes the `st-symbol-lists/{uid}_ETFS` registry doc that the
FE `ETFs` dropdown (shipped in #2086, UAT'd under #2091) reads.

- **Script entry point:** from `functions/`, `npx tsx scripts/seed-etf-list.ts --dry-run|--apply [--uid UID]` (prod ADC).
- **Automated gate:** from `functions/`, `npx tsx scripts/verify/watchlist-etf-seed-2088.ts` — legs 1–3 are read-only; `--apply` adds the real-write leg.
- **User-visible surface:** `http://localhost:4200/trading/chart-view` → toolbar **list dropdown** → the `ETFs` entry lists the seeded universe.

## Scenarios

| # | Scenario | Evidence | Result |
|---|---|---|---|
| S1 | `--dry-run` prints doc shape + group histogram, performs no write (A1) | Verified 2026-12-24 — dry-run executed live against prod ADC this session; printed 98 symbols + 12-group histogram, no write | **PASS (verified)** |
| S2 | `--apply` merges `{uid}_ETFS` — 98 symbols, `order:6`, `role:'nonexclusive'`, `excludeFromActions:true`, meta `[group, ...specific]` (A2) | Verify leg 4 `--apply` executed live 2026-12-24; live doc read-back parity confirmed (98 symbols + full meta map) | **PASS (verified)** |
| S3 | Idempotent rewrite — `createdAt` preserved, `updatedAt` refreshed (A3) | Verify leg 4 second write asserted `createdAt` equality on the pre-existing doc | **PASS (verified)** |
| S4 | FE catalog still lists `ETFs` with all 98 members post-seed (A4) | User-confirmed 2026-12-25 — `/trading/chart-view` list dropdown: `ETFs` expands to the full ~98-row universe | **PASS (user)** |
| S5 | Seed integrity guards reject a botched edit (empty seed, unknown group, missing tags, duplicates) | 15/15 unit specs green (`npm run test:etf-list` in `functions/`) — spec-level, no live surface | **PASS (spec-level)** |

## How to run the confirmatory check yourself

```powershell
cd functions
npx tsx scripts/verify/watchlist-etf-seed-2088.ts   # legs 1–3, read-only
```

Expected tail: `PASS`. Leg 4 is omitted without `--apply` (deliberate
write already performed — rerunning it is harmless but unnecessary).

## Findings

- None. Review advisories restated for the record (accepted, non-blocking):
  uid discovery `.limit(1)` assumes the single-uid deployment (documented
  in the script header; `--uid` is the override); verify leg 4 re-walks
  the write path verbatim instead of importing it (deliberate independence).

## Verdict

**PASS** — S1–S3 verified by live execution, S4 user-confirmed, S5 spec-level.

## Traceability

- Task: #2088 — BE-IMPL: seed-etf-list.ts
- Blueprint: #2085 — BE Blueprint: ETF List backend
- Code review: `465-2085-2088-CODE-REVIEW-WATCHLIST-watchlist-mgmt.md` — PASS
- Verify artifacts: `functions/scripts/verify/watchlist-etf-seed-2088.{ts,md}` — legs 1–4 PASS
- Test plan: `465-2077-2079-TEST-WATCHLIST-be-etf-list.md`
