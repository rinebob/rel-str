**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** persisted-zw-status-dropdown-lists  
**Issue:** #1931  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Task:** #1910  
**Domain:** INDICATOR  
**Type:** AS-BUILT  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# As-Built — Zone window status tracker

## What shipped

Per-symbol **zone-window status** (`long` / `short` / `neutral`) is
computed nightly for the weekly and monthly windows, persisted to
`st-symbols/{symbol}`, and surfaced to the dashboard through
`StSymbolProfile`. The shared list-picker renders two derived
always-live filter options — **Long window open** (`zw:w-long`) and
**Short window open** (`zw:w-short`) — under a **"Zone window (W)"**
group, whose membership is derived from the session-cached profiles.

### BE (Blueprint #1907)

- **#1909 — Persisted zw status.** `zone-window-status.ts` computes
  statuses from `latestHtfWindowStatus` (indicator-computation.ts);
  the worker writes `weeklyZoneWindow`, `monthlyZoneWindow`,
  `*BarDate`, `zoneWindowComputedAt` to `st-symbols/{symbol}` per
  symbol (guarded merge write). `StSymbol`/`StSymbolProfile` carry the
  fields; `dashboard-callables` maps them onto the profile payload.

### FE (Blueprint #1908)

- **#1910 — Derived zw:\* list options.** `ZoneWindowStatus` +
  zw fields on `StSymbolProfile` (types.ts) +
  `getOptionalZoneWindow`/mapper fields (utils.ts);
  `ZONE_WINDOW_FILTERS` (`zw:w-long`/`zw:w-short`, group
  "Zone window (W)") + `isZoneWindowFilter`/`zoneWindowFilterSpec` in
  constants.ts; `isLiveListFilter` treats `zw:*` as always-live so a
  zw selection survives live catalog emissions; `symbolLists` derives
  membership from `state.profiles()` (loadSymbolLists kicks
  loadProfiles); `filterOptionGroups` emits the group after My lists;
  chart-view `'ALL'` union iterates real catalog defs so
  statused-but-unlisted symbols never leak into ALL.

## Runtime mechanics

| Stage | Where | Detail |
|---|---|---|
| Compute | `functions/src/st-cloud-function/worker.ts` + `zone-window-status.ts` | Nightly per symbol after indicator computation |
| Persist | `st-symbols/{symbol}` | `weeklyZoneWindow`, `monthlyZoneWindow`, `weeklyZoneWindowBarDate`, `monthlyZoneWindowBarDate`, `zoneWindowComputedAt` |
| Read | `dashboard-callables.ts` → `StSymbolProfile` | Same fields surfaced on every profile fetch |
| FE membership | `symbol-list.store.ts` `symbolLists` computed | Profiles already session-cached; `zw:w-long` = profiles with `weeklyZoneWindow === 'long'`, `zw:w-short` = `'short'` |
| FE picker | `filterOptionGroups` | "Zone window (W)" group after "My lists" on every list-picker surface |

## Architecture decisions

- **Derived lists, not stored.** zw:\* lists are virtual — no
  catalog docs, no write path, no list-management surface. Membership
  is recomputed from profiles each emission, so statuses updated by
  the nightly worker appear on the next profiles load with zero
  bookkeeping.
- **Prefix-match liveness.** `isZoneWindowFilter` matches any `zw:*`
  key, so an unknown `zw:m-*` (monthly, future work) resolves to an
  empty pane rather than masking to ALL — forward-compatible by
  design; recorded as a review judgement call.
- **Non-exclusive by construction.** zw lists never touch
  `exclusiveListKeys` or triage math — a symbol can appear under a zw
  filter and still be counted untriaged under `Not triaged`.
- **'ALL' union guard.** The union iterates real catalog defs only,
  so a statused symbol that isn't on any user list can't leak into
  'ALL' via the zw virtual lists.

## Deviations from plan/spec

- **UAT S4 rewritten mid-run.** Original scenario asserted the zw
  selection survives a page reload — impossible for *any* filter in
  this app (`activeSource` resets to 'ALL'; no persistence seam
  exists). Scenario rewritten to the real always-live contract —
  selection surviving a live catalog emission — and passed.
- **Acceptance-criteria gap closed in-gate.** `weeklyZoneWindowBarDate`/
  `monthlyZoneWindowBarDate` fields were missing from the FE profile
  type + mapper; added to types.ts/utils.ts with a mapper spec.
- **Test-plan gap closed in review.** Direct
  `isZoneWindowFilter`/`zoneWindowFilterSpec`/`isLiveListFilter` unit
  cases were missing; added `describe('zone-window filter helpers')`.

## Known limitations

- Filter selection does not persist across reloads — true of every
  filter type (pre-existing app behavior, not a zw defect).
- `zw:w-long`/`zw:w-short` reflect the *weekly* window only; monthly
  statuses are persisted but no `zw:m-*` options are exposed yet.

## Verification

- Per-task gates: 3-axis code review PASS (axes run inline — sub-agent
  providers unavailable; recorded in CODE-REVIEW docs) + task QA
  issues with user-executed UAT (#1912 BE, #1931 FE).
- Suite state at ship: 359/359 suites, 23,656/23,656 tests;
  `tsc --noEmit` clean; BE `node:test` spec for zone-window-status.
- Live evidence: prod `st-symbols` stamped — SPY `short` @ 2026-12-09,
  AAPL `long`; 459 long / 456 short docs counted during UAT.
