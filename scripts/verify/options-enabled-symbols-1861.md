# Verification Guide — st-config optionsEnabledSymbols Contract (#1861)

Task [#1861](https://github.com/rinebob/rel-str/issues/1861) — SHARED
contract: `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` doc id +
`StOptionsEnabledSymbolsDoc` shape in `shared/st-collections.ts` (consumed
as `@st/collections` by both BE and FE, re-exported through the functions
barrel at `functions/src/common/st-collections.ts`).

## Scripts

| Script | Stage | Purpose |
|---|---|---|
| `options-enabled-symbols-1861.ts` | contract | Asserts the doc-id literal, single-segment invariant, `stConfigDocPath` composition + even-segment parity, the doc shape via a `satisfies`-style fixture, and that the functions barrel re-export resolves the same names to the same values |

### Usage

```bash
npx tsx scripts/verify/options-enabled-symbols-1861.ts
```

No arguments, no environment variables, no Firestore access — the module is
a doc-id constant, a path helper, and a type.

**Pass:** every check prints `OK` and the script ends with
`All checks passed.` (exit 0).

**Fail:** the offending line prints `FAIL` with expected vs actual; the
script ends with `N check(s) failed.` (exit 1).

## Setup / teardown

None — read-only, no side effects.

## What this does NOT cover

Whether `st-config/optionsEnabledSymbols` exists in prod or is readable —
that is the BE sync script's (writer) and FE slice's (reader) verification
surface, covered by their own task scripts.
