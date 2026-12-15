**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1993  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1825  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — BE: auto-paper-ingest-pass whitelist += 2D_* signal types (#1825)

## Scope

#1825 widens auto-paper ingest so the nightly `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`
st-signals records (#1823) mint paper trades without colliding with
same-barDate D twins. Three seams: `MINTABLE_SIGNAL_TYPE_RE` admits `2D_`
(`shared/paper-trading-ids.ts`), `signalTradeDesc` mints a `2D`-suffixed
desc (`EQV1L` → `EQV1L2D`) as the tradeId collision guard, and
`AUTO_PAPER_DEFAULT_SIGNAL_TYPES` carries all 8 types
(`auto-paper-ingest-pass.ts`). The doc-free mint path
(`synthesizeComputedSignal`, `backfill-signal-trade.ts`) derives
`timeframe` from the regex's new group 1 instead of hardcoding `'D'` —
keeping the FE symbol-review pane's computed-candidate mint consistent
(its `mintable` flag test is the same regex).

Task acceptance criteria:
1. The four `2D_*` signal types appended to the ingest allowlist
2. Spec pin on the whitelist contents
3. QA flag: first live 2D ingest eyeballed before it compounds

Review-round fixes this UAT also confirms (in-gate, CODE-REVIEW PASS):
verify script gained `SKIP_LIVE=true` (offline legs 1–2 runnable without
ADC — sibling `paper-trading-1950-options-gate.ts` convention), typed
`EntryFillInput`/`ApplyFillResult` stub (no `as any`), stale file-header
docstring corrected, leg-4 wording matches its `signalType` query.

Descoped: none. **Deferred (not this task's surface):** `SIGNAL_TYPES` in
`shared/analysis-dataset-contracts.ts` is still D-only — analysis datasets
can't filter/select `2D_*` until a Topic #553 task widens it (flagged at
review, needs its own triage/task).

## Prerequisites

- Repo checkout on `prod`; `cd functions` for all commands.
- ADC (Application Default Credentials) for legs 3–4 of the verify script
  (live prod Firestore reads). Legs 1–2 run ADC-less with `SKIP_LIVE=true`.
- Node + tsx (`npx tsx`), jest at repo root, node:test for
  `tests/functions/**`.
- Prod Firestore is READ-ONLY for this UAT — the verify script performs
  `.get()` reads only; its mint leg runs fully on stubbed deps.

## Getting to the feature

No UI route — the feature is the nightly `runAutoPaperIngestFill` pass
selection + mint path. Exercise it via the dedicated verify script and
the spec suites:

```bash
cd functions
npx tsx scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts        # full run (needs ADC)
SKIP_LIVE=true npx tsx scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts  # offline legs only
npx jest shared/paper-trading-ids.spec.ts --coverage=false              # repo root — desc/regex pins
npx tsx --test "../tests/functions/paper-trading/auto-paper-ingest-pass.test.ts" "../tests/functions/paper-trading/backfill-signal-trade.test.ts"
```

## Automated evidence (executed this session)

- `npx tsx scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts` — **10/10 PASS** live (prod `autoPaper` reported `enabled=false`, `signalTypes=(defaults)`).
- `SKIP_LIVE=true npx tsx …` — **9/9 PASS** offline legs, live legs skipped cleanly.
- `npx jest shared/paper-trading-ids.spec.ts` — **44/44** (incl. +5 #1825 legs).
- `npx jest` full suite — **362/362 suites, 24161/24161 tests**.
- `npx tsx --test "../tests/functions/paper-trading/*.test.ts"` — **535/541** (6 failures are foreign WIP: `writeDataset` options-file-index + `replaySignalToRow` replay-pass legs — not this task).
- `npx tsc --noEmit` — clean on all #1825-touched files.

## Scenarios

### S1 — Allowlist + desc contract (AC1, AC2)

- **Confirms:** the four `2D_*` types are in the default ingest scope and
  each maps to a distinct `2D`-suffixed desc; non-admitted families still
  reject loudly.
- **Steps:** run verify legs 1 (offline): `SKIP_LIVE=true npx tsx
  scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts`.
- **Expected:** PASS lines for "default scope carries all four 2D_* types",
  "AUTO_PAPER_DEFAULT_SIGNAL_TYPES = 4 D + 4 2D", four
  `signalTradeDesc('2D_…')` distinct-desc checks, and "W_/M_ types still
  throw". Spec pins: `auto-paper-ingest-pass.test.ts:163` deepEquals the
  full 8-literal array; `paper-trading-ids.spec.ts` pins each 2D desc +
  `parseTradeId` round-trip.
- **Result:** ☑ PASS — 9/9 offline checks green (2026-12-14); ids spec 44/44.

### S2 — D/2D same-barDate twin mint (collision guard)

- **Confirms:** a symbol emitting both `D_…_V1_LONG` and
  `2D_…_V1_LONG` on the same barDate mints TWO trades — the pair bar
  end-dates on a daily bar so only the desc suffix prevents dedupe
  collision.
- **Steps:** verify leg 2 (offline, stubbed deps — no prod writes):
  `runAutoPaperIngestFill` on a D+2D same-barDate fixture.
- **Expected:** `created=2`, two distinct tradeIds (`-EQV1L` and
  `-EQV1L2D`), the 2D trade stamps `signalTimeframe '2D'`. Mirrored by
  `auto-paper-ingest-pass.test.ts:311-333` (created===2) and
  `backfill-signal-trade.test.ts:613-623` (doc-free 2D pick →
  `signalTimeframe '2D'`, id ends `-EQV1L2D`).
- **Result:** ☑ PASS — leg prints `created=2` + distinct ids; spec legs green.

### S3 — Live ingest scope (AC1 on the wire)

- **Confirms:** the real prod `st-config/autoPaper` doc does not mask the
  new defaults via a `signalTypes` override.
- **Steps:** run the full script (legs 3): `npx tsx
  scripts/verify/paper-trading-1825-2d-ingest-whitelist.ts` (needs ADC).
- **Expected:** PASS "effective ingest scope admits 2D_*" plus the status
  line `autoPaper: enabled=false lists=[…] signalTypes=(defaults)`. If a
  `signalTypes` override is ever set without the 2D types, this leg FAILs
  loudly with the hand-edit instructions.
- **Result:** ☑ PASS — `enabled=false`, `(defaults)` → widened defaults
  apply whenever auto-paper is next enabled (2026-12-14).

### S4 — Post-deploy artifact scan (AC3)

- **Confirms:** the AC3 mechanism exists — the first live 2D ingest is
  discoverable and flaggable before it compounds.
- **Steps:** leg 4 queries `paper-trading` trade docs
  `where('signalType','in',[4× 2D_*])`.
- **Expected:** today `trade docs with a 2D_* signalType: 0 (0 expected
  until first post-deploy 2D firing night)`. After deploy + the first
  firing night on an admitted symbol, the count goes non-zero and the
  script prints the QA flag line — eyeball the minted trade(s).
- **Result:** ☑ PASS — 0 docs as expected pre-deploy (auto-paper also
  disabled); the scan + flag mechanism is in place (2026-12-14).

### S5 — Mintable-flag consistency (FE/BE seam)

- **Confirms:** the FE `mintable` flag (computed-occurrences.ts:66 — same
  `MINTABLE_SIGNAL_TYPE_RE`) and the doc-free backfill path
  (`synthesizeComputedSignal`) agree on 2D: a 2D computed candidate both
  flags mintable AND mints with `timeframe '2D'` + `EQV*2D` desc.
- **Steps:** `npx jest shared/paper-trading-ids.spec.ts` + the backfill
  spec leg (S2 evidence).
- **Expected:** regex `.test()` admits 2D rows; synthesizer stamps the
  right timeframe — no path where a row flags mintable but the mint throws.
- **Result:** ☑ PASS — both sides pinned; FE mintable specs
  (computed-occurrences/occurrence-list) 31/31.

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface built by this task. The only
  user-visible effect is latent: `computed-occurrences`' `mintable` flag
  now admits `2D_*` rows, which renders as an enabled checkbox on the
  symbol-review pane — but the pane's 2D dotMarker feed isn't wired until
  #1827, so no 2D row can appear today. When they do, the flag+backfill
  pair is spec-consistent (S5).
- **Result:** ☑ N/A — recorded per gate convention.

## Findings

None. Deferred (tracked at review, not a defect of this task):
`SIGNAL_TYPES` in `shared/analysis-dataset-contracts.ts:184-187` remains
D-only — analysis datasets (Topic #553, Thread #1059) can't filter or
display `2D_*` signalTypes until that whitelist is widened. Needs its own
task/triage under Topic #553 — no Thread #1086 blueprint owns the surface.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — four 2D_* types appended to the ingest allowlist | S1, S3 |
| AC2 — spec pin on the whitelist contents | S1 (deepEqual leg + ids spec) |
| AC3 — QA flag: first live 2D ingest eyeballed before it compounds | S4 |
| IMPL contract — append 4 literals to the D_* allowlist | S1, S3 |
| IMPL risk — "first live ingest eyeballed before it compounds" | S4 |
| TEST plan — whitelist contains all four 2D_* literals | S1 |
| TEST plan — paper-ingest picks 2D up on the wire | S2, S3 |

## Regression / smoke

- [x] D-only behavior unchanged — ids spec 44/44 (D descs unchanged,
  W_/M_ still throw), ingest/backfill D legs all green.
- [x] Same-barDate dedupe semantics — D+2D twins mint two trades; same-type
  re-mint still dedupes via `getTrade(tradeId)` (spec legs).
- [x] Regex group-shift blast radius — all `.exec()` consumers updated;
  `.test()` consumers unaffected; independent parsers (`deriveTimeframe`
  checks `'2D_'` first, replay `endsWith('_SHORT')`) unaffected.
- [x] Full jest suite 24161/24161; paper-trading node:test 535/541 with
  the 6 foreign-WIP failures accounted for (not this task's files).

## Verdict

**PASS** — all applicable acceptance criteria verified with evidence;
no FAIL/BLOCKED items; AC3 mechanism in place with a documented
post-deploy observation step.

## Results log

- 2026-12-14 — First execution: S1–S5 PASS. Evidence: verify script 10/10
  live + 9/9 SKIP_LIVE; jest 24161/24161; paper-trading node:test 535/541
  (6 foreign WIP fails); ids spec 44/44; FE mintable specs 31/31; tsc
  clean. Prod `autoPaper` `enabled=false` with no signalTypes override —
  widened defaults take effect at next enable. Post-deploy: after
  `firebase deploy --only functions` + first 2D firing night on an
  admitted symbol, re-run leg 4 and eyeball the first `2D_*` trades (AC3).
