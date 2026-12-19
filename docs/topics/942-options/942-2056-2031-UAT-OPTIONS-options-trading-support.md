**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2056  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2031  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — Verify script: spread live resolution (dry fixture) (#2031)

## Scope

Delivered `functions/scripts/verify/options-spread-live-resolution-2031.ts`
— a dry-run of the shipped shared orchestrator `resolveOptionLegsLive`
(`shared/option-live-resolution.ts`, #2030) against a recorded
live-chain fixture mirroring `signal-expression-fill.test.ts`'s
`LIVE_*` payload blocks, plus its companion guide
(`options-spread-live-resolution-2031.md`) and registration in
`run-all.ts` + `README.md`.

Task acceptance criteria:
1. Prints both resolved legs from the fixture without network or
   Firestore access (delivered under the repo's
   `{domain}-{slug}-{issue}` naming convention — the task's literal
   `spread-live-resolution.ts` path is noted as a deviation in the
   code-review doc).
2. Script header documents dry-only intent (no `ALLOW_PROD_WRITES`
   needed).
3. Registered/listed per the `scripts/verify` convention.

## Prerequisites

- Repo checkout at `C:\aa\projects\rel-str`, branch `prod`, working tree
  containing this task's diff (uncommitted — ship pending).
- Node + npm install already done.
- No RH MCP credentials, no Firestore access, no dev server needed —
  the script is fully offline (fetcher stubs serve the recorded
  fixture).

## Getting to the feature

No route — a CLI verification script. Run from the `functions/` dir:

```powershell
cd C:\aa\projects\rel-str\functions
npx tsx scripts/verify/options-spread-live-resolution-2031.ts
```

Expected tail: `=== 15 passed, 0 failed ===`, exit code 0.

## Automated evidence (executed this session)

- `npx tsx scripts/verify/options-spread-live-resolution-2031.ts` —
  **15/15 checks green**, exit 0 (fresh run, post-review-remediation)
- `npx jest shared/option-live-resolution.spec.ts` — **11/11 green**
- `npm run test:sds` — **145/145 green**
- `npx tsc --noEmit -p functions/tsconfig.json` — zero errors in this
  task's files (pre-existing errors confined to foreign WIP/stale
  scripts: `multi-leg-spread-1890-emit-qa`, `options-*-1500/1493`,
  `src/options-analysis/records.ts` — all unmodified by this task)

## Scenarios

### S1 — Script runs dry and prints resolved legs
- **Confirms:** AC 1 — both CDS legs resolve and print
  `contractId / optionId / strike / expiration / mark / delta` with no
  network, Firestore, or credentials.
- **Steps:** `cd functions && npx tsx scripts/verify/options-spread-live-resolution-2031.ts`
- **Expected:** resolved-leg lines for leg 1 (`LONG QQQ270116C00560000`,
  `inst-560c`, strike 560, exp 2027-01-16, mark 6, delta 0.41) and leg 2
  (`SHORT QQQ270116C00580000`, `inst-580c`, mark 4, delta 0.31); leg 3
  prints `no_contract`; `=== 15 passed, 0 failed ===`; exit 0.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — 15/15 green, exit 0; all three
  leg lines printed as expected (2026-12-19).

### S2 — Fixture fidelity vs signal-expression-fill LIVE_* blocks
- **Confirms:** AC 1's "recorded live-chain fixture" — CHAIN
  expirations, INSTRUMENTS ids/strikes/type, QUOTES mark/delta mirror
  `tests/functions/paper-trading/signal-expression-fill.test.ts` ~:143-161.
- **Steps:** side-by-side diff of the script's `CHAIN`/`INSTRUMENTS`/
  `QUOTES` constants (`options-spread-live-resolution-2031.ts:47-65`)
  against `LIVE_CHAINS`/`LIVE_INSTRUMENTS`/`LIVE_QUOTES` in the test file.
- **Expected:** same expirations (`2026-12-19`, `2027-01-16`), same
  instrument ids/strikes (`inst-560c/580c/600c` @ 560/580/600), same
  marks (6.00/4.00/2.50) and deltas (0.41/0.31/0.16). `bid_price`/
  `ask_price` are documented additions for shape realism (header line
  ~8) — the module never reads them.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — all fields the module consumes
  are identical; bid/ask addition disclosed in the header (2026-12-19).

### S3 — Cross-leg dedup proven end-to-end
- **Confirms:** the `resolveOptionLegsLive` set contract — leg 2 (40Δ)
  resolves to 580c (Δ0.31), not the 560c (Δ0.41) that is nearest to its
  target but already taken by leg 1.
- **Steps:** inspect the run output — `leg 2 deduped to 580c` and
  `no contract reused across legs` check lines.
- **Expected:** both checks `OK`; `short40.contractId === 'QQQ270116C00580000'`.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — both checks green (2026-12-19).

### S4 — Per-`{type|dte}` fetch-round accounting
- **Confirms:** chain-cache contract — one expirations + one quotes
  round per coordinate (`call|30` and `put|30`); instruments fetched
  once per listed expiration nearest-DTE first; the put fetch carries
  `type=put` (explicit second-coordinate proof, added in review
  remediation).
- **Steps:** inspect the run's fetch-accounting check lines
  (`expirations fetched once per coordinate`,
  `put coordinate fetched instruments with type=put`,
  `call instruments fetched once for each listed expiration`,
  `every fetched expiration is a listed fixture expiration`,
  `one quotes round per coordinate`).
- **Expected:** all five `OK`.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — 5/5 fetch-accounting checks
  green (2026-12-19).

### S5 — Dry-only header + zero writes (#1855 guardrail)
- **Confirms:** AC 2 — header documents dry-only intent; the script
  performs no writes at all.
- **Steps:** `grep -n "DRY ONLY\|ALLOW_PROD_WRITES" functions/scripts/verify/options-spread-live-resolution-2031.ts`
  and inspect the import block (`:30-39`) — only pure shared modules
  (`@options/live-resolution`, `@options/common`, `@common`,
  `@options-replay/contracts`); no firebase/firestore/callTool/fetch
  reachable; all transport stubbed in-file.
- **Expected:** header states DRY ONLY + `ALLOW_PROD_WRITES` never
  needed; zero write calls.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — header lines 12-15 state the
  contract; imports verified pure (2026-12-19).

### S6 — Registration per scripts/verify convention
- **Confirms:** AC 3 — run-all entry, README table row, numbered entry,
  companion guide.
- **Steps:**
  `grep -n "options-spread-live-resolution-2031" functions/scripts/verify/run-all.ts functions/scripts/verify/README.md`;
  confirm `options-spread-live-resolution-2031.md` exists and its
  pass/fail section matches observed output (`15 passed`).
- **Expected:** one `scripts` array entry; one README table row +
  numbered entry 93; guide on disk with accurate expected output.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED — `run-all.ts:115` entry;
  `README.md:124` row + `README.md:214` entry 93; guide on disk, "15
  passed" matches (2026-12-19).

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (offline CLI verification
  script).
- **Result:** ☒ N/A

## Findings

- **None.** The only tsc noise in the tree is pre-existing/foreign
  (`multi-leg-spread-1890-emit-qa`, `options-analysis-position-1500`,
  `options-replay-position-rows-1493`, `src/options-analysis/records.ts`)
  — none touched by this task.
- Foreign hunks share `run-all.ts`/`README.md` diffs (a #2017
  registration + a reorder from other sessions) — ship must hunk-stage
  only this task's lines.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC 1 prints both legs, no network/Firestore | S1, S2 |
| AC 2 dry-only header | S5 |
| AC 3 registration per convention | S6 |
| Review residual: dedup end-to-end | S3 |
| Review residual: fetch-round accounting + put type | S4 |

## Regression / smoke

- `npx jest shared/option-live-resolution.spec.ts` — module surface the
  script exercises (11/11 green).
- `npm run test:sds` — BE paper-trading suite (145/145 green).
- `run-all.ts` runs the new script among ~60 siblings in documented
  order; the script is `run-all`-safe by design (no env needed).

## Verdict

**PASS** — S1–S6 green; no user-facing surface; no findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-19 | #2031 | Devin (QA gate) | PASS | 15/15 script checks fresh-run green; fixture fidelity verified; registration surfaces confirmed |
