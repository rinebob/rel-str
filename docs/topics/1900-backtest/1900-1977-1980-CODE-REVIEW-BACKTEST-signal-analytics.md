**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1977  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #1980  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# CODE-REVIEW — Task #1980: SHARED artifact v2 contract + signalTypes filter dim

## Verdict: PASS (after in-gate fixes)

## Axes summary

### Standards
No hard violations of documented standards. Contract surface clean —
required `signalTypes` pairs with the version bump (stale v1 assets fail
the guard rather than silently lacking the field), the optional
`signalTypes?: ReadonlySet<string>` filter key mirrors the existing
dim convention exactly, `ZoneSignalDirection` reused per canonical-type
rule, `typePasses` cheap-clause ordering is deliberate and commented.
One major finding (dedupe `t`-loss) — fixed in-gate.

### Spec
All six task acceptance criteria met. Every TEST-BACKTEST-SHARED unit
item mapped to a spec. Two doc drift items + one coverage gap — fixed
in-gate.

### Thermo-nuclear
Structure endorsed: `t: string[]` + artifact-snapshot registry is "the
simplest honest model"; `signalTypeId`'s anchored strip correctly leaves
mid-string-direction families intact; `typePasses`/`passes` split is
correct (row vs attrs input). One critical (dedupe loss) + one major
(generator never populated `t`) — both fixed in-gate.

## Findings by severity

| Sev | Finding | Disposition |
|---|---|---|
| critical | `dedupeSignals` first-wins dropped a co-fired type; spec codified the loss | **Fixed in-gate** — Map-based `t` union merge, sorted; spec asserts `t:[V1,V2]` |
| major | Generator never populated `t` (emit loop pushed `{s,d,dir}`) | **Fixed in-gate** — `t: [signalTypeId(sig.signalType)]` — id derived from emitted signalType, not loop variable |
| major | IMPL doc referenced non-existent `SIGNAL_HISTOGRAM_TYPE_IDS` export | **Fixed in-gate** — doc corrected; `SignalHistogramTypeId` alias added to the contract |
| minor | `t` sorted/non-empty invariant unenforced + untested | **Fixed in-gate** — dedupe sorts the union; sorted-union spec added |
| minor | Registry const mutable | **Fixed in-gate** — `readonly` on `SIGNAL_HISTOGRAM_TYPES` + artifact field |
| minor | Spec gap: unregistered id in row selected → filterable | **Fixed in-gate** — spec added (registry is display metadata, not a gate) |
| nit | Fixture duplicates registry literals (store spec) | Accepted — fixture isolation; a serialized snapshot shouldn't import the live const |
| nit | Tautological version/registry pins | Accepted — harmless contract pins |
| nit | `signalTypeId` had no production caller in the original diff | Resolved — generator emit-tagging landed in-gate |

## Scope note

The dedupe-merge + emit-tagging were blueprinted to task #1981; review
pulled them forward because the contract makes the unmerged dedupe
wrong-in-reach. #1981 retains its real deliverable — the live regen,
committed v2 asset, and verification.

## Test results

- Full suite: **24199/24199 specs, 363/363 suites green** (`npx jest --coverage=false`)
- Touched suites: 58/58 (artifact 5, aggregate 25, store 18, universe 10)
- `tsc --noEmit` clean on all touched paths (pre-existing foreign errors
  elsewhere: portfolio-dashboard spec, symbol-list spec, bulk-swing-sweep)

## Pass sequence

```text
First pass complete — 2 real findings (dedupe t-loss, emit gap), 4 doc/nit findings
Second pass complete — all findings fixed or dispositioned; 58/58 green, registry readonly-ized
Convergence: PASS — no remaining critical/major findings; accepted nits documented
```
