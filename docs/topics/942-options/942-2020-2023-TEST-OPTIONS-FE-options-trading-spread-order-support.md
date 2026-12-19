**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2023  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# Test Plan — FE: Option spread orders

## Scope

Spread construction UX + leg-in execution — tasks F1–F6.

## E2E User Journeys

- Params → resolved legs: pick call/put, DTE 30, Δ 50/40 → leg list fills
  with concrete strikes + width readout → net-debit estimate renders.
- Template → legs: pick `cds-30-50-40` → same leg list outcome.
- Manual: set two leg rows → structure validation runs live → stage
  ticket appears in OrderTicketStore.
- Stage → leg-in (fixture-backed): submit → phase transitions visible →
  terminal `filled` | `incomplete` | `failed`.
- Reopen mid-sequence: reload app with a persisted `longFilled` ticket →
  executor resumes and fires the short leg.

## Integration Tests

- `SpreadResolutionService` + store: stub `RobinhoodMcpClientService`
  responses → `legList` populated, resolved strikes/deltas rendered.
- `LegInExecutionService` + `OrderTicketStore`: stubbed order-status
  polls → phase persists to the ticket record per transition
  (optimistic + persisted, matching store conventions).
- `order-execution.service` routing: 1-leg tickets take the existing
  path (regression); 2-leg tickets route to leg-in.
- `OrderTicketStore.loadTickets` + in-flight phases → resume registry
  receives the ticket; executor re-attaches.

## Unit Tests

- Structure validation: same-type/same-expiry/opposite-sides/both-open
  + CDS long<short strike, PDS long>short strike; every violation named.
- Net debit: `long.ask − short.bid`; ceiling breach blocks submit;
  re-check before each leg uses fresh quotes, not staged.
- Phase machine: `pending → longSubmitted → longFilled → shortSubmitted
  → filled`; `failed` on long timeout/cancel; `incomplete` on short
  retries exhausted; short never fires while long unfilled.
- Store: `applyResolved` overwrites manual edits; `editLeg` marks the
  slot manual-sourced; template/sessionVariant merge ordering.
- Eligibility gate: `option_level < 3` → spread mode disabled + reason.

## Test Seams

- Highest: store + services with stubbed MCP client + stubbed Firestore
  ticket store (full leg-in sequence without transport).
- Dialog-level spec (TestBed): mode switcher visibility, disabled state,
  leg-list rendering — thin assertions, logic lives in store specs.
- Firebase tokens in specs per AGENTS.md stub-provider convention.

## Test data / fixtures

- `cds-30-50-40` (call debit spread 30 50-40) — real MANAGE_VARIANTS id.
- Recorded RH payloads from `docs/topics/657-rh-mcp/captures/`:
  `opt-rev-spread-lim` (review), `opt-place-long-call`,
  `opt-order-long-call-filled` (poll → filled), `opt-place-naked`
  (400 body — assert executor maps it to retry → incomplete).
- Fixture account row with `option_level_3`; row without for the gate.

## Existing Test Coverage

- `order-execution.service` / wire util specs cover single-leg — must
  stay green; extend for the 2-leg routing branch.
- `order-ticket.store` specs cover hydrate/stage/status — extend for
  `legIn` persistence + in-flight filtering.

## Edge Cases

- Long fills while app closed → reopen fires short (resume path).
- Short `place` → infinite-risk 400 (covering long not yet recognized)
  → retry with backoff → `incomplete` after attempt budget.
- Both legs resolved, then symbol/account changes → resolution
  invalidated, leg list flagged stale.
- Session variant created mid-dialog → appears on next template render.
- Dialog dismissed mid `longSubmitted` → executor continues via store;
  reopening shows live phase.

## Verify relay

- `npx jest src/app/features/savant-trader --coverage=false`
- Manual smoke per FE-IMPL verify relay (submit flag-gated until the
  covered-STO live probe).
