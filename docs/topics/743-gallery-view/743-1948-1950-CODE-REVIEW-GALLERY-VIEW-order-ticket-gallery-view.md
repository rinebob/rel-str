**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1948  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Task:** #1950  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# Code Review — BE: Options-enabled gate in signal-cohort mint (#1950)

Gate-mode review, three axes (Standards / Spec / Thermo-nuclear) run in
parallel over the task diff, plus a maintainer convergence pass.

## Summary of axes

- **Standards** — the gate follows the repo's dep-seam + prod-deps-wiring
  pattern. Two actionable findings (minor): a literal
  `'optionsEnabledSymbols'` where a canonical constant already exists, and
  a dead `node:assert/strict` import in the verify script.
- **Spec** — all US-3 acceptance criteria from the PRD/IMPL/TEST docs met:
  stock-only mint on disabled symbols, parity when enabled, request shape
  unchanged, no FE-visible change. Memoized enabled-set read deferred per
  plan hedge is satisfied (per-invocation memoization implemented and
  pinned). One spec divergence: dep-throw resolves to per-item `error`
  rather than "fail-open" — deliberate pick (a transient config read must
  not mint a wrong-shaped cohort), now pinned by spec.
- **Thermo-nuclear** — two real findings (both fixed): the dep verdict
  compared the pick's symbol without normalizing case (upstream
  normalization was implicit — now explicit via `.toUpperCase()` in the
  dep), and the memoized `enabledSet` cached *rejected* promises so one
  transient blip would error every pick for the rest of the invocation
  (fixed: reset `enabledSet = null` on rejection). Also flagged: dep-arg
  contract (dep receives `item.symbol`, not the signal doc's symbol) now
  pinned in the spec; a resume-path group/member-skew comment corrected
  to not overclaim a heal path that doesn't exist.

## Findings by severity

- **Critical:** none.
- **Major:** none.
- **Minor (all resolved this pass):**
  - Literal `'optionsEnabledSymbols'` → `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC`
    (`shared/st-collections.ts`) in prod wiring + verify-script static pin.
  - Memoized `enabledSet` rejection poisoning → reset to `null` on
    rejection so a transient blip fails only the picks already in flight.
  - Dep verdict now `.toUpperCase()`s the symbol defensively.
- **Nits (accepted / noted):**
  - `as unknown as` casts in the prod-deps read — acceptable per existing
    callable-wiring conventions.
  - Test file now ~1,115 lines (>1k bar) — noted; possible split later.
  - `no-empty-function` lint flag at `backfill-signal-trade.ts:571`
    (`.catch(() => {})` on best-effort `markFailed`) — pre-existing code
    (blame `ee6612e6`, 2026-11-17), outside this diff. Left alone.
  - A deliberately-swallowed `markFailed` failure is intentional design,
    not a gap.

## Test results

- `backfill-signal-trade.test.ts`: 48/48 pass, incl. 4 new gate specs —
  stock-only emit shape, enabled-parity, SHORT mirror, dep-throw →
  per-item `error`. Dep-arg contract pinned (`enabledChecks == [SYM]`).
- Full `tests/functions/paper-trading/` suite: **651/651 pass**.
- `npm run build` (functions): clean.
- Verify script `functions/scripts/verify/paper-trading-1950-options-gate.ts`:
  **17/17 checks**, incl. live prod audit — `st-config/optionsEnabledSymbols`
  exists with 130 enabled symbols (uppercase, deduped).

## Verdict

**PASS** — no critical or major findings; every actionable finding from
the three axes resolved and re-verified (specs, build, verify script, lint).
