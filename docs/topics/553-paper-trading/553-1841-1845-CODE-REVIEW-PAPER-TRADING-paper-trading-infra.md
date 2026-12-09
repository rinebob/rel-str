**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1841  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1845  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Code Review — #1845 BE-IMPL: expressionFillPass signal-ticket dispatch + multi-leg live

**Verdict: PASS**

Task issue: https://github.com/rinebob/rel-str/issues/1845

Diff under review (uncommitted vs HEAD):

- `functions/src/paper-trading/passes/expression-fill-pass.ts` — signal-ticket dispatch partition, `unfillable` summary counter, `fillSignalExpressionTickets` dep seam, timer wiring of `SignalExpressionFillDeps` + `sharedSeams` extraction
- `functions/src/order-tickets/st-order-ticket-writer.ts` — `listStagedExpressionTickets` filter widened to `expressionTemplate || expressionLegs`
- `tests/functions/paper-trading/expression-fill-pass.test.ts` — `signalExpressionTicket()` factory + 7-spec dispatch describe block

Axes ran inline in-session (sub-agent dispatch unavailable — no API providers; same precedent as #1842/#1843/#1844).

## First pass

### Standards

- **File size (judgement call):** `expression-fill-pass.ts` is ~781 lines after this change — over the §10 "400 lines without a documented reason" guideline, consistent with sibling pass modules (deps interface + helpers + driver + timer is the established per-pass shape). Pre-existing size; this change adds ~80 lines within the file's own structure. Not a violation; noted.
- **Dep-seam convention:** `fillSignalExpressionTickets?` optional dep mirrors `groups?` here and `fillSignalExpressionTickets?` in `BackfillSignalTradeDeps` (#1843) — the established optional-seam pattern.
- **Contract baseline — verified against source:** `getCachedBarsFromSymbolData('SPY', date).dailyBars` matches `signal-trade-callables.ts:145`; `appendMark(db, tradeId, date, mark, now)` matches `repository.ts:176`; `markUnfillable(ticketId, error, now)` matches `st-order-ticket-writer.ts:280`; `partnerPickDocTransport` consumed directly; `AvEodOptionQuoteProvider()` default ctor → `callPartnerHistoricalOptions`; `getEodChain` is the module's required pick. `StOrderTicketWriter`/`StPositionGroupWriter` instantiated once and shared.
- **Fixed in review (was a real finding):** the timer spelled out ~9 identical seam fields twice (pass deps + `signalFillDeps`) — extracted a `sharedSeams` object spread into both dep sets; the two wiring sites can no longer drift on the same backing impl.
- No `any`, no type-erased fixtures, no silent credential/URL defaults, no dead code, no `Promise.all` on related writes. Tests use real enum fixtures + `assert.*` per the node:test suite convention.

### Spec (issue ACs + TEST-BE §expression-fill-pass)

| AC | Verdict | Evidence |
|---|---|---|
| discriminate `expressionLegs` → dispatch; single-leg untouched | MET | `signalTickets`/`templateStaged` partition; branch selection (signalDate vs marketDate) lives inside the module — pass supplies `marketDate`; `fillStagedTicket` path unchanged |
| live single-leg → N-leg all-or-nothing | MET (via composition) | module's `resolveLegLive`/all-or-nothing mint (shipped #1844) now reachable — `callTool` wired in `signalFillDeps` |
| signal `unfillable` terminal; live retry | MET | `markTicketUnfillable` wired; summary gains `unfillable` counter; live misses stay staged per module retry semantics |
| `paperSignalOrder` regression pin | MET | "does not invoke the signal seam for a template ticket" spec + all 30 pre-existing specs unchanged and green |
| specs green per TEST-BE | MET | 37/37 focused, 635/635 suite |

TEST-BE pins: `expressionLegs` dispatch ✓, single-leg unchanged ✓, branch selection ✓ (module specs, 16 shipped in #1844), live retry vs signal terminal ✓ (unfillable merge + unwired-skip specs). No scope creep — `listTradingDays`/SPY is the required prod backing for the module's mark-backfill dep.

### Thermo-nuclear

- **Found + fixed:** duplicated dep-assembly in the timer (Data Clump / drift risk) → `sharedSeams` extraction.
- **Partition block placement (assessed, kept):** the signal drain is a bespoke pre-items block rather than a `WorkItem` — defensible: the seam returns a rich sub-summary (`unfillable`, per-item errors) that `FillOutcome` can't express, and the module's design is sequential drain (volumes ≤2 per accept). Shoehorning it into the concurrency pool would obscure the merge.
- **`stagedById` keeps all staged tickets** (incl. signal) — correct: pending pairing is `pap_{pendingId}`-keyed and signal ids (`pap_{sig}:{variant}`) can't collide; keeping them is the safer ownership read.
- File approaches but stays under the 1k-line smell threshold.
- Tests assert observable behavior (seam args, summary counters, ledger/ticket observations), not internals. No `as never`/`as any`, no setTimeout async.

## Second pass

Serial coverage check over the whole diff: every error path is spec-pinned (seam absent → skipped+warn, seam throw → single `errors` entry `signal-expression-fill`, module errors merge, `unfillable` counted separately from retryable `skipped`). Pending-drain pairing verified collision-free. `sharedSeams` spread typing verified by tsc.

- **nit:** `listTradingDays` depends on SPY being in the SDS bar corpus — if absent it yields an empty day list and the module treats mark backfill as a no-op (noon mark pass still maintains marks). Acceptable degradation; noted.
- **nit:** `signalExpressionTicket()` uses the `const { expressionTemplate: _drop, ...terms }` destructure-drop idiom — readable, no better alternative without mutating the base fixture.
- **observation (not this task):** when #1846 wires the accept-time drain it will assemble a third `SignalExpressionFillDeps` — the `sharedSeams` extraction here is the shape to mirror there (or promote to a factory if the third site lands verbatim).

## Test results

- Focused suite: **37/37** (7 new dispatch specs)
- Full `test:paper-trading`: **635/635** (fresh run during review)
- `tsc --noEmit`: clean; `esbuild` bundle: `lib\index.js 2.2mb` (module reachable from entrypoint — wiring confirmed)

## Convergence

```text
First pass complete — 1 major-class finding (duplicated dep assembly) fixed in-review; all 5 ACs MET; no criticals
Second pass complete — nits only (SPY corpus dependency, destructure-drop idiom, #1846 mirror note)
Convergence: PASS — no findings blocking ship; axes cover the full diff
```
