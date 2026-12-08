**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1859  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1863  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# CODE-REVIEW: #1863 — BE: firestore.rules st-config allow-list += optionsEnabledSymbols

Verdict: **PASS** (2 passes, 0 critical / 0 major / 0 minor / 2 nits)

Note: review axes ran in-context — the `run_subagent` provider was unavailable; the Standards, Spec, and Thermo-nuclear axes were executed serially by the reviewer with the same prompts and checklists.

## Scope reviewed

| File | Change |
|---|---|
| `firestore.rules` | `docId in ['status', 'autoPaper', 'optionsEnabledSymbols']` in the `match /st-config/{docId}` read rule + block comment updated to list all three backend-written singletons |
| `tests/functions/firestore-rules-indexes-1012.test.ts` | allow-list literal pin updated to the three-entry list |
| `functions/scripts/verify/options-enabled-symbols-rules-1863.ts` | NEW — 7 rules-text checks (block exists, `allow read` clause, allow-list membership, `status`/`autoPaper` retained, `rhCredentialCanary` excluded, per-user fallthrough preserved) |
| `functions/scripts/verify/options-enabled-symbols-rules-1863.md` | NEW — verify guide incl. `firebase deploy --only firestore:rules` deploy note |
| `functions/scripts/verify/README.md` | index row + run-order entry 76 |
| `functions/scripts/verify/run-all.ts` | registry entry |

## Pass sequence

- **First pass** — all three axes over the full diff: 0 critical, 0 major, 0 minor, 2 nits.
- **Second pass** — coverage sweep: rules diff = 7 added lines, spec = 1 line, all attributable to this task; verify script re-run 7/7; `git diff --check` clean; no unexamined error paths (declaration-only change, script exits 1 on failure); foreign #1821 adjacency in the two registry files re-confirmed as ship-time staging note. No new findings.

## Standards

No hard violations.

- The `docId in [...]` singleton allow-list is the established pattern for backend-written `st-config` docs with no `userId` — `status`/`autoPaper` precedent; the block comment was updated in lockstep (it enumerates the singletons). ✅
- Spec literal pin updated to the new list — the two-tier coverage (spec regex + verify-script structural checks) matches the `test:st-rules-indexes` + verify-script convention. ✅
- Verify script matches sibling conventions: `OK/FAIL` output, exit code, usage header, no-env design; 61 lines. ✅
- `docId in [...]` is valid rules syntax (path variable string, list-membership `in`) — proven by the existing two-entry list. ✅
- Fowler smell scan: none; no duplication beyond the intentional spec/script two-tier coverage; no `any`, no dead code.

## Spec

Every AC from #1863's body accounted for:

- [x] `match /st-config/{docId}` read rule lists `'optionsEnabledSymbols'` alongside `'status'` and `'autoPaper'` — `firestore.rules:319`, verbatim IMPL §3.
- [x] Rules spec updated — `firestore-rules-indexes-1012.test.ts:158` asserts `['status', 'autoPaper', 'optionsEnabledSymbols']`; 15/15 pass.
- [x] Rules deploy noted for ship — verify guide's deploy note + post-deploy check (any authed read of the singleton succeeds; denied pre-deploy).

Scope check: no write-rule changes (correct — client writes stay denied; Admin SDK bypasses rules); no scope creep.

## Thermo-nuclear

Architecturally sound — minimal-diff change with no better reframing available.

- Adding a third singleton to the existing list is the smallest correct move; the `userId`-admission alternative is inapplicable (the doc shape `{symbols, updatedAt, source}` carries no `userId`).
- Security lens (Dr. Reed): authed-read on `{symbols: string[], updatedAt, source}` matches `status`/`autoPaper` precedent — no per-user or secret data in the doc.
- The `rhCredentialCanary` exclusion pin is good defensive design — it documents that the canary deliberately rides the per-owner `userId` admission mode, preventing a future "consistency" edit from conflating the two modes.
- The rules regex (`…\n    \}` terminator) mirrors the spec's anchor — if block formatting drifts, both fail loudly rather than silently passing.

## Findings

### Nits

- `options-enabled-symbols-rules-1863.ts:28` — `check()` uses `===` where #1862's sibling script uses `JSON.stringify` — cosmetic inconsistency between sibling helpers; left as-is.
- `firestore.rules` — the `resource == null` read escape (allows reading nonexistent docs) is pre-existing and unchanged; noted for completeness only.

### Ship-time note (not a code finding)

- `functions/scripts/verify/README.md` + `run-all.ts` still carry the uncommitted foreign **#1821** (indicator-lib fold-conformance) entries adjacent to this task's rows — stage hunks only at ship.

## Test results

- `npx jest --coverage=false` — **355 suites / 23,011 tests, all green** (102s).
- `npx tsx --test tests/functions/firestore-rules-indexes-1012.test.ts` — **15/15 pass**.
- `cd functions && npx tsx scripts/verify/options-enabled-symbols-rules-1863.ts` — **7/7 OK, exit 0**.

## Verdict

**PASS** — no critical, major, or minor findings; 2 cosmetic nits.
