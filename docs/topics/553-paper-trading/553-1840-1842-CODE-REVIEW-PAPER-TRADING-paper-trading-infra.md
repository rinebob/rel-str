**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1840  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1842  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-05  
**Last Updated:** 2026-12-05  

## Task

SHARED-T1 — signal-expression contracts: `SIGNAL_EXPRESSION_VARIANT_LISTS` + `validateSignalExpressionLists` drift guard; `'unfillable'` terminal ticket state (union, writer transitions, `markUnfillable`, FE state mapping, BE `TERMINAL_STATES`); ticket terms `expressionLegs`/`expressionVariantId`/`signalDate` (reuses `OptionLeg`; notional reuses `dollarAmount`); specs + no-creds verify script.

## Review passes

```text
First pass complete — 3 axes run inline (sub-agent infrastructure unavailable in this session): Standards clean; Spec all ACs met; Thermo matrix traced all StTicketState consumers; 3 nits recorded; 1 real gap found in-review (data-pipeline-st-types-998 value-set pin) and fixed.
Second pass complete — file-inventory coverage check: all 20 changed/new files touched by at least one axis; error paths (transition reject, validator throws, guard errs, verify exit codes) examined; no new findings.
Convergence: PASS — no critical or major findings; remaining items are documented nits and deliberate design choices.
```

## Standards

No violations found. New code follows the conventions of its host files:

- `SIGNAL_EXPRESSION_VARIANT_LISTS` uses the registry's `as const satisfies Record<TradeSide, …>` pattern; keyed by lowercase enum values (`TradeSide.LONG` = `'long'`) — an earlier uppercase-literal draft was caught by tsc and corrected before review.
- `validateSignalExpressionLists` mirrors `validateVariantRegistry`'s errs-list shape and sits directly above it in the same file — canonical layer, correct placement.
- `markUnfillable` mirrors `markExpired`/`markFailed` (transition + field stamp, no bespoke machinery); `ALLOWED_FROM['unfillable'] = ['staged']` is the minimal honest transition set.
- Terms fields carry the same doc-comment-per-field style as `expressionTemplate`; `optionLike` extension matches the existing `(terms.legs?.length ?? 0) > 0` idiom in the mapper.
- Specs follow project conventions (jest `it.each`/`expect`; `node:test` + fakes in `tests/functions`); verify script uses the established `check()` harness, relative imports, no credentials, registered in `run-all.ts` + `README.md`.

**Fixed during review:** `scripts/verify/data-pipeline-st-types-998.ts` pinned the 7-state `ST_TICKET_STATES` set — updated to 8 states (the pin exists to force acknowledgement of enum changes; working as intended).

## Spec

All acceptance criteria met (issue #1842 body was updated to the as-built contract — `OptionLeg` reuse and `dollarAmount` notional are deliberate deviations from the original `SignalExpressionLeg`/`targetNotional` phrasing, documented in the IMPL doc):

- [x] `SIGNAL_EXPRESSION_VARIANT_LISTS` — LONG `['cds-45-40-15','lc-30-20']`, SHORT `['pds-45-40-15','lp-45-30']`; spec-pinned.
- [x] Terms `expressionLegs`/`expressionVariantId`/`signalDate` additive; `expressionTemplate` untouched; `optionLike` extended so expression tickets get the integer-qty rule.
- [x] `'unfillable'` — union + `ST_TICKET_STATES` + writer `ALLOWED_FROM` (`['staged']`, terminal) + `markUnfillable` (stamps `lastError` + `terminalAt`) + FE `STATE_TO_STATUS` → FAILED + BE `TERMINAL_STATES`.
- [x] Drift guard — ids resolve to registry variants, debit-only structures, option legs only, no duplicates, non-empty; spec exercises shipped-lists-clean plus unknown/empty/dup/credit/stock-leg negatives. Pick-grid ("off-grid") coverage is transitive: the guard requires registry resolution and `validateVariantRegistry` grid-checks every variant leg (`PICK_GRID_DTES`, delta band/step).
- [x] Specs green; verify script passes 10/10 on real code paths.

No scope creep: `markUnfillable` in the `StOrderTicketEmitter` pick-list is part of the contract surface BE consumers will call through.

## Thermo-Nuclear

Contract matrix traced across every `StTicketState` consumer:

- `STATE_TO_STATUS` (FE mapper) — exhaustive `Record`; `unfillable → FAILED` added (was a real compile break caught by `npm run start`; fixed pre-review).
- `ALLOWED_FROM` — exhaustive `Record<Exclude<StTicketState,'staged'>>`; `unfillable` entry required and present.
- `TERMINAL_STATES` — `unfillable` added so `suppressTerminalRegression` protects settled unfillable docs (was a real semantic gap; fixed pre-review).
- `POST_STAGING_STATES` — correctly excludes `unfillable` (a staged→unfillable ticket never submits; no `submittedAt` stamp).
- `expression-fill-pass` — `current.state !== 'staged'` gate correctly skips unfillable (terminal, never retried by the drain).
- `paperTradeStateSettle`/`mapLegacyTicketStatus` — legacy sources can't produce `unfillable`; `undefined` pass-through correct.
- `EXCLUDED_STATES = ['filled']` (FE service) — unfillable rows surface in the queue as FAILED; acceptable display semantics.

### Findings by severity

- **Critical:** none.
- **Major:** none.
- **Minor:** none.
- **Nit:**
  - `SIGNAL_DEBIT_STRUCTURES` is a parallel constant to registry `structure` values — a new debit structure would need a deliberate list update. Fails closed (rejects unknown structures), documented in the code comment; acceptable as a conservative default vs. adding a debit flag to `ReplayVariant`.
  - `expressionLegs: []` bypasses `optionLike` (empty recipe → equity-like qty rules). Meaningless input — staged tickets always emit non-empty legs; left as-is intentionally (`length > 0` is the semantically correct check).
  - FE requeue of an unfillable-FAILED row writes `staged` → next fill pass re-verdicts `unfillable`. Self-correcting loop, not a leak.
  - Contract permits `expressionTemplate` + `expressionLegs` coexisting on one ticket's terms. Fill-path discrimination is BE-T3's concern; documented on the field comment.

## Test results

- `shared/options-replay-templates.spec.ts` + `shared/st-order-tickets.spec.ts`: 77/77.
- `tests/functions/st-order-ticket-writer.test.ts`: 28/28 (incl. staged→unfillable stamps lastError+terminalAt; unfillable→filled rejected).
- `order-ticket-st-mapper.spec.ts`: 47/47 (incl. unfillable→FAILED + paper-terminal row).
- Full jest suite: 355 suites / 22,884 tests — green.
- `cd functions && npx tsc --noEmit`: clean. Root tsc: 15 pre-existing foreign errors, none in touched files.
- Verify script: `npx tsx scripts/verify/paper-trading-signal-expr-contracts-1842.ts` — 10/10 checks PASS.

## Verdict

**PASS** — no critical or major findings. Ship-gate proceeds to `/proj qa 553 1842`.
