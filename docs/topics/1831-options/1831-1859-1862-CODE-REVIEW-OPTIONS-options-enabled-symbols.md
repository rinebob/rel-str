**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1859  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1862  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# CODE-REVIEW: #1862 — BE: StSymbol optionsEnabled/optionsEnabledSyncedAt + StSymbolPatch delete semantics

Verdict: **PASS** (2 passes, 0 critical / 0 major / 1 minor / 2 nits)

Note: review axes ran in-context — the `run_subagent` provider was unavailable; the Standards, Spec, and Thermo-nuclear axes were executed serially by the reviewer with the same prompts and checklists.

## Scope reviewed

| File | Change |
|---|---|
| `functions/src/common/st-collections.ts` | `StSymbol.optionsEnabled?: true` + `optionsEnabledSyncedAt?: string`; `StSymbolPatch.optionsEnabled?: true \| FieldValue` (Omit widened to exclude `optionsEnabled` from the Partial) |
| `tests/functions/options-enabled-symbols-1862.test.ts` | NEW — 5 node:test cases: field presence, absent-by-default, patch stamping, `FieldValue.delete()` admitted, `false` rejected via `@ts-expect-error` |
| `functions/scripts/verify/options-enabled-symbol-fields-1862.ts` | NEW — 6 no-credential checks pinning `FieldValue.delete()` on the installed firebase-admin + clear/flag patch shapes |
| `functions/scripts/verify/options-enabled-symbol-fields-1862.md` | NEW — verify guide |
| `functions/scripts/verify/README.md` | index row + run-order entry 75 |
| `functions/scripts/verify/run-all.ts` | registry entry |

## Pass sequence

- **First pass** — all three axes over the full diff: 0 critical, 0 major, 1 minor (foreign #1821 hunks interleaved in the verify README + run-all), 2 nits.
- **Second pass** — coverage sweep over the same diff: confirmed every hunk was under an axis; no unexamined error paths (type contract has no runtime error surface); `@ts-expect-error` pinned by `typecheck:tests` (tsc) — tsx strips types, the gap is documented in the spec header; `git diff --check` clean; no new findings.

## Standards

No hard violations.

- `tests/functions/` convention: `node:test` + `assert/strict`, `@topic` header, `satisfies` fixtures — matches sibling specs (`symbol-added-gate.test.ts` et al.). ✅
- Verify-script convention: `check()` + `OK/FAIL` output + `process.exit` + usage/header doc — matches sibling scripts under `functions/scripts/verify/`; README index row, run-order entry, and `run-all.ts` string-array registration all follow the established format. ✅
- rel-str-coding-guidelines: `st-collections.ts` is 251 lines (<300); fields live once in the canonical barrel (no FE/BE mirroring — `StSymbol` is BE-only); no `any`, no dead code, no duplication, explicit types. ✅
- Contract baseline: `FieldValue.delete()` pinned against the **installed** firebase-admin at runtime by the verify script (`typeof === 'function'`, `instanceof FieldValue`); tests import the real SDK via `firebase-admin-init` — no mock accepting anything. ✅
- Precedent: `promotion.rejectReason` delete-sentinel pattern followed exactly. ✅
- Smell scan (Fowler baseline): `Omit<Partial<StSymbol>, 'promotion' | 'optionsEnabled'>` grows the Omit-list per sentinel field — mild, but it is the established precedent and scales for ~2 sentinel fields. Judgement call, no action.

## Spec

Every AC from #1862's body accounted for:

- [x] `StSymbol` gains `optionsEnabled` — **deviation, acknowledged**: spec wrote `?: boolean`, implemented `?: true`. Strictly stronger — the AC's own rationale ("present only when `true`") is now compile-enforced; `true` is a `boolean` subtype so all readers (`=== true`, `?? false`, `boolean`-typed destinations) are unaffected. No writer exists yet.
- [x] `StSymbol` gains `optionsEnabledSyncedAt?: string` — met.
- [x] `StSymbolPatch` admits `FieldValue` delete for `optionsEnabled` — met via `?: true | FieldValue` (tightened from `boolean | FieldValue` for the same reason: `boolean` would admit `false`).
- [x] `cd functions && npm run build` — clean.

Scope check: verify script + guide + registration are repo verify-relay convention — in scope. `computeWritePlan` unit coverage and the firestore.rules allow-list spec belong to #1865/#1863 — correctly absent.

## Thermo-nuclear

Architecturally sound — no structural regressions, no missed code-judo move.

- Flat denormalized fields are consistent with sibling denormalized signal-gate fields on the same doc and keep the merge-delete shape identical to the `promotion.rejectReason` precedent. A nested `options: {enabled, syncedAt}` sub-map was considered and rejected — it would diverge from both patterns for zero gain.
- `Partial<StSymbol>` admits `optionsEnabledSyncedAt: undefined`; `ignoreUndefinedProperties: true` (`firebase-admin-init.ts:25`) makes that a write-time no-op, not an accidental clear. Safe.
- `StSymbolPatch` consumers (`symbol-data-symbol-added.ts`, `tracked-symbols.callables.ts`) never assign `optionsEnabled` — the Omit/intersection change is source-compatible.
- Test quality: real typed fixtures, no `as any`/type-erasure; `@ts-expect-error` correctly placed on single-line literals; header documents that `npm run typecheck:tests` (tsc) is the enforcement gate since tsx strips types — honest coverage, no theatre.
- Dr. Reed lens: denormalized boolean-flag-on-hot-doc is the right shape for the read model (FE list filter reads `optionsEnabled === true`); absent-vs-false semantics are unambiguous and type-enforced.

## Findings

### Minor

- **Foreign #1821 hunks interleaved** — `functions/scripts/verify/README.md` and `run-all.ts` also contain the fold-conformance session's uncommitted registration (rows immediately above mine). Not a code defect, but ship-time staging must split hunks (`git add -p`) or land after the #1821 session — otherwise their entries ride along in the #1862 commit.

### Nits

- `functions/scripts/verify/options-enabled-symbol-fields-1862.ts:50` — the ISO check reads as a double negative (`Number.isNaN(Date.parse(...)), false`). Cosmetic; left as-is.
- Deviation noted under Spec (`?: true` vs plan's `?: boolean`) — intentional and documented in the field comment; recorded here so the AC text and code don't appear mismatched to future readers.

## Test results

- `npx jest --coverage=false` — **355 suites / 22,991 tests, all green** (103s).
- `npx tsx --test tests/functions/options-enabled-symbols-1862.test.ts` — **5/5 pass**.
- `npm run typecheck:tests` — clean on the new spec (pre-existing errors in other sessions' files only).
- `cd functions && npm run build` — clean.
- `npx tsx scripts/verify/options-enabled-symbol-fields-1862.ts` — **6/6 OK, exit 0**.

## Verdict

**PASS** — no critical or major findings. Minor is a staging-coordination note for ship time; nits are cosmetic.
