**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1858  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1861  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-07  

# Code Review — SHARED: optionsEnabledSymbols doc-id + StOptionsEnabledSymbolsDoc (#1861)

## Review pass sequence

```text
First pass complete — Standards: no violations (canonical contract in @st/collections, explicit re-export, files under size targets, verify script matches sibling pattern); Spec: all 5 acceptance criteria met, IMPL modules + TEST items satisfied, shape matches PRD; Thermo-nuclear: right-sized doc model, no structural debt — 2 nits
Second pass complete — union coverage over all 7 changed files; verify guide's non-coverage section correctly scopes prod readability to BE/FE tasks; no new findings
Convergence: PASS — contract-only change, both passes clean, findings exhausted at 2 nits
```

## Axes

### Standards

No violations of `rel-str-coding-guidelines` or `AGENTS.md`:

- Canonical contract lives once in `@st/collections` (`shared/st-collections.ts`) — guideline §2. The functions barrel re-exports via explicit `export {}` / `export type {}` lists (no `export *`, isolatedModules-safe).
- Constant placement and comment style match the sibling `st-config` doc ids (`ST_CONFIG_STATUS_DOC`, `ST_CONFIG_RH_CREDENTIAL_CANARY_DOC`, `SIGNAL_REVIEW_CONFIG_DOC`); doc id is camelCase single-segment like `signalReview`/`autoPaper`.
- File sizes fine: `shared/st-collections.ts` is exactly at the 300-line target boundary after the addition; spec file 305 lines.
- Verify script follows the sibling pattern (usage header, `check()` helper, `OK`/`FAIL` lines, exit 0/1); registered in `scripts/verify/README.md` and `run-all.ts` with `needsAccount: false` matching "no credentials".
- Contract baseline: root `tsconfig.json` maps `@st/collections` → `./shared/st-collections.ts`, so the alias and the barrel resolve to one definition; the barrel's only firebase import is `import type` (erased) — the verify script's runtime import is side-effect-free, proven by the green run.

### Spec

All five acceptance criteria met:

1. `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC = 'optionsEnabledSymbols'` exported beside the other st-config doc ids — met (`shared/st-collections.ts:79`).
2. `StOptionsEnabledSymbolsDoc` `{symbols: string[], updatedAt: string, source: 'manual' | 'sa-reconcile'}` exported from the same file — met, shape exact.
3. Both names in the explicit `@st/collections` re-export list — met (value in `export {}`, type in `export type {}`).
4. Spec asserts `stConfigDocPath(...)` → `'st-config/optionsEnabledSymbols'` and the literal — met (`shared/st-collections.spec.ts`, new describe).
5. `cd functions && npm run build` passes — met (esbuild clean during implement).

IMPL modules and TEST plan items all satisfied (literal guard, path compose + even-segment parity, `satisfies` fixture, compile-check integration; E2E correctly absent for a types/constants area). The PRD's singleton contract `{symbols, updatedAt, source}` matches the code exactly.

Scope note (accounted for, not creep): `scripts/verify/options-enabled-symbols-1861.{ts,md}` + registry entries were not in the IMPL "Files" list, but they follow the standing per-task `scripts/verify/*-{task#}` convention (≈50 siblings; `proj-implement` requires a verification surface).

### Thermo-nuclear (Dr. Reed)

- `st-config/optionsEnabledSymbols` singleton `{symbols: string[]}` is the right read model for a dropdown consumed by every FE surface — one-doc read, bounded universe, nowhere near doc limits. Per-symbol flag on `st-symbols/{SYM}` remains a BE task, consistent with the PRD.
- `source: 'manual' | 'sa-reconcile'` literal union is the right provenance field — two writers, closed set; an open string would invite typos.
- `updatedAt: string` (ISO) matches sibling doc conventions.
- No casts, no `any`, no optionality sloppiness; tests assert the persisted contract (literal + path parity) — external behavior, no type-erased fixtures.
- `git diff --check` clean.

## Findings

- Critical: none
- Major: none
- Minor: none
- Nit:
  1. `shared/st-collections.spec.ts` — test 3's runtime `expect`s assert against a self-constructed literal; the `satisfies` is doing the real (compile-time) work. Harmless decoration.
  2. IMPL "Files" section did not list the `scripts/verify/*-1861.*` artifacts — doc drift only; covered by the standing per-task verify convention.

## Test results

- `npx jest --coverage=false` — 355/355 suites, 22,951/22,951 tests pass (includes the new describe block).
- `cd functions && npm run build` — clean.
- `npx tsx scripts/verify/options-enabled-symbols-1861.ts` — 9/9 checks OK.

## Verdict

**PASS** — no critical or major findings. Task advances to `7_QA`; a QA issue is created for functional acceptance.
