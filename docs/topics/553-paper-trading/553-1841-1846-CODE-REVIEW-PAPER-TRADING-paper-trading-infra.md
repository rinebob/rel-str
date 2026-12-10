**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1829  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1846  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Code Review — #1846 BE-T4: accept-time inline drain wiring

**Verdict: PASS**

2 passes: axes run in-context (sub-agent spawn unavailable — `no API
providers available`; precedent #1842–#1845).

## Scope

Accept call site wires the `fillSignalExpressionTickets` seam the
`backfillSignalTrade` drain already invokes (shipped #1843/#1845) —
ids→tickets adapter, shared prod-deps factory, timer refactor, seam
wiring. Diff surface (vs `a4811342`):

- `passes/signal-expression-fill.ts` — `fillSignalExpressionTicketsByIds`
- `passes/signal-expression-fill-deps.ts` — NEW, `signalExpressionFillProdDeps(callTool?)`
- `passes/expression-fill-pass.ts` — timer uses the factory
- `signal-trade-callables.ts` — seam wired, placeholder removed
- `tests/.../signal-expression-fill.test.ts` — +3 adapter specs

Foreign hunks excluded: `engine/{types,trade-adapter,position-repository}.ts`
(`source` cohort field — #1718 territory, another session).

## Axis 1 — Standards (rel-str-coding-guidelines)

PASS. Dep-seam convention (optional `callTool` via spread — absent
means pick-doc-only); file header carries `@topic/@thread` + the
call-site contract; comments explain why; assembly single-sourced
(the #1845 review's predicted second verbatim site). No new `??`
write-dep defaults — the factory injects real writers explicitly
(prod assembly = explicit intent, #1855 guardrails hold: writers
carry the guard at the write boundary; tests inject fakes).
`sharedSeams.callTool` single-sourced to the factory arg.

## Axis 2 — Spec (issue ACs + TEST-BE rows)

| AC / TEST-BE row | Evidence | Verdict |
|---|---|---|
| Accept constructs fill deps — pickDoc + AV + ledger + groups; **no RH MCP session** | `signal-trade-callables.ts:166` — `signalExpressionFillProdDeps()` no arg; `callTool` absent from factory output | PASS |
| Historical tickets fill inline at accept | seam wired + `backfill-signal-trade.ts:533-538` `signalBarDate < marketDate` guard (shipped); spec `backfill-...test.ts:812` | PASS |
| Errors logged, ticket stays staged, accept never fails | try/catch at drain site (shipped) + module per-ticket `errors` + `recordTicketError`; spec `:830` | PASS |
| `signalDate < today` → invoked with just-staged ids | spec `:812` asserts `fillCalls` ids+marketDate | PASS |
| `signalDate == today` → NOT invoked | spec `:820` | PASS |
| Fill error → accept still succeeds | spec `:830` (`fillThrows` + `res.status 'created'`) | PASS |

## Axis 3 — Risk / thermo-nuclear

- **Missing ticket between stage+drain** → `getTicket` null → silently
  skipped (fail-soft convention; spec asserts no error entry). Correct:
  a gone ticket needs no recovery.
- **Stray same-day ticket reaching the accept drain** → `requireDep`
  throws inside the per-ticket fill → `errors` entry → stays staged →
  noon-PT pass's live branch owns it. Intended fallback, documented in
  the factory header.
- **Per-drain factory call** — writers/providers constructed per
  invocation; stateless, cheap, consistent with the pass's per-run
  assembly.
- **Two `StPositionGroupWriter` instances** (callable + factory) —
  stateless emitters over the same `adminDb`; `addMembers` self-dedupes
  on doc content. No drift.
- **No MCP at accept** — verified: `createRobinhoodMcpSessionManagerFromKms`
  is only reachable from `expressionFillPassTimer`.

## Findings

None blocking. Nits recorded (no action):

- Adapter + module re-check double-`getTicket` per id (shipped #1844
  cancel-race guard) — one extra read per ticket, correct by design.
- Same-day-ticket-at-accept fallback relies on `requireDep` message
  surfacing as a `recordTicketError` stamp — the retrying-at-noon
  contract is implicit; acceptable.

## Evidence

`npx tsx --test` focused: 19/19 `signal-expression-fill`, 37/37
`expression-fill-pass`, 44/44 `backfill-signal-trade`; suite 638/638;
`tsc` exit 0; esbuild `lib\index.js` 2.2mb clean.
