**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Selection  
**Thread Slug:** signal-selection  
**Issue:** #2051  
**Thread Parent:** #1117  
**Topic Parent:** #553  
**Task:** #1975  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — Generalized doc-id floor + id-stamp ordering (#1975)

## Scope

Hygiene CHORE generalizing the #1774 `assertStDocId` floor: every anchored
doc-path builder refuses unusable ids, `.doc(id)` bypass sites route
through guarded builders, composite-id mints (`liv_${id}`) floor their
segments, and `{ ...data, id: snap.id }` ordering prevents a stored `id`
from shadowing the doc id. No user-facing surface — acceptance is
structural: the invariant holds repo-wide and the live corpus is clean.

Task acceptance criteria:
1. Floor on every anchored/id-interpolating builder (named: stConfig,
   stRunJob, stPortfolio, stScanner×2; plus same-class siblings found in
   review: stRunJobsPath, stOrderTicket, stStrategyInstance,
   stPositionGroup, stSymbolList, screenshotIndex, analysis×3,
   stTicketId mint).
2. `orderTicketDocPath`/`writeCarrierEvent` path guarded.
3. `.doc(id)` bypass sites routed through guarded builders.
4. `{ id: snap.id, ...data }` → `{ ...data, id: snap.id }` sweep complete.

## Prerequisites

- Repo root `C:\aa\projects\rel-str`; Node 24; `npx tsx` + `npx jest` on PATH.
- S1–S3 need **no credentials** (static pins + jest).
- S4 (live census) needs local ADC with Firestore read access to prod
  `rel-str` (present — same credential every verify script uses).
  Read-only leg; no writes.

## Getting to the feature

No route — backend/infra hardening. The "feature" is the invariant:
`cd functions && npx tsx scripts/verify/paper-trading-1975-doc-id-floor.ts [--live]`.

## Automated evidence (executed this session)

- `cd functions && npx tsx scripts/verify/paper-trading-1975-doc-id-floor.ts --live`
  — **41/41 OK** (40 DRY pins + live census: 34,450 docs across 15
  collections + st-runs jobs, 0 garbage ids — exact + composite suffix).
- `npx jest shared/st-collections.spec.ts shared/st-ids.spec.ts
  tests/functions/screenshot-capture/tracking.spec.ts
  src/.../order-ticket.service.spec.ts src/.../analysis.service.spec.ts`
  — **5 suites / 108 tests green**.
- `npx jest` full suite (review gate) — **366 / 24,727 green**.
- `cd functions && npx tsc --noEmit` — no errors in touched files (21
  pre-existing errors in foreign verify scripts only).

## Scenarios

### S1 — Every id-interpolating builder carries the floor
- **Confirms:** AC1 — assertStDocId (or delegation to a floored builder)
  inside every `${path}/${id}` builder, named + generic.
- **Steps:** `cd functions && npx tsx scripts/verify/paper-trading-1975-doc-id-floor.ts`
- **Expected:** DRY block all OK — 11 named builders + 2 analysis
  delegates + GCS path + stTicketId mint + GENERIC scan (every exported
  fn interpolating a bare param is floored).
- **Result:** ☑ PASS — 40/40 DRY legs green, 2026-12-19.

### S2 — Builders throw on unusable ids (behavioral, not just static)
- **Confirms:** AC1 — the floor actually fires at runtime: non-strings,
  blank, `'undefined'`/`'null'`/`'NaN'`/`'[object Object]'`, `/`-bearing
  ids all throw `unusable doc id`.
- **Steps:** `npx jest shared/st-collections.spec.ts shared/st-ids.spec.ts`
  (parametrized refuse-table: 14 builders × 9 bad ids + stTicketId mint
  legs + composition asserts).
- **Expected:** all legs pass; each builder rejects the full bad-id set.
- **Result:** ☑ PASS — 72/72 tests green, 2026-12-19.

### S3 — `.doc(id)` bypass sites routed through guarded builders
- **Confirms:** AC2 + AC3 — order-ticket writer/service, analysis
  dataset/slice writers, screenshot index writes, strategy-instance,
  position-group, symbol-list composites all resolve via floored builders.
- **Steps:** verify DRY block legs 22–36 (per-file zero-bypass pins) +
  `npx jest tests/functions/screenshot-capture/tracking.spec.ts
  src/.../order-ticket.service.spec.ts src/.../analysis.service.spec.ts`.
- **Expected:** zero `collection(ROOT).doc(` / 3-arg `doc(fs,ROOT,id)` /
  raw `${ROOT}/${id}` interpolations remain on the affected roots;
  service specs assert the 2-arg full-path call shape.
- **Result:** ☑ PASS — 15 bypass pins green; 36 service-spec tests green
  (order-ticket 7, analysis 29; tracking.spec 6).

### S4 — Live corpus: zero garbage-id docs
- **Confirms:** the hole never produced a live ghost — census of every
  affected root for exact + composite (`liv_undefined`, `uid_null`)
  garbage ids.
- **Steps:** `cd functions && npx tsx scripts/verify/paper-trading-1975-doc-id-floor.ts --live`
  (needs ADC; read-only `.get()`s only).
- **Expected:** `scanned N docs … OK zero garbage-id docs`.
- **Result:** ☑ PASS — 34,450 docs scanned across 15 collections +
  st-runs jobs; 0 hits, 2026-12-19.

### S5 — Id-stamp ordering: stored `id` cannot shadow the doc id
- **Confirms:** AC4 — all repository read paths stamp `id: snap.id`
  AFTER the data spread.
- **Steps:** verify DRY legs 37–39 (`{ id: snap.id, ...` count = 0 in
  repository.ts, stats-repository.ts, position-repository.ts) +
  regression via full jest (any behavioral break would surface in the
  24k-test suite).
- **Expected:** 0 id-first spreads; `scanner.service.ts:199` named-field
  read is the documented non-spread exception.
- **Result:** ☑ PASS — 0 id-first spreads; full suite green, 2026-12-19.

## Manual UI/UX refinement pass
- **Result:** Not applicable — no user-facing surface (doc-path plumbing
  + id-stamp ordering; FE changes are call-shape only, same resolved
  paths).

## Findings
None — every verify leg and spec is green; live corpus clean.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| Floor on every anchored builder | S1, S2 |
| orderTicketDocPath/writeCarrierEvent guarded | S3 |
| `.doc(id)` bypass sites routed | S3 |
| id-stamp ordering sweep | S5 |
| Live corpus clean (post-hoc assurance) | S4 |

## Regression / smoke
- `npx jest` full suite — 366 suites / 24,727 tests green (review gate;
  rerun post-fix showed +6 new legs, same green).
- Nearby surfaces unaffected: collection-level `.where()` queries and
  auto-id `.doc()` mints intentionally untouched (no interpolated id);
  read-side scripts keep id-first spreads (documented scope-out).

## Verdict
PASS — S1–S5 green; no user-facing surface; live corpus clean.

## Results log
| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-19 | #1975 | Devin (sess-7a7f) | PASS | 41/41 verify (incl. 34,450-doc live census), 108 spec tests, full suite green |
