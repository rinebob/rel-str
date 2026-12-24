**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2027  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2033  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Code Review — Task #2033: F2 param builder + MCP-backed leg resolution

## Verdict: PASS

Three axes converged on **round 2** — every finding from round 1 was
remediated in-gate with spec coverage; the second pass confirmed full
diff coverage and no new findings.

## What was reviewed

Uncommitted #2033 diff (working tree vs HEAD):

- `src/app/core/robinhood-mcp/types/robinhood-mcp.types.ts` — `OptionQuote`
  +`delta`, +`markPrice`, +`adjustedMarkPrice` (mark fields added in-gate)
- `src/app/core/robinhood-mcp/robinhood-mcp-client.service.ts` (+spec) —
  wire parse for all three
- `src/app/features/savant-trader/services/spread-resolution.service.ts`
  (+spec, new) — `LiveOptionFetchers` adapter + `resolveFromParams` +
  debounce + seq guard
- `spread-order-pane.component.{ts,html,spec.ts}` — legs|params sub-mode
  switcher + child host + symbol-change `reset()`
- `spread-params-form/` (new ts/html/spec) — param inputs + resolved
  readout (extracted in second-pass refactor during implementation)

## Pass sequence

```text
First pass complete — 3 axes (Standards / Spec / Thermo-nuclear) run in
parallel: 2 majors (mark-source FE/BE divergence; seq-guard stale round
untested), ~8 minors (dead resolutionErrors, armed-debounce leak, missing
symbol filter on fetchExpirations, fetchers() not exported, adapter seam
untested, resolution surviving symbol change, UTC marketDate default,
double-bound selects), assorted nits.
Second pass complete — all findings remediated in-gate and re-verified
(12 suites / 263 tests green, tsc clean, git diff --check clean); no new
findings.
Convergence: PASS — every finding accounted for; remaining items are
documented forward notes (pane 385 lines → F3 extraction candidate).
```

## Axes summary

### Standards (rel-str-coding-guidelines + AGENTS.md + Fowler baseline)

- **Hard violation (fixed):** dead `resolutionErrors` computed left on the
  pane after the params-form extraction — duplicated the form's own
  computed (§3 dead code, §2 duplication). Deleted.
- **Contract baseline (fixed):** `mark` was sourced from `lastTradePrice`
  (parse order `last_trade_price ?? mark_price`) — reversed priority vs
  the BE `quoteMark` (`adjusted_mark_price ?? mark_price ??
  last_trade_price`). `OptionQuote` now carries `markPrice` +
  `adjustedMarkPrice`; the adapter maps BE order exactly.
- **Adapter seam untested (fixed):** specs stubbed the client but never
  asserted the arg/row translation. Added `feLiveOptionFetchers` specs:
  chain-symbol filter + uppercase, `{chainSymbol, expirationDates:[exp],
  type}` args, `strike_price` string mapping, mark priority.
- **Hidden default (fixed):** `marketDate` defaulted to a UTC
  `toISOString` slice — now the canonical `formatLocalDate(new Date())`
  (local date; better matches the market session a trader means by
  "today").
- Nits fixed: `deltaOptions` IIFE → module const; `formatError(err)` ×2 →
  once; `'legs'|'params'` literal union → named `SubMode`; `[value]` +
  `[selected]` double-binding on selects → `[value]` only.

### Spec (task ACs + IMPL-FE §2 + TEST-FE)

- **AC1 — params resolve via shared orchestrator: MET.** Call → CDS and
  put → PDS specs drive the real `resolveOptionLegsLive` with stubbed MCP.
- **AC2 — legs populate + stay editable: MET.** `applyResolved` lands
  drafts; `editLeg` post-resolve spec'd; instruments auto-load for
  resolved expirations so picks render.
- **AC3 — debounced re-resolve + `no_contract` reason: MET.** 400 ms
  debounce, cancel, per-leg reason surfaced via `param-resolve-error`.
- **AC4 — width readout computed: MET.** `|long−short|` from landed legs.
- No scope creep — no F3 templates, no F4 gates.
- Noted (accepted): form specs seed `svc.resolution`/`store` directly
  rather than one full click→readout trace — reasonable seam split; the
  wiring spec asserts `scheduleResolveFromParams` is called.
- **Fixed:** `resolution` state survived a symbol change — pane's symbol
  effect now calls `resolution.reset()` (seq bump + cancel + clear).

### Thermo-nuclear (Dr. Reed)

- **Major (fixed):** the mark-source FE/BE parity break — invisible to the
  stubs, would have become load-bearing at F4's `netDebitEstimate`.
- **Major (fixed):** no spec for the seq-guard's stale-round path — added
  a deferred-promise spec: round A held in-flight, B completes, A settles
  last and neither its drafts nor its state land.
- **Minor (fixed):** `resolveNow` left an armed debounce → redundant round.
  `resolveFromParams` now cancels pending at entry; spec added.
- **Minor (fixed):** `fetchExpirations` didn't filter sibling chains —
  one-line parity with BE `fetchOptionExpirations`.
- **Judo (applied):** `fetchers()` extracted to exported pure factory
  `feLiveOptionFetchers(mcp)` taking a minimal `OptionQuoteSource`
  surface — mirrors the BE shape, spec-able without the service, prevents
  a second hand-rolled copy.
- **Forward note (not a finding):** `spread-order-pane.component.ts` is
  385 lines — under the 400 smell bar but past the 300 target; F3's
  template sub-mode should extract the instruments/leg-resolution
  plumbing rather than grow it further.

## Test results

- Full suite at review entry: **373 suites / 25,074 tests — green.**
- Post-remediation affected sweep: **12 suites / 263 tests — green**
  (spread-resolution 14/14 incl. new seq-guard + adapter-seam + reset +
  debounce-cancel specs; pane 10/10; params-form 6/6; mcp-client 128/128).
- `npx tsc --noEmit` — clean on all touched files (pre-existing foreign-
  session errors in `option-chart.component.ts`/`portfolio-dashboard`
  unchanged — not this diff).
- `git diff --check` — clean.

## Findings ledger

| # | Severity | Finding | Disposition |
|---|---|---|---|
| 1 | major | mark source reversed vs BE `quoteMark` | fixed — `adjustedMarkPrice ?? markPrice ?? lastTradePrice` + wire parse + spec |
| 2 | major | seq-guard stale round untested | fixed — deferred-promise spec |
| 3 | minor | dead `resolutionErrors` on pane | deleted |
| 4 | minor | `resolveNow` leaves armed debounce | fixed — cancel at entry + spec |
| 5 | minor | `fetchExpirations` lacks symbol filter | fixed — `c.symbol === symbol` + spec |
| 6 | minor | adapter translation untested | fixed — `feLiveOptionFetchers` + 3 seam specs |
| 7 | minor | resolution survives symbol change | fixed — `reset()` in pane effect + spec |
| 8 | minor | `marketDate` UTC-slice default | fixed — `formatLocalDate` |
| 9 | nit | `deltaOptions` IIFE / `[selected]` dup / `formatError`×2 / literal union | all fixed |
| 10 | nit | pane 385 lines | forward note — F3 extraction candidate |
