**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Issue:** #1536  
**Task:** #1855  
**Topic Parent:** #137  
**Domain:** STRAT-MANAGE-BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-06  
**Last Updated:** 2026-12-06  

# Code Review — #1855: Open-pass default seams write fixture data to prod Firestore

## Pass log

```text
First pass complete — 3 minor findings (foreign-task hunks in shared files; constructor-guard asymmetry; opt-in env name differs from spec's example); 1 formatting defect remediated inline
Second pass complete — coverage sweep: every `?? default*` → db write seam in passes/ + engine verified guarded; no new findings
Convergence: PASS — no critical/major findings; minors documented below
```

## Summary of axes

**Standards** — PASS. The change directly implements the documented rule "do not silently fallback to production defaults" (`rel-str-coding-guidelines.md`). Guard is a single 33-line shared module; callsites are uniform one-line asserts. Stubs match existing test-file conventions. No duplication, no dead code, no new external SDK calls. One formatting defect found and fixed during review (misaligned stub lines in `manage-open-pass.test.ts` ~L310, ~L377).

**Spec** — PASS. All three scope items verified: (1) guard on the three named `manage-open-pass` defaults + full sibling audit — `mark-pass`/`settlement-pass`/`held-shares-pass`/`manage-exit-scan`/`shadow-eval`/`open-pass`/`eod-orchestrator` write seams and all `position-repository` write fns, `stats-*`, `overnight-simulation-writer`, `occ-rh-instrument-map-writer`, `StOrderTicketWriter` are guarded (30 callsites); (2) stubs injected in the two named files + sibling `strat-manage-contract-list-1543.ts`; (3) prod cleanup executed and verified at runtime (doc deleted, fake stamps cleared). Out-of-scope items untouched (no v2 migration, no `verify-*` doc cleanup).

**Thermo-nuclear** — PASS. Guard-at-write-boundary is the right structure: it covers present *and future* dep seams plus direct script calls of repo fns (e.g., `markPositionSettled` in migration-562) that a dep-resolution guard would miss. Reads stay open (inventory scripts legitimate); explicit `db.set()` in scripts = intent, correctly unguarded; `rh-credential-canary`'s `.set` is explicit onSchedule wiring, not a default seam. Prod runtime coverage verified: all functions are v2 (`firebase-functions` v7, v2 scheduler/https) → `K_SERVICE` present; emulator + opt-in paths covered. No structural regression, no spaghetti growth, no file pushed past a size threshold by this diff.

## Findings by severity

### Critical
None.

### Major
None.

### Minor
1. **Foreign-task hunks in the diff** — `st-order-ticket-writer.ts` carries uncommitted #1829 work (`markUnfillable`/`unfillable` state) and `position-repository.ts` carries uncommitted #1718 work (`listAllPositions` signal-trade expansion). Not part of #1855; must be split out at commit time (stage by hunk) or committed under their own tasks first.
2. **Constructor-guard asymmetry** — `StOrderTicketWriter` asserts at construction when `deps.db` is absent, not at write time like every other seam. A read-only consumer defaulting `db` would be blocked unnecessarily — acceptable judgement call (the class is write-oriented; construction-time is earlier + simpler), noted for awareness.
3. **Opt-in env name** — spec suggested `REL_STR_LIVE=1` as an example ("e.g."); implemented as `ALLOW_PROD_WRITES=1`. Semantics match; name deviation documented here.

### Nit / observations
- Guard coverage is manual callsite placement — a *new* write fn added later won't inherit the guard automatically. No enforcement mechanism (lint/architecture rule) exists; flagged as future consideration, not blocking.
- Error message documents only the `=1` opt-in spelling while `true` also works — intentional single-spelling doc, fine.

## Test results

- `prod-write-guard.test.ts` — 6/6 green (env matrix: no-runtime throw, K_SERVICE, emulator, `=1`, `true`, invalid values)
- `tests/functions/options-strategy-engine/` — 294/294 green, **0 guard refusals** (no test attempts a default-seam prod write)
- `tests/functions/paper-trading/` full suite (`test:paper-trading`) — 600/600 green, 0 refusals
- Affected files batch (stats-increments, st-order-ticket-writer, legacy-stats, signal-settlement, auto-paper-ingest) — 107/107 green
- Verify scripts: `strat-manage-open-pass-1539` + `strat-manage-contract-list-1543` run green with no refusals
- `npx tsc --noEmit` (functions) clean; `npm run build` (esbuild) clean
- Live evidence: guard refusal messages observed blocking the previously-silent writes in the pre-stub test run

## Verdict

**PASS** — proceed to QA.
