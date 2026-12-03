**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1815  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1088  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# UAT — #1088 BE: D-vs-2D signal-count analysis

Acceptance for the BE analysis script + shared 2D fold (the #1089
convergence seam). This is a **tooling/analysis deliverable** — there is
no UI surface; acceptance is reproducibility, output legibility, and the
numbers serving as #1089 decision input.

## Getting to the feature

- **Entry point:** repo root terminal — `npx tsx functions/scripts/two-day-signal-count-1088.ts`
- **Preconditions:** `functions/.env` creds present (same as sibling
  scripts); runs against prod `symbol-data` cache, read-only.
- **Surface:** stdout table — no persistence, no UI.

## Scenarios

**S1 — Default run reproduces the recorded result.** Run the command
above. Expect: header line `D vs 2D Trend Rider signal-count analysis`,
`Symbols: 18 | match window +7d`; per-symbol rows with D_V1/2D_V1/
D_V2/2D_V2/totals/Δ%/match/drop/new/shift columns; SKIP lines for
**DIA, SMH, TLT** with reason `no symbol-data cache`; TOTAL row
**4,430 → 2,065 (−53%)**, `Processed 15, skipped 3`.

**S2 — Sensitivity window reproduces corrected accounting.**
`BACK_DAYS=4 npx tsx functions/scripts/two-day-signal-count-1088.ts` —
header shows `match window −4/+7d`; TOTAL match accounting
**1,450 / 2,980 / 615**; counts unchanged (4,430 → 2,065).

**S3 — Symbol override.** `SYMBOLS=SPY,QQQ npx tsx …` — only those two
rows + TOTAL over the subset.

**S4 — DETAIL output tells the timing story.** `DETAIL=1 SYMBOLS=SPY
npx tsx …` — per-version blocks print counted pairs (`dDate → tDate
(+Nd)`), `DROPPED on 2D`, and `(2D only) … NEW pair artifact` lines.

**S5 — Fold contract suite.** `npx jest shared/st-two-day-bars` —
11/11 green (pairing, fold, holiday fixture, mid-series gap, trailing
odd, volume semantics ×3, empty input, barStatus provenance).

**S6 — Decision input legibility (manual judgment).** Read the TOTAL
row + the IMPL doc's "Read for the #1089 decision" section
(`261-1086-1088-IMPL-INDICATOR-LIB-indicator-lib.md`). Is the evidence
sufficient to deliberate promotion? Record yes/no/needs-more.

## Results log

| Leg | Result | Notes |
|---|---|---|
| S1 default run | ✅ PASS | Exact reproduction: TOTAL 2,358/1,124/2,072/941 → 4,430→2,065 (−53%), 1,340/3,090/725, med +1; 3 loud skips with reasons |
| S2 BACK_DAYS=4 | ✅ PASS | `−4/+7d` header; TOTAL 1,450/2,980/615; counts identical |
| S3 SYMBOLS= | ✅ PASS | SPY,QQQ only; subset TOTAL 576→250 (−57%) |
| S4 DETAIL=1 | ✅ PASS | SPY V1+V2 blocks: counted pairs `dDate → tDate (+Nd)`, DROPPED lines with direction, `(2D only) NEW pair artifact` lines |
| S5 jest fold spec | ✅ PASS | 11/11 green |
| S6 decision input | ✅ PASS | User verified the numbers suffice for the #1089 deliberation — "results look very good"; promotion GREENLIT |
