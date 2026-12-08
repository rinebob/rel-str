# Verify guide — #1863: firestore.rules st-config allow-list += optionsEnabledSymbols

Task: `BE: firestore.rules st-config allow-list += optionsEnabledSymbols` (#1863)
Blueprint: #1859 (BE) — Topic #1831 / Thread #1832.

## What this task delivered

`'optionsEnabledSymbols'` added to the `docId in [...]` allow-list in the
`match /st-config/{docId}` read rule. The `st-config/optionsEnabledSymbols`
singleton doc carries no `userId`, so without the entry every authed read
falls through to `request.auth.uid == resource.data.userId` and is denied —
the FE options-enabled watch (#1866) is permission-blocked until this deploys.

## Scripts

### `options-enabled-symbols-rules-1863.ts`

Rules-text assertions on the real `firestore.rules`: st-config match block
present, `'optionsEnabledSymbols'` in the docId allow-list inside the
`allow read` clause, `'status'`/`'autoPaper'` retained, `'rhCredentialCanary'`
NOT listed (admitted per-owner via `userId` — distinct admission mode),
per-user fallthrough preserved.

```bash
cd functions && npx tsx scripts/verify/options-enabled-symbols-rules-1863.ts
```

**Pass:** seven `OK` lines, `All checks passed.`, exit 0.
**Fail:** the offending line prints `FAIL` with expected/got; exit 1.

### Spec coverage

`tests/functions/firestore-rules-indexes-1012.test.ts` asserts the literal
`docId in ['status', 'autoPaper', 'optionsEnabledSymbols']` — run with:

```bash
cd functions && npm run test:st-rules-indexes
```

## Setup / teardown

None — read-only, no side effects.

**Deploy note:** the rule only takes effect after
`firebase deploy --only firestore:rules` (manual at ship time). These checks
prove the declaration, not live enforcement. Post-deploy verification: any
authed client read of `st-config/optionsEnabledSymbols` succeeds (was denied
pre-deploy).
