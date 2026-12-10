**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1907  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Task:** #1909  
**Domain:** SAVANT-TRADER  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Code Review — BE: zone-window status module + worker stamping

**Verdict: PASS** — 0 critical / 0 major / 1 minor / 2 nits. Full jest suite 23,410/23,411 (1 unrelated flaky timeout on committed code — green in isolation); functions node:test 10/10; `tsc --noEmit` clean.

## Passes

```text
First pass complete — Standards clean; Spec: all 6 task ACs met; Thermo-nuclear: 1 minor (alignment helper duplication — judgement call) + 2 nits
Second pass complete — re-walked the diff for unreviewed hunks; confirmed signature/arg-order match (symbol, statuses, deps), guard placement, merge semantics, warn-only wrapper; no new findings
Convergence: PASS — two converging passes; no finding rises above minor
```

## Axes

### Standards — clean

- Dep-seam write boundary per AGENTS.md "Prod Firestore write safety (#1855)": `writeZoneWindowStatuses(symbol, statuses, deps = {})` guards `assertProdWritesAllowed` exactly when the dep seam resolves to the ambient default (`functions/src/st-cloud-function/zone-window-status.ts:70`). Tests and the verify script inject `db: null` stubs — the sanctioned pattern.
- Firestore contract: `collection(ST_SYMBOLS_ROOT).doc(symbol.toUpperCase()).set(patch, { merge: true })` — valid segments, merge-only patch so a null status never clobbers prior fields. Matches how sibling writers touch `st-symbols`.
- House conventions: small dedicated module (97 lines), no file crossed 1k lines (indicator-computation.ts now 723), doc comments match surrounding style, worker step is warn-only and doesn't disrupt the job lifecycle.

### Spec — every AC met

Task #1909 ACs, verified against the diff:

1. `latestHtfWindowStatus` in indicator-computation.ts:575 — sign-of-zoneV2 mapping (`>0 long`, `<0 short`, `0 neutral`), anchored most-recent-HTF-bar ≤ as-of date. **Met.**
2. Dedicated `zone-window-status.ts` module with compute + write. **Met.**
3. Worker step 7.5 (worker.ts:135-147) runs for every symbol regardless of fired signals; try/catch → `logger.warn('st_worker_zone_window_failed', …)`. **Met.**
4. `weeklyZoneWindow`, `monthlyZoneWindow`, `*BarDate`, `zoneWindowComputedAt` on `StSymbol`/`StSymbolProfile` + dashboard-callables mapping. **Met.**
5. Merge-write leaves absent timeframes' prior fields intact; monthly written per user directive. **Met.**
6. TEST plan coverage: sign mapping, boundary date, both-null no-op, merge patch shape, FieldValue/serverTimestamp injection, uppercase symbol, guard-throws-without-env, write seam. All in `tests/functions/zone-window-status.test.ts` (10 cases). **Met.**

No scope creep: no code outside the AC set. No requirement implemented-but-wrong — anchoring (weekly→lastDaily, monthly→lastWeekly) mirrors each indicator's LTF mapping per the IMPL doc.

### Thermo-nuclear — 1 minor + 2 nits

- **minor** — `latestHtfWindowStatus` re-implements the "most recent HTF bar ≤ LTF date" alignment that `generateHtfWindowData` performs via its sorted-date map (indicator-computation.ts:522-557 vs 575-589). Different traversal, same last-wins-on-duplicates semantic — extracting a shared aligner would trade 15 clear lines for an indirection. Judgement call; acceptable as-is, flagged for the record.
- **nit** — `latestHtfWindowStatus` early-`break`s on `p.d > asOfDate`, so it silently assumes `htfData` is date-sorted. True today (computeIndicatorInterval maps sorted bars), but the contract is implicit — a comment or a doc note naming the sorted-input assumption would pin it.
- **nit** — test file uses `db: null as unknown as FirebaseFirestore.Firestore` (test:112). Type-erased by design — it's the sanctioned seam stub — but any future fake that IS a real Firestore would bypass the guard (`!deps.db` is the only gate). Same exposure as every explicit db injection in the repo; noted, not actionable.

No spaghetti growth (worker step is a flat try/catch), no abstraction over-reach (deps object is exactly 2 fields), test quality is good — assertions are on external behavior (patch contents, guard throw, return shapes), no `setTimeout`, no no-assert tests.

## Test results

```text
functions node:test  tests/functions/zone-window-status.test.ts   10/10 PASS
functions tsc       npm run build (typecheck)                      clean
jest full suite     23,410 pass / 1 fail / 23,411 total
  fail: option-order-ticket.component.spec.ts — 5s timeout under parallel
        load (suite wall-time 127s vs 28s isolated). Re-run alone: 74/74
        PASS. Committed code, outside this task's scope — pre-existing flake.
verify script       npx tsx functions/scripts/verify/zone-window-status-1909.ts
                    PASS — seam self-test FAIL-loud, real SPY bars →
                    weekly: short (barDate 2026-12-08), monthly: long;
                    st-symbols coverage probe WARNs as designed pre-deploy
```

## Advisory for the record

The option-order-ticket flake is on committed code (`91d94146`) unrelated to this diff — it should get its own issue if it recurs, but it does not block this task.
