**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1917  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1920  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Code Review — BE: universe resolution + attr join + dedupe (#1920)

## Scope

`functions/scripts/analysis/signal-histogram-universe.ts` (new, 122L) —
`resolveUniverse` / `joinSymbolAttrs` / `dedupeSignals` over a narrow
structural `HistogramDb` seam. `signal-histogram-universe.spec.ts` (new,
130L), `verify/backtest-signal-histogram-1920-universe.ts` + `.md` guide,
jest mapper +2 (`@st/histogram-*`), README/run-all registrations, IMPL/TEST
verify-relay cwd fix, and an unused-import cleanup in the shipped 1919
verify script.

## Standards

Clean: small files, single-purpose split, typed literal fixtures (no
`as any`/`as never`), real assertions, prior-art conventions followed
(verify-script legs + ok/fail pattern, `@st/` mapper enumeration, per-task
guide + index + run-order rows). The structural `HistogramDb` interface is
the right way to inject a stub — the real admin `Firestore` satisfies it
with zero casts.

Nits (suppressed, scope):
- `listSymbols` matches `endsWith('_PRIMARY')` — a hypothetical
  `{uid}_PRE_PRIMARY` id would also match. Probe enumerated the collection;
  only PRIMARY/SECONDARY keys exist.
- `symbolsOf` casts `data().symbols` to `string[]` without an element
  check — prod shape verified by tmp-probes during blueprint.

## Spec

Every TEST-BE unit/integration item for this task is covered:

| TEST-BE case | Coverage |
|---|---|
| resolveUniverse union + `lists[]` tags + counts | spec ×3 + live leg 1 (215/81/130→349) |
| absent source → empty contribution | spec (options-only stub) |
| joinSymbolAttrs missing-field + missing-doc UNCLASSIFIED | spec + live leg 2 (planted `ZZZ_NOT_A_SYMBOL_1920`) |
| lists[] carried through join | spec + live leg 2 |
| dedupeSignals same-key collapse, cross-date/dir kept | spec ×2 + live leg 3 |

Deferred (correct scope): artifact assembly (row sort, generatedAt,
attr-table keying) is generator task #1921's surface; pipeline-loop E2E is
#1921's slice run.

## Thermo-nuclear

Module is minimal for its output — Map<symbol,tags> + Record<sym,attrs>
mirror the artifact contract 1:1; dedupe is the canonical seen-set filter.
No speculative abstraction, no dead branches. `LIST_TAGS` is the single
ordered source of tag vocabulary reused by the verify script.

## Deviation recorded

AC #4's literal command `cd functions && npx jest scripts/analysis/…`
cannot work — `functions/` has no jest config; babel-jest fails on
`import type`. The working invocation is
`npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts`
from repo root (root `jest.config.js` — which also gained the two
`@st/histogram-*` mapper lines this task requires). IMPL-BE and TEST-BE
verify-relay sections corrected.

## Test results

- `signal-histogram-universe.spec.ts`: 6/6 green (stub db).
- Full suite: 359 suites / 23,625 tests / 0 failures.
- Live verify `backtest-signal-histogram-1920-universe.ts`: ALL CHECKS
  PASSED (ADC, read-only). Union = 349 symbols (215 P / 81 S / 130 OE).

## Passes

```text
First pass complete — Standards: 2 nits suppressed by scope; Spec: all
TEST cases + ACs met except AC4's literal cwd (deviation documented);
Thermo-nuclear: no structural findings
Second pass complete — coverage sweep over the same diff: jest.config,
README/run-all hunks, doc relays, 1919 unused-import fix reviewed; every
error path exercised (absent docs → empty/UNCLASSIFIED); no new findings
Convergence: PASS — axes union covers the whole change
```

## Verdict

**PASS** — zero critical/major findings; two nits suppressed by scope;
one documented AC-text deviation.
