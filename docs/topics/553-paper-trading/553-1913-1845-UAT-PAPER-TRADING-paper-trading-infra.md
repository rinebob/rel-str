**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1913  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1845  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# UAT — #1845 BE-IMPL: expressionFillPass signal-ticket dispatch + multi-leg live

## Scope

`runExpressionFillPass` now discriminates staged tickets: `terms.expressionLegs` carriers (the #1843 signal fan-out recipe) dispatch to the #1844 `fillSignalExpressionTickets` module — historical `signalDate` legs resolve via pick-doc, same-day via live RH quotes, all-or-nothing multi-leg mint. The single-leg `expressionTemplate` path is untouched. Signal tickets can land `unfillable` (terminal); live tickets keep retry semantics. Timer wires the real prod deps.

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, `functions/` deps installed (`npm i` in `functions/` once).
- No credentials, MCP session, or Firestore needed — all scenarios are spec-suite or static checks.

## Getting to the feature

Backend-only — no UI route. The feature is the noon-PT scheduled function `expressionFillPassTimer` (`functions/src/paper-trading/passes/expression-fill-pass.ts`) and its dispatch of staged `pap_*` tickets. Evidence comes from the spec suite and source greps below.

## Automated evidence

| Command | Expectation |
|---|---|
| `cd functions && npx tsx --test ../tests/functions/paper-trading/expression-fill-pass.test.ts` | 37/37 pass — incl. the 7-spec `signal-expression dispatch (#1845)` describe |
| `cd functions && npm run test:paper-trading` | 635/635 pass |
| `cd functions && npx tsc --noEmit` | exit 0 |
| `cd functions && npm run build` | esbuild `lib\index.js` (~2.2mb — the #1844 module is now reachable from the entrypoint) |

## Scenarios

### S1 — Focused spec suite green (fresh run)

- Confirm: the dispatch specs exist and pass.
- Steps: run the focused `expression-fill-pass.test.ts` command above.
- Expected: `pass 37`, `fail 0`; the `signal-expression dispatch (#1845)` suite lists 7 specs.
- Result: ☑ PASS — fresh run: `pass 37`, `fail 0`; all 7 `signal-expression dispatch (#1845)` specs listed

### S2 — Full paper-trading suite green (fresh run)

- Confirm: no regression anywhere in the domain (includes the 16 module specs from #1844 covering live/pick-doc branch internals).
- Steps: `npm run test:paper-trading`.
- Expected: `pass 635`, `fail 0`.
- Result: ☑ PASS — fresh run: `pass 635`, `fail 0`, `suites 106` (includes the 16 #1844 module specs)

### S3 — `expressionLegs` ticket dispatched to the seam

- Confirm: a staged ticket carrying `terms.expressionLegs` (and no `expressionTemplate`) is handed to `fillSignalExpressionTickets` with the ticket list + `marketDate`; its fill counts in the summary.
- Steps: covered by spec `dispatches an expressionLegs ticket to the signal fill seam with the ticket + marketDate` — inspect it in `tests/functions/paper-trading/expression-fill-pass.test.ts` (describe `signal-expression dispatch (#1845)`).
- Expected: seam called once with `[ticket]` + `MARKET_DATE`; `summary.filled === 1`.
- Result: ☑ PASS — spec `dispatches an expressionLegs ticket…` green: seam called once w/ `[ticket]`+MARKET_DATE, `summary.filled===1`

### S4 — Single-leg regression pin

- Confirm: a `terms.expressionTemplate` ticket never reaches the signal seam; the legacy mint path still runs.
- Steps: specs `does not invoke the signal seam for a template ticket (single-leg regression pin)` + `runs a mixed batch — template ticket on the legacy path, signal ticket on the seam`.
- Expected: seam call count 0 for template-only; mixed batch → 1 seam call (signal subset only) + 1 `entryFills` (template mint); `summary.filled === 2`.
- Result: ☑ PASS — both specs green: seam 0 calls for template-only; mixed batch → 1 seam call + 1 entryFill, `filled===2`

### S5 — `unfillable` is terminal; unwired seam leaves tickets staged

- Confirm: a seam `unfillable` verdict is counted separately (not retried as `skipped`); when the dep is absent the ticket stays staged with NO error stamps.
- Steps: specs `carries the seam unfillable verdict into the summary` + `leaves signal tickets staged (skipped, no error stamps) when the seam is unwired`.
- Expected: `summary.unfillable === 1` in the first; `summary.skipped === 1` + `ticketErrors` empty in the second.
- Result: ☑ PASS — `unfillable===1` counted separately; unwired dep → `skipped===1`, `ticketErrors` empty

### S6 — Seam-level failure isolation

- Confirm: a seam throw lands exactly one `errors` entry labelled `signal-expression-fill`; the pending-trade drain still runs.
- Steps: spec `a seam-level throw lands one errors entry — the rest of the pass still runs`.
- Expected: `summary.errors[0].id === 'signal-expression-fill'`; `pendingFills.length === 1`.
- Result: ☑ PASS — `errors[0].id==="signal-expression-fill"`; `pendingFills.length===1` (drain unaffected)

### S7 — Prod wiring is real (static)

- Confirm: the timer wires the module with real prod deps — not a stub.
- Steps: `grep -n "fillSignalExpressionTickets\|partnerPickDocTransport\|AvEodOptionQuoteProvider\|markUnfillable\|listTradingDays\|appendMark" functions/src/paper-trading/passes/expression-fill-pass.ts` and `grep -n "expressionLegs" functions/src/order-tickets/st-order-ticket-writer.ts`.
- Expected: timer `signalFillDeps` contains `pickDoc: partnerPickDocTransport`, `avProvider: new AvEodOptionQuoteProvider()`, `callTool`, `markTicketUnfillable`, `listTradingDays` (SPY bars), `appendMark`; pass dep `fillSignalExpressionTickets` present; writer filter contains `terms.expressionLegs != null`.
- Result: ☑ PASS — grep verified: `pickDoc:partnerPickDocTransport`, `avProvider`, `markUnfillable`, `listTradingDays`, `appendMark`, seam dep at lines 751–769; writer filter `:345` includes `expressionLegs`

### S8 — Type/build gate

- Confirm: `npx tsc --noEmit` exit 0 and `npm run build` bundles clean (~2.2mb — up from 2.1mb pre-#1845, proving the module is now in the prod import graph).
- Result: ☑ PASS — `tsc --noEmit` exit 0; esbuild `lib\index.js 2.2mb` (module reachable from entrypoint)

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (scheduled backend pass + dep wiring only).

## Findings

- None at creation.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| `expressionLegs` tickets → fill module dispatch; single-leg untouched | S3, S4, S7 |
| Live single-leg → N-leg all-or-nothing (same selector per leg) | S7 (callTool wiring) + module branch specs in S2 |
| Signal `unfillable` terminal; live retry semantics | S5 + module specs in S2 |
| `paperSignalOrder` single-leg regression identical | S4 + S2 |
| Specs green per TEST-BE | S1, S2 |
| Resilience: seam throw isolation, unwired-dep safety | S5, S6 |
| Prod wiring real (timer deps + writer filter) | S7, S8 |

## Regression / smoke

- `paperSignalOrder` and the pending-drain `stagedById` pairing are exercised by the untouched pre-existing 30 specs in S1's suite — all still green.
- `listStagedExpressionTickets` filter change is additive (OR) — template tickets still match.

## Verdict

☑ PASS — all scenarios green; QA issue resolvable

## Results log

- 2026-12-09 — doc created
- 2026-12-09 — S1–S8 all PASS on fresh runs (37/37 focused, 635/635 suite, tsc+esbuild clean, wiring greps verified) → **PASS**
