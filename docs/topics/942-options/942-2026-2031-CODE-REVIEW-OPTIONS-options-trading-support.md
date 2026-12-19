**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2026  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Task:** #2031  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — Task #2031: Verify script — spread live resolution (dry fixture)

## Scope

Dry-run verification script for the shipped shared orchestrator
(`shared/option-live-resolution.ts`, #2030). Replays the PRD's CDS
example set (QQQ, marketDate 2026-12-17, long-50Δ/short-40Δ calls @ DTE
30 + a put leg at the same coordinate) through `resolveOptionLegsLive`
against a recorded live-chain fixture mirroring
`signal-expression-fill.test.ts`'s `LIVE_*` payload blocks. No
credentials, no Firestore, no network, no writes.

Files reviewed:

- `functions/scripts/verify/options-spread-live-resolution-2031.ts` (new)
- `functions/scripts/verify/options-spread-live-resolution-2031.md` (new)
- `functions/scripts/verify/run-all.ts` — one added `scripts` array entry
  (other hunks in the working-tree diff are foreign sessions' WIP)
- `functions/scripts/verify/README.md` — one added table row + numbered
  entry 93 (other hunks foreign)

## Axes

### Standards — clean

Header docblock (`@topic`/`@thread`, usage, dry-only statement),
FAIL-loud `check(name, ok, detail)` + `OK/FAIL` console contract +
`=== N passed ===` summary + `process.exit(failed>0?1:0)` — identical to
siblings (`indicator-lib-2015-ibs-algo-version.ts`). Naming follows
`{domain}-{slug}-{issue}`; run-all append placement correct; README row +
numbered entry consistent. All four alias imports resolve in
`functions/tsconfig.json` paths. #1855 guardrail satisfied (zero writes).
Hand-rolled fixture stub is proportionate — importing `liveOptionFetchers`
would be wrong (`callTool`-bound) and a shared fixture-parse helper for
one consumer would be speculative generality.

### Spec — PASS, all ACs met

- AC1 (prints resolved legs, no network/Firestore) — met;
  `describe()` prints contractId/optionId/strike/exp/mark/delta per leg;
  import graph verified pure (no firebase/callTool/fetch reachable).
- AC2 (header documents dry-only) — met at `.ts:12-15`.
- AC3 (registered per convention) — met: run-all + README table + entry 93.
- Scenario fidelity — fixture verified field-for-field against
  `signal-expression-fill.test.ts` `LIVE_CHAIN`/`LIVE_INSTRUMENTS`/
  `LIVE_QUOTES` (same expirations, ids, strikes, marks, deltas); legs
  match TEST doc's stated fixtures; `2026-12-17`→`2027-01-16` = exactly
  30 DTE, matching PRD US-3's "30dte 50/40Δ CDS".

Judgment calls accepted: plural `resolveOptionLegsLive` (not the task's
literal singular) is correct-or-better — it exercises cross-leg
`excludeContractIds` dedup and per-`{type|dte}` fetch caching, the
orchestrator's raison d'être per the #2030 review. The
`options-spread-live-resolution-2031.ts` name deviates from the task's
literal `spread-live-resolution.ts` — accepted as the repo's
`{domain}-{slug}-{issue}` convention; flagged on the issue so text and
artifact reconcile.

### Thermo-nuclear — clean, scope-appropriate

Layering (fixture → fetcher stub → run → describe → checks) is linear;
~196 lines appropriate; checks assert real orchestrator behavior (leg 2's
nearest delta IS 0.41 but dedup forces 0.31 — a genuine behavioral
assertion, not tautology). `void main()` uncaught-throw → exit≠0 is
FAIL-loud and sibling-consistent. Uncovered edges (no-usable-expiration,
>4-expiry cap, quotes-missing drop) are out of scope for a single-scenario
dry verify per AGENTS.md scope discipline.

## In-gate remediation (fixed and re-verified during review)

- **"verbatim" overclaim** (flagged by all three axes): header said the
  fixture mirrors LIVE_* "verbatim" but `QUOTES` adds `bid_price`/
  `ask_price` absent from the test fixture → header wording softened to
  "same chain, instruments, quote marks/deltas — bid/ask added for shape
  realism".
- **Missing put-fetch assertion** (thermo minor): added explicit
  `calls.instruments.some(c => c.type === 'put')` check so the second
  `{type|dte}` coordinate's existence is asserted, not just inferred
  from the expirations count → now 15 checks.
- **FAIL-detail guard** (standards nit): `check()` now guards the detail
  suffix like siblings (`detail ? ' — ' + detail : ''`).

## Findings (residual — all nit, non-blocking)

| Severity | Finding |
|----------|---------|
| nit | No assertion on the `symbol` arg passed to fetchers — tautological here (SYMBOL hardcoded both sides); skipped deliberately. |
| nit | Nested leg-2/leg-1 checks are skipped if the parent check fails (count underreports) — sibling-conventional pattern; FAIL line + exit 1 still signal correctly. |
| nit | `leg()` helper hardcodes `dte: 30` — fine for the single-DTE scenario; noted for future multi-DTE cases. |
| minor (doc-only) | Filename deviates from the task's literal AC path — accepted per repo convention; noted on #2031. |

Foreign hunks in `run-all.ts`/`README.md` (indicator-lib-2017
registration, a reorder) and unrelated untracked files in `scripts/verify/`
belong to other sessions — excluded from review scope.

## Test results

- `npx tsx scripts/verify/options-spread-live-resolution-2031.ts` —
  **15/15 checks PASS** (post-remediation re-run), exit 0.
- `npx jest shared/option-live-resolution.spec.ts` — 11/11 green.
- `npm run test:sds` — 145/145 green.
- `npx tsc --noEmit -p functions/tsconfig.json` — zero errors in task
  files; pre-existing errors confined to foreign WIP/stale scripts
  (`multi-leg-spread-1890-emit-qa`, `options-*-1500/1493`,
  `src/options-analysis/records.ts` — all unmodified in this diff).
- Full jest suite not run: the diff contains no source under test
  (verify-script + docs + registry lines only); the targeted relay from
  the TEST doc plus the script's own 15 assertions are the applicable
  suite for this scope.

## Pass sequence

```text
First pass complete — Standards + Spec + Thermo-nuclear axes green; 1
  triangulated "verbatim" overclaim + 3 nits remediated in-gate;
  residual findings all nit-level.
Second pass complete — union coverage verified (script/guide/registration
  all reviewed; error path FAIL-loud confirmed; foreign hunks excluded
  and documented); no new findings.
Convergence: PASS — two passes, axes converged, nothing outside scope
  surfaced.
```

## Verdict

**PASS** — all acceptance criteria met; no critical or major findings.
Ready for `/proj qa 942 2031`.
