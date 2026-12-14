**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1949  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Task:** #1952  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-13  
**Last Updated:** 2026-12-14  

# CODE-REVIEW — #1952 FE: Session-scoped papered state — Paper disabled post-mint

**Verdict: PASS** — zero critical/major. One standards nit fixed in-gate; one LOW thermo finding accepted by design; two minor spec-coverage gaps documented.

## Scope

- `utils/gallery-card-actions.util.ts` — `cardMintKey` (pure) + `@paper-trading/ids` import
- `utils/gallery-cards.util.spec.ts` — +3 `cardMintKey` specs
- `components/gallery-card/` — `papered` input → `paperDisabled` OR + title; +1 spec
- `components/gallery-group/` — `mintedKeys` input → per-card `[papered]`; +1 spec
- `pages/gallery-view/` — `cardMintKey` expose; `[papered]` on flat + actioned sites; `[mintedKeys]` on group; +2 specs + mock field

Reviewed against: IMPL-FE (Sequence 2, Modules §2), TEST-FE (FE-2 items), PRD US-2/US-5, F9 caveat from the #1951 review.

## Axis 1 — Standards

| Severity | Finding | Disposition |
|---|---|---|
| nit | File-header comment scoped the file to status/action — `cardMintKey` (mint identity) understated; header's "every reader uses `allOccurrences`" claim was also now false | FIXED — header names `cardMintKey` + marks it the deliberate `occurrences[0]` exception |
| nit | `?? ''` sentinel into `Set.has()` | Accepted — cleaner than the alternatives; `''` can never enter the set |
| nit | Spec indentation drift (`actionedCards` line, pre-existing 2026-10-19) | FIXED — whitespace |
| info | `mintedSignalIds` stores server `r.signalId`; `cardMintKey` rebuilds client-side — contract documented in both comments | Verified — `signalDedupeKey` contract pinned |

Confirmed clean: `booleanAttribute` transform matches `actionBusy`/`actionsDisabled`; dumb-view holds (card/group are input-only, all store reads stay on the page); `mintedSignalIds`→`mintedKeys` rename at the boundary mirrors `busyCardKeys`→`busyKeys`; all three card sites bound identical to `[actionBusy]`; no dead code/unused imports.

## Axis 2 — Spec

All 6 criteria MET: `occurrences[0]` key (matches the pick, pinned vs `allOccurrences`); all 3 card render sites wired; inputs-only (no store inject in card/group); F9 honored (comments document session-stale disable + reload-adopt); cheap title, no chip; zero scope creep.

TEST-doc coverage MET: page→card wiring (flat + grouped specs), `paperDisabled`-when-`papered` with Trade/Reject unaffected, util-level pure specs, adopt-after-reload (service spec: `deduped` → insert). `pap_*` non-sinking pin intact from #1951.

## Axis 3 — Thermo-nuclear

| # | Finding | Severity | Disposition |
|---|---|---|---|
| LOW-1 | Head-shift between click and completion: a pipeline rebuild landing a newer `occurrences[0]` mid-mint leaves the button enabled (set holds the OLD head's key) — the new head is genuinely unminted; re-click mints it safely (server dedupe) | low | Accepted — the disable correctly tracks "the displayed signal was minted", not "this card was touched"; a head shift means a *different* signal needs minting. Server dedupe is the floor. |
| INFO | `pap_*` tickets flowing into the ticket store would status-sink cards, making the set redundant | — | Verified scoped out — `loadAllTickets` filters `userId == real user`; minted artifacts carry `'auto-paper'` (spec-pinned in #1951). |

Verified fine: casing (server `toUpperCase`s symbol; `signalDedupeKey` uppercases both ends — mismatch impossible); multi-occurrence head-scoping intentional (re-click on same head → `deduped`); `''` can never enter the set; zero-occurrence cards can't render; side-collision impossible (signalType encodes LONG/SHORT); `deduped` re-inserts on adopt; not run-scoped is correct (key is run-independent); per-CD cost = string concat + `Set.has`, same class as `busyKeys().has(card.key)`, OnPush throughout; native `disabled` needs no `aria-`.

## Spec-coverage gaps (documented, not blocking)

- TEST ~24 "navigate away/back → stays disabled" — satisfied structurally (service-scoped signal); untestable at unit level without a router. Accepted.
- Actioned-section `[papered]` binding has no spec — moot: actioned cards are `canTradeCard`-false so Paper is disabled regardless. Accepted.

## Test evidence

- util + card + group + view + service specs: **155/155 green** post-fix (117 + 38 pre-fix)
- `tsc --noEmit` clean
- Red → green verified (`cardMintKey`/`papered` nonexistent → fail → implement → pass)

## Verdict

**PASS.** FE-2 completes Thread #1935's FE blueprint: one click mints the curated cohort (#1951), the button then stays disabled for the session with a papered tooltip, and a reload adopts via server dedupe (#1952). Cross-session papered detection remains deferred to Thread #1946 as designed.
