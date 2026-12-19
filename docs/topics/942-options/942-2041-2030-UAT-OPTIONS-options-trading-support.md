**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2041  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2030  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# UAT — Shared live-resolution orchestrator + BE re-point (#2030)

## Scope

Extracted the live fetch→select orchestration out of
`signal-expression-fill.ts` into `shared/option-live-resolution.ts`
(`resolveOptionLegLive` / `resolveOptionLegsLive` over injected
`LiveOptionFetchers`), canonicalized `calendarDaysBetween` + `parseNum`
to `shared/common.ts`, added the `liveOptionFetchers(callTool)` RH MCP
adapter in `rh-mcp-shapes.ts`, and re-pointed both BE consumers
(`signal-expression-fill` live branch, `expression-fill-pass`
`selectContract`).

Task acceptance criteria:
1. `resolveOptionLegLive` exists in `shared/` with injected fetchers — no RH MCP or Firestore import.
2. `signal-expression-fill` live-resolution path delegates to the shared orchestrator; behavior identical (regression suite green).
3. `expression-fill-pass` `selectContract` delegates to the shared orchestrator; behavior identical (regression suite green).
4. `resolveOptionLegsLive` dedupes resolved contracts across legs (`excludeContractIds`) and shares one fetch round per `{type|dte}` coordinate.

Review-round fixes this UAT also confirms:
- Per-ticket dedup hole closed (`fillTicket` resolves legs as a set).
- `optionId` required-by-construction (id-less instruments can't become candidates).
- Chain cached per `{type|dte}` coordinate in multi-leg resolution.

## Prerequisites

- Repo checkout at `C:\aa\projects\rel-str`, branch `prod`, working tree
  containing this task's diff (uncommitted — checkpoint/ship pending).
- Node + npm install already done (suite ran this session).
- No RH MCP credentials, no Firestore access, no dev server needed —
  this task is an internal refactor with no user-facing surface.

## Getting to the feature

No route — internal shared-module extraction. All verification is
command-line from the repo root:

```powershell
cd C:\aa\projects\rel-str
```

## Automated evidence (executed this session)

- `npx jest shared/option-live-resolution.spec.ts` — **11/11 green** (includes dedup + per-`{type|dte}` fetch-sharing cases)
- `npx jest shared/options-common.spec.ts` — **15/15 green**
- `npx tsx --test tests/functions/paper-trading/signal-expression-fill.test.ts tests/functions/paper-trading/expression-fill-pass.test.ts` — **56/56 green**
- `npx tsx --test tests/functions/paper-trading/*.test.ts` — **552/558**; the 6 failures are pre-existing/foreign (see Findings)
- `npx tsc --noEmit -p functions/tsconfig.json` — zero errors in this task's files (only known foreign WIP: `scripts/verify/multi-leg-*`, `paper-trading-1950*`)
- `cd functions && npm run build` — esbuild bundle clean (`lib\index.js`)
- `grep -n "firebase\|rh-mcp" shared/option-live-resolution.ts` — doc comment only, zero imports
- `grep -n "fetchOptionExpirations|fetchAllOptionInstruments|fetchOptionQuotes|buildOccContractId" <both pass files>` — zero hits in executable code

## Scenarios

### S1 — Shared orchestrator unit coverage
- **Confirms:** AC 1 + review fixes — ordering (nearest-DTE expirations,
  4-expiry cap, larger-DTE tie rule), candidacy exclusions (id-less
  instruments, no-quote rows, non-positive mark), signed-put delta,
  mark absent on resolution, both `no_contract` shapes (no expirations /
  empty chain), malformed-date throw.
- **Steps:** `npx jest shared/option-live-resolution.spec.ts`
- **Expected:** all tests pass; zero RH MCP / Firestore imports in the
  module (`grep -n "firebase\|rh-mcp" shared/option-live-resolution.ts`
  returns only type-level `rh-mcp-shapes` re-export comment, if any).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — 11/11 green (2026-12-18);
  grep returns one doc-comment mention of `rh-mcp-shapes`, zero imports.

### S2 — signal-expression-fill regression
- **Confirms:** AC 2 — live-resolution path through the shared
  orchestrator is behavior-identical to the deleted `resolveLegLive`.
- **Steps:** `npx tsx --test tests/functions/paper-trading/signal-expression-fill.test.ts`
- **Expected:** whole suite green.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — 19/19 green within the
  56/56 combined run (2026-12-18).

### S3 — expression-fill-pass regression
- **Confirms:** AC 3 — `selectContract` re-point is behavior-identical.
- **Steps:** `npx tsx --test tests/functions/paper-trading/expression-fill-pass.test.ts`
- **Expected:** whole suite green.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — 37/37 green within the
  56/56 combined run (2026-12-18).

### S4 — Dedup + fetch-round sharing
- **Confirms:** AC 4 + review fix — `resolveOptionLegsLive` on two legs
  at the same coordinate never returns the same `contractId` and fetches
  the chain once per `{type|dte}`.
- **Steps:** covered by S1 spec cases
  (`dedupes resolved contracts across legs`,
   `shares one fetch round per {type|dte} coordinate`) — plus structural
   check: `grep -n "resolveOptionLegsLive" functions/src/paper-trading/passes/signal-expression-fill.ts`
   shows the per-ticket multi-leg call.
- **Expected:** spec cases green; `fillTicket` resolves live legs as a set.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — spec cases green;
  `resolveOptionLegsLive` invoked at `signal-expression-fill.ts:335`
  with per-ticket hoisted fetchers (2026-12-18).

### S5 — Typecheck + bundle
- **Confirms:** no type regressions on touched files; functions bundle builds.
- **Steps:**
  `npx tsc --noEmit -p functions/tsconfig.json` (expect only pre-existing
  foreign errors in `scripts/verify/multi-leg-*` /
  `paper-trading-1950` — other sessions' WIP, none in this task's files)
  and `cd functions && npm run build`.
- **Expected:** zero errors attributable to this task's files; esbuild emits `lib\index.js`.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — tsc clean on all
  touched files; esbuild emitted `lib\index.js` (2.2mb) (2026-12-18).

### S6 — No orphaned orchestration copies
- **Confirms:** the deleted copies are actually gone — no third copy of
  the fetch→instruments→quotes→select orchestration remains in the two
  re-pointed files.
- **Steps:** `grep -n "fetchOptionExpirations\|fetchAllOptionInstruments\|fetchOptionQuotes\|buildOccContractId" functions/src/paper-trading/passes/signal-expression-fill.ts functions/src/paper-trading/passes/expression-fill-pass.ts`
- **Expected:** zero hits in executable code (doc-comment mentions OK).
  `manage-open-pass` retains its own DTE-band copy — accepted follow-up,
  out of scope (documented in the code-review doc).
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — grep returns zero
  hits in both files (2026-12-18).

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface in this task (internal shared-module extraction; identical observable behavior).
- **Result:** ☒ N/A

## Findings

- **Foreign/pre-existing failures observed during the broad regression
  sweep** (`npx tsx --test tests/functions/paper-trading/*.test.ts` —
  552/558): 6 failures in `writeDataset` (`deps.writeChunks is not a
  function` — test predates the HEAD-side chunk-mirror change to
  `dataset-writer.ts`), `trailing-8` exit variant, and
  `replaySignalToRow` (`D_V2S` vs `-V2S` variant naming). All in
  subsystems unmodified by this task (analysis/dataset, exit variants,
  replay) — none import the touched modules beyond type-only
  `TradeSide`/`OptionQuoteSource`. Not defects of #2030; flag to the
  session owning the dataset/replay work.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC 1 shared orchestrator, injected fetchers | S1 |
| AC 2 signal-expression-fill identical | S2 |
| AC 3 expression-fill-pass identical | S3 |
| AC 4 cross-leg dedup + fetch sharing | S4 |
| Review fix: per-ticket dedup hole | S4 |
| Review fix: optionId required | S1 |
| Review fix: chain cache per coordinate | S4 |
| Review fix: no orphaned copies | S6 |

## Regression / smoke

- `npx jest shared/option-live-resolution.spec.ts shared/options-common.spec.ts` — shared-module surface.
- `npx jest functions/src/paper-trading` — full paper-trading pass suite (broader than the two re-pointed files).
- Nearby surfaces unaffected: pick-doc (`stPickDoc`) path untouched; mark-required guard unchanged caller-side; backfillMarks unchanged.

## Verdict

**PASS** — S1–S6 green; no user-facing surface; the only failures seen
in the broad sweep are pre-existing/foreign and unrelated to this task.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-18 | #2030 | Devin (QA gate) | PASS | 11/11 shared spec, 15/15 options-common, 56/56 BE regression, tsc + esbuild clean; 6 foreign failures in broad sweep documented |
