**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** Live Position Lifecycle  
**Thread Slug:** live-position-lifecycle  
**Issue:** #1709  
**Thread Parent:** #1690  
**Topic Parent:** #137  
**Task:** #1716  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# CODE-REVIEW: FE signed Current + staleness + debit-aware premium columns (#1716)

FE Blueprint: dashboard + manage surface remediation
Thread: Live Position Lifecycle

## Scope reviewed

`functions/src/paper-trading/engine/trade-adapter.ts` (`netCost` emitted via
shared `signedEntryPremium`; leg→`NetMarkLegInput` map deduped between
`currentValue`/`netCost`) · `functions/src/paper-trading/engine/types.ts`
(`netCost?: number` on `Position` — Position literals double as
`positionToTrade` seeds) · `tests/functions/paper-trading/trade-adapter.test.ts`
(+7 specs) ·
`src/app/features/savant-trader/services/options-strategy.types.ts` (FE mirror,
optional — stale deploy renders `—`) ·
`src/app/features/savant-trader/pages/options-strategy-dashboard/options-strategy-dashboard.component.{ts,html,scss,spec.ts}`
(signed Current + tooltip fork, Net Cost column, page-level as-of + per-row
stale mark, market-date normalization, +14 specs) ·
`src/app/features/savant-trader/pages/strategy-manage/manage-results-dialog.component.{ts,spec.ts}`
(`premiumCollected` → `netCost` render + spec pin — the dialog's last
"premium $0.00" surface).

Not in scope: `strategy-manage.component.{html,spec.ts}` (credential-alarm
banner — foreign-session work, untouched).

## Pass sequence

```text
First pass complete — Spec axis: all 3 ACs MET; minors only (signed-render
pin absent on the Current cell, TZ-fragile spec stamps, 'Net Cost' header
naming for credit rows). Standards: manage-results-dialog still rendered
premiumCollected (MINOR — the same $0.00-debit bug this task exists to kill,
one surface over), staleness anchor semantics ambiguous, TZ-fragile specs,
openRow(i) dead string branch, withPositions fixture duplication, ?? 0
zero-fills. Thermo: 2 MAJOR — (1) `netCost ?? 0` zero-fill violated the
shared "never zero-fill" doctrine (a leg-less PENDING trade would render
$0.00 — the exact false-zero the column exists to eliminate); (2)
marksAsOf/isStaleMark compared raw heterogeneous stamps — write-time
timestamps (ASSIGNED rows) vs quote-observation times (option rows) flagged
every stale-timestamp row nightly, and date-only vs ISO same-day comparisons
misfired.
Second pass complete — serial coverage check over the full post-fix diff:
every hunk accounted to an axis finding or an AC. netCost now propagates
undefined via conditional spread (→ '—' honest render, spec-pinned);
staleness normalizes both stamps to PT market-date before comparing —
the flag now means "marked an earlier market day" (mixed-format +
same-day specs pin this); formatDate routes date-only stamps through
parseIsoDateLocal (kills the UTC-interpretation off-by-one on the new
surfaces AND the pre-existing Expiration column); dialog renders
net cost signed + spec-pinned; spec suite hardened (midday T12:00:00Z
stamps TZ-safe, signed-render pin on Current, openRow simplified,
absent-netCost + multiplier/quantity + missing-stamp specs added).
Convergence: PASS — all MAJOR findings fixed in-gate and re-verified;
remaining items are documented minors/pre-existing conventions.
```

## Verdict

**PASS** — after in-gate fixes. All MAJOR findings fixed and re-verified
(24/24 trade-adapter specs, 38/38 touched jest specs, 22,315/22315 full
jest, 586/586 `test:paper-trading`, functions tsc clean).

## Findings — fixed in gate

### Major

- **[Thermo+Standards] `netCost ?? 0` zero-fill.** `signedEntryPremium`
  returns `undefined` for unpriceable trades (no legs / non-numeric marks);
  the adapter coerced that to `0`, rendering a leg-less PENDING trade as
  `$0.00` — the same false-zero the column was built to kill, and a direct
  violation of the shared module's explicit "never zero-fill" doctrine.
  Fixed: `netCost` emits via conditional spread
  (`...(netCost !== undefined ? { netCost } : {})`) — the field is absent
  on unpriceable trades and the FE renders `—`. Spec-pinned on both sides
  (adapter absent-field spec, FE `—` render spec).
- **[Thermo, corroborated by Standards] Raw-string staleness compare across
  heterogeneous stamps.** `marksAsOf`/`isStaleMark` compared raw
  `currentValueAsOf` strings, but the BE stamps different provenance on
  different rows — write-time timestamps on ASSIGNED/trade-mutation rows vs
  quote-observation times on marked option rows — plus date-only
  (`YYYY-MM-DD`) vs ISO formats. Two real misfires: (a) every write-stamped
  row flagged "stale" nightly purely because a clock-time string sorts
  after a date string; (b) a same-market-day date-only vs ISO pair
  (`2026-11-28` vs `2026-11-28T14:32:00Z`) flagged the date-only row stale.
  Fixed: `markMarketDate` normalizes each stamp to its PT market date
  (date-only stamps are already market dates; ISO stamps convert via
  `getMarketDatePT`) — stale now means "marked an earlier market day,"
  which is the honest semantic. Specs pin mixed-format normalization and
  same-day different-format non-stale.

### Minor / nit — fixed

- **[Standards] `manage-results-dialog` still rendered `premiumCollected`**
  (`premium $0.00` on debit positions — the bug this task exists to kill,
  surviving one surface over). Now renders `net {signed netCost}`; spec
  pin added.
- **[Spec] `formatDate` UTC off-by-one.** `new Date('2026-11-28')` parses
  as UTC midnight → renders `11/27` in PT — including on the new as-of
  header AND the pre-existing Expiration column. Date-only stamps now
  route through `parseIsoDateLocal`.
- **[Spec] Signed-render pin absent on Current** — the AC's core claim was
  untested; `−$420`-style textContent spec added (sign survives `currency()`).
- **[Spec] TZ-fragile spec stamps** — `2026-11-28T09:00:00Z`-style stamps
  could straddle a PT date boundary depending on runner TZ; all fixtures
  now use midday `T12:00:00Z`.
- **[Standards] `openRow(i: number)` dead string branch** — the helper
  took `number|string` where only number is ever passed; signature
  simplified.
- **[Standards] Leg→`NetMarkLegInput` map duplicated** between
  `currentValue` and `netCost` — one `toNetMarkInputs` map now feeds both.
- **[Spec] Missing coverage** — absent-`netCost` render (`—`), multiplier +
  quantity plumbing (never hardcoded ×100), missing-stamp-is-stale.
- **[Standards] Adapter header comment** documents the `netCost` field
  semantics on the wire.

## Accepted / deferred

- **`.stale-mark` uses `--mat-sys-error` red** — judgment call: staleness
  is a data anomaly (the mark is not current), not neutral information.
  Noted; easy to flip to `--mat-sys-outline` if it reads too alarming
  in production.
- **`updatedAt` fallback masquerade** — `marksAsOf` falls back to
  `updatedAt` when `currentValueAsOf` is absent; a write-touched row can
  present as "fresh" without a real mark. Accepted: the fallback only
  fires when every row lacks the field (pre-#1712 data); flagged for
  follow-up if it misleads.
- **IMPL/TEST doc drift on `netCost` naming** — the IMPL doc says
  `premium`, the shipped field is `netCost` (user decision mid-implement).
  Doc addendum deferred to QA alongside the normal doc-sync pass.
- **`currency()` allocates an `Intl.NumberFormat` per call** — pre-existing
  nit, untouched (render-time only, small lists).
- **`withPositions` fixture duplication** across specs — pre-existing
  boilerplate convention; not taken in this task.
- **`currentValue ?? 0` zero-fill retained** — accepted convention from
  #1712 (currentValue has always defaulted `0` on the wire); `netCost`
  is held to the stricter no-zero-fill standard because a false `$0`
  *cost* is more misleading than a false `$0` *value*.

## Test results

- `trade-adapter.test.ts`: **24/24** (7 netCost specs — short/long/multi-leg/
  multiplier-quantity/absent-on-unpriceable)
- Touched jest specs (`options-strategy-dashboard` + `manage-results-dialog`):
  **38/38**
- Full jest: **22,315/22315**, 344 suites (one known worker-teardown warning)
- `test:paper-trading`: **586/586**
- `npx tsc -p functions/tsconfig.json`: clean
- FE verified pre-review on the deployed surface; `listStrategyPositions`
  redeployed (netCost on the wire) — live Net Cost rendering user-confirmed
  pending re-check at QA.

## Next

QA issue + `/proj qa 137 1716` → ship.
