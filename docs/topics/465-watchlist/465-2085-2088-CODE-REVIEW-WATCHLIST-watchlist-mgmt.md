**Topic:** Watchlist management  
**Topic Slug:** watchlist  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2085  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Task:** #2088  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# Code review — #2088 BE-IMPL: seed-etf-list.ts (ETF list maintainer script)

## Verdict

**PASS** — two passes, axes converged; 2 nits + 1 advisory, 0 critical/major.

## Scope / changeset

| File | Change |
|---|---|
| `functions/scripts/seed-etf-list.ts` | New — `ETF_SEED` (98 entries `{symbol, group, tags}`), `ETF_GROUP_TAGS` vocabulary, `validateSeed`, `buildDocData`, `resolveUserId`, `parseArgs`, `main()` with `--dry-run`/`--apply`/`--uid` |
| `tests/functions/etf-list-seed.test.ts` | New — 15 specs across 4 suites (node:test + assert/strict, functions-side convention) |
| `functions/scripts/verify/watchlist-etf-seed-2088.ts` | New — 4-leg verify: seam self-test, live uid discovery, live read-back parity, `--apply` real write + idempotent rewrite |
| `functions/scripts/verify/watchlist-etf-seed-2088.md` | New — verify run log: all 4 legs PASS, incl. live write + rewrite |
| `functions/package.json` | `+` `test:etf-list` script |
| `functions/scripts/verify/run-all.ts` | `+` registration (plus incidental one-slot reorder of `multi-leg-spread-1890-emit-qa.ts`) |
| `functions/scripts/verify/README.md` | `+` table row + numbered item 94 |

Foreign-worktree diff confirmed excluded: `functions/scripts/seed-options-strategy-instances.ts` (`INSTANCES_COLLECTION` migration — another session's options work; never stage).

## Pass 1 — three axes

### Standards

- **Script conventions** — header docblock documents purpose, usage, uid discovery, and the PROD-WRITE-SAFETY carve-out rationale (direct `set()` = explicit intent, hence the `--apply` gate). Matches sibling seed/verify scripts.
- **Seam discipline** — pure exports (`validateSeed`, `buildDocData`, `resolveUserId`) separated from `main()`; Firebase init inside `main()` behind an `isMain` argv gate so specs import side-effect-free. Exactly the pattern that keeps BE scripts testable.
- **Prod-write safety (AGENTS.md #1855)** — write path requires explicit `--apply`; `--dry-run` and `resolveUserId` are read-only (reads unguarded by design). No dep-seam default can reach a writer — no `assertProdWritesAllowed` needed at this boundary; the carve-out is documented in the header.
- **Spec convention** — `node:test` + `assert/strict` under `tests/functions/`, wired via `tsx --test` npm script — consistent with the other `test:*` entries in `functions/package.json`.
- **Nit (accepted)** — verify leg 4 duplicates the merge-write block (~6 lines: conditional `createdAt` + `updatedAt` + `{merge:true}`) rather than importing it from the seed script. Defensible: verify intentionally re-walks the real write path as an independent check; an exported `writeDoc` would couple the checker to the thing it's checking.
- **Nit (cosmetic)** — the `run-all.ts` diff reordered `multi-leg-spread-1890-emit-qa.ts` below `backtest-signal-histogram-1921-generate.ts` alongside the registration insert. Harmless; noted for hunk-level staging at ship.

### Spec (IMPL-BE §Maintainer script + TEST-BE §Seed)

- `ETF_SEED` — 98 curated plain-ETF entries, `{symbol, group, tags}` — ✓ (`validateSeed` clean; live doc `symbols.length === 98`).
- `validateSeed` — empty-seed, unknown-group, no-specific-tag, duplicate/blank guards — ✓ 5 specs.
- `resolveUserId` — `--uid` wins (never touches Firestore), discovery via `userId != ''` on `st-symbol-lists`, throws with actionable message when neither exists — ✓ 3 specs.
- Merge write — `order:6`, `role:'nonexclusive'`, `excludeFromActions:true`, `meta[sym].tags = [group, ...specific]`, `createdAt` on create-only, `updatedAt` always — ✓ asserted in leg 1 + live read-back.
- CLI — `--dry-run` prints shape/no write; `--apply` writes + read-back report — ✓ both run live this session.
- Deliverables — prod doc seeded (`{uid}_ETFS`, 98 symbols, parity-verified), verify artifacts registered in `run-all.ts` + `README.md`, npm script present — ✓ all confirmed.

### Thermo-nuclear

- Deep, honest module: data (`ETF_SEED`) / validation / doc-shape / uid-resolution / CLI in ~340 lines with no premature abstraction; the doc-shape contract (`EtfListDocData`) is the single source of truth the FE def mirrors.
- `validateSeed` returns `problems[]` instead of throwing — caller formats; used identically by main() and the verify seam leg.
- `buildDocData` dedupes silently behind `validateSeed`'s loud duplicate flag — belt-and-suspenders at the write boundary, consistent with scope.
- `resolveUserId` throws rather than guesses when discovery fails — fails closed on the ambiguous path.
- **Advisory (not blocking)** — uid discovery `.where('userId','!=','').limit(1)` returns an arbitrary doc if multiple uids ever coexist; the header documents the single-uid assumption and `--uid` is the escape hatch.

## Pass 2 — convergence sweep

- Coverage: all 7 changed files walked under every applicable axis; untracked-vs-modified boundary re-verified (foreign `seed-options-strategy-instances.ts` excluded).
- No spec asserts an old shape (all files new); no caller exists yet for `meta` (reserved, documented).
- No new findings; nits restated above stand as accepted.

**Convergence: PASS.**

## Evidence

- `npx tsx --test tests/functions/etf-list-seed.test.ts` — 15/15 pass.
- Full jest suite — **374 suites / 25,281 tests**, 0 failures.
- Verify script — legs 1–4 PASS (leg 4 with `--apply`: live write + idempotent rewrite, `createdAt` preserved); run log in `watchlist-etf-seed-2088.md`.
- Live state — `st-symbol-lists/{uid}_ETFS` carries 98 symbols + full meta map; FE catalog reads it via the `toDef` passthrough shipped in #2086.
