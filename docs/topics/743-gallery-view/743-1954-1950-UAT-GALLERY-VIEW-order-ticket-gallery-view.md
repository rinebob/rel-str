**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1954  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Task:** #1950  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# UAT — BE: Options-enabled gate in signal-cohort mint (#1950)

## Scope

The mint gate behind the gallery Paper button's cohort emission: a signal
pick on a symbol absent from `st-config/optionsEnabledSymbols` mints a
**Stock-Only Mint** — position group + fractional ~$1,000 stock trade +
equity pick ticket, zero staged `pap_*` expression tickets. A pick on an
enabled symbol mints the full cohort (stock + 2 option expression
tickets) exactly as before. The check is a new optional dep
(`isOptionsEnabledSymbol`) on `backfillSignalTrade`, wired in
`generatePaperSignalTradesProdDeps` to a per-invocation memoized read of
`st-config/optionsEnabledSymbols` (missing doc → empty set, fail-closed;
absent dep → legacy full emission for back-compat).

Task acceptance criteria:
1. Dep seam `isOptionsEnabledSymbol?(symbol)` on `BackfillSignalTradeDeps`; absent = legacy emission.
2. Disabled symbol → `tickets.emit` called exactly once (equity pick ticket); zero `instrument:'option'` emits; group `memberTicketIds`/`memberTradeIds` cover the stock leg only; stock trade still mints (fractional qty, `trailing-8`); inline drain not invoked with empty list.
3. Enabled symbol → full fan-out (equity + `cds-45-40-15`/`lc-30-20` LONG or `pds-45-40-15`/`lp-45-30` SHORT); group covers all three tickets; drain invoked with expression ids.
4. Per-pick evaluation — mixed batch mints correct shapes per pick.
5. Prod wiring — memoized `st-config/optionsEnabledSymbols` read per invocation; missing doc → empty set (fail-closed).
6. Dep-throw → pick resolves `status:'error'` (never mints wrong-shaped cohort) — review-round pin.
7. Request shape unchanged; no FE-visible change in this task.

Review-round fixes this UAT also confirms: canonical
`ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` constant in wiring + verify pin;
dep `.toUpperCase()`s the symbol; memoized `enabledSet` resets on
rejection (transient blip fails only in-flight picks); dep-arg contract
pinned (receives `item.symbol`).

Descoped: end-to-end UI exercise — the Paper button's FE rewire is FE-1
(#1951), not this task.

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, branch `prod`, functions buildable.
- Local ADC available (verify script reads prod `st-config` — read-only; no `ALLOW_PROD_WRITES` needed).
- `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` for prod reachability (AGENTS.md IPv6 workaround).
- Node + `npx tsx` for `node:test` specs (paper-trading suite convention).

## Getting to the feature

No route or UI — this is a Cloud Function mint gate. The feature is
exercised from the repo root / `functions/` directory:

- Verify script: `cd functions && npx tsx scripts/verify/paper-trading-1950-options-gate.ts`
  (guide: `scripts/verify/paper-trading-1950-options-gate.md`)
- Specs: `cd functions && npx tsx --test ../tests/functions/paper-trading/backfill-signal-trade.test.ts`
- Build: `cd functions && npm run build`

Surface landed on: terminal output — 17/17 verify checks, spec counts.

## Automated evidence (executed this session)

- `npx tsx scripts/verify/paper-trading-1950-options-gate.ts` — 17 passed, 0 failed (incl. live prod audit: `st-config/optionsEnabledSymbols` = 130 enabled symbols, uppercase + deduped)
- `npx tsx --test ../tests/functions/paper-trading/backfill-signal-trade.test.ts` — 48/48 pass
- `npx tsx --test ../tests/functions/paper-trading/` (full dir) — 651/651 pass
- `npm run build` — clean
- `npx eslint src/paper-trading/signal-trade-callables.ts` — clean

## Scenarios

### S1 — Stock-Only Mint on a disabled symbol
- **Confirms:** AC-2 — dep returns false → exactly one `tickets.emit` (equity pick), zero option emits, group covers stock leg only, drain not invoked.
- **Steps:** `cd functions && npx tsx scripts/verify/paper-trading-1950-options-gate.ts` → Leg 1 (seam replay over the real ledger, in-memory store).
- **Expected:** checks `stock-only mint emits exactly 1 ticket (equity)` / `group covers stock leg only` / `drain not invoked` all ✓.
- **Result:** ☑ PASS — 2026-12-12, Leg 1 green (all three checks).

### S2 — Full fan-out on an enabled symbol
- **Confirms:** AC-3 — dep returns true → 3 emits (equity + 2 expression), group covers all, drain invoked with expression ids.
- **Steps:** same script → Leg 1 enabled-path checks.
- **Expected:** `enabled mint fans out (3 tickets)` + `drain invoked with expression ids` ✓.
- **Result:** ☑ PASS — 2026-12-12.

### S3 — Dep absent = legacy parity
- **Confirms:** AC-1 — no `isOptionsEnabledSymbol` in deps → identical full emission.
- **Steps:** same script → Leg 1 dep-absent check.
- **Expected:** `dep absent = legacy full emission` ✓.
- **Result:** ☑ PASS — 2026-12-12.

### S4 — Per-pick evaluation + dep-arg contract
- **Confirms:** AC-4 + review fix — dep is called with the pick's symbol; mixed behavior is per pick.
- **Steps:** `npx tsx --test ../tests/functions/paper-trading/backfill-signal-trade.test.ts` → gate describe block.
- **Expected:** `enabledChecks == [SYM]` assertion green in the non-enabled spec; enabled/disabled specs mint distinct shapes.
- **Result:** ☑ PASS — 2026-12-12 (48/48 incl. 4 gate specs).

### S5 — Dep-throw → per-item error (fail-safe)
- **Confirms:** AC-6 — a transient config-read failure errors the pick rather than minting a wrong-shaped cohort.
- **Steps:** same spec file → `dep throw → pick errors, never mints a wrong-shaped cohort (retryable)`.
- **Expected:** spec ✓ — result `status:'error'`, zero emits.
- **Result:** ☑ PASS — 2026-12-12.

### S6 — Prod audit: config doc exists and is sane
- **Confirms:** AC-5 (fail-closed source data present) — live `st-config/optionsEnabledSymbols` shape.
- **Steps:** same script → Leg 2 (read-only prod read).
- **Expected:** `doc exists` + `130 enabled symbols` + `uppercase + deduped` ✓.
- **Result:** ☑ PASS — 2026-12-12 (AAPL, ADBE, …, 130 symbols).

### S7 — Prod wiring + memoization pin
- **Confirms:** AC-5 — callable wires the dep via `stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)`, memoizes per invocation (`enabledSet ??=`), resets on rejection.
- **Steps:** same script → Leg 3 static pin; code inspection of `signal-trade-callables.ts`.
- **Expected:** all three Leg-3 checks ✓.
- **Result:** ☑ PASS — 2026-12-12.

### S8 — Missing-doc → fail-closed (boundary)
- **Confirms:** AC-5 edge — absent `st-config/optionsEnabledSymbols` doc → empty enabled set → stock-only for all.
- **Steps:** code inspection of `generatePaperSignalTradesProdDeps` — `doc.exists ? … : new Set()`; covered implicitly since empty-set path = Leg-1 disabled path.
- **Expected:** no crash; every pick stock-only.
- **Result:** ☑ PASS — 2026-12-12 (fail-closed branch confirmed in wiring + memoized; production doc exists per S6 so this path is dormant).

### S9 — Memoized-set rejection resets (recovery)
- **Confirms:** review fix — a rejected first read doesn't poison the whole invocation; next pick retries.
- **Steps:** code inspection: `enabledSet` promise `.catch` resets `enabledSet = null` before rethrow.
- **Expected:** rejection → `enabledSet` back to `null`.
- **Result:** ☑ PASS — 2026-12-12.

## Manual UI/UX refinement pass

- **Result:** ☐ PASS ☐ FAIL — **Not applicable — no user-facing surface.** This task is a server-side mint gate; the only visible behavior arrives with FE-1 (#1951, Paper button rewire). A UI spot-check is queued in this task's QA issue for post-#1951 (disabled vs enabled symbol mint mix).

## Findings

- None during execution. Carried nit (not a finding task): test file ~1,115 lines (>1k bar) — noted in CODE-REVIEW for a possible future split. Pre-existing `no-empty-function` lint flag at `backfill-signal-trade.ts:571` (blame `ee6612e6`, predates this task).

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC-1 dep seam / absent = legacy | S3 |
| AC-2 stock-only mint on disabled | S1 |
| AC-3 full fan-out on enabled | S2 |
| AC-4 per-pick evaluation + dep-arg | S4 |
| AC-5 prod wiring, memoized, fail-closed | S6, S7, S8 |
| AC-6 dep-throw → per-item error | S5 |
| AC-7 request shape unchanged / no FE change | S7 (wiring pin) + diff inspection |
| Review fix — rejection reset | S9 |
| Review fix — `.toUpperCase()` dep verdict | S7 + spec coverage |
| Review fix — canonical doc-id constant | S7 |

## Regression / smoke

- `npx tsx --test ../tests/functions/paper-trading/` — 651/651 pass (all mint/cohort/resume/adopt paths unaffected).
- `npm run build` — clean.
- Nearby surfaces: `signalExpressionFill` drain specs, `eval-pass-cohort` (9 specs), resume/adopt specs — all green; gate adds a filter upstream of them only.

## Verdict

PASS — S1–S9 green; all 7 task ACs + review-round fixes evidenced; UI/UX pass not applicable (no user-facing surface in this task).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-12 | #1950 | Devin (sess-20261210-90e1) | PASS | 17/17 verify checks; 651/651 suite; prod doc 130 symbols |
