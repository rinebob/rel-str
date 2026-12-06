**Topic:** SA IV Data  
**Topic Slug:** imp-vol  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** sa-iv-data-iv-metrics-ui  
**Issue:** #1796  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Task:** #1801  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-05  
**Last Updated:** 2026-12-05  

# CODE-REVIEW — FE-IMPL: scripts/verify/iv-metrics-ui (dry + --live) (#1801)

**Verdict: PASS** — no critical or major findings. Two findings (minor + nit) remediated in-pass and re-verified green.

Axes ran inline (sub-agent dispatch unavailable in this environment — same limitation recorded on the #1839 review). Pass protocol followed: first pass produced the findings below; second pass re-covered the whole change set against the axes' union with no new findings; converged at two passes.

## Change set (8 files — working tree shared with other sessions, attribution verified)

- `src/app/features/savant-trader/stores/iv-rank.store.ts` — exported `intersectRankRows` + `compareRows`; `displayRows` computed delegates. Pure extraction.
- `src/app/features/savant-trader/stores/iv-rank.store.spec.ts` — direct seam pin (casing, drop-both-directions).
- `src/app/features/savant-trader/pages/iv-rank/iv-rank.component.ts` — `ColumnDef`→`IvRankColumnDef` exported; `COLUMNS`→`IV_RANK_COLUMNS` exported; `cellText`→`ivRankCellText`, `onRowClick` args→`ivRankRowDeepLink` module seams; component delegates. Pure extraction.
- `src/app/features/savant-trader/pages/iv-rank/iv-rank.component.spec.ts` — pin for the three seams.
- `scripts/verify/iv-metrics-ui.ts` (new, ~400 lines) — dry leg 39 checks + `--live` leg 11 checks.
- `scripts/verify/iv-metrics-ui.md` (new) — usage guide.
- `scripts/verify/run-all.ts` — dry-leg registration entry.
- `scripts/verify/README.md` — index row.

## Standards

Conventions followed: `check()`/`--live`/`process.exit` skeleton matches the sibling `iv-metrics-1737.ts`; dynamic `import()` of Angular-dependent seams gated behind `import '@angular/compiler'` (JIT — documented in header + guide); `run-all.ts` entry carries the same dry-only comment + `needsAccount:false` shape; README row matches table format; spec additions use `expect`/`jest.fn` conventions, no jasmine APIs, test external seam behavior not internals. Extraction diffs verified hunk-by-hunk — behavior-identical (uppercase map lookup, member iteration order, `{...row, symbol: sym}` canonical casing).

Findings:

- **minor** — `iv-metrics-ui.ts` check-1 loop: `c.field === \`ivRank${w}\` as never` (3 sites) — type-erasure where the template literal is already a subset of `IvRankTableSortField`. **Remediated** — casts dropped, compiles clean under tsx.
- **nit** — check 12's name promised `year`/`quarter` assertions the body never performed. **Remediated** — `r.year`/`r.quarter` number asserts added.
- **ambient (not a finding)** — `run-all.ts`'s blob was stored CRLF (anomaly under `core.autocrlf=true`), so `git diff --check` flags any addition with `cr-at-eol`. At commit, autocrlf normalized the blob to LF — the landed diff reads as a one-time full-file whitespace rewrite plus the 7-line semantic insert.

No smell-baseline hits: the verify script re-derives expectations independently of the component's `flatMap` generator — that "duplication" is the point of a verify script (checking the artifact, not reusing the generator).

## Spec

Task #1801 acceptance criteria — all met:

- [x] **Dry leg passes with zero network calls** — 39/39 offline, ran standalone and inside the `run-all` sweep. All asserts go through the REAL exported seams (`intersectRankRows`, `compareRows`, `IV_RANK_COLUMNS`, `ivRankCellText`, `ivRankRowDeepLink`, `earningsMarkerInputs`, `resolveEarningsMarkers`, `iv30Points`) — no re-implemented logic in the script.
- [x] **`--live` exercises all three data seams and asserts shapes** — `callPartnerIvRank` (130 rows, field-shape assert), `st-symbol-lists` PRIMARY∪SECONDARY (296 members → 77 display rows via the real intersect), `callPartnerIvMetrics` QQQ (63 rows → `iv30Points`), `get_earnings_results` via the local RH executor (AAPL 8 rows; QQQ pinned as the documented zero-earnings empty-success contract — a shape check on an ETF would never produce rows, so the spec's "shape check" is satisfied by AAPL + the QQQ contract pin).
- [x] **Registered in run-all + README row** — verified in the sweep output (`--- iv-metrics-ui FE seams ... 39 checks, 0 failures`).

Scope creep: none — the exports are the minimum seam surface the script needs.

## Thermo-nuclear

- Extraction fidelity: `displayRows` → `intersectRankRows(state.rows(), state.listMembers())` is semantics-identical; `sortedRows` composition unchanged; `onRowClick` emits identical params through `ivRankRowDeepLink`. Confirmed against the full surrounding file, not just the diff.
- No file crosses 1k lines; no spaghetti growth (sequential `check()` calls are the directory's established shape); no dead exports; `sortedRows`/`displayRows` chain intact.
- Boundary cleanliness: live-response narrowing uses honest structural casts (`as {rows?: IvRankRow[]}`, `Record<string, unknown>`) matching the sibling script — no `as any`.
- 401/403 → "upstream allowlist gap" and executor-unreachable error paths are explicit and leg-scoped.

## Test results

- Full jest suite: **22,785/22,785 tests pass**; 353/355 suites green.
- 2 suites fail to compile — `shared/options-replay-templates.spec.ts` + `shared/st-order-tickets.spec.ts`: **foreign-session WIP** (spec-only uncommitted changes, +49/+42 lines, referencing exports their source modules don't yet have — mid-TDD red state). #1801 touches nothing under `shared/`; failures predate and are independent of this change.
- Touched suites: `iv-rank.store.spec.ts` + `iv-rank.component.spec.ts` — 25/25.
- `tsc --noEmit` clean on all touched files; verify script dry 39/39 + `--live` 50/50.

## Verdict

**PASS.** All acceptance criteria met; both findings remediated and re-verified. Task advances to `7_QA`.
