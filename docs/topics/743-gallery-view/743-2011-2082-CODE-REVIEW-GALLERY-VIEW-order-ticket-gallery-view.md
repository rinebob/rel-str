**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #2011  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Task:** #2082  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# CODE-REVIEW — #2082 FE: cross-session already-papered acknowledgement on gallery cards

**Verdict: PASS** — the one major finding (merge-only claims map could never un-claim) fixed in-gate with a spec; all minors/nits fixed or accepted with documented rationale. 195/195 focused tests green, 25,260/25,260 full suite green, `tsc --noEmit` clean in scope.

## Pass sequence

```text
First pass complete — 3 axes returned 1 thermo major (merge-only _paperClaims pins papered-then-deleted cards as claimed), 2 thermo minors (session mints never seed the claims map; second claims home vs signal-review.store needs justification), 4 standards/spec judgement-call minors (hasMintable duplicates the paperCard pick predicate; untyped status cast; _claimsWarmed plain boolean; three bundled fixes = divergent change), 1 documented spec deviation (unbounded query vs AC's signalBarDate >= windowStart — judged sound)
Second pass complete — major fixed (replace-on-read + spec leg), session-mint seeding landed (created-only + spec legs), status cast guarded, hasMintable re-bound to cardMintKey, claims-home split justified in comment, deviation + bundled fixes noted on the issue; no new findings, no unexamined error paths
Convergence: PASS — every finding from the axis union has a disposition on the diff; remaining nits are deliberate-scope carries
```

## Scope

- `services/signal-review.service.ts` (+ spec) — `getSignalTradeClaims$`: one read of `st-paper-trading/trades/items` where `source == 'signal'` → `SignalTradeClaim[]` (path via `stPaperTradingItemsPath(StPaperTradingKind.TRADE)`; authed-readable per `firestore.rules:367-368`, writes server-only)
- `stores/gallery-card-actions.service.ts` (+ spec) — `_paperClaims` (`signalId → SignalTradeClaim` map, shaped for #2007's row-level join), `warmPaperClaims(force)` (session-guarded `_claimsWarmed`, re-arms on failure, **replace-on-read**), `mintedSignalIds` → computed union of session mints ∪ warmed claims, `paperCard` seeds claims on `created` mints
- `stores/gallery.facade.ts` (+ spec) — `warmPaperClaims()` on `loadWindow` (session-guarded — lookback re-enumerations are free), `warmPaperClaims(true)` forced on both refresh paths
- `components/gallery-card/` (ts/html/spec) — in-gate bugfix hunks from live UAT: `[title]`→`[attr.title]` (null was stringifying to literal "null"), `hasMintable` (`cardMintKey`-bound) added to `paperDisabled`, `paperCard`'s `!occ` guard opens a snackbar instead of silently returning

Reviewed against: issue #2082 AC, PRD `743-1946-1947-PRD-GALLERY-VIEW-...-multi-day-signal-lookback.md` (Thread #1946).

## Axis 1 — Standards

| Severity | Finding | Disposition |
|---|---|---|
| minor | `hasMintable` re-implemented `paperCard`'s `find(o => o.mintable)` predicate — two code paths that can drift | FIXED — `hasMintable` now reads `cardMintKey(this.card()) !== null`, pinning the disable to the pick |
| minor | `data['status']` pushed as `any` into typed `PaperTradeStatus` — malformed status silently propagated | FIXED — `typeof === 'string'` guard + explicit `as PaperTradeStatus` cast documenting the server-written contract |
| minor | diff bundles three fixes (`[attr.title]`, mintable disable, snackbar) with the claims feature | Accepted — same live-bug cluster, same surface, reported during UAT; commit will split by file anyway |
| nit | `_claimsWarmed` plain boolean beside signal state | Accepted — deliberately non-reactive internal guard; making it a signal adds a dependency edge the guard doesn't need |

Confirmed clean: `stPaperTradingItemsPath(StPaperTradingKind.TRADE)` resolves to `'st-paper-trading/trades/items'` (3-segment collection path, `shared/st-collections.ts:204-226`); call pattern mirrors `getSignalSymbolsInRange` (`signal.service.ts`); `{ provide: Firestore, useValue: {} }` + `setTimeout` flush match AGENTS.md testing conventions; feature-state convention held (claims live in the service, not component-local).

## Axis 2 — Spec

| AC | Verdict |
|---|---|
| One Firestore query — `source == 'signal'` && `signalBarDate >= windowStart` | MET w/ documented deviation — `source=='signal'` only; the `>= windowStart` leg deliberately omitted. Join key is exact-equality `signalDedupeKey` so extra claims can't false-positive; card rows read full history; #2007's row-level join needs old-row claims. Deviation noted on the issue. |
| `signalId`s warm `mintedSignalIds`; keep `signalId → claim` map for #2007 | MET — computed union + `ReadonlyMap<string, SignalTradeClaim>` |
| Paper shows disabled/papered when occurrence was papered earlier session/run (rides #1952) | MET — `[papered]` binding (`mintedSignalIds().has(cardMintKey(card))`) unchanged; warmed claims flow through |
| Trade ack verified live (prior-run tickets via `findCardTickets`/`canTradeCard`) | MET — user-verified live during UAT; no provenance-blind gap observed, no follow-up needed |
| Specs: warm-query legs + papered-badge legs | MET — service spec (path/source filter/mapping/missing-field drops) + actions spec (seed, union, guard, force, re-arm, replace, mint-seed) + card spec (disable + no `title` attr) |

In-gate bundled fixes judged reasonable (same-bug cluster on the same surface, both spec'd).

## Axis 3 — Thermo-nuclear

| # | Finding | Severity | Disposition |
|---|---|---|---|
| M1 | `_paperClaims` merge-only — `deletePaperTrades` hard-deletes ledger docs, so a forced re-warm could never un-claim; a papered-then-deleted card stayed Paper-disabled for the session while the server would re-mint | major | FIXED — `warmPaperClaims` now **replaces** the map on every successful read ("ledger truth"); session mints live in `_mintedSignalIds` so replace can't drop a self-mint. Spec leg: forced re-read drops the deleted claim. |
| m2 | Session mints never populated `_paperClaims` — the map #2007 reads was missing the freshest mint despite `MintResult.tradeId` being returned | minor | FIXED — `paperCard` seeds `{signalId, tradeId, OPEN}` on `created` (reliably open); `deduped` deliberately not seeded — its live status is unknowable client-side, the warm owns ledger truth. Both legs spec'd. |
| m3 | Second claims model — `signal-review.store` already owns per-symbol `claims` | minor | Accepted + justified in comment — that map is review-pane-scoped and stamps `lastOpenedAt` per read; this one is gallery-wide and side-effect-free |
| n1 | `data['status']` untyped cast | nit | FIXED (see Standards) |
| n2 | Unbounded read ships full trade docs — `select('signalId','status')` field mask would trim payload | nit | Accepted — ledger is a curated set (~165 signal docs today, verified by prod probe), projection is a premature optimization |
| n3 | `hasMintable` duplicated `cardMintKey`'s predicate | nit | FIXED — re-bound to `cardMintKey(card) !== null` |

## Spec-coverage notes (documented, not blocking)

- The `deduped`-mints-don't-seed leg asserts the *absence* of a fabricated status — the correct-by-construction behavior is that the next forced warm lands the authoritative claim.
- `status` guard drops malformed docs silently — consistent with the signalId drop; a malformed ledger doc is a server-side bug, not a render input.

## Test evidence

```text
npx jest gallery-card-actions signal-review.service gallery-card.component gallery.facade --coverage=false
Test Suites: 5 passed, 5 total
Tests:       195 passed, 195 total

npx jest --coverage=false (full suite)
Test Suites: 374 passed, 374 total
Tests:       25260 passed, 25260 total

npx tsc --noEmit
clean in scope (no errors in the 9 touched files)
```

## Verdict

**PASS.** Gate criteria met: zero open critical/major; suite green; all in-gate fixes verified on the diff. Task advances to `7_QA`.
