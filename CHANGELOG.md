# Changelog

## [2026-12-26]

### Fixed
- [Signal Analytics] 1900-1979-2058_FE-BUG-BACKTEST: histogram x-axis holds every trading day — category axis derives from the exchange calendar (filter-independent), zero-signal days render as gaps instead of collapsing the axis; empty-filter result keeps the zeroed axis mounted under a non-interactive "No signals match" overlay (QA #2073)
- [Signal Analytics] 1900-1979-2058_FE-BUG-BACKTEST: zoom toolbar removed (EJ2 Zoom-toggle disarm quirk — BUG #2083 moot); selection-drag zoom + wheel zoom + pan + scrollbar retained
- [Signal Analytics] 1900-1979-2058_FE-BUG-BACKTEST: filter UX — sector→industry cascade narrows industry options + prunes dead picks; member hues name-hash-stable (24-hue palette + collision bump) so a member keeps its color across picks; stack dim = richest picked dimension (ties → priority order); duplicate unclassified option deduped; single-sector pick swaps overlay to the sector SPDR (multi/cleared → SPY); overlay y-axis log-scaled via manual log10 transform (native Logarithmic ignores imperative min/max)
- [Watchlist] 465-1787_BE-BUG-WATCHLIST: promoteToTracked pending write preserves a mid-flight enable — `enabled:false` now writes on doc create only; the merge omission keeps a `partner-symbol-added` enable that lands inside the read→write window (BUG #1787; QA #2115)

### Added
- [Signal Analytics] 1900-1979-2058_SHARED-IMPL-BACKTEST: ETF as Universe, not sector — ETF_INDUSTRY + virtual ETF_UNIVERSE_TAG (effectiveLists keys on industry 'Exchange Traded Fund'); ETF_SECTOR_OVERRIDES maps 20 sector-tracking funds to real sectors (XLK→TECHNOLOGY, XLF→FINANCIAL SERVICES, …); broad/index/commodity/crypto funds → unclassified (QA #2073 F9)
- [Signal Analytics] 1900-1979-2058_BE-IMPL-BACKTEST: generator joinSymbolAttrs applies ETF_SECTOR_OVERRIDES at attr-join time; committed artifact patched in place (20 symbols remapped, 18 → unclassified, ETF sector gone) (QA #2073 F9)
- [Signal Analytics] 1900-1979-2058_DOCS-BACKTEST: CODE-REVIEW (PASS) + UAT (Complete, QA #2073 — S1–S7 + refinement user-verified; findings F1–F9 resolved in-gate) + changelog
- [Options-Enabled Symbols] 1831-1870_FE-IMPL-OPTIONS: signal-review export + symbol-nav OPTIONS_ENABLED apply branches (Thread #1832, Blueprint #1860) — navSequence gains `OPTIONS_ENABLED → enabled ∩ tracked` (uppercased once per apply, tracked order, untracked enabled dropped; empty mirror → empty pane) with the #1991 derived pick post-filtering (`enabled ∩ tracked ∩ derived`); exportSelectedList gains the `Options enabled` label + optionsEnabledSymbols() mirror resolution + loadOptionsEnabledSymbols() watch-ensure — the named-lookup `?? []` shadow that falsely reported "is empty" is gone (QA #2105)
- [Options-Enabled Symbols] 1831-1870_DOCS-OPTIONS: CODE-REVIEW (PASS — 2 converging passes, 2 minors + 2 nits; in-gate: OPTIONS_ENABLED ∩ derived spec row #1991 deferred) + UAT (Complete, QA #2105 — S1–S4 + refinement user-verified live on /analysis/swings + /signals/review) + changelog
- [Derived List Filters] 1957-1958-1992_FE-IMPL-SYMBOL-FILTERS: chart-view toolbar Window dropdown — derivedGroups/derivedFilter inputs + derivedChange output; page binds the viewportService derived seam (IMPL-FE §Sequence 4)
- [Derived List Filters] 1957-1958-1992_FE-IMPL-SYMBOL-FILTERS: signal-review header Window dropdown + page bindings → facade derived seam; new spec twin (IMPL-FE §Sequence 4)
- [Derived List Filters] 1957-1958-1992_FE-IMPL-SYMBOL-FILTERS: gallery header Window dropdown + gallery-view bindings → facade derived seam (IMPL-FE §Sequence 4)
- [Derived List Filters] 1957-1958-1992_FE-IMPL-SYMBOL-FILTERS: portfolio-gallery header Window dropdown + view bindings; new spec twin; menu-count 2→3 (IMPL-FE §Sequence 4)
- [Derived List Filters] 1957-1958-1992_FE-IMPL-SYMBOL-FILTERS: swing-analysis page spec mock +derivedFilterOptionGroups stub (nav select descoped — #1991 seam dormant)
- [Derived List Filters] 1957-1958-1992_DOCS-SYMBOL-FILTERS: CODE-REVIEW (PASS) + UAT (Complete, QA #2102 — S1–S6 + refinement user-verified; nav select descoped mid-QA) + changelog
- [Watchlist] 465-1787_BE-CHORE-WATCHLIST: promote-clobber verify relay — `watchlist-promote-clobber-1787.ts` 3 dry legs + `--live` prod race (seed+flip+readback+teardown on ZZZTVER1787); run-all/README registration
- [Watchlist] 465-1787_DOCS-WATCHLIST: CODE-REVIEW (PASS — 2 converging passes; 2 nits fixed in-gate, 2 advisories) + UAT (Complete, QA #2115 — S1 3/3 dry, S2 7/7 live prod race, S3 24/24 spec + 27/27 siblings) + changelog


### Changed
- [Watchlist] 465-2077-2087_FE-IMPL-WATCHLIST: rh-select-menu panel `max-height: 320px → 80vh` — list/derived dropdowns grow with content up to ~80% of viewport before scrolling (shared menu — chart-view, gallery, portfolio-v2) (QA #2100)
- [Watchlist] 465-2077-2087_DOCS-WATCHLIST: CODE-REVIEW (PASS) + UAT (Complete, QA #2100) + changelog

### Changed
- [Data Pipeline Maintenance] 1937-2071_BE-CHORE-DATA-PIPELINE: normalizeBarsWithReport — single normalize/classify/warn implementation across the three SA ingest surfaces (sds-worker / symbol-data-backfill OhlcBar mode, symbol-fetch raw mode incl. ip rescue); barRepairEntries shared :h/:l + wick-flag entry computation; backfillRepairsExtra replaces prod-dead barsRepairedPayload; warn payload shapes unchanged (QA #2104)
- [Data Pipeline Maintenance] 1937-2071_BE-CHORE-DATA-PIPELINE: corruption-attribution verify extended — leg 5 pins normalizeBarsWithReport both modes, leg 4 re-anchored to backfillRepairsExtra through the real normalize() path; README row updated
- [Data Pipeline Maintenance] 1937-2071_DOCS-DATA-PIPELINE: CODE-REVIEW (PASS — 3 axes; 1 major + 2 minors fixed in-gate) + UAT (Complete, QA #2104 — S1–S4 automated green incl. delegation audit, S5 live-log check deferred post-deploy) + changelog
- [Gallery Order Ticket View] 743-2074-2094_FE-IMPL-GALLERY-VIEW: selection snap-to-all — GalleryUiStore.toggleCardSelected snaps mode→'all' when the comparison set empties (same invariant as clearSelection; kills the stranded "Selected (0)" pill + the wrong empty-state window) (IMPL-FE §§1–2; review remediation)
- [Gallery Order Ticket View] 743-2074-2094_FE-IMPL-GALLERY-VIEW: select-and-compare UI — per-card checkbox pre-side-badge (+[selected] input + 'select' union member), group selectedKeys passthrough, header Selected(n)/View all/Clear pill panel, page wiring + selection-empty chain lead (IMPL-FE §§3–6)
- [Gallery Order Ticket View] 743-2074-2094_FE-IMPL-GALLERY-VIEW: selection specs — card checkbox presence/bind/emit, group passthrough, header pill states/emits, page wiring + empty-state precedence, facade snap-to-all repopulation (TEST-FE §Card/Group/Header/Page)
- [Gallery Order Ticket View] 743-2074-2094_DOCS-GALLERY-VIEW: CODE-REVIEW (PASS — 3 axes; 3 minors + 2 nits remediated in-gate) + UAT (Complete, QA #2103 — S1–S8 + refinement user-verified) + CONTEXT Card Selection glossary + changelog


## [2026-12-25]

### Added
- [Watchlist Management] 465-2077-2088_BE-IMPL-WATCHLIST: ETF list seed maintainer script — `seed-etf-list.ts`: ETF_SEED 98 plain-ETF entries + validateSeed/buildDocData/resolveUserId seams; merge write with createdAt-once/updatedAt-always; `--dry-run`/`--apply` gate; 15 node:test specs (IMPL-BE §Maintainer script)
- [Watchlist Management] 465-2077-2088_BE-CHORE-WATCHLIST: ETF seed verify relay — `watchlist-etf-seed-2088.ts` 4 legs (seam self-test, live uid discovery, read-back parity, `--apply` write + idempotent rewrite) + run log + run-all/README registration
- [Watchlist Management] 465-2077-2088_DOCS-WATCHLIST: CODE-REVIEW (PASS — 2 converging passes; 2 nits + 1 advisory) + UAT (Complete, QA #2101 — S1–S3 live-verified, S4 user-confirmed ~98-row dropdown, S5 spec-level) + changelog
- [Gallery Order Ticket View] 743-1946-2082_FE-IMPL-GALLERY-VIEW: cross-session papered claims warm — `getSignalTradeClaims$` reads st-paper-trading/trades/items (source=='signal', unbounded by date — ledger is a curated set, claims durable) → `_paperClaims` map (signalDedupeKey → claim for #2007's row join); `warmPaperClaims` session-guarded + replace-on-read + forced on both refresh paths; `mintedSignalIds` = session mints ∪ warmed claims (IMPL via #1946 thread)
- [Gallery Order Ticket View] 743-1946-2082_FE-IMPL-GALLERY-VIEW: Paper-button affordance — reason text on a `.paper-wrap` title carrier (disabled buttons can't fire `title`); papered/no-mintable/actionable states; `hasMintable` via `cardMintKey !== null`; `!occ` guard → snackbar (QA #2099 F1–F3)
- [Gallery Order Ticket View] 743-1946-2082_DOCS-GALLERY-VIEW: CODE-REVIEW (PASS — 3 axes; thermo major: _paperClaims merge→replace-on-read; unbounded-query deviation documented) + UAT (Complete, QA #2099 — S1–S5 + refinement user-verified; F3 disabled-tooltip → .paper-wrap) + changelog
- [Options Trading Support] 942-2034_FE-IMPL-OPTIONS: templateId provenance lifecycle + shared stageable-variant predicate — applyResolved stamps pick provenance on template rounds / clears on param rounds; setParam/editLeg/setLegContract/swapLegSides clear on user mutation (syncParamInputs preserves); isStageableSpreadVariant + STAGEABLE_TEMPLATE_IDS single family predicate (IMPL-FE §3; review majors)
- [Options Trading Support] 942-2034_FE-IMPL-OPTIONS: resolveFromTemplate — variant legs feed shared resolveOptionLegsLive (same leg-list outcome as param builder by construction); resolveRound/draftFromCoord extraction dedups the param scaffold; coords normalized [long,short]; malformed variant → named error/no-fetch (IMPL-FE §3)
- [Options Trading Support] 942-2034_FE-IMPL-OPTIONS: spread-template-list grouped RhSelectMenuComponent dropdown (Call/Put debit-spread groups; catalog order then session variants; Δ/DTE badge; sentinel) + pane Templates pill — dark-launched: pill hidden per QA #2098 F4 (permutation overload), onSubMode('templates') still mounts for one-button re-enable (IMPL-FE §3, F3)
- [Options Trading Support] 942-2034_FE-BUG-OPTIONS: .exp-select 110→160px (full YYYY-MM-DD · NNd label) + .submode-switch align-self:flex-start (pill hugs content) (QA #2098 F2)
- [Options Trading Support] 942-2034_DOCS-OPTIONS: Task #2034 docs — CODE-REVIEW (PASS — 3 axes; in-gate majors: resolve-scaffold dedup, templateId provenance lifecycle, leg-order normalization), UAT (Complete — PASS dark-launched; F1 grouped dropdown, F2 exp-select, F3 ephemeral-variant root cause, F4 feature paused) + changelog

## [2026-12-24]

### Added
- [Watchlist Management] 465-1839_BE-BUG-WATCHLIST: SA contract reconciliation — `ADD_TRACKED_SYMBOL` → `partnerAddTrackedSymbolV2` (as-built `av-proxy-api/docs/partner/add-tracked-symbol-endpoint.md`); `SymbolAddedPayloadV1.status` widened 'ready'|'failed' + `failureReason` (validator accepts failed w/o `availableIntervals`); `handleFailedSymbol` consumer stamps `promotion.status:'rejected'` + `rejectReason` on pending markers only (absent/enrolled/rejected → no-op; no NEW/backfill/run legs); `partnerAddTrackedSymbol_accepted` logs `upstreamStatus`; +7 node:test + 2 jest specs
- [Watchlist Management] 465-1839_DOCS-WATCHLIST: Task #1839 docs — CODE-REVIEW (PASS — 3 axes inline, subagents provider-less; in-gate: `depsFor` merge-sim typecheck pair + narrow-literal spec), UAT (Complete, QA #1849 — S1 V2 URL in prod request logs, S2 pending→enrolled SPOT/VIK, S3 `ZZZZQ` failed→`rejected`/`SYMBOL_NOT_FOUND` 12s, S4 ready-path regression) + SA-REQUEST doc superseded by as-built contract
- [Options-Enabled Symbols] 1831-1869_FE-IMPL-OPTIONS: chart-view OPTIONS_ENABLED apply branches (Thread #1832, Blueprint #1860) — `viewportSymbols` gains `OPTIONS_ENABLED → enabled ∩ tracked` (enabled set uppercased once per apply, pane order = tracked order; empty/unsynced mirror → empty pane, no ALL fallback) + `setActiveSource` lazy tracked-universe load beside NO_MEMBERSHIP/scan; `willLeaveActiveList` gains `OPTIONS_ENABLED → false` (mirror membership is toggle-invariant — the interim empty state ends on chart-view)
- [Options-Enabled Symbols] 1831-1869_DOCS-OPTIONS: CODE-REVIEW (PASS — 2 converging passes, 0 findings) + UAT (Complete, QA #1945 — S1 45/45 spec twins + tsc + 23,872 suite automated; S4/S5 user-confirmed live on `/trading/chart-view`) + changelog
- [Gallery Order Ticket View] 743-2093_DOCS-GALLERY-VIEW: Thread #2074 planning docs — PRD (Approved, #2075), FE IMPL + FE TEST (#2080)
- [Gallery Order Ticket View] 743-2093_FE-IMPL-GALLERY-VIEW: 'select and compare' state engine — `GalleryUiStore` `SelectionMode` + sparse `selectedCards` + `toggleCardSelected`/`setSelectionMode`/`clearSelection`, `resetForPage` exemption (session-scoped); `GalleryFacade` subtract-only predicate inside `_visibleCards` (groups/flat/actioned/cardCount inherit), `selectedKeys`/`selectedCount`/`selectionEmpty`/`selectedAllHidden` computeds + passthroughs; +5 store +11 facade specs (IMPL-FE §1–2; TEST-FE §Store/Facade)
- [Gallery Order Ticket View] 743-2093_DOCS-GALLERY-VIEW: Task #2093 docs — CODE-REVIEW (PASS — 3 axes; 2 minors remediated in-gate: selectedAllHidden dead-key semantics + allFilteredOut precedence docs), UAT (Complete, QA #2097 — S1 regression smoke user-confirmed on `/trading/gallery`, S2/S3 spec-verified; refinement N/A — invisible plumbing)
- [Option Contract Time-Series Viewer] 1243-2048_FE-IMPL-OPTIONS: minted-leg lifecycle + derivable render — `ContractListPositionRow` +`positionStatus`/`closeDate`/`netCost`/`capitalRequired` + `MintedPositionStatus` union (shared/, compile-pins enum↔union drift); minted arm renders type/qty/`@{premium}` badges, first-leg status chip + `· {date}` + `net ±$`, `Und. Close` joined from loaded `underlyingBars`, `DTE` derived, last `Capital` column; Δ/IV/mark/bid/ask/vol/OI stay `—` → join = #2089 (IMPL-FE §7; QA #2081 F1/F2/F4)
- [Option Contract Time-Series Viewer] 1243-2048_FE-BUG-OPTIONS: chooser empty-state flash — `toSignal` `[]` seed made pre-emission indistinguishable from empty; dropped seed → `loading` computed + `dse-spinner` until first emission (QA #2081 F3)
- [Option Contract Time-Series Viewer] 1243-2048_DOCS-OPTIONS: Task #2048 docs — CODE-REVIEW (PASS — 3 axes; in-gate: labels record retype `Record<MintedPositionStatus,string>`, neutral `· {date}`, uppercase pipe, scss merge), UAT (Complete, QA #2081 — S1–S4/S6 + refinement user-confirmed; S5 dropped — deprecated `?list=` path; F1–F4 in-gate, F5 → BUG #2096) + IMPL-FE §7 as-built + changelog

## [2026-12-24]

### Added
- [Watchlist Management] 465-2086_FE-IMPL-WATCHLIST: ETFS system list registration — `SymbolListDef` +`excludeFromActions`/`meta`, `SYSTEM_LIST_KEYS.ETFS` def (label 'ETFs', order 6, nonexclusive), `toDef` carries seed-written fields through the read path, chip row filter suppresses excluded lists; swing-analysis option expectation updated (IMPL-FE §Registry def; IMPL-FE §Chip suppression)
- [Watchlist Management] 465-2086_DOCS-WATCHLIST: Task #2086 docs — CODE-REVIEW (PASS — 3 axes, converged r2; load-bearing `toDef` passthrough finding), UAT (Complete, QA #2091 — S1–S3 user-confirmed on `/trading/chart-view`, S4 spec-level) + PRD/IMPL/TEST thread docs + CONTEXT.md ETF List glossary + changelog
- [Derived List Filters] 1957-1991_FE-IMPL-SYMBOL-FILTERS: chart-view + symbol-nav derived apply — `ChartViewViewportService` +`activeDerived` (root-scoped like `activeSource`) + `derivedFilterOptionGroups` + `viewportSymbols` `resolveSourceSymbols` refactor with shared `resolveDerivedSymbols` post-filter (scans un-narrowed by design); `SwingAnalysisStore` +`navDerivedFilter` → `navSequence` post-filter + `setNavDerivedFilter` jump-to-first via extracted `jumpToSeqStart`; 19 spec rows incl. pick-persistence (IMPL §Apply paths; review in-gate: `trackedSet` hoist, named inner fn, typed mock)
- [Derived List Filters] 1957-1991_DOCS-SYMBOL-FILTERS: Task #1991 docs — CODE-REVIEW (PASS — 3 axes, 2 passes; in-gate: per-element `new Set(tracked)` hoist, IIFE→`resolveSourceSymbols`, `RhSelectOptionGroup`-typed mock, +2 persistence rows; deferred: `OPTIONS_ENABLED ∩ derived` rows → #1869), UAT (Complete, QA #2095 — S1 user-confirmed on `/trading/chart-view`; seam-only, no producer until #1992) + changelog

## [2026-12-23]

### Added
- [Data Pipeline Maintenance] 1937-1955_BE-BUG-DATA-PIPELINE: stored W/M basis repair + standing census audit — `data-pipeline-1955-wm-basis-audit.ts` (leg1 self-test 12 checks FAIL-loud: basis/sentinel/invariant/magnitude/split/stale-suspect; leg2 prod census 942 syms: basis-mismatch/sentinel/magnitude/invariant hard classes + split-ratio/stale-suspect report-only; leg3 emits repair-symbol file + findings JSON); run-all + README registered. Prod remediation executed via existing machinery — 141 flagged: 116 healed by forceFullFetch date-range re-pulls (D 7y/W 7y/M 8y), 53 absurd/sentinel deleted, ~1,200 bars rescaled to daily basis, BK stale June bar fixed; QA-round: pre-window bars (pre-window older than sync lookbacks — union merge preserves them) healed via deep SA pulls (from=1998): 1,090 overwritten + docs extended to full served history (~265k bars), CSM pre-window ×0.5; 3 SA republish events re-corrupted the 7 upstream-still-wrong symbols (APLS/BK/CSM/DISK/DAWN/LQDA/SITM) — audit caught each, re-rescaled; residual list on #1955 = SA-reply payload
- [Data Pipeline Maintenance] 1937-1955_DOCS-DATA-PIPELINE: Task #1955 docs — CODE-REVIEW (PASS — 3 axes; in-gate: stale-suspect report-only class, o/h/l sentinel, per-symbol unverifiable; M2 tight-band investigated+reverted w/ documented drift blind spot), UAT (Complete, QA #2066 — S1–S6 green; S5 user eyeball caught the pre-window seam → deep-pull remediation; stored==SA verified) + CONTEXT.md glossary (Pre-window W/M bars) + changelog
- [Option Contract Time-Series Viewer] 1243-2047_FE-IMPL-OPTIONS: meta-less doc window — `docWindow` computed = `pickDocMeta` {firstDate,lastDate} ?? row min/max `entryDate`; `timeline` consumes it (chunks-tab ticks + span parity for minted docs); labeled provenance (`strategy`/`symbol`/`generated` + `positions lo → hi` minted arm / `window` meta arm — no fabricated picks/misses/grid); `TimelineTick` +`key` (`contractRowKey` — same-openDate track fix) +`dx` same-date fan ±6px (QA #2072 F2/F3); specs ×2 — 45/45 picker (IMPL-FE §5)
- [Option Contract Time-Series Viewer] 1243-2047_DOCS-OPTIONS: Task #2047 docs — CODE-REVIEW (PASS — 3 axes; in-gate: composite tick `track` key), UAT (Complete, QA #2072 — S1–S6 green on `QQQ-IC-30-10-20-20-10-ALL` + `?list=` deep-link regression; F1–F3 findings fixed in-gate: provenance labels, same-date tick fan, `.picker-back` inset — F1 rides #1892's `.picker-back` rule) + IMPL-FE §5 as-builts + changelog
- [Derived List Filters] 1957-1989_FE-IMPL-SYMBOL-FILTERS: group.store `activeDerivedFilter` + `derivedSymbols` intersect — `DERIVED_ANY` default (undefined = no narrowing); pick resolves `new Set(symbolLists()[key] ?? [])` so an absent key narrows to empty not pass-through; threaded into `buildSymbolGroups`/`buildFilteredCandidates` — the signal-review queue, header counts, and `flatFilteredSymbols` nav all ride `list ∩ derived` (IMPL §Apply paths)
- [Derived List Filters] 1957-1989_FE-IMPL-SYMBOL-FILTERS: signal-review.facade derived seam — `activeDerivedFilter`/`derivedFilterOptionGroups` passthroughs + `setActiveDerivedFilter` delegation to the group store; 12 new spec rows (9 intersect + facade delegation/passthrough/`flatSymbols` pin)
- [Derived List Filters] 1957-1989_DOCS-SYMBOL-FILTERS: Task #1989 docs — CODE-REVIEW (PASS — 3 axes, 2 passes; in-gate: ALL/OPTIONS_ENABLED/show-all ∩ derived rows, setter rename, staleness JSDoc), UAT (Complete, QA #2068 — S1 regression smoke user-confirmed, S2 9/9 intersect spec rows) + changelog

- [Options Trading Support] 942-2033_FE-IMPL-OPTIONS: OptionQuote +delta +markPrice/adjustedMarkPrice wire parse (mark priority mirrors BE quoteMark adjusted→mark→last) + `SpreadResolutionService` — feLiveOptionFetchers over RobinhoodMcpClient (chains/paged instruments/quotes), resolveFromParams → shared `resolveOptionLegsLive` → `store.applyResolved`, debounced schedule + seq guard, reset on symbol change, per-leg `no_contract` (IMPL-FE §2, F2)
- [Options Trading Support] 942-2033_FE-IMPL-OPTIONS: spread params sub-mode — extracted `spread-params-form` (call/put + DTE + long/short-Δ grid, deduped resolve error, stale hint, resolved readout w/ strikes + observed Δs + computed width); legs|params switcher; bidirectional sync — `syncParamInputs` silent mutator + pane effect mirrors legs→params (grid-snapped DTE, observed Δs) with untracked compare-read; `maybeResolve` fetches leg quotes → per-leg `Actual · DTE · Δ` row (IMPL-FE §2; QA #2076 F1/F2)
- [Options Trading Support] 942-2033_FE-BUG-OPTIONS: dialog footer clipped on tall content — `.dse-dialog cdk-dialog-container` min-height:0 + overflow-y:auto (all dialogs scroll instead of clip); gallery-ticket-dialog pinned title+footer with scrolling content; ✕ dismiss in title row (QA #2076 F3)
- [Options Trading Support] 942-2033_DOCS-OPTIONS: Task #2033 docs — CODE-REVIEW (PASS — 3 axes, converged r2; in-gate: mark parity, seq-guard spec, debounce cancel, expirations symbol filter, fetchers factory + seams, reset on symbol change), UAT (Complete, QA #2076 — S1–S7 + refinement + regression user-verified; F1–F3 + round-2 untracked-compare fix in-gate) + changelog
- [Derived List Filters] 1957-1990_FE-IMPL-SYMBOL-FILTERS: gallery + portfolio-gallery derived apply + shared `resolveDerivedSymbols` (utils — DERIVED_ANY → undefined, absent key → empty, never pass-through; group.store + both facades unified onto it); page-local `derivedFilter` pick in both UI stores (default `DERIVED_ANY`, `resetForPage`-cleared); facade `derivedSymbols` → `listContext` → `list ∩ derived` on both card surfaces via the #1988 `filterGalleryCards`/`filterPositionCards` seams; `activeDerivedFilter`/`derivedFilterOptionGroups`/`setActiveDerivedFilter` header seam for #1992 (IMPL §Apply paths)
- [Derived List Filters] 1957-1990_DOCS-SYMBOL-FILTERS: Task #1990 docs — CODE-REVIEW (PASS — 3 axes, 2 passes; in-gate: triplicated resolver → shared `resolveDerivedSymbols`, `NO_MEMBERSHIP ∩ derived` + window-not-list rows in both twins, `PositionListContext` annotation; deferred: pick-lifetime asymmetry → #1992), UAT (Complete, QA #2090 — S1/S2 user-confirmed on `/trading/gallery` + `/portfolio-v2`, S3/S4 spec-level 16/16 + 3/3) + changelog
## [2026-12-22]

### Added
- [Options Trading Support] 942-2032_SHARED-IMPL-OPTIONS: legIn execution state on `st-order-tickets` — `StTicketLegInPhase` (pending→longSubmitted→longFilled→shortSubmitted→filled; `failed` = long never fills/terminal, `incomplete` = long filled + short never landed — manual-unwind flag), `StTicketLegExecutionRecord` (per-leg RH orderId = resume-on-reopen anchor), `StTicketLegIn` doc-level field beside brokerOrderId/fillSummary — the F5 leg-in executor's persisted contract (IMPL-SHARED ticket model)
- [Options Trading Support] 942-2032_FE-IMPL-OPTIONS: legIn ticket model + st-mapper round-trip — `OptionOrderTicket.legIn?` + `LegInPhase`/`LegExecutionRecord` aliases; create/patch/hydrate mapping (patch omits legIn — executor-owned once submitted); discriminated `instrumentType` check replaces narrowing cast (review remediation); mapper spec describe block
- [Options Trading Support] 942-2032_FE-IMPL-OPTIONS: spread leg utils + `SpreadOrderStore` — `OptionLegDraft`/`emptySpreadLegs`/`spreadKind` (call|put debit|credit)/`spreadStructureErrors` named violations; `buildSpreadTicket` (OPT-SPR-{CDS|CCS|PDS|PCS} id mint, legIn pending init, card provenance inside runId guard); signalStore legs/params/stale + stageable/structureErrors computed + mutators (`PICK_FIELDS` = contract-identity only, `editLeg` patch excludes contract/source, `swapLegSides` manual-only); specs ×3 (IMPL-FE §1)
- [Options Trading Support] 942-2032_FE-IMPL-OPTIONS: spread-order-pane manual leg builder + single/spread mode switcher — 2-row leg builder (side/type/expiry/strike picks, per-expiration instrumentsSeq resolution, `YYYY-MM-DD · NNd` expiration labels, named-violation list, Stage gated on `stageable()`, OnDestroy destroyed-guard + `discardIfStaged` — the #1017-r2 post-destroy hole closed, swap-sides gated on `manual()`); ticket mode switcher w/ keep-alive DOM + `modeChanged` → dialog `updateSize` (760px / undefined clears via coerceCssPixelValue); local `.pill` chrome removed — global pill-toggle owns the segmented look (UAT refinement); specs: pane render/validate/stage/discard/swap, mode-switch, updateSize
- [Options Trading Support] 942-2032_DOCS-OPTIONS: Task #2032 docs — CODE-REVIEW (PASS — 3 axes converged r2; in-gate: post-destroy write hole, banned `as unknown as` cast, dead `markStale`, PICK_FIELDS scope, `runId!` provenance, per-exp seq, swap-sides affordance, typed handlers, updateSize coverage), UAT (Complete, QA #2064 — S1–S9 user-verified live; 2 refinement findings fixed in-gate: pill double-chrome, expiration DTE labels) + CONTEXT.md glossary (Leg In) + changelog
- [Option Contract Time-Series Viewer] 1243-2046_SHARED-IMPL-OPTIONS: minted row identity — `ContractListPositionRow` +`positionId` (composite selection key's second half) + `legs` relaxed non-empty tuple → `readonly PositionLeg[]` (legs-absent minted rows reach emit for `missing-leg-data`); `contractRowKey(r)` — `${entryDate}#${positionId}` for minted rows, `entryDate` for pick-doc + no-selection rows, persisted `selectionKeys` blobs stay compatible
- [Option Contract Time-Series Viewer] 1243-2046_FE-IMPL-OPTIONS: chooser strategy-instance inventory — `loadInstances$()` replaces the recent-lists registry (uid-scoped, non-deleted, createdAt desc, order verbatim), restricted to `lastFiredAt`-bearing instances (unfired ⇒ zero positions ⇒ pick can only error; prod-verified 13/361); rows render id + runState badge + symbol + variant.name + createdAt; select closes with the `ManageInstance`
- [Option Contract Time-Series Viewer] 1243-2046_FE-IMPL-OPTIONS: instance pick flow — `strategy-position.adapter` mints session rows from `listStrategyPositions$` (OCC-parsed legs, `isTradeSide` side gate, empty-legs rows preserved); `OptionsContractListUi` +`source` + source-branched `contractListDocError`; `onInstancePick` fetches before delegating to `onContractListDoc` — a failed/empty cross-symbol pick never yanks the chart page; shared `listDocReqSeq` invalidates in-flight `?list=`; named error paths
- [Option Contract Time-Series Viewer] 1243-2046_FE-IMPL-OPTIONS: minted row rendering — composite `contractRowKey` through picker `track`/selection/toggle (same-openDate positions select independently), `@empty` "position has no leg data" fallback rows in picker + replay table, `BTO`/`STO` side badges on minted legs (accent-filled STO; `sideLabel` convention shared with the replay table)
- [Option Contract Time-Series Viewer] 1243-2046_DOCS-OPTIONS: Task #2046 docs — CODE-REVIEW (PASS — 3 axes, 2 passes), UAT (Complete, QA #2065 — S1–S12 green, live user-confirmed on real instances), IMPL-FE §4 as-built note + changelog
- [Data Pipeline Maintenance] 1937-2067_FE-CHORE-DATA-PIPELINE: 4th intraday PDR window (1:15 PM PT) in `getNextPdrWindowPt` — SA added a post-close tick (`clockPt=1315`, `-LIVE-1315` runId); windows literal → `[[8,0],[10,0],[12,0],[13,15]] as const` so the run-dashboard "Next PDR" chip/tooltip names the new tick (SDS parser already generic — PRE path is phase-driven, zero BE changes); spec describe added (13:15 resolution, weekday rollover, weekend skip, PDT leg — review in-gate fixes)
- [Data Pipeline Maintenance] 1937-2067_BE-CHORE-DATA-PIPELINE: `StRunIdDoc.startedAt` comment now lists all four PDR ticks (8AM/10AM/12PM/1:15PM) — review in-gate fix
- [Data Pipeline Maintenance] 1937-2067_DOCS-DATA-PIPELINE: Task #2067 docs — MONITORING.md four-tick PRE list + `2026-12-21-MON-LIVE-1315` runId example; DISCUSSION-pdr-driven-pipeline tick-table row + clockPt list + SA cron annotation; CODE-REVIEW (PASS — 3 axes; in-gate: cron table self-contradiction, PDT spec leg, signals.ts comment, `as const`, example date), UAT (Complete, QA #2070 — S1/S2/S5 automated green; S3 12:00–13:14 PT live check + S4 post-SA-deploy `-LIVE-1315` observation deferred) + changelog

- [Gallery Order Ticket View] 743-2006_FE-IMPL-GALLERY-VIEW: shared computed-occurrences seam — `computed-occurrences.ts` (+ spec) moved `pages/symbol-review/` → `utils/` so the gallery card feed and the review pane share one candidate derivation + `SignalOccurrenceLike` shape; `symbol-review.component` import repointed; the four staging utils + `gallery-card-actions` accept `SignalOccurrenceLike` — doc-backed and computed rows both reach ticket staging (IMPL-FE)
- [Gallery Order Ticket View] 743-2006_FE-IMPL-GALLERY-VIEW: lookback enumeration primitives — `signal.service.getSignalSymbolsInRange` (st-signals barDate range → distinct firing symbols); `SymbolHistoryStore` +`clearCache()` and `loadSignalHistory` now runs `enrichClosePrices` (was run-scoped path only — gallery rows + chart markers render closePrice); `gallery-ui.store` `lookbackDays` signal (default 1 — current day is the working view; multi-day is cleanup/retrospection, #2054 UAT)
- [Gallery Order Ticket View] 743-2006_FE-IMPL-GALLERY-VIEW: symbol-grain doc-backed cards + lookback wiring — `buildGalleryCards` one card per symbol with firings merged newest-first; `GalleryOccurrence` rows built from `st-signals` history docs via `galleryOccurrenceFromItem` (QA F1 — replaces the ~432-callable `stGetSymbolIndicatorSeriesV2` fan-out); facade enumerates the SPY trading-day window at the viewed run's marketDate (`tradingDaysWindow`), feeds rows from `SymbolHistoryStore` ≤ windowEnd, `clearCache` on enter/refresh; `filterGalleryCards` gains `windowStart` presence gate (QA F2 — card survives only when its newest matching firing is in-window) + `MAX_VISIBLE_OCCURRENCES=2` display cap (`allOccurrences` stays full for chart dots + ticket matching); header Lookback select (1–5) + view binding; card rows `track` on `occurrenceId`; `cardSignalDots` reads `GalleryOccurrence[]`; staged tickets scope provenance to the displayed direction; Paper picks newest visible mintable
- [Gallery Order Ticket View] 743-2006_DOCS-GALLERY-VIEW: Task #2006 docs — CODE-REVIEW (PASS — all major/critical fixed in-gate, 4205/4205 specs), UAT (Complete, QA #2054 — S1–S8 tester-verified live; F1 doc-backed feed re-point + F2 window-presence gate fixed in-gate; lookback default → 1; scenarios rewritten date-agnostic) + changelog
- [Data Pipeline Maintenance] 1937-2057_BE-IMPL-DATA-PIPELINE: run attribution on `*_bars_repaired` warn-logs — `sds_worker_bars_repaired` gains runId/sequenceRunId/sequence via extracted `makeFetchBars` seam; `BackfillCtx` threads {runId,triggeredBy} into `symbol_data_bars_repaired`/`st_worker`/`symbol_added` callers; `wickFlagEntries` extracted from `normalizeBar` (shared ratio + isFinite guards) + `isFlagEntry` single-sources the -flag@ classifier; m7 gap closed — `symbol_fetch_bars_repaired` on rs-cache ingest (:h/:l structural entries + wick flags, c-preferred basis, {structural,flagged,entries,runId} parity)
- [Data Pipeline Maintenance] 1937-2057_BE-CHORE-DATA-PIPELINE: verify `data-pipeline-2057-corruption-attribution.ts` — 4 offline injected-seam legs (flag-math equivalence, sds_worker run attribution, symbol_fetch wick+structural detection, backfill ctx passthrough); registered run-all + README + companion guide w/ post-deploy log-read check
- [Data Pipeline Maintenance] 1937-2057_DOCS-DATA-PIPELINE: Task #2057 docs — CODE-REVIEW (PASS, 2 passes; in-gate: structural-silence on fetch path, ac-vs-c basis, runId; pipeline consolidation → #2071), UAT (Complete, QA #2069 — S1–S4 automated green, S5/S6 deferred natural-run) + changelog
## [2026-12-19]

### Added
- [Derived List Filters] 1957-1988_FE-IMPL-SYMBOL-FILTERS: `derivedSymbols?` intersect param threaded through the list-filter seam — `shouldShowInListFilter` gains a 6th optional param (gate runs before the `ALL` early-return so intersect narrows every pool; `undefined` = no narrowing, empty set = empty result, uppercase-membership contract documented); `BuildFilteredCandidatesInput`/`BuildSymbolGroupsInput` + `GalleryListContext`/`PositionListContext` carry it; `buildFilteredCandidates`/`buildSymbolGroups`/`filterGalleryCards`/`filterPositionCards` pass `lists.derivedSymbols`; no caller supplies a set yet (first producer is the #1992 dropdown) so shipped behavior is unchanged; intersect specs in all three spec files incl. casing-pin + both exclusion directions
- [Derived List Filters] 1957-1988_DOCS-SYMBOL-FILTERS: Task #1988 docs — CODE-REVIEW (PASS, 2 passes; in-gate: `toUpperCase` hoisted, uppercase-membership contract + `filterPositionCards` JSDoc, spec fixture dedup; param-train refactor deferred/flagged), UAT (Complete, QA #2061 — seam-only; S1–S3 regression smoke user-verified) + changelog
- [Derived List Filters] 1957-1987_FE-IMPL-SYMBOL-FILTERS: Derived-filter vocabulary + derivedFilterOptionGroups — `DERIVED_ANY` sentinel + `DerivedListFilter` type (constants), `DERIVED_FILTER_SENTINEL_OPTIONS` flat-slot options; zw:* groups moved from `filterOptionGroups` to a new `derivedFilterOptionGroups` computed (the second dropdown's data source — control itself is #1992); spec rows updated + new describes; also repairs corrupted fragments HEAD carried from 1dc47825 (duplicate constants imports, duplicate `myLists`/`withMethods`, dangling ternary)
- [Derived List Filters] 1957-1987_DOCS-SYMBOL-FILTERS: Task #1987 docs — CODE-REVIEW (PASS), UAT (Complete, QA #1999), thread planning docs (PRD Approved session-scoped + IMPL/TEST Approved), CONTEXT.md glossary (Derived List Filter) + changelog
- [Paper Trading Infra] 553-1754_DOCS-PAPER-TRADING: Task #1754 docs — CODE-REVIEW (PASS — runIds-union poisoning → finalizedBy* provenance; per-symbol → global sweep; 500-op cap → 400-chunk), UAT (Complete, QA #2022 — S1 39/39 jest, S2 3/3 tsx, S4 DRY+live 14/14) + changelog
- [Data Pipeline Maintenance] 1937-1938_DOCS-DATA-PIPELINE: Task #1938 docs — CODE-REVIEW (PASS — flag-not-clip deviation evidence-documented; 2 majors + minors fixed in-gate: dated flag entries, structural/flagged split, all-shard census, read-error FAIL), UAT (Complete, QA #2025 — S1–S5 green; live SITM/ELVN anomaly healed ~25 min proving heal-on-repull; S6 post-deploy warn-log deferred to natural run) + changelog
- [Options Trading Support] 942-2030_SHARED-IMPL-OPTIONS: Shared live leg-resolution orchestrator — `shared/option-live-resolution.ts` extracted from `signal-expression-fill`'s private `resolveLegLive`: `resolveOptionLegLive` (single leg) + `resolveOptionLegsLive` (multi-leg with cross-leg `excludeContractIds` dedup + per-`{type|dte}` chain cache) over injected `LiveOptionFetchers` (`fetchExpirations`/`fetchInstruments`/`fetchQuotes`) — transport-agnostic so the FE param-resolution path (Thread #2020 task F2) reuses it without RH MCP coupling; `calendarDaysBetween` + `parseNum` canonicalized to `shared/common.ts`; `@options/live-resolution` alias registered (both tsconfigs + jest moduleNameMapper)
- [Options Trading Support] 942-2030_DOCS-OPTIONS: Thread #2020 planning docs + Task #2030 gate docs — PRD (Approved), IMPL/TEST SHARED + FE (Complete), CODE-REVIEW (PASS — dedup hole in fillTicket + third orchestration copy in expression-fill-pass + per-leg refetch waste all remediated in-gate), UAT (Complete, QA #2041 — S1–S6 green: 11/11 shared spec, 56/56 BE regression, tsc + esbuild clean) + CONTEXT.md glossary (Option Spread Order Ticket, Leg Input Mode, Live Leg Resolution) + changelog
- [Options Trading Support] 942-2031_SHARED-IMPL-OPTIONS: Spread live-resolution dry verify script — `options-spread-live-resolution-2031.ts`: runs `resolveOptionLegsLive` against a recorded live-chain fixture (mirrors `signal-expression-fill` LIVE_* blocks) — CDS example (QQQ, long-50Δ/short-40Δ calls DTE-30) resolves 560c/580c proving cross-leg `excludeContractIds` dedup, per-`{type|dte}` fetch-round accounting asserted (one expirations + one quotes round per coordinate, `type=put` fetch), per-leg `no_contract`; fully offline (no credentials/Firestore/writes); run-all + README registered + companion guide
- [Options Trading Support] 942-2031_DOCS-OPTIONS: Task #2031 docs — CODE-REVIEW (PASS — 3 axes clean; in-gate: verbatim-claim corrected, +put-type fetch check, FAIL-detail guard), UAT (Complete, QA #2056 — S1–S6 green: fresh 15/15 run, fixture fidelity diffed, registration verified) + changelog

- [Paper Trading Infra] 553-1975_DOCS-PAPER-TRADING: Task #1975 docs — CODE-REVIEW (PASS — 7 majors fixed in-gate: stTicketId mint floor, writer/service bypasses, strategy-instances builder, screenshot writes, generic scan, verify cwd bug), UAT (Complete, QA #2051 — S1–S5 green, 41/41 verify incl. 34,450-doc live census) + changelog
- [Interpolated OHLC Options] 1852-1891_SHARED-IMPL-MULTI-LEG-SPREAD: `spreadResultToPlottedData` pass-through contract pinned — doc comment corrected to the actual surface (only `PlottedSeriesResponse` fields: string marks/OHLC/bid-ask/greeks verbatim, absent-stays-absent; `legs`/`gaps`/`spreadType`/`debitOrCredit`/`index`/legacy `price` never leak; envelope fields preserved for `chartOhlcDisclaimer` dedupe); spec asserts bid/ask + rho survive verbatim alongside marks/OHLC (UAT F1 sign-convention surface)
- [Interpolated OHLC Options] 1852-1891_FE-IMPL-MULTI-LEG-SPREAD: `loadPlotted` spread branch (Thread #1853, Blueprint #1884) — `isSpreadEntry` narrows `PlottedSpreadEntry` rows into a spreads arm: definitions chunked ≤200 per `partnerSpreadTimeSeriesBatch` request, `results[].index` positional binding back to request slots (record id never on the wire), per-item `spreadResultToPlottedData` normalize into `PlottedSeriesResponse` stored on the record under `spreadRecordKey` — spread chips share the `plottedContracts` map with contract chips; per-item SA errors reject that entry only, progress/remove/clear guards cover spread records; `spread.service` shrunk to the `getSpreadTimeSeriesBatch$` transport seam; `focusPlotted` spread bypass renders stored `record.data` (no partner refetch), `contractData` widened `| PlottedSeriesResponse`, `dte` reads spread meta expiration via `isSpreadMeta`; chips render parsed-meta labels; specs: feature spread arm (chunking/index binding/per-item errors/remove+clear) + option-chart component/dom/generator/list/services union widening
- [Interpolated OHLC Options] 1852-1891_FE-CHORE-MULTI-LEG-SPREAD: verify scripts `multi-leg-spread-1891-*` — `loadplotted-qa` (offline loadPlotted harness: stubbed SA batch through the real store path — record keying, index binding, per-item errors), `leg-net-check` (live SA proof the batch series = long−short, MAE 0.000 over 157 common dates — pins the `series` field as the chart binding), `bounds-check` + `bounds-drill` (UAT F2 reproduction: impossible nets like −189 on a 30-wide vertical traced to SA 0.01 placeholder leg prints on missing-data dates); read-only SA calls, no run-all/README registration (ad-hoc QA probes)
- [Interpolated OHLC Options] 1852-1891_DOCS-MULTI-LEG-SPREAD: Task #1891 docs — CODE-REVIEW (PASS — axes converged; sign-axis shim + canonicalizer attempts fully reverted, SA cost-to-close convention accepted as-is), UAT (Complete, QA #1940 — S1–S9 + refinement user-verified live; F1/F2 upstream-open, F3 co-plot gap + F4 missing startDate deferred to #1243/#1994, strategy-lists lineage → #1963) + changelog
- [Option Contract Time-Series Viewer] 1243-2044_SHARED-IMPL-OPTIONS: `MintedOptionLeg` joins `PositionLeg` — ledger-minted strategy-instance legs carry real fields only (contractId/optionType/side/strike/expiration/openDate + optional closeDate/quantity/premium/outcome), `minted:true` discriminator + `PositionOptionLeg.minted?: never` mutual exclusion + `isMintedOptionLeg` guard; `positionLegsToSpread` re-widened so minted legs classify identically (parity pinned by `toEqual` specs incl. order-independence + quantity>1)
- [Option Contract Time-Series Viewer] 1243-2044_FE-IMPL-OPTIONS: minted render arms in both contract-list tables — canonical `pickDocLeg`/`mintedLeg`/`stockLeg` narrowing in `contract-list-emit.util` bound via `@if as` (strictTemplates-required pull-forward from FE-4); minted rows render real fields + `—` snapshot cells, no repeat badge; DOM specs added at QA
- [Option Contract Time-Series Viewer] 1243-2044_DOCS-OPTIONS: SH-1 docs — CODE-REVIEW (PASS — trio dedup, repeat badge, TEST specs fixed in-gate; `legMetas` source-branch deferred to #2047), UAT (Complete, QA #2052 — S1–S6 green) + thread planning docs (PRD Approved, IMPL/TEST-SHARED Complete) + changelog
- [Option Contract Time-Series Viewer] 1243-2045_FE-IMPL-OPTIONS: minted-row emit — minted legs' `closeDate` joins emitted `markerDates` (closed position marks open→close on both contract and spread arms); `legs`-absent/empty rows bucket to a named `missing-leg-data` rejection instead of throwing — `RejectedReason` + exhaustive `rejectionReasonLabel` case ('position has no leg data'); `singleOptionLeg`/`legsSignature` degrade-not-throw guards; specs: marker ×3, malformed rows, pick-doc regression pin, label assert
- [Option Contract Time-Series Viewer] 1243-2045_DOCS-OPTIONS: Task #2045 docs — CODE-REVIEW (PASS — in-gate: factory dedup, toMatchObject idiom, label spec; `closeDate <= expiration` verified by construction), UAT (Complete, QA #2062 — S1–S5 spec-level green; live-visual deferred to #2048), IMPL-FE §6 as-built note + changelog
- [Trading Indicator Library] 261-2017_BE-IMPL-INDICATOR-LIB: post-deploy emit-all-candidates census verify script — `indicator-lib-2017-emit-all-candidates.ts`: offline self-test (suppressed-class LONG/SHORT fixtures still emit stamped records through the real emit path — FAIL-loud on a revert; enum-boundary pin for StSignalDirection vs persisted TradeSide) + per-symbol recompute (D/W/2D, same normalize/fold/detect + ibsFilterFromConfig ctx as nightly execute()) + st-signals census (SINCE marketDate window, PT-date default, TR-family filter, per-(tf,barDate) persisted==emitted∪suppressed parity on stamped groups, mutable last-bar deferral, ibsVersion stamp audit, would-be-suppressed count via direction+ibs+T); EXPECT_LIVE=1 post-deploy assertion mode; run-all + README registered; 15/15 green
- [Trading Indicator Library] 261-2017_DOCS-INDICATOR-LIB: Task #2017 docs — CODE-REVIEW (PASS — 1 critical fixed in-gate: direction-case enum mismatch deadened the suppressible census; + PT SINCE, TR-family filter, mutable-bar deferral, tightened EXPECT_LIVE bound), UAT (Complete, QA #2053 — S1–S6 green incl. EXPECT_LIVE pre-deploy FAIL-loud proof) + changelog
- [Signal Analytics] 1900-1982_FE-IMPL-BACKTEST: FE signal-type filter surface (Thread #1969, Blueprint #1979) — `filterOptions().signalTypes` built from the v2 artifact's `signalTypes` registry snapshot ({id value, label display}) plus a `row.t` scan that appends unregistered ids as raw-id fallbacks (a data bug can't hide a type); fifth `mat-select multiple` ("Signal type", `filter-signaltypes` testid) between Universe and Overlay — id values / label display, same `.field` chrome as the four dims; zero component-ts changes (`FilterDim = keyof SignalHistogramFilter` admits the key, so `selectedFilters`/`onFilterSelect`/`setFilters` route it generically); type stays filter-only (`STACK_DIM_PRIORITY` untouched); specs: options source + unregistered fallback, V1/V2-only narrowing, V2∩TECHNOLOGY AND, OR-both=merged, empty=merged, stacking-stays-null, drill-down respects filter, select wiring; 51/51 histogram + 24,819/24,819 full suite
- [Signal Analytics] 1900-1982_DOCS-BACKTEST: Task #1982 docs — IMPL/TEST-BACKTEST-FE (Complete), CODE-REVIEW (PASS — 3 axes; in-gate: stale `filterOptions` comment, +V2∩TECHNOLOGY AND spec, unregistered-id filtering leg, V1-only narrowing, literal `version:1` stale-asset fixture), UAT (Complete, QA #2055 — S1–S6 + refinement user-verified live; findings routed: #2058 zero-day axis BUG, #2059 member-color churn CHORE, #2060 daily artifact refresh FEATURE) + changelog
### Changed
- [Paper Trading Infra] 553-1975_SHARED-CHORE-PAPER-TRADING: doc-id floor generalized — `assertStDocId` canonical home moved to `st-ids.ts` (leaf module, kills the st-ids→st-collections→paper-trading-ids cycle) + `stTicketId` floors its id segment (`liv_undefined` composite-mint class no path floor could see); floor on 9 existing builders + 3 new: `stStrategyInstanceDocPath`, `stPositionGroupDocPath`, `stSymbolListDocPath` (composite uid_listKey); analysis{Dataset,Slice}DocPath via guarded stPaperTradingDocPath + analysisDatasetGcsPath floored (GCS ghost-object class); refuse-table spec 14 builders × 9 bad ids
- [Paper Trading Infra] 553-1975_BE-CHORE-PAPER-TRADING: every `.doc(id)` bypass routed through floored builders — order-ticket writer ×4, position-group writer ×4, strategyInstanceRef, screenshots index writes ×2, analysis writers ×6, symbol-list composites ×2, purge gid assert; 8 `{...data, id: snap.id}` id-stamp flips (repository ×6, stats ×1, position-repo ×2); verify script `paper-trading-1975-doc-id-floor` — 40 DRY pins incl. GENERIC bare-param-interpolation scan (future unfloored builders fail without a named pin) + --live census 34,450 docs / 0 garbage ids
- [Paper Trading Infra] 553-1975_FE-CHORE-PAPER-TRADING: FE doc() call sites routed — analysis.service ×6 (2-arg doc(fs,path) form), order-ticket.service ×5, strategy-builder ×4, strategy-manage ×2 → shared floored builders; service specs assert resolved full paths
- [Trading Indicator Library] 261-2016_BE-IMPL-INDICATOR-LIB: Emit all signal candidates — `emitZoneSignals` persists `emitted ∪ suppressed` (index-sorted) instead of emitted-only; suppression becomes display-only classification (dotMarkers `{emitted,suppressed}` + ghost dots unchanged, FE/Pine parity intact); `toZoneSignal` stamps `indicators.ibsVersion = IBS_ALGO_VERSION` (@st/ibs) unconditionally so a doc's ibs stays interpretable after computeIbs semantics change; suppressed docs carry their failing `indicators.ibs` — no verdict field per PRD; callers widen automatically (detectAllStTrendRiderSignals, detectAllZoneZeroCrossSignals, detectLastBarSignals → strategy + replay paths); forward-only, historical corpus stays emitted-only
- [Trading Indicator Library] 261-2016_DOCS-INDICATOR-LIB: Task #2016 docs — IMPL/TEST-BE (Complete), CODE-REVIEW (PASS — 2 majors dispositioned: stale emission-only comments + vacuous bound legs fixed in-gate; `ibsThreshold` verdict-recovery flagged to user), UAT (Complete, QA #2040 — S1–S5 green incl. live emit-seam probe) + changelog
- [Options Trading Support] 942-2030_BE-IMPL-OPTIONS: Fill passes re-pointed to shared leg resolution — `signal-expression-fill` live branch resolves per-ticket legs via `resolveOptionLegsLive` (per-ticket hoisted fetchers; closes the two-legs-same-contract dedup hole the per-leg loop had); `expression-fill-pass`'s `selectContract` (a third verbatim orchestration copy) deleted → `resolveOptionLegLive` with template-signed delta; `liveOptionFetchers(callTool)` adapter in `rh-mcp-shapes` kills per-callsite wiring; `pt-date-utils` re-exports the canonical `calendarDaysBetween`; behavior-identical by regression (56/56 pass)

### Fixed
- [Paper Trading Infra] 553-1754_BE-BUG-PAPER-TRADING: Global nightly finalize sweep — `st-signals` INTERIM docs stuck forever (pipeline detects on last bar only; nothing re-touches a doc after its bar closes → 10.8k+ stale, growing daily); `finalizeClosedPeriodSignals` runs once per nightly trigger in `startStRun`, flips every INTERIM whose `stSignalPeriodClosed` (pure calendar check: D/2D by day, W via weekKey, M by month) → CONFIRMED with `finalizedByRunId`/`finalizedAt` provenance (runIds untouched — array-contains consumers like auto-paper getSignals stay detection-scoped), 400-op chunking, `SignalFinalizeDb` injectable seam, prod-write guard; malformed/undecidable docs counted not thrown; heals the stale corpus on the first post-deploy nightly run
- [Data Pipeline Maintenance] 1937-1938_BE-BUG-DATA-PIPELINE: `normalizeBar` wick sanity — SA's partner feed served corrupt `h`/`l` values (TTMI h=126.5 vs c=63.79, +98% upper wick) that propagated silently into stored symbol-data; structural impossibles (`h<max(o,c)`, `l>min(o,c)`) now repair to the bar's own body and implausible wicks (>1.5x body) flag via a `repairs` sink (`d:h-flag@Nx`) into `sds_worker_bars_repaired`/`symbol_data_backfill_bars_repaired` warn-logs with split structural/flagged counts — flag-never-clip (a real 2.5x wick exists: VTYX 2026-01-06, upstream-verified); new verify script `data-pipeline-1938-wick-sanity` runs a full-history census (all daily year-shards + weekly/all + monthly/all, 942 symbols) gating >50% daily wicks outside upstream-verified `KNOWN_REAL_SPIKES` and heal-windowed `KNOWN_UPSTREAM_ANOMALIES`

## [2026-12-18]

### Added
- [Gallery Order Ticket View] 743-2005_BE-IMPL-GALLERY-VIEW: Action-day entry basis in `backfillSignalTrade` (Thread #1946, Blueprint #2010) — `entryAsOf: 'action-day'` resolves entry via `lastBarIdxOnOrBefore(bars, marketDate)` (weekend click → Friday's close); `entryDate` keys `fill.date`/`daysHeld`/staged-drain while provenance keeps the firing; `postEntryBars` bounds the walk + resume audit at marketDate; resume keys on `seededEntry.date` (ledger truth); `entryDate < signalBarDate` refuses time-inverted trades; cohort shares the basis (group `idDate` + expression `terms.signalDate`); callable normalization propagates + validates `entryAsOf` (in-gate fix); absorbs #1754's interim-admit entry gate; 67/67 spec, 657/657 relay, verify 13/13
- [Gallery Order Ticket View] 743-2005_DOCS-DOCS-GALLERY-VIEW: Task #2005 docs — IMPL/TEST-BE (Complete), CODE-REVIEW (PASS — cohort basis split + group idDate + ledger-truth resume + pre-signal guard fixed in-gate), UAT (Complete, QA #2039 — S1–S7 green, verify 13/13) + changelog
- [Portfolio Dashboard] 219-953_FE-IMPL-PORTFOLIO: position card actions + open-orders popup — 5th `Orders (N)` action per card opens a non-modal read-only popup (hover + keyboard focus, Escape to close) listing live open orders classified by the protection badge's own predicate (`STOP @ trigger · qty`, `STOP LIMIT`, `TYPE SIDE qty @ price`, `No open orders` empty state); Close opens the v1 close dialog on `{position, currentPrice, accountNumber}`; Stop opens add mode on unprotected cards, update mode on protected ones (updatable-candidate filtered), confirm reconciles orders silently in place (no spinner, #1397 contract); Add/Detail disabled with "coming soon" tooltips; actions no-op on vanished positions, disable during refresh; grouped mode forwards cardAction; facade seams `equityPositionFor`/`updatableStops`/`peakContext`/`reconcileOrders` extracted for the view
- [Portfolio Dashboard] 219-953_DOCS-PORTFOLIO: Task #953 docs — IMPL (Complete, as-built §7), CODE-REVIEW (PASS — F-1 fractional-stop finding surfaced + fixed in-gate, a11y popup pairing + NG8109 signal-invocation fixes), UAT (Complete, QA #2002 — S1–S12 user-verified live via a real BTSG stop_market order @ $62.36 GTC) + changelog

### Changed
- [Portfolio Dashboard] 219-953_FE-REFACTOR-PORTFOLIO: `peakContextFor` extracted to shared `position-peak.util` — v1 `portfolio-dashboard` delegates to it; the position card consumes the same 52-week-high / protective-stop context for its peak badge

### Fixed
- [Portfolio Dashboard] 219-953_FE-BUG-PORTFOLIO: whole-share stop gate surfaced on fractional positions — shared `stop-loss-form` `quantityNote` renders `<1 sh` → "Stop orders require whole shares — this position holds X", fractional ≥1 → "Stop covers N of X shares", 0 → "No shares to protect"; dialog passes raw `formQuantity` (ticket-bound `quantity` stays truncated per spec); resolves the silent dead-end found in QA (F-1) where SNDK's Stop button appeared to do nothing — the broker refuses fractional stop orders and the UI now explains why

## [2026-12-18]

### Added
- [Signal Analytics] 1900-1981_BE-IMPL-BACKTEST: v2 histogram asset regenerated + committed (Thread #1969, Blueprint #1978) — `src/assets/data/signal-histogram.json` rewritten by the live generator run (read-only, tmp+rename): 75,051 deduped rows from 94,951 emitted → 19,900 co-fired rows carrying `t:["D_ST_TREND_RIDER_V1","D_ST_TREND_RIDER_V2"]` (V1-only 30,265 / V2-only 24,886), `version: 2`, `signalTypes` registry snapshot, range 2019-08-19 → 2026-12-16; `universe.union` contract-declared (review fix — field shipped in the v1 asset but was never typed; added to `SignalHistogramArtifact.universe`, `assembleArtifact` param, and all construct sites); `1921-generate` verify extended for v2 (per-row sorted non-empty `t`, registry deep-equals, co-fire census, unregistered-id gate); legacy verify scripts repaired under the required-`t` contract (1919 literals + `signalTypes`/`union` + version pin 1→2; 1920 literals + `t`-union assert); 81/81 histogram specs + 24,616/24,616 full suite
- [Signal Analytics] 1900-1981_DOCS-BACKTEST: Task #1981 docs — IMPL/TEST-BACKTEST-BE (Complete — regen + verify scope), CODE-REVIEW (PASS — `union` contract drift + unregistered-id error detail fixed in-gate), UAT (Complete, QA #2024 — S1–S6 green, 16/16 tsx asset checks, verify ×3 live green) + verify-guide v2 numbers + CONTEXT.md glossary (Canonical signal-type id, Co-fire set) + changelog

## [2026-12-17]

### Added
- [Trading Indicator Library] 261-1827_FE-IMPL-INDICATOR-LIB: '2D' type plumbing — SignalTimeframe.TWO_DAY='2D' (matches #1823 st-signals doc values so the strict parser accepts them), CardChartTimeframe widened, isSignalTimeframe accepts '2D', DEFAULT_CHART_INTERVALS += ChartInterval.TWO_DAY (request opts into intervals.twoDay per #1824 contract)
- [Trading Indicator Library] 261-1827_FE-IMPL-INDICATOR-LIB: chart-indicators 2D extras bundle — createExtrasSignals optional 3rd twoDayIntervalData arg (weekly-HTF window + emitted/suppressed dot families on the 2D block), ExtrasSignals.byLane per-lane ChartExtras pick collapses the lane ternary replication, RESPONSE_INTERVAL_KEY hoisted + barrel re-export (single 'two-day'->'twoDay' spelling bridge)
- [Trading Indicator Library] 261-1827_FE-IMPL-INDICATOR-LIB: signal-detail 2D extras arm — twoDayIntervalData computed, start-anchored full-series fold join on pair end-dates, triggerBandsIntervalData wrong-slot arg fixed (undefined), dotDispositions doc corrected
- [Trading Indicator Library] 261-1827_FE-IMPL-INDICATOR-LIB: quick-charts 4th "2-Day" cell — Daily -> 2-Day -> Weekly -> Monthly order, full-series fold, TWO_DAY-stamped config + extras
- [Trading Indicator Library] 261-1827_FE-IMPL-INDICATOR-LIB: gallery card 2D lane — LocalBarReadService.getAllDailyBars$ full-history read across all year shards (start-anchored fold contract), lazy twoDayBars store slot (ensureTwoDayBars fold-once/dedupe/error-isolated), LANE descriptor + byLane, header Chart:2D pill + per-card chips
- [Trading Indicator Library] 261-1827_DOCS-INDICATOR-LIB: Task #1827 docs — CODE-REVIEW (PASS — 3 majors + 4 minors fixed in-gate: windowed-fold vs full-series contract, lane ternary replication, triggerBands wrong-slot) + UAT (Complete, QA #2003 — S1-S6 + refinement user-verified post-deploy; B-1 stale-prod-functions blocker found + resolved) + changelog

## [2026-12-16]

### Added
- [Trading Indicator Library] 261-2015_SHARED-IMPL-INDICATOR-LIB: `IBS_ALGO_VERSION` provenance export (Thread #1996, Blueprint #2013) — algorithm-version scalar stamped on `st-signals` docs as `indicators.ibsVersion` by the follow-on BE emit task (#2016), so a doc's `ibs` stays interpretable after computeIbs semantics change; bump rule documented on the export; spec pin via `@st/ibs` alias (=== 1, positive integer); verify script `indicator-lib-2015-ibs-algo-version` (5/5 — functions-tsconfig alias resolution + value contract + computeIbs smoke, read-only); 28/28 st-ibs specs + 24,532/24,532 full suite
- [Trading Indicator Library] 261-2015_DOCS-INDICATOR-LIB: Task #2015 + Thread #1996 docs — PRD (Approved — emit all signal candidates, suppression deferred to display classification, ibs + ibsVersion provenance, no verdict field), IMPL/TEST ×2 areas (SHARED Complete; BE Draft pending #2016/#2017), CODE-REVIEW (PASS — 1 minor + 2 nits fixed in-gate), UAT (Complete, QA #2019 — S1–S4 command-line green) + CONTEXT.md IBS entries rewritten for display-only suppression + changelog
- [Gallery Order Ticket View] 743-2004_SHARED-IMPL-GALLERY-VIEW: `SignalPick.entryAsOf` entry-basis contract (Thread #1946, Blueprint #2009) — `SignalEntryAsOf` union (`'signal-bar' | 'action-day'`) + optional request-only field (never persisted — `signalBarDate` + entry fill date carry the truth); `signalPickFromReviewOccurrence` propagates the basis instead of stripping it (review fix — the FE→mint bridge would have silently dropped it for gallery lookback mints); `GeneratePaperSignalTradesRequest` doc refreshed; 31/31 contract spec + 24,531/24,531 full suite
- [Gallery Order Ticket View] 743-2004_DOCS-DOCS-GALLERY-VIEW: Thread #1946 docs — PRD (Approved — 1–5 day lookback, one-card-per-symbol, dot-click pick, computed occurrences, direction-scoped PG exclusion, action-day mint), IMPL/TEST ×3 areas (SHARED Complete; BE/FE Draft pending their tasks), CODE-REVIEW (PASS — bridge strip + stale request doc + tautological pin fixed in-gate), UAT (Complete, QA #2018) + changelog + `Entry Basis` glossary term
- [Signal Analytics] 1900-1980_SHARED-IMPL-BACKTEST: artifact v2 contract + `signalTypes` filter dim (Thread #1969, Blueprint #1977) — `SignalHistogramRow.t: string[]` sorted co-fire set (V1+V2 same-day collapses to one row carrying both ids — `dedupeSignals` unions `t` on (s|d|dir)); `SignalHistogramArtifact.signalTypes` readonly registry snapshot + `version` 1→2 (stale v1 assets fail the guard rather than silently lacking the field); `SIGNAL_HISTOGRAM_TYPES` (`D_ST_TREND_RIDER_V1/V2` → `Trend Rider V1/V2`) + `SignalHistogramTypeId` + `signalTypeId()` (strips trailing `_(LONG|SHORT)$` only — TR-family default; mid-string-direction families register explicit ids); `SignalHistogramFilter.signalTypes` OR-within-selection dim gated before `attrsFor` in `aggregateSignalRows` + `aggregateSignalRowsByMember` (empty/undefined = merged view; unregistered ids still filter — registry is display metadata, not a gate); generator emits `t: [signalTypeId(sig.signalType)]` (id from the emitted signalType, not the loop variable); BE emit files ride in the same commit — required `t` makes non-t row literals unconstructable; 58/58 touched specs + 24,381/24,381 full suite
- [Signal Analytics] 1900-1980_DOCS-BACKTEST: Task #1980 + Thread #1969 docs — PRD (Approved — co-fire `t[]`, interval-namespaced ids, snapshot registry, OR/AND semantics, v1→v2 train), IMPL/TEST ×3 areas (SHARED Complete; BE IMPL carries post-#1980 scope note — emit/merge moved, regen remains), CODE-REVIEW (PASS — dedupe `t`-loss critical + emit gap major fixed in-gate), UAT (Complete, QA #2000 — S1–S6 green, 24/24 tsx checks) + changelog
- [Data Pipeline Maintenance] 1937-1998_DOCS-DATA-PIPELINE: Task #1998 docs — CODE-REVIEW (PASS — 3 axes; `--fresh-within` NaN bypass + dead exports + dom/month cadence pin fixed in-gate), UAT (Complete, QA #2001 — S1–S4 green; S5 post-deploy live-fire deferred to natural run) + changelog

### Fixed
- [Data Pipeline Maintenance] 1937-1998_BE-BUG-DATA-PIPELINE: `stOverviewSyncWeekly` moved to Sunday 12:00 UTC — it fired 6:00 UTC (1–2 AM ET), ~3–4h before SA's Sunday 5 AM ET Alpha Vantage fundamentals refresh, so every weekly pull read pre-refresh data and `st-symbols` profiles stayed a full cycle stale; schedule extracted to `OVERVIEW_SYNC_WEEKLY_SCHEDULE` pinned by a Sunday / plain-weekly-cadence / post-10:00-UTC invariant spec; new verify script `data-pipeline-1998-overview-freshness` (prod census, tolerated DISK/HBMX/LAZR provider gaps + BRK.B/CSM/IPG/KMEM never-fetchable, `--fresh-within` post-pull proof); remediation pull executed — 931/938 enabled docs refreshed from SA's catch-up backfill

## [2026-12-14]

### Removed
- [Paper Trading Infra] 553-1768_BE-CHORE-PAPER-TRADING: `getSignalReviewBundle` + `listOccurrences` + `SignalReviewOccurrence` retired (Thread #1117, Blueprint #1647) — the symbol-review pane has ridden `openSignalReview` (computed occurrences + claims join + `lastOpenedAt` stamp) exclusively since #1759; deleted the handler + `onCall` export + prod dep wiring, `SignalReviewOccurrence`/bundle req-res contracts, `CallableName` entry + parity pin, ~170 spec lines; zero live consumers at delete time (verified 3-way sweep); the deployed callable leaves prod on next `firebase deploy --only functions`
- [Paper Trading Infra] 553-1768_BE-CHORE-PAPER-TRADING: signal-review verify scripts follow the retirement — 1650 rewritten queue-only (PRIMARY∪SECONDARY dedupe + lastDailySignalDate/lastOpenedAt merge + ownerUid failed-precondition, 4 checks); 1649 fixtures retyped to live `SignalReviewComputedOccurrence` + `PaperTradeStatus.OPEN` (was `'OPEN' as never`); "server-side join" → "claims join" phrasing; dead fixture machinery removed

### Fixed
- [Paper Trading Infra] 553-1774_BE-BUG-PAPER-TRADING: 'undefined'-id ghost doc in `st-paper-trading/trades/items` — `markPositionSettled` read `snap.data() as PaperTrade` raw while stored docs never persist `id` (the doc id IS the id) → `trade.id === undefined` on every terminal settlement → the screenshot-capture carrier path minted `trades/items/undefined` and each position-closed capture overwrote the same ghost doc's ledger key; `id: snap.id` stamped LAST at the six raw-read sites (markPositionSettled/markPositionLegs/markHeldSharesPosition/acctSnap — position-repository; appendFill/updateVariantRun — repository) so a hypothetical stored `id` can never shadow it; new `assertStDocId` floor on `stPaperTradingDocPath` + `paperTradingDocPathFor` (every paper-trading doc path funnels through them) refuses non-string/blank/'undefined'/'null'/'NaN'/'[object Object]'/'/'-bearing ids — loud refusal replacing silent ghost writes; ghost doc deleted from prod (census: 370 docs, 0 bad ids); sibling-builder generalization tracked as #1975; 32/32 jest + 533/539 tsx (6 foreign fails)
- [Data Pipeline Maintenance] 1937-1965_BE-BUG-DATA-PIPELINE: rs-symbol-cache/pairs zero-value guard — the parallel ingest surface now shares `MIN_VALID_PRICE`/`isValidPrice` (0.01 floor) with the #1955 symbol-data guard; `fetchDailyBarsRange` drops bars where neither `effectiveClose` nor `ip` is a usable price (`symbol_fetch_bars_dropped` warn) with `ac`/`ip` rescue; new `webhooks/rs-bars.ts` helpers (`effectiveClose` validity-gated ac→c — no placeholder shadowing, `findPrevTradingBar/Close` skip-to-last-real-close, `pctByDay` no phantom entries, `lastPctWindow` skips no-data days instead of fabricated flat slots, `isWeekendDay`) replace the three local copies in `rs-series`/`pairs-writer`/`symbol-fetch`; `getPairDailyBars` DTO never emits a sub-penny close (`close_rescued_ac`/`close_invalid` issues); `st-trend-rider normalizeBars` gains validity filter + o/h/l close-fallback; `persistWarning` takes the prod-write guard (seam-reachable default — #1855 shape); 137/137 test:sds + 24,096 jest green

### Added
- [Two-Day Bars] 261-1825_BE-IMPL-INDICATOR-LIB: auto-paper ingest whitelist admits `2D_*` signals (Thread #1086, Blueprint #1818) — `MINTABLE_SIGNAL_TYPE_RE` → `/^(D|2D)_ST_TREND_RIDER_V(\d+)_(LONG|SHORT)$/` (m[1]=timeframe/m[2]=V#/m[3]=side; both `.exec()` consumers updated); `signalTradeDesc` mints `EQV{n}{L|S}2D` — the same-barDate twin collision guard (pair bars end-date on daily bars); `AUTO_PAPER_DEFAULT_SIGNAL_TYPES` = 8 types; `synthesizeComputedSignal` derives timeframe from m[1]; +specs (44/44 ids, D/2D twin-mint leg); verify script paper-trading-1825-2d-ingest-whitelist 10/10 live incl. SKIP_LIVE offline mode + post-deploy *2D artifact scan
- [Two-Day Bars] 261-1825_DOCS-INDICATOR-LIB: Task #1825 docs — CODE-REVIEW (PASS — 3 axes; in-gate fixes: SKIP_LIVE hatch, typed fill stub, stale docstring; deferred MINOR: analysis SIGNAL_TYPES still D-only — Topic #553 surface), UAT (Complete, QA #1993 — S1–S5 green; S4 post-deploy artifact scan scripted) + changelog
- [Paper Trading Infra] 553-1774_DOCS-PAPER-TRADING: Task #1774 docs — CODE-REVIEW (PASS — 3 axes; in-gate fixes: snap.id-last stamp ordering vs the repo's id-first idiom, 5 latent raw-read stamps, guard widened to 'NaN'/whitespace/'[object Object]' inputs; sibling-builder floor → follow-up #1975), UAT (Complete, QA #1976 — S1–S4 green: ghost doc absent, 370-doc census clean, 9/9 bad inputs throw, stamped→real path; S5 post-deploy deferred) + changelog
- [Paper Trading Infra] 553-1768_DOCS-PAPER-TRADING: Task #1768 docs — CODE-REVIEW (PASS — 3 axes; in-gate fixes: `SignalReviewQueueDeps` Pick narrowing, companion-doc rewrite of a false "designed prod write" claim, dead fixture machinery, `PaperTradeStatus.OPEN` replacing `'OPEN' as never`), UAT (Complete, QA #1960 — S1–S5 green incl. live network-tab proof the pane never calls the bundle) + changelog
- [Data Pipeline Maintenance] 1937-1965_DOCS-DATA-PIPELINE: Task #1965 docs — CODE-REVIEW (PASS — 3 axes; 4 majors fixed in-gate: persistWarning prod-write guard, chart-DTO sub-penny close, lastPctWindow fabricated-0 rank slot, ac-placeholder shadowing; scope Q on rs-canonical-engine gates flagged), UAT (Complete, QA #1967 — S1–S4 green; S5 post-deploy deferred to natural run) + verify script data-pipeline-1965-rs-cache-placeholders + changelog
- [Two-Day Bars] 261-1824_SHARED-IMPL-INDICATOR-LIB: `ChartInterval.TWO_DAY = 'twoDay'` — opt-in request member whose wire value IS the `intervals.twoDay` response key `filterResponse` indexes by; enum docstring documents the three-way spelling ('twoDay' wire / 'two-day' FE ChartIntervalKey / '2D' signal-type, #1827 bridge); `DEFAULT_INTERVALS` unchanged
- [Two-Day Bars] 261-1824_BE-IMPL-INDICATOR-LIB: `generateSymbolSignals` twoDay response block + 2D dotMarkers (Thread #1086, Blueprint #1818) — `computeSymbolIndicatorSeries` folds the FULL daily series via `aggregateDailyToTwoDay` (start-anchored, end-dated — #1820 conformance) and emits `intervals.twoDay` (all five families, signals, partitioned `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` dotMarkers, triggerBands, weekly HTF); `generateSymbolSignals` → `{data,bars}` map + `ZONE_ATTACH_PLAN` table, uniform ≥45 LTF / ≥30 HTF gate; opt-in `includeTwoDay` wired to `requestedIntervals` — unrequested calls pay nothing; nightly doc writes untouched (#1823); 20-leg spec + verify script 36/36 live on SPY/QQQ/MSFT
- [Two-Day Bars] 261-1824_FE-IMPL-INDICATOR-LIB: `SymbolIndicatorSeriesResponse.intervals.twoDay?: IntervalData` mirror slot — declared ahead of #1827's joins
- [Two-Day Bars] 261-1824_DOCS-INDICATOR-LIB: Task #1824 docs — CODE-REVIEW (PASS — 3 axes; 4 thermo majors + 2 spec gaps fixed in-gate: includeTwoDay opt-in, ZONE_ATTACH_PLAN refactor, FE mirror, non-empty pins), UAT (Complete, QA #1968 — S1–S5 green; S6 post-deploy wire leg scripted) + changelog
- [Two-Day Bars] 261-1823_BE-IMPL-INDICATOR-LIB: Nightly `2D_*` st-signals emission + `lastTwoDay*` gate fields (Thread #1086, Blueprint #1818) — `st-trend-rider.strategy` `execute()` gains the 2D arm: raw field-mapped fold (count-preserving → pairing identical to FE/#1824) via shared `aggregateDailyToTwoDay` → normalize → unified `emitTimeframeSignals` (the pasted V1/V2 D/W blocks collapsed); ≥45 folded-bar gate; `supportedTimeframes` `['1d','2d','1w']`; `updateGateDates` routes `2D` → new `lastTwoDaySignalDate/Direction` on StSymbol (else-daily clobber fixed); numeric-`t` barDate guard; 9-leg spec + 2 gate-family legs + verify script 22/22 live incl. FAIL-loud self-test
- [Two-Day Bars] 261-1823_DOCS-INDICATOR-LIB: Task #1823 docs — CODE-REVIEW (PASS — thermo initial FAIL resolved in-gate: `lastTwoDay*` gate pair + FAIL-loud verify self-test; raw-fold conformance + normalized-gate delta documented), UAT (Complete, QA #1973 — S1–S5 green; S6 post-deploy audit scripted) + changelog
- [Gallery Order Ticket View] 743-1952_FE-IMPL-GALLERY-VIEW: session-scoped papered state (Thread #1935, Blueprint #1949) — `cardMintKey(card)` pure helper (`signalDedupeKey` of `occurrences[0]`, newest VISIBLE — same pick `paperCard` mints; null on zero-occurrence); `gallery-card` `papered` input → `paperDisabled` + `Already papered — cohort minted this session` tooltip (Trade/Reject unaffected); `gallery-group` `mintedKeys` input (mirrors `busyKeys` precedent); `gallery-view` binds `actions.mintedSignalIds()` on all three card sites (flat grid, group expando, actioned section); reload clears the set → re-click adopts via server dedupe → set repopulates → disables; 155/155 touched specs green
- [Gallery Order Ticket View] 743-1952_DOCS-GALLERY-VIEW: Task #1952 docs — CODE-REVIEW (PASS — 3 axes; nit fixed in-gate: util header names `cardMintKey` + marks the deliberate `occurrences[0]` exception; LOW-1 head-shift mid-mint accepted by design — server dedupe is the floor), UAT (Complete, QA #1966 — S1–S8 green) + changelog
- [Signal Analytics] 1900-1924_SHARED-IMPL-BACKTEST: `aggregateSignalRowsByMember` — per-(date, member, direction) distinct-symbol counts under the same AND/OR filter semantics as `aggregateSignalRows` (multi-valued `lists` count a symbol in each selected member); `unclassified` fallback via `attrsFor`; 16/16 shared specs
- [Signal Analytics] 1900-1924_FE-IMPL-BACKTEST: histogram QA extensions (Thread #1901, Blueprint #1918) — member-stacked StackingColumn bars (one `signals` group, member = palette hue, dense per-category emission; stacking follows active dim priority sectors>industries>capTiers>lists via store `stacking`/`segments` computeds); mat-select dropdowns for all four filters + grouped overlay picker (13 sector ETFs from STATIC_BASELINES as `sector etfs` optgroup); imperative clearSeries/addSeries series sync — e-series collection removed after the wrapper's length-only diff ghosted same-count swaps (QA-found, S12); 23/23 component + 18/18 store specs
- [Signal Analytics] 1900-1924_DOCS-BACKTEST: Task #1924 docs — UAT (Complete, QA #1953 — S1–S12 green; stale-render defect found by user + fixed in-gate) + Topic AS-BUILT (thread closes: all six tasks #1919–#1924 shipped) + changelog

## [2026-12-13]

### Fixed
- [Data Pipeline Maintenance] 1937-1955_BE-BUG-DATA-PIPELINE: `normalizeBar` zero-value guard — reject `c < 0.01` (was `c <= 0`) so SA `0.0001` placeholder bars can no longer merge into stored `symbol-data` docs; `ac` rescue (raw `c` preferred for intra-bar basis; `ac` used when `c` unpriceable — fixes `c ?? ac` shadowing a valid adjusted close; live XLK probe rescues 11 placeholder months to real prices); partial-placeholder `o/h/l` fields fall back to `c`; `sds_worker_bars_dropped`/`symbol_data_backfill_bars_dropped` warn logs distinguish placeholder-only upstream responses from real no-data; 19 absorbed placeholder bars purged from prod docs (ANAB/BKNG/CRWD/CVNA/FDX/KLAC)
- [Two-Day Bars] 261-1826_FE-IMPL-INDICATOR-LIB: pill↔cell desync in triple layout — cell clicks moved the cell highlight but not the timeframe pill (pills bound `selectedInterval`, cell clicks write `activeChartInterval`); new layout-aware `activeInterval` computed (single → selectedInterval, triple → activeChartInterval) now drives pill highlight, menu badge, range target, and single-mode indicator scope; detail toolbar `selectedInterval`/`activeChartInterval` inputs merged into `activeInterval`; latent single-mode `indicatorScope` stale-cell divergence fixed; found in QA #1962, 3 new service specs

### Added
- [Two-Day Bars] 261-1826_FE-IMPL-INDICATOR-LIB: `2D` selectable production chart interval (Thread #1086, Blueprint #1819) — `FlexChartInterval` (`BarsInterval | 'TWO_DAY'`) selection key everywhere, `BarsInterval` BE DTO untouched; `aggregateDailyPriceBarsToTwoDay` adapter over shared `aggregateDailyToTwoDay` (end-dated pairs, extras pass-through); `D 2D W M` pills + `2D` menu badge via shared `intervalBadge()` on both toolbars; `activeChartData` folds the FULL loaded daily series; 2D menu = base ST set only (zones/bands panes pre-staged for #1824, dot joins → #1827); 2D click in triple flips to single; range presets map to 2D bar counts (~126/yr); persisted sandbox `interval` sanitize covers 'two-day'; 187/187 touched tests, full suite 362/23,966 green
- [Two-Day Bars] 261-1826_DOCS-INDICATOR-LIB: Task #1826 docs — CODE-REVIEW (PASS — 3 axes; in-gate fixes: `intervalBadge()` extraction, stale comments, dead args, typed mock input), UAT (Complete, QA #1962 — S1–S9 green; pill↔cell desync found by user + fixed in place) + changelog
- [Gallery Order Ticket View] 743-1951_FE-IMPL-GALLERY-VIEW: `paperCard` rewired to the cohort mint (Thread #1935, Blueprint #1949) — SignalPick {symbol, signalType, signalBarDate} from `occurrences[0]` → `generatePaperSignalTrades$`; `liv_` stage/send path removed; session-scoped `mintedSignalIds` set fed by created/deduped (seed for #1952's Paper-disable); snackbars split backdated-fill vs same-day-staged, deduped → "already papered" adopt; guard spine preserved (run/card/rejected/busy + stale-snapshot equity recheck); `GALLERY_MANUAL_PAPER_ENABLED` → true — Paper button visible again (hidden since #762); +12 rewritten specs incl. pap_* non-sinking pin; 110/110 green
- [Gallery Order Ticket View] 743-1951_DOCS-GALLERY-VIEW: Task #1951 docs — IMPL/TEST-FE (Complete), CODE-REVIEW (PASS — 3 axes; major fixed in-gate: mintedSignalIds comment overclaim; dead import/mock removed; F9 forwarded to #1952), UAT (Complete, QA #1956 — S1–S10 green) + changelog
- [Data Pipeline Maintenance] 1937-1955_DOCS-DATA-PIPELINE: Task #1955 docs — CODE-REVIEW (PASS — 3 axes; 2 majors fixed in-gate: `c ?? ac` shadowing a valid adjusted close, finite `0.0001` o/h/l stored verbatim; rs-symbol-cache bypass → #1965), UAT (Complete, QA #1961 — S1–S4 + S6 green; S5 post-deploy deferred) + changelog

## [2026-12-12]

### Added
- [Two-Day Bars] 261-1821_SHARED-CHORE-INDICATOR-LIB: verify script `indicator-lib-1821-fold-conformance` — pins the "fold the FULL series from its first bar" contract on live prod symbol-data: FE `fetchSymbolBars` replica (year shards → concat → sort by d) vs BE `getCachedBarsFromSymbolData` full history → identical first bar, length, and folded pair end-date set on SPY/QQQ/MSFT; per-invocation self-test legs prove offset/truncated inputs FAIL loud (AC3); ADC, read-only. Plus `diffFoldedSeries` node:test pin (4 legs: identical/offset/truncated/prefix-agree), task guide, README index row + order entry 74, run-all registration
- [Two-Day Bars] 261-1821_CONFIG-CHORE-INDICATOR-LIB: `<rootDir>/.agents/` added to jest `testPathIgnorePatterns` — the installed .agents/ skill pack ships vitest example specs that `testMatch: ['**/*.spec.ts']` was discovering (9 foreign suite failures); fixed in-gate during #1821 review, same treatment as the `.devin/` exclusion
- [Two-Day Bars] 261-1089_DOCS-INDICATOR-LIB: Two-Day Bars promotion blueprint docs (Thread #1086, blueprints #1817/#1818/#1819) — IMPL-SHARED (2D contracts + fold conformance + Pine mirror), IMPL-BE (2D computation + emission + ingest), IMPL-FE (2D production interval surfaces), TEST×3
- [Two-Day Bars] 261-1821_DOCS-INDICATOR-LIB: Task #1821 docs — CODE-REVIEW (PASS — 0 critical/major, 1 minor fixed in-gate: `.agents` jest discovery; Spec 3/3 ACs MET + 1 justified deviation; Thermo 0H/0M/2L), UAT (Complete, QA #1836 — S1–S3 green: 14/0 live audit, 4/4 node:test pin, 11/11 fold spec) + changelog
- [Gallery Order Ticket View] 743-1950_BE-IMPL-GALLERY-VIEW: options-enabled gate in `backfillSignalTrade` (Thread #1935, Blueprint #1948) — optional `isOptionsEnabledSymbol` dep; false → `variantIds`/`expressionSeeds` = [] → Stock-Only Mint (group + equity pick ticket + fractional $1k stock trade, zero `pap_*` emits; drain guarded by `exprTicketIds.length > 0`); prod wiring memoizes `st-config/optionsEnabledSymbols` per invocation via `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` (missing doc → empty set, fail-closed; rejection resets `enabledSet`; dep `.toUpperCase()`s the symbol); +4 gate specs incl. dep-throw → per-item `error` + dep-arg pin; 651/651 suite green
- [Gallery Order Ticket View] 743-1950_BE-IMPL-GALLERY-VIEW: verify script `paper-trading-1950-options-gate` — seam replay over the real ledger (stock-only vs full fan-out vs dep-absent), live prod audit of `st-config/optionsEnabledSymbols` (130 enabled symbols; ADC, read-only), static wiring pin; guide + README/run-all registration; 17/17 checks
- [Gallery Order Ticket View] 743-1950_DOCS-GALLERY-VIEW: Task #1950 docs — PRD (Approved), IMPL/TEST-BE (Complete), CODE-REVIEW (PASS — 3 axes; minors fixed in-gate: canonical doc-id, dep `.toUpperCase()`, memoized-set rejection reset, dep-arg pin), UAT (Complete, QA #1954 — S1–S9 green; UI/UX N/A — BE gate) + changelog

## [2026-12-11]

### Added
- [Zone Window Status Tracker] 1896-1910_FE-IMPL-SAVANT-TRADER: derived zw:* list options in the shared list-picker (Thread #1897, Blueprint #1908) — `ZoneWindowStatus` + `weeklyZoneWindow`/`monthlyZoneWindow`+`*BarDate` on StSymbolProfile + mapSymbolProfile; `ZONE_WINDOW_FILTERS` (`zw:w-long`/`zw:w-short` under "Zone window (W)") + `isZoneWindowFilter`/`zoneWindowFilterSpec`; `isLiveListFilter` treats zw:* as always-live; `symbolLists` derives membership from session-cached profiles (loadSymbolLists kicks loadProfiles); filterOptionGroups emits the group after My lists; chart-view 'ALL' union iterates real catalog defs (statused-but-unlisted never leaks); non-exclusive by construction — triage math untouched
- [Zone Window Status Tracker] 1896-1910_DOCS-SAVANT-TRADER: Task #1910 docs — TEST-FE (Complete), CODE-REVIEW (PASS — axes inline, 0 critical/major, 1 minor: zw prefix-match liveness), UAT (Complete, QA #1931 — S1–S6 + refinement green; S4 rewritten mid-run: reload resets all filters, pre-existing app behavior) + changelog

- [Signal Analytics] 1900-1922_FE-IMPL-BACKTEST: signal-histogram store (Thread #1901, Blueprint #1918) — ensureLoaded fetch + version-validate committed artifact (dedupe in-flight/loaded, retryable loadError w/ regenerate hint); buckets recompute via shared aggregateSignalRows on setFilters; filterOptions from attr table (+UNCLASSIFIED scalar dims); categories/selectedDateDetail chained withComputed (single aggregation per change); setOverlaySymbol → LocalBarReadService.getDailyBarsForRange$ over artifact signal-date range ('none' clears, stale-response guard, silently-absent errors); overlayByDate date→category map; 14 specs on hand-counted fixture (stubbed fetch + real Response objects); @st/signal-histogram{,-aggregate} tsconfig/jest aliases
- [Signal Analytics] 1900-1922_DOCS-BACKTEST: Task #1922 docs — CODE-REVIEW (PASS — 2 converging passes; 1 minor fixed in-review: overlay void-fire-and-forget rejection risk; 2 nits documented), UAT (Complete, QA #1939 — S1–S5 green incl. real-artifact contract + filtered aggregation; no UI surface this phase) + changelog

- [Options-Enabled Symbols] 1831-1868_FE-IMPL-OPTIONS: OPTIONS_ENABLED membership branch in shouldShowInListFilter + call-site threading (Thread #1832, Blueprint #1860) — required trailing `optionsEnabledSymbols: ReadonlySet<string>` param; `OPTIONS_ENABLED` → uppercase-normalized Set membership against the live ~130-symbol mirror; threaded through BuildFilteredCandidatesInput/BuildSymbolGroupsInput → GalleryListContext/PositionListContext → gallery + portfolio-gallery facades (Set built once per computed) → group.store builders; interim empty set ends on every shared-seam surface (signal-review, gallery, portfolio-v2); chart-view/symbol-nav branches still empty until #1869/#1870
- [Options-Enabled Symbols] 1831-1868_DOCS-OPTIONS: Task #1868 docs — CODE-REVIEW (PASS — 0 findings; full suite 23,765 green; foreign-hunk note mooted by 1dc47825), UAT (Complete, QA #1934 — S1–S5 green incl. live mirror universe on /signals/review) + changelog

- [Data Pipeline Maintenance] 1937-1941_BE-CHORE-DATA-PIPELINE: verify script `data-pipeline-1941-weekly-dedup` — merge→`dedupByPeriod` seam self-test (FAIL-loud) + prod audit + in-memory replay of the new write sequence on real `weekly`/`monthly/all` docs (needs ADC, read-only) + task guide + README/run-all registration
- [Data Pipeline Maintenance] 1937-1941_DOCS-DATA-PIPELINE: Task #1941 docs — CODE-REVIEW (PASS — 3 axes; 1 cosmetic defect fixed in-review: dead `dups` example filter), UAT (Complete, QA #1942 — S1–S5 green; live dup accumulation observed mid-UAT on unfixed prod writer) + changelog

- [Signal Analytics] 1900-1923_FE-IMPL-BACKTEST: signal-histogram ejs-chart dumb component (Thread #1901, Blueprint #1918) — `app-signal-histogram` standalone view over SignalHistogramStore; signed Column series (longs +N / shorts −N, −0 normalized) on Category date axis + scrollbar; overlay Line series on conditional opposed axis joining only category-matched dates; `<select multiple>` filter bar → setFilters, datalist overlay picker → setOverlaySymbol, pointClick → drill-down panel; loading/loadError(regenerate)/empty states + generatedAt; 14 specs via ejs-chart stub-swap (options-contract-chart precedent) + stub store with real signals
- [Signal Analytics] 1900-1923_DOCS-BACKTEST: Task #1923 docs — CODE-REVIEW (PASS — 2 minors fixed in-review: string width binding → [width], never-loaded transient read as empty → loading branch; 1 spec added: category order preservation), UAT (Complete, QA #1944 — S1–S5 green incl. real-artifact invariants: 1,839 sorted categories, 1,812 dual-direction dates, peak 2022-10-07 +5/−163; UI eyeball deferred to #1924 — component unmounted) + changelog

### Fixed
- [Data Pipeline Maintenance] 1937-1941_BE-BUG-DATA-PIPELINE: SDS weekly/monthly dedup — `writeMergedFlatDoc` now runs `dedupByPeriod(mergeBars(existing, incoming), periodKey)` (`isoWeekKey` WEEKLY / `monthKey` MONTHLY), mirroring `writeWeeklyMonthlyBars`; SA re-dates incomplete weekly bars each trading day so merge-by-date appended same-period dups (~915/928 weekly docs at triage); daily path unchanged; new `period dedup (#1941)` describe in sds-worker-core.test.ts

## [2026-12-10]

### Added
- [Paper Trading] 553-1847_BE-IMPL-PAPER-TRADING: cohort exit — governing close sweeps group option members (Thread #1829, Blueprint #1841; completes the blueprint) — `runExitEvalPass` gains `closeCohort(trade, exitDate)` + optional `listOpenOptionTradesByGroup?` dep + `cohortCloses` summary counter; fires at two sites: (1) after any real ledger close on a grouped trade (governing pick AND policy independent closers) → OPEN option members closed at their own `marks[exitDate]`; (2) `!isOpenish` backfill branch → stragglers closed at the stock's `exitFill.date` mark (self-heals the "stock already exited at accept" case + mid-write aborts — no permanent stragglers); deterministic `exit-{id}-cohort-{date}` fillIds (rerun-safe), `quoteSource` RH_MCP same-day / AV_EOD historical, per-member isolation, mark-gap → loud error + stays OPEN (retryable); repo `listOpenOptionTradesByGroup(groupId)` — `positionGroupId`+`OPEN` query + `isOpenOptionPosition` filter (excludes share-legs governing member + expired/settled); dep-absent → silently ungrouped; orchestrator log gains `cohort=`; 9-spec `eval-pass-cohort.test.ts` registered in `test:paper-trading` (suite 638→647)
- [Paper Trading] 553-1847_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — axes in-context; all 5 ACs + TEST-BE §eval-pass cohort rows verified incl. already-exited-stock heal; 0 blocking, 2 nits) + UAT (Complete, QA #1932 — S1–S8 green) + changelog
- [Options-Enabled Symbols] 1831-1866_FE-IMPL-OPTIONS: `optionsEnabledSymbols` store slice (Thread #1832, Blueprint #1860) — `SymbolListService.watchOptionsEnabledSymbols$()` (`docSnapshots` on `st-config/optionsEnabledSymbols` via `stConfigDocPath` + `StOptionsEnabledSymbolsDoc`, `runInInjectionContext`, missing doc/absent `symbols` → `[]`, no userId scoping) + store `optionsEnabledSymbols`/`optionsEnabledStatus` (`idle|loading|ready|error`) behind an `optionsEnabledWatched` dedupe guard opened inside `loadSymbolLists()`; public `loadOptionsEnabledSymbols()` for retry; error → `'error'` + guard reset + snackbar; spec-mock surfaces updated (`symbol-nav`, `symbol-profiles`); interim: `OPTIONS_ENABLED` still resolves empty until #1868 wires membership
- [Options-Enabled Symbols] 1831-1866_DOCS-OPTIONS: CODE-REVIEW (PASS — 2 converging passes, 0 findings; full-suite catch: 8 symbol-nav spec-mock failures fixed in place) + UAT (Complete, QA #1930 — S1–S5 green incl. live 130-symbol doc + user-confirmed dropdown) + changelog
- [Signal Analytics] 1900-1920_BE-IMPL-BACKTEST: histogram universe resolution + attr join + dedupe (Thread #1901, Blueprint #1917) — `resolveUniverse` (st-symbol-lists `{uid}_{KEY}` PRIMARY/SECONDARY + `st-config/optionsEnabledSymbols` → deduped `symbol→lists[]` map + counts, deterministic first-uid + multi-doc warn), `joinSymbolAttrs` (st-symbols sector/industry/marketCapTier, UNCLASSIFIED per missing field/doc, `lists[]` carried), `dedupeSignals` ((sym,date,dir) collapse across merged V1+V2) — narrow `HistogramDb` structural seam; 6/6 specs; `@st/histogram-*` jest mapper lines (hunk-scoped)
- [Signal Analytics] 1900-1920_BE-CHORE-BACKTEST: verify script `backtest-signal-histogram-1920-universe` — live prod reads (resolveUniverse 215/81/130→349 + lists[] invariants, joinSymbolAttrs slice + planted miss→UNCLASSIFIED, dedupe invariant; ADC, read-only) + task guide + README/run-all registration
- [Signal Analytics] 1900-1920_DOCS-BACKTEST: Task #1920 docs — CODE-REVIEW (PASS — 2 passes, 2 scope-suppressed nits, AC4 cwd deviation recorded), UAT (Complete, QA #1927 — S1–S3 green), IMPL/TEST-BE verify-relay corrected to repo-root jest invocation + changelog

- [Interpolated OHLC Options] 1852-1890_FE-IMPL-MULTI-LEG-SPREAD: contract-list v2 emit widening + picker entries send + load-service widening (Thread #1853, Blueprint #1884) — `rowsToMixedEntries` maps v2 position rows by leg count (1 option leg → `PlottedContractEntry`; ≥2 → `PlottedSpreadEntry` via `positionLegsToSpread`, leg-set key, unioned markerDates, `{openDate} {templateId}` label; stock-leg/non-classifiable → `rejected` with `stock-legs`/`unsupported-spread`); one entries channel `sendSelectedEntries` → `onSend(RowsToEntriesResult)` → `emitEntriesToChart(carryRejections)`; `OptionsContractListUi` v2-only (`rows`+`legMetas`, `pickDocMeta` derived aggregate; v1 docs narrow via `v1RowsToPositionRows`); picker per-leg sub-rows + `N legs` badge; textarea rewrite drops spreads (v1 gap); `loadPlotted` skips spread entries until #1891; replay Wednesday slice contract-only via shared `singleOptionLeg`
- [Interpolated OHLC Options] 1852-1890_FE-CHORE-MULTI-LEG-SPREAD: verify script `multi-leg-spread-1890-emit-qa` — real prod contract-list docs through the real read+emit path (194 spreads + 17 unsupported-spread / 187 contracts v2-narrow / 19 contracts v1-shim / 11 stock-legs / 12 spreads; ADC, read-only) + task guide + README/run-all registration
- [Interpolated OHLC Options] 1852-1890_DOCS-MULTI-LEG-SPREAD: Task #1890 docs — CODE-REVIEW (PASS — 2 passes, 1 minor fixed in-review: `singleOptionLeg` shared with replay slice), UAT (Complete, QA #1929 — S1–S8 green), IMPL-FE implementation-notes amendment + changelog

- [Signal Analytics] 1900-1921_BE-IMPL-BACKTEST: signal-date histogram generator + committed artifact (Thread #1901, Blueprint #1917) — `signal-histogram-generate.ts` (resolveUniverse → per-symbol getCachedBarsFromSymbolData → ≥90-bar gate → computeIndicatorInterval → generateZoneSignals V1|V2 D .emitted → dedupeSignals → joinSymbolAttrs → assembleArtifact → `src/assets/data/signal-histogram.json`; SYMBOLS slice redirects OUT to .devin/tmp, tmp+rename atomic write, SYMBOLS/OUT/PROJECT envs per #1088 prior art); assembleArtifact envelope +3 specs (9/9); artifact 74,913 rows (94,787 pre-dedupe), 349-symbol attr table, 2019-08-19 → 2026-12-10, ~3.2 MB; shared contract comment corrected to real scale
- [Signal Analytics] 1900-1921_BE-CHORE-BACKTEST: verify script `backtest-signal-histogram-1921-generate` — artifact contract + sort/dedupe + ground-truth CONFIRMED coverage vs st-signals (≥40%/symbol, ≥50% overall, ±5d same-direction; coverage-not-equality — prod emits last-bar evals on partial run-day bars, literal match unmeetable; ADC, read-only) + task guide + README/run-all registration
- [Signal Analytics] 1900-1921_DOCS-BACKTEST: Task #1921 docs — CODE-REVIEW (PASS — 2 passes, 5 minor fixes in-review: slice-OUT footgun, non-atomic write, unused import, cast cleanup, stale scale comment; inert PROJECT flag documented), UAT (Complete, QA #1933 — S1–S5 green), IMPL/TEST-BE spot-check deviation → Complete + changelog
### Fixed
- [Signal Analytics] 1900-1919_SHARED-CHORE-BACKTEST: drop unused `SignalHistogramRow` import in `backtest-signal-histogram-1919-aggregate.ts` (flagged by `tsc --noEmit`)

## [2026-12-09]

### Added
- [Options-Enabled Symbols] 1831-1864_FE-IMPL-OPTIONS: `OPTIONS_ENABLED` pseudo-filter vocabulary (Thread #1832, Blueprint #1860) — const beside `NO_MEMBERSHIP` (pseudo key resolving against `st-config/optionsEnabledSymbols`, never flushes to `'ALL'`), `isLiveListFilter` accepts it as always-valid, `filterOptionGroups` emits the `Universe` group (`Options enabled`) after `Triage` / before `My lists` unconditionally; interim: resolves to an empty set on every apply path until #1866/#1868 wire the slice + membership branch
- [Options-Enabled Symbols] 1831-1864_DOCS-OPTIONS: CODE-REVIEW (PASS — 2 converging passes, 1 transient nit: export snackbar shows raw key until #1870; post-PASS delta re-check vs foreign zw: interleave) + UAT (Complete, QA #1914 — S1–S5 green) + changelog
- [Interpolated OHLC Options] 1852-1889_BE-IMPL-OPTIONS: spread run infra deleted (Thread #1853, Blueprint #1883) — `spread-run-{orchestrator,worker,model}.ts`, `submitSpreadRun`/`spreadRunWorker` index exports, and `firestore.rules` `/spread-runs`+`/spread-lists` blocks removed; the sync batch path fully replaces the run pipeline (empty Cloud Tasks queue may linger in GCP — optional console cleanup)
- [Interpolated OHLC Options] 1852-1887_BE-IMPL-OPTIONS: `callPartnerSpreadTimeSeriesBatch` batch transport — `PartnerEndpointPath.SPREAD_TIME_SERIES_BATCH='partnerSpreadTimeSeriesBatch'` replaces the single-spread member; POST to `${PARTNER_AUDIENCE}/partnerSpreadTimeSeriesBatch` via generateIdTokenWithEmail + fetchWithRetry, null-stripped body, PartnerHttpError on !ok; env vars renamed `PARTNER_SPREAD_TIME_SERIES_BATCH_{URL,AUDIENCE}`; proxy spec rewritten for batch (4/4)
- [Interpolated OHLC Options] 1852-1888_BE-IMPL-OPTIONS: `getSpreadTimeSeriesBatch` callable — `spread.callables.ts` deps-injected handler (iv-metrics convention): ≤200 ceiling + member-shape validation (named spreadType, TICKER_RE, ≥2 legs, YYYY-MM-DD dates) → invalid-argument pre-upstream, verbatim passthrough, PartnerHttpError → `partner {status} code={partnerCode}:` catalog mapping; exported onCall (us-central1, ST_ALLOWED_ORIGINS); 27/27 spec + `test:spread` runner
- [Interpolated OHLC Options] 1852-1887_BE-CHORE-OPTIONS: verify script — `multi-leg-spread-1887-callable` (offline fetch-stubbed transport + validation seams, run-infra deletion greps; live SA 2-definition batch + nonsense-symbol per-item failure; covers #1887/#1888/#1889) + task guide + README/run-all registration
- [Interpolated OHLC Options] 1852-1887_DOCS-OPTIONS: CODE-REVIEW (PASS — 3 axes, 1 minor fixed in-review: partner {status} code= suffix; 1 nit; deviations amended: SpreadBatch* names, .test.ts convention, env rename) + UAT (Complete, QA #1915 — S1–S5 green incl. live SA batch round-trip; covers #1887/#1888/#1889) + IMPL/TEST-BE Status→Complete + changelog
- [Paper Trading] 553-1845_BE-IMPL-PAPER-TRADING: expressionFillPass signal-ticket dispatch — staged `pap_*` tickets carrying `terms.expressionLegs` partition off the single-leg list and drain through `fillSignalExpressionTickets` (Thread #1829, Blueprint #1841) — pass supplies `marketDate`; the #1844 module branches historical→pick-doc / same-day→live inside `fillTicket`; summary gains `unfillable` (terminal miss verdicts, distinct from retryable `skipped`); seam throw → one `errors` entry (`signal-expression-fill`), unwired dep → warn + `skipped` w/o error stamps; `listStagedExpressionTickets` filter widened to `expressionTemplate || expressionLegs`; timer wires real `SignalExpressionFillDeps` (`partnerPickDocTransport`, `AvEodOptionQuoteProvider`, `callTool`, `markUnfillable`, SPY-bar `listTradingDays`, `appendMark`) via a `sharedSeams` extraction both dep sets spread; 7 dispatch specs (seam call+marketDate, single-leg regression pin, mixed batch, unfillable merge, error merge, seam-throw isolation, unwired skip)
- [Paper Trading] 553-1845_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 2 passes, 1 finding fixed in-review: duplicated dep assembly → `sharedSeams`; 37/37 focused, 635/635 suite; axes in-context) + UAT (Complete, QA #1913 — S1–S8 green) + changelog
- [Signal Analytics] 1900-1919_SHARED-IMPL-BACKTEST: signal-date histogram artifact contract + `aggregateSignalRows` — `SignalHistogramArtifact` (versioned `s`/`d`/`dir` rows + sector/industry/capTier/lists attr table + universe counts, `UNCLASSIFIED` sentinel, `SignalHistogramDirection` aliasing `ZoneSignalDirection`) and the pure per-date distinct-symbol bucket/filter function (AND across dimensions, OR within, absent set unconstrained, attr-miss → UNCLASSIFIED); `@st/histogram-{artifact,aggregate}` aliases both tsconfigs; 10/10 specs (Thread #1901, Blueprint #1916)
- [Signal Analytics] 1900-1919_SHARED-CHORE-BACKTEST: verify script `backtest-signal-histogram-1919-aggregate` — contract constants + artifact JSON round-trip + every `aggregateSignalRows` filter path on the real shared module under tsx (no env/ADC) + task guide + README/run-all registration
- [Signal Analytics] 1900-1902_CHORE-BACKTEST: `functions/scripts/analysis/zone-signal-date-histogram.ts` — the st-signals barDate clustering scan whose CSV output seeded this Thread's idea (14,849 docs, top dates ~150–245 signals/day, 100% LONG)
- [Signal Analytics] 1900-1919_DOCS-BACKTEST: Thread #1901 docs — PRD (Approved), IMPL×3 + TEST×3 (SHARED pair Complete), CODE-REVIEW (PASS — 2 passes, 2 nits fixed in-review), UAT (Complete, QA #1926 — S1–S3 green) + changelog

- [Zone Window Status Tracker] 1896-1909_BE-IMPL-SAVANT-TRADER: zone-window status persistence (Thread #1897, Blueprint #1907) — `zone-window-status.ts` module: `computeZoneWindowStatuses` (weekly anchored on last daily bar, monthly on last weekly — the indicators' LTF mapping) via new `latestHtfWindowStatus` in indicator-computation.ts (sign of latest HTF zoneV2 ≤ as-of date; `ZoneWindowStatus`/`ZoneWindowPoint` types); warn-only worker step 7.5 (every symbol, fired signals or not) merge-writing `weeklyZoneWindow`, `monthlyZoneWindow`, `*BarDate`, `zoneWindowComputedAt` to `st-symbols/{symbol}` (null status leaves prior field); `assertProdWritesAllowed` on the ambient dep seam; `StSymbol`/`StSymbolProfile` fields + dashboard-callables mapping; 10/10 node:test
- [Zone Window Status Tracker] 1896-1909_BE-CHORE-SAVANT-TRADER: verify script `zone-window-status-1909` — dep-seam self-test (FAIL-loud), real SPY `getCachedBarsFromSymbolData` → real `computeIndicatorInterval` statuses, post-deploy `st-symbols` stamped-doc coverage probe (read-only; WARNs pre-deploy) + task guide + README/run-all registration
- [Zone Window Status Tracker] 1896-1909_DOCS-SAVANT-TRADER: Thread #1897 docs — PRD (Approved — weekly long/short dropdown scope; monthly+neutral persisted-but-unsurfaced), IMPL-BE + TEST-BE (Complete), CODE-REVIEW (PASS — 2 passes, 0 critical/major, 1 minor + 2 nits; axes run in-context, subagent backend unavailable), UAT (Complete, QA #1912 — S1–S6 green incl. live backfill `2026-12-09_wed_232053_manual`, 920/927 stamped) + CONTEXT `Zone Window Status` term + changelog
- [Paper Trading] 553-1846_BE-IMPL-PAPER-TRADING: accept-time inline drain wiring (Thread #1829, Blueprint #1841) — `generatePaperSignalTrades` accepts drain backdated `expressionLegs` tickets inline via new `fillSignalExpressionTicketsByIds` (ids→tickets adapter: `getTicket` re-read, gone-ticket silent skip → shared driver); `signal-expression-fill-deps.ts` `signalExpressionFillProdDeps(callTool?)` — single prod assembly (pickDoc + AV EOD + ledger + tickets + groups + SPY-bar trading-day calendar + appendMark) shared by the noon-PT pass (`sharedSeams.callTool`, live branch) and the accept drain (NO `callTool` → historical-only, **no RH MCP session**; stray same-day ticket → `requireDep` → per-ticket error → stays staged); `expressionFillPassTimer` refactored to the factory; +3 adapter specs
- [Paper Trading] 553-1846_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — axes in-context; all 3 ACs + 3 TEST-BE fill-invocation rows verified; 0 blocking findings) + UAT (Complete, QA #1925 — S1–S8 green) + changelog

## [2026-12-08]


### Fixed
- [Strategy Manager] 137-1855_BE-BUG-STRAT-MANAGE: prod-write guard + instrumentation at every default-seam write boundary (Blueprint #1536; BUG #1855) — `assertProdWritesAllowed(caller)` refuses prod Firestore writes unless `K_SERVICE` (Cloud Run), `FIRESTORE_EMULATOR_HOST`, or `ALLOW_PROD_WRITES=1`; guarded `position-repository` ×6, `contract-list-writer.upsertDoc`, pass default writers in manage-open/manage-exit-scan/shadow-eval/open passes, `stats-increments`, `stats-repository`, `overnight-simulation-writer`, `occ-rh-instrument-map-writer`; root cause = parameterless `initializeApp()` ADC → prod + optional dep seams defaulting to real impls → under-injected tests wrote prod invisibly (36 fixture rows + fake `lastFiredAt` on `QQQ-CDS-30-50-40-ALL`); `StOrderTicketWriter` ctor guard already shipped under a7ac7add (#1842)
- [Strategy Manager] 137-1855_BE-BUG-STRAT-MANAGE: close the leaked seams — `appendContractListRows`/`stampLastFiredAt`/`writeResult` no-op stubs across manage-open-pass spec (18 callsites) + strat-manage verify scripts (13 callsites); `ALLOW_PROD_WRITES=1` opt-in documented on the 7 deliberately-live verify scripts

### Added
- [Interpolated OHLC Options] 1852-1886_SHARED-IMPL-OPTIONS: `shared/spread-definition.utils.ts` — five pure helpers (Thread #1853, Blueprint #1857) — `classifySpreadType` mirrors SA's deployed validation table verbatim (vertical one-long/one-short, straddle/strangle same-direction, iron_condor 2L/2S + 4 distinct strikes; else null), `positionLegsToSpread` verbatim PositionLeg→SpreadLeg mapping (optionType via OCC contractId parse) with named rejects (no-option-legs/contains-stock-leg/non-classifiable), `spreadRecordKey` order-independent leg signature, `spreadLabel` `{date} {templateId}` interim chip, `spreadResultToPlottedData` SA batch item → PlottedSeriesResponse (string marks passthrough, absent-stays-absent, no batch/meta leakage); `@spread/definition-utils` alias in root + functions tsconfigs + jest mapper; 27/27 spec
- [Interpolated OHLC Options] 1852-1886_SHARED-CHORE-OPTIONS: verify script — `multi-leg-spread-1886-utils` (21 checks: module surface, SA truth table, named rejects, key determinism, normalization) + task guide + README row + run-all registration
- [Interpolated OHLC Options] 1852-1886_DOCS-OPTIONS: CODE-REVIEW (PASS — 3 axes, 0 critical/major/minor, 3 nits; PositionLeg[] input widening + mark string-passthrough deviations amended onto IMPL/ACs) + UAT (Complete, QA #1911 — S1–S5 green) + IMPL/TEST-SHARED Status→Complete + changelog
- [Options-Enabled Symbols] 1831-1867_BE-IMPL-OPTIONS: options-enabled-sync `--from-sa` — SA reconcile transport (Thread #1832, Blueprint #1859) — `fetchSaEnabledSet` GETs `partnerListTrackedSymbolsV2?optionsEnabled=true&limit=5000` via `generateIdTokenWithEmail` + `fetchWithRetry` (OIDC `aud` = base URL — query params 401 the invoker), V2 object-element `.symbol` extraction, `total > page` → throw (short page would over-clear), dynamic-import env ordering; `sourceForMode` stamps the singleton `source: 'sa-reconcile'`; symmetric reconcile verified live (130 symbols, zero writes under DRY_RUN)
- [Options-Enabled Symbols] 1831-1867_BE-CHORE-OPTIONS: verify script — `options-enabled-sync-fromsa-1867` (10 checks: provenance + reconcile-arm seam self-test FAIL-loud, live `--from-sa` DRY_RUN with report-count invariants) registered run-order #78; shipped #1865 verify leg 4 repinned from the deferral pin to the wired reconcile
- [Options-Enabled Symbols] 1831-1867_DOCS-OPTIONS: CODE-REVIEW (PASS — 0 critical/major open, 1 major fixed in review: short-page throw; 2 nits; axes in-context) + UAT (Complete, QA #1906 — S1–S5 green) + IMPL corrections (base-URL aud, object-element symbols[]) + changelog
- [Strategy Manager] 137-1855_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes + coverage sweep; minors: foreign-task hunks flagged for hunk-staging, ctor-vs-write-time guard asymmetry, opt-in env name) + UAT (Complete, QA #1856 — S1–S7 green; prod cleanup verified live + user-confirmed in picker) + changelog
- [Paper Trading] 553-1843_BE-IMPL-PAPER-TRADING: curated accept mints the whole signal-expression cohort (Thread #1829, Blueprint #1841; absorbs #1703) — `backfillSignalTrade` mints one `st-position-groups` doc per accept before the emits (sameOrigin+membersCovered self-dedupe → resume/re-accept adopts); equity leg `1000/close` **fractional** shares (PRD US-3 $1,000 notional, was qty 1) stamped on order/legs/fill/terms + `markFilled.filledQty` follows the ledger; one staged `pap_*` ticket per `SIGNAL_EXPRESSION_VARIANT_LISTS[side]` entry post-entry — terms carry frozen `expressionLegs` + `expressionVariantId` + `dollarAmount:1000` + `signalDate`, `origin.positionGroupId` links members, `{signalDedupeKey}:{variantId}` seeds dedupe resume; `signalBarDate < today` → best-effort `fillSignalExpressionTickets` drain on just-staged ids (same-day stays staged for the noon pass); `CommitBackfilledTradeUpdate.positionGroupId` resume-stamps pre-#1843 docs; callable wires `StPositionGroupWriter`, fill dep intentionally unwired for #1844 (existing expressionFillPass filters on `expressionTemplate` → staged tickets inert)
- [Paper Trading] 553-1843_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 2 passes, 1 nit; 44/44 focused, 612/612 suite) + UAT (Complete, QA #1877 — S1–S8 green) + changelog
- [Paper Trading] 553-1844_BE-IMPL-PAPER-TRADING: signal-expression-fill module — `fillSignalExpressionTickets(tickets, marketDate, deps)` per-ticket fill for staged `expressionLegs` tickets (Thread #1829, Blueprint #1841) — historical branch resolves each leg via `partnerOptionsDeltaPicksV1` pick-doc shard keyed on **signalDate's year** → `days[signalDate]` → contract/mark/underlyingClose (`fill.date=signalDate`, `AV_EOD`); live branch `selectContractAtCoordinate` per leg over `callTool` chains (`RH_MCP`, `marketDate`); `no_chain`/`no_match` → terminal `unfillable`, absent day-entry / live `no_contract` → staged retry; all-or-nothing mint `qty = floor(dollarAmount/(netDebit×100))` w/ boundary-epsilon (`$2.50→4` pinned), qty 0 → `oversize`; mint under `{SYM}-{YYMMDD}-sig-{VARIANT}-{NN}` on signalDate + `dims.positionGroupId` + `groups.addMembers` (fail → staged, heal replays); mark backfill per trading day via `avProvider.getEodChain`; heal-dedupe + cancel-race + in-loop re-check mirror the pass; 16 specs; intentionally unwired pending #1845 dispatch + #1846 drain
- [Paper Trading] 553-1844_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 2 passes, 1 major defect fixed in-review: float-floor qty epsilon; 16/16 focused, 628/628 suite) + UAT (Complete, QA #1905 — S1–S8 green; stale `signal-trade-callables.ts` wiring comment corrected to #1846) + changelog
- [Options-Enabled Symbols] 1831-1861_SHARED-IMPL-OPTIONS: `st-config/optionsEnabledSymbols` contract in `@st/collections` — doc-id constant + `StOptionsEnabledSymbolsDoc` `{symbols, updatedAt, source}` + functions barrel re-export + spec pins (Blueprint #1858, task #1861)
- [Options-Enabled Symbols] 1831-1861_SHARED-CHORE-OPTIONS: verify script — contract literal/path/barrel parity (9 checks, no credentials) + task guide + run-all registration
- [Options-Enabled Symbols] 1831-1861_DOCS-OPTIONS: PRD (Approved) + IMPL/TEST ×3 areas (SHARED Complete) + CODE-REVIEW (PASS — 3 axes, 2 nits) + UAT (Complete, QA #1873 — S1–S4 green) + changelog
- [Options-Enabled Symbols] 1831-1862_BE-IMPL-OPTIONS: `StSymbol.optionsEnabled`/`optionsEnabledSyncedAt` mirror fields + `StSymbolPatch` delete-sentinel union — `?: true`/`true | FieldValue` so the absent-means-disabled invariant is compile-enforced and clears never write `false` (`promotion.rejectReason` precedent) + node:test spec (5 cases) (Blueprint #1859, task #1862)
- [Options-Enabled Symbols] 1831-1862_BE-CHORE-OPTIONS: verify script — `FieldValue.delete()` sentinel surface on the installed firebase-admin + clear/flag patch shapes (6 checks, no credentials) + task guide + README/run-all registration
- [Options-Enabled Symbols] 1831-1862_DOCS-OPTIONS: CODE-REVIEW (PASS — 3 axes, 1 minor foreign-hunk staging note, 2 nits) + UAT (Complete, QA #1874 — S1–S5 green) + changelog
- [Options-Enabled Symbols] 1831-1863_BE-IMPL-OPTIONS: `firestore.rules` `st-config` read allow-list += `optionsEnabledSymbols` — `docId in ['status', 'autoPaper', 'optionsEnabledSymbols']` inside `allow read` (IMPL §3); comment updated in lockstep, write rules untouched; spec pin literal updated (15/15 green)
- [Options-Enabled Symbols] 1831-1863_BE-CHORE-OPTIONS: verify script — allow-list membership + sibling-retention + `rhCredentialCanary` admission-mode pins on `firestore.rules` (7 checks, no env) + task guide + README/run-all registration
- [Options-Enabled Symbols] 1831-1863_DOCS-OPTIONS: CODE-REVIEW (PASS — 3 axes in-context, 2 nits) + UAT (Complete, QA #1879 — S1–S4 green) + changelog
- [Options-Enabled Symbols] 1831-1865_BE-IMPL-OPTIONS: `options-enabled-sync.ts` — the single writer for both mirror artifacts: `computeWritePlan`/`parseModeArgs` pure seams + add/`--remove` CLI + single `WriteBatch` (flag merge-sets, `FieldValue.delete()` clears, whole-doc `st-config/optionsEnabledSymbols` with `source:'manual'`, 500-op guard) + `DRY_RUN` plan-only mode; `--from-sa` parses but defers transport to #1867 + node:test diff-table spec (20 cases)
- [Options-Enabled Symbols] 1831-1865_BE-CHORE-OPTIONS: verify script — seam self-test (FAIL-loud) + real add/remove `DRY_RUN` legs vs prod (ghost skipped, report shape, zero writes) + `--from-sa` deferral pin (16 checks, needs ADC, read-only) + task guide + README/run-all registration
- [Options-Enabled Symbols] 1831-1865_DOCS-OPTIONS: CODE-REVIEW (PASS — 3 axes in-context, 3 nits) + UAT (Complete, QA #1898 — S1–S4 green) + changelog
- [Interpolated OHLC Options] 1852-1854_FE-IMPL-OPTIONS: interpolated-OHLC candles on /options/chart (pre-blueprint Stream A) — candle kind in series builder (bull/bear shadeColor, mark fallback) + ParsedObservation open/high/low + response ohlcMethod/ohlcDisclaimer/contractLength envelope + chartOhlcDisclaimer overlay deduped across focused + plotted
- [Interpolated OHLC Options] 1852-1885_SHARED-IMPL-OPTIONS: spread-contracts rewritten to verified SA batch/OHLC wire — mark/bid/ask strings, all-or-nothing OHLC, SpreadBatchRequest/Item/Response {index,ok} envelope, SpreadErrorCode + spec pins; dead types kept @deprecated until #1889/#1893
- [Interpolated OHLC Options] 1852-1885_FE-IMPL-OPTIONS: PlottedEntry → PlottedContractEntry | PlottedSpreadEntry union + isSpreadEntry + PlottedSeriesResponse; PlottedContract.id record key; entry.contractId identity reads → c.id; producers tightened to PlottedContractEntry[]
- [Interpolated OHLC Options] 1852-1885_SHARED-CHORE-OPTIONS: verify script — spread batch + plotted-entry contracts (16 checks, no credentials) + task guide + README/run-all registration
- [Interpolated OHLC Options] 1852-1885_DOCS-OPTIONS: PRD (Approved) + IMPL/TEST ×3 areas + CODE-REVIEW (PASS — 3 axes) + UAT (Complete, QA #1895 — S1–S5 green) + changelog

## [2026-12-05]

### Added
- [SA IV Data] 1737-1801_FE-IMPL-IMP-VOL: FE iv-metrics seams exported for offline verification (Thread #1785, Blueprint #1796) — `intersectRankRows`/`compareRows` from `iv-rank.store`; `IV_RANK_COLUMNS`/`ivRankCellText`/`ivRankRowDeepLink` from `iv-rank.component` (`ColumnDef`→`IvRankColumnDef`); pure extractions, spec-pinned identical
- [SA IV Data] 1737-1801_FE-IMPL-IMP-VOL: scripts/verify/iv-metrics-ui — dry 39 offline checks through the real seams (contract gates, ivN floors, intersect, `?iv=1`, marker/overlay converters); `--live` 11 checks (callPartnerIvRank + st-symbol-lists intersect, callPartnerIvMetrics QQQ, get_earnings_results AAPL + QQQ-empty) via the local RH executor; guide + run-all/README registration
- [SA IV Data] 1737-1801_DOCS-IMP-VOL: CODE-REVIEW (PASS) + UAT (Complete, QA #1850) + AS-BUILT — Topic #1737 closeout; Blueprint #1796 + Thread #1785 resolve
- [Paper Trading] 553-1842_SHARED-IMPL-PAPER-TRADING: signal-expression contracts (Thread #1829, Blueprint #1840) — `SIGNAL_EXPRESSION_VARIANT_LISTS` per-side debit lists + `validateSignalExpressionLists` drift guard; ticket terms `expressionLegs`/`expressionVariantId`/`signalDate` (reuses `OptionLeg`, notional rides `dollarAmount`); `'unfillable'` terminal `StTicketState` + writer `markUnfillable`/`ALLOWED_FROM` + BE `TERMINAL_STATES` + FE `STATE_TO_STATUS`→FAILED — one atomic commit: the union member breaks exhaustive `Record<StTicketState>` consumers in functions + FE without the mapping entries
- [Paper Trading] 553-1842_SHARED-CHORE-PAPER-TRADING: scripts/verify/paper-trading-signal-expr-contracts-1842 — 10 no-creds checks through the real validators + writer deps seam (lists, guard negatives, terms, unfillable lifecycle); run-all/README registration landed via 7295caa9; data-pipeline-st-types-998 state-set pin → 8 states
- [Paper Trading] 553-1842_DOCS-PAPER-TRADING: PRD + discovery (paper-trading-infra naming) + IMPL/TEST ×2 (SHARED #1840, BE #1841) + CODE-REVIEW (PASS) + UAT (Complete, QA #1851) + CONTEXT.md `Unfillable` term

## [2026-12-03]

### Added
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: iv30 overlay indicator module (Thread #1785, Blueprint #1796) — `buildIvOverlayPoints` date→bar-index join with explicit null gaps; `IV30_AXIS_DESCRIPTOR`/`IV30_AXIS_NAME` dedicated left-side axis; `computeIvAxisViewport` visible-window fit (3% pad, ≥0 clamp); `StIndicator.IV30_OVERLAY` + `IndicatorConfig.iv30Data` side-channel (raw IV decimals, never price/log-transformed)
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: IvSeriesStore — session-cached, in-flight-deduped `getIvMetrics` (Thread #1785) — `ensure(symbol)` fires exactly one callable call per symbol per session (OPT_IN — never on first paint, max ~9.9y window requested once); `seriesFor`/`statusFor` read surface
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: iv30 chart-indicator converters + ChartExtras seam (Thread #1785) — `iv-overlay.ts` barrel (`ST_IV30_OVERLAY_INDICATOR`, `iv30Points`, `buildIvOverlayConfig`) + `addIvOverlay` upsert + `ChartExtras.ivOverlay` in `addChartExtras`
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: IV axis window-fit substrate (Thread #1785) — `ivYAxisViewport` slot + setter on the viewport store (the price axis's imperative fit does not reach named axes); `SfChartAxisLike.name` + `SfChartInstance.axes` typing
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: IV axis visible-window fit (Thread #1785; QA F2) — facade writes min/max onto `chart.axes[name=iv30YAxis]` on every window snap beside `primaryYAxis`; async-arrival refit derives the window from `primaryXAxis.zoomPosition/zoomFactor` (stale visibleRange was stomping the fit with full-dataset extents)
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: flex-chart iv30 render (Thread #1785) — adapter `ivOverlaySeries` bespoke computed (index join, bypasses price/log transform) + always-emitted `iv30YAxis` chartAxes entry (visible/chrome toggles only — never the 5-axis shape → no ~3–5s reinit) carrying the live viewport fit via untracked read so `[axes]` reapplies can't stomp it (QA F2 layer 2); template e-series `@if` `yAxisName` + `emptyPointSettings:Gap`
- [SA IV Data] 1737-1799_FE-IMPL-IMP-VOL: surface wiring (Thread #1785) — DAILY-only menu entry + OPT_IN (no fetch on paint) + scope-bypassing `setIndicatorOn` (review remediation — `?iv=1` scope hole in single-W/M); signal-detail `IvSeriesStore` bind-request effect + `extras.ivOverlay`; chart-view `?iv=1` consumer (set-on semantics)
- [SA IV Data] 1737-1799_DOCS-IMP-VOL: CODE-REVIEW (PASS — 3 axes; 1 major remediated in-gate: ?iv=1 scope hole → setIndicatorOn(DAILY) + spec pin; minors: dateToIndex parity, descriptor slim const, stale opposed-side docs) + UAT (Complete, #1810 — S1–S8 + refinement user-verified; in-gate findings F1 axis placement + F2 window-fit verified; SA corpus-depth defect fixed upstream 2026-12-01) + changelog
- [Indicator Library] 261-1088_SHARED-IMPL-INDICATOR-LIB: BE 2-trading-day fold + @st/two-day-bars alias (Thread #1086) — `aggregateDailyToTwoDay<T extends OhlcLike>` in shared/ mirroring the shipped FE contract (series-start anchored pairs, end-dated, trailing odd copied not aliased, volume undefined iff both sides absent); merged pairs spread `{...b}` so `barStatus`/extra fields come from the bar the pair is dated to (review remediation — `{...a}` leaked day-1's interim flag); alias registered in root+functions tsconfig + jest moduleNameMapper — the #1089 FE/BE convergence seam; specs 11/11
- [Indicator Library] 261-1088_BE-IMPL-INDICATOR-LIB: D-vs-2D merged-family signal-count analysis (Thread #1086) — `functions/scripts/two-day-signal-count-1088.ts` runs the nightly composition (`computeIndicatorInterval` → `generateZoneSignals` uptick+zero-cross → IBS partition) on daily vs folded 2D over the prod `symbol-data` slice; match accounting + BACK_DAYS symmetric-window sensitivity + SYMBOLS/ALL/DETAIL/PROJECT envs; `computeIndicatorInterval` exported as the seam. **Result: 4,430 → 2,065 signals (−53%) at median +1 cal-day lag; ~30% pair-boundary artifacts (615 symmetric-window) — #1089 promotion greenlit on this evidence**
- [Indicator Library] 261-1088_DOCS-INDICATOR-LIB: IMPL + CODE-REVIEW (PASS — 3 axes + second pass; 3 majors remediated in-gate: alias registration, forward-window match bias → symmetric sensitivity, `{...a}` barStatus leak → `{...b}`) + UAT (Complete, #1815 — S1–S5 automated incl. user reproduction run; S6 user-judged) + changelog
- [Indicator Library] 261-1820_SHARED-IMPL-INDICATOR-LIB: 2D signal contracts (Thread #1086, Blueprint #1817) — `StSignalTimeframe`/`ST_SIGNAL_TIMEFRAMES` gain '2D'; new `StDetectTimeframe` replaces 9 duplicated literals across detect/emit/replay; `IbsTimeframe` '2D' rides the D-path activation rule (end-dated pair bars); full-series fold conformance contract written into st-two-day-bars; pins: union contents, all four `2D_*` literals, '2D' IBS availability, stale verify-script pin
- [Indicator Library] 261-1820_BE-IMPL-INDICATOR-LIB: 2D types through emit/persist/replay (Thread #1086) — `StSignalType` +4 `TWO_D_*` members ('2D_*' values); `deriveTimeframe` '2D_' prefix before the D fallthrough (exported+pinned incl. emit→parse round-trip); worker supplies `'2D': lastDailyBarStatus` (kills permanent-INTERIM); emit/seam params widened (`signal-detection`×4, `indicator-computation`×2, replay `detectSignals`) unblocking #1823 nightly + backtesting; `sideTag` keeps timeframe (no D↔2D collision); response record fields widened while request unions stay narrow → #1824; gate-field conflation flagged → #1823
- [Indicator Library] 261-1820_FE-IMPL-INDICATOR-LIB: 'TWO_DAY' stamped honestly on datasets/payloads (Thread #1086) — `FlexChartInterval = BarsInterval | 'TWO_DAY'` (BarsInterval stays OHLC-request-pure); real-data 2D dataset re-stamp — the review-caught defect where payloads claimed DAILY; signal-detail pagingStates re-keyed; dead-key comments reframed 'until #1826'
- [Indicator Library] 261-1820_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 2 majors fixed in-gate + pinned) + UAT (Complete, #1828 — S1–S6 green; contract task, no UI leg) + changelog
- [SA IV Data] 1737-1800_FE-IMPL-IMP-VOL: flex-chart earnings render (Thread #1785) — `earnings-markers.indicator.ts` (`EarningsMarkerInput` date+am/pm+label; `resolveEarningsMarkers` am→report bar, pm→next trading bar, no qualifying bar→skip; `EARNINGS_AXIS_DESCRIPTOR`/`EARNINGS_AXIS_NAME` hidden 0..1 axis, always emitted so `[axes]` shape never triggers reinit; `EARNINGS_MARKER_Y` 0.05 bottom anchor); `IndicatorConfig.earningsData` side-channel; adapter `earningsMarkerSeries` bespoke computed (bar-index join, bypasses price/log transform) + hidden `earningsYAxis` pushed last on chartAxes; scatter e-series `xName="index" yName="y" tooltipMappingName="label"` Triangle 8px
- [SA IV Data] 1737-1800_FE-IMPL-IMP-VOL: named-axis tooltip render (QA #1834) — `renderTooltip` branch: Syncfusion's default rendered raw `{index,y}` for yAxisName-bound series; `args.point` is the internal Points object and `pointIndex` a dataSource position (v1 fix used `args.point.label`/`bars[pointIndex]` → wrong-bar header), so the datum is recovered via `series.dataSource[pointIndex]`, header re-dated via `bars[datum.index]`, text explicit — finished marker label / `IV30: x%`
- [SA IV Data] 1737-1800_FE-IMPL-IMP-VOL: surface wiring (Thread #1785) — `IvSeriesStore.ensureEarnings`/`earningsFor`/`earningsStatusFor` parallel one-shot leg on `getEarningsResults` (Promise → `from()`; session cache + in-flight `Set` dedupe; `normSym` helper; toast on error); `earningsMarkerInputs` label `date · AM|PM · Q{q} {year} · EPS $a (est $e)` with null-half suppression (UAT enrichment); `ChartExtras.ivEarnings` + `addIvOverlay(points, earnings)`; signal-detail `ensureEarnings` rides the IV30 gate + `showTooltips` gated on `ivOverlaySelected()` on both daily-config paths (review major — `showTooltips` opt-in infra never enabled on prod)
- [SA IV Data] 1737-1800_DOCS-IMP-VOL: CODE-REVIEW (PASS — 3 axes; 1 major remediated in-gate: showTooltips gate) + UAT (Complete, #1834 — S1–S8 + refinement user-verified on :4210; S2 tooltip defect fixed in-place + retested PASS) + changelog — Blueprint #1796 stays open (#1801 verify task pending)

## [2026-12-02]

### Added
- [Indicator Library] 261-1087_FE-IMPL-INDICATOR-LIB: Two-day (2D) interval in flex-chart sandbox (Thread #1086) — impl `38e78cb8` (ChartIntervalKey.TWO_DAY, `aggregateDailyToTwoDay` sequential pair fold, sandbox wiring, dead-key Records, TB gate → D/W allowlist) + review remediations in-gate: foldBars volume semantics (`undefined` iff both sides absent; partial sums kept; `0+0 → 0`), trailing-bar copy-not-alias (`{...a}` — spec asserts value-equal not identity), `INTERVAL_TO_BARS` comment corrected to the real payload surface (`dataset.interval` stamps dotClick/barSnap/pagingState — DAILY honest for end-dated 2D bars; `BarsInterval` widening decided at #1089); specs 9/9, touched suites 159/159
- [Indicator Library] 261-1087_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes + serial second pass; 2 majors resolved: stale interval-payload comment fixed in-gate, enum dead-key tax deferred-by-design to #1089 with binding ProdIntervalKey + anchoring + BE-contract notes) + UAT (Complete, #1812 — S1–S10 + refinement + regression user-verified on /dev/flex-chart SPY real mode) + changelog — Thread #1086 stays open (#1088 eval pending, #1089 BLOCKED)
- [Paper Trading Infra] 553-1805_SHARED-IMPL-PAPER-TRADING: Signal-rejection record kind + curation contracts + dot constants (Thread #1117, Blueprint #1648) — SignalRejectionDoc self-describing anchored record + SetSignalRejection{Request,Response} + OpenSignalReviewResponse.rejections + per-row disposition/rejected fields (accept/reject/undecided tri-state on the wire); StPaperTradingKind.SIGNAL_REJECTION → st-paper-trading/signal-rejections/items anchor path (+kind-set spec pins); ST_ACCEPTED_DOT_* (16px Circle backing ring #ffd54f) + ST_REJECTED_DOT_* (Cross ghost #9e9e9e) constants for the curation dot states
- [Paper Trading Infra] 553-1805_BE-IMPL-PAPER-TRADING: setSignalRejection callable + openSignalReview rejections join — set/clear one occurrence's rejection at signal-rejections/items/{signalId} with claim-check failed-precondition when a PaperTrade already claims it; rejections join rides the stamp+claims open seam; exported onCall; +162 spec lines (write/clear, claim conflict, join)
- [Paper Trading Infra] 553-1805_FE-IMPL-PAPER-TRADING: flex-chart primitives — highlightDate input applies .flex-dot-date-hit directly to rendered scatter markers via _Series_{s}_Point_{p} DOM lookup (no config rebuild — the feed changes per cursor bar; RAF re-apply covers marker-DOM replacement on refresh); shiftKey snapshot via mousedown into dotClick payloads (IMouseEventArgs has no modifiers); goToIndex/goToDate → goToXIndex centers the X window through the pager pan path, first-bar-on/after resolution + bounds clamp; markerSize option for the accepted ring
- [Paper Trading Infra] 553-1805_FE-IMPL-PAPER-TRADING: Curation-disposition dot partition — dotDispositionKey `${d}|${signalType}` (dot-scoped, symbol-less) + partitionByDisposition; addAcceptedDots ring sibling declared before the emitted series (draws under the dot); addRejectedDots 'X' ghosts MERGING emitted+suppressed streams into one -rejected sibling; addChartExtras partitions all four uptick streams; signal-detail dotDispositions + highlightBarDate inputs on the daily-capable charts + pageActive/jumpToActive/goToActiveChartDate nav methods
- [Paper Trading Infra] 553-1805_FE-IMPL-PAPER-TRADING: Reject flow + tri-state filter + go-to date + batched mint on /signals/symbol-review — store.toggleReject per-row rejectPending; occurrenceFilter all|accepted|rejected|undecided (default all, composes with IBS toggle); mint queue+pumpMints drains in-flight clicks as ONE items[] call (one bars read, no ledger transaction contention — the S17 slowness root cause); OCCURRENCE_ROW_LIMIT=150 + "Show N older" footer + content-visibility:auto; pager controls moved into .page-top band (nothing overlays the chart); go-to-date control + row-click chart nav; .list-pane 300→264px with supp-shown variant, 'supp' chip, reject-pinned grid column, vertical-align normalization; pickerSort default 'alpha'
- [Paper Trading Infra] 553-1805_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — foreign-session hunk attribution mapped at ship) + UAT (Complete, #1809 — S1–S17 user-verified; deploy-gap finding: stale openSignalReview bundle fixed by targeted redeploy in-gate) + changelog
- [Indicator Library] 261-1760_CONFIG-IMPL-INDICATOR-LIB: @st/dot-placement alias registered at all three sites (root tsconfig paths, jest moduleNameMapper, functions tsconfig paths) — impl `00fb59c7` (Thread #1816)
- [Indicator Library] 261-1760_SHARED-IMPL-INDICATOR-LIB: shared/st-dot-placement — EMA-20 close centerline (SMA-seeded, undefined pre-warmup, carry-forward on NaN = Pine f_ema semantics) + placeSignalDotY (anchor ∓3%, bar-extreme fallback, tolerant bar shape) — impl `512f6696`; 20 spec pins
- [Indicator Library] 261-1760_BE-IMPL-INDICATOR-LIB: generateZoneDotMarkers exported + rewired to the placement line; generateTriggerBandsDotMarkers on band-edge ∓3% (documented deviation); computeATR/ATR_OFFSET_MULT/TRIGGER_DOT_ATR_MULT removed; +5 node:test pins — impl `aeebb466`
- [Indicator Library] 261-1760_FE-IMPL-INDICATOR-LIB: st-trend-rider-dots toDot → placeSignalDotY(line[idx]); sandbox trigger-bands-local same rewire; all ATR placement code gone FE-side; +4 spec pins — impl `8b071292`
- [Indicator Library] 261-1760_SHARED-IMPL-INDICATOR-LIB: Pine hand-mirror — rb-st-zones f_ema(close,20) + stDotLongY/ShortY at all 16 plot sites, rb-st-trigger-bands band∓3% (resolves the old ATR warmup divergence); parity audits 1676 (45/0) + 878 (28/0) repointed — impl `67aec019`
- [Indicator Library] 261-1760_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes; major finding Pine divergence remediated in-gate + 4 minors) + UAT (Complete, #1813 — S1–S5 + refinement user-verified) + changelog; #1760 re-homed from Topic #553 to Thread #1816

## [2026-11-29]

### Added
- [SA IV Data] 1737-1798_FE-IMPL-IMP-VOL: IV-rank snapshot table at /options/iv-rank (Thread #1785, Blueprint #1796) — IvRankStore signalStore (load fetches getIvRank$ once + opens the list subscription; listMembers sorted deduped PRIMARY∪SECONDARY union; displayRows membership ∩ snapshot intersect only — canonical member casing, uppercase-normalized wire lookup; visibleRows symbol filter → single-level sort, absent values sink last both dirs) + IvRankComponent dumb view — 13-column dense table (symbol + ivRank/ivPct/ivN × {30,60,180,360}), per-cell contract gates (ivRank needs ivN≥2, ivPct ivN>0, absent → —), click-sort headers ↑/↓, symbol filter, header carries asOfDate + "N of M list members ranked" coverage stat, row click → chart-view?symbol&iv=1 deep-link (consumed by #1799), loading/error/empty/zero-match states, vl page-shell + table-wrap scroll containment; wiring — AppRoutes.IV_RANK 'options/iv-rank' + PAGE_INFO + lazy authGuard route + Options nav item after Backtest, pinned nav-sections arrays updated; QA remediations in-gate — spec'd minN floor control removed (F1: unsatisfiable on short windows, ivN30 maxes ~21 → first short-window sort blanked the table), missing-member — rows removed (F2: prod probe — 296 members vs SA's 130-symbol universe → 74% empty rows); specs: store 14 + component 9, 23/23 green, tsc clean
- [SA IV Data] 1737-1798_DOCS-IMP-VOL: CODE-REVIEW (PASS — 3 axes; convergent minors remediated in-gate: symbol-case normalization, computed-block restructure, empty-table affordance, spec hardening; doc-drift: phantom iv30 column removed — wire-verified 13-field contract) + UAT (Complete, #1806 — S1–S5 spec-pinned + live wire 130 rows @ 2026-11-27; F1/F2 user-found, remediated in-gate) + PRD/IMPL/TEST drift corrections + changelog
- [Paper Trading Infra] 553-1751_FE-IMPL-PAPER-TRADING: Symbol-review pane UX (Thread #1117, Blueprint #1648) — signal-review.store pickerCollapsed/pickerFilter/pickerSort (PickerSort alias) + visiblePickerRows pure filter+sort transform (second withComputed block; pickerRows untouched) + newSignalCount unfiltered rail badge + toggle/set methods; symbol-review page .page-top band hosting app-chart-toolbar beside the title (page-level strip via page-scoped ChartToolbarStateService + UiStateService — toolbar fully outside the chart container), sort select in .picker-header + full-width standard-height filter input, collapse drops the rail column entirely (.list-pane-header: expand chevron + rail-badge + collapsed-symbol), scroll containment on .symbol-list only with sticky header/tools, [showToolbar]="false" + [dotHover]="true" on signal-detail; signal-detail dotHover passthrough input bound on all 4 flex-chart instances; flex-chart opt-in dotHover — mousemove parses Syncfusion marker id (_Series_{N}_Point_{M}) gated on chart.series[N].type==='Scatter' (in-place zOrder-sort invariant, version-pinned), .flex-dot-hovered (scale 1.7 via transform-box:fill-box + --fc-axis-text ring) + pointer cursor, clearDotHover on leave/remount/destroy/disabled, host-scoped marker lookup; chart-instance.types SfChartSeriesLike.type?; AC4 row↔dot sync deferred to #1761 (interaction layer); specs: store +4, page +6 (MockChartToolbarComponent), signal-detail +1, flex-chart +8 edge pins
- [Paper Trading Infra] 553-1751_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes; 1 major resolved by AC wording + #1761 hand-off; 15 findings remediated in-gate) + UAT (Complete, #1789 — 3 user passes; F1–F6 findings iterated to PASS) + changelog
- [Paper Trading Infra] 553-1761_FE-IMPL-PAPER-TRADING: Snap-to-bar cursor + signal-row highlight on /signals/symbol-review (Thread #1117, Blueprint #1648) — flex-chart opt-in snapToBar input + barSnap output (FlexChartBarSnap {index, date, interval}); V-line locks to bar centers via inverse index→pixel mapping, deduped by lastSnappedIdx, emits null on mouseleave / X-bounds exit / dataset swap via clearBarSnap(); signal-detail snapToBar/barSnap passthrough on all 4 app-flex-chart instances (triple W/M/D + single); symbol-review page snappedBarDate signal → highlightedOccurrenceIds computed gated on BarsInterval.DAILY (cross-grain guard — W/M snaps keep the cursor but flag no rows) → onBarSnap → occurrence-list [highlightedIds]; occurrence-list .bar-hit accent ring + afterRenderEffect scrollIntoView({block:'nearest'}) on .occ-row.bar-hit; review remediations in-gate (DAILY gate, tracked-dep reset-effect fix, visibleRange.delta>0 NaN guard, scroll DOM-index join collapse); specs: flex-chart +page +occurrence-list coverage, 88 green in touched files
- [Paper Trading Infra] 553-1761_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes; 0 critical/major, 8 minor: 5 remediated in-gate incl. cross-grain DAILY join guard) + UAT (Complete, #1795 — S1–S8 + refinement user-verified) + changelog
- [Strategy Manager] 137-1716_FE-IMPL-STRAT-MANAGE: Signed economics + market-date staleness on the strategy dashboard (Thread #1690, Blueprint #1709) — listStrategyPositions trade-adapter emits per-row netCost (leg-aware premium sign: credit +/debit −, conditional spread so the unpriceable leg-less PENDING renders '—', never zero-fills) + strategy (trade.expression) + leg quantity + per-row marksAsOf; open-table columns pinned to Open Date | Symbol | Strategy | DTE | Expiration | Legs | Capital Requirement | Initial Cost | Current Value | Net PnL | Instance (trailing, muted) — Legs renders uniform legSummary 'S 580p'/'L 560p'/'L 3sh' across CSP/PDS/IC/NS/EQ, FE strategy-code fallback parses the code out of either instanceId era for the pre-deploy window; money columns render accounting parens + green/red classes (Capital neutral per QA); marksAsOf/isStaleMark normalize heterogeneous stamps through markMarketDate → PT market-date (PT_DATE_FMT en-CA → sortable YYYY-MM-DD) so write-time vs quote-observation stamps unify on the same market day — 'stale' now means an earlier market day only; formatDate UTC off-by-one fixed via parseIsoDateLocal (also repairs the pre-existing Expiration column); .dse-tabs Open | Closed | Equity — the equity curve moved off the split layout into a third tab (dashboard-split removed entirely, curing the flex-start unbounded chain that broke row scroll), .table-wrap scrolls rows under the sticky dense-table thead with page chrome frozen; new shared utils/strategy-position-display.util.ts (legSummary, strategyCode+fallback, formatPositionDate, dteRemaining, accountingMoney) consumed by dashboard + manage-results-dialog — dialog position rows replaced by a real Initial Cost | uP&L table (full leg/date/strategy cells, parens + sign-colored P&L stats, dialog widened, fmt retired); pass-4/5 — multi-column sort on both tables (click asc→desc→remove, {priority}{arrow} indicators + primary-field group row banding, option-chart catalog conventions), Symbol select + Strategy select repointed from instanceIds to strategy codes (both client-side table filters — no strategy/symbol stats scopes exist upstream; positions always fetch unfiltered), new Close column after Symbol resolving the underlying's daily close on the row's mark date via ChartService.dailyCloses$ (symbol-data year shards, last-bar-≤ fallback), trailing Actions column placeholder, Manage Strategies flex-end-aligned + target=_blank; pass-6 — Trading Days column after Net PnL (tradingDaysRemaining weekday count through expiration, holiday-blind per upstream convention, sortable); QA remediation — netCostTitle/currentTitle tooltips deleted (stale tag keeps its marked-date tooltip as the only mark-date surface), statusLabel + OPTIONS_POSITION_STATUS_LABELS dead code removed; data cleanup at user direction — 32 stale legacy-era SCHB-CSP trade docs (marks frozen at open) deleted from st-paper-trading/trades/items → BUG #1792 closed, and 705 rogue pre-system 2025-08-17 equity-curve points purged across stats docs (the flattened every curve's x-domain); specs: dashboard 33 + store 24 + dialog 15, trade-adapter 25/25
- [Strategy Manager] 137-1716_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes; 2 majors remediated in-gate: netCost ?? 0 zero-fill → conditional-spread undefined propagation, raw-string staleness compare → market-date normalization; minors: dialog premium render, formatDate off-by-one, TZ-safe spec stamps) + UAT (Complete, #1790 — two user passes: F1–F6 then pass-2/3 findings (column renames+reorder, tab group, scroll fix, legacy-doc deletion, equity-curve purge, Legs unification, dialog table rework), all remediated in-gate) + changelog
- [SA IV Data] 1737-1797_FE-IMPL-IMP-VOL: IV callable plumbing (Thread #1785, Blueprint #1796) — CallableName.GET_IV_METRICS/GET_IV_RANK pinned to the deployed onCall exports; new dedicated IvMetricsService (features/savant-trader/services) with getIvMetrics$/{symbol,from,to,metrics?} and getIvRank$/{GetIvRankRequest} httpsCallable wrappers typed end-to-end on @iv-metrics/contracts (inCtx + defer + map(res.data) + tap error log — promoteToTracked$ precedent, errors propagate, never a silent empty); RobinhoodMcpClient.getEarningsResults(symbol) typed method over executeTool('get_earnings_results') mapping string-EPS → number via toNumber, malformed rows (missing report.date or timing outside am/pm) skip with console.warn per the normalizeOrders convention, year/quarter nullable (no fabricated 0); EarningsTiming/EarningsResult types on robinhood-mcp.types; specs: iv-metrics 8 + mcp-client 5 — request-shape, mapping, error-path, malformed-row pins; review remediations in-gate (drift-fabrication major, getIvRank$ object-param, metrics empty-whitelist guard)
- [SA IV Data] 1737-1797_DOCS-IMP-VOL: PRD #1785 (iv30 opposed-axis overlay + /options/iv-rank table on PRIMARY∪SECONDARY) + IMPL/TEST plans (FE Blueprint #1796, 5 tasks) + CODE-REVIEW (PASS — 3 axes; 1 major remediated in-gate) + UAT (Complete, #1803 — live legs: callable --live 50/50, real get_earnings_results wire shape) + changelog
- [Indicator Library] 261-1726_FE-IMPL-INDICATOR-LIB: FE sandbox zero-cross dots via shared detector + IBS partition (Thread #1665, Blueprint #1674) — detectZoneSignalDots is now the single merged-family FE emitter (detectZoneUptickCandidates + detectZoneZeroCrossCandidates → index-sort → partitionByIbs — the same composition BE generateZoneSignals uses, so FE↔BE parity is structural); review-gate remediation collapsed the dead uptick-only detectZoneUptickDots/family seam (spec-only caller); sandbox twoDayZoneDots computeds feed addChartExtras emitted+suppressed sets so 2D renders the full dot set (crosses are 49–64% of the live SPY candidate set — ~half the dots were missing before); QA F1 — picker options renamed 'ST Trend Rider V{1,2} Dots' (options.name legend spec-pinned) + per-option params strips folded into a compact inline header group (V1/V2 tag + markerVisibility select + IBS field, tooltips, data-testids preserved); base-indicators ChartExtras doc note records merged-set semantics behind the uptick* names (persisted localStorage keys — not renamed); specs: #1679 suite repointed (fixtures cross-free), merged-family describe, #1727 parity spec recomposed against the merged dotMarkers path, sort spec asserts exact timestamps, mirror specs, mock-leak beforeEach — 135/135 touched suites, full jest 22,318/22,318
- [Indicator Library] 261-1726_FE-CHORE-INDICATOR-LIB: X-axis date label follows the vertical crosshair (QA F2) — the crosshair date label was pinned at left:50% top-center; it now rides the V-line like the price label rides the H-line: always-rendered div positioned via the same rAF pattern — hovered chart's mousemove sets left to the line's x (snap-to-bar centers it on the bar), ChartSyncOverlayComponent positions it on the synced V-line for sibling charts (hideLines(includeDateLabel) split so the hovered chart's writer isn't clobbered); translateX(-50%) centered, clamped inside the wrapper so it can't slide half off-chart; hides on mouse-leave / X-bounds exit / synced bar off-screen; applies to every app-flex-chart surface — 542/542 flex-chart specs green
- [Indicator Library] 261-1726_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes; convergent major remediated in-gate: dead detectZoneUptickDots deleted → single merged emitter; minors: sort-spec identity, mock leak, mirror specs, #1727 parity retarget) + UAT (Complete, #1791 — S1–S3 automated incl. 8/8 live parity on SPY emitted+suppressed index sets vs dotMarkers V1/V2 × D/W; S4–S6 + refinement user-verified; F1/F2 findings remediated + re-verified) + changelog

- [Paper Trading Infra] 553-1802_FE-IMPL-PAPER-TRADING: Dot-click mint toggle, month shading, chart paging on /signals/symbol-review (Thread #1117, Blueprint #1648) — flex-chart dotClick output: chartMouseClick parses the same _Series_{N}_Point_{M} marker id as hover (scatterHit — single parse+series-type-gate site) and emits {seriesIndex, pointIndex, datum, interval} gated on a live dataset, non-dot clicks silent; FlexChartPager contract (page/jumpTo) + pagingStateChange output — facade setXZoomPosition mutates primaryXAxis.zoomPosition through Syncfusion's own refreshAxis/refreshBound pan path (animateSeries=false), bounds dedupe-emitted via lastPagingState; chartMouseUp recaptures axis state — vendored pan fires no zoomComplete/scrollEnd so toolbar-pan left pager bounds stale (review finding, zooming.js:271-272); zoom-toolbar-hidden wrapper class + ::ng-deep rule hides the persistent _Zooming_KitCollection group Syncfusion never removes — show/hide actually hides on every app-flex-chart surface (QA F3); ChartScatterPoint carries {d, signalType} on zone-dot families (identity ride-through, absent on non-tradable families); signal-detail dotClick passthrough on all 4 charts + pager input with « ‹ › » overlay disabled at bounds, routed to the active cell via activeChartInterval (per-chart, documented — W/M/D share no bar grid); symbol-review onDotClick joins the real occurrence row (signalBarDate+signalType) → confirmed store.toggle, daily-grain gated; store.toggle mintable guard — ghost/suppressed + no-row clicks are hard no-ops at the mutator; occurrence-list name cell dropped (direction + V1/V2 chip carry identity) + alternating .month-band shading keyed on signalBarDate YYYY-MM slice (year-safe, first group unshaded) → surface-container-high (QA F1 — -low was indistinguishable); row grid packs left + .list-pane 420→340px reclaiming the dead column for the charts (QA F2); specs: flex-chart +11 (dot-click, paging bounds/jumps/dedupe, toolbar-hide), signal-detail +6, page +3, occurrence-list +3, store +1
- [Paper Trading Infra] 553-1802_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes, 2 passes; 13 findings remediated in-gate: erased datum contract → ChartScatterPoint cast, unpinnable imperative seam → FlexChartPager interface, pan/zoom paging staleness → chartMouseUp recapture, duplicated hit-test → scatterHit, id re-derivation → real-row join) + UAT (Complete, #1804 — S1–S11 user-verified; F1 shading/F2 dead-column/F3 toolbar-hide remediated) + changelog
- [Indicator Library] 261-1731_SHARED-IMPL-INDICATOR-LIB: FE band indicators delegate to @st/trend-bands (Thread #1665, Blueprint #1672) — the residual dup from the #1727 hoist excised: st-trend-bands.indicator.ts dropped its private emaSeries+computeBand (~105 lines) so calculateStTrendBands/computeAllBands destructure band1-4 from computeStTrendBands(bars) (PriceBar structurally satisfies OHLCV — no cast); st-trend-band-width.indicator.ts dropped its private emaSeries+computeBandHL (~67 lines) so computeBandWidthSeries pulls band{1..4}.h/.l — the %-of-close width formula + validSetup regime stay local (FE-specific, no BE counterpart); BE/FE visual parity is now structural — chart-data-adapter's computeAllBands fallback and the BE callable's bandData derive from the same module; runtime parity audit (old math verbatim from HEAD vs shared engine): 0 mismatches, 5 fixtures × 4 bands × 6 fields incl. NaN-hole edge — the documented NaN carry-forward drift was unreachable in this dataflow; stale docs corrected in-gate (htfMultiplier documented as 5 → actual 3; pane lower-1 → lower-4); deferred: inert ctfFastLength/ctfSlowLength picker params; specs: 13 new (4 delegation pins via requireActual spy-wrap, byte-identical adapter parity, jagged carry-forward, non-vacuous validSetup), 22,462/22,462 full suite green
- [Indicator Library] 261-1731_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes, 2 passes; 5 in-gate remediations: tautological jagged test → carry-forward oracle, vacuous validSetup fixture → two-regime data, dead i0 ceremony, stale docs ×3) + UAT (Complete, #1808 — S1/S2 automated incl. runtime parity audit; S3–S5 + refinement user-verified) + changelog
- [Indicator Library] 261-320_DOCS-INDICATOR-LIB: UAT (Complete, #324 — S1 removal pins: 0 client-side zero-cross identifiers; S2 5 suites/83 tests; S3 tsc clean-in-scope + ng build; S4–S8 + refinement user-verified — BE dotMarkers on signal-detail D/W + quick-charts, no zero-cross toggle, per-version colors) + changelog — closes Blueprint #318 + Thread #304 (impl 87c0ade0 landed 2026-09-14)
- [Strategy Manager] 137-1717_FE-IMPL-STRAT-MANAGE: Multi-leg display, row→manage/analysis links, canonical variant names (Thread #1690, Blueprint #1709) — options-strategy-dashboard open + closed tables gain a per-row ▸ expander opening a leg-detail row (side/type/strike/qty/exp/open/premium for every leg; Set-keyed independent expansion, hidden on legless rows, track $index, aria-label); row actions cell → manage link /options/strategy/manage?instance={instanceId} + analysis link /options/strategy/backtest/analysis/{instanceId} (noopener new tab, absent when instanceId empty); strategy-manage variant cell + filter haystack + sort key all route through variantName() → variantDisplayName with authored-name fallback on malformed variants (review MAJOR: cell rendered canonical but filter/sort read the stale stored name — stale rows were unsearchable); ?instance= queryParam seeds filterText in ngOnInit (visible filter input); manage-create-strategy suggestedName delegates to variantDisplayName on a lite ManageVariant from live leg inputs (name() cycle avoided) + legsFromInputs extraction shared with draftVariant; specs: 95 focused green — expansion/detail/link pins, deep-link seed, canonical cell+filter+sort, malformed-variant fallback, legless guard
- [Strategy Manager] 137-1717_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes, 1 convergent major remediated in-gate: variant column filter/sort now reads the canonical name; minors: share-leg render, track $index, aria-label, legs-map extraction, legless/malformed/sort pins) + UAT (Complete, #1807 — S1+S3–S7 user-verified on live app; S2 N/A no covered calls) + changelog
## [2026-11-28]

### Added
- [Trading Indicator Library] 261-1725_SHARED-CHORE-INDICATOR-LIB: Correct EPSILON bound comment example in st-signal-filter.ts — 1−0.15 === 0.85 as identical IEEE-754 doubles (dead example); corrected to T=0.9 (1−0.9 = 0.09999999999999998 < literal 0.1), the case the spec now pins
- [Trading Indicator Library] 261-1725_BE-IMPL-INDICATOR-LIB: Zero-cross IBS partition contract spec suite (Thread #1665, Blueprint #1673) — 'zero-cross contract (#1725)' describe in indicator-marker-path-ibs-1728.test.ts: candidate contract pin ({index, direction} via shared detectZoneZeroCrossCandidates), long ≥T / short ≤1−T bound matrix × V1/V2 × D/W (8 cells), EPSILON pin T=0.9/ibs=0.1 (genuinely bound-dependent), no-re-fire pin + emit-after-suppress complement
- [Trading Indicator Library] 261-1725_DOCS-INDICATOR-LIB: IMPL as-built note (no st-signals record path for zero-cross — documented intent, #319) + CODE-REVIEW (PASS — dead EPSILON pin + missing emit-after-suppress remediated in-gate) + UAT (Complete, #1784 — S1–S5: 81/81 node:test, 28/28 live verify on SPY) + changelog
- [Watchlist management] 465-1778_BE-REFACTOR-WATCHLIST: Extract shared callable preamble — new functions/src/partner-callable-shared.ts (TICKER_RE + invalid + mapPartnerError); iv-metrics.callables.ts refactored off its third verbatim copy (73-pin regression green)
- [Watchlist management] 465-1778_BE-IMPL-WATCHLIST: promoteToTracked callable + pending st-symbols promotion contract (Thread #1345, Blueprint #1776) — new functions/src/tracked-symbols.callables.ts with deps-injected handlePromoteToTracked + onCall export (invoker:'public', request.auth?.uid → unauthenticated): validate via shared preamble → read st-symbols/{SYM} dedupe (enabled:true → already-tracked, fresh promotion.status:'pending' → already-pending, stale pending past PENDING_TTL_MS 15-min lease or 'rejected' → retry) → pending doc merge-write {symbol, enabled:false, source:'manual-add', promotion:{requestedAt,'pending'}} (createdAt preserved, rejectReason delete-sentinelled on retry) → SA call → {status:'accepted'|'rejected',reason}; sync SA reject flips promotion.status:'rejected' + rejectReason; PartnerHttpError → partnerHttpErrorToCallableCode with doc left pending (lease covers retry); new functions/src/tracked-symbols-proxy.ts callPartnerAddTrackedSymbol POSTs {symbol, source:'manual-add'} via generateIdTokenWithEmail OIDC + fetchWithRetry with per-endpoint URL/AUDIENCE env overrides, fail-closed body normalization (only explicit accepted/ok:true → accepted, rejected/ok:false → rejected+reason, anything else throws); StSymbolPromotion + StSymbol.promotion schema ({requestedAt, status:'pending'|'rejected'|'enrolled', rejectReason?}); PartnerEndpointPath.ADD_TRACKED_SYMBOL='partnerAddTrackedSymbol' + req/resp types; index.ts export; 38-pin spec suite (32 callables + 6 proxy) + test:tracked-symbols script
- [Watchlist management] 465-1778_BE-IMPL-WATCHLIST: add-to-tracked verify script — dry + --live + --live-sa — scripts/verify/watchlist-add-to-tracked-1778.ts exercises the handler seam (13 dry checks: validation matrix + unauthenticated reject + dedupe matrix + pending-write ordering + reject flip + PartnerHttpError 503→unavailable) and the proxy seam (400-before-fetch); --live wires buildPromoteDeps to real prod Firestore (ZZZTVERIFY pending write → contract-shape read-back → already-pending dedupe → teardown, pre-existence guard); --live-sa gates the real OIDC→SA POST (upstream 4xx expected until partnerAddTrackedSymbol ships — an accepted call would enroll the verify symbol for real); run-all dry entry + README row + .md guide
- [Watchlist management] 465-1778_DOCS-WATCHLIST: Thread #1345 planning docs + #1778 CODE-REVIEW (PASS — 3 axes; C1 pending dead-state → 15-min lease, M2 auth guard + invoker, M3 --live-sa gating, M4 fail-closed normalization remediated in-gate) + UAT (Complete, #1783 — S1–S5: 13/13 dry, 19/19 live incl. real OIDC→SA transport leg, 32+73+81 spec suites) + SA-REQUEST-add-to-tracked-endpoint doc + changelog
- [Watchlist management] 465-1779_BE-REFACTOR-WATCHLIST: StSymbolPatch hoisted to common/st-collections.ts (merge-patch type with promotion rejectReason delete-sentinel slot) — single shared type for both callables and the symbol-added consumer; tracked-symbols.callables.ts re-exports for spec/verify compat (32-pin regression green)
- [Watchlist management] 465-1779_BE-IMPL-WATCHLIST: processSymbolAdded NEW-landing gate on promotion marker + write-leg invariant (Thread #1345, Blueprint #1776) — per-symbol path extracted to deps-injected handleAddedSymbol + prodAddedSymbolDeps (mirrors handlePromoteToTracked seam); promotion marker presence (any status — pending/rejected/enrolled) → addSymbolToDefaultList skipped + upgrade merge stamps promotion.status:'enrolled' (requestedAt carried, rejectReason delete-sentinelled, source preserved); marker-free publishes (any source incl. absent) keep NEW landing; invariant ALSO enforced at the write leg — addSymbolToDefaultList re-reads the doc and skips on marker, closing the promote-publish race and covering replay/seed callers; malformed-marker requestedAt fallback; new_landed log; 13-pin spec suite + test:sds registration
- [Watchlist management] 465-1779_BE-IMPL-WATCHLIST: NEW-landing gate verify script — dry + --live — scripts/verify/watchlist-new-landing-gate-1779.ts exercises the handleAddedSymbol seam (11 dry checks: gate matrix, source-variant pins, malformed-marker fallback, backfill-fail short-circuit, list-failure resilience); --live wires prodAddedSymbolDeps to real prod Firestore on ZZZGATE1–3 (pending → enrolled+enabled+NEW-skipped, rejected → enrolled+rejectReason-gone, marker-free → NEW-landed, direct write-leg call on marker doc gated, pre-existence guard + all-docs teardown + NEW-list restore); run-all dry entry + README row + .md guide
- [Watchlist management] 465-1779_DOCS-WATCHLIST: #1779 CODE-REVIEW (PASS — 3 axes; M1 StSymbolPatch hoist, M2 gate TOCTOU → write-leg invariant, minors + spec gaps remediated in-gate; BUG #1787 filed for shipped #1778 enabled-clobber) + UAT (Complete, #1788 — S1–S4: dry 11/11, live 20/20 prod Firestore, 94/94 sds, 32/32 tracked-symbols) + PRD/IMPL gate-semantics amendments + changelog
- [Strategy Manager] 137-1715_BE-IMPL-STRAT-MANAGE: 2 PM exit scan → EOD finalizer (Thread #1690, Blueprint #1708) — manage-exit-scan-pass rewritten around priors-first reconcile: terminal + fresh-tick priors carry verbatim (no duplicate eval), stale/missing/error re-eval via SA daily series (RH-outage fallback), OPEN at/past expiry finalizes on the official close, settled positions finalize (series or intrinsic-at-own-expiry) instead of vanishing, orphan carry — matrix never shrinks; share/mixed-leg skip (tick parity), unreadable-doc write protection, registryVersion staleness; new analysis-record-utils.ts (shared isTerminalRecord/carryFirstFire/closeOnOrBefore across both writers) + manage-exit-scan-records.ts (extracted for size); shadow-eval contractCount aligned to trades.length
- [Strategy Manager] 137-1715_BE-CHORE-STRAT-MANAGE: verify strat-manage-exit-scan-1715.{ts,md} — 16 checks on real Firestore (real SA endpoint probe, zero-fetch fresh carry, series eval, settled → expired at real SDS close, intrinsic finalize, orphan carry, pure-carry rerun, cleanup) ; run-all + README registration
- [Strategy Manager] 137-1715_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes; majors fixed in-gate: share-leg parity break, blind-overwrite protection on unreadable priors, non-trading-day expiry walk-back, shared writer utils, legacy verify rewire) + UAT (Complete, #1771 — 16/16 verify, 577/577 spec, 81/81 sds) + changelog
- [Trading Indicator Library] 261-1680_SHARED-IMPL-INDICATOR-LIB: Suppressed-ghost visual vocabulary (Thread #1665) — ST_SUPPRESSED_DOT_COLORS remaps the four solid uptick family hues to brighter material accent tones (#00e676/#ff5252/#b2ff59/#ffab40) keyed on the candidate's own color; ST_SUPPRESSED_DOT_MARKER_SHAPE='Plus' (the '+' glyph — Syncfusion 'Cross' renders 'X'); the visual iterated from dimmed-alpha circles → identity-hue cross → accent plus at lineWidth 3 across QA #1770 refinement feedback
- [Trading Indicator Library] 261-1680_FE-IMPL-INDICATOR-LIB: 3-state zone-marker visibility + suppressed ghosts on all surfaces (Thread #1665, Blueprint #1674) — ZoneMarkerVisibility 'emitted'|'suppressed'|'both' + zoneMarkerSets + ZONE_MARKER_VISIBILITIES + zoneMarkerVisibilityFromParams (legacy showSuppressedSignals:true → 'both' migration inside sanitizeOverrides where the key still exists); ChartExtras.zoneVisibility consolidates gating in addChartExtras (single state prod surfaces / per-{v1,v2} sandbox); extras-signals daily/weekly uptickDotsV{1,2}Suppressed computeds; IndicatorConfig.options.markerShape → e-series marker shape + [width]→lineWidth stroke for line-shape glyphs (scatter blocks bind both); Emit/Supp/Both pill group on chart-view-toolbar + embedded chart-toolbar driven by ChartToolbarStateService.zoneMarkerVisibility; signal-detail/gallery-card/quick-charts/position-card wire suppressed extras + visibility; sandbox per-option Marker Visibility select gates V1/V2 independently incl. 2D local partition; ghost series stamped markerShape:'Plus' lineWidth:3
- [Trading Indicator Library] 261-1680_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 2 passes; C1 dead-seam selector → toolbar binding, M1 dead showSuppressedSignals fallback → sanitizeOverrides migration, M2 duplicated gating → addChartExtras consolidation) + UAT (Complete, #1770 — S1–S7 + refinement user-verified; ghost visual + selector location iterated in-gate) + changelog
- [SA IV Data] 1737-1749_BE-IMPL-IMP-VOL: SA IV onCall wrappers — getIvMetrics + getIvRank callables (Thread #1738, Blueprint #1746) — new functions/src/iv-metrics.callables.ts with deps-injected handleGetIvMetrics/handleGetIvRank + onCall exports (us-central1, ST_ALLOWED_ORIGINS); invalid-argument validation before any proxy call (symbol shape, date guards, >10y span, IV_METRIC_FIELDS whitelist derived from IV_RANK_WINDOWS, data-shape + strict-string checks); PartnerHttpError → partnerHttpErrorToCallableCode (OPTIONS_NOT_ENABLED→failed-precondition, 429→resource-exhausted, 404→not-found, 5xx→unavailable, else invalid-argument); RANK_SORT_FIELDS/RANK_DIRECTIONS shared from the proxy (single derivation); index.ts exports getIvMetrics/getIvRank; 47-pin node:test spec; test:iv-metrics extended to both spec files
- [SA IV Data] 1737-1749_DOCS-IMP-VOL: CODE-REVIEW (PASS — 3 axes; remediated in-gate: data-shape/strict-string validation holes, dead null-check, triplicated constants → shared derivations, catch-path {fn}_error logging, onCall wrapper .catch remap, +11 spec pins; 4 minors deferred as inherited options-contract conventions) + UAT (Complete, #1773 — S1–S6 command-line verified: 73/73 spec, task file clean under typecheck:tests, functions tsc clean, handler runtime probe, registration + scope checks) + changelog
- [Paper Trading Infra] 553-1765_SHARED-IMPL-PAPER-TRADING: Signal-review open-seam + claim contracts (Thread #1117, Blueprint #1648) — OpenSignalReview{Request,Response} slim open seam (server stamps openedAt, returns SignalTradeClaim[]; no st-signals read) + SignalTradeClaim (signalDedupeKey+tradeId join row) + SignalReviewComputedOccurrence FE row type; signalPickFromReviewOccurrence loosened to pick fields; SignalPick.ibs? threads row IBS into synthesized-signal provenance; MINTABLE_SIGNAL_TYPE_RE exported from paper-trading-ids (the signalTradeDesc accept-test shared with the FE's mintable flag)
- [Paper Trading Infra] 553-1765_BE-IMPL-PAPER-TRADING: openSignalReview callable — stamp + claims (Thread #1117, Blueprint #1648) — handleOpenSignalReview with requireSymbol validation stamps signal-review-opens/{uid}/items/{symbol} openedAt and returns previousOpenedAt + claims (trades where signalDedupeKey startsWith {symbol}_); onCall export in index.ts; 26-pin tsx spec covering stamp writes, claim scoping, auth + validation errors
- [Paper Trading Infra] 553-1767_BE-IMPL-PAPER-TRADING: Doc-free mint for computed review candidates (Thread #1117, Blueprint #1648) — backfillSignalTrade synthesizes missing st-signals docs via synthesizeComputedSignal (direction from _LONG|_SHORT suffix, timeframe 'D', status CONFIRMED, sourceRunId 'symbol-review', signalIndicators {ibs} when the pick carries it); persisted doc still wins when present — identity check retained; 4 spec pins (doc-free mint, SHORT derivation, ibs threading, doc-wins)
- [Paper Trading Infra] 553-1759_FE-IMPL-PAPER-TRADING: computedOccurrences — enumerate zone dot-markers into review rows (Thread #1117, Blueprint #1648) — new util maps IntervalData.dotMarkers zone V1/V2 {emitted,suppressed} sets to SignalReviewComputedOccurrence rows, shape-tolerant across the #1728 partition roll; trendStrength/triggerBands annotation families deliberately excluded (chart annotations, not trade-signal candidates — QA F5); suppressed rows non-mintable by design; malformed markers skip
- [Paper Trading Infra] 553-1765_FE-IMPL-PAPER-TRADING: openSignalReview plumbing + curation-claims store (Thread #1117, Blueprint #1648) — CallableName.OPEN_SIGNAL_REVIEW; signal-review.service openSignalReview$ replaces getSignalReviewBundle$ (bundle callable stays deployed for compat); store reshapes to the computed-candidates model — open record + pushed candidates + claims join by signalDedupeKey + narrowed confirmedPatches + dividerIndex anchored on previousOpenedAt
- [Paper Trading Infra] 553-1759_FE-IMPL-PAPER-TRADING: Symbol-review pane consumes computed occurrences (Thread #1117, Blueprint #1648) — page derives candidates from indicatorStore responseFor (same cache key as embedded signal-detail, no second fetch) → setCandidates + IBS-suppressed opt-in; occurrence-list rows switch to SignalReviewComputedOccurrence (family chip + suppressed chip + IBS + mint checkbox); non-mintable rows render '—' dash (.occ-nomint + reasoned tooltip) instead of a look-alike disabled box (QA F6); pending spinner on toggling rows
- [Paper Trading Infra] 553-1759_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes converged; in-gate remediation: requireSymbol, Pick-typed deps, dropKey, typed unknown seam, dead uptickDotsFromHistory chain, narrowed confirmedPatches, suppressed→mintable:false, malformed-marker skip, strengthened divider spec) + UAT (Complete, #1769 — S1–S10 + refinement user-verified; F1 doc-backing → #1767 resolved in-gate; F4 → BUG #1774; F5/F6 fixed post-QA) + changelog
- [SA IV Data] 1737-1750_BE-IMPL-IMP-VOL: iv-metrics verify script — dry + --live (Thread #1738, Blueprint #1746) — new scripts/verify/iv-metrics-1737.ts exercises both seams: handler seam handleGetIvMetrics/handleGetIvRank with param-capturing stub deps (passthrough, 'qqq'→'QQQ' normalization proof, 19 invalid-argument rejects pinning deps.calls===0, 6 error-mapping pins) + proxy seam callPartnerIvMetrics/callPartnerIvRank (7 PartnerHttpError(400) rejects before fetch, IMPL §4); --live wires deps to the real proxy callers (OIDC → SA): metrics every-row date+iv30/date-ascending/echo, rank count+minN+ivRank360-presence+finite-number/absent-key+desc-sort; raw-error capture makes the 401/403 upstream-allowlist-gap message reachable; run-all dry entry + README row + iv-metrics-1737.md guide
- [SA IV Data] 1737-1750_DOCS-IMP-VOL: CODE-REVIEW (PASS — 3 axes; majors remediated in-gate: dead allowlist-403 detection → raw-error capture in liveDeps, vacuous fixture checks → param-capturing stubs + per-endpoint call counts; minors: IMPL §4 proxy-seam list, fail-capable absent-key check, ivRank360 presence, .every rows, TICKER_RE case, empty-rows guard, order-insensitive echo) + UAT (Complete, #1775 — 37/37 dry + 50/50 live; one transient OAuth token-request flake, retry clean) + changelog

### Removed
- [Paper Trading Infra] 553-1759_FE-REFACTOR-PAPER-TRADING: Excise the #1655 persisted-occurrence overlay (Thread #1117, Blueprint #1648) — occurrenceMarkersFromReview + REVIEW_UNCHECKED_COLOR + REVIEW_DOT_ATR_MULT + uptickDotsFromHistory + barIndexByDate/signalDotY removed from signal-marker-converters (spec deleted); addReviewMarkers + REVIEW_OCCURRENCE_DOTS_ID removed from base-indicators; reviewMarkers input removed from signal-detail — the pane draws detector dots from computed output, no overlay layer remains; barrel exports dropped; StSignalItem doc comment notes retired run-ids/signal-history sources

## [2026-11-26]

### Added
- [SA IV Data] 1737-1748_BE-IMPL-IMP-VOL: Typed SA IV proxy callers (Thread #1738, Blueprint #1746) — new functions/src/iv-metrics-proxy.ts exporting callPartnerIvMetrics (GET ?symbol&from&to&metrics=csv; symbol uppercased, absent params omitted) + callPartnerIvRank (GET, optional sort/dir/minN forwarded only when supplied, minN:0 honored); PartnerEndpointPath += partnerIvMetricsV2/partnerIvRankV2 + @iv-metrics/contracts type re-exports in functions/src/types/partner.ts (hub convention); per-endpoint URL/AUDIENCE env overrides (PARTNER_IV_METRICS_URL/_AUDIENCE, PARTNER_IV_RANK_URL/_AUDIENCE); OIDC via generateIdTokenWithEmail + fetchWithRetry; PartnerHttpError w/ extractPartnerCode on non-2xx; local badRequest() 400-before-fetch validation incl. NaN/rollover date guards + IV_RANK_WINDOWS-derived 12-field sort whitelist; JSON.parse wrapped w/ *_parse_error logs; 26-pin node:test suite (fetch-mocked at globalThis.fetch) + test:iv-metrics script
- [SA IV Data] 1737-1748_DOCS-IMP-VOL: CODE-REVIEW (PASS — 3 axes; majors fixed in-gate: RANK_SORT_FIELDS whitelist derived from IV_RANK_WINDOWS covering all 12 contract fields, contract-invalid test fixtures corrected for the typecheck:tests gate, impossible-date NaN/rollover guard, JSON.parse parse-error wrapper) + UAT (Complete, #1766 — S1–S5 command-line verified: 26/26 spec, task file clean under typecheck:tests, functions tsc clean, consumer compile probe, scope check) + changelog
- [SA IV Data] 1737-1747_SHARED-IMPL-IMP-VOL: @iv-metrics/contracts module + alias registration (Thread #1738, Blueprint #1745) — new shared/iv-metrics-contracts.ts exporting IvRankWindow (30|60|180|360 calendar-day windows), IV_RANK_WINDOWS const, IvMetricField, IvMetricsRequest/Row/Response, IvRankSortField, IvRankDirection, IvRankRequest/Row/Response, GetIvMetricsRequest/GetIvRankRequest type aliases; echo fields narrowed to IvMetricField[]/IvRankSortField/IvRankDirection; absent-key semantics preserved (ivN{W} optional on IvMetricsRow, required on IvRankRow; rank/pct optional everywhere); 22-pin spec imported via the @iv-metrics/contracts alias (registered in root tsconfig, functions tsconfig, jest moduleNameMapper)
- [SA IV Data] 1737-1747_DOCS-IMP-VOL: PRD + IMPL/TEST (SHARED Complete; BE Draft for #1748–#1750) + CODE-REVIEW (PASS — 1 major + minors remediated in-gate: echo-field narrowing, calendar-day windows, type aliases, IV_RANK_WINDOWS pin) + UAT (Complete, #1755 — S1–S4 command-line verified incl. functions-side consumer compile) + changelog
- [Trading Indicator Library] 261-1728_BE-IMPL-INDICATOR-LIB: Marker path real OHLC + IBS filter partition + suppressed dotMarkers (Thread #1665, Blueprint #1673) — generateZoneSignals rewritten on shared detectZoneUptickCandidates + detectZoneZeroCrossCandidates → one merged partitionByIbs on real OhlcBar[] (zero-OHLC fabrication removed; emitted ≡ strategy-path emitted); dotMarkers.zoneV* → {emitted, suppressed}; signals.zoneV* emitted-only; ibs on markers+signals; required ibsCtx (always-filtered contract); attachZoneSignals collapses D/W twins + single ATR; FE ZoneDotMarkers type + emitted-only reads with legacy-array tolerance
- [Trading Indicator Library] 261-1728_BE-CHORE-INDICATOR-LIB: verify indicator-marker-path-ibs-1728.{ts,md} — 28 checks on live QQQ bars (emitted ≡ strategy-path per cell, bound-violation pins, real ibs, d===bars[index].d; suppression ~30% D / ~24–30% W); run-all + README registration; test:signal-detection gains the 17-pin spec
- [Trading Indicator Library] 261-1728_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes; 3 majors + minors remediated in-gate: always-filter contract, attachZoneSignals + single ATR, signal-history corpus pin, DOT_MARKER_KEY map, spec-matrix gap) + UAT (Complete, #1756 — automated leg 28/28 verify + 17/17 spec + 343/343 jest; S1–S5 user-confirmed on live chart + st_indicator_series payload) + changelog
- [Strategy Manager] 137-1714_BE-IMPL-STRAT-MANAGE: Position-grain settlement + held-shares sweeps (Thread #1690, Blueprint #1708) — runSettlementPass/runHeldSharesMarkPass rewritten as global sweeps over all OPEN/ASSIGNED option trades minus source=SIGNAL (instance enumeration retired — zombies and STOPPED-instance trades settle); last-leg expiry with per-leg own-expiration closes and CALL support; net-share delivery books real strike cash via SettlementData.deliveryCash — a fully-ITM spread pays the width instead of a fabricated win; governing variant runs exit at net order intrinsic; orchestrator sweeps once per date via Promise.allSettled (runNightlySettlementChain)
- [Strategy Manager] 137-1714_BE-CHORE-STRAT-MANAGE: verify strat-manage-settlement-1714.{ts,md} — 25 checks on real Firestore (zombie settles, signal untouched, spread→shares at short strike, flat spread realized premium−width×100 + intrinsic exit, account cash debited real totals, held-shares mark) ; paper-trading-engine-settlement-724 repaired (new signature + INSTANCE anchor); run-all + README registration
- [Strategy Manager] 137-1714_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — C1 flat-delivery cash accounting fix + M1–M5 + minors in-gate) + UAT (Complete, #1758 — 25/25 verify, 550/550 spec gate, 81/81 sds) + changelog
- [Paper Trading Infra] 553-1655_FE-IMPL-PAPER-TRADING: Symbol-review chart + occurrence signal markers (Thread #1117) — SignalDetailComponent reviewMarkers input → addReviewMarkers overlay ('st-review-occurrence-dots' on the V1-dots scatter type; chart-view unaffected); page embeds the chart-view stack + bundle-keyed reviewMarkers computed (stale-symbol bars guard); occurrenceMarkersFromReview — every occurrence → dot, family hue via anchored _V(\d+)_, checked=solid hue / unchecked=solid gray, outer band REVIEW_DOT_ATR_MULT=2× zone offset (coincident zone dots can't occlude); barIndexByDate typed lookup + signalDotY (computeATR/ATR_OFFSET_MULT exported from st-trend-rider-dots — review fixes: 4 `as any` casts deleted, dead uptickDotsFromHistory realigned); dotMarkers shape-tolerant read for the #1728 {emitted,suppressed} deploy window; 88/88 focused, suite green
- [Paper Trading Infra] 553-1655_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes; 2 majors fixed in-gate: stale-symbol bar supply, duck-typed lookup → typed barIndexByDate; minors: dead import, anchored version regex, suppressed-map lookup) + UAT (Complete, #1740 — S1–S8 + refinement: F1 in-candle placement, F2 marker/zone-dot coincidence, F4 ghost-alpha rejection fixed in-gate; S5 N/A; S7 → #1751 toolbar AC; follow-ups #1751/#1754/#1759/#1760/#1761) + changelog

## [2026-11-25]

### Added
- [Trading Indicator Library] 261-1724_SHARED-IMPL-INDICATOR-LIB: IBS filter on zero-cross markers in rb-st-zones.pine (Thread #1665) — 8 stV*ZeroCross*{Emit,Supp} partition bools off the same stIbsLongPass/stIbsShortPass vars as Trend Rider (no duplicated filter logic — every ST Zones signal family now filters identically); 4 emit plots re-keyed to *Emit; 4 suppressed ghosts behind stShowSuppressed (~35% opacity color.new(…, 65), linewidth 2, V1 circles/V2 cross, force_overlay, "(suppressed)" titles); emission-only single-bar suppression (a suppressed cross simply doesn't emit); gate→filter sweep; honest ulp-margin wording; V2-short ghost overlap documented
- [Trading Indicator Library] 261-1724_SHARED-CHORE-INDICATOR-LIB: Pine parity audit zero-cross block — indicator-lib-1676-pine-parity.{ts,md} to 43 checks: unfiltered-ZC pin inverted into partition+detection+plot pins; partition regexes end-of-line anchored (prefixed names/trailing `and` can't satisfy); detection pin (raw bools = exact sign flips, no `Ibs` token); force_overlay asserts length===8; ghost-opacity pin generalized per suppressed-line (rgb() commas); "(suppressed)" title flagged load-bearing
- [Trading Indicator Library] 261-1724_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes; 1 major + 6 minors remediated in-gate: anchored partition pins, restored detection pin, counted force_overlay, honest ulp wording, ghost-overlap note; deferred MEDIUM → #1728 BE marker-path divergence) + UAT (Complete, #1736 — S1–S3 user-confirmed TradingView SPY 1D + T=0 baseline + ghosts; S4 implicit; S5 skipped — #1676 F1 anomaly stays open, now mechanically testable; QQQ forensic addendum: emitted 54.1% vs suppressed 49.6% 20-bar winRate, descriptive) + changelog

- [Strategy Manager] 137-1713_BE-IMPL-STRAT-MANAGE: Per-tick shadow exit-eval + first-fire accumulation (Thread #1690, Blueprint #1708) — new shadow-eval pass fused into the unified mark tick: every marked OPEN option position carrying strategyInstanceId evaluates against all 6 EXIT_STRATEGIES on the tick's order-exit-price mark (evaluateExit on a 1-bar synthetic series — identical thresholds/EPS); records merge-write into the same {instanceId}_{exitId} analysis docs the EOD scan owns — firstFiredAt/firstFiredMark sticky on first cross, terminal outcomes frozen, a re-cross after the scan rewrote outcome to 'open' resolves at the ORIGINAL fire (date + mark + pre-rewrite excursion), open records refresh + fold excursions per tick, unmarked positions' records carry forward, post-expiry ticks carry prior, share-leg positions skipped for scan parity, multi-expiry → error records; EOD scan readResultDoc carry-forward preserves intraday first-fire on rebuild; orchestrator evalError isolation (marks survive eval failure); AnalysisTradeBase += firstFiredAt?/firstFiredMark?; analytics-only — never closes positions
- [Strategy Manager] 137-1713_BE-CHORE-STRAT-MANAGE: verify strat-manage-shadow-eval-1713.{ts,md} — 37 no-credentials checks over real seams (record shape in order-price space, sticky first-fire, re-cross resolution, doc merge + scan carry-forward, skip paths, orchestrator {trade, mark} wiring + evalError isolation); run-all + README registration; strat-manage-mark-pass-1712.ts repaired (fake positions lacked required trade field — real eval threw under the new wiring); manage-exit-scan-pass.test.ts registered in test:paper-trading (was orphaned)
- [Strategy Manager] 137-1713_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 2 passes; 1 major + minors remediated in-gate: 1712-verify regression, re-cross terminalMark/excursion freeze, share-leg parity, post-expiry carry, stale-error sentinel, aggregate-count parity, parallel doc writes, spec registration; deferred: debit sign-space caveat documented, field-ownership refactor noted) + UAT (Complete, #1742 — S1–S6 green: 37 verify checks, 69/69 specs, 520/520 gate, tsc clean, cron/wiring pins, sibling-verify regression) + CONTEXT.md First-Fire term + changelog

### Removed
- [GitHub read-only issue UI] 619-1667_SHARED-IMPL-DEV-TOOLS: Hand-maintained topic grouping excised end-to-end (Thread #1609, Blueprint #1634) — TOPICS-INVENTORY.md fetch/parse/assign deleted from callables + INVENTORY_PATH dep; group/groupOrder/groupingWarning dropped from LifecycleTreeResponse (+ LifecycleTopic/LifecycleInventoryGroup/UNGROUPED_SECTION/parseInventoryGroups/assignGroups gone); FE sortMode/Grouped↔Issue-# pill/foldGroups/groupingWarning deleted — flat issue-# list is the only mode (sortedFilteredTopics shared computed); new recursive grep-pin spec (~700 files × 19 banned symbols) replaces the whitelist after review found fetchInventoryDoc stubs in unscanned dirs; :host page-host bound fixes the phantom page scrollbar — scroll lives in .topics/.tree-scroll only
- [GitHub read-only issue UI] 619-1667_DOCS-DEV-TOOLS: TOPICS-INVENTORY.md deleted; /proj list --doc excised from rb-skills (proj-list/README/skill/proj-skill-design — submodule bump); DECISION doc (rationale + A–F seed taxonomy archived for the future grp:* metadata grouping) + CODE-REVIEW (PASS, 2 passes) + UAT (Complete, #1741) for #1667; verify guides + registry swept of group assertions
- [RH Scanner] 1098-1309_FE-IMPL-SCANNER: Tracked-mode popup — gallery card chart embed (Thread #1295, Phase #1303) — the data-mode="tracked" fork mounts app-gallery-card-chart fed scanCard (fabricated minimal GalleryCard: scan-{symbol} key, empty occurrences — only symbol + allOccurrences are read); GalleryCardChartStore.ensureBars warm-path on open, gated on non-auth state (settled error/empty slots are terminal, no per-symbol clear — an ensure fired into a dead session would strand the post-reauth mount); inherits card-local chrome (D/W chip, ±50 bars, symbol chip) + internal loading/unavailable placeholders; no gallery toolbar; auth/error shells still win via the state input; untracked fork unchanged
- [RH Scanner] 1098-1309_DOCS-SCANNER: CODE-REVIEW (PASS — 2 passes; 1 major fixed in-gate: auth-window dedupe burn spec-pinned; 1 nit: inert fabrication fields) + UAT (Complete, #1743 — S1–S4 + refinement user-verified live; S5 N/A no reachable auth outage, spec-pinned) + changelog

## [2026-11-24]

### Added
- [Paper Trading Infra] 553-1654_FE-IMPL-PAPER-TRADING: Symbol-review occurrence pane + checkbox toggles (Phase 2, Thread #1117) — OccurrenceListComponent dumb view (checkbox + barDate + signalType + direction + INTERIM/CONFIRMED chip + checked styling + per-row error line + 'new since last visit' divider; onBoxChange DOM snap-back so the box only ever shows confirmed state); SignalReviewStore toggle(occurrenceId) confirmed-not-optimistic mint via generatePaperSignalTrades(signalPickFromReviewOccurrence pick) / delete via deletePaperTrades — created|deduped → checked+tradeId, error → unchecked+surfaced, deleted|notFound → unchecked, failed → stays checked+reason; per-row togglePending/rowErrors; dividerIndex computed (null stamp → all new; suppressed at edges); confirmedPatches session overlay + res.symbol bundle keying + queueSeq guard + symbolOpenedAt session-stamp merge (select×toggle interleave + ngOnInit parallel-fire resurrect fixes); page wiring + 50/50 focused specs
- [Paper Trading Infra] 553-1654_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 2 passes; 2 majors fixed in-gate: checkbox/ledger DOM divergence via onBoxChange snap-back, select×toggle interleave dropping confirmed mutations via confirmedPatches overlay; minors: queueSeq + symbolOpenedAt merge, res.symbol keying, rowErrors same-symbol clear, request-arg pin) + UAT (Complete, #1729 — S1–S10 user-verified; S5 N/A no cohort rows; S9 armed: stale-barStatus mint refusal honest + snap-back; in-gate data repair 44,343 stale barStatus flags across 904 symbols) + changelog
- [Paper Trading Infra] 553-1729_FE-BUG-PAPER-TRADING: auth-session wipe on full reload — removed redundant setPersistence(auth, browserLocalPersistence) in app.config (indexedDB-local is already the SDK default; the explicit call on a restored/signing-in Auth can wipe the stored firebase:authUser session — fired by dev-server full rebuilds during #1654 QA; window-flag guard only covered same-page HMR)
- [Trading Indicator Library] 261-1727_SHARED-IMPL-INDICATOR-LIB: Hoist ST signal engines + IBS filter stage into shared/ (Thread #1665) — git-moved zone engines primitives/st-trend-bands/st-zone/st-zone-v2 functions/src/indicators → shared/st-*; new shared/st-signal-detect.ts (detectZoneUptickCandidates / detectZoneZeroCrossCandidates → filter-agnostic SignalCandidate[], READY→FIRED latch consumed inside the detector) + shared/st-signal-filter.ts (partitionByIbs sole emit path; Partitioned<T> adds ibs, filter-agnosticism type-enforced via removal of ibs? from ZoneSignalCandidate); signal-detection.ts → thin emit wrappers (emitZoneSignals); FE st-trend-rider-dots → emitter delegating to shared detector (local state machine deleted, optional version param); FE st-zone/st-zone-v2 delegate to shared engines (BE strict up/dn semantics — intentional divergence resolution); @st/signal-detect + @st/signal-filter aliases (root + functions tsconfig, jest); gate→filter vocabulary rename across live code; new st-signal-detect.spec (11 edge pins incl. NaN asymmetry) + st-signal-filter.spec + cross-surface parity describe
- [Trading Indicator Library] 261-1727_SHARED-CHORE-INDICATOR-LIB: verify indicator-lib-shared-engine-1727.{ts,md} — 41 real-SPY-bar checks (BE emit wrappers ≡ raw detector + partition across V1/V2 × D/W × uptick/zero-cross, all 8 cells); run-all + README registration; @st/* import rewires in 6 sibling verify scripts
- [Trading Indicator Library] 261-1727_DOCS-INDICATOR-LIB: DECISION (shared signal-engine hoist) + CODE-REVIEW (PASS — 3 axes; in-gate: type-enforced filter-agnosticism, emitZoneSignals composition, alias-table fix, detectLastBarSignals param-order alignment, new detect spec) + UAT (Complete, #1732 — 41/41 automated green; S1–S7/S9 visual parity user-confirmed) + AGENTS.md signal-algorithms rule + changelog
- [RH Scanner] 1098-1308_FE-IMPL-SAVANT-TRADER: Untracked candle chart + on-demand bars store (Scanner Row Actions) — ScannerChartStore session-scoped SignalStore: ensureBars(symbol) → RobinhoodMcpClient.getEquityHistoricals (canonical #1259 path — symbols[]/RFC3339/interval 'day'/adjustment 'split', shape validation, toolError→RobinhoodMcpError AUTH gating), in-flight dedupe, session cache, settled-error terminal, clearError reauth seam; scanner-historicals.util historicalsToBars composing canonical equityWireBarToOhlc/ohlcToPriceBar + sort (PT-midnight x) + smaOverlays [10,20,50] null-warmup; popup untracked fork via single bodyView switch → FlexChart candles + 3 SMA lines (custom series, 60 visible bars, no toolbar/dots/scrollbar/crosshair, palette candle colors); QA-gate placement fixes — overlay re-anchored to a viewport-center Point (center/center position, HIDE_DELAY 250→600) after bottom-edge clip, fixed-size 660×400 body across all states after first-hover pane-growth clip (CDK never repositions on pane resize); onReauth clears+retries+emits
- [RH Scanner] 1098-1308_DOCS-SAVANT-TRADER: CODE-REVIEW (PASS — 3 axes; 3 majors remediated in-gate: canonical getEquityHistoricals path, clearError reauth seam, single bodyView switch) + UAT (Complete, #1701 — S1–S4/S6/S7 + refinement green live; S5 skipped spec-pinned, S8 N/A; placement findings F1/F1b/F1c remediated) + changelog
- [Trading Indicator Library] 261-1676_SHARED-IMPL-INDICATOR-LIB: Pine IBS gate in rb-st-zones.pine (Thread #1665) — IBS Signal Filter inputs (threshold 0.5 step 0.05, ET activation hour 12, showSuppressedSignals off); (close-low)/(high-low), zero/inverted -> 0.5, na-OHLC pass-through; availability approximation (completed bars always defined; developing bar gates at hour(timenow,ET) >= 12 daily / Wednesday weekly w/ Sunday->7 normalization); long >= T / short <= 1-T + 1e-15; Emit/Supp partition at plots, emission-only; dimmed ghosts ~35% opacity V1 circles/V2 crosses; zero-cross ungated; verify indicator-lib-1676-pine-parity.{ts,md} 30-check audit
- [Trading Indicator Library] 261-1676_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes + second pass; Sunday-parity minor + 4 in-gate fixes) + UAT (Complete, #1722 — S1–S4 user-confirmed TradingView SPY 1D; F1 short-marker-on-full-range-bar anomaly logged for forensic audit) + IMPL as-built corrections + changelog
- [Paper Trading Infra] 553-1653_FE-IMPL-PAPER-TRADING: Symbol-review pane Phase 1 (Thread #1117) — '/signals/symbol-review' route + Signals nav item + PAGE_INFO; 4 CallableNames + httpsCallable service (parity-pinned deploy names; mint/delete shipped early per AC2, no Phase-1 caller); SignalStore queue + keyed-bundle select w/ bundleSeq stale guard + openedAt→lastOpenedAt dot-clear propagation; chart-view-style two-pane picker shell; mat-sys tokens + viewport-height + aria-current review fixes
- [Paper Trading Infra] 553-1653_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 2 passes; 3 majors fixed in-gate: keyed bundle record, dot-clears stamp propagation, viewport height) + UAT (Complete, #1721 — S1–S5 + S7 user-verified; S6 N/A on live data, arms spec-pinned) + changelog

- [GitHub read-only issue UI] 619-1696_FE-IMPL-DEV-TOOLS: Digit-query → issue-map resolution + ancestor expand + highlight (Thread #1609, Blueprint #1694) — resolveLifecycleIssue$ wrapper; topic-viewer-deep-resolve.ts DeepResolveHost seam + orchestration (map-hit land, miss/stale callable fallback, phases, seq-guard, learnPath folds resolved path into response.issueMap — one source of truth); store issueResolution/resolvedNodeNumber/resolveSeq state + setQuery digit trigger 350ms debounce w/ supersede kill (AC6) + resolved-root pull-in + suppression-lift on land + DestroyRef cleanup; scoped resolution note below controls (resolving/resolved/not-in-tree/not-found/error + closed-hidden hint); tree .resolved row style distinct from .match; spec split — #1696 describes → topic-viewer-deep-resolve.spec.ts + shared helpers → topic-viewer.store.testbed.ts; 149/149 topic-viewer specs
- [GitHub read-only issue UI] 619-1696_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes; majors remediated in-gate: AC6 debounce-supersede hole, resolvedIssueMap overlay fold, spec-file split; minors: DU, DestroyRef, errMessage) + UAT (Complete, #1719 — S1–S9 + refinement user-verified live; S10 stale-map spec-pinned; F1 note-placement layout-shift fixed in-gate) + changelog
- [Strategy Manager] 137-1711_SHARED-IMPL-STRAT-MANAGE: Canonical variant identity (Thread #1690) — parseManageInstanceId strict typed-segment inverse of {SYM}-{SPREAD}-{DTE}-{ΔLEGS}-{STOP} (segment charsets, canonical encodings, STOP_CODES membership, ΔLEGS↔template arity/kind shape for named spreads); dlegsPiece mint-guard — |Δ|<0.5% throws at mint instead of writing an unparseable '0' segment (pre-existing #1542 round-trip hole); shared/manage-variant-display.ts variantDisplayName — the single display-name generator '{template} {dte} {Δlegs}' dte-first, derives only on truthful structure (shape + direction + uniform dte + renderable Δs), authored name stands otherwise, CUSTOM/STK-only ids throw; fixes the stored-name CDS shuffle ('50-40 30' → '30 50-40') with no data migration; +30 specs (parse round-trips per family, regression both directions, derived===stored parity, dup names, honest fails); @manage/variant-display alias
- [Strategy Manager] 137-1711_SHARED-CHORE-STRAT-MANAGE: verify script strat-manage-variant-identity-1711.{ts,md} — 33 no-credentials pins: generate→parse→name round-trips for all 40 catalog variants, CDS shuffle fix, shape/direction/renderability gates, authored-name fallback, dup-name check; run-all + README registration (+ stale #1544/#1545 index rows relocated into the table)
- [Strategy Manager] 137-1711_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes; all findings fixed in-gate + spec-pinned: id-path ΔLEGS shape gap, variant.dte trust, string-coerced deltas, generator 0-encode hole, leading zeros, direction gate, null input; 473-line module split to manage-variant-display.ts) + UAT (Complete, #1723 — S1–S4 green incl. live stale-name re-derivation + custom-name survival) + IMPL-SHARED pinned-name typo fix (30-50 40 → 30 50-40) + IMPL-FE suggestedName flagged as second name-gen → #1717 + CONTEXT.md Canonical Variant Display Name term + changelog
- [Strategy Manager] 137-1712_BE-IMPL-STRAT-MANAGE: Unified position-grain mark pass (Thread #1690) — selection = OPEN trades with option legs via listOpenOptionTrades (era/source-agnostic #1710 contract, no instance enumeration); per-leg lastMark keyed by OCC contractID via side-grouped getQuotes (Promise.all); marks[date].mark = orderPriceForLiquidationValue — canonical order-level exit-price space eval/settlement consume, correct for LONG orders + qty>1 (review major), unchanged for legacy SHORT corpus; signed netMark -> currentValue/unrealizedPnl via shared/options-position-math; markPositionLegs txn (per-leg marks + position mark + lastMarkedAt + one raw-quote doc; whole-position error on any missing quote, honest optional contractID); runUnifiedMarkPass rewires scheduled */30 13-20 cron + manual callables (dead catch removed); 3 orphaned spec files registered in test:paper-trading (479 green); @options/position-math alias
- [Strategy Manager] 137-1712_BE-CHORE-STRAT-MANAGE: verify strat-manage-mark-pass-1712.{ts,md} — 34+ no-credentials pins over production seams (mixed-corpus selection, all-posture P&L, side-grouped quoting, missing-quote/contractID isolation, adapter signed currentValue, orchestrator envelopes); run-all + README registration; drive-by stale #1501 config-fixture repair unblocking typecheck
- [Strategy Manager] 137-1712_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes + second pass; 2 majors fixed in-gate: LONG-order mark sign space -> orderPriceForLiquidationValue, orphaned spec files -> test:paper-trading registration; minors: honest contractID attribution, dead catches, Promise.all, typed fixtures, stale refs) + UAT (Complete, #1733 — S1-S6 all green: verify ALL CHECKS PASSED, 54/54 specs, 479/479 gate, cron verified unchanged) + CONTEXT.md Position Mark term + changelog
- [RH Scanner] 1098-1730_FE-IMPL-SCANNER: Scanner polish — popup volume pane + new-default filter + liquidity floor (Thread #1295, Phase #1303) — volumeColumns util (one column/bar in millions, close>=open up/down light-vocab hexes, absent/NaN/negative skip → honest gaps); popup config adds 'volume'/'lower-1'/'column' indicator via precomputed config.data passthrough (no registered calculator) + mainPanePercent 75 → ~75/25 candle/volume split, indicator omitted when no bar carries volume → pane collapses; symbolFilter default 'all'→'new' + tracked-universe-error snap-back effect; MIN_LIQUIDITY_FILTER volumeAvg(30,"1d") >= 250000 on all 9 non-quality recipes (quality ×3 keep mcap gates), blurbs disclose
- [RH Scanner] 1098-1730_DOCS-SCANNER: CODE-REVIEW (PASS — 2 passes; no critical/major; FlexChart contracts verified end-to-end: config.data short-circuit, pane/type unions, percent clamp) + UAT (Complete, #1735 — S1–S4 user-verified live incl. volumeAvg standalone-filter confirmation; S5 N/A post-floor unfindable; snap-back spec-pinned) + changelog

## [2026-11-23]

### Added
- [Trading Indicator Library] 261-1675_SHARED-IMPL-INDICATOR-LIB: computeIbs shared contract (Thread #1665) — shared/st-ibs.ts canonical IBS = (C-L)/(H-L) on 'D'|'W' with availability semantics (undefined while the bar is the current developing ET period pre-activation: default 12:00 ET daily / Wednesday weekly, Sunday = trading-week tail; malformed/rolled dates fail open defined; availability precedes zero-range->0.5); activateAtEtMin/activateAtWeekday overrides; @st/ibs alias wired in tsconfig + functions/tsconfig + jest mapper; 26-spec contract bed incl. boundary/Sunday/rollover/ordering pins
- [Trading Indicator Library] 261-1675_BE-CHORE-INDICATOR-LIB: verify script indicator-lib-ibs-1675.{ts,md} — 20 read-only pins: @st/ibs alias resolution via functions tsconfig, formula/degenerate literals, D/W availability with injected now, real wall-clock agreement (independent ET oracle); run-all + README registration
- [Trading Indicator Library] 261-1675_DOCS-INDICATOR-LIB: Thread #1665 planning set (PRD Approved + SHARED/BE/FE IMPL+TEST) + CODE-REVIEW (PASS — 3 axes, 5 minors remediated in-gate: Sunday monotonic gate, 'D'|'W' narrowing, weekKey rollover, weekday -1 fallback, alias pin) + UAT (Complete, #1686 — S1–S6 green; contract surface, no user-facing route) + CONTEXT.md IBS/IBS Availability/IBS-Suppressed Signal terms + changelog
- [Robinhood MCP] 657-1658_DOCS-RH-MCP: POSTMORTEM (grant-deaths inquest — three failure mechanisms across the #1639/#1658 arc, why it hid, review-round findings, probe results, lessons) + RUNBOOK (credential ops playbook — mental model, store map, detection, diagnosis tree, recovery, safe-ops matrix)
- [Options Backtest] 1238-1505_FE-IMPL-MULTI-LEG-SPREAD: Replay run dialog two-section variant/template layout — templateId picker → named/custom radios; named → REPLAY_VARIANTS dropdown (name-only options + description/leg-signature caption) submits {variantId, symbols, startDate}; custom → Compose… opens shared OptionsVariantBuilderDialog (submitLabel 'Apply'), legs result lands on custom section, variantId routes back to named, submits {legs, variantName?, symbols, startDate}; canSubmit() single gate; VariantLegsResult extracted (customResult narrowly typed, misfire path deleted); markForCheck on zoneless afterClosed patch; 21/21 focused specs
- [Options Backtest] 1238-1505_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS r2 — 1 major customResult over-typed union + minors remediated in-gate) + UAT (Complete, #1682 — S1–S11 + refinement user-verified; F1 select-readability fixed in-gate, F2 run-list legibility → #1685) + changelog

- [Trading Indicator Library] 261-1677_BE-IMPL-INDICATOR-LIB: IBS gate in detectAllStTrendRiderSignals + StrategyConfig plumbing (Thread #1665) — IbsGateConfig extends IbsAvailabilityContext (threshold/activateAtEtMin/activateAtWeekday/now); barIbs lazy per-candidate with OHLC alias + non-finite guard → undefined pass-through; long needs signal-bar IBS ≥ T, short ≤ 1−T inclusive (+EPSILON ulp guard on the short bound); suppression emission-only — FIRED consumed so a suppressed uptick can't double-fire; indicators.ibs number|null on emitted signals flows to st-signals; detectLastBarSignals pass-through; ibsGateFromConfig + configSchema keys validated via validateConfig; indicator-computation marker path deliberately unfiltered (zero-OHLC shim — FE partition scope); 27 specs incl. pinned 49-bar execute() uptick; shared/st-ibs.ts weekday-comment fix
- [Trading Indicator Library] 261-1677_DOCS-INDICATOR-LIB: BE IMPL/TEST → Complete + as-built notes (marker-path deviation, replay-parity known gap → Topic #553 follow-up, extends/epsilon/lazy-compute notes) + CODE-REVIEW (PASS — 3 axes; 2 majors resolved: marker deviation documented, replay parity deferred w/ recommendation; minors remediated in-gate) + UAT (Complete, #1687 — S1–S8 green incl. live validateConfig evidence; contract surface) + changelog

- [Paper Trading Infra] 553-1651_BE-IMPL-PAPER-TRADING: Legacy signal-trade wipe script (Thread #1117) — groom-legacy-signal-trades.ts: source==SIGNAL scan + marker pre-classification mirroring deleteTradeCascade's refusal set (cohortId/positionGroupId/ticket skipped + reported); serial deletes inside DELETE_PAPER_TRADES_MAX_ITEMS batches (acct-{userId} contention); eligible-by-status histogram; dry default, --apply deletes, idempotent re-run; 6/6 specs
- [Paper Trading Infra] 553-1651_BE-CHORE-PAPER-TRADING: verify script paper-trading-groom-legacy-trades-1651.{ts,md} — 8 DRY pins + LIVE read-only census + --live --apply real wipe with zero-eligible post-assert; run-all + README registration; spec + tsconfig wiring
- [Paper Trading Infra] 553-1651_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes + second pass; 1 major remediated in-gate: parallel-cascade account-doc contention → serial; minors: failed-ids print, collection label, dep mirror, PENDING histogram, batchSize clamp) + UAT (Complete, #1683 — S1–S5 green; wipe EXECUTED on prod: 313 deleted, 0 failed, 27 accept-flow preserved, idempotent re-run) + changelog

- [RH Scanner] 1098-1307_FE-IMPL-SAVANT-TRADER: Chart popup infra (Scanner Row Actions) — ScannerChartPopupComponent chrome (symbol+name header, open_in_new deep-link, tracked/untracked data-mode fork, loading/error/auth state shells) inside a cdkConnectedOverlay on each row's show_chart button (right-below + flip/left fallbacks, viewportMargin 8, reposition scroll); ChartPopupController (DelegatedCellHover precedent): mouseenter/focusin/click open, 250ms close grace with pointer-travel cancel, suppressFocusOpen guard (Escape-refocus can't reopen), linkedSignal teardown on rows re-emit; Escape/Enter keyboard paths + aria dialog contract; session-global auth → page reauth; header deep-link window.open('/trading/chart-view?symbol=') NEW TAB (scanner session untouched); chart-view ?symbol= deep-link seam → loadManualSymbol (tracked or untracked); 122/122 scanner + chart-view specs
- [RH Scanner] 1098-1307_DOCS-SAVANT-TRADER: CODE-REVIEW (PASS — 3 axes + second pass; CRITICAL Escape-reopen fixed via suppressFocusOpen port, file-size extraction → chart-popup.controller.ts, 8 branch-coverage specs; minors: role/aria/Enter-default/dead-guard/comments) + UAT (Complete, #1684 — S1–S10 + refinement green incl. new-tab deep-link; loading shell by design until #1308/#1309) + changelog
- [Trading Indicator Library] 261-1678_BE-CHORE-INDICATOR-LIB: verify script ibs-trend-rider-filter-1678.{ts,md} — 26 read-only pins on real symbol-data bars (getCachedBarsFromSymbolData → production zone chain → unfiltered vs gated detectAllStTrendRiderSignals per V1/V2 × D/W): candidates/emitted/suppressed table (SPY 21.6/38.5/15.4/33.3%), emitted finite-ibs bound + suppressed-side bound-violation + recorded==computeIbs-recompute + emitted⊆candidates invariants; --symbol/--threshold/--now args; run-all + README registration
- [Trading Indicator Library] 261-1678_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes; 2 majors remediated in-gate: vacuous null-ibs emitted-bound checks + invisible over-suppression; minors: arg validation, prod normalizeBars fallbacks, label/exitCode/weekly-warn) + UAT (Complete, #1697 — S1–S8 green incl. QQQ/--now/bad-args; script surface, no route) + changelog

- [GitHub read-only issue UI] 619-1695_SHARED-IMPL-DEV-TOOLS: issueMap + resolveIssue contracts (Thread #1609, Blueprint #1694) — LifecycleTreeResponse.issueMap (issueNumber→rootTopicNumber, index emit only, absent on doc miss/fail → resolver fallback), LifecycleResolveIssueRequest/Response ({issue:{number,title,state,url,labels}, path?} root→issue inclusive, absent = no Topic ancestor)
- [GitHub read-only issue UI] 619-1695_BE-IMPL-DEV-TOOLS: gh-lifecycle-issue-map doc + txn sync + index emit + resolveLifecycleIssue — issue-map.ts (nested entries write, buildTreeIssueMap, staleMapDeletions, runTransaction sync w/ skip-unchanged), fetchIssueAncestorChain (Issue.parent ×5 walk, NOT_FOUND→null), lazy issueMapDb (settings() re-init trap), index emit best-effort, tree sync gated truncatedNodes===0 + non-fatal, requirePositiveInt, resolve-callable.ts (self-root path, chain upsert best-effort, 30s/256MiB); 25 new specs incl. structural-fake write-shape pins; 130/130 suite
- [GitHub read-only issue UI] 619-1695_BE-CHORE-DEV-TOOLS: issue-map seed + verify script + registration — seed-gh-lifecycle-issue-map.ts (all SUPPORTED_REPOS, dry census, --apply merge+prune, truncation refusal; live: rel-str 1,418 + av-proxy-api 242), gh-lifecycle-issue-map-1695.{ts,md} (11 DRY + --live chain walk + doc read), run-all + README registration, spec/tsconfig wiring
- [GitHub read-only issue UI] 619-1695_FE-IMPL-DEV-TOOLS: RESOLVE_LIFECYCLE_ISSUE CallableName + deployed-export parity row (FE digit-query consumer lands in #1696)
- [GitHub read-only issue UI] 619-1695_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes; 1 critical deps-stub + 4 majors remediated in-gate: truncation-gated sync, self-root resolve, txn'd sync, write-shape specs) + UAT (Complete, #1698 — S1–S6 green incl. live heal+prune probe; S7 deployed-smoke deferred to ship) + changelog

- [Paper Trading Infra] 553-1652_BE-IMPL-PAPER-TRADING: Auto-mint retire verify — config-gate census (Thread #1117) — paper-trading-signal-review-retire-1652.{ts,md}: DRY fixture deps through the REAL runAutoPaperIngestPass (disabled→skipped/'disabled', enabled→'ready' discrimination, missing-config, disabled-beats-date precedence); --live reads st-config/autoPaper (enabled==false), censuses source==SIGNAL residue vs 27 preserved accept-flow, real nightly payload → skipped/'disabled' — a dispatched ingest returns before session/quotes/mint; isAcceptFlowMarker exported from the groom script (one refusal predicate); ops flip procedure documented (console or .devin/tmp tsx)
- [Paper Trading Infra] 553-1652_BE-CHORE-PAPER-TRADING: Verify registration — run-all + README (#1652 row + order entry 68; DRY stage run-all safe, --live needs ADC read-only)
- [Paper Trading Infra] 553-1652_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 2 passes; in-gate fixes: shared refusal predicate export + .devin/tmp flip path) + UAT (Complete, #1700 — S1–S5 green; flip read-back, 7/7 verify, discrimination proven pre/post-flip 5/2 → 7/0) + changelog

- [Trading Indicator Library] 261-1679_FE-IMPL-INDICATOR-LIB: IBS gate in detectZoneUptickDots + suppressed ghost dots (Thread #1665) — UptickDotResult {emitted,suppressed} + trailing ibs?: UptickDotsIbsConfig extends IbsAvailabilityContext (BE IbsGateConfig parity); long ibs >= T / short <= 1-T+EPSILON inclusive, undefined/non-finite pass-through; suppression emission-only (FIRED consumed); showSuppressedSignals + ibsThreshold params (false/0.5 defaults) on both dots options; ST_SUPPRESSED_DOT_COLORS hex-8 ghost map; addSuppressedDots -suppressed sibling series + ChartExtras suppressed fields; sandbox sole-caller updated + dots-params-{id} strip (IMPL 5 toggle delivered); 13+3+4 new specs
- [Trading Indicator Library] 261-1679_DOCS-INDICATOR-LIB: CODE-REVIEW (PASS — 3 axes; 4 majors remediated in-gate: vacuous FIRED spec, wall-clock specs, missing param UI writer, caller-premise drift; minors: finite guard, hex-8 ghosts, ctx extension, JSDoc/barrel/imports) + UAT (Complete, #1702 — S1–S8; dev-sandbox 2D surface; D/W ghosts deferred to #1680) + IMPL/TEST as-built notes + changelog

- [Strategy Manager] 137-1710_SHARED-IMPL-STRAT-MANAGE: Signed netMark + uniform P&L + option-position selection contract (Thread #1690) — shared/options-position-math.ts: legValueSign liquidation space (LONG +1/SHORT -1, documented sign-inverse of position-net.ts cost-to-close signFor); netMarkValue signed-Σ markxmultxqty (undefined on any missing mark — never zero-fills; mark:0 still prices); entryNetMark/signedEntryPremium (-entryNetMark: credit +/debit -); unrealizedPnl = signedEntryPremium + netMark = netMark - entryNetMark (one formula, no posture branching); hasOptionLegs + isOpenOptionPosition selection contract (status==OPEN AND option legs — era/source/runState-agnostic; stock signal trades out, mixed stock+option in); 28 specs — CCS/PCS/CDS/PDS + strangle + IC, multxqty, missing/zero marks
- [Strategy Manager] 137-1710_DOCS-STRAT-MANAGE: Thread #1690 planning set (PRD Approved + SHARED/BE/FE IMPL+TEST) + CODE-REVIEW (PASS — 3 axes + second pass; 1 minor fixed in-gate: zero-mark spec pinned; nits: entryNetMark alias, dual sign spaces documented) + UAT (Complete, #1720 — S1–S3 green: spec suite 28/28 + live tsx eval + full shared/ 1195) + CONTEXT.md Liquidation Net Mark + Signed Entry Premium terms + changelog

- [Strategy Manager] 137-1549_FE-CHORE-STRAT-MANAGE: Dead ?? fallbacks removed on non-nullable results-dialog stat counts — openTradeCount/closedTradeCount are `number` in PaperTradingStats; `?? '—'` could never fire (NG8102 build warnings)

## [2026-11-22]

### Added
- [Strategy Builder UI] 137-1549_FE-IMPL-STRAT-MANAGE: Per-instance results summary dialog + analysis link — per-row Results button → ManageResultsDialogComponent via DsDialogService; stats block (realized/unrealized/premium/open/closed/maxDD) finite-safe '—' on absent fields (increment-minted stats docs); getPaperStats({scope: statsScopeInstance(id)}) supplies aggregates + optional equityCurve (getStrategyEquityCurve retired — no new callable); listStrategyPositions → open-position rows (symbol/status/legs/premium/uP&L); sparkline gated on ≥2 usable curve points; statsLoaded/positionsLoaded separate loading from empty; Analysis → AppRoutes.STRATEGY_BACKTEST_ANALYSIS/{encodeURIComponent(instanceId)} new tab — instance.id is the contract-list doc id; 132/132 focused specs
- [Strategy Builder UI] 137-1549_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes, 2 majors + minors remediated in-gate: increment-doc fmt crash + false-empty loading flash) + UAT (Complete, #1660 — S1–S6 + refinement + smoke user-verified on live data) + IMPL-FE F5 as-built + AS-BUILT + changelog
- [ST Firestore Reorg] 984-1661_SHARED-IMPL-DATA-PIPELINE: Cohort kind retired from the contract surface — PaperTradingKind.COHORT/cohorts anchor/buildCohortId/paperTradingItemsPath+itemsPathFor removed, ST_KINDS collapses to unconditional stPaperTradingItemsPath; cohortIdToGroupId derives canonical {SYM}-{YYMMDD}-grp-{NN} from legacy ids (pre-backfill window); PaperCohort gone, cohortId deprecated on PaperTrade as transition field only; signal-order response cohortId→positionGroupId; ticket cohortId bridge removed
- [ST Firestore Reorg] 984-1661_BE-IMPL-DATA-PIPELINE: Signal-order accept + retry cut to st-position-groups — getCohort/setCohort/resolveCohortId deps + cohort-seq scan + legacy cohort write deleted; groups dep required (fail-soft create()→null preserved per AC); origin.positionGroupId stamped on every emitted ticket; retry membership normalized via cohortIdToGroupId (positionGroupId ?? cohortId union for pre-backfill trades) with retryOrigin always stamped + positionGroupId returned; dead cohort-rebuild block removed
- [ST Firestore Reorg] 984-1661_BE-IMPL-DATA-PIPELINE: Ledger + repository + read path cut to group semantics — getCohort/setCohort + cohortId trade filter deleted; dead dims.cohortId write surface retired; read-callables/screenshot-lifecycle/expression-fill-pass/paper-stats-pass/live-snapshot on positionGroupId (union read for pre-backfill docs)
- [ST Firestore Reorg] 984-1661_BE-IMPL-DATA-PIPELINE: legacy-cohorts.ts + cohort-mapper spec deleted — cohort data model retired end-to-end
- [ST Firestore Reorg] 984-1661_FE-IMPL-DATA-PIPELINE: Paper-trading UI cohort → position group — group-by 'cohort'→'group' (selectedCohort/toggleCohort/tradesByCohort/availableCohorts renamed), template renders "Group {id}"/"Position group", 'group undefined' snackbar guard, positionGroupId-primary spec mocks
- [ST Firestore Reorg] 984-1661_BE-IMPL-DATA-PIPELINE: Deploy-gated cohort purge + retirement pin — purge-legacy-cohorts-1661.ts dry-run/--apply (cohort↔group parity report, positionGroupId backfill + FieldValue.delete(cohortId), memberTradeIds arrayUnion heal, ghost stats-cohort-{YYMMDD}-* sweep, item+anchor deletes, root-empty verify; --apply hard-gated on unmappable/missing groups); 14-pin grep spec; tsconfig + test:legacy-cohort-1661 registration
- [ST Firestore Reorg] 984-1661_BE-CHORE-DATA-PIPELINE: Verify surface repointed post-cohort-drain — signal-order-564 rewritten for group assertions; #1004 parity verifier deleted + unregistered (run-all + both READMEs); analysis-dataset/auto-paper-916/options-1502/backfill-1013/repo-root-560-ids/997 repointed to canonical APIs; blocked-root + firestore.rules comments updated
- [ST Firestore Reorg] 984-1661_DOCS-DATA-PIPELINE: CODE-REVIEW (PASS — 3 axes, majors fixed in-gate) + UAT (Complete, #1664 — S1–S7 green incl. prod dry-run 9↔9 parity + S6 user-confirmed; S8 deploy-gated) + changelog
- [GitHub read-only issue UI] 619-1638_FE-IMPL-DEV-TOOLS: Page states + progressive all-topics — allTopicsSections per-topic blocks (loading/error/ready) replacing allSectionsRows so every filtered topic renders a section as tree fetches land; selected-topic loading/error/Retry; per-section error+retry isolation; drain notice + resumeAllTopics; refresh disabled during index/subtree loads; match counts cover fetched trees only; CallableName↔index.ts parity spec; skeleton-shimmer prototype replaced by app-standard dse-spinner (app-wide adoption → #1663)
- [GitHub read-only issue UI] 619-1638_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes + second pass; skeleton-markup dedup fixed in-gate) + UAT (Complete, #1659 — S1/S3/S6/S7 green, S2/S4 spec-pinned, S5 N/A; spinner-centering fixed in-gate) + changelog
- [RH Scanner] 1098-1306_FE-IMPL-SAVANT-TRADER: Row list menu + membership chip — chip column before Symbol (exclusive list key, empty unassigned, live map tracking) + playlist_add dse-menu (6 exclusive lists in catalog order, checkmark on current, MONITOR/user excluded) → listPick → toggleSymbolInList (move on different pick, un-assign on re-pick); listDefs/listMembership page computeds (byRole().exclusive, first-wins, normalized keys); normalizeListSymbols canonicalizes stored symbols at every registry read boundary (dirty legacy spellings self-heal on migration write); linkedSignal menu reset on row re-emission; listsLoading honest empty/loading copy; untracked rows keep menu + `new` badge; QA-found silent-error fix — RecipeRunState.error carries the failure reason to the detail pane; 114/114 scanner + registry/store specs
- [RH Scanner] 1098-1306_DOCS-SAVANT-TRADER: CODE-REVIEW (PASS — 3 axes; MAJOR read/write symbol-normalization asymmetry remediated at registry boundary + minors) + UAT (Complete, #1611 — S1–S9 + refinement green on live data) + changelog
- [Options Backtest] 1238-1502_BE-IMPL-MULTI-LEG-SPREAD: expression-fill-pass re-targeted to the shared coordinate selector — nearest-to-targetDte expirations replace the retired DTE band (dte>0 floor preserved), signed-delta argmin via selectContractAtCoordinate (template magnitude signed by option type), fill = RH quote mark, unpriceable pick → no_contract, empty-chain skip; SignalExpressionTemplate minDte/maxDte → optional @deprecated, dropped from seeds; 30/30 pass specs
- [Options Backtest] 1238-1502_CHORE-MULTI-LEG-SPREAD: verify-1502 registration + per-task guide — DRY 12/12 (signed argmin, out-of-band fill, positive-Δ PUT reject, unpriceable → no_contract, empty-chain skip); LIVE 19/19 real SPY chain via prod KMS session, pass pick ≡ raw selector pick (SPY261224P00660000, Δ−0.290, mark 13.85), zero ledger writes
- [Options Backtest] 1238-1502_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS r2 — 2 majors remediated in-gate: 0-DTE admission floor restored + minDte/maxDte write-only contract fields deprecated) + UAT (Complete, #1656 — S1–S6 green; BE-only, no user-facing route) + changelog
- [Paper Trading Infra] 553-1649_SHARED-IMPL-PAPER-TRADING: Signal-review contracts (Thread #1117) — SignalReviewStateDoc (st-config/signalReview per-symbol lastOpenedAt map), SignalReviewQueueRow + GetSignalReviewQueueRequest/Response (PRIMARY ∪ SECONDARY picker), SignalReviewOccurrence (occurrenceId + join-stamped checked/tradeId/tradeStatus) + GetSignalReviewBundleRequest/Response (previousOpenedAt/openedAt stamp semantics — anchor divider on first success, not the stamp), signalPickFromReviewOccurrence field-stripping mapper; SIGNAL_REVIEW_CONFIG_DOC in @st/collections + functions re-export; 57/57 focused specs
- [Paper Trading Infra] 553-1649_SHARED-CHORE-PAPER-TRADING: verify script paper-trading-signal-review-contracts-1649.{ts,md} — 11 read-only pins: doc-id literal + single-segment, mapper literal + no-leak key-set, occurrenceId == stSignalOccurrenceId(builder), dedupe⇄occurrence layout non-interchangeability (the trap the server-side join exists to prevent), first-visit null previousOpenedAt, unchecked → identical pick; run-all + README registration
- [Paper Trading Infra] 553-1649_DOCS-PAPER-TRADING: Thread #1117 planning set (PRD + SHARED/BE/FE IMPL+TEST) + ADR-012 ledger-membership decisions + CODE-REVIEW (PASS — 3 axes + second pass; major carried to #1650: accept-flow signalId stamps canonicalOccurrenceDecisionId, not signalDedupeKey — BE join must key both) + UAT (Complete, #1657 — S1–S5 green; contract surface, no user-facing route) + changelog
- [Options Backtest] 1238-1503_BE-IMPL-MULTI-LEG-SPREAD: legacy simulator deprecation note — @deprecated JSDoc on runBacktestSimulation + stBacktestPermutation naming Selection Replay + Backtest Analytics (Threads #1240/#1266/#1270) + retained-for-reference/do-not-extend policy; comment-only, zero behavior/caller changes
- [Options Backtest] 1238-1503_BE-CHORE-MULTI-LEG-SPREAD: verify script options-simulator-deprecation-1503.{ts,md} — 14 static pins: marker on both surfaces (doc-adjacent, sabotage-proven) + worker import/invoke + signature head + index.ts re-export; run-all + both README registrations
- [Options Backtest] 1238-1503_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS r2 — 2 minors remediated in-gate: docAbove leftmost-match + missing callable @deprecated check) + UAT (Complete, #1662 — S1–S5 green; BE-only, no user-facing route) + changelog

- [Options Backtest] 1238-1504_FE-IMPL-MULTI-LEG-SPREAD: Shared variant-builder dialog — named-variant / base-template-dial / from-scratch modes compose concrete VariantLeg[] via pure utils (band-bounded Δ/DTE pickers, signed PUT Δ, stock legs fixed, MAX_VARIANT_LEGS=8 mirroring the optionsReplayStart request boundary) + dialog-scoped VariantBuilderStore SignalStore + live composed-legs preview + Copy JSON gated on validateVariantLegs + 'custom'/registry-id collision guards; variantName ≤200; submitLabel via DS_DIALOG_DATA; 440px host fits the 480px DS pane contract; 30/30 specs
- [Options Backtest] 1238-1504_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS — 3 axes; 2 majors remediated in-gate: 480px dialog-pane width contract + 8-leg server boundary) + UAT (Complete, #1669 — S1–S13 green via spec execution; live visual pass deferred to #1505, dialog un-wired) + changelog
- [Paper Trading Infra] 553-1650_BE-IMPL-PAPER-TRADING: Signal-review callables (Thread #1117) — getSignalReviewQueue (autoPaper.ownerUid required → failed-precondition, PRIMARY ∪ SECONDARY deduped union + lastDailySignalDate/lastOpenedAt merges, unsignaled members included) + getSignalReviewBundle (daily occurrences newest-first on the existing symbol+barDate composite — timeframe filtered in-handler, no new index; scoped signalDedupeKey join → checked/tradeId/tradeStatus with swapped-layout + accept-flow non-match pinned; previousOpenedAt/openedAt read-then-stamp divider, stamp-last ordering); ticker-shape symbol guard; signalDedupeKey join dep narrowed to Pick<'id'|'signalId'|'status'>; 19/19 specs
- [Paper Trading Infra] 553-1650_BE-CHORE-PAPER-TRADING: verify script paper-trading-signal-review-callables-1650.{ts,md} — 14 DRY pins + 20 LIVE (real Firestore ownerUid/queue/AAMI bundle/stamp) + DIVIDER-OK live re-visit; run-all + README registration; spec wired into test:paper-trading
- [Paper Trading Infra] 553-1650_DOCS-PAPER-TRADING: CODE-REVIEW (PASS — 3 axes + second pass; 1 critical + ~6 minors fixed in-gate incl. spec tsc break, stamp-last reorder, normalizeStSignalDirection, symbol guard, parallel trade chunks) + UAT (Complete, #1668 — S1–S5 green incl. deployed-401 boundary + live DIVIDER-OK) + IMPL-BE doc-drift corrections + changelog
- [Robinhood MCP] 657-1658_BE-CHORE-RH-MCP: verify scripts — rh-mcp-refresh-lease-1658.{ts,md} (10 live pins on the lease port: acquire/deny/release + foreign-release fencing + expired-TTL takeover past the 1s skew grace + currentRevision + doc-untouched hygiene on a scratch doc) + rh-oauth-design-probes-1658.ts (dynamic-registration https redirect_uri probe + interactive two-grant concurrency probe — both PASS, kept out of run-all); run-all + README registration
- [Robinhood MCP] 657-1658_DOCS-RH-MCP: CODE-REVIEW (PASS r5 — 3 axes × 5 rounds; in-gate remediations incl. resurrect-metadata preservation, seal post-delete resurrect re-check, pending-write discard on adopt) + UAT (Complete, #1671 — S1–S6 green; backend-only, no user-facing route) + DATA-MAP rh-agent-credentials 1→2 + CONTEXT Grant Lineage term + changelog

### Fixed
- [Robinhood MCP] 657-1658_BE-BUG-RH-MCP: OAuth grant deaths — refresh race + lineage fork. RefreshLease/RefreshLeasePort contract spanning load→re-check→POST→CAS write→release (KMS txn lease doc at rh-agent-credentials/refresh-lease + shared file .refresh.lock with rename-aside/restore-or-orphan takeover, 1s clock-skew grace); loser waits + adopts rotated winner; persistTokens bounded CAS retry — adopt a different presented refresh token, resurrect on adopt-null with baseline clientInformation/discoveryState, discardPendingWrites on every adopt; reloadBundle retryable on transient error; sealLocalSourceIfCopied in upload-rh-credential (revision-CAS delete under local lease, rotated_during_seal incl. post-delete resurrect re-check, independent_grant/stale_export preserved, --keep-source); --replace freshness guard fail-closed on stale/undatable exports unless --force; CAS delete(expectedRevision) threaded through all three repos; 62-spec lease seam + 310/310 rh-* suite

## [2026-11-21]

### Added
- [Strategy Builder UI] 137-1548_SHARED-IMPL-STRAT-MANAGE: Variant catalog expansion — 6 seeded shapes (cds/pds/ccs/pcs/ns/ic), 40-variant Δ×DTE permutation grid; leg bands → optional authoring guidance (debit templates unbanded); direction + uniformDte template fields (machine-enforced |Δ| ordering + shared-expiry sync); variantDirectionHolds helper; dte-first name normalization across catalog/specs/tests/verify
- [Strategy Builder UI] 137-1548_FE-IMPL-STRAT-MANAGE: Create New Strategy dialog + Export-to-JSON — template picker → per-leg Δ+DTE inputs with direction-aware prefill, suggested editable name yielding to user edits, uniformDte DTE sync, inline validation (range/sign/precision/ordering/catalog-collision/dup-name), stays-open Save → ephemeral sessionVariants; registry-schema Export JSON + Copy JSON; header button + bounded page scroller (.table-wrap under sticky thead — QA in-gate fix)
- [Strategy Builder UI] 137-1548_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 1 critical number-input crash + 3 majors remediated in-cycle) + UAT (Complete, #1610 — S1–S5 + refinement + smoke user-verified; page-scroll defect fixed in-gate) + PRD/IMPL as-built updates + changelog

## [2026-11-20]

### Added
- [Robinhood MCP] 657-1639_DOCS-RH-MCP: CODE-REVIEW (PASS — 3 axes + second pass; 2 majors remediated in-gate: adopt-winner generalized to any refresh failure + canary KMS-path classifier gap) + UAT (Complete, #1641 — deployed-verify S1–S8 green: canary ok under prod SA, forced refresh ×2 rev 5→7 durable rotation proven live) + changelog
- [GitHub read-only issue UI] 619-1635_BE-IMPL-DEV-TOOLS: getLifecycleTopicIndex — slim roots-only index callable (lazy-loading Thread #1609) — ISSUE_FIELDS_CORE split (labels/projectItems/updatedAt shared, subIssues dropped) + INDEX_NODES_BATCH + fetchTopicIndexData (missingRoots recount — never silently miss roots), handleGetLifecycleTopicIndex via shared fetchAndAssemble → assembleTreeResponse (truncation/grouping parity), LifecycleTopicTreeRequest contract, index.ts export (60s/512MiB); 83/83 gh-lifecycle specs; live verify 3.5s/43 roots
- [GitHub read-only issue UI] 619-1635_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes + second pass; 1 major remediated in-gate: missingRoots recount covered mismatched-number/short-array silent drops; fetchAndAssemble extraction; updatedAt index semantics documented) + UAT (Complete, #1640 — S1–S6 green; BE-only, deploy at ship) + lazy-loading thread docs (PRD #1624, IMPL/TEST BE+FE #1630) + changelog
- [GitHub read-only issue UI] 619-1636_BE-IMPL-DEV-TOOLS: getLifecycleTopicTree — per-topic subtree callable (lazy-loading Thread #1609) — ISSUE_PROBE repository.issue(number) root probe + isTopicRoot guard (non-Topic → invalid-argument, NOT_FOUND gqlType → not-found, malformed payload → closed-fail), walkSubtree extraction shared by monolith + per-topic path (paging/collectSubIssues/statusOf/childrenOf/truncation parity — truncatedNodes>0 → internal), fetchTopicSubtreeData seeds one root, handleGetLifecycleTopicTree via shared fetchAndAssemble, index.ts export (120s/512MiB; monolith retained as rollback); github-client.ts split to transports (148 lines) + lifecycle-fetch.ts (392); 101/101 gh-lifecycle specs; live verify 4.1s/61 descendants
- [GitHub read-only issue UI] 619-1636_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes + second pass; 1 major remediated in-gate: github-client.ts 527-line split at the reserved seam + convergent minors: nodes-payload guard, Int32 topicNumber bound, statusOf pin, malformed-probe spec) + UAT (Complete, #1643 — S1–S9 green; BE-only, deployed at ship) + IMPL/TEST as-built corrections + changelog
- [GitHub read-only issue UI] 619-1637_FE-IMPL-DEV-TOOLS: Lazy-loading topic-viewer store — index + trees memo + ensureTopic + all-topics queue (lazy-loading Thread #1609) — response → slim index (roots children:[] via getLifecycleTopicIndex$); trees/treeFetchedAt/treeLoading/treeErrors memo + closure in-flight Map dedupe (promises never in signal state); ensureTopic memo→join→fetch with memoSeq epoch guard; FIFO all-topics queue concurrency 4 rebuilt-per-top-up (narrowed filters never dispatch), queueEpoch stale-finally guard (review M1 — refresh mid-drain can't blow the cap), conditional inFlight.delete (M2 — stale settle can't clobber the new epoch's dedupe entry), memoSeq on label-write apply (M3 — stale write can't cross repos), rate-limit drains + allTopicsDrained (cleared on re-enqueue), per-section errors isolate to treeErrors[n]; refresh = index + memo drop + rendered-set refetch; selectRepo re-queues the new repo's filtered set; selectTopic priority lane bypasses cap by design; page-state computeds selectedTreeLoading/selectedTreeError/anyTreeLoading/anyTreeError + pane loading indicator, per-topic error + Retry, fetching/failed all-topics empty-gates (QA F1); CallableName×2 + getLifecycleTopicIndex$/getLifecycleTopicTree$ wrappers; getLifecycleTree$ retained as deployed rollback surface; 101/101 focused + full suite green
- [GitHub read-only issue UI] 619-1637_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes + second pass; 3 majors remediated in-gate: queueActive reset vs stale finallys cap breach, unconditional inFlight.delete dedupe clobber, unguarded label-write epoch — all spec-pinned incl. refresh-mid-flight regression) + UAT (Complete, #1645 — S1–S8 user-verified; F1 loading indicator remediated in-gate, F2 transient internal confirmed index-healthy 12/12 live) + changelog

- [Options Backtest] 1238-1501_BE-IMPL-MULTI-LEG-SPREAD: Engine config + EOD selection re-target to concrete coordinates — StrategyInstanceConfig/Phase dteMin+dteMax window retired for concrete positive-integer dte; targetDelta signed (put<0, call>0) end-to-end (FE magnitude input→signed write→signed argmin→|delta| id segments); runEodSelectionPass on shared selectContractAtCoordinate (nearest-DTE expiry → signed-delta argmin → deltaTolerance post-check → mapAvContractToOptionQuote; unpriceable pick throws); isValidInstance gate: finite numbers + sign-vs-type parity + integer dte>0; buildPositionId/generateInstanceId encode concrete dte; FE Validators.min(1)+integer pattern+min/step attrs
- [Options Backtest] 1238-1501_BE-CHORE-MULTI-LEG-SPREAD: verify script options-engine-eod-selection-1501.{ts,md} — DRY fake-chain through the real pass+selector (16 checks: argmin/null surfaces/tolerance/malformed/id segments); --live real SPY chain + real Firestore doc validate/normalize/delete + sign-mismatch rejection (26 checks); registered in functions run-all + both READMEs; legacy verify fixtures 562/1247/724/669 + seed script aligned to concrete coordinates
- [Options Backtest] 1238-1501_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (r1 FAIL — unsigned put silent mis-select + dte:0 reachable + non-finite pass-through; r2 PASS after remediation + pinning specs) + UAT (Complete, #1644 — S1–S7: live sign-mismatch reject, SPY-chain parity, FE signing round-trip, prod census 360 docs 0 rejections) + changelog

### Fixed
- [Robinhood MCP] 657-1639_BE-IMPL-RH-MCP: Prod RH passes rewired to KmsFirestoreCredentialRepository — the recurring REAUTHORIZATION_REQUIRED kill (rotated refresh grant survived only in the rotating process's memory; every cold start re-read the stale secret) — shared createKmsCredentialRepository factory (lazy Firestore, fail-closed cipher, one KMS client per warm instance); FromKms session manager across all pass/callable/rhApi/canary consumers + rhApi deduped; adopt-winner on ANY refresh failure (CAS conflict + OAuth invalid_grant losers adopt a concurrently-rotated healthy bundle); canary probes the identical path + KMS persistent-failure classes now alarm (KmsUnavailable/MalformedDoc/InvalidBundle/PERMISSION_DENIED→reauth_required); dead env repo + dead SDS settlement manager deleted; secrets:['RH_CREDENTIAL_BUNDLE'] bindings dropped; live-verify: rev 5→7 rotated twice, cold-start SPY probe green

## [2026-11-19]

### Fixed
- [Portfolio Dashboard] 219-890_FE-BUG-PORTFOLIO: Positions/orders tables — fixed-header single-scroller — `.pd-section` border-box kills the 16px height leak that let the outer pane scroll-drag the sticky thead; `scrollbar-gutter: stable` reserves the gutter so an appearing scrollbar can't pinch the table into a horizontal bar; equity cell padding 10→6px reclaims ~90px across 11 columns; applied across equity/options/open-orders/order-history
- [Portfolio Dashboard] 219-890_FE-BUG-PORTFOLIO: ds-dialog — `block()` scroll strategy restored (noop's scroll-behind regression reverted) + `html.cdk-global-scrollblock { overflow-y: hidden }` in styles.scss removes the forced dead scrollbar track; `panelClass` string no longer spreads to chars (backtest-report-dialog class now lands)

### Added
- [Portfolio Dashboard] 219-890_FE-IMPL-PORTFOLIO: Audit Stops — peak-exposure stop audit on the Equities toolbar — validated max-giveback input → preview listing every updatable stop's lifetime peak, current stop, exposure %, disposition (exposed / within giveback / no peak / above market) and proposed floor → sequential tighten-only updates through updateEquityStopOrder (per-order whole-share qty, GTC, regular_hours, stop_loss_update ref), abort-on-failure with per-order results + phase-aware retry; computeStopUpdateCandidates in portfolio-pnl.util (exposure (peak−stop)/peak, clamped giveback, skip-above-market + non-finite-peak guards), UpdateAllStopsService signal store (sequential run, peaksPending gate, reset, retryOne currentIndex), 3-step dialog; peaksPending disables Audit mid-derive ("still deriving") instead of a vacuous all-no-peak audit; dialog closes true on any broker attempt → orders-only reconcile; 37 suites / 734 tests portfolio scope
- [Portfolio Dashboard] 219-890_DOCS-PORTFOLIO: CODE-REVIEW (PASS — 3 axes + second pass; ~12 minors remediated in-gate: skip-above-market gate, giveback clamp, peaksPending gate, retry progress/canRetry/rePlace wedge, honest counts summary, ds token typos) + UAT (Complete, #1614 — live PASS S1–S4/S7; S5/S6/S8 conditional, spec-pinned) + changelog
- [Robinhood MCP] 657-1628_SHARED-IMPL-RH-MCP: ST_CONFIG_RH_CREDENTIAL_CANARY_DOC st-config doc id — single source for the canary status path (BE writer + FE reader via stConfigDocPath)
- [Robinhood MCP] 657-1628_BE-IMPL-RH-MCP: Scheduled RH credential canary — weekday 7 AM PT probe of the noon pass's identical credential path (RH_CREDENTIAL_BUNDLE → session manager → 45s-bounded get_option_chains SPY); classifyProbeError alarms on state names + verbatim missing-credential/missing-secret messages; st-config/rhCredentialCanary status doc {state, checkedAt, latencyMs, error?, userId}; rh_credential_canary_fail marker on alarm only; owner uid sourced from a runState-bearing instance doc; 7/7 node:test wired into test:paper-trading
- [Robinhood MCP] 657-1628_DOCS-RH-MCP: CODE-REVIEW (PASS — 3 axes + second pass; 3 majors remediated in-gate: missing-secret/no-tokens classification gap, shared-constant literals, orphaned test) + UAT (Complete, #1631 — forced scheduler runs vs prod verified st-config doc + fail marker + uid stamp; live REAUTHORIZATION_REQUIRED exercised the alarm path during QA) + st-config rules comment + changelog

- [Scanner Chart View] 1232-1623_FE-IMPL-CHART-REVIEW: Bar-count range pill UI — 25|50|100 pills ahead of the calendar presets in both range groups (chart-view-toolbar live + chart-toolbar hidden parity); .active binds activeRange (the active chart's own selection); rangesByInterval defaults revised to '50' on every interval (owner decision during UI verification — supersedes #1622's D100/W100/M50); review-remediated non-default markers pin the desync/highlight/independence assertions under uniform defaults; 67 targeted + 6116 suite green
- [Scanner Chart View] 1232-1623_DOCS-CHART-REVIEW: CODE-REVIEW (PASS — 3 axes + second pass; vacuous-assertion major remediated in-cycle under uniform '50' defaults) + UAT (Complete, #1632 — S1–S6 + refinement green; supersedes #1622 UAT's 100/100/50 expectations) + PRD/IMPL/TEST defaults revision + changelog

## [2026-11-18]

### Added
- [GitHub read-only issue UI] 619-1532_FE-IMPL-DEV-TOOLS: Topic Viewer page controls — header search + match-count badge, Grouped|Issue # pill toggle, All-topics checkbox, disabled Labels button (#1533 placeholder); left pane on visibleTopics union via shared #topicRow template; stage chip replaces dot (full label, shared _stage-chips.scss palette); all-topics right pane via tree rows input + .match highlight; review-gate fixes — matchInfo scope = rendered trees (hits highlight/expand across all-topics trees), badge gated on match surface, selectTopic additive in all-topics, query-aware empty copy; 76/76 focused + 6,087/6,087 suite
- [GitHub read-only issue UI] 619-1532_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes + second pass; 2 majors in-gate: match scope widened to rendered trees, badge gated on real surface) + UAT (Complete, #1618 — S1–S3 green; S4/S5 waived by owner with partial live evidence) + changelog
- [Options Backtest] 1238-1499_BE-IMPL-MULTI-LEG-SPREAD: Position-row mapper + permutation worker — mapLegsToPositionRows merged declared-order legs[] (atomic N-leg date join → position row or no-selection + legMisses absolute legIndex/coordinate/reason roll-up miss>gap>out-of-range; repeatsPrevious all-legs; stock resolves off underlyingClose; stock-only throws); worker reads self-describing variantSnapshot (no registry call — missing/malformed/stock-only → permanent fail pre-fetch), one pick-doc fetch per option leg job-carried {index,coordinate,doc} bounded-parallel(4), leg-context errors (coded-404→failed naming leg; bare/transient→retryable), schemaVersion:2 + ordered legMetas[] (SA-served coords); Clearable self-sufficient writes (pickDocMeta/legMetas/schemaVersion/error/rows deletes); retry reset clears v2 fields + no-op guard on snapshot-less runs; v2 gates both analysis entry points (start failed-precondition; worker permanent failed result docs — review critical, no silent-empty analyses); 127/127 replay + 73/73 analysis
- [Options Backtest] 1238-1499_BE-CHORE-MULTI-LEG-SPREAD: verify script options-replay-worker-1499.{ts,md} — DRY stage fake-deps through real worker+mapper (15 checks: fetch counts, ordering, legMisses, snapshot guards, coded-404 leg context); --live real run docs + real SA fetches + Firestore writes via prodReplayPermutationDeps (42 checks incl. pcs-45-20-5 atomic 2-leg rows, cov-45-20 stock leg off real underlyingClose, custom inline completing — #1498-deferred path, missing-snapshot designed failure); registered in functions run-all + both READMEs
- [Options Backtest] 1238-1499_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS — 3 axes; critical v2-docs-silently-empty-analysis gated both entry points + convergent majors: self-sufficient writes, retry snapshot guard, verify failurePattern) + UAT (Complete, #1613 — 127/127 + 73/73 + 15/15 dry + 42/42 live) + IMPL §2/§3 as-built + changelog
- [GitHub read-only issue UI] 619-1531_FE-IMPL-DEV-TOOLS: Topic Viewer Store v2 — sortMode + visibleTopics discriminated union (grouped sections / flat number list), query + filteredTopics (title CI, 154/#154 number, label substring), in-tree matchInfo (matchSet + matchAncestorIds + matchCount) with auto-expansion via effectiveExpandedIds and the suppressedIds overlay (review M1 — caret toggle on an auto-expanded ancestor collapses honestly, suppressions retire on query/selection change), showAllTopics + allSectionsRows with shared expansion and expandableIds spanning all trees, applyLabelUpdate immutable patch + updateIssueLabels orchestration (success clears error, failure preserves response), listRepoLabels$/updateIssueLabels$/manageRepoLabel$ service wrappers + CallableName×3, tree caret/aria reads effective expansion; 59/59 topic-viewer + 5,996/5,996 suite green
- [GitHub read-only issue UI] 619-1531_DOCS-DEV-TOOLS: CODE-REVIEW (PASS — 3 axes + second pass; major: toggleExpanded polluted manual expansion on auto-ancestors → suppressedIds overlay) + UAT (Complete, #1608 — S1–S5 green; S6 waived by owner with partial live evidence) + changelog
- [Strategy Builder UI] 137-1547_FE-IMPL-STRAT-MANAGE: Create New Instance dialog — variant picker (catalog + session-variant merge, adhoc sentinel), mode (paper / real disabled v1) + trigger + stop-type controls, free-text symbols parse (ALL-CAPS dedupe + charset validation + 50 cap) with per-row generateManageInstanceId preview, scroll-capped preview list, filter-submit create (#1605 — clean subset writes, flagged rows stay in field with 'Created N — M left' notice), service createInstances → {created,skipped} inside one runTransaction (existing ids skip, never overwrite; intra-set repeats skip; paperAccountId paper-only), store dialog-scoped error channel + session-variant collision guard, header Create New Instance button, filter-bar dse-input/dse-select compact styling (#1598 finding); 90 specs green
- [Strategy Builder UI] 137-1547_DOCS-STRAT-MANAGE: CODE-REVIEW (PASS — 3 axes, pass-2 findings fixed in-cycle) + UAT (Complete, #1603 — S1–S7 live PASS) + IMPL-FE F3 as-built + changelog
- [Strategy Builder UI] 137-1546_DOCS-STRAT-MANAGE: UAT (Complete, #1598 — deferred live visual pass PASS on real instances; F-1 unstyled filter-bar controls, fixed in #1547) + changelog
- [Paper Trading Infra] 553-1575_BE-IMPL-PAPER-TRADING: Historical backfill mint — backfillSignalTrade turns a picked st-signals occurrence into a real PaperTrade (entry at signal-bar close via SDS_BARS, curated variant set + governingPolicy marker, in-memory walk mirroring nightly eval — daily selectGoverningRun over the full run array, array-order ACTIVE eval, same-day latch, shadow exitEvents, SMA blind-skip, unusable-bar skip), real applyExitFill in close→annotate order, ONE commitBackfilledTrade (marks + runs + mirror + legs.lastMark + lastMarkedAt + unrealizedPnl); provenance-gated dedupe/resume — only SDS_BARS@signal-bar docs resume (live-ingest collisions dedupe, never replay pre-entry history), mark-derived audit survives nightly mark-pass stamps, resume re-seeds a deterministic replay; ticket lifecycle (auto:false idSeed:tradeId → markFilled at stored entry price; markFailed only pre-entry; no transition on already-exists race); generatePaperSignalTrades callable (auth → cap-50 validation → per-item MintResults, per-symbol bars memo, index.ts registration); FillDimensions.governingPolicy + commitBackfilledTrade seams; 29 specs incl. replaySignalToRow consistency pin + live-ingest collision + nightly-marked resume
- [Paper Trading Infra] 553-1575_BE-CHORE-PAPER-TRADING: verify script paper-trading-backfill-signal-trade-1575.{ts,md} — 32 checks (contract surface, fixture mint through the real ledger, dedupe/error paths, callable auth/cap; no credentials); registered in functions run-all + README
- [Paper Trading Infra] 553-1575_DOCS-PAPER-TRADING: IMPL as-built (post-review semantics) + CODE-REVIEW (PASS — 3 passes; majors: commit-order → close→annotate, mark-pass-masked resume → mark audit, live-ingest collision → provenance gate) + UAT (Complete, #1606 — 29/29, 32/32, 377/377) + changelog
- [ST Firestore Reorg] 984-1564_FE-IMPL-DATA-PIPELINE: Options strategy dashboard on canonical getPaperStats — Population select (All / Strategies / Signals) derives canonical scope via @paper-trading/ids builders (inst-{id} under Strategies when an instance is selected, src-STRATEGY / src-SIGNAL / all otherwise); PaperTradingService.getPaperStats$ added; legacy getStrategyEquityCurve$ + GET_STRATEGY_EQUITY_CURVE + strategy stats types removed (no shim); stat strip + equity curve bound to PaperStats doc fields (openTradeCount/closedTradeCount/maxDrawdown/equityCurve); instance select disabled-but-retained under non-STRATEGY; in-flight request cancellation; position tables unchanged (strategy-only); 46 focused + 5918/5918 suite green
- [ST Firestore Reorg] 984-1564_DOCS-DATA-PIPELINE: CODE-REVIEW (PASS — 3 axes; scope-builder major fixed in-gate) + UAT (Complete, #1601 — user click-through PASS S1–S4/S6, S5 spec-pinned; finding: instance select is position-derived) + changelog
- [Paper Trading Infra] 553-1576_BE-IMPL-PAPER-TRADING: Ledger ops — deleteTradeCascade txn seam (deletes SIGNAL trade doc, refuses non-signal + accept-flow cohortId/positionGroupId/ticket markers inside the txn, rewinds acct-{userId}.openTradeCount on lifecycle-open deletes) + best-effort post-txn cleanup (rq-* by tradeId query + pap_{tradeId} ticket; idempotent notFound) — deletePaperTrades callable (auth → cap-50 → trim/dedupe → per-item deleted/notFound/failed buckets, index.ts registered) — live ingest curated dims (governingVariant 'trailing-8' seed + governingPolicy 'deepest-stop-else-trailing-8' + CURATED_VARIANT_KEYS; SIGNAL_* retained on callables/expression-fill paths) — prod st-config/autoPaper.lists trimmed to ["PRIMARY","SECONDARY"] (stray MONITOR+NEW removed; 60 stray NEW-capture trades censused for post-deploy groom); 20 delete + ingest specs
- [Paper Trading Infra] 553-1576_BE-CHORE-PAPER-TRADING: verify script paper-trading-ledger-ops-1576.{ts,md} — 36 checks (contract/callable surface, real-seam cascade artifacts + scope refusals + open-count rewind + idempotency, callable auth/cap/buckets, real runAutoPaperIngestFill curated dims + SECONDARY admit; no credentials); registered in functions run-all + README
- [Paper Trading Infra] 553-1576_DOCS-PAPER-TRADING: IMPL §5–§6 as-built (accept-flow refusal + account-rewind semantics, prod config PRIMARY+SECONDARY) + CODE-REVIEW (PASS — 3 axes + second pass; majors: accept-flow zombie-mint refusal, openTradeCount rewind + honest drift docs) + UAT (Complete, #1612 — 20/20, 36/36, 398/398, prod config verified, NEW-residue census) + changelog
- [Options Backtest] 1238-1500_SHARED-IMPL-MULTI-LEG-SPREAD: AnalysisTradeRecord docs → net/posture semantics — entryMark posture-normalized (CTC for credit, liquidation for debit; always ≥0-at-entry, decaying; 1-leg = the contract's own mark), contractId joins leg ids 'A+B' (OCC parsers null), expiredItm/intrinsicAtExpiry = net settlement at last expiry, assignmentDistancePct closest-leg (farthest-leg divergence vs #1544 flagged)
- [Options Backtest] 1238-1500_BE-IMPL-MULTI-LEG-SPREAD: Position-grain analyzer — position-net.ts signed net-series builder (cost-to-close leg signing, inner-join drops unpriced dates, settlement freezing, per-bar nearest-living option expiry, absent-field→absent-value net delta/iv); buildPositionRecords posture normalization (entryMark<0 flips bars/entry/settlement to liquidation value — credit=CTC, debit=Σ long−Σ short, v1 parity via postureSign=1); position-outcomes.ts outcome helpers (closest-leg assignmentDistancePct); worker v1ListDocToV2 narrowing + one-fetch-per-unique-contractId (widened window) + stock legs never fetched; ExitScanBar.expiry? for dte-time; start.ts v2 gate removed + pickDocMeta optional; 103/103 options-analysis + 127/127 options-replay
- [Options Backtest] 1238-1500_BE-CHORE-MULTI-LEG-SPREAD: verify script options-analysis-position-1500.{ts,md} — DRY fake-deps through real narrowing/net-series/posture/record code (26 checks: pcs join, v1↔v2 parity, calendar freeze + nearest-living dte, cov posture flip, leg-fail errors); --live real verify-1499 list doc + real SA fetches + real result docs (10 checks, open+exit outcomes); registered in functions run-all + both READMEs
- [Options Backtest] 1238-1500_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS — 3 axes; critical debit-posture day-0-garbage fix + convergent majors: outcome-layer extraction, contractId dedup, contract doc drift; divergences dispositioned) + UAT (Complete, #1625 — S1–S8: narrowing parity, freeze+nearest-living, cov flip, debit posture, sibling isolation, dedup, enqueue guard; 103+127+26 dry+10 live + build clean) + IMPL §4 as-built + changelog

- [Scanner Chart View] 1232-1622_FE-IMPL-CHART-REVIEW: Per-chart range state — ChartRange '25'|'50'|'100' literal bar counts in / 'recent' out; ChartToolbarStateService rangesByInterval (D100/W100/M50 defaults) + activeRange computed off activeRangeKey (selectedInterval single / activeChartInterval triple) + setRange writes the active chart's slot; signal-detail rangeBarsFor parses numeric members (RECENT_* deleted) + per-chart rangeBars computeds; Recent pill removed from both toolbars (strictTemplates-forced; #1623 owns the new pill set); 61 targeted + 6102 suite green
- [Scanner Chart View] 1232-1622_DOCS-CHART-REVIEW: PRD/IMPL/TEST (thread #1616 — bar-count range pills) + CODE-REVIEW (PASS — 3 axes + second pass; single-mode desync major remediated in-cycle) + UAT (Complete, #1626 — S1–S6 + refinement green on live run) + CONTEXT terms (Active Chart, Bar-Count Range)
### Removed
- [ST Firestore Reorg] 984-1565_BE-IMPL-DATA-PIPELINE: Legacy stats writers + read path retired — engine/shim stats-pass.ts (runStatsPass, createDefaultStatsPassDeps) deleted with orchestrator statsPass/statsDepsFactory wiring; getStrategyEquityCurve retired end-to-end (handleGetStrategyEquityCurve + onCall + index.ts export + request/response types); stats-repository read side deleted (paperStatsToLegacy, defaultReadStatsDoc, getStats/getEquityCurve seams) while write side kept (statsDocRef, recomputeStats, defaultStatsDeps, legacyToPaperStats); paper-stats-pass header rewritten as THE stats writer; stats-utils docstring on canonical scopes; stats-repository spec EXPIRED fixtures healed to adapter semantics (unrealizedPnl carries realized); new grep-pin spec legacy-stats-retirement-1565 (13 pins — deleted files, zero refs to retired symbols, 'ALL' scope literals) + test:legacy-stats-1565 registration

### Changed
- [ST Firestore Reorg] 984-1565_BE-CHORE-DATA-PIPELINE: Verify scripts repointed to canonical stats scopes — migration-562 reads statsDocRef + PaperStats fields (was legacy defaultReadStatsDoc/getEquityCurve); engine-open-1247 stats snapshot/assert/undo + cleanup repointed to statsScopeAll()/statsScopeInstance() — canonical stats-all restored by atomic decrement (the legacy restore path would have resurrected stats-ALL post-Phase-4); companion .md + verify README updated
- [ST Firestore Reorg] 984-1565_DOCS-DATA-PIPELINE: CODE-REVIEW (PASS — 3 axes + second pass; convergent major fixed in-gate: engine-open-1247 canonical repoint; minors: anemic deps interface, pin-radius doc, AS-BUILT staleness) + UAT (Complete, #1615 — S1–S6 vs prod docs: canonical stats-all/src-*/inst-* live, legacy docs retained until #1566) + AS-BUILT annotations + changelog
- [ST Firestore Reorg] 984-1566_BE-IMPL-DATA-PIPELINE: Canonical stats-scope predicate + one-shot stale-doc purge — shared CANONICAL_STATS_SCOPE_PREFIXES + isCanonicalStatsScope colocated with the scope builders (all + 12 prefixed families; spec pins every builder true, rejects ALL/unprefixed-instanceId/empty); functions/scripts/purge-legacy-stats-docs-1566.ts enumerates st-paper-trading/stats/items, dry-run default lists candidates, --apply batch-deletes (400/commit, --max/--max=N caps report partial honestly) then re-enumerates + exits 1 on stragglers; deploy gate — --apply only after the #1565 deploy retires the deployed stats-ALL reader; prod dry-run 723 docs → exactly 7 stale (stats-ALL + stats-SPY-WHEEL-INT + 5 stats-{unprefixed-instanceId}); grep-pin widened to shared/ + stats-ALL literal pin (14/14); paper-stats-pass header legacy-literal reworded; tsconfig includes the script
- [ST Firestore Reorg] 984-1566_BE-CHORE-DATA-PIPELINE: read-apis-565 repointed to canonical roots — tradeRef/statsRef/acctRef all on stPaperTradingDocPath (the paper-trading/* literals were dead post-#1007, not only the stats leg the ticket named); cleanup reordered — namespaced stats deletes before the heal pass (a failed heal can no longer strand canonical-prefixed ghosts) + var-orphan deletes skip scopes the heal itself minted; ops-script README note (run-all excluded by convention — destructive one-shot); 20/20 on prod
- [ST Firestore Reorg] 984-1566_DOCS-DATA-PIPELINE: CODE-REVIEW (PASS — 3 axes + second pass; convergent minor fixed in-gate: --max + strict post-verify contradiction, --max=N parse, tsconfig include, 565 cleanup races; nits: pin radius, prefix order, comment literals) + UAT (Complete, #1627 — S1–S7: pin 14/14, ids 48/48, prod dry-run 723→7 stale, read-apis-565 20/20, listStats probe 716 canonical/7 stale; --apply deferred per AC3 deploy gate) + changelog

## [2026-11-17]

### Added
- [Options Backtest] 1238-1498_BE-IMPL-MULTI-LEG-SPREAD: optionsReplayStart three-form resolver — exactly one of {variantId | legs[] | templateId} by presence-count → resolveRequestVariant stamps self-describing variantSnapshot {variantId?, name, legs[]} at create; legs-form → 'custom' sentinel + variantName‖'custom {n}-leg' + normalized contract-only legs with canonical grid-Δ; bounds legs≤8 + variantName≤200 (doc-size guard); SHARED validateVariantLegs exported — registry drift guard delegates (identical messages), 'custom' reserved in registry namespace; OptionsReplayRunWrite requires variantSnapshot; fanout/payload {runId,symbol} + enqueue-failure doctrine unchanged; 114 tests via ReplayStartDeps
- [Options Backtest] 1238-1498_BE-CHORE-MULTI-LEG-SPREAD: verify script options-replay-start-forms-1498.{ts,md} — DRY stage exercises production orchestration with fake deps (23 checks: all 3 forms + snapshot deep-equality + 11-case rejection matrix, no credentials); --live submits real runs via prodReplayStartDeps → poll to terminal (templateId→completed under deployed worker; variant/legs→failed 'Unknown templateId' until #1499); registered in functions run-all + both READMEs
- [Options Backtest] 1238-1498_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS — 3 axes, thermo major: unbounded stamped payload → mid-fanout internal, remediated + 'custom' reserved + canonical-Δ) + UAT (Complete, #1607 — 38/38 live) + IMPL §1 as-built + changelog
- [Options Backtest] 1238-1494_SHARED-IMPL-MULTI-LEG-SPREAD: Registry validator — validateVariantRegistry returns named+indexed violations: dup ids across shapes+variants, display fields, ≥1 leg, per-kind required/forbidden fields, grid Δ/DTE + band checks, sign-vs-type parity, structure referential integrity (TEMPLATE_STRUCTURES-derived type), dup legs naming prior index; injected-registry seam, unknown-input tolerance, spec dedup collapse to single drift tripwire
- [Options Backtest] 1238-1494_BE-CHORE-MULTI-LEG-SPREAD: #1492 verify script delegates Leg-1 field/grid/id checks to validateVariantRegistry (~120 hand-rolled lines removed); structure resolution upgrades WARN→FAIL per spec semantics
- [Options Backtest] 1238-1494_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS, 2 passes — 3 majors remediated in-cycle) + UAT (Complete, #1587) + IMPL §4 as-built + changelog
- [Options Backtest] 1238-1495_SHARED-IMPL-MULTI-LEG-SPREAD: REPLAY_VARIANTS seeded 4→21 — one curated common-case per base template plus all 4 catalog examples verbatim (pcs-45-20-5, lc-365-75 LEAP, ccal-30-60-20, cov-45-20); positional id grammar {abbr}-{dte(s)}-{delta(s)} documented; freeze deepened to entry objects + registry arrays; spec pins legacy-first ordering, per-shape coverage, inside-bands containment (position-matched), catalog coordinates; 3 single-leg seeds extend REPLAY_TEMPLATES to 7 (intended)
- [Options Backtest] 1238-1495_SHARED-CHORE-MULTI-LEG-SPREAD: 1276 alias-smoke verify re-pinned from exact-4-id equality to legacy-first slice(0,4) — survives future single-leg seeds (thermo M1)
- [Options Backtest] 1238-1495_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS, 3 axes — thermo M1 verify-pin + freeze gap remediated in-cycle) + UAT (Complete, #1595) + IMPL §3 as-built + changelog
- [Options Backtest] 1238-1497_BE-IMPL-MULTI-LEG-SPREAD: selectContractAtCoordinate in shared/options-common.ts (@options/common) — exact port of SA's two-stage pick semantics (identity-only eligibility incl. dte≥0, nearest-listed-expiry tie→longer, argmin |Δ−target| tie→larger |Δ|→lowest contractId, mark omitted not fabricated); literal type filter + isValidIsoDate round-trip (impossible dates throw); SelectedContractAtCoordinate return mirrors DayPick; 15-spec unit suite
- [Options Backtest] 1238-1497_BE-CHORE-MULTI-LEG-SPREAD: live parity harness options-backtest-selection-replay-1497-selection-parity.ts — the falsifiable convergence proof: fn over live AV EOD chains ≡ pickDoc[C].days[T] (contractId+dte+expiration+strike+delta); no_match→null, no_chain informational, malformed-200→named FAIL, checks>0 floor; run-all + README registered (needsAdc)
- [Options Backtest] 1238-1497_DOCS-MULTI-LEG-SPREAD: CODE-REVIEW (PASS, 3 axes — 2 convergent semantic fixes: iso round-trip + literal type filter) + UAT (Complete, #1602 — 46/46 live parity) + IMPL §5 as-built + changelog
- [Paper Trading Infra] 553-1573_SHARED-IMPL-PAPER-TRADING: Curated signal-trade contract surface — mint/delete request-response contracts, 7-key curated variant set + 'deepest-stop-else-trailing-8' governing-policy marker, OptionQuoteSource.SDS_BARS, 50-item batch bounds, pinned governing/mirror/dedupe semantics
- [Paper Trading Infra] 553-1573_BE-CHORE-PAPER-TRADING: paper-trading-curated-contracts-1573 verify script (14 checks) + run-all/README registry entries
- [Paper Trading Infra] 553-1573_DOCS-DOCS-PAPER-TRADING: Thread #906 planning set — PRD + BE/SHARED IMPL + BE/SHARED TEST blueprint docs
- [Paper Trading Infra] 553-1573_DOCS-DOCS-PAPER-TRADING: #1573 CODE-REVIEW (PASS, 2 rounds) + UAT (Complete, #1581) + changelog
- [Paper Trading Infra] 553-1574_SHARED-IMPL-PAPER-TRADING: ExitVariantParams gains ma-close {period} + target {pct} union members for the two new curated families
- [Paper Trading Infra] 553-1574_BE-IMPL-PAPER-TRADING: Curated exit engine — ma-close-{N}/target-{pct} grammar + evaluators + variantLevel + isIndependentCloser; selectGoverningRun (deepest-vs-watermark, family-scoped candidacy, trailing-8 fallback, dead-fallback deepest-ACTIVE) + smaAt; eval-pass policy hook — daily atomic applyGoverningPick (full run array + mirror), per-symbol bars cache, closedThisPass latch, error-isolated; eval-pass-deps split; updateGoverningVariant seam removed
- [Paper Trading Infra] 553-1574_FE-IMPL-PAPER-TRADING: PickerVariantFamily narrows strategy-builder picker maps — ma-close/target can't govern so stay unselectable (exhaustive Record fix for the widened union)
- [Paper Trading Infra] 553-1574_BE-CHORE-PAPER-TRADING: paper-trading-curated-exit-engine-1574 verify script (35 checks) + run-all/README registry entries
- [Paper Trading Infra] 553-1574_DOCS-PAPER-TRADING: IMPL-BE §3–4 as-built + CODE-REVIEW (PASS — 5 majors fixed in-gate incl. watermark candidacy + actives-only atomic write) + UAT (Complete, #1593) + changelog
- [Strategy Builder UI] 137-1543_BE-IMPL-STRAT-MANAGE: Manage contract-list writer — appendManageContractListRows emits one v1 pick row per resolved leg to st-options-contract-lists/{instanceId} (analysis-route gate fields), transactional upsertDoc seam, idempotent (entryDate,contractId) dedupe, same-index repeatsPrevious, synthetic pickDocMeta, NaN missingness, live underlyingClose
- [Strategy Builder UI] 137-1543_BE-IMPL-STRAT-MANAGE: Open-pass seam — ResolvedLegContract + quoteByOccId (same-OCC dedupe), appendContractListRows/getLegs deps, post-mint append bounded at 30s, already_opened_today reconcile re-appends from persisted legs; RhResolvedQuote + bid/ask/iv/volume/openInterest; RhMcpToolCaller hoisted to rh-mcp-shapes
- [Strategy Builder UI] 137-1543_BE-IMPL-STRAT-MANAGE: Contract-list writer specs (9) + seam/reconcile specs (5) + strat-manage-contract-list-1543 verify script (37 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1543_DOCS-STRAT-MANAGE: IMPL §4 as-built + hardening note + code review (PASS, 3 axes) + UAT (Complete, #1588) + changelog
- [Strategy Builder UI] 137-1539_BE-IMPL-STRAT-MANAGE: Manage instance reader + open-gate decoupling — normalizeManageInstance (runState/mode/trigger/stopType invariants, embedded-variant leg validation, stopType normalize, optional maxOpenPositions), ACTIVE-query + trigger partition + paper-mode gate, evaluateOpenGates decoupled from StrategyInstanceConfig, legacy listInstances pre-filters runState docs (shared root — no warn-spam)
- [Strategy Builder UI] 137-1539_BE-IMPL-STRAT-MANAGE: Shared option-chain fetchers (fetchOptionExpirations/fetchOptionQuotes in rh-mcp-shapes, consumed by expression-fill + manage open pass) + ledger observational-'none' seeding — governingVariant 'none' seeds empty variantKeys/variantRuns with transactional account booking intact
- [Strategy Builder UI] 137-1539_BE-IMPL-STRAT-MANAGE: Manage open pass + noon-PT manageOpenPassTimer (0 12 * * 1-5, RH_CREDENTIAL_BUNDLE) + createManagePosition — per-leg RH chain resolution with sequential contract exclusion, net-premium fill, deterministic {instanceId}-{marketDate} dedup, signal-freshness gate on detection marketDate, error-path result writes, stock legs fail closed
- [Strategy Builder UI] 137-1539_BE-IMPL-STRAT-MANAGE: Manage open pass specs (21) + strat-manage-open-pass-1539 verify script (28 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1539_DOCS-STRAT-MANAGE: BE IMPL §2 as-built + code review (PASS, 3 axes — 8 majors fixed) + UAT (Complete, #1586) + changelog
- [Trading Indicator Library] 261-873_SHARED-CHORE-INDICATOR-LIB: indicator-lib-873-pine-parity verify script (60 checks) + run-all/README registry entries
- [Trading Indicator Library] 261-873_DOCS-INDICATOR-LIB: #873 CODE-REVIEW (PASS, 3 rounds) + UAT (Complete, #1568) + SHARED test-plan palette re-sync + changelog
- [Strategy Builder UI] 137-1544_BE-IMPL-STRAT-MANAGE: Manage exit-scan pass — daily 2 PM PT timer over OPEN manage positions → one AnalysisResultDoc per (instanceId, exitId) at st-options-analysis-results; position mark = signed net cost-to-close over inner-joined per-leg SA series; exit/expired/open/error outcomes; same-day-open + missing-marks skips; mixed-expiry and non-finite guards; per-instance isolation; optionsAnalysisStart rejects synthetic manage lists (gridVersion 0) — pass is sole writer of the result space
- [Strategy Builder UI] 137-1544_BE-IMPL-STRAT-MANAGE: Exit-scan specs (22) + start-gate spec + strat-manage-exit-scan-1544 verify script (34 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1544_DOCS-STRAT-MANAGE: IMPL §3 as-built + post-review hardening + code review (PASS, 3 axes — 3 majors fixed in-cycle) + UAT (Complete, #1589) + changelog

- [GitHub read-only issue UI] 619-1527_BE-IMPL-DEV-TOOLS: Root filter ^Topic: + hits-seen truncation — search hits filtered through isTopicRoot pre-BFS (fakes can't steal via dedup), unclassifiable hits count as missed, 4 new specs
- [GitHub read-only issue UI] 619-1527_BE-IMPL-DEV-TOOLS: Live verify root-filter coverage — 639 gains ^Topic:-root + inside-tree checks (#697/#713/#1509), 640 gains sections-absence check
- [GitHub read-only issue UI] 619-1528_BE-IMPL-DEV-TOOLS: listRepoLabels — injectable githubRest transport (shared GitHubApiError/rate-limit envelope, 2022-11-28 header) + paged repo-label read (per_page=100, PAGE_CAP=50, non-array guard) → {labels: RepoLabel[], fetchedAt} contract projection; resolveSupportedRepo shared gate; listRepoLabels-only deploy slice (write callables land with #1529+#1526)
- [GitHub read-only issue UI] 619-1528_BE-IMPL-DEV-TOOLS: 10 read specs (validation/paging/malformed/error-map/fetchedAt) + test:gh-lifecycle registration + 1528-labels-read verify (live both repos, independent gh label list count) + CallableRequest sibling fix
- [Strategy Builder UI] 137-1545_BE-IMPL-STRAT-MANAGE: Manual open-pass callable manageOpenPassManual — auth-first runAnalysisStart-convention core + onCall wrapper (OPTIONS_STRATEGY_ALLOWED_ORIGINS, 512MiB/120s/us-central1, RH_CREDENTIAL_BUNDLE); not-found/not_active/non_paper gates before any RH session; due-ness delegated to runManageOpenPass (deterministic {instanceId}-{marketDate} id); already-exists race → already_opened_today no-op; session close in finally; failures → internal
- [Strategy Builder UI] 137-1545_BE-IMPL-STRAT-MANAGE: Manual open callable specs (13) + strat-manage-open-callable-1545 verify script (15 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1545_DOCS-STRAT-MANAGE: IMPL §6 as-built + code review (PASS, 2 axes — 3 minors fixed in-cycle) + UAT (Complete, #1591) + changelog
- [Strategy Builder UI] 137-1540_FE-IMPL-STRAT-MANAGE: Route/nav migration — AppRoutes.STRATEGY_BUILDER → STRATEGY_MANAGE ('options/strategy/manage'), nav 'Manage' + 'Strategy Manage' title, all callers migrated, old path retired spec-pinned (no shim); strategy-manage service (userId-scoped stream on shared st-strategy-instances, client-side runState/soft-delete filter — no composite index), signal store (instances + paper/real computeds + loading/error), Paper|Real tabs + dense-table shell; legacy routed page deleted; legacy form/store/service retained pending foreign-session form edits
- [Strategy Builder UI] 137-1540_FE-IMPL-STRAT-MANAGE: Manage page specs (21: service 7, store 6, component 8) + route/nav/dashboard spec updates
- [Strategy Builder UI] 137-1540_DOCS-STRAT-MANAGE: IMPL F1 as-built + code review (PASS, 2 axes — registered-verifier ENOENT + 3 minors fixed in-cycle) + UAT (Complete, #1594) + changelog
- [Strategy Builder UI] 137-1546_FE-IMPL-STRAT-MANAGE: Instance table — columns, sort/filter, position join, start/stop (checkpoint)
- [Strategy Builder UI] 137-1546_DOCS-STRAT-MANAGE: IMPL F2 as-built + code review (PASS — 3 axes, 3 passes; 11 findings fixed in-cycle) + UAT (Draft — deferred to F3, #1598) (checkpoint)
- [Option Contract Time-Series Viewer] 1243-1517_FE-IMPL-OPTIONS: Group-generator Reset — header text-button returns the whole drawer to defaults (the Query-row "Clear" read as query-scoped); store.clear() also resets sortLevels; onReset collapses the lines preview and disarms an armed study-range brush via clearStudyRange — a stray post-reset drag can no longer resurrect the bound + persisted blob
- [Option Contract Time-Series Viewer] 1243-1517_DOCS-OPTIONS: #1517 code review (PASS, 3 axes + coverage pass — armed-brush resurrection + style dedup remediated in-gate) + UAT (Complete, #1590) + changelog
- [RH Scanner] 1098-1305_FE-IMPL-SAVANT-TRADER: Page-wide All/New/Tracked symbol filter — SymbolRowFilter folded into scanRunRows (parse → dedupe → mergeLookup over the unfiltered set → filter); rail + table consume the shared pipeline via baselineSortedRows/symbolFilter input; normSymbolSet/rowPassesSymbolFilter single normalization policy; filtered counts + countTitle/headCountTitle qualifiers; readiness gate disables New/Tracked until the tracked universe resolves; new filter spec + pipeline/predicate pins
- [RH Scanner] 1098-1305_FE-FIX-SAVANT-TRADER: getTrackedSymbols$ propagates errors — catchError→of([]) made failure indistinguishable from an empty universe (store 'error'/snackbar/retry were dead code); defer the inCtx call + tap-only logging; stock-list-v2 caller compensated with .catch(() => [])
- [RH Scanner] 1098-1305_DOCS-SAVANT-TRADER: CODE-REVIEW (PASS, 2 passes — dead error channel + trackedInFlight clobber remediated) + UAT (Complete, #1331) + IMPL/TEST as-built + changelog
### Changed
- [Trading Indicator Library] 261-873_SHARED-IMPL-INDICATOR-LIB: Pine Anchored VWAP refined to web causal semantics — draw-from-trigger rendering over prefix-sums, supersession dot reconciliation + predecessor re-ending/resurrection (lastFired/popPred), same-index collapse, xloc.bar_time anchors, era first-cap history, admit-all window accounting

- [GitHub read-only issue UI] 619-1527_DOCS-DEV-TOOLS: #1527 code review (PASS, 2 passes) + UAT (Complete, #1585) + changelog
- [GitHub read-only issue UI] 619-1528_DOCS-DEV-TOOLS: #1528 code review (PASS, 3 axes + second pass — spec registration/TS2307/deploy-slice remediated) + UAT (Complete, #1592) + changelog
- [GitHub read-only issue UI] 619-1529_BE-IMPL-DEV-TOOLS: updateIssueLabels + manageRepoLabel write callables — remove-first detach (404 no-op), missing-name mint at ededed + 422-race tolerance, stage/system-label + blank-name + malformed-field guards, delete returns paged issues?labels= usageCount (PR-inclusive, eventually-consistent index), conflictOn422 scoped to create paths; GITHUB_WRITE_TOKEN exports — deploy gated on #1526
- [GitHub read-only issue UI] 619-1529_BE-IMPL-DEV-TOOLS: +16 write specs (65/65 suite) + self-cleaning live verify on scratch issues (bounded labels-index poll) + run-all needsGhWrite credential gate
- [GitHub read-only issue UI] 619-1529_DOCS-DEV-TOOLS: #1529 code review (PASS, 3 axes + second pass — 6 minors remediated) + UAT (Complete, #1597 — labels-index lag documented for #1521) + IMPL as-built + changelog

## [2026-11-16]

### Added
- [ST Firestore Reorg] 984-1563_BE-IMPL-DATA-PIPELINE: Ledger stats-increment seam — engine/stats-increments.ts writes one txn of blind FieldValue.increment merge-sets over all/src-{source}/inst-{id} scopes (inc(0)-minted 8-counter shape, thunk-sealed never-throw); ledgerDeps.onStatsTransition post-commit hook wired on entry/pending-fill/terminal-exit/settle; assignedCount hand-back on ASSIGNED→CLOSED; premiumCollectedFor shared adapter⇄increments; incrementStatsOnOpen + open-pass call deleted; PENDING excluded from nightly recompute
- [ST Firestore Reorg] 984-1563_BE-CHORE-DATA-PIPELINE: paper-trading-stats-increments-1563 prod verify (21 checks — real entry/exit/settle move stats-all/src-* counters intraday, minted doc carries all 8 counters, recompute self-heals to baseline) + run-all/README registration + #1562 increment-minted-doc shape tolerance
- [ST Firestore Reorg] 984-1563_DOCS-DOCS-DATA-PIPELINE: #1563 CODE-REVIEW (PASS, 2 rounds — 2 majors fixed in-gate: PENDING recompute divergence + missing parity spec) + UAT (Complete, #1584 — 21/21 prod checks) + changelog
- [ST Firestore Reorg] 984-1562_SHARED-IMPL-DATA-PIPELINE: `statsScopeSource` — `src-{SOURCE}` stats scope id builder (uppercases lowercase enum values; type-only `PaperTradeSource` import avoids a runtime module cycle) + spec pins for all three source families
- [ST Firestore Reorg] 984-1562_BE-IMPL-DATA-PIPELINE: `tradeScopes` fans every non-cancelled paper trade into exactly one `src-*` scope — nightly pass now writes `stats-src-STRATEGY`/`stats-src-SIGNAL`/`stats-src-MANUAL`; src-* open+closed counts partition `stats-all`; `dir-*` stays signal-only; header enumerations updated
- [ST Firestore Reorg] 984-1562_BE-CHORE-DATA-PIPELINE: `paper-trading-stats-src-scopes-1562` prod verify (15 checks — real pass + real `getStats`/`handleGetPaperStats` reads, canonical shape, SCOPE_RE acceptance, enumeration, src-* ⇄ `stats-all` partition invariant) + run-all/README registry entries
- [ST Firestore Reorg] 984-1562_DOCS-DOCS-DATA-PIPELINE: Thread #987 planning set — #1475 PRD + #1554 BE/FE IMPL + BE/FE TEST blueprint docs
- [ST Firestore Reorg] 984-1562_DOCS-DOCS-DATA-PIPELINE: `src-*` scope family in DATA-MAP + #1562 CODE-REVIEW (PASS, 2 rounds) + #1569 UAT (Complete) + changelog

- [GitHub read-only issue UI] 619-1523_SHARED-IMPL-DEV-TOOLS: Label write contracts + system-label guard — RepoLabel + 3 callable request/response pairs, isSystemLabel/SYSTEM_LABEL_PATTERNS (case-insensitive; stage pattern rejects any [1-8]_ mint/erase), mirrored vocabularies pinned by 90 spec assertions
- [GitHub read-only issue UI] 619-1523_CONFIG-CHORE-DEV-TOOLS: @lifecycle/labels path alias in app + functions tsconfigs and jest moduleNameMapper
- [Options Backtest] 1238-1493_SHARED-IMPL-MULTI-LEG-SPREAD: Position-row schema v2 + v1 narrowing shim — ContractListPositionRow (single-leg IS legs.length===1, pick kind retired), PositionOptionLeg/PositionStockLeg union, non-empty legMisses per-leg miss diagnostics, schemaVersion:2 + legMetas[] on the doc; v1PickToPosition/v1RowsToPositionRows/v1ListDocToV2 + positionRepeatsPrevious (all-legs-match: kind+side+contractId); repeatsPrevious normalized — gaps/first rows/corrupt flags can't repeat; v1 shapes preserved under *V1 names; stub docs throw a clear error
- [Options Backtest] 1238-1493_BE-CHORE-MULTI-LEG-SPREAD: options-replay-position-rows-1493 prod audit (every real v1 list doc narrows field-for-field — 6 docs, 1,267 rows, 19 markers; --run scoping; vacuous-evidence warn) + run-all/README registration + 1275 probe re-pinned to ContractListRowV1
- [Options Backtest] 1238-1493_DOCS-MULTI-LEG-SPREAD: #1493 code review (PASS, 2 passes) + UAT (Complete, #1583 — real-prod narrowing probe evidence) + IMPL-SHARED re-sync + changelog
- [Option Contract Time-Series Viewer] 1243-1516_FE-IMPL-OPTIONS: Clear-all control — chips-panel head row ({N} plotted + Clear all) empties the plotted set in one click; clearPlotted/emptied-removePlotted also reset the contract viewer slice + orphan in-flight loads (no ghost repaint, no late resurrection — the resetSession hole closed on both clear paths); displayWindow pref preserved; head row shows during drill/focused-only (0 plotted); onClearPlotted also clears the visible textarea + skip-notice; redundant chart spinner removed

### Changed
- [Options Backtest] 1238-1493_BE-CHORE-MULTI-LEG-SPREAD: BE consumer V1 rename sweep — pick-doc-mapper/permutation/worker/records/start + tests read ContractListRowV1/OptionsContractListDocV1/ContractListPickRowV1; v1 writer unchanged until the BE migration task emits v2
- [Options Backtest] 1238-1493_FE-CHORE-MULTI-LEG-SPREAD: FE consumer V1 rename sweep — table/dialog/picker/chart-replay/emit-util/store/service surfaces + specs read *V1 types; behavior identical (type-only)

### Fixed
- [Portfolio Dashboard] 219-1481_FE-BUG-PORTFOLIO: `get_option_positions` parses `data.positions` — option positions render (were always `[]`); instrument join fills strike/call-put; per-share × multiplier money math; signed-qty shorts; retry cascade + `—` degradation (checkpoint)
- [Portfolio Dashboard] 219-1481_FE-BUG-PORTFOLIO: consumer layer — `optionInstruments` section + join-aware selector/PnL, allocation multiplier, table `—` fallbacks (checkpoint)

### Changed
- [Portfolio Dashboard] 219-1481_DOCS-PORTFOLIO: #1481 code review (PASS, 2 rounds) + UAT (Draft — deferred pending live option positions, #1567) + changelog (checkpoint)
- [GitHub read-only issue UI] 619-1523_DOCS-DEV-TOOLS: #1523 code review (PASS, 2 rounds) + UAT (Complete, #1582 — live 61/7 vocabulary audit) + IMPL-SHARED §3 sync + changelog
- [Option Contract Time-Series Viewer] 1243-1516_DOCS-OPTIONS: #1516 code review (PASS, 3 rounds) + UAT (Complete, #1579 — 2 findings remediated in-cycle) + changelog

## [2026-11-15]

### Added
- [GitHub read-only issue UI] 619-1524_SHARED-IMPL-DEV-TOOLS: GitHub native sub-issue retrofit — body-section parser → live-parentage diff → `addSubIssue` apply with closed-parent reopen/`stateReason` restore; repaired 39 edges repo-wide incl. Topic #137's missing stage issues
- [GitHub read-only issue UI] 619-1524_SHARED-TEST-DEV-TOOLS: Retrofit spec suite (32 cases: parse/diff/cycles/closed-parent ordering/lazy-ancestor) + prod verification script + run-all registry entry
- [GitHub read-only issue UI] 619-1524_DOCS-DEV-TOOLS: Thread #697 PRD + SHARED/BE/FE IMPL/TEST blueprint docs + #1524 code review (PASS, 2 rounds) + UAT (Complete, #1553)
- [Strategy Builder UI] 137-1538_SHARED-IMPL-STRAT-MANAGE: Manage instance + variant contracts — run-state/mode/trigger vocabularies, paper⇒ALL / real⇒concrete stop invariant w/ normalization, embedded variant snapshot, band-shape template legs
- [Strategy Builder UI] 137-1538_CONFIG-CHORE-STRAT-MANAGE: @manage/* aliases in app + functions tsconfigs and jest moduleNameMapper
- [Strategy Builder UI] 137-1538_SHARED-IMPL-STRAT-MANAGE: Standalone verify script (24 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1512_DOCS-STRAT-MANAGE: Thread #1510 PRD + SHARED/BE/FE IMPL/TEST blueprint docs
- [Strategy Builder UI] 137-1538_DOCS-STRAT-MANAGE: Code review (PASS, 2 passes) + UAT (Complete, #1555) + CONTEXT.md manage glossary
- [Options Backtest] 1238-1491_SHARED-IMPL-MULTI-LEG-SPREAD: Leg + variant + request/snapshot contracts + run-doc source-of-truth — OptionLeg/StockLeg/VariantLeg, legToPickDocCoordinate canonical derivation, ReplayVariant/VariantSnapshot, three-form exclusive start request; worker reads symbol/templateId/startDate off the run doc ({runId, symbol} payload), malformed inputs fail permanently with warn, closeOutRun stamps error, retry requires selection inputs
- [Options Backtest] 1238-1491_BE-CHORE-MULTI-LEG-SPREAD: options-replay-leg-contracts-1491 prod audit (registry parity + getRun fields + persisted-coordinate chain; absent meta = FAIL) + 1275 payload probe re-pinned to {runId, symbol}
- [Options Backtest] 1238-1492_SHARED-IMPL-MULTI-LEG-SPREAD: Two-registry template-shape + named-variant model — REPLAY_TEMPLATE_SHAPES (18 shapes, Δ/DTE bands across all six catalog families) + REPLAY_VARIANTS (4 legacy templates migrated verbatim as 1-leg variants); TemplateShapeLeg kind-discriminated union, PICK_GRID_* grid constants, getReplayVariant/getTemplateShape accessors, REPLAY_TEMPLATES derived from single-option-leg variants (legacy surface unchanged), Object.frozen curated registries
- [Options Backtest] 1238-1492_BE-CHORE-MULTI-LEG-SPREAD: options-replay-template-registries-1492 prod audit (shape structure on-grid + migration parity incl. description + every prod run's templateId dual-resolves) + run-all/README registration + 1276 seed probe re-pinned to 4 ids + #1498 resolveTemplate marker in permutation.ts
- [Strategy Builder UI] 137-1541_SHARED-IMPL-STRAT-MANAGE: Manage variant catalog — seeded MANAGE_TEMPLATES/MANAGE_VARIANTS (CDS + 2 PRD variants), getManageTemplate/ByCode/Variant lookups, MANAGE_CUSTOM_TEMPLATE_ID sentinel, variantMatchesTemplate, deep-frozen registries
- [Strategy Builder UI] 137-1541_CONFIG-CHORE-STRAT-MANAGE: @manage/variant-catalog alias in app + functions tsconfigs and jest moduleNameMapper
- [Strategy Builder UI] 137-1541_SHARED-IMPL-STRAT-MANAGE: Variant-catalog verify script (31 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1541_DOCS-STRAT-MANAGE: Code review (PASS, 2 passes) + UAT (Complete, #1558) + CONTEXT.md DTE correction + changelog
- [GitHub read-only issue UI] 619-1522_SHARED-IMPL-DEV-TOOLS: Lifecycle contract v2 — flat `LifecycleTopic[]` + `groupOrder` response shape; `assignGroups` stamps topic groups (first-section-wins, deduped `groupOrder`, `Ungrouped` sentinel); `isTopicRoot` matches `topic:` titles
- [GitHub read-only issue UI] 619-1522_BE-IMPL-DEV-TOOLS: `getLifecycleTree` emits v2 — group-stamped flat topics + `groupOrder` + `groupingWarning` on inventory parse/stale degrade paths; truncation still throws pre-response
- [GitHub read-only issue UI] 619-1522_FE-IMPL-DEV-TOOLS: Topic Viewer consumes v2 — groups by stamped `group`, preserves `groupOrder`, issue-number ascending within groups, selection survives in-app refresh
- [GitHub read-only issue UI] 619-1522_SHARED-CHORE-DEV-TOOLS: 637/639/640 verify scripts re-pinned to v2 (group-stamp assertions, degrade-path gating) + README row updates
- [Strategy Builder UI] 137-1542_SHARED-IMPL-STRAT-MANAGE: Manage vocabularies frozen (INSTANCE_MODES/TRIGGERS/RUN_STATES, catalog parent objects) + variantMatchesTemplateShape split (shape=identity, bands=policy)
- [Strategy Builder UI] 137-1542_SHARED-IMPL-STRAT-MANAGE: generateManageInstanceId — {SYM}-{SPREAD}-{DTE}-{ΔLEGS}-{STOP} dedup-key generator + frozen STOP_CODES (ALL/T8) + fail-closed guards (mode, Δ, shape, diagonal, smuggling)
- [Strategy Builder UI] 137-1542_CONFIG-CHORE-STRAT-MANAGE: @manage/instance-id alias in app + functions tsconfigs and jest moduleNameMapper
- [Strategy Builder UI] 137-1542_SHARED-IMPL-STRAT-MANAGE: Instance-id verify script (26 checks) + run-all/README registry entries
- [Strategy Builder UI] 137-1542_DOCS-STRAT-MANAGE: IMPL §5 as-built + code review (PASS, 2 passes) + UAT (Complete, #1570) + changelog

### Fixed
- [Option Contract Time-Series Viewer] 1243-1515_FE-BUG-OPTIONS: Pin is a chip-strip bookmark, not a chart highlight — highlightedContractId forwards hover only; bookmark survives set reloads when its contract does and clears when it leaves; a failed focused load no longer destroys unrelated pins; "Click to pin" tooltip copy
- [Option Contract Time-Series Viewer] 1243-1514_FE-BUG-OPTIONS: Armed study-range brush draws its own cursor feedback — capture-layer px feeds the hovered category (cursor line + top-edge date tag), live resolved {start} – {end} label on the drag rect previews exactly what the gesture emits (corpus-snapped), anchor panel stays populated; MIN_DRAG_PX single-sourced
- [Portfolio Dashboard] 219-1474_FE-BUG-PORTFOLIO: Position feeds walk pages to exhaustion — equity+option positions cursor-walk via shared walkPages; dashboard lockstep rounds w/ get_portfolio ride-along; snapshot raw walk; deep positions can no longer silently vanish

### Changed
- [Options Backtest] 1238-1491_DOCS-MULTI-LEG-SPREAD: #1491 code review (PASS, 2 rounds) + UAT (Complete, #1552)
- [Options Backtest] 1238-1492_DOCS-MULTI-LEG-SPREAD: #1492 code review (PASS, 2 passes) + UAT (Complete, #1557) + IMPL-SHARED re-sync to the shipped union
- [Option Contract Time-Series Viewer] 1243-1514_DOCS-OPTIONS: #1514 code review (PASS, 2 rounds) + UAT (Complete, #1551)
- [Option Contract Time-Series Viewer] 1243-1515_DOCS-OPTIONS: #1515 code review (PASS, 2 passes) + UAT (Complete, #1559)
- [Savant Design System] 1024-1476_FE-IMPL-DESIGN-SYSTEM: run-controls toolbar dedup — .pill-btn → dse-chip, .filter-input → new input.dse-input compact element-form; duplicated chrome deleted from both stylesheets
- [Savant Design System] 1024-1476_DOCS-DESIGN-SYSTEM: #1476 code review (PASS) + UAT (Complete, #1480) + changelog
- [Portfolio Dashboard] 219-1474_DOCS-PORTFOLIO: #1474 code review (PASS, 3 axes) + UAT (Complete, #1482) + changelog
- [GitHub read-only issue UI] 619-1522_DOCS-DEV-TOOLS: #1522 code review (PASS, 2 rounds) + UAT (Complete, #1556) + PRD/IMPL/TEST re-sync (issue-number ordering, Ungrouped sentinel, degrade warnings)

## [2026-11-14]

### Added
- [Options Backtest] 1238-1270_SHARED-IMPL-MULTI-LEG-SPREAD: Long-call replay templates — lc-30-20 (30DTE 20Δ call) + lc-45-15 (45DTE 15Δ call); seed entries that migrate into the named-variant registry under Thread #1270
- [Options Backtest] 1238-1485_DOCS-MULTI-LEG-SPREAD: Multi-leg Templates docs — PRD (Approved) + template catalog + SHARED/BE/FE IMPL & TEST blueprints; position-row v2 schema, two-form run request + variantSnapshot, shared selection contract, domain-model terms (Replay Position vs Position Group)
- [Option Contract Time-Series Viewer] 1243-1389_FE-IMPL-OPTIONS: Study-range bound filters the plotted contract set — any-pick-within position semantics, bare-id first-observation proxy, hide-not-unload projection, bound-hidden chips + stranded-highlight gating, position-mode clip at in-bound pick
- [Option Contract Time-Series Viewer] 1243-1389_FE-IMPL-OPTIONS: Generator send auto-fills openDate = bound.start while a bound is active — brushed sends land visible; explicit date wins

### Changed
- [Options Backtest] 1238-1496_DOCS-MULTI-LEG-SPREAD: SA pick-semantics spike (#1496) — confirmed two-stage algorithm (nearest listed expiry, tie → longer DTE; then argmin |delta − signedTarget|, deterministic tie-breaks), identity-only eligibility, no liquidity filter; CODE-REVIEW PASS + UAT Complete (#1518) + IMPL-BE §0 spec pinned
- [Option Contract Time-Series Viewer] 1243-1389_DOCS-OPTIONS: #1389 code review (PASS, 4 rounds) + UAT (Complete, #1479 — findings routed: #1514/#1515 bugs, #1516/#1517 feature asks) + AGENTS.md UAT real-example-data rule

## [2026-11-13]

### Changed
- [Trading Indicator Library] 261-878_BE-IMPL-INDICATOR-LIB: Move and clean rb-st-trigger-bands.pine — Pine v6 rewrite aligned to the engine (body-based bands, expansion-gated arming, breakout-only ATR-anchored dots); removed midpoint/retrace/wick/offset/import/marker/logging cruft

### Added
- [Trading Indicator Library] 261-878_BE-TEST-INDICATOR-LIB: Pine parity audit — 28-check static contract for the cleaned export + verify registration
- [Trading Indicator Library] 261-878_DOCS-INDICATOR-LIB: Code review (PASS, 2 rounds) + UAT (Complete, #1465)

## [2026-11-12]

### Fixed
- [Options Backtest] 1238-1431_BE-FIX-BACKTEST: 'open' outcome + entry/terminal greeks on analysis result records — series-past-expiry contracts record last-bar fields instead of erroring; EXIT_REGISTRY_VERSION 1→2
- [Options Backtest] 1238-1431_BE-FIX-BACKTEST: aggregate semantics — openCount, expiry-rule hit rate as expired share, denominators exclude open+error
- [Option Contract Time-Series Viewer] 1243-1440_FE-BUG-OPTIONS: Symbol swap resets the session and drops stale async writes; foreign-underlying input auto-swaps
- [Portfolio Dashboard] 219-1462_FE-BUG-PORTFOLIO: Signal-order workspace walks equity orders past page 1 — deep resting orders/stops visible to the ticket; duplicate-stop risk closed

### Added
- [Options Backtest] 1238-1431_FE-FEAT-BACKTEST: analysis-results data layer + results page — headline (symbol·template·count·start), Mark change/Exit mark/Entry+Exit Δ/IV columns, MAE % subtext, outcome chips, side-aware W/L, capital/ROC, back nav
- [Options Backtest] 1238-1431_FE-FEAT-BACKTEST: ?results= chart deep link — per-rule send plots the doc's contracts with pick-day + terminal markers, consume-once + stale-registry refusal
- [Options Backtest] 1238-1471_FE-FEAT-BACKTEST: selection-replay row actions — Contracts/Analyze/Results/rerun/delete per row, contract-list dialog, detail panel + ReplaySelection excised, collection-wide list/result streams with error revival
- [Options Backtest] 1238-1471_FE-FEAT-BACKTEST: ?results= narrowing — large result sets open the picker with pick days pre-checked, Send maps lines back to entries so markers survive; picker-send collision guarded
- [Option Contract Time-Series Viewer] 1243-1440_FE-BUG-OPTIONS: Data window gains cursor/pinned/off modes, contract-label row keys, and a top-edge cursor date tag
- [Savant Design System] 1024-1470_FE-IMPL-DESIGN-SYSTEM: Sidenav visual hierarchy — accent section headers + separators, muted routes with hover pills, accent active-route pills + aria-current, hover-open viewport-clamped Dev flyout

### Changed
- [Options Backtest] 1238-1431_BE-TEST-BACKTEST: all-OTM expired-fields verify probe — intrinsic↔ITM invariant census + nearest-the-money spot recompute (read-only, ADC)
- [Options Backtest] 1238-1431_DOCS-BACKTEST: #1431 impl/test docs + code review (PASS, 2 rounds) + UAT (Complete, #1463 — deploy-gated legs verified post-deploy)
- [Options Backtest] 1238-1471_DOCS-BACKTEST: #1471 code review (PASS, 2 rounds — aux-stream revival, results error path, picker collision) + UAT (Complete, #1478)
- [Option Contract Time-Series Viewer] 1243-1440_DOCS-OPTIONS: #1440 code review (PASS, 2 rounds + auto-swap addendum) + UAT (Complete, #1468)
- [Savant Design System] 1024-1470_FE-IMPL-DESIGN-SYSTEM: residual native controls → dse-check/dse-radio/dse-select compact (24px); DS toast + placeholder token restyle
- [Savant Design System] 1024-1470_DOCS-DESIGN-SYSTEM: #1470 code review (PASS, 2 rounds) + UAT (Complete, #1473) + changelog
- [Portfolio Dashboard] 219-1462_FE-REFACTOR-PORTFOLIO: parseBrokerOrder deduped onto normalizeToBrokerOrderSnapshot
- [Portfolio Dashboard] 219-1462_DOCS-PORTFOLIO: #1462 code review (PASS, 2 rounds) + UAT (Complete, #1477) + audit residual annotations
- [Trading Indicator Library] 261-1466_SHARED-REFACTOR-INDICATOR-LIB: AVWAP terminated lines pack into one null-separated history series per side — 26→14 fixed keys; break index clamped to lastBar; declared param maxima clamped; dead trigger/leg fields removed
- [Trading Indicator Library] 261-1466_DOCS-INDICATOR-LIB: #1466 code review (PASS, 2 rounds) + UAT (Complete, #1472) + changelog

## [2026-11-11]

### Added
- [Portfolio Dashboard] 219-1411_FE-IMPL-PORTFOLIO: instrument-grouped orders tables — collapsible EQUITY/OPTION ORDERS groups, option contract labels (chain/strike/C-P/expiry), declared opening-only scope note
- [Option Contract Time-Series Viewer] 1243-1423_FE-IMPL-OPTIONS: plotted-contract emphasis — contract-id-anchored series specs (reorder-safe hover), chip hover/pin state, focus gate, stranded hover/pin release on load failures

### Fixed
- [Portfolio Dashboard] 219-1411_FE-BUG-PORTFOLIO: order pagination walks (shared walkPages + round-batched store path) and option-order normalization — direction/leg side + leg executions; silent drops now warn

### Changed
- [Portfolio Dashboard] 219-1411_DOCS-PORTFOLIO: #1411 audit + code review (PASS, 3 passes) + UAT (Complete, #1461) + refreshed order wire captures + changelog
- [Trading Indicator Library] 261-1459_SHARED-IMPL-INDICATOR-LIB: anchored VWAP trigger-bar lines — surviving-pivot anchoring, pivot-indexed trigger pairing, gap-through dots on the bar open, per-set persist with unbounded null-separated fan; 18→26 fixed series
- [Trading Indicator Library] 261-1459_FE-IMPL-INDICATOR-LIB: AVWAP settings dialog + always-visible toolbar button — Line 1/2/General groups, Upper/Lower/Legs/Confirms/Persist toggles, weight radios, history window; inline param strip removed
- [Trading Indicator Library] 261-1459_DOCS-INDICATOR-LIB: #1459 code-review (PASS, 3 rounds) + UAT (Complete, #1467) + changelog
- [Option Contract Time-Series Viewer] 1243-1423_FE-IMPL-OPTIONS: option-chart shell — selector drawer left, chips column right, chart full-height; rejected-token notice relocated to chips column; <960px drawer overlay; onSymbolSwitched hook clears notice on every swap path
- [Option Contract Time-Series Viewer] 1243-1423_DOCS-OPTIONS: #1423 code-review (PASS, 3 rounds) + UAT (Complete, #1464) + changelog

## [2026-11-10]

### Fixed
- [Options Backtest] 1238-1401_BE-BUG-BACKTEST: pick-doc client distinguishes infra 404 from shard-gap 404 — shard-gap skip now requires partnerCode NOT_FOUND (bare Google-infra 404s propagate instead of masquerading as 'no year shard found'); worker permanence keyed on the code (coded → fail-fast, bare → Cloud Tasks retry); all-miss wrapper carries NOT_FOUND; options_replay_worker_permanent log marker

### Changed
- [Options Backtest] 1238-1401_BE-CHORE-BACKTEST: pick-doc-404-semantics-1401 live probe (3 legs vs real SA endpoint) + README/run-all registration
- [Options Backtest] 1238-1401_DOCS-BACKTEST: #1401 code-review (PASS, 2 rounds) + UAT (Complete, #1460) + changelog

## [2026-11-09]

### Added
- [Option Contract Time-Series Viewer] 1243-1392_FE-IMPL-OPTIONS: generator results-table multi-level column sort — clickable headers (Exp/Strike/T/First/Last), asc→desc→off cycle, priority indicators, contractId total-order tiebreak
- [Option Contract Time-Series Viewer] 1243-1392_DOCS-OPTIONS: #1392 code-review (PASS, 1 round) + UAT (Complete, #1451) + IMPL extraction section + changelog

### Changed
- [Option Contract Time-Series Viewer] 1243-1392_FE-IMPL-OPTIONS: extract option-chart page wiring — 1,108-line component → 362-line composition root + six page-scoped injectables via OPTION_CHART_PAGE_PROVIDERS; behavior-preserving, spec-pinned

### Fixed
- [Options Backtest] 1238-1444_BE-BUG-SAVANT-TRADER: five st-cloud-function callables now reject unauthenticated calls — request.auth?.uid guard as the first statement of each extracted (request, deps) core (public-invoker callables were accepting anonymous billed work); dashboard catches rethrow HttpsError, validation errors → invalid-argument, symbols input hardening
- [Options Backtest] 1238-1444_BE-CHORE-SAVANT-TRADER: st-auth-guard-1444 live auth-boundary probe (15 checks) + README/run-all registration
- [Options Backtest] 1238-1444_DOCS-SAVANT-TRADER: #1444 code-review (PASS, 2 rounds) + UAT (Complete, #1455) + changelog

## [2026-11-08]

### Added
- [Trading Indicator Library] 261-932_FE-IMPL-INDICATOR-LIB: TB local sandbox port — client-side Trigger Bands engine/ATR/dots producing the callable's IntervalData shape; TB local toggle computes bands+dots with no request on synthetic, monthly, and TWO_DAY bars

### Changed
- [Trading Indicator Library] 261-932_BE-IMPL-INDICATOR-LIB: Trigger Bands expansion-gated arming + breakout-only envelope dots — state arms only after band expansion since the last breakout; dots emit on breakout bars only, anchored to the band ∓ 1.5×ATR; Pine export gated + na-safe warm-up
- [Trading Indicator Library] 261-932_DOCS-INDICATOR-LIB: #932 code-review (PASS, rounds 5-6) + UAT (Complete, #939) + changelog

## [2026-11-07]

### Added
- [Option Contract Time-Series Viewer] 1243-1402_FE-IMPL-OPTIONS: picker UX batch — brush-bound Range button, week shading, DOW/cadence preset, chunk dates, mini-controls removal, header-bar picker button, full PickDocDay columns
- [Option Contract Time-Series Viewer] 1243-1402_DOCS-OPTIONS: #1402 code-review (PASS, 2 rounds) + UAT (Complete, #1445) + changelog
- [Portfolio Dashboard] 219-1413_FE-IMPL-PORTFOLIO: Peak Since Entry derivation — per-symbol paginated fills walk (round-batched, cursor-aware) + day-bar get_equity_historicals in the store's positionPeaks section; never gates first paint, peaks land after positions
- [Portfolio Dashboard] 219-1413_DOCS-PORTFOLIO: #1413 code-review (PASS, 2 rounds) + UAT (Complete, #1446) + changelog
- [Portfolio Dashboard] 219-1414_FE-IMPL-PORTFOLIO: positions-table stop surfacing — Stop/Dist + Peak/Retr% two-line columns, UNPROTECTED marker, type·qty·TIF·age tooltip; protectiveStopsBySymbol derivation + computeProtectedSymbols long-only fix
- [Portfolio Dashboard] 219-1414_DOCS-PORTFOLIO: #1414 code-review (PASS, 2 rounds) + UAT (Complete, #1450) + changelog
- [Portfolio Dashboard] 219-1415_FE-IMPL-PORTFOLIO: Update Stop dialog decision context — story-chain grid (Entry/Peak w/ DOW dates, Cur. Price, Cur. Stop, Proposed Stop), label|body metrics grid (retraced, below-now/below-peak/locks-in), 8%-below-peak Suggested anchor + conditional Use, auto-ratchet prefill never loosening, below-ratchet close warning; form fill CTA + bare pill buttons
- [Portfolio Dashboard] 219-1415_DOCS-PORTFOLIO: #1415 code-review (PASS, 2 rounds) + UAT (Complete, #1452) + changelog

### Changed
- [Misc Fixes] 300-1448_FE-IMPL-SAVANT-TRADER: header avatar — initials circle replaces the name/email label in the same right-cluster slot, ds-menu dropdown (Account → /portfolio, Logout), accent text+border, standalone Logout removed, even 10px spacing across the cluster
- [Misc Fixes] 300-1448_DOCS-SAVANT-TRADER: #1448 code-review (PASS, 1 round) + UAT (Complete, #1449) + changelog

### Fixed
- [Options Backtest] 1238-1437_BE-BUG-BACKTEST: optionsReplayStart/optionsReplayRetry/optionsAnalysisStart now reject unauthenticated calls — request.auth?.uid guard as the first statement of each testable core (public-invoker callables were accepting anonymous billed work)
- [Options Backtest] 1238-1437_BE-CHORE-BACKTEST: options-auth-guard-1437 live auth-boundary probe + README/run-all registration
- [Options Backtest] 1238-1437_DOCS-BACKTEST: #1437 code-review (PASS, 2 rounds) + UAT (Complete, #1447) + changelog

## [2026-11-06]

### Added
- [Paper Trading Infra] 553-1247_SHARED-BUG-PAPER-TRADING: `maxOpenPositions` optional concurrent-position bound on StrategyInstanceConfig — absent/0 = uncapped
- [Paper Trading Infra] 553-1247_BE-CHORE-PAPER-TRADING: live verify `paper-trading-engine-open-1247.ts` — 15 checks, scratch-scoped prod ACs 1-4 + run-all/README registration
- [Paper Trading Infra] 553-1247_DOCS-PAPER-TRADING: #1247 code-review (PASS, 3 rounds) + UAT (Complete, #1429) + changelog
- [Options Backtest] 1238-1430_SHARED-IMPL-BACKTEST: single-symbol run model — scalar symbol, runId-keyed list + result ids
- [Options Backtest] 1238-1430_BE-IMPL-BACKTEST: per-symbol run docs + atomic claimRetry + worker close-out (success→completed, terminal-skip)
- [Options Backtest] 1238-1430_BE-CHORE-BACKTEST: live single-symbol audit + verify scripts re-pinned to runId keying
- [Options Backtest] 1238-1430_FE-IMPL-BACKTEST: singular contractList store + one-row-per-run surfaces + cross-symbol replay select
- [Options Backtest] 1238-1430_DOCS-BACKTEST: #1430 code-review (PASS, 3 rounds) + UAT (Complete, #1435) + ADR-010 amendment
- [Options Backtest] 1238-1439_SHARED-IMPL-BACKTEST: `optionsReplayDelete` request/response contracts — deletion-count response shape
- [Options Backtest] 1238-1439_BE-IMPL-BACKTEST: `optionsReplayDelete` callable — auth-guarded idempotent batch cascade over run + 1:1 contract-list + analysis-result docs; QA driver script
- [Options Backtest] 1238-1439_FE-REFACTOR-BACKTEST: `ConfirmDialogComponent` canonicalized under `shared/ds` — two feature-local copies removed, 4 consumers migrated
- [Options Backtest] 1238-1439_FE-IMPL-BACKTEST: run-list delete action — named confirm dialog, `deletingRunIds` in-flight set, selection/detail clear, orphan-aware toasts
- [Options Backtest] 1238-1439_DOCS-BACKTEST: #1439 code-review (PASS, 2 rounds) + UAT (Complete, #1442) + changelog
- [Portfolio Allocation] 576-1433_DOCS-PORTFOLIO: #1433 code-review (PASS, 2 rounds) + UAT (Complete, #1436) + changelog
- [Portfolio Allocation] 576-1441_FE-BUG-PORTFOLIO: allocation chrome parity — shared primary-first account sort across both pickers + masked-by-default header stats with shared `pd-show-amounts` eye-toggle (divergence tooltip masked too)
- [Portfolio Allocation] 576-1441_DOCS-PORTFOLIO: #1441 code-review (PASS, 1 round) + UAT (Complete, #1443) + changelog
- [Option Contract Time-Series Viewer] 1243-1420_FE-IMPL-OPTIONS: timeline selection shading + chunk-toggle — ticks mirror selection, click toggles chunk + jumps cursor; empty default, mint cursor band, remove-chunk + gating
- [Portfolio Dashboard] 219-1409_FE-IMPL-PORTFOLIO: get_accounts session cache on RobinhoodMcpClient — single-flight promise, rejection-clear retry, invalidateAccounts() sign-out hook
- [Portfolio Dashboard] 219-1409_FE-IMPL-PORTFOLIO: auth-gated bootstrap warm in CoreComponent — one early get_accounts post-login; sign-out invalidates so a user switch can't inherit stale accounts
- [Portfolio Dashboard] 219-1409_FE-REFACTOR-PORTFOLIO: trading-config accounts delegated to the client cache — last direct executeTool('get_accounts') call site removed (~30 lines duplicated parsing)
- [Portfolio Dashboard] 219-1409_DOCS-PORTFOLIO: #1409 code-review (PASS, 2 rounds) + UAT (Complete, #1434) + changelog
- [Option Contract Time-Series Viewer] 1243-1420_DOCS-OPTIONS: #1420 code-review (PASS, 2 rounds) + UAT (Complete, #1438) + changelog

### Removed
- [Options Backtest] 1238-1430_CONFIG-BACKTEST: st-options-contract-lists (runId,symbol) composite index — single-symbol runs read by direct doc id

### Fixed
- [Paper Trading Infra] 553-1247_BE-BUG-PAPER-TRADING: open-pass ladder cadence — all-status cadence gate replaces `existing_position` serial skip; same-day idempotency; pre-order deterministic-ID check; cap warn+drop normalization; gates + ticket-staging extracted
- [Portfolio Allocation] 576-1433_FE-BUG-PORTFOLIO: allocation watch streams self-heal — retry({count,delay,resetOnSuccess}) bounded backoff (5s/15s/45s) re-subscribes dead listeners; per-stream error slots + selectedError keep MCP load errors unmaskable

## [2026-11-05]

### Changed
- [ST Firestore Reorg] 984-1158_SHARED-IMPL-DATA-PIPELINE: analysis helpers → st-paper-trading anchors — FE+BE cutover via single shared seam; rules legs incl. analysis-datasets/chunks delete (fixes prod deleteDataset$ PERMISSION_DENIED); covers BE twin #1160

### Added
- [ST Firestore Reorg] 984-1018_FE-IMPL-DATA-PIPELINE: canonical fill/error plumbing — filledAt round-trip, filled-gated last_transaction_at capture, fill-fabrication sweep + TERMINAL_STATES += 'expired'
- [ST Firestore Reorg] 984-1018_FE-IMPL-DATA-PIPELINE: ticket detail UX — Fill row w/ timestamp (main + stop-loss), cancel_pending/expired badges, error hints gated on available actions
- [ST Firestore Reorg] 984-1018_DOCS-DATA-PIPELINE: #1018 code-review (PASS, 2 rounds) + UAT (Complete, #1424)
- [ST Firestore Reorg] 984-1158_BE-CHORE-DATA-PIPELINE: analysis-anchor migration (applied: 4 datasets + 4 chunks + 3 slices verbatim) + parity relay + verify registration — --no-create straggler mode, updateTime direction guards
- [ST Firestore Reorg] 984-1158_DOCS-DATA-PIPELINE: #1158 code-review (PASS, 2 rounds) + UAT (Complete, #1343)
- [Options Backtest] 1238-1375_FE-IMPL-BACKTEST: rerun action on failed Selection Replay rows — optionsReplayRetry wiring, snapshot-gated in-flight flag, run-scoped disable semantics
- [Options Backtest] 1238-1375_DOCS-BACKTEST: #1375 code-review (PASS, 2 rounds) + UAT (Complete, #1398)
- [Option Contract Time-Series Viewer] 1243-1362_FE-IMPL-OPTIONS: contract-list picker dialog + page wiring — rows tab (toolbar ops, no-selection markers, repeat badges), lines preview + Copy; onSend stay-open send; loadConfirmOpen guard, pickerRef dedupe, closeAll on destroy
- [Option Contract Time-Series Viewer] 1243-1362_FE-IMPL-OPTIONS: session-store non-finite input guards + lastEmitted reset on doc apply
- [Option Contract Time-Series Viewer] 1243-1362_DOCS-OPTIONS: #1362 code-review (PASS, 2 rounds) + UAT (Complete, #1399) + changelog
- [Paper Trading Infra] 553-672_FE-IMPL-PAPER-TRADING: shared NONE_VARIANT_KEY for InstanceInput 'none' fallback — matches the form-side swap in ff3b3d49
- [Paper Trading Infra] 553-672_DOCS-PAPER-TRADING: #672 code-review (PASS, 3 rounds) + UAT (Complete, #1235) + IMPL/TEST as-built records
- [Options Backtest] 1238-1376_FE-IMPL-BACKTEST: OptionsAnalysisRunsService — optionsAnalysisStart callable + run-scoped st-options-analysis-results stream (fail-safe doc converter)
- [Options Backtest] 1238-1376_FE-IMPL-BACKTEST: replay store analysis state — success-only ready set, snapshot-gated analyzing flag, dual run streams, run-switch reset
- [Options Backtest] 1238-1376_FE-IMPL-BACKTEST: analysis-results route /options/strategy/backtest/analysis/:listDocId + shell page (real surface is #1377)
- [Options Backtest] 1238-1376_FE-IMPL-BACKTEST: Analyze / View Results card action — enabled iff list success, Analyzing… in flight, View Results on ready
- [Options Backtest] 1238-1376_DOCS-BACKTEST: #1376 code-review (PASS, 2 rounds) + UAT (Complete, #1406)
- [Option Contract Time-Series Viewer] 1243-1363_FE-IMPL-OPTIONS: contract-list session chunk emit protocol — sendSteppedChunk/sendChunkAt/sendAll over shared primitives; canStep* computeds; no silent cursor moves
- [Option Contract Time-Series Viewer] 1243-1363_FE-IMPL-OPTIONS: picker Chunks tab (◀▶ live-drive, click-jump timeline, add-chunk, size select) + page mini-controls strip
- [Option Contract Time-Series Viewer] 1243-1363_DOCS-OPTIONS: #1363 code-review (PASS, 3 rounds) + UAT (Complete, #1417) + changelog
- [On-demand Screenshot Capture] 746-801_FE-IMPL-SCREENSHOT: /dev/screenshot utilities — SPEC_PRESETS (quick-look + order-placed/order-filled/position-closed sims), per-path Copy + GCS-console result actions, lifecycle event select + refId wired into CaptureChartSpec; dev-page chrome — DS-class form sweep, actions row for Store-to-GCS, applied-preset persistence
- [On-demand Screenshot Capture] 746-801_DOCS-SCREENSHOT: #801 code-review (PASS, 2 rounds) + UAT (Complete, #1416) + changelog
- [Portfolio Dashboard] 219-1408_FE-IMPL-PORTFOLIO: per-account gated load + serial prefetch waterfall — selected-account-first paint, unified orders registry (join/dedupe/trailing reconcile), loadEpoch stale-mark guard, retryable transport failures; absorbs #1397 silent reconcile
- [Portfolio Dashboard] 219-1408_FE-IMPL-PORTFOLIO: dashboard wiring — initialLoad on init, ensure-loaded selectAccount, Orders/History tab on-demand kick, silent reconcile after mutations
- [Portfolio Dashboard] 219-1408_DOCS-PORTFOLIO: thread #1403 PRD/IMPL/TEST + #1408 code-review (PASS, 2 rounds) + UAT (Complete, #1418) + changelog
- [Options Backtest] 1238-1377_FE-IMPL-BACKTEST: list-scoped analysis-results stream (contractListDocId where) + extracted result-doc converter — invalid/absent status fails safe to 'failed'
- [Options Backtest] 1238-1377_FE-IMPL-BACKTEST: AnalysisResultsStore — page-scoped list stream, registry-ordered aggregates, orphan-gated event rows, stale flags, analyzedAt
- [Options Backtest] 1238-1377_FE-IMPL-BACKTEST: analysis results page — aggregate matrix (hit/avg days/avg premium/counts/worst MAE), distinct outcome rows, filter chips, stale chips, PT 'Analyzed' stamp
- [Options Backtest] 1238-1377_DOCS-BACKTEST: #1377 code-review (PASS, 2 rounds) + UAT (Complete, #1425) + changelog
- [Option Contract Time-Series Viewer] 1243-1419_FE-BUG-OPTIONS: picker selection is the single emit source — chunk nav cursor-only, Send plots+closes, confirm-cancel no longer drifts the textarea
- [Option Contract Time-Series Viewer] 1243-1419_DOCS-OPTIONS: #1419 code-review (PASS, 2 rounds) + UAT (Complete, #1426) + changelog

### Removed
- [Paper Trading Infra] 553-672_FE-IMPL-PAPER-TRADING: dead FE exit-variant registry reads — listExitVariants$/loadExitVariants/exitVariants (zero consumers post-#668 select)

## [2026-11-04]

### Added
- [Options Backtest] 1238-1373_FE-IMPL-BACKTEST: runRows + filteredRows — per-symbol replay rows, listOutcomes status surface, atomic selection, filter/sort store groundwork for #1374
- [Options Backtest] 1238-1373_FE-IMPL-BACKTEST: run list renders per-symbol rows + detail auto-expands selected symbol's contract list
- [Options Backtest] 1238-1373_DOCS-BACKTEST: #1373 code-review (PASS, 2 rounds) + UAT (Complete)
- [Options Backtest] 1238-1374_FE-IMPL-BACKTEST: options-replay-run-controls toolbar — status/template/symbol filters + sort wired to filteredRows; Clear filters pill; New Replay moved into the strip
- [Options Backtest] 1238-1374_DOCS-BACKTEST: #1374 code-review (PASS, 2 rounds) + UAT (Complete, #1394)
- [Option Contract Time-Series Viewer] 1243-1361_FE-IMPL-OPTIONS: contract-list session engine — ContractListService reads, page-scoped session store (selection/cursor/chunks/rs-optlist persist), emit + settings utils
- [Option Contract Time-Series Viewer] 1243-1361_FE-IMPL-OPTIONS: contract-list chooser + picker dialogs — recent-doc chooser (doc ids on rows, no refetch) + picker shell (provenance, counts, Send)
- [Option Contract Time-Series Viewer] 1243-1361_FE-IMPL-OPTIONS: ?list= deep-link + page wiring — consume/clear param, seq-guarded ordering, named errors visible with drawer shut, send→textarea→loadPlotted
- [Option Contract Time-Series Viewer] 1243-1361_DOCS-OPTIONS: #1361 thread docs — PRD/IMPL/TEST + code-review (PASS, 3 rounds) + UAT (Complete, #1393)
- [Portfolio Dashboard] 219-888_FE-IMPL-PORTFOLIO: place-failure classifiers — isRefIdConflictError + asUpdatePlaceFailure for the update-stop retry contract
- [Portfolio Dashboard] 219-888_FE-IMPL-PORTFOLIO: updatable-stop eligibility (excludes stop-limit incl. limit+stopPrice) + store updatableStops-by-symbol
- [Portfolio Dashboard] 219-888_FE-IMPL-PORTFOLIO: Update Stop action on protected updatable equity rows
- [Portfolio Dashboard] 219-888_FE-IMPL-PORTFOLIO: update-mode dialog + dashboard wiring specs (retry matrix, eligibility, candidate resolution)
- [Portfolio Dashboard] 219-888_DOCS-PORTFOLIO: #888 code-review (PASS, 3 passes) + UAT (Complete, #1316)

## [2026-11-03]

### Changed
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify foundation — global `.dse-*` primitive emission in styles.scss; new `shared/ds/` overlay transport: `DsDialogService`/`DsDialogRef`/`DS_DIALOG_DATA` + `DsToastService`/`DsToastComponent` on CDK overlay + focus trap
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify portfolio-dashboard — buttons→ds-btn, account-switcher→pill-group (change-guard fix), bulk/radio menus→ds-menu/dse-radio, 8 dialogs→DsDialogService, snackbar→DsToastService, form-fields→dse-field, specs updated
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify savant-trader/components — rh-select-menu/indicator-menu/slice-menu → in-component ds-menu panels; 7 dialogs → DsDialogService; form controls → dse-field/check/switch; datepickers → native `.dse-date` (ISO end-to-end, spread-builder trading-day allow-list enforced handler-side); tooltips → title=/dse-tip
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify savant-trader/pages — analysis pilot page fully converted (+ dark-mode token colors, scroll-region fix); option-chart/option-chain/flex-chart datepickers → `.dse-date`; spread-chart/scanner menus → ds-menu panels; pct-change dialogs → DsDialogService; store snackbars → DsToastService
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify savant-trader/backtest — new-run/report/contract-series dialogs → DsDialogService; run controls/list/summary buttons→ds-btn, tooltips→title=; backtest-run.store snackbar→DsToastService
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify savant-trader infra — 8 stores/facades + 2 services snackbar→DsToastService; swing-settings dialog→DsDialogRef; swing-analysis-page MatDialog→DsDialogService
- [Savant Design System] 1024-1163_FE-IMPL-DESIGN-SYSTEM: (checkpoint) de-materify shell + remaining features — sidenav fly-outs → in-component ds-menu; header/dashboard-v2/v3/dash buttons+toggles; positions-view, rs-chart-view, trade-journal, topic-viewer, decision-board, signal-list, symbols-manager, select-stock, shared components; ds-gallery + specs updated

## [2026-11-06]

### Removed
- [Scanner Chart View] 1232-1260_FE-IMPL-CHART-REVIEW: chart-review page retired — `signals/charts` redirects to `trading/chart-view`; `AppRoutes.CHART_REVIEW`/`PAGE_INFO`/`ViewportMode` removed; chart-review page, review-header, new-symbols-dialog + sole-consumer services deleted; TriageStore viewport state dropped

### Changed
- [Scanner Chart View] 1232-1260_FE-CHORE-CHART-REVIEW: stale chart-review reference sweep — comments, ds-gallery `seenIn` provenance, `goToReview`→`goToChartView` dead-chain rename
- [Scanner Chart View] 1232-1260_FE-CHORE-CHART-REVIEW: design-system verify relays updated for retired components (1114: 33/33, 1171: 104/104 — was ENOENT crash in run-all)

### Added
- [Scanner Chart View] 1232-1260_DOCS-CHART-REVIEW: #1260 CODE-REVIEW (PASS) + #1342 UAT (Complete; 9/9) + IMPL-FE as-built

## [2026-11-03]

### Added
- [Option Contract Time-Series Viewer] 1243-1339_FE-IMPL-OPTIONS: Option group generator drawer component — query form (strike/expiry/C-P-BOTH), preview table + state surfaces, refine without refetch, open-date link toggle, send → `date,id` pair lines; `studyRange` seam declared (#1340 emits)
- [Option Contract Time-Series Viewer] 1243-1339_FE-IMPL-OPTIONS: Generator drawer page wiring — right `mat-sidenav` + `tune` toggle, per-symbol `rs-optgen:{SYMBOL}` swap, send → textarea → `loadPlotted` replace; `onStudyRange` → alive-range bound
- [Option Contract Time-Series Viewer] 1243-1339_DOCS-OPTIONS: #1349 UAT (PASS; 17/17 — spec seam 73 tests + manual round-trip against deployed callable) + code review + #1336 post-deploy smoke
- [Savant Design System] 1024-1348_FE-IMPL-DESIGN-SYSTEM: dev/ds-elements live element zoo & de-materify testbed — 49 specimens / 54 archetypes / 10 families, NOW|DS TODAY|TARGET panes, ARIA contracts, theme + accent demos
- [Savant Design System] 1024-1348_FE-IMPL-DESIGN-SYSTEM: ds-btn card in DS gallery (10 cards) + shared ds-accents util incl. --ds-accent-text derivation
- [Savant Design System] 1024-1348_SHARED-CHORE-DESIGN-SYSTEM: vendored savant-ds element-mixin library sync (_forms + _layout partials, 12 state tokens; byte-identical to canonical)
- [Options Backtest] 1238-1372_BE-REFACTOR-BACKTEST: forEachWithConcurrency promoted to common/async-utils — worker pool dedup, no backward dep
- [Options Backtest] 1238-1372_BE-IMPL-BACKTEST: optionsReplayAnalysis analyzer worker — status re-check, batch-fetch, per-exit eval, batch writes, aggregates
- [Options Backtest] 1238-1372_DOCS-BACKTEST: #1372 code-review (PASS) + UAT (Complete) + IMPL-BE as-built + contract-comment ratification
- [Option Contract Time-Series Viewer] 1243-1340_FE-IMPL-OPTIONS: Study-range brush overlay — armed capture layer + live-snap drag rect (px→category→date), corpusDates/axis-label edge snapping, `(studyRange)` emit, active-bound band, zero axis mutation
- [Option Contract Time-Series Viewer] 1243-1340_FE-IMPL-OPTIONS: Option-chart page wiring — Select range toggle + `brushArmed`/`brushCorpus`/`activeStudyRange` bindings → generator alive-range bound
- [Option Contract Time-Series Viewer] 1243-1340_DOCS-OPTIONS: #1387 UAT (PASS; 12/12 user-verified) + code review (PASS, 2 rounds)

### Fixed
- [Option Contract Time-Series Viewer] 1243-1340_FE-UIFIX-OPTIONS: generator alive-range × icon-button touch-target alignment — M3 state-layer/icon-size tokens replace the width+line-height hack

### Changed
- [Savant Design System] 1024-1348_CONFIG-CONFIG-DESIGN-SYSTEM: anyComponentStyle budget 40/50kB for DS showcase pages
- [Savant Design System] 1024-1348_BE-CHORE-DESIGN-SYSTEM: DS verify relays extended (1204: 53/53, 1211: 22/22 incl. zoo restates, 1112 ds-btn)
- [Savant Design System] 1024-1348_DOCS-DOCS-DESIGN-SYSTEM: #1348 code-review (PASS, 2 rounds) + #1385 UAT (Complete; user visual PASS) + inventory mixin list + changelog

## [2026-11-02]

### Added
- [Savant Design System] 1024-1347_FE-IMPL-DESIGN-SYSTEM: Element archetype inventory scanner + sites artifact
- [Savant Design System] 1024-1347_DOCS-DOCS-DESIGN-SYSTEM: De-materify disposition matrix + phase order
- [Savant Design System] 1024-1347_DOCS-DOCS-DESIGN-SYSTEM: #1347 code review + UAT + changelog
- [Options Backtest] 1238-1367_SHARED-IMPL-BACKTEST: Exit-strategy registry (6 provisional seeds) + analysis result contracts — discriminated unions on `kind`/`outcome`, `{list}_{exit}` result docs
- [Options Backtest] 1238-1367_CONFIG-CONFIG-BACKTEST: `@options-analysis/*` path aliases (tsconfig ×2 + jest moduleNameMapper)
- [Options Backtest] 1238-1367_SHARED-IMPL-BACKTEST: #1367 verify script + run-all registration (18 checks, no credentials)
- [Options Backtest] 1238-1367_DOCS-BACKTEST: #1367 code-review (PASS) + UAT (Complete) + blueprint doc as-built updates
- [Options Backtest] 1238-1357_DOCS-BACKTEST: Thread #1266 PRD + FE IMPL/TEST + BE TEST plan docs
- [Options Backtest] 1238-1368_SHARED-IMPL-BACKTEST: `st-options-analysis-results` root + `{list}_{exit}` doc-key builder
- [Options Backtest] 1238-1368_CONFIG-IMPL-BACKTEST: analysis-results rules (authed-read/deny-write) + composite indexes; rules-test anchored regexes + one-block uniqueness guard
- [Options Backtest] 1238-1368_SHARED-IMPL-BACKTEST: #1368 verify script + registration; 1367 script routed through canonical builder
- [Options Backtest] 1238-1368_DOCS-BACKTEST: #1368 code-review (PASS, 2 rounds) + UAT (Complete) + IMPL-BE merge-write note
- [Option Contract Time-Series Viewer] 1243-1360_SHARED-IMPL-OPTIONS: `PlottedEntry.markerDates` — every pick day a contract was selected on (one dot per pick); `openDate` = earliest
- [Option Contract Time-Series Viewer] 1243-1360_FE-IMPL-OPTIONS: marker fold + decoupled underlying window — parser unions `markerDates`, context-clamped bar fetches via `underlyingBarsRange`, `plotted-window.utils` canonical helpers, `underlying-bars-feature` extraction; focus claims on intent / releases on error (#1382)
- [Option Contract Time-Series Viewer] 1243-1360_FE-IMPL-OPTIONS: multi-vertex strike-span markers — one series per contract, dot per pick day, span earliest pick → expiration
- [Option Contract Time-Series Viewer] 1243-1360_FE-IMPL-OPTIONS: focused-view wiring — chip strip mirrors displayed series, foreign-focus chip synthesis, immediate swap on load intent (#1382)
- [Option Contract Time-Series Viewer] 1243-1360_DOCS-OPTIONS: #1360 code review (PASS, 2 gate rounds) + #1379 UAT (Complete; S0–S10 + negatives) + #1382 QA bugfix notes
- [Options Backtest] 1238-1371_BE-IMPL-BACKTEST: pure per-kind exit evaluators — independent scans, internal expiry clip, EPS boundary tolerance
- [Options Backtest] 1238-1371_DOCS-BACKTEST: #1371 code-review (PASS, 2 rounds) + UAT (Complete) + IMPL/TEST annotations
- [Options Backtest] 1238-1369_BE-IMPL-BACKTEST: optionsReplayRetry callable — transactional failed-outcome claim, partial-enqueue restore, whole-map writes
- [Options Backtest] 1238-1369_BE-BUG-BACKTEST: whole-map listOutcomes write in worker close-out (dotted-symbol safe)
- [Options Backtest] 1238-1369_DOCS-BACKTEST: #1369 code-review (PASS, 2 rounds) + UAT (Complete)
- [Options Backtest] 1238-1370_BE-IMPL-BACKTEST: optionsAnalysisStart callable — success-gated analysis enqueue on dedicated queue
- [Options Backtest] 1238-1370_BE-BUG-BACKTEST: retry resetListDoc transactional guard + failRun no-restore no-write + shouldResetForRetry
- [Options Backtest] 1238-1370_DOCS-BACKTEST: #1370 code-review (PASS, 2 rounds) + UAT (Complete) + IMPL-BE worker status-recheck

## [2026-11-01]

### Fixed
- [Options Backtest] 1238-1240_BE-FIX-BACKTEST: pick-doc client aligned to SA's `partnerOptionsDeltaPicksV1` contract — `delta` param, `{ok:true}` envelope with strict malformed-200 rejection, `OPTIONS_NOT_ENABLED` propagation, shard-skip logging, strict window validation

### Added
- [Options Backtest] 1238-1351_FE-IMPL-BACKTEST: New Replay Y/M/D start-date selects — impossible dates unconstructable, 2026 coverage floor, 200px symbols field, default 2026-01-01
- [Options Backtest] 1238-1351_DOCS-BACKTEST: #1351 CODE-REVIEW (PASS, 2 passes) + #1355 UAT (Complete) + IMPL-FE as-built

## [2026-10-31]

### Added
- [Option Contract Time-Series Viewer] 1243-1336_SHARED-DOCS-OPTIONS: `ContractAvailabilityResponse.truncated` comment corrected for SA read-ceiling semantics (dual-source: 2000-cap OR 25k scanned-doc ceiling, per SA discovery doc)
- [Option Contract Time-Series Viewer] 1243-1336_BE-IMPL-OPTIONS: `queryContractAvailability` callable + `callPartnerContractAvailabilityV1` proxy route — OIDC + Bearer to SA's `partnerContractAvailabilityV1` (base-host `aud`; function-URL `aud` 403s), verbatim param pass-through incl. `expirations[]` comma-join, pre-upstream BAD_REQUEST validation, unreshaped response, `OPTIONS_NOT_ENABLED` → `failed-precondition`
- [Option Contract Time-Series Viewer] 1243-1336_BE-IMPL-OPTIONS: 15 route-level specs (mocked OIDC/`globalThis.fetch` seam) + 16-check live-SA verify script + run-all/README registration
- [Option Contract Time-Series Viewer] 1243-1336_DOCS-OPTIONS: #1336 CODE-REVIEW (PASS, 0 majors; 6 nits fixed in-gate) + #1350 UAT (Complete; 16/16 live route + 8/8 callable-seam) + IMPL/TEST as-built updates

## [2026-10-29]

### Added
- [Options Backtest] 1238-1284_FE-IMPL-BACKTEST: `optionsReplayStart` callable wiring — `OptionsReplayRunsService.startReplay` (httpsCallable + runInInjectionContext) + `OptionsReplayStore.startReplay` (success selects the new runId → detail panel streams list docs; failure snack-bars, selection untouched)
- [Options Backtest] 1238-1284_FE-IMPL-BACKTEST: `options-replay-new-run-dialog` — ReactiveForms template picker bound to `REPLAY_TEMPLATES` (name + description per option, `mat-select-trigger` name-only), free-text symbols (deviation: `trackedSymbols` would over-constrain), `marketDateValidator` for impossible dates; 7 specs
- [Options Backtest] 1238-1284_FE-IMPL-BACKTEST: "New Replay" button entry point in the replay section header — sim dialog/controls untouched
- [Options Backtest] 1238-1284_DOCS-BACKTEST: #1284 CODE-REVIEW (PASS, 0 findings; pass-2 mat-select-trigger fix) + #1324 UAT (Complete; 16/16) + IMPL-FE §2 as-built
- [Options Backtest] 1238-1285_FE-IMPL-BACKTEST: `options-replay-contract-list-table` — pure presentational over `ContractListRow[]`, entryDate-sorted, all pick columns + merged bid/ask, `no-selection` marker rows in place with reason labels, `↻ repeat` badge on `repeatsPrevious` rows, `pickDocMeta` coverage header; 8 specs
- [Options Backtest] 1238-1285_FE-IMPL-BACKTEST: `options-replay-contract-series-dialog` — lazy `getHistoricalOptionsContract$(symbol, contractId)` fetch (exact contract, no client persistence), loading → inline-SVG mark polyline / single-obs dot / empty / error naming the contractId; 6 specs
- [Options Backtest] 1238-1285_FE-IMPL-BACKTEST: Run-detail integration — collapsed-by-default row-count toggle per symbol card, inspect → series dialog `{symbol, contractId, entryDate}`; `MatDialogModule` omitted from host imports (element-injector shadowing); 2 specs
- [Options Backtest] 1238-1285_DOCS-BACKTEST: #1285 CODE-REVIEW (PASS, 2 passes, 0 unresolved) + #1327 UAT (Complete; 19/19) + IMPL-FE §4 as-built
- [Scanner Chart View] 1232-1259_FE-IMPL-CHART-REVIEW: `RobinhoodMcpClient.getEquityHistoricals` — `get_equity_historicals` ToolSpec (bounds regular, split-adjusted, `end_time?`), wire payload passes verbatim; 5 specs
- [Scanner Chart View] 1232-1259_FE-IMPL-CHART-REVIEW: `RhChartService` — day/week/month forkJoin over ~10y → exact `ChartService.loadBars$` shape with `version:''` (indicators cleanly skipped); `equityWireBarToOhlc` keeps interpolated bars; 6 specs
- [Scanner Chart View] 1232-1259_FE-IMPL-CHART-REVIEW: `ChartStore.loadCharts` tracked/untracked fork — `untracked()` point-in-time read on `trackedStatus` (late-resolving universe can't re-fire mid-flight), symbol normalization, `version==''` → RH fallback for empty tracked symbol-data, empty-universe pre-fork behavior for QuickCharts/galleries; 6+ fork specs
- [Scanner Chart View] 1232-1259_DOCS-CHART-REVIEW: #1259 CODE-REVIEW (PASS, 2 passes, 0 unresolved) + #1330 UAT (Complete; 19/19) + IMPL-FE as-built
- [Option Contract Time-Series Viewer] 1243-1337_SHARED-IMPL-OPTIONS: `partnerContractAvailabilityV1` wire types — `ContractAvailabilityRequest` (explicit-expirations override, strikeStep, firstObserved bounds), `ContractAvailabilityEntry` (firstObserved/lastObserved + latest snapshot), `ContractAvailabilityResponse` (count/truncated/corpusDates)
- [Option Contract Time-Series Viewer] 1243-1337_FE-IMPL-OPTIONS: OCC generator utils — `toAvailabilityQuery` (explicit list > range, BOTH/strikeStep:0 omitted, symbol normalize), `refineContracts` (all axes AND + alive-across-range), `toPairLines` (deterministic `date,id`/bare emission); `rs-optgen:{SYMBOL}` versioned per-symbol settings blob (sanitized load, openDate unpersistable, wrapped storage); 31 specs
- [Option Contract Time-Series Viewer] 1243-1329_DOCS-OPTIONS: OCC string generator thread planning — PRD + FE/BE IMPL + FE/BE TEST docs
- [Option Contract Time-Series Viewer] 1243-1337_DOCS-OPTIONS: #1337 CODE-REVIEW (PASS, 2 passes, review majors fixed in-gate) + #1341 UAT (Complete; 10/10) + changelog
- [Option Contract Time-Series Viewer] 1243-1338_FE-IMPL-OPTIONS: `ContractAvailabilityService` — `queryContractAvailability` callable seam mirroring the catalog consumer (symbol normalize, empty → throwError); `CallableName.QUERY_CONTRACT_AVAILABILITY` (callable export lands with #1336)
- [Option Contract Time-Series Viewer] 1243-1338_FE-IMPL-OPTIONS: `OptionGroupGeneratorStore` — page-scoped signal store owning query→fetch→refine→emit→persist; `filtered` computed, runSeq+symbol stale guards (symbol-switch/clear-mid-fetch/overlapping runs), `hasRun` marker, openDate toggle-link incl. persisted restore, `applyRange` trimmed-copy bound validation; 20 specs
- [Option Contract Time-Series Viewer] 1243-1338_DOCS-OPTIONS: #1338 CODE-REVIEW (PASS, majors fixed in-gate) + #1344 UAT (Complete; 10/10) + IMPL-FE §FE-2 as-built filename + changelog

### Removed
- [ST Firestore Reorg] 984-1019_BE-CHORE-DATA-PIPELINE: `savant-trader/data/symbols` archived (33,282 docs → `functions/scripts/output/legacy-archive-1013/savant-trader-symbols.json`) + deleted — last legacy root under `savant-trader/data` retired; dead `symbols`/`run-ids`/`signal-history` index entries dropped; legacy-reading relays (1000/1001/1019/1159) unregistered + marked retired

## [2026-10-28]

### Added
- [RH Scanner] 1098-1304_SHARED-IMPL-SAVANT-TRADER: `get_equity_historicals` wire contract in `@robinhood-mcp/contracts` — `symbols[]`+`start_time` request, `data.results[] → bars[]` response, 18-value `EquityHistoricalInterval` union, honest required/optional fielding vs all 11 captures, `guide?`/`interpolated?` conditional fields
- [RH Scanner] 1098-1304_SHARED-IMPL-SAVANT-TRADER: Contract verification — offline capture-parity script (bidirectional `Record<keyof>` key diffs, run-all registered) + live executor probe (unregistered per #682 convention) + task guide + index row
- [RH Scanner] 1098-1304_DOCS-SAVANT-TRADER: #1304 CODE-REVIEW (PASS after remediation, 3 axes, 2 passes) + #1314 UAT (Complete, S1–S4) + thread planning docs (PRD/IMPL/TEST, ADR-011) + Untracked Symbol term
- [Option Contract Time-Series Viewer] 1243-1321_FE-UIFIX-OPTIONS: Post-ship polish — Underlying toggle + pad buttons restored in plotted mode, ResizeObserver→refresh for stale-width overflow, `padDateLabels` makes +20d/+50d extend the axis, `loadPlotted` replace semantics (edited list is authoritative), legend removed for an underlying chip + larger swatches
- [Option Contract Time-Series Viewer] 1243-1265_FE-IMPL-OPTIONS: Connected chip↔series hover — `seriesHovered` output maps Syncfusion mark/marker/legend element ids to the contract id (mark-ordinal + series-index keyed, label-collision safe), page wires it to `hoveredContractId` so chart hover lights the chip; deduped emits, stale-hover reset, no refetch
- [Option Contract Time-Series Viewer] 1243-1265_DOCS-OPTIONS: #1265 CODE-REVIEW (PASS, 3 axes, mapping fixes remediated) + #1315 UAT (Complete; H1–H8) + Topic as-built
- [Option Contract Time-Series Viewer] 1243-1264_FE-IMPL-OPTIONS: Multi-pair paste input (bare OCC IDs + `YYYY-MM-DD,<id>` pairs), rejection surfacing with reasons, >50 confirm dialog + `Loaded X/Y` progress, plotted-set chips (swatch/label/open-date/remove), crosshair un-pinned + right-edge underlying-price label, chip-hover series highlight, panel collapse inside header
- [Option Contract Time-Series Viewer] 1243-1264_DOCS-OPTIONS: #1264 CODE-REVIEW (PASS, 2 passes) + #1292 UAT (Complete, S1–S10 all PASS)
- [Savant Design System] 1024-1213_FE-IMPL-DESIGN-SYSTEM: 10 `--theme-*` compat aliases re-pointed onto `--ds-*` (6 previously-undefined names — heatmaps/dashboard-v3/rs-chart-view silent drops fixed), 3 missing `--mat-sys` bridge keys per theme (background/surface-variant/warning)
- [Savant Design System] 1024-1213_DOCS-DESIGN-SYSTEM: #1213 CODE-REVIEW (PASS, 2 rounds) + #1298 UAT (automated green; S1–S9 visual deferred to phase-level pass)
- [Savant Design System] 1024-1214_DOCS-DESIGN-SYSTEM: #1214 CODE-REVIEW (PASS, 3 axes) + #1311 UAT (automated green; D1–D14 visual deferred to phase-level pass)
- [Savant Design System] 1024-1215_DOCS-DESIGN-SYSTEM: #1215 CODE-REVIEW (PASS, 3 axes + convergence round; 2 majors remediated) + #1317 UAT (automated green; D1–D6 visual deferred to phase-level pass)
- [Savant Design System] 1024-1216_DOCS-DESIGN-SYSTEM: #1216 CODE-REVIEW (PASS, 3 axes; 4 minors remediated) + #1323 UAT (automated green; D1–D3 visual deferred to phase-level pass)
- [Savant Design System] 1024-1217_DOCS-DESIGN-SYSTEM: #1217 CODE-REVIEW (PASS, 3 axes; all minors resolved in-implementation) + #1328 UAT (automated green; D1–D5 visual deferred to phase-level pass)
- [ST Firestore Reorg] 984-1013_BE-IMPL-DATA-PIPELINE: Archive+delete op (atomic writes, validated delete gate, resumable), positional parity relay, raw-quotes backfill, 48-test legacy-roots pin spec
- [ST Firestore Reorg] 984-1013_DOCS-DATA-PIPELINE: IMPL/TEST as-built sync, st-cloud-function README update, #1013 CODE-REVIEW (PASS, 1 round) + #1237 UAT (Complete, 8/8)
- [ST Firestore Reorg] 984-1159_BE-IMPL-DATA-PIPELINE: st-runs-symbols-cutover-1159 pin spec — ingest jobs/run-ids split, writer dual refs, service path contracts, TTL membership
- [ST Firestore Reorg] 984-1159_BE-IMPL-DATA-PIPELINE: verbatim migrator (updateTime direction guard for post-deploy straggler re-runs) + parity relay with empty-legacy floors — 245 runs, 24,076 jobs, 926 symbols applied, 9/9 green
- [ST Firestore Reorg] 984-1159_DOCS-DATA-PIPELINE: #1159 CODE-REVIEW (PASS, 1 round remediated) + #1310 UAT (Complete; relay caught overnight PDR drift → straggler re-sync) + as-built entries
- [Options Backtest] 1238-1281_BE-IMPL-BACKTEST: `optionsReplayStart` callable — validate → pending run doc → running-before-fanout → per-symbol task enqueue; ReplayStartDeps seam, boundary-coerced invalid-argument, fail-fast enqueue semantics
- [Options Backtest] 1238-1281_BE-IMPL-BACKTEST: 8 deps-seamed unit tests (validation, fanout shape, effect ordering, failure path) — test:options-replay now globs the suite dir, 17/17
- [Options Backtest] 1238-1281_DOCS-BACKTEST: #1281 CODE-REVIEW (PASS, 2 convergence fixes) + #1312 UAT (Complete; 8/8) + IMPL-BE §1/§5 as-built
- [Options Backtest] 1238-1280_BE-IMPL-BACKTEST: `optionsReplayPermutation` worker + pure `mapPickDocToRows` — per-symbol pick-doc → contract-list rows with convergent `listOutcomes` close-out, 404/unknown-template permanent vs transient retry split, `resolveRunCloseOut` counter math; 21 new tests, 38/38 suite
- [Options Backtest] 1238-1280_DOCS-BACKTEST: #1280 CODE-REVIEW (PASS, 3 convergence fixes) + #1318 UAT (Complete; 16/16) + IMPL-BE §2/§4 as-built
- [Options Backtest] 1238-1283_FE-IMPL-BACKTEST: Selection Replay FE surface — `OptionsReplayRunsService` + dedicated `OptionsReplayStore`, runs list (template name from `REPLAY_TEMPLATES`, progress bar, failed badge), run-detail shell with per-symbol status cards, additive dashboard section (sim untouched); 22 specs, 21/21 green
- [Options Backtest] 1238-1283_DOCS-BACKTEST: #1283 CODE-REVIEW (PASS) + #1320 UAT (Complete; 15/15) + FE blueprint docs first commit + IMPL-FE as-built
- [Scanner Chart View] 1232-1258_FE-IMPL-CHART-REVIEW: LatestRunStore + ScannerService.listLatestRuns — latest-run cache into Map<recipeId, ScanLatestRun>, drift-skip + doc-id guard, catalog-joined scanOptions with ranAt + truncation cap
- [Scanner Chart View] 1232-1258_FE-IMPL-CHART-REVIEW: scan:{recipeId} viewport source + New-only filter — cached rows→tickers (deduped), default-on tracked filter, lazy tracked-universe load, list sources unaffected
- [Scanner Chart View] 1232-1258_FE-IMPL-CHART-REVIEW: Scan dropdown + New-only pill — '—' clear sentinel, ghost-scan escape, single active source slot, DS pill-toggle affordance
- [Scanner Chart View] 1232-1258_FE-IMPL-CHART-REVIEW: Page wiring — loadLatestRuns on init, prevViewport escape guard (dropped-index neighbor advance), untracked rows get NEW chip
- [Scanner Chart View] 1232-1313_FE-CHORE-CHART-REVIEW: Scan-row metadata helpers — `wireRowToScanRow` extracted (reused by `parseScanRows`), `scanPaneMeta` maps wire rows → `{name, detail}` (raw-ticker keys, first-wins dedupe, `sort.column` via `displayCell`/`columnLookup`), `ScanRowMeta` shared type
- [Scanner Chart View] 1232-1313_FE-CHORE-CHART-REVIEW: Signal-list `rowMeta` input — `SignalListRow` common row type (fixes strictTemplates union access), company name on muted line 2, right-aligned `{col}: {val}` detail on line 1, `.row-name` merged into `.signal-line-2` styles
- [Scanner Chart View] 1232-1313_FE-CHORE-CHART-REVIEW: Pane meta wiring — `paneScanMeta`/`paneRowMeta` computed split (scan formatting isolated from selection churn), precedence wire `Name` → `profilesBySymbol` → ticker-only, `loadProfiles` on init (session-cached bulk read, no per-row storm), `[rowMeta]` binding; list-source rows get names too
- [Scanner Chart View] 1232-1313_DOCS-CHART-REVIEW: #1313 CODE-REVIEW (PASS, 2 rounds — profilesBySymbol duplication + strictTemplates union break remediated) + #1322 UAT (Complete, S1–S6) + IMPL-FE §C1

### Fixed
- [Scanner Chart View] 1232-1258_FE-IMPL-CHART-REVIEW: Select-menu panel widened (280px → min(480px, 90vw)) — long scan labels no longer clipped; all rh-select-menu surfaces benefit

### Changed
- [Savant Design System] 1024-1213_FE-IMPL-DESIGN-SYSTEM: Literal sweep — global/styles layer: `border1`/`rsButtonOne`/`customScrollbar` tokenized, `--mat-sys` blocks tagged exceptions + completed to 34 keys, never-defined vars fixed (paper-trade `.mono`, 5 MUI-style vars on sync-chart-view); inventory script `accent` whitelist
- [Savant Design System] 1024-1214_FE-IMPL-DESIGN-SYSTEM: Literal sweep — option-chain + pct-change surfaces (grid/cells/dialogs → `var(--ds-*)`, dead mat-sys fallbacks dropped, swing-fixtures exception)
- [Savant Design System] 1024-1214_FE-IMPL-DESIGN-SYSTEM: Literal sweep — order ticket, queue + trading surfaces (status chips → container pairs, direction → up/down, entity FPs noted, purple/ACR categorical hues tagged)
- [Savant Design System] 1024-1214_FE-IMPL-DESIGN-SYSTEM: Literal sweep — analysis, gallery + signal views (status pills → tokens, histogram chart literals tagged)
- [Savant Design System] 1024-1214_FE-IMPL-DESIGN-SYSTEM: Literal sweep — swing-analysis + strategy builder surfaces (dialogs, error banner, form validation → tokens)
- [Savant Design System] 1024-1214_FE-IMPL-DESIGN-SYSTEM: Literal sweep — chart-config exception tags + inventory (canvas-rendered literals tagged; ST literal sites 366→114)
- [Savant Design System] 1024-1215_FE-IMPL-DESIGN-SYSTEM: Literal sweep — positions-view surfaces (direction container pairs, deprecated --ds-surface-variant purge, invisible status-badge + dead-hover fixes)
- [Savant Design System] 1024-1215_FE-IMPL-DESIGN-SYSTEM: Literal sweep — portfolio-gallery surfaces (white-alpha header literals → border tokens + color-mix, mat-sys tier badges kept, .short → --ds-down)
- [Savant Design System] 1024-1215_FE-IMPL-DESIGN-SYSTEM: Literal sweep — account-summary + stop-loss tokens (dark-invisible rgba label → --ds-on-surface-variant; stop-loss file ships user's #888 update-mode CSS with it)
- [Savant Design System] 1024-1215_FE-CHORE-DESIGN-SYSTEM: ui-color-sites inventory regen — pd/positions literal sites → 2 issue-ref false positives
- [Savant Design System] 1024-1216_FE-IMPL-DESIGN-SYSTEM: Literal sweep — interval-toggle → `var(--ds-*)` (active hue indigo→cyan accent) + 9 dead `var(--fc-*,literal)` fallbacks dropped in flex-chart/overlay
- [Savant Design System] 1024-1216_FE-IMPL-DESIGN-SYSTEM: Literal sweep — shared chart-config exception tags (6 indicators, rs.constants palette/crosshair, rs-chart Syncfusion scrollbar) + st-zone fallback → canonical ST_ZONE_FALLBACK_COLOR
- [Savant Design System] 1024-1216_SHARED-IMPL-DESIGN-SYSTEM: Literal sweep — exception tags on repo-root chart contracts (indicator-visuals canonical hues, flex-chart-theme CHART_PALETTES — #1164 domain)
- [Savant Design System] 1024-1216_FE-CHORE-DESIGN-SYSTEM: ui-color-sites inventory regen — shared literal sites → 28 tagged + 4 entity FPs
- [Savant Design System] 1024-1217_FE-IMPL-DESIGN-SYSTEM: Literal sweep — core surfaces (header/login/signup/sidenav/core + signup inline debug styles → `var(--ds-*)`)
- [Savant Design System] 1024-1217_FE-IMPL-DESIGN-SYSTEM: Literal sweep — dashboards v1–v3 + heatmap grids (#000/black matrix hairlines → `border-strong` — visible delta; interval buttons → accent cyan)
- [Savant Design System] 1024-1217_FE-IMPL-DESIGN-SYSTEM: Literal sweep — feature surfaces (decision-board/tj chips → direction+status container pairs, heatmap-view, rs-table, rs-chart-view, symbol-input, sync-chart, trade-journal)
- [Savant Design System] 1024-1217_FE-IMPL-DESIGN-SYSTEM: Literal sweep — heatmap-chart + topic-viewer + ds-gallery (Syncfusion series + stage palettes + definition mirrors tagged)
- [Savant Design System] 1024-1217_FE-IMPL-DESIGN-SYSTEM: Literal sweep — data/chart contract tags (features/data rsColor fields, store placeholders, heatmap ramps, color-utils, base palettes)
- [Savant Design System] 1024-1217_FE-IMPL-DESIGN-SYSTEM: Literal sweep — savant-trader residuals (~72 dead mat-sys fallbacks, rgba shadows → shadow tokens/color-mix, whites → on-accent)
- [Savant Design System] 1024-1217_FE-CHORE-DESIGN-SYSTEM: ui-color-sites inventory regen — 2042 sites; swept scope resolves to tagged exceptions + documented FPs
- [ST Firestore Reorg] 984-1013_BE-IMPL-DATA-PIPELINE: Canonical-only data paths — order-intents/instances/symbol-lists fallbacks + dual-writes removed; dead constants swept
- [ST Firestore Reorg] 984-1013_CONFIG-CONFIG-DATA-PIPELINE: Retired legacy rules ACLs (incl. portfolio/{anchor}) + 22 dead index entries
- [ST Firestore Reorg] 984-1013_BE-IMPL-DATA-PIPELINE: Legacy-path scrubs in surviving scripts — migrate-1003 settle pass, -564 verifier routed paths, spec rewrites
- [ST Firestore Reorg] 984-1159_BE-IMPL-DATA-PIPELINE: doc-level Firestore traffic cut to st-runs/st-symbols — run create/enqueue/progress/TTL/callables, symbol-doc reads/writes, SignalDateWriter ref split (subcollections stay legacy until #1019)
- [ST Firestore Reorg] 984-1159_FE-IMPL-DATA-PIPELINE: FE doc reads repointed — run.service→st-runs; signal.service/chart-review/chart-view→st-symbols; Collection.ST_RUNS retired
- [ST Firestore Reorg] 984-1159_BE-CHORE-DATA-PIPELINE: ops/verify scripts repointed off frozen legacy roots (916/918 meta legs, replay-missing, backfills, 1013 relay labels)
- [ST Firestore Reorg] 984-1019_BE-IMPL-DATA-PIPELINE: signal writer sole-writes st-signals + st-symbols, fail-hard — run-ids/signal-history batch legs removed; dead runStartedAt/triggeredBy params dropped
- [ST Firestore Reorg] 984-1019_BE-IMPL-DATA-PIPELINE: BE readers → st-signals — dashboard callables (runIds array-contains, flat history) + auto-paper getSignals (canonical direction normalize+warn, deterministic signalType collapse)
- [ST Firestore Reorg] 984-1019_FE-IMPL-DATA-PIPELINE: FE signal readers → st-signals — run-scoped + history queries, strict canonical mapper, Collection.ST_SYMBOLS retired; INTERIM coverage lands
- [ST Firestore Reorg] 984-1019_CONFIG-CONFIG-DATA-PIPELINE: (symbol ASC, runIds CONTAINS) composite index; legacy savant-trader/data rules blocks removed → deny-by-default
- [ST Firestore Reorg] 984-1019_BE-IMPL-DATA-PIPELINE: pins — sole-write/fail-hard writer semantics, zero-legacy-reference boundary scan, composite index
- [ST Firestore Reorg] 984-1019_BE-CHORE-DATA-PIPELINE: readers-1019 relay (A/B/C pre-delete gate + evidence floors, registered all four places); 916/918 verifies repointed to st-signals
- [ST Firestore Reorg] 984-1019_DOCS-DATA-PIPELINE: #1019 CODE-REVIEW (PASS, 2 rounds, minors remediated) + #1319 UAT (Complete; S1–S4 green, S5 ship runbook)

### Removed
- [ST Firestore Reorg] 984-1013_BE-IMPL-DATA-PIPELINE: Soak mirrors + occurrence-decision sweeper (8 functions undeployed; 26 legacy roots, ~317k docs, archived + deleted)
- [ST Firestore Reorg] 984-1013_BE-CHORE-DATA-PIPELINE: Obsolete migration/parity scripts + specs unwired and deleted

## [2026-10-27]

### Added
- [Savant Design System] 1024-1211_FE-IMPL-DESIGN-SYSTEM: /dev/ds palette lock — explicit dark|light host attr, lock persistence (ds-gallery.palette-lock), accent/up hue-adjacency warning, App-wide accent preview pushing derived --ds-accent/--mat-sys families onto `<html>` with self-cleanup
- [Savant Design System] 1024-1211_SHARED-IMPL-DESIGN-SYSTEM: palette-lock verify relay — 19 credential-free checks incl. dart-sass compile, light-restate/mat-sys source-parity pins, no-leak guards; registered in run-all + README index
- [Savant Design System] 1024-1211_DOCS-DESIGN-SYSTEM: #1211 CODE-REVIEW (PASS, 10 in-review fixes) + #1236 UAT (Complete; 7 scenarios PASS; locked palette --ds-accent #22d3ee / --ds-up #00e676 / --ds-down #ff3366)
- [Scanner Chart View] 1232-1257_FE-IMPL-CHART-REVIEW: Latest-run cache write seam — ScannerService.saveLatestRun + launchRecipe/runScan call sites (warn-only, discovery-only)
- [Scanner Chart View] 1232-1257_FE-IMPL-CHART-REVIEW: Latest-run cache spec coverage — write shape, warn-only, once-per-run and no-write pins
- [Scanner Chart View] 1232-1257_DOCS-CHART-REVIEW: #1257 CODE-REVIEW (PASS, 2 rounds) + #1294 UAT (Complete incl. live Firestore write evidence)

## [2026-10-26]

### Added
- [Options Backtest] 1238-1275_SHARED-IMPL-BACKTEST: Selection Replay contract types — pick-doc coordinate/template, SA wire shapes, contract-list row union, run/list docs, callable + task payloads
- [Options Backtest] 1238-1275_CONFIG-CONFIG-BACKTEST: `@options-replay/contracts` alias across root + functions tsconfig and jest mapper
- [Options Backtest] 1238-1275_SHARED-IMPL-BACKTEST: contracts verify script — 18 credential-free checks through the real alias, registered in run-all + README index
- [Options Backtest] 1238-1275_DOCS-BACKTEST: #1275 CODE-REVIEW (PASS, 2 convergence passes) + #1288 UAT (Complete; S1–S9 PASS) + Selection Replay PRD/IMPL/TEST/ADR thread docs + CONTEXT.md domain vocabulary
- [Scanner Chart View] 1232-1256_FE-IMPL-CHART-REVIEW: scan-source key helpers (SCAN_SOURCE_PREFIX/isScanSource/scanSourceRecipeId) + ChartViewViewportService list-source derivation + ':'-collision pin
- [Scanner Chart View] 1232-1256_FE-IMPL-CHART-REVIEW: RhSelectMenuComponent.disabled input + ChartViewToolbarComponent — merged review-header/detail toolbar (scan placeholder, list dropdown, indicators, chart controls, filing chips, Trade/Order/Add, New-only, manual input)
- [Scanner Chart View] 1232-1256_FE-IMPL-CHART-REVIEW: ChartViewComponent page — pane + detail (showToolbar=false), page-scoped toolbar state, select() funnel clearing manual state, advanceQueue idx guard, ungated Trade, Order pill, Add stub, company-name lookup; SignalListComponent dimmedSymbols viewed dimming
- [Scanner Chart View] 1232-1256_FE-IMPL-CHART-REVIEW: AppRoutes.CHART_VIEW + lazy route + nav rename 'Chart Review' → 'Chart View' (legacy /signals/charts stays until #1260)
- [Scanner Chart View] 1232-1256_DOCS-CHART-REVIEW: #1256 CODE-REVIEW (PASS, 2 fresh-eyes passes) + #1289 UAT (Complete; S1–S14 user PASS) + AGENTS.md jest.mock signal-input pitfall
- [Option Contract Time-Series Viewer] 1243-1263_FE-IMPL-OPTIONS: Multi-series contract chart — union axis mark lines, entry→expiration strike markers, single-mode lower panes, lifetime-default clip + header-bar "Clip to entry", continuous Drop-mode underlying, focused drill-down
- [Option Contract Time-Series Viewer] 1243-1263_DOCS-OPTIONS: #1263 CODE-REVIEW (PASS, 2 passes) + #1287 UAT (Complete; S1–S9 + spec-verified deferrals to #1264)
- [Options Backtest] 1238-1276_SHARED-IMPL-BACKTEST: Replay template registry (csp-45-20, csp-30-30) + getReplayTemplate + st-options-* collection roots and deterministic list doc id
- [Options Backtest] 1238-1276_CONFIG-CONFIG-BACKTEST: `@options-replay/templates` alias across root + functions tsconfig and jest mapper
- [Options Backtest] 1238-1276_CONFIG-IMPL-BACKTEST: st-options-replay-runs / st-options-contract-lists rules (authed read, write-false) + (runId, symbol) composite index
- [Options Backtest] 1238-1276_SHARED-IMPL-BACKTEST: registry+collections verify script — 7 credential-free alias-resolution checks, registered in run-all + README index
- [Options Backtest] 1238-1276_DOCS-BACKTEST: #1276 CODE-REVIEW (PASS, convergence fixes folded) + #1291 UAT (Complete; 8 scenarios PASS) + IMPL-SHARED §4 doc-id builder note
- [Scanner Chart View] 1232-1254_SHARED-IMPL-CHART-REVIEW: ScanLatestRun contract (recipeId/ranAt/totalItems/truncated/rows) + serialize/parse, st-scanner latest-runs anchor + collection/doc path helpers, rules allowlist → authed CRUD
- [Scanner Chart View] 1232-1254_SHARED-IMPL-CHART-REVIEW: ScanLatestRun spec coverage — round-trip, drift rejection, 200-row truncated edge, forward-compat extras, path parity, rules allowlist pin
- [Scanner Chart View] 1232-1254_SHARED-IMPL-CHART-REVIEW: latest-run verify script — 13 credential-free checks through real @st/scanner/@st/collections aliases, registered in run-all + README index
- [Scanner Chart View] 1232-1254_DOCS-CHART-REVIEW: #1254 CODE-REVIEW (PASS, 2 convergent rounds) + #1290 UAT (Complete; S1–S5 PASS)
- [Manual Order] 1177-1191_FE-IMPL-ORDER: Authenticated header "New Order" button — `newOrder` output on rs-header wired through CoreComponent → ManualOrderService.open() from any route
- [Manual Order] 1177-1191_FE-IMPL-ORDER: Manual dialog STAGED-only re-resolve — symbol swaps in place (releaseTicket seed: created → discard, adopted → survives), same-symbol adoption keeps the option leg, stale-emit ghost guard + dual-key binding lookups
- [Manual Order] 1177-1191_DOCS-ORDER: #1191 CODE-REVIEW (PASS, 3 convergent rounds) + #1230 UAT (Complete; S1–S9)
- [Options Backtest] 1238-1278_DOCS-BACKTEST: BE IMPL/TEST plans ship — IMPL-BE §3 records confirmed SA pick-doc seam (CellYearDoc wire, year-sharded requests, endpoint name pending av-proxy-api#225); TEST-BE mapper bullets cover miss entries
- [Options Backtest] 1238-1278_DOCS-BACKTEST: #1278 CODE-REVIEW (PASS, 3 passes) + #1293 UAT (Complete; 8/8) + ADR-010 amendment + PRD/IMPL-SHARED wire reconcile
- [Options Backtest] 1238-1279_BE-IMPL-BACKTEST: Pick-doc client — year-sharded fetch+merge per confirmed contract, injectable PickDocTransport seam, coordinate-named 404/malformed-400 error semantics, provisional SA#225 constants single-point
- [Options Backtest] 1238-1279_BE-IMPL-BACKTEST: 9 transport-seamed unit tests (request shape, merge, every error branch) — registered as test:options-replay
- [Options Backtest] 1238-1279_DOCS-BACKTEST: #1279 CODE-REVIEW (PASS, 1 convergence fix) + #1299 UAT (Complete; 9/9) + IMPL-BE §3 as-built note

### Changed
- [Options Backtest] 1238-1278_SHARED-IMPL-BACKTEST: PickDocument reconciled to SA CellYearDoc — days carries PickDocDayEntry (pick | explicit miss), PickDocMiss/PickDocMissStatus/isPickDocPick added, updatedAt; NoSelectionReason maps SA statuses
- [Options Backtest] 1238-1278_SHARED-IMPL-BACKTEST: #1275 verify script narrows day entries via isPickDocPick (union makes raw .contractId unsafe)

## [2026-10-25]

### Added
- [Option Contract Time-Series Viewer] 1243-1262_SHARED-IMPL-OPTIONS: PlottedEntry — the (openDate, contractId) plotted-pair contract
- [Option Contract Time-Series Viewer] 1243-1262_FE-IMPL-OPTIONS: Plotted-pair input parser + verification script
- [Option Contract Time-Series Viewer] 1243-1262_FE-IMPL-OPTIONS: Plotted-set store feature
- [Option Contract Time-Series Viewer] 1243-1262_DOCS-OPTIONS: Multi-symbol thread docs + review/UAT + Plotted Set term

### Changed
- [Scanner Chart View] 1232-1255_FE-REFACTOR-CHART-REVIEW: chartIntervalKey and ChartRange moved to canonical homes — base-indicators/barrel bridge export, flex-chart.types range type, toolbar literal unions replaced
- [Scanner Chart View] 1232-1255_FE-IMPL-CHART-REVIEW: chart toolbar state hoisted to page-scoped ChartToolbarStateService — SignalDetailComponent aliases service signals, showToolbar input suppresses in-template toolbar for the future merged toolbar
- [Scanner Chart View] 1232-1255_DOCS-CHART-REVIEW: topic PRD + FE/SHARED IMPL/TEST docs
- [Scanner Chart View] 1232-1255_DOCS-CHART-REVIEW: #1255 CODE-REVIEW (PASS, convergence fixes folded) + #1269 UAT (Complete; identical-behavior user PASS) + CONTEXT.md terms

## [2026-10-23]

### Added
- [Manual Order Entry] 1177-1190_FE-IMPL-ORDER: option staging lane + collateral/wire utils — OptionStageLane (signal card-lane vs manual contract-lane), {contract,side} lookup probe, verified review_option_order collateral parsing, shared wire-args owner
- [Manual Order Entry] 1177-1190_FE-IMPL-ORDER: option ticket manual mode — real contract-resolution form replaces placeholder, BTO/STO toggle (OPT-MAN-{BTO|STO}-{occ} ids, source MANUAL), advisory STO collateral preview, retarget never re-legs a bound ticket
- [Manual Order Entry] 1177-1190_FE-IMPL-ORDER: manual dialog mounts the real Option tab — empty-provenance mount, removed [decisions] binding
- [Manual Order Entry] 1177-1190_DOCS-ORDER: #1190 CODE-REVIEW (PASS, 3 rounds) + #1226 UAT (Complete; S1–S5 user PASS, remainder spec-covered)
- [Paper Trading Infra] 553-671_FE-IMPL-PAPER-TRADING: dashboard close/cancel actions + confirm dialog + CANCELLED chip — Actions column (OPEN→close, PENDING→cancel, spinner in-flight; cohort rows share the loop), PaperTradeActionDialogComponent, status filter w/ CANCELLED, per-status chips, cancelledTrades selector, ROW_ACTIONS map; QA #1229 remediation (clearError + banner dismiss/Retry)
- [Paper Trading Infra] 553-671_DOCS-PAPER-TRADING: #671 CODE-REVIEW (PASS, 2 rounds to convergence) + #1229 UAT (Complete; S1–S7 user PASS + refinement) + IMPL §2/§4 as-built
- [RH Scanner] 1098-1199_FE-IMPL-SAVANT-TRADER: scanner page auto-run overview — scoreboard rail + detail table (status/count/top-tickers per recipe), .table-scroll region + sticky thead, filters_applied echo, magnitude-aware numeric formatting, reauth re-fires the wave
- [RH Scanner] 1098-1199_DOCS-SAVANT-TRADER: IMPL/TEST as-built sync (rail+detail, 12 recipes) + #1199 CODE-REVIEW (PASS, 3 rounds) + #1225 UAT (Complete; visual pass incl. scroll-in-table)

### Changed
- [Manual Order Entry] 1177-1190_FE-IMPL-ORDER: manual staging permits parallel orders — live/FILLED tickets no longer block manual intent (add-to-position legitimate); STAGED adoption + same-minute doc-collision guard retained; signal/card lane unchanged
- [Savant Design System] 1024-1207_FE-IMPL-DESIGN-SYSTEM: pre-paint data-theme bootstrap (index.html, dark default, corrupt→dark, no prefers-color-scheme) + root signal ThemeService (theme/set/toggle — attribute + localStorage authority)
- [Savant Design System] 1024-1207_FE-IMPL-DESIGN-SYSTEM: header theme toggle — icon shows target theme, delegates to ThemeService
- [Savant Design System] 1024-1207_SHARED-IMPL-DESIGN-SYSTEM: theme-plumbing verify relay — 21 checks incl. single documentElement data-theme writer invariant
- [Savant Design System] 1024-1207_DOCS-DESIGN-SYSTEM: #1207 CODE-REVIEW (PASS, 2 rounds; M1 dark-before-#1209 user-accepted bound) + #1228 UAT (Complete)
- [Savant Design System] 1024-1209_FE-IMPL-DESIGN-SYSTEM: --mat-sys dark+light bridge — dark 31-key set at :root, pre-change light under [data-theme="light"], color-scheme flips; resolves the mixed-theme bound from #1207
- [Savant Design System] 1024-1209_SHARED-IMPL-DESIGN-SYSTEM: mat-sys bridge verify relay — 11 checks, exact-literal pins both blocks, anti-smuggle exactly-twice guard
- [Savant Design System] 1024-1209_DOCS-DESIGN-SYSTEM: #1209 CODE-REVIEW (PASS, 6 findings fixed in-review) + #1231 UAT (Complete; dark legibility/light/charts user-PASS) + IMPL/TEST superseded-model notes

## [2026-10-22]

### Added
- [RH Scanner] 1098-1198_FE-IMPL-SAVANT-TRADER: ScannerStore run-all machinery — per-recipe runs map + ~1s staggered runAllRecipes, refreshRecipe armed-slot consumption, armed+in-flight runsLoading, auth taxonomy, seq-token supersession
- [RH Scanner] 1098-1198_FE-IMPL-SAVANT-TRADER: previewScanRaw path — RobinhoodMcpClient + ScannerService return un-flattened PreviewScanResult via shared previewScanArgs
- [RH Scanner] 1098-1198_DOCS-SAVANT-TRADER: IMPL/TEST as-built sync + #1198 CODE-REVIEW (PASS, 2 rounds) + #1223 UAT (Complete)
- [RH Scanner] 1098-1197_FE-REFACTOR-SAVANT-TRADER: Shared scan-row helpers in scanner-rows.util — normScanSymbol/dedupeScanRows/displayCell/mergeLookup; ScanRow gains instrumentId; RecipeRunState type for run-all
- [RH Scanner] 1098-1197_FE-IMPL-SAVANT-TRADER: ScannerRecipeTableComponent + scanner-sort.util — all wire fields, tracked badge, recipe-sort seed, click-cycle multi-sort with priority badges
- [RH Scanner] 1098-1197_DOCS-SAVANT-TRADER: Auto-run thread docs — PRD/IMPL/TEST + #1197 CODE-REVIEW (3 rounds) + UAT
- [Savant Design System] 1024-1204_SHARED-IMPL-DESIGN-SYSTEM: savant-ds token layer rewritten to 47-token semantic vocabulary — neutral ramp, accent/direction/feedback families; :root light + [data-theme="dark"], literal values, no mat-sys aliases (canonical commit in savant-ds repo)
- [Savant Design System] 1024-1211_FE-IMPL-DESIGN-SYSTEM: /dev/ds palette explorer — accent/direction pickers, localStorage palettes, token inspector, Chrome coverage toggle; 'DS accent' default now previews shipped tokens
- [Savant Design System] 1024-1204_SHARED-CHORE-DESIGN-SYSTEM: verify.mjs manifest → 47-token literal contract; new design-system-theme-tokens-1204 relay (boundary-exact parsing, installed-path compile, vendor parity); UI-color inventory tooling
- [Savant Design System] 1024-1204_DOCS-DESIGN-SYSTEM: Theme & Palette PRD/IMPL/TEST + #1204 CODE-REVIEW (PASS, 2 rounds) + #1220 UAT (Complete) + CONTEXT.md terms
- [Manual Order Entry] 1177-1189_FE-IMPL-ORDER: Manual equity staging — source-agnostic STAGED adoption + live-order block guard
- [Manual Order Entry] 1177-1189_FE-IMPL-ORDER: Option ticket manual mode — runId='' placeholder + gated chains/cash/alloc warm effects
- [Manual Order Entry] 1177-1189_FE-IMPL-ORDER: Gallery ticket dialog manual mode — symbol entry, stage/adopt binding, re-resolve gate, dashboard follow-through
- [Manual Order Entry] 1177-1189_DOCS-IMPL-ORDER: #1189 CODE-REVIEW (PASS, 3 rounds) + #1219 UAT (Complete) + IMPL doc correction
- [Paper Trading Infra] 553-670_FE-IMPL-PAPER-TRADING: close/cancel callables — CallableName.CLOSE_PAPER_TRADE/CANCEL_PAPER_TRADE + PaperTradingService wrappers with typed request/response contracts
- [Paper Trading Infra] 553-670_FE-IMPL-PAPER-TRADING: store close/cancel actions — shared per-trade actingIds (cross-verb race block, defer-guarded invoke), close → reload trades+account, cancel → trades only, unified error surface
- [Paper Trading Infra] 553-670_DOCS-PAPER-TRADING: #670 IMPL as-built + CODE-REVIEW (PASS, 3 axes) + #1221 UAT (Complete)
- [Paper Trading Infra] 553-922_DOCS-PAPER-TRADING: retroactive UAT for #921 auto-paper group-by dims (Complete; shipped 10-11, gate ran 10-22)

### Changed
- [Savant Design System] 1024-1205_SHARED-IMPL-DESIGN-SYSTEM: theme-tokens relay asserts vendored _tokens.scss parity in BOTH consumer apps; SA skip gated on checkout existence — a present checkout missing the vendored file now FAILs instead of silently skipping
- [Savant Design System] 1024-1205_DOCS-DESIGN-SYSTEM: savant-ds README corrected to post-#1204 contract; #1205 CODE-REVIEW (PASS, 2 rounds) + #1224 UAT (Complete) + relay guide/README updates

### Removed
- [ST Firestore Reorg] 984-1016_FE-IMPL-DATA-PIPELINE: review-list persistence removed — triage.service.ts deleted, Collection.ST_REVIEW_LIST dropped, pin spec asserts non-reintroduction
- [ST Firestore Reorg] 984-1016_FE-IMPL-DATA-PIPELINE: triage store — session-local flags; loadReviewFlags + dead loading state deleted; REVIEW dual-write dropped; viewport default 'browse'
- [ST Firestore Reorg] 984-1016_FE-IMPL-DATA-PIPELINE: viewport 'ALL' → list-member union (was the permanently-empty flagged queue)
- [ST Firestore Reorg] 984-1016_FE-IMPL-DATA-PIPELINE: needs-review UI disabled — flag button, Review pill, clear-flags, viewport toggle, new-symbols; Watch selected-state + 'From list' label
- [ST Firestore Reorg] 984-1016_CONFIG-DATA-PIPELINE: review-list rules ACL removed — deny-by-default until #1013 deletes data
- [ST Firestore Reorg] 984-1016_DOCS-DATA-PIPELINE: DATA-MAP updated; #1016 CODE-REVIEW (PASS, 2 rounds) + #1200 UAT (Complete)

## [2026-10-21]

### Added
- [Paper Trading Infra] 553-1085_FE-IMPL-PAPER-TRADING: Compare columns + missing-column parity in AnalysisStore
- [Paper Trading Infra] 553-1085_FE-IMPL-PAPER-TRADING: Slice-menu component — apply/delete + manage-only mode
- [Paper Trading Infra] 553-1085_FE-IMPL-PAPER-TRADING: Workbench-tools component — save-slice form, compare picker, skip notices
- [Paper Trading Infra] 553-1085_FE-IMPL-PAPER-TRADING: Histogram baselineLabel input — truthful compare legend
- [Paper Trading Infra] 553-1085_FE-IMPL-PAPER-TRADING: Wire slices + compare mode into the analysis page
- [Manual Order Entry] 1177-1188_FE-REFACTOR-ORDER: Centralize trading-config cache and staged-ticket discard
- [Manual Order Entry] 1177-1188_FE-IMPL-ORDER: Manual order ticket builders (equity + single-leg option)
- [Manual Order Entry] 1177-1188_FE-IMPL-ORDER: Manual-mode data contract in gallery ticket dialog
- [Manual Order Entry] 1177-1188_FE-IMPL-ORDER: ManualOrderService — dialog entry point + equity staging
- [Manual Order Entry] 1177-1181_DOCS-ORDER: Manual order entry — PRD, IMPL, and TEST docs
- [Manual Order Entry] 1177-1188_DOCS-ORDER: #1188 code review and UAT docs

### Fixed
- [Manual Order Entry] 1177-1188_FE-CHORE-ORDER: Fix date-dependent ticket-merge fixture

## [2026-10-20]

### Added
- [Savant Design System] 1024-1114_FE-IMPL-DESIGN-SYSTEM: signals/review widget migration — filter pills → pill-toggle; Signal Review header → toolbar-row/pill-btn/badge with canonical count/direction markup; Chart Review header → toolbar-row/icon-btn/pill-btn; signal table → badge/dir-edge; dead non-rendering header selectors and duplicated direction literals removed
- [Savant Design System] 1024-1114_FE-VERIFY-DESIGN-SYSTEM: design-system-widget-migration-1114 relay — 47 checks for real shim imports, applicable mixin contracts, canonical markup, dead-selector/literal guards, registration, and Sass compilation against the vendored package; guide + run-all/README registration
- [Savant Design System] 1024-1114_DOCS-DESIGN-SYSTEM: Phase 2 R6 direction-literal/ACR boundary clarified + #1114 CODE-REVIEW (PASS, 3 bounded passes) + #1151 UAT (Complete — 47/47 migration, 85/85 widget relay, build, 4100/4100 Jest, user-confirmed review/chart visuals)
- [Savant Design System] 1024-1115_FE-IMPL-DESIGN-SYSTEM: chart-toolbar/group-panel widget migration — toolbar → toolbar-row/icon-btn/pill-toggle/nav-stepper with canonical flat pill/spacer/nav markup; Group Panel expand-all → icon-btn; long/short counts → badge dir-long/dir-short; dead signal-badge/total-badge/grp-dir selectors removed; stale shim feature-boundary comment corrected
- [Savant Design System] 1024-1115_SHARED-IMPL-DESIGN-SYSTEM: pill-toggle flat variant fix — distinct active fill (primary/on-primary) + container-highest hover in canonical savant-ds _widgets.scss, synced byte-identical to ST + SA vendors (full style-dir parity)
- [Savant Design System] 1024-1115_FE-VERIFY-DESIGN-SYSTEM: design-system-widget-migration-1115 relay — 30 checks incl. compiled flat active/hover fills, badge consumption, dead-selector guards, canonical markup, and vendored-path Sass compiles; guide + run-all/README registration; package verify asserts flat active/hover on compiled CSS
- [Savant Design System] 1024-1115_DOCS-DESIGN-SYSTEM: #1115 CODE-REVIEW (PASS — grp-dir literal, flat hover hole, shim comment remediated) + #1155 UAT (Complete — 30/30 relay, parity, build, 4113/4115 Jest with out-of-scope dev/table-perf exception, user-confirmed charts/review visuals)
- [Savant Design System] 1024-1171_FE-IMPL-DESIGN-SYSTEM: foundation-mixin consumer migration — error banners → vl.error-banner with canonical mat-icon+error-text (paper-trading, strategy-builder, options-strategy-dashboard + MatIconModule); ~13 empty/no-data surfaces → vl.state-block (heatmap, chart-review, signal-review, chain-grid, flex-chart, order-queue, order, triage-report, analysis, histogram/scatter, backtest components, run-history); allocation strips → vl.stat-strip with canonical sb-* markup + compound .neg selectors; plain tables → vl.dense-table (trades/instances/positions) keeping load-bearing locals; run-metrics local spin keyframes removed for the global; MDC mat-table dense-table holdouts deferred to #1163
- [Savant Design System] 1024-1171_FE-VERIFY-DESIGN-SYSTEM: design-system-foundation-migration-1171 relay — 110 checks incl. compiled-CSS .neg specificity guards, mixin includes, canonical markup, dead-literal/selector guards, dense-table adoption, and vendored-path Sass compiles; guide + run-all/README registration
- [Savant Design System] 1024-1171_DOCS-DESIGN-SYSTEM: #1171 CODE-REVIEW (PASS, 2 rounds — canonical banner markup, sb-value.neg specificity, over-broad dense-table deferral, missing MatIconModule remediated) + #1174 UAT (Complete — 110/110 relay, dev build, 4275/4275 Jest, user-confirmed visuals)
- [Screenshot Capture] 746-765_SHARED-CHORE-SCREENSHOT: refresh stale PositionType contract expectation to cover the already-shipped stock/vertical-debit-spread/calendar/option-single enum surface
- [Savant Design System] 1024-1112_FE-CHORE-DESIGN-SYSTEM: refresh sidenav regression expectation for the already-shipped DS Gallery (Dev) menu item
- [Savant Design System] 1024-1112_FE-VERIFY-DESIGN-SYSTEM: widget contract relay — 85 checks across canonical package, byte-identical ST/SA vendors, index/vl shim resolution, exact 9-mixin surface, retired-scope guards, gallery entry/case/include contracts, both-checkout runner gating, and inventory graduation; guide + run-all/README registration
- [Savant Design System] 1024-1112_DOCS-DESIGN-SYSTEM: inventory graduates 9 widgets to Extracted; Phase 1/2 R6 boundary corrected in FE IMPL/TEST; #1112 CODE-REVIEW (PASS) + #1148 UAT (Complete — relays/package/build + 4047/4047 Jest)
- [Gallery Order Ticket View] 743-762_FE-IMPL-GALLERY-VIEW: order-submit handoff — dialog stays open on done-status (confirmation panel: terms + View order / Done; reverts to form if a bound leg flips FAILED); shared orderTicketTerms(); ticket-line + View order deep-link to /trading/live?ticket=<id> held until match or full-queue visibility (rhOrdersLoaded race fix); goBack → trading/gallery
- [Gallery Order Ticket View] 743-762_FE-IMPL-GALLERY-VIEW: Actioned lifecycle — 'watched' removed from card status (Monitor membership no longer sinks cards — QA root cause for stale-looking Actioned symbols); Unwatch path removed end to end; Actioned section split per-status (FAILED/SETTLED/REJECTED sub-headers + color accent bars via facade actionedGroups); manual Paper hidden behind GALLERY_MANUAL_PAPER_ENABLED=false; Chart stub removed
- [Gallery Order Ticket View] 743-762_FE-IMPL-GALLERY-VIEW: page behavior — Group dropdown defaults to None; run-dashboard 'Review Latest Signals' + per-run Review action navigate to trading/gallery via setActiveRun; dataPending waits on symbol lists (no 'No signals' flash)
- [Gallery Order Ticket View] 743-762_DOCS-GALLERY-VIEW: #762 CODE-REVIEW (PASS, 2 rounds) + #1127 UAT (Complete — owner-waived live-order scenarios, spec-covered) + cumulative thread UAT + CONTEXT Monitor/Gallery Card entries
- [Savant Trader] 1098-1131_SHARED-IMPL-SAVANT-TRADER: scanner wire + domain contracts — preview_scan types verified vs live catalog (filters+columns only; ScanSort is client-side recipe sort), ScanRecipe/CurationProposal, narrowing/chunking/truncation helpers, proposal serialize/parse; 13 specs
- [Savant Trader] 1098-1131_CONFIG-SAVANT-TRADER: @st/scanner alias registered in tsconfig/functions/tsconfig/jest
- [Savant Trader] 1098-1131_SHARED-VERIFY-SAVANT-TRADER: rh-scanner-contracts-1131 live relay — 7 checks vs real RH MCP session (enum + symbol-scoped scans)
- [Savant Trader] 1098-1131_DOCS-SAVANT-TRADER: scanner-page PRD + SHARED/FE IMPL/TEST plans + #1131 CODE-REVIEW (PASS) + #1143 UAT (Complete) + RH MCP scanner field guide
- [Savant Trader] 1098-1132_SHARED-IMPL-SAVANT-TRADER: st-scanner anchored root — ST_SCANNER_ROOT/StScannerKind/proposals anchor + items/doc path helpers; firestore.rules authed read, writes gated to proposals anchor; functions barrel re-exports; 21/21 specs
- [Savant Trader] 1098-1132_SHARED-VERIFY-SAVANT-TRADER: st-collections relay covers st-scanner — paths + parity, all 4 barrel names probed, stConfigDocPath gap closed; guide updated
- [Savant Trader] 1098-1132_DOCS-SAVANT-TRADER: #1132 CODE-REVIEW (PASS, 2 rounds) + #1146 UAT (Complete — 5/5 scenarios)
- [Savant Trader] 1098-1136_FE-IMPL-SAVANT-TRADER: previewScan/evaluateUniverse ToolSpecs on RobinhoodMcpClient (data.result → rows + filtersApplied/sortedBy; ANY_OF chunks ≤150, ≤20/batch, per-chunk isolation → unevaluated, dedupe by ticker) + scanner-rows parser (parseScanRows, numeric/percent coercions, canonical column lookup with display_title fallback); data.result drift gate → RobinhoodMcpError; 101/101 specs
- [Savant Trader] 1098-1136_DOCS-SAVANT-TRADER: #1136 CODE-REVIEW (PASS, 2 rounds) + #1149 UAT (Complete — 4/4 scenarios) + CONTEXT.md scanner domain vocabulary
- [Savant Trader] 1098-1137_FE-IMPL-SAVANT-TRADER: scanner recipe catalog — 12 field-guide-verified preview_scan recipes (quality mega/large/mid, 52w high/low ×4, IVR ±0.8/0.2 mcap-scoped, vol-spike, gainers/losers); expression filters only for percent fields with fraction thresholds (never enum PERCENTAGE); supportsPrune+noDataPred on quality; static columnLookup for the verified ROE/NPM canonical renames; 12 catalog specs
- [Savant Trader] 1098-1137_DOCS-SAVANT-TRADER: #1137 CODE-REVIEW (PASS — F1 closed by live preview_scan column probe: all 7 non-standard columns key by display_name) + #1154 UAT (Complete — 4/4 scenarios)
- [Savant Trader] 1098-1138_FE-IMPL-SAVANT-TRADER: scanner compare engine — compareDiscovery (tracked flags, addCandidates = matched∩¬tracked) + comparePrune (two-eval semantics: coverage + filtered — dead = absent from every response, noData before matched-pass, drop = covered∧¬matched∧¬noData with coverage-row dropDetail, unevaluated surfaced separately); catalog specs for display_title collision guard + real noDataPred; 49/49 specs
- [Savant Trader] 1098-1138_DOCS-SAVANT-TRADER: #1138 CODE-REVIEW (PASS — 3 axes, HIGH dead-vs-matched-evidence + MEDIUMs remediated; IMPL §2 rewritten to two-eval signature) + #1156 UAT (Complete — 4/4 scenarios)
- [Savant Trader] 1098-1139_FE-IMPL-SAVANT-TRADER: scanner.service + scanner.store — previewScan delegation, two-eval evaluateTracked (coverage {filters:[]} + filtered, combined done/2·total progress), proposal CRUD on st-scanner/proposals/items via authed() (drift-tolerant reads); signalStore run lifecycle + runSeq/scanSeq/evalSeq/proposalSeq supersession, auto-persist (matchedCount=totalItems), requiresReauth on AUTH, openProposal cache-first+seq; evaluateUniverse onProgress param; compare-engine remediations (covered∧unevaluated⇒unknown not drop, matchedBySymbol noData fallback); 182/182 specs
- [Savant Trader] 1098-1139_DOCS-SAVANT-TRADER: #1139 CODE-REVIEW (PASS, 2 rounds — HIGH covered∧matched-chunk-rejected→drop remediated in compare engine) + #1172 UAT (Complete — 4/4 scenarios) + IMPL §gateway/§Store/§Compare re-sync
- [Savant Trader] 1098-1140_FE-IMPL-SAVANT-TRADER: scanner page — trading/scanner route (lazy, authGuard, PAGE_INFO radar, nav …Analysis·Scanner); recipe picker+blurb over SCANNER_RECIPES, Run/Evaluate tracked (canEvaluateTracked, busy-disabled), per-/batch chunk progress; status line N shown of M matched / N rows·M matched per runKind + PREVIEW_SCAN_ROW_CAP warning; dynamic-column table (tracked badge, percentColumns rescale, client-side recipe.sort, norm-dedupe, '—' cells); AUTH → reauth banner (observation-service flow) vs inline error; store +matchedCount/runKind/columnLookup (presence-verified echo∨static merge shared by display + noDataPred); 219/219 specs
- [Savant Trader] 1098-1140_DOCS-SAVANT-TRADER: #1140 CODE-REVIEW (PASS, 2 rounds — 3 MEDIUMs + 6 LOWs R1, 6 LOWs R2 — mergeLookup presence-verify, runKind label, noDataPred lookup forwarding) + #1175 UAT (Complete — 4/4 scenarios) + IMPL §2/§3 + TEST re-sync
- [Savant Trader] 1098-1141_FE-IMPL-SAVANT-TRADER: scanner compare panel + proposal history — dumb ScannerComparePanelComponent (one ComparePanelData shape for live compare AND reopened proposal; non-empty-bucket expandos w/ counts + per-instance uid'd aria-controls; symbol chips → focusSymbol → page highlights + scrolls tr.focused, effect clears stale focus on compare change; dropDetail chip tooltips; readOnly/title/meta proposal mode); history list (ranAt·recipe·dir-long/dir-short/warning/muted counts) → openProposal read-only detail; NG0955 Set-dedupe; 233/233 specs
- [Savant Trader] 1098-1141_FE-VERIFY-SAVANT-TRADER: rh-scanner-recipes-1098 relay — every SCANNER_RECIPES recipe through live preview_scan({filters,columns}) via executeObservationTool (the catalog the page ships, not a copy); per-recipe failure isolation, contract-shape asserts, toolError surfacing, guarded column-coverage WARN (drift degrades to WARN not crash); run-all + README registered
- [Savant Trader] 1098-1141_DOCS-SAVANT-TRADER: #1141 CODE-REVIEW (PASS, 2 rounds — R1 relay-abort + convergent LOWs, R2 2 convergent MEDIUMs: duplicate expando ids, WARN-block crash) + #1182 UAT (Complete — 4/4 scenarios) + IMPL §3/§5 + TEST re-sync
- [Paper Trading Infra] 553-1081_FE-IMPL-PAPER-TRADING: analysis service + signalStore — dataset index list, header-name papaparse CSV load (COLUMN_TYPES coercion), tags/notes merge-update (null=clear), Storage+index delete, slice CRUD; AND-composed filters + #1067 multi-key sort chain + skipped-column slice notice + race-cancel/stale-state guards; 37 specs
- [Paper Trading Infra] 553-1081_CONFIG-PAPER-TRADING: firestore.rules authed update/delete on analysis-datasets + storage.rules delete on analysis-datasets/ objects (deployed 2026-10-19); create stays server-side
- [Paper Trading Infra] 553-1081_DOCS-PAPER-TRADING: #1081 CODE-REVIEW (PASS — updateTagsNotes merge semantics remediated) + #1129 UAT (Complete, 11 scenarios, 37/37 specs)
- [Paper Trading Infra] 553-1082_FE-IMPL-PAPER-TRADING: trading/analysis route — dataset library (origin badge, status chip, labeled Rule/Scope/Generated provenance, symbol·rule card title, search, tags/notes edit, delete confirm, 5s generating poll) + run-config form (live/replay, exit-grammar + date-range validators block submit, live sends fixed defaults) + generateDataset callable wiring + paper-page link; QA refinements R1/R2; 26+ specs
- [Paper Trading Infra] 553-1082_DOCS-PAPER-TRADING: #1082 CODE-REVIEW (2 passes — disabled-control validator, nav-spec miss, output()/@for drift, CSS tokens) + #1144 UAT (Complete — S1/S2/S6/S11 user-verified, R1 dataset-concept labels + R2 card title refinements)
- [Paper Trading Infra] 553-1083_SHARED-IMPL-PAPER-TRADING: FetchDatasetCsvRequest/Response + chunk doc contract for the workbench read path
- [Paper Trading Infra] 553-1083_BE-IMPL-PAPER-TRADING: Firestore chunk mirror in dataset-writer (items/{id}/chunks/{i}, ~400KB batched) + fetchDatasetCsv callable (pre-migration fallback); deployed 2026-10-20
- [Paper Trading Infra] 553-1083_FE-IMPL-PAPER-TRADING: manifest-driven workbench table — 46-col grid, #1067 sort chain, per-kind filters via lazy per-column filter_list menu, chips/count/reset, column picker, include-open quarantine toggle; store chained computeds; Firestore chunk read; page height bound + dataset-grid scroll region; QA remediations (lazy filter menu, content-visibility rows, card fixes)
- [Paper Trading Infra] 553-1083_CONFIG-PAPER-TRADING: bucket CORS for localhost + prod origins (applied to rel-str.appspot.com)
- [Paper Trading Infra] 553-1083_DOCS-PAPER-TRADING: #1083 CODE-REVIEW (PASS, 3 passes) + #1147 UAT (Complete — 8/8 scenarios on the real AMAT trailing-8 dataset)
- [Paper Trading Infra] 553-1084_FE-IMPL-PAPER-TRADING: analysis views on the filtered subset — pure analysis-stats util (metrics/PF/expectancy/consec W-L/per-signalType, zero-aligned win/loss bins, finite-guarded scatter points); stats/histogram/scatter components (Syncfusion providers, baseline overlay ← viewRows, manifest pickers, jitter, tradeId tooltip); workbench table|stats|histogram|scatter switcher off filteredRows(); library → horizontal card strip; 12+12 specs
- [Paper Trading Infra] 553-1084_FE-CHORE-PAPER-TRADING: filter-menu hang fix — mat-select inside mat-menu busy-looped the main thread (isolated via headless-Chrome repro) → mat-checkbox option list; + stable tradeId row keys, precomputed cell bindings, table-layout fixed
- [Paper Trading Infra] 553-1084_DOCS-PAPER-TRADING: #1084 CODE-REVIEW (PASS — 3 axes, majors remediated in-diff) + #1152 UAT (Complete — 8/8 scenarios + defect section on AMAT ds-20261020-replay-e1aded53) + IMPL §4 as-builts
- [Savant Design System] 1024-1111_FE-IMPL-DESIGN-SYSTEM: ST vendored widget sync + `/dev/ds` Widgets section — 9 canonical compiled-mixin demos with provenance, interactive pill/chip/input state, focused specs, and QA-refined full-page light/dark token treatment; add missing success-container token pair used by existing app surfaces
- [Savant Design System] 1024-1111_FE-IMPL-DESIGN-SYSTEM: SavantApi vendored widget sync — `_widgets.scss` + `_index.scss` byte-identical to `savant-ds`, with no consumer migrations in this task
- [Savant Design System] 1024-1111_DOCS-DESIGN-SYSTEM: #1111 CODE-REVIEW (PASS — standards/spec/thermo-nuclear) + #1126 UAT (Complete — vendor parity, 7/7 focused specs, build, and user-confirmed light/dark visual refinement)
- [Paper Trading Infra] 553-1073_SHARED-IMPL-PAPER-TRADING: TradeAnalysisRow 46-column schema + ANALYSIS_COLUMNS manifest (key/label/kind/enumValues/filterable/defaultVisible) + AnalysisDatasetDoc/AnalysisSlice/SliceFilter/analysisCohort + PaperTradingDoc union & is* guards + analysis-datasets/analysis-slices anchor paths; flat dot-keyed rows (ind.*/strength.*) so manifest key = row key = CSV header
- [Paper Trading Infra] 553-1073_CONFIG-PAPER-TRADING: @paper-trading/analysis alias registered in tsconfig/functions/tsconfig/jest + firestore.rules authed CRUD for analysis-slices (was instances-only writes; deployed)
- [Paper Trading Infra] 553-1073_BE-VERIFY-PAPER-TRADING: paper-trading-analysis-1073-contracts relay (16 checks — dataset/slice doc round-trip, manifest bijection, path parity) + per-task guide + README/run-all index + signal-trades-export Layer-0 seed script
- [Paper Trading Infra] 553-1073_DOCS-PAPER-TRADING: #1073 CODE-REVIEW (PASS — standards/spec/thermo-nuclear) + #1090 UAT (Complete, 9 scenarios PASS) + #1059 thread PRD/IMPL/TEST docs + design note
- [Paper Trading Infra] 553-1074_SHARED-IMPL-PAPER-TRADING: deterministic CSV codec — serializeDataset (manifest-order header, RFC-4180 quoting, codepoint-stable tradeId sort, LF + trailing LF, empty cells for absent/non-finite, lossless String(v) numeric repr — toFixed(2) rejected as lossy vs real 3–4dp fills) + COLUMN_TYPES manifest-derived key→kind map; 15 new specs incl. slice round-trip + SliceFilter ops
- [Paper Trading Infra] 553-1074_CONFIG-PAPER-TRADING: @paper-trading/analysis-csv alias in tsconfig/functions/tsconfig/jest
- [Paper Trading Infra] 553-1074_BE-VERIFY-PAPER-TRADING: paper-trading-analysis-1074-csv-codec relay (7 checks — prod signal trades, stamped ind.* sampling, header/determinism/no-literal/deep-equal round-trip; read-only) + guide + README/run-all index
- [Paper Trading Infra] 553-1074_DOCS-PAPER-TRADING: #1074 CODE-REVIEW (PASS — undefined-coverage gap remediated) + #1094 UAT (Complete, 12 scenarios PASS) + IMPL §3 lossless-repr as-built
- [Savant Design System] 1024-1040_FE-IMPL-DESIGN-SYSTEM: _pd-visual-language delegation shim — @forward 'index' delegates 7 mixins to savant-ds (zero duplicated bodies); $up/$down → var(--ds-*) reads; 5 data-display mixins sole-source pending #1052; ds-parity-probe now delegation-aware (probes diff delegated-vs-package emission through the real shim)
- [Savant Design System] 1024-1040_FE-VERIFY-DESIGN-SYSTEM: design-system-vl-shim-1040 relay (39 checks) — sole-forward + index*-shadow guards, boundary-exact 14-member fixture through real includePaths, no :root leakage, sass via package createRequire
- [Savant Design System] 1024-1040_DOCS-DESIGN-SYSTEM: CODE-REVIEW (2 rounds, PASS — R1 probe regression + fixture/shadow/leak holes remediated) + UAT (Complete — 545/545 jest, all 6 DS relays green)
- [Savant Design System] 1024-1052_SHARED-IMPL-DESIGN-SYSTEM: data-display mixins graduate — dense-table/state-block/stat-strip verbatim-tokenized into savant-ds _data-display.scss + index forward; bounded-tab-group/tab-scroll-pane stay PD-local (Material-coupled, 2 call sites); shim delegates 10, keeps 2
- [Savant Design System] 1024-1052_SHARED-VERIFY-DESIGN-SYSTEM: design-system-data-display-1052 relay + package fixture/decl asserts (20 selectors, both directions); #1039 shadow guard now derives names from installed styles/
- [Savant Design System] 1024-1071_SHARED-IMPL-DESIGN-SYSTEM: vendored savant-ds consumption — vendor/savant-ds committed + dep re-pointed to file:vendor/savant-ds (cloud builds can't resolve sibling file:); sync:ds refresh script; #1039 relay vendor-drift byte-compare; #1034 dry-run spec updated
- [Savant Design System] 1024-1041_FE-IMPL-DESIGN-SYSTEM: /dev/ds element gallery — dev/ds route under authGuard + PAGE_INFO + nav child; DsGalleryComponent renders 12 data-driven cards via @use 'index' as ds (zero local mixins), seen-in provenance footers, host-scoped [data-theme="dark"] toggle with live getComputedStyle evidence
- [Savant Design System] 1024-1041_FE-VERIFY-DESIGN-SYSTEM: design-system-ds-gallery-1041 relay (37 checks — route wiring, ds.* pinning, index*-shadow guard, live sass compile through includePaths, entries/provenance/dark-toggle contract); #1039 vendor drift check now line-ending normalized (IDE CRLF re-saves no longer false-positive)
- [Savant Design System] 1024-1041_DOCS-DESIGN-SYSTEM: CODE-REVIEW (PASS — spec/standards/adversarial axes clean) + #1091 UAT (Complete, 6 scenarios PASS)
- [Savant Design System] 1024-1042_FE-IMPL-DESIGN-SYSTEM: SA consumes savant-ds — av-proxy-api vendored package (file:vendor/savant-ds, same App-Hosting lesson as #1071), includePaths + @use 'tokens' + --mat-sys-* bridge (prebuilt indigo-pink emits none), bz-no-results on ds.state-block, sync:ds refresh script
- [Savant Design System] 1024-1042_FE-VERIFY-DESIGN-SYSTEM: design-system-sa-consumption-1042 relay (13 checks) — cross-repo: dep spec, includePaths, token emit, mat-sys bridge, vendor drift, package-name shadow guards (covers index AND tokens), live sass compile through SA includePaths
- [Savant Design System] 1024-1042_DOCS-DESIGN-SYSTEM: #1042 CODE-REVIEW (2 rounds, PASS — R1 index-shadow, R2 guard generalized to all package partial names) + #1093 UAT (Complete, 7 scenarios PASS)
- [Savant Design System] 1024-1052_DOCS-DESIGN-SYSTEM: #1052 CODE-REVIEW (PASS — R1 hardcoded shadow-list remediated) + #1069 UAT (Complete — historical verbatim parity vs pre-graduation bodies, 20/20 selectors)
- [Savant Design System] 1024-1108_SHARED-IMPL-DESIGN-SYSTEM: widget mixins — _widgets.scss 9 mixins (pill-toggle/pill-btn/badge/icon-btn/toolbar-row/nav-stepper/field-input/toggle-chip/dir-edge) verbatim-graduated from signal surfaces + index forward + verify asserts (~120, both directions); retired ACR/expando scope excluded; .emph display-total cursor:default
- [Savant Design System] 1024-1108_DOCS-DESIGN-SYSTEM: widget-layer PRD (Approved) + SHARED/FE IMPL/TEST plans + #1108 CODE-REVIEW (PASS — .emph cursor resolved in QA) + #1123 UAT (Complete — 981 checks/0 FAIL)
- [Savant Design System] 1024-1035_SHARED-IMPL-DESIGN-SYSTEM: --ds-* token layer (styles/_tokens.scss) — --mat-sys-* mirrors + P&L accents + spacing/typography/density/elevation + [data-theme="dark"] shadow overrides; _index.scss pinned to mixins-only emission contract
- [Savant Design System] 1024-1035_SHARED-VERIFY-DESIGN-SYSTEM: token-layer verify (86 checks) — real sass compile, manifest set-equality both directions, exact literal + dark values, per-alias --mat-sys-* binding, loadPaths consumer resolution; rel-str relay script + run-all needsPath gate
- [Savant Design System] 1024-1035_DOCS-DESIGN-SYSTEM: IMPL _index-forwarding contract fix + CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for --ds-* tokens
- [Savant Design System] 1024-1036_SHARED-IMPL-DESIGN-SYSTEM: _page.scss — ds.page-host/page-shell/content-column/header-bar graduated from _pd-visual-language.scss, tokenized to --ds-*; _index.scss @forward 'page' (first mixin export)
- [Savant Design System] 1024-1036_SHARED-VERIFY-DESIGN-SYSTEM: mixin verify (128 checks) — declaration-anchored fixture asserts, emission contract (only fixture classes emit), mixin-surface set-equality; rel-str relay + verbatim-semantics parity probe (derived token map, 30 decls/6 selectors)
- [Savant Design System] 1024-1036_DOCS-DESIGN-SYSTEM: CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for ds.* page mixins
- [Savant Design System] 1024-1037_SHARED-IMPL-DESIGN-SYSTEM: _dialog.scss (ds.dialog-chrome/dialog-status) + _feedback.scss (ds.error-banner) graduated from _pd-visual-language.scss, tokenized to --ds-*; .spinner resolves the app's global @keyframes spin; _index.scss forwards all three mixin modules
- [Savant Design System] 1024-1037_SHARED-VERIFY-DESIGN-SYSTEM: verify hardened (303 checks) — comment-stripped scans, bidirectional decl asserts, tokens/index emission contracts, anchored fixture roots; shared ds-parity-probe.ts lib + #1036 relay refactor + #1037 relay; run-all needsPath cwd fix
- [Savant Design System] 1024-1037_DOCS-DESIGN-SYSTEM: CODE-REVIEW (3 rounds, PASS) + UAT (Complete) for ds.* dialog/feedback mixins
- [Savant Design System] 1024-1038_SHARED-IMPL-DESIGN-SYSTEM: surface-consolidation verify (340 checks) — styles/ all-entries manifest, _index forwards-exactly-{page,dialog,feedback} (+quote-style/parse-count guards), fixture-exercises-every-mixin both directions, _tokens member-free guard, //-in-string anomaly guard
- [Savant Design System] 1024-1039_SHARED-IMPL-DESIGN-SYSTEM: _tokens.scss header contract correction — --mat-sys-* need only exist on :root (var() binds at computed time; source order irrelevant)
- [Savant Design System] 1024-1039_FE-IMPL-DESIGN-SYSTEM: ST consumption wiring — savant-ds file: dep + junction link, angular.json includePaths on build+test, styles.scss @use 'tokens' (27 --ds-* + dark block in emitted bundle)
- [Savant Design System] 1024-1039_FE-VERIFY-DESIGN-SYSTEM: design-system-consumption-1039 relay (37 checks) — package-anchored sass createRequire, live token-name reads, :root-scoped boundary-exact emitted asserts, src/ shadow guard; #1034 dry-run check de-proxied (exit-0 = resolved)
- [Savant Design System] 1024-1039_DOCS-DESIGN-SYSTEM: CODE-REVIEW (PASS, A1–A4 remediated) + UAT (Complete) for ST consumption wiring
- [Savant Design System] 1024-1038_SHARED-VERIFY-DESIGN-SYSTEM: design-system-index-verify-1038 relay (npm run verify in ../savant-ds) + run-all/README registration
- [Savant Design System] 1024-1038_DOCS-DESIGN-SYSTEM: CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for index forwards + surface verify — Phase #1032 package foundation complete
- [Savant Design System] 1024-1034_SHARED-IMPL-DESIGN-SYSTEM: savant-ds package skeleton (C:\aa\projects\savant-ds) — package.json + README consumption contract (file: dep, includePaths) + _index.scss + verify stub
- [Savant Design System] 1024-1034_SHARED-VERIFY-DESIGN-SYSTEM: savant-ds skeleton verify — real file: install + junction probe (14 checks) + run-all needsPath gate
- [Savant Design System] 1024-1034_DOCS-DESIGN-SYSTEM: Topic 1024 docs — PRD + IMPL×2 + TEST×2 + CODE-REVIEW (PASS) + UAT (Complete); CONTEXT.md savant-ds/Design Token/DS Gallery glossary
- [ST Firestore Reorg] 984-1004_SHARED-IMPL-DATA-PIPELINE: LIFECYCLE_OPEN_TRADE_STATUSES (PENDING|OPEN|ASSIGNED — one canonical "member counts open" set) + PaperTrade/PaperSignalOrderResponse positionGroupId + member-ticket origin.positionGroupId contract
- [ST Firestore Reorg] 984-1004_BE-IMPL-DATA-PIPELINE: st-position-groups — StPositionGroupWriter (create()+ALREADY_EXISTS seq-alloc, same-origin+membersCovered adoption, ensure restore, addMembers txn union; fail-soft) + handlePaperSignalOrder mints the group before member ticket emits and stamps tickets/trades + mirror carries origin.positionGroupId through soak rewrites + shared firestore-utils (isAlreadyExists/unionIds) + live tax-lot/option-position join helpers + cohortToGroup mapper
- [ST Firestore Reorg] 984-1004_BE-IMPL-DATA-PIPELINE: migrate-cohorts-1004 (dry-run default; stamp-aware target resolution — unanimous member-trade stamp wins, split/foreign-origin → conflicted skip; union-merge; never overwrites foreign stamps) + st-position-groups audit (shape/parity/bidirectional incl. reverse-direction dangling-stamp + real-data live-join probe) + verify-564 group assertions; applied on prod — 9 groups/27 trades/9 tickets, conflicted 0
- [ST Firestore Reorg] 984-1004_DOCS-DATA-PIPELINE: #1004 CODE-REVIEW (3 rounds, PASS — majors: lifecycle-status three-way disagreement, manual-origin adoption, migration seq-divergence clobber) + #1070 UAT (Complete — deploy + verify-564 22/22 + prod apply/audit all green)
- [ST Firestore Reorg] 984-1005_SHARED-IMPL-DATA-PIPELINE: order-ticket vocabulary finalized — terms.expressionTemplate on staged tickets, PaperTicket.signalId optional, expressionTemplate whitelisted for minted-trade overrides, intent→ticket renames (persisted 'intent' carrier values retained as data-compat boundary)
- [ST Firestore Reorg] 984-1005_BE-IMPL-DATA-PIPELINE: order-ticket writer — resolveTicketSeed adopts on refId OR signalId (crash-window foreign-ticket dup eliminated), markCancelled/markFilled return .applied for caller-checked transitions, noteError→update() (no zombie docs)
- [ST Firestore Reorg] 984-1005_BE-IMPL-DATA-PIPELINE: position-group addMembers rollups — openCount increments only for ids actually unioned (retry replays can't inflate)
- [ST Firestore Reorg] 984-1005_BE-IMPL-DATA-PIPELINE: accept emits staged pap_{seed} tickets per expression template (no new PENDING trades); runSignalOrderRetry extracted (callables 1186→979, no cycle); cross-day member seeds derive from eqTrade.createdAt; template-identity coverage; cancel rereads state, checks .applied, live-stamped-trade block + foreign-ticket ownership guard
- [ST Firestore Reorg] 984-1005_BE-IMPL-DATA-PIPELINE: expression-fill pass reads staged tickets (legacy PENDING drain retained), mints {SYM}-{YYMMDD}-{origin}-{expr}-{exp}-{strike}-{NN} ids via read-only RH MCP resolution, stamps contract + full lineage, joins group before fill; getTicket recheck / in-loop dedupe / ALREADY_EXISTS same-ticket recheck / sibling detection; group_join + no_entry_fill lastError wedges stay staged for retry
- [ST Firestore Reorg] 984-1005_BE-IMPL-DATA-PIPELINE: screenshot tracking intent→ticket vocabulary (persisted carrier values unchanged)
- [ST Firestore Reorg] 984-1005_BE-VERIFY-DATA-PIPELINE: verify-564 accept→retry→cancel→fill→group-join→cleanup — 28/28 PASS live
- [ST Firestore Reorg] 984-1005_FE-IMPL-DATA-PIPELINE: order-ticket vocabulary in FE ticket types
- [ST Firestore Reorg] 984-1005_DOCS-DATA-PIPELINE: #1005 CODE-REVIEW (3 rounds, PASS — majors: cross-day double-staging, cancel-vs-mint race, seq-scan double-mint, stamped-trade cancel divergence, foreign-ticket cancel) + #1092 UAT (Complete — deploy + verify-564 28/28 + zero leftovers)
- [Savant Design System] 1024-1043_DOCS-IMPL-DESIGN-SYSTEM: 1024-1025-DS-INVENTORY.md — element catalog (12 extracted + 4 infra + 9 candidate rows), live call-site dup counts, real-path citations; mockup convention (/dev/ds screenshots or token-built SVGs, cited by element name)
- [Savant Design System] 1024-1043_FE-VERIFY-DESIGN-SYSTEM: design-system-inventory-1043 relay (16 checks — doc path, canonical header, convention stated, every cited path resolves incl. sibling checkouts, tables populated) + guide + README/run-all index
- [Savant Design System] 1024-1043_DOCS-DESIGN-SYSTEM: #1043 CODE-REVIEW (4 rounds converged — stat-strip miscite, error-literal overcount, bare-filename cites normalized, ST vendoring row added) + #1095 UAT (Complete, 7 scenarios PASS, all 11 DS relays green)
- [Paper Trading Infra] 553-1076_SHARED-IMPL-PAPER-TRADING: analysis-dataset callable contracts — AnalysisRunParams / GenerateTradeDataset{Request,Response} / AnalysisDatasetTaskPayload / ENTRY_CONVENTIONS ('signal-bar-close') + SIGNAL_TYPES whitelist export + entryFilters provenance on AnalysisDatasetDoc
- [Paper Trading Infra] 553-1076_BE-IMPL-PAPER-TRADING: writeDataset (codec serialize → GCS analysis-datasets/{id}.csv → index ready; any failure flips failed+error — never wedges at generating) + generateTradeDataset callable (auth → validate exit grammar via registry limited to the 3 firing PRD families, real ISO barRange, whitelists → generating doc w/ full params → enqueue → {datasetId}; enqueue failure flips failed + unavailable) + analysisDatasetTask stub + ds-{yyyymmdd}-{origin}-{hash8} versioned ids (params+ts+nonce — same-day reruns distinct)
- [Paper Trading Infra] 553-1076_BE-VERIFY-PAPER-TRADING: verify-1076 relay vs real prod — 9 checks (bad-grammar 4xx, generating doc w/ provenance, ready flip, GCS upload + manifest header + lossless 119.465, forced-fail → failed) + honest enqueue SKIP pre-deploy + guide + index
- [Paper Trading Infra] 553-1076_DOCS-PAPER-TRADING: #1076 CODE-REVIEW (2 rounds, PASS — enqueue-failure wedge, deps.now seam, silent catch) + #1096 UAT (Complete, 12 scenarios) + IMPL §2 as-builts + CONTEXT vocab (Analysis Dataset / Slice / Trade Row)
- [Paper Trading Infra] 553-1077_BE-IMPL-PAPER-TRADING: live-snapshot pass — tradeToRow mapper (ledger-observed lifecycle, stamped ind.* verbatim, direction-aware tradeRetPct + neutral symbolMovePct, marks-walked excursion + giveback, excursionSource 'marks', open→provisional mark ret / unfilled→null lifecycle) + runLiveSnapshot (scope filters symbolScope∩signalTypes∩barRange on signalBarDate??entryDate, per-symbol bar load sliced per anchor, symbol|date strength memoize → writeDataset) + analysisDatasetTask live branch (replay still fail-loud #1078, datasetId guard, failed-transition logged)
- [Paper Trading Infra] 553-1077_BE-VERIFY-PAPER-TRADING: verify-1077 read-only dry-run relay vs real prod — 7 checks (247 trades→247 rows, 229 signal-equity/18 excluded, ind.* stamp, closed/open lifecycle, strength population, excursion sanity) + guide + README/run-all index
- [Paper Trading Infra] 553-1077_DOCS-PAPER-TRADING: #1077 CODE-REVIEW (3 rounds, PASS — filter/mapper anchor disagreement, silent catch on failed-transition, whitespace datasetId) + #1103 UAT (Complete, 11 scenarios) + IMPL §3 as-builts
- [Paper Trading Infra] 553-1078_BE-IMPL-PAPER-TRADING: replay pass — per-symbol SDS daily bars (sliced ≤barRange.to) → zones/strength once per symbol → detectAllStTrendRiderSignals V1+V2 (windowV2=own zone, production parity) → signals filtered post-detection to barRange.from ∩ signalTypes → registry walk via evaluateVariant on daily closes (modeled lifecycle, entry at signal-bar close, exit at trigger-day mark) → h/l excursion + giveback + ind.*/strength.* → writeDataset; empty scope → symbol-data enumeration, no-bars → warn+skip; analysisDatasetTask replay branch wired (both origins live)
- [Paper Trading Infra] 553-1078_DOCS-PAPER-TRADING: #1078 CODE-REVIEW (PASS — mfe/mae seeded first-bar for negative-possible convention parity with live; zero-cross detector correctly excluded — chart markers only) + #1105 UAT (Complete, 12 scenarios — AMAT parity exact on prototype window 99/98/32.7%/1.30; full-history baseline 194/193/35.8%/1.30) + IMPL §3 as-builts
- [Paper Trading Infra] 553-1079_BE-VERIFY-PAPER-TRADING: paper-trading-analysis-dataset consolidated relay — real-pass live dry-run (runLiveSnapshot → collector writeDataset: 247 enumerated→247 rows, cohorts, 46-col non-null sample) + AMAT replay parity on frozen window (bars ≥2023 warmup, barRange.to=2026-10-16; exact rows/closed/signal-set, ±0.5pp winrate, ±0.02 payoff vs checked-in prototype CSV) + informational full-history baseline; #1007-transitional legacy fallback (canonical-empty → legacy read + warn, self-heals); non-zero exit on failure (tamper-proven); run-all + README + guide + fixture
- [Paper Trading Infra] 553-1079_DOCS-PAPER-TRADING: #1079 CODE-REVIEW (PASS — tautological row-count check fixed: dep records enumerated count) + #1124 UAT (Complete, 12 scenarios — relay green post-migration warn-free; negative path proven exit 1) + IMPL §4 as-builts
- [ST Firestore Reorg] 984-1006_SHARED-IMPL-DATA-PIPELINE: st-collections LEGACY_OPTIONS_STRATEGY_INSTANCES constant (scripts-only literal for the pre-migration root) + NaN-safe deepEqual in legacy-order-intents (Firestore stores native NaN in the overnight sim grid — parity checks false-mismatched)
- [ST Firestore Reorg] 984-1006_BE-IMPL-DATA-PIPELINE: strategy-instance-repository re-pointed to st-strategy-instances — union-read with legacy paper-trading/instances/items anchor until #1014, newest updatedAt wins (tie → canonical), lifecycle filter post-merge, getInstance fallback; open-pass/position-repository/overnight-simulation-writer daily-analysis on canonical root; settlement txn canonical-first w/ anchor fallback; migrate-strategy-instances-1006 (union migrate, mode:'paper', canonical-newer skip, write-if-absent managed fields — rerun-safe); 19 repo specs
- [ST Firestore Reorg] 984-1006_BE-VERIFY-DATA-PIPELINE: data-pipeline-st-strategy-instances-1006 relay vs real prod — canonical shape, legacy⇄canonical parity (soak drift WARN), daily-analysis carry, repo seam (read-only) + guide + README/run-all index
- [ST Firestore Reorg] 984-1006_DOCS-DATA-PIPELINE: #1006 CODE-REVIEW (3 rounds, PASS — union-read shadowed soak edits → newest-wins; rerun stomped canonical → canonical-newer skip; pre-merge where defeated pause-shadow → post-merge filter) + #1097 UAT (Complete — migration applied, post-deploy audit 0 FAIL/0 WARN)
- [ST Firestore Reorg] 984-1007_SHARED-IMPL-DATA-PIPELINE: ST_PORTFOLIO_ANCHORS exported (kind→anchor map) so the portfolio mirror inverts anchor→kind instead of re-encoding
- [ST Firestore Reorg] 984-1007_BE-IMPL-DATA-PIPELINE: collection renames — paper-trading seam routes account/trade/stats/raw-quote to st-paper-trading (instances until #1014, cohorts stay legacy per #1004, analysis-* own task); backtest writers → st-backtest-*; portfolioItemsMirror legacy→canonical wholesale-set soak + stBacktest*Mirror canonical→legacy merge-set shadow preserving FE-owned archived/qualityDesignation/updatedAt; 23-spec suite incl. trigger-path pins
- [ST Firestore Reorg] 984-1007_BE-IMPL-DATA-PIPELINE: migrate-collection-renames-1007 — dry-run-default 8-family copy, --apply/--family/--force, divergent-dest skip (rerun-safe vs post-cutover writes); applied on prod: 1605 docs, 2 divergent stats protected, 0 failures
- [ST Firestore Reorg] 984-1007_BE-VERIFY-DATA-PIPELINE: data-pipeline-collection-renames-1007 parity audit — updatedAt-aware FAIL/WARN (canonical-newer drift expected, stale/missing canonical FAIL); backtest FE-field symmetric strip; run on prod: 0 FAIL/2 WARN + README/run-all index
- [ST Firestore Reorg] 984-1007_DOCS-DATA-PIPELINE: #1007 CODE-REVIEW (2 rounds, PASS — migrator divergent-dest clobber, audit perma-FAIL post-cutover, mirror erased FE-owned fields; R2 residual: one-sided updatedAt strip → symmetric) + #1116 UAT (Complete — selective 21-fn deploy, 1605-doc migration, 0-FAIL parity, portfolio+backtest soak probes)
- [ST Firestore Reorg] 984-1008_SHARED-IMPL-DATA-PIPELINE: stConfigDocPath — shared `st-config/{docId}` path helper adopted by getAgentStatus + run-progress statusRef; AUTO_PAPER_CONFIG_DOC comment corrected to canonical location
- [ST Firestore Reorg] 984-1008_BE-IMPL-DATA-PIPELINE: config/lists soak — tradingConfigMirror + symbolListsMirror (legacy→canonical wholesale set/delete) + stStatusMirror (literal-path `st-config/status`→legacy shadow, collision-guarded); ingest/getAgentStatus/run-progress reads cut to st-config + st-symbol-lists; addSymbolToDefaultList atomic WriteBatch dual-write; 20-spec suite incl. batch rollback
- [ST Firestore Reorg] 984-1008_BE-IMPL-DATA-PIPELINE: migrate-config-lists-1008 (3 families, dry-run/--apply/--family/--force, only 'current'→'status' remap, divergent-skip rerun-safe) + sweep-unlisted-to-new dual-write + replay dedup + qa-probe-1008 soak verifier; applied on prod: 10 docs, 0 failures, 0 drift across deploy window
- [ST Firestore Reorg] 984-1008_BE-VERIFY-DATA-PIPELINE: data-pipeline-config-lists-1008 parity audit — destInclude partitions shared st-config root (no autoPaper/uid dest-only noise), direction-aware FAIL/WARN; prod run 0 FAIL/0 WARN post-deploy; 916/917/918/seed-config verifies re-pointed to canonical roots + README/run-all index
- [ST Firestore Reorg] 984-1008_FE-CHORE-DATA-PIPELINE: dead run.service.statusDoc field dropped (no live FE status-doc reader — callable-only)
- [ST Firestore Reorg] 984-1008_DOCS-DATA-PIPELINE: #1008 CODE-REVIEW (2 rounds, PASS — audit dest-only noise, non-atomic dual-write, second legacy-only sweep writer, status-doc collapse) + #1128 UAT (Complete — inverted migrate→deploy→re-migrate→audit ordering, 4 live soak probes, canonical ingest/status reads verified on prod)
- [ST Firestore Reorg] 984-1009_BE-IMPL-DATA-PIPELINE: review-list + occurrence-decisions BE surface retired — dead deprecated constants removed from st-collections.ts (last BE reference surface; both collections FE-owned until #1016/#1017); 5-spec guard suite pins zero functions/src references outside the whitelisted TTL sweeper; sweeper deliberately retained (drains until #1013)
- [ST Firestore Reorg] 984-1009_BE-VERIFY-DATA-PIPELINE: data-pipeline-decisions-retirement-1009 prod audit — cwd-independent code-invariant scan, anchored sweeper-export check, decidedAt range validation (missing WARNs as undrainable, unparseable FAILs — no NaN false-OK), fresh-write WARN expected until #1017; run-all/README registered; migrate-st-collections.js do-not-rerun guard
- [ST Firestore Reorg] 984-1009_DOCS-DATA-PIPELINE: #1009 CODE-REVIEW (1 round, PASS — audit NaN-guard major remediated + 9 minors) + #1142 UAT (Complete — 5/5 scenarios, prod audit 0 FAIL/0 WARN, sweeper verified deployed) + st-cloud README retired-path row fix
- [ST Firestore Reorg] 984-1010_BE-IMPL-DATA-PIPELINE: run-jobs 7-day TTL — cleanupStRunJobs nightly sweeper (45 3 * * * UTC, 20k deletes/invocation cap) + shared per-run purge core (enumerates runs under st-runs + savant-trader/data/runs, per-run createdAt<cutoff deletes — collectionGroup('jobs') rejected: no prod index + ~1.12M foreign rs/spread jobs would starve an oldest-first scan) + purge-st-run-jobs-1010 one-shot drain (dry-run default, --apply/--max/--days); 16-spec suite; deployed + live-verified at cap
- [ST Firestore Reorg] 984-1010_BE-VERIFY-DATA-PIPELINE: data-pipeline-run-jobs-ttl-1010 prod audit — sweeper-export + core query-shape checks, exact per-root eligible/retained census, foreign census INFO, missing-createdAt sample WARN → #1013; run-all/README registered
- [ST Firestore Reorg] 984-1010_DOCS-DATA-PIPELINE: #1010 CODE-REVIEW (1 round, PASS — 3 majors remediated pre-verdict: missing group index, foreign-job starvation, trigger-boundary extraction) + #1145 UAT (Complete — live sweep 20k at cap, purge drained remaining 93,486, total 113,486 = dry-run count, 24,076 recent jobs retained, foreign group provably untouched)
- [ST Firestore Reorg] 984-1011_BE-IMPL-DATA-PIPELINE: NEW-list additive backfill — st-new-list-sweep core extracted from the sweep script (FE-order listKeyOf incl. {any}_{EXCLUSIVE} suffix fallback, exclusiveMembers census via summarizeListDocs, ambiguity-rejecting target resolver, arrayUnion-only payload with per-leg meta mint + half-migrated meta heal); sweep-unlisted-to-new rewired onto it, dual-root universe+membership reads, --uid validation + prefix-aware owner attribution; 25 specs
- [ST Firestore Reorg] 984-1011_BE-VERIFY-DATA-PIPELINE: data-pipeline-new-list-1011 prod audit — additive-core invariant, dual-root census, unlisted count, dual exclusive-membership WARN, per-leg NEW-doc meta check (key-sans-role flagged), list-root parity; run-all/README registered (#38)
- [ST Firestore Reorg] 984-1011_DOCS-DATA-PIPELINE: #1011 CODE-REVIEW (PASS, 2 rounds — majors remediated: per-leg doc state on the dual-root write, FE list-key parity, audit multi-NEW crash; round-2 false-positive major rejected with evidence) + #1150 UAT (Complete — 7/7 scenarios, prod 0 unlisted, audit 0 FAIL/0 WARN)
- [ST Firestore Reorg] 984-1012_BE-IMPL-DATA-PIPELINE: firestore.rules + indexes for all 13 canonical st-* roots — legacy-parity policies (user-scoped CRUD tickets/instances/lists, read-only backend roots, st-config status/autoPaper-vs-{uid} split, portfolio get/list probe split, archive-only backtest updates) + 17 composites covering the AC tuples AND the absorbed legacy query surface (signal-history/signals/run-ids → st-signals, occurrence-decisions fold → tickets, listTradesBySignal → items); 13-spec content gate incl. direction/arrayConfig assertions
- [ST Firestore Reorg] 984-1012_DOCS-DOCS-DATA-PIPELINE: #1012 CODE-REVIEW (PASS, 1 round — direction-assertion gap remediated in spec) + #1153 UAT (Complete — 37/37 live emulator rule-enforcement probes; unauthed deny, cross-user deny, singleton write-lock, bare-list escape, archive-only diff, missing-doc probe, default-deny catch-all)
- [ST Firestore Reorg] 984-1014_SHARED-IMPL-DATA-PIPELINE: StStrategyInstance gains deletedAt (covers deleteInstance soft-delete write) + @deprecated on PORTFOLIO_* path constants (pinned until #1013)
- [ST Firestore Reorg] 984-1014_FE-IMPL-DATA-PIPELINE: symbol-list services → st-symbol-lists — all list CRUD/membership/rekey via ST_SYMBOL_LISTS_ROOT, same doc IDs/query shapes
- [ST Firestore Reorg] 984-1014_FE-IMPL-DATA-PIPELINE: strategy-builder → st-strategy-instances — InstanceInput/payload re-typed on canonical StStrategyInstance (mode:StMode compile-pinned), kind dropped, dead PaperStrategyInstance casts removed
- [ST Firestore Reorg] 984-1014_FE-IMPL-DATA-PIPELINE: portfolio services → st-portfolio — allocation buckets + position attributions via stPortfolioItemsPath(BUCKET|ATTRIBUTION)
- [ST Firestore Reorg] 984-1014_FE-IMPL-DATA-PIPELINE: backtest readers → ST_BACKTEST_RUNS_ROOT + ST_BACKTEST_PERMUTATIONS_ROOT
- [ST Firestore Reorg] 984-1014_FE-IMPL-DATA-PIPELINE: trading-config → stConfigDocPath(uid) = st-config/{uid}
- [ST Firestore Reorg] 984-1014_FE-IMPL-DATA-PIPELINE: Collection enum pruned (ST_SYMBOL_LISTS/ST_SYMBOL_META/ST_TRADING_CONFIG/PAPER_TRADING_INSTANCES removed; ST_RUNS/ST_ORDER_INTENTS/ST_REVIEW_LIST/ST_OCCURRENCE_DECISIONS/ST_SYMBOLS retained @deprecated for #1015-#1019/#1159) + st-path-cutover-1014 spec — pin assertions + fs grep-scan asserting zero legacy literals in src/app
- [ST Firestore Reorg] 984-1014_FE-CHORE-DATA-PIPELINE: dead-code removal — symbol-meta.service.ts (zero callers, retired collection), orphaned chunkArray/getDocData/CreatedAtDoc helpers, dead SymbolType
- [ST Firestore Reorg] 984-1014_DOCS-DATA-PIPELINE: #1014 CODE-REVIEW (PASS, 2 rounds — majors remediated) + #1157 UAT (Complete — prod-probe verified populated roots, caught empty st-runs/st-symbols → deferred to #1159; analysis anchors → #1160; grep-scan green)
- [ST Firestore Reorg] 984-1015_FE-IMPL-DATA-PIPELINE: order-ticket boundary → st-order-tickets — OrderTicket↔StOrderTicket mapper ({liv|pap}_ id normalize, origin.signalId mint, auto=signal|program, PAPER-patch reject), service CRUD/hydration on canonical root, ST_ORDER_INTENTS removed, store liv_-merge preserve + pap_ doc-move + non-signal reconcile, rhOrderFillSummary executions-weighted fill price, fillSummary+lastError terminal writes + deleteField requeue cleanup
- [ST Firestore Reorg] 984-1015_FE-IMPL-DATA-PIPELINE: cancel_pending/expired UX — queue Cancelling/Expired groups, ticket-detail error.code + fillSummary fill row + Modify/Cancel hidden while cancelling, card/dialog/option-ticket status surfaces, reconcile merge-preserve until RH terminal
- [ST Firestore Reorg] 984-1015_DOCS-DATA-PIPELINE: #1015 CODE-REVIEW (PASS, 2 rounds — majors remediated: fillSummary.filledAt, market-fill price source, pap_ zombie hydrate, management reconcile, liv_↔pap_ doc-move) + #1173 UAT (Complete — prod audit 188 docs 0 FAIL, live PLTR order verified canonical, card-state replay 204/205 tradeable; runs-stream collapse filed #1180)


## [2026-10-17]

### Added
- [ST Firestore Reorg] 984-1003_SHARED-IMPL-DATA-PIPELINE: fractional-quantity terms validation — non-option instruments accept fractional shares; option/expressionTemplate tickets still require integers; st-types-998 verifier pin updated
- [ST Firestore Reorg] 984-1003_BE-IMPL-DATA-PIPELINE: order-intents→st-order-tickets soak — legacyIntentToTicket pure mapper (status→mode/state incl. 'paper'→mode, lineage/tracking/signalContext, migratedFrom) + orderIntentsMirror txn dual-write (terminal-wins, updatedAt non-regression, opposite-prefix orphan delete, fail-soft malformed)
- [ST Firestore Reorg] 984-1003_BE-IMPL-DATA-PIPELINE: canonical-first reads — getTicketDoc queries st-order-tickets by refId with lifecycle-sibling-safe pick chain + legacy fallback; screenshot tracking.ts repointed to nested tracking.* on canonical tickets
- [ST Firestore Reorg] 984-1003_BE-IMPL-DATA-PIPELINE: migrate-order-intents-1003 — dry-run-default backfill (EQ-trade paper settlement, terminal suppression, orphan cleanup) + post-apply parity audit; applied on prod: 90/90 created, paperSettled=9, rerun unchanged=90, audit 0 FAIL
- [ST Firestore Reorg] 984-1003_DOCS-DATA-PIPELINE: CODE-REVIEW (4 rounds, PASS — incl. stored-PaperTrade-shape + sibling-refId majors remediated) + UAT (Complete — live soak probe 11/11, mirror deployed with eventarc.eventReceiver grant)
- [Savant Design System] 1024-1040_FE-IMPL-DESIGN-SYSTEM: _pd-visual-language delegation shim — @forward 'index' delegates 7 mixins to savant-ds (zero duplicated bodies); $up/$down → var(--ds-*) reads; 5 data-display mixins sole-source pending #1052; ds-parity-probe now delegation-aware (probes diff delegated-vs-package emission through the real shim)
- [Savant Design System] 1024-1040_FE-VERIFY-DESIGN-SYSTEM: design-system-vl-shim-1040 relay (39 checks) — sole-forward + index*-shadow guards, boundary-exact 14-member fixture through real includePaths, no :root leakage, sass via package createRequire
- [Savant Design System] 1024-1040_DOCS-DESIGN-SYSTEM: CODE-REVIEW (2 rounds, PASS — R1 probe regression + fixture/shadow/leak holes remediated) + UAT (Complete — 545/545 jest, all 6 DS relays green)
- [Paper Trading Infra] 553-1067_FE-IMPL-PAPER-TRADING: paper trades table rework — sticky thead + rows-only scroll (border-collapse:separate), viewport-height flex page (ungrouped fills to bottom; grouped outer panel scroll, ~40vh per-table caps), cohort sections collapsed with accordion expandos, duplicate drill-down rendering removed, 8-column sortable headers with multi-key sort chain (shift+click, asc→desc→removed, rank badges, aria-sort + Enter/Space), equity curve panel + orphaned stats pipeline retired (store statsByScope/statsList/isLoadingStats + service getPaperStats$), group open-count/capital via canonical LIFECYCLE_OPEN_TRADE_STATUSES
- [Paper Trading Infra] 553-1067_DOCS-PAPER-TRADING: #1067 CODE-REVIEW (2 rounds, PASS — majors: dead only-child flex chain, stats-fetch waste, grouped-section shrink-to-strips, literal status sets → canonical lifecycle const) + #1068 UAT (Complete — 11/11 scenarios, 9 live-verified)

## [2026-10-16]

### Added
- [Savant Design System] 1024-1035_SHARED-IMPL-DESIGN-SYSTEM: --ds-* token layer (styles/_tokens.scss) — --mat-sys-* mirrors + P&L accents + spacing/typography/density/elevation + [data-theme="dark"] shadow overrides; _index.scss pinned to mixins-only emission contract
- [Savant Design System] 1024-1035_SHARED-VERIFY-DESIGN-SYSTEM: token-layer verify (86 checks) — real sass compile, manifest set-equality both directions, exact literal + dark values, per-alias --mat-sys-* binding, loadPaths consumer resolution; rel-str relay script + run-all needsPath gate
- [Savant Design System] 1024-1035_DOCS-DESIGN-SYSTEM: IMPL _index-forwarding contract fix + CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for --ds-* tokens
- [Savant Design System] 1024-1036_SHARED-IMPL-DESIGN-SYSTEM: _page.scss — ds.page-host/page-shell/content-column/header-bar graduated from _pd-visual-language.scss, tokenized to --ds-*; _index.scss @forward 'page' (first mixin export)
- [Savant Design System] 1024-1036_SHARED-VERIFY-DESIGN-SYSTEM: mixin verify (128 checks) — declaration-anchored fixture asserts, emission contract (only fixture classes emit), mixin-surface set-equality; rel-str relay + verbatim-semantics parity probe (derived token map, 30 decls/6 selectors)
- [Savant Design System] 1024-1036_DOCS-DESIGN-SYSTEM: CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for ds.* page mixins
- [Savant Design System] 1024-1037_SHARED-IMPL-DESIGN-SYSTEM: _dialog.scss (ds.dialog-chrome/dialog-status) + _feedback.scss (ds.error-banner) graduated from _pd-visual-language.scss, tokenized to --ds-*; .spinner resolves the app's global @keyframes spin; _index.scss forwards all three mixin modules
- [Savant Design System] 1024-1037_SHARED-VERIFY-DESIGN-SYSTEM: verify hardened (303 checks) — comment-stripped scans, bidirectional decl asserts, tokens/index emission contracts, anchored fixture roots; shared ds-parity-probe.ts lib + #1036 relay refactor + #1037 relay; run-all needsPath cwd fix
- [Savant Design System] 1024-1037_DOCS-DESIGN-SYSTEM: CODE-REVIEW (3 rounds, PASS) + UAT (Complete) for ds.* dialog/feedback mixins
- [Savant Design System] 1024-1038_SHARED-IMPL-DESIGN-SYSTEM: surface-consolidation verify (340 checks) — styles/ all-entries manifest, _index forwards-exactly-{page,dialog,feedback} (+quote-style/parse-count guards), fixture-exercises-every-mixin both directions, _tokens member-free guard, //-in-string anomaly guard
- [Savant Design System] 1024-1039_SHARED-IMPL-DESIGN-SYSTEM: _tokens.scss header contract correction — --mat-sys-* need only exist on :root (var() binds at computed time; source order irrelevant)
- [Savant Design System] 1024-1039_FE-IMPL-DESIGN-SYSTEM: ST consumption wiring — savant-ds file: dep + junction link, angular.json includePaths on build+test, styles.scss @use 'tokens' (27 --ds-* + dark block in emitted bundle)
- [Savant Design System] 1024-1039_FE-VERIFY-DESIGN-SYSTEM: design-system-consumption-1039 relay (37 checks) — package-anchored sass createRequire, live token-name reads, :root-scoped boundary-exact emitted asserts, src/ shadow guard; #1034 dry-run check de-proxied (exit-0 = resolved)
- [Savant Design System] 1024-1039_DOCS-DESIGN-SYSTEM: CODE-REVIEW (PASS, A1–A4 remediated) + UAT (Complete) for ST consumption wiring
- [Savant Design System] 1024-1038_SHARED-VERIFY-DESIGN-SYSTEM: design-system-index-verify-1038 relay (npm run verify in ../savant-ds) + run-all/README registration
- [Savant Design System] 1024-1038_DOCS-DESIGN-SYSTEM: CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for index forwards + surface verify — Phase #1032 package foundation complete
- [ST Firestore Reorg] 984-1001_BE-IMPL-DATA-PIPELINE: st-signals backfill script — folds legacy signal-history + run-ids into canonical occurrences (entry.barDate ids, runIds union, history-gated CONFIRMED, earliest-detection provenance, upgrade-only merges, malformed/notes channels, dry-run/--symbol, per-symbol isolation, chunked getAll + batch ≤400)
- [ST Firestore Reorg] 984-1001_BE-VERIFY-DATA-PIPELINE: read-only all-dates backfill parity audit — FAIL/WARN tiers (missing/dupes/bad-status/field-identity vs live-created-provenance divergence), runIds extras, doc-id prefix EXTRA scan, per-symbol isolation
- [ST Firestore Reorg] 984-1001_DOCS-DATA-PIPELINE: CODE-REVIEW (3 rounds, PASS) + UAT (Complete) for st-signals backfill
- [ST Firestore Reorg] 984-1002_BE-IMPL-DATA-PIPELINE: StOrderTicketWriter + BE emission — canonical st-order-tickets/{liv|pap}_{id} across auto-paper ingest (signal/auto), open-pass (program/auto, mode from instance), paperSignalOrder (equity + staged per-template expressionTemplate tickets), cancelPaperTrade; atomic emit, txn-guarded lifecycle (failed→filled heal, fill-beats-cancel), legacy order-intents/PENDING trades untouched (dual-write window)
- [ST Firestore Reorg] 984-1002_BE-VERIFY-DATA-PIPELINE: read-only st-order-tickets canonical-shape audit — id↔mode prefix, origin/state/terms axes, state↔field coherence, mode-scoped submittedAt
- [ST Firestore Reorg] 984-1002_DOCS-DATA-PIPELINE: CODE-REVIEW (3 axes converged, PASS) + UAT (Complete) for st-order-tickets emission
- [Options Trading] 942-964_FE-IMPL-OPTIONS: gallery dialog Stock/Option tabs (lazy matTabContent + preserveContent), 'Open order ticket' title, dual close-on-done, OPTION card statusing via decisionIds (side-skip, live-over-STAGED), equity-scoped trade/paper reopen, session-created STAGED discard on close
- [Options Trading] 942-964_DOCS-OPTIONS: CODE-REVIEW (PASS after in-review remediation) + UAT (Complete) for gallery option tab + statusing/discard
- [Trading Indicator Library] 261-945_DOCS-INDICATOR-LIB: UAT Complete — QA #954 RESOLVED/PASS (M1–M9 recorded; spec evidence M4/M7/M8, user-accepted M1/M2/M3/M5/M9, M6 waived pending revisit); ST Anchored VWAP leg-overlay task shipped
- [Options Trading] 942-965_SHARED-IMPL-OPTIONS: optional bid/ask on EquityQuote + OptionQuote — getOptionQuotes fills bid_price/ask_price, feeds the order-dialog quote strip + option ticket quote line
- [Options Trading] 942-965_FE-IMPL-OPTIONS: chain-page copy-contract button + interactive popup — OCC id to clipboard (paste resolves via parseOptionPaste), 250ms delayed-close hover bridge, keyboard path (Enter/Space → copy button, Escape → refocus), focus-suppressed teardown, copy feedback (check icon, aria-live, snackbar on failure)
- [Options Trading] 942-965_FE-IMPL-OPTIONS: order-ticket dialog header/quote + option contract block — 'Order ticket' title row with {SYM}·company + quote strip, EquityPriceService quotes map, live {exp sym strike type} → OCC → RH id → quote block replacing the old ticket header, dialog 640px/92vh de-padded
- [Options Trading] 942-965_DOCS-OPTIONS: CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for chain copy button + dialog layout pass
- [Options Trading] 942-1055_FE-IMPL-OPTIONS: option-chain deep link + gallery-card Option chain ↗ — /options/chain?symbol=X feeds the same setSymbol+loadChain path (distinctUntilChanged on the param, stale-param revert-proof); real anchor on the card action row (right-justified, native new-tab/middle-click, ungated by actionsDisabled)
- [Options Trading] 942-1055_DOCS-OPTIONS: CODE-REVIEW (1 round, PASS) + UAT (Complete) for deep link + card affordance

### Fixed
- [Options Trading] 942-964_SHARED-BUG-OPTIONS: option instrument/quote wire contract — dropped state/tradability pins that zeroed upstream results, data.next pagination (10-page cap), client-side tradability filter, get_option_quotes live-shape parse (mark_price→lastTradePrice, close.price→previousClose)
- [Options Trading] 942-964_FE-BUG-OPTIONS: option ticket hosting fixes — qty default '1' (submit enables immediately, stepper 1→2), quote mark auto-fill preserving user-typed prices, staged emit on stale-session commits (host discard), computed ticketsBySymbol spec mocks

## [2026-10-15]

### Added
- [ST Firestore Reorg] 984-997_SHARED-IMPL-DATA-PIPELINE: st- collection path constants + @st/collections alias — shared module (flat + anchored roots, path helpers, guards), BE re-export barrel, offline verify script
- [ST Firestore Reorg] 984-997_FE-IMPL-DATA-PIPELINE: @deprecated markers on legacy Collection enum members — successor pointers for cutover tasks
- [ST Firestore Reorg] 984-997_DOCS-DATA-PIPELINE: Topic docs — ADR-009, DATA-MAP, PRD, IMPL/TEST plans
- [ST Firestore Reorg] 984-997_DOCS-DATA-PIPELINE: CODE-REVIEW (5 passes, PASS) + UAT (Complete) for st- collections
- [ST Firestore Reorg] 984-998_SHARED-IMPL-DATA-PIPELINE: canonical st- type shapes — StSignal, StOrderTicket (symbol, option legs, failed state, migration homes), StPositionGroup (+userId), StStrategyInstance (+mode/paperAccountId/enabled), PaperTrade lineage/contract fields, direction normalizer, 41 specs
- [ST Firestore Reorg] 984-998_CONFIG-DATA-PIPELINE: @st/* path aliases (FE + BE + jest + tsx) + 38-check offline types verify script
- [ST Firestore Reorg] 984-998_BE-IMPL-DATA-PIPELINE: StSignalStatus delegates to @st/signals — single canonical source
- [ST Firestore Reorg] 984-998_DOCS-DATA-PIPELINE: IMPL §2 as-built deltas + CODE-REVIEW (PASS) + UAT (Complete) for st- type shapes
- [Portfolio Allocation] 576-781_FE-IMPL-PORTFOLIO: Dialogs → token/density pass — dialog-chrome + dialog-status mixins in _pd-visual-language.scss; 5 dialogs tokenized (hex/rgba → --mat-sys-*), dense fields, 32px stroked actions, inline styles → .scss
- [Portfolio Allocation] 576-781_DOCS-PORTFOLIO: CODE-REVIEW (PASS) + UAT (Complete) for dialog token/density pass
- [Options Trading] 942-962_FE-IMPL-OPTIONS: submitOptionOrder via shared review→place→classify flow (review_option_order→place_option_order, legs wire shape, ref_id place-only, no direction) + pre-validation guards + processed_quantity fills + submitTicket OPTION routing + confirm-dialog contract summary (OCC, BUY TO OPEN, premium qty×100)
- [Options Trading] 942-962_DOCS-OPTIONS: CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for option submit path; IMPL-948 persisted-fields/cancel-routing pins for #963/#964
- [ST Firestore Reorg] 984-999_SHARED-IMPL-DATA-PIPELINE: st- doc-id builders (@st/ids) — signal/ticket/trade/group layouts, origin codes, guard contract (arg-order trap, '/' + '_' + dash + bad-seq + invalid-Date rejections), seq-allocation contract
- [ST Firestore Reorg] 984-999_SHARED-IMPL-DATA-PIPELINE: legacy→canonical mapping helpers — OrderSource→origin.type, OrderTicketStatus→{mode,state}, barStatus→StSignalStatus
- [ST Firestore Reorg] 984-999_BE-IMPL-DATA-PIPELINE: signal-persister delegates barStatus mapping to @st/signals
- [ST Firestore Reorg] 984-999_CONFIG-DATA-PIPELINE: @st/ids alias (FE + BE + jest + tsx) + offline ids verify script
- [ST Firestore Reorg] 984-999_DOCS-DATA-PIPELINE: IMPL §3/§4 as-built + CODE-REVIEW (2 rounds, PASS) + UAT (Complete) for st- id builders + mappers
- [ST Firestore Reorg] 984-1000_BE-IMPL-DATA-PIPELINE: st-signals dual-write in SignalDateWriter — canonical occurrence docs upserted in the same batch as legacy run-ids/signal-history/gate-date writes; fail-soft per-entry so canonical failures can't drop legacy writes
- [ST Firestore Reorg] 984-1000_BE-VERIFY-DATA-PIPELINE: read-only st-signals ⇄ run-ids parity audit (per-occurrence aggregation, runIds union, create-only provenance)
- [ST Firestore Reorg] 984-1000_DOCS-DATA-PIPELINE: IMPL §1 as-built + CODE-REVIEW (PASS) + UAT (Complete) for st-signals dual-write
- [Paper Trading Infra] 553-983_BE-VERIFY-PAPER-TRADING: read-only marks-vs-SDS-close drift report + sdsConsumerDispatch replay script (QA re-dispatch path)
- [Paper Trading Infra] 553-983_DOCS-PAPER-TRADING: #983 CODE-REVIEW (PASS) + #1027 UAT (Complete) — dispatched settlement replay evidence, ok=155 drifted=0
- [Options Trading Support] 942-963_FE-IMPL-OPTIONS: OptionOrderTicketComponent — expiration/strike/type selects + OCC paste → seq-guarded staged option ticket (re-leg/adopt/live-ticket guard, self-healing blocks), qty/price/TIF/fatfinger/bucket form, persist→confirm→reverify→submit; OrderTicketPatch distributive union widening
- [Options Trading Support] 942-963_DOCS-OPTIONS: #963 CODE-REVIEW (3 rounds, PASS) + UAT (Complete) + IMPL as-built drift fix
- [Savant Design System] 1024-1034_SHARED-IMPL-DESIGN-SYSTEM: savant-ds package skeleton (C:\aa\projects\savant-ds) — package.json + README consumption contract (file: dep, includePaths) + _index.scss + verify stub
- [Savant Design System] 1024-1034_SHARED-VERIFY-DESIGN-SYSTEM: savant-ds skeleton verify — real file: install + junction probe (14 checks) + run-all needsPath gate
- [Savant Design System] 1024-1034_DOCS-DESIGN-SYSTEM: Topic 1024 docs — PRD + IMPL×2 + TEST×2 + CODE-REVIEW (PASS) + UAT (Complete); CONTEXT.md savant-ds/Design Token/DS Gallery glossary
### Added (checkpoints)
- [Paper Trading Infra] 553-920_BE-VERIFY-PAPER-TRADING: autoPaper trading-config seed script for #920 umbrella QA — resolves ownerUid from {uid}_PRIMARY, writes + reads back (checkpoint)
- [Paper Trading Infra] 553-920_DOCS-PAPER-TRADING: #920 UAT doc (umbrella) — PARTIAL, AC1 PASS / AC2-4 BLOCKED (checkpoint)
- [Paper Trading Infra] 553-553_DOCS-PAPER-TRADING: AS-BUILT feature inventory + topic-level end-to-end UAT docs (checkpoint)
- [Flex Chart Visual Polish] 213-934_FE-IMPL-FLEX-CHART: sandbox settings persisted to localStorage — versioned read/save/clear, per-option paramOverrides map (checkpoint)
- [Flex Chart Visual Polish] 213-955_FE-IMPL-FLEX-CHART: AVWAP per-line depth params, showLine1/showLine2 toggles, distinct orange/green line-2 defaults + Pine reference export (checkpoint)
- [Flex Chart Visual Polish] 213-935_FE-IMPL-FLEX-CHART: ZigZag param input types for bespoke params strip (checkpoint)
- [Flex Chart Visual Polish] 213-909_DOCS-FLEX-CHART: PRD — dev save settings (checkpoint)
- [Flex Chart Visual Polish] 213-928_DOCS-FLEX-CHART: IMPL + TEST — sandbox persisted settings & param editing FE (checkpoint)
- [Flex Chart Visual Polish] 213-934_DOCS-FLEX-CHART: #933 CODE-REVIEW + #934 UAT docs for sandbox settings persistence (checkpoint)
- [Option Chain Pct Change Grid] 326-518_DOCS-OPTIONS: SA corpus handoff SPEC update + RATIONALE doc — why swing generation/options corpus move to SA (checkpoint)
- [Project] DOCS-PARTNER: PDR daily outage report 2026-10-13 (checkpoint)
- [Project] DOCS-PROJ: commit-approval rule in AGENTS.md, TOPICS-INVENTORY #828 entry, skill-gap mock-blindness note (checkpoint)
### Changed
- [Project] CHORE-PROJ: ports:kill covers 4210/3456 + single-port variant; start-dev.mjs async killTree + child-exit shutdown (checkpoint)
- [Paper Trading Infra] 553-920_BE-CHORE-PAPER-TRADING: cron coverage rationale comment on open-pass timer (checkpoint)
### Fixed
- [Paper Trading Infra] 553-920_BE-BUG-PAPER-TRADING: instrument-map resolver surfaces MCP tool-level isError as thrown error — adapter parity (checkpoint)
- [Paper Trading Infra] 553-920_BE-TEST-PAPER-TRADING: listOrders asserts BrokerAdapterError on MCP isError instead of empty page (checkpoint)
- [Robinhood MCP] 657-657_FE-BUG-RH-MCP: display-name fallback for nicknameless accounts — 'Investing' for individual brokerage, title-cased kind otherwise (checkpoint)
- [Paper Trading Infra] 553-983_BE-IMPL-PAPER-TRADING: nightly EOD close stamp — runSignalEodClosePass writes SDS official close into signal-trade marks[date] ({mark,underlyingClose}) before exit eval; markSignalTrade persists underlyingClose
- [Paper Trading Infra] 553-983_BE-TEST-PAPER-TRADING: 8 eod-close pass specs (incl. chain ordering) + 3 markSignalTrade repo specs

## [2026-10-13]

### Added
- [Robinhood MCP] 657-808_BE-IMPL-RH-MCP: Warm MCP session cache — module-scope {connection, accessToken} reuse with token-match invalidation, auth/session-failure single reconnect+retry, timeout rotation; concurrency 8 + minInstances 1 on rhApi (warm-session 1793→~400ms)
- [Navigation and Workflows] 625-648_DOCS-WORKFLOWS: Daily Session run-sheet rewritten as plain daily/weekly checklist (scope pivot — user-directed); stale routes fixed (/portfolio, /signals/review); (external) tag + RS Momentum weekly item; per-strategy drill-down growth seam; #655 UAT Complete
- [Robinhood MCP] 657-792_BE-IMPL-RH-MCP: Surface all 76 RH MCP tools in the observation allowlist — 9 domain groups; Crypto/Alerts/SEC Filings new; mutation/simulation/financial-mutation classification for the new surface
- [Robinhood MCP] 657-792_FE-IMPL-RH-MCP: Observation page — rhs_account_number account dropdown (name-driven + pnl-tool mapping), JSON textarea args for object/array params (legs, tax_lots, scan filters/columns, alert indicator), malformed-JSON execute block, category order for the new groups
- [Trading Indicator Library] 261-932_SHARED-IMPL-INDICATOR-LIB: Trigger Bands wire consts + keyed dot map + light neutral remap — TRIGGER_BANDS_SIGNAL_TYPES/TriggerBandsSignalType/isTriggerBandsSignalType as single BE-FE source; light colorRemap #ffffff->#9e9e9e (checkpoint)
- [Trading Indicator Library] 261-932_BE-IMPL-INDICATOR-LIB: Emit shared TB signal consts; drop dead signals.triggerBands contract slot (checkpoint)
- [Trading Indicator Library] 261-932_FE-IMPL-INDICATOR-LIB: FE mirror drops dead signals.triggerBands; warnIfStaleSeries extracted — staleness diagnostic lives on the lean injector path (checkpoint)
- [Trading Indicator Library] 261-932_FE-IMPL-INDICATOR-LIB: Trigger Bands promoted to prod ST_INDICATOR_OPTIONS; dev sets emptied (checkpoint)
- [Trading Indicator Library] 261-932_FE-IMPL-INDICATOR-LIB: Signal-detail opt-in Trigger Bands on D+W — separate bands/dots menu entries, lean request under own cache key (checkpoint)
- [Trading Indicator Library] 261-932_SHARED-IMPL-INDICATOR-LIB: Land rb-st-trigger-bands.pine reference export (checkpoint)
- [Trading Indicator Library] 261-945_FE-IMPL-INDICATOR-LIB: computeZigZagAnchorResult — one walkPivots pass emits anchor events + projection pivots (checkpoint)
- [Trading Indicator Library] 261-945_FE-REFACTOR-INDICATOR-LIB: shared numParam/colorParam/boolParam extracted to indicator-params.ts (checkpoint)
- [Trading Indicator Library] 261-945_FE-IMPL-INDICATOR-LIB: AVWAP {segments, legs} engine — surviving-anchor chain alternates H/L like ST ZigZag; line1/line2 rename (checkpoint)
- [Trading Indicator Library] 261-945_FE-IMPL-INDICATOR-LIB: 16-series AVWAP builder — MultiColoredLine chain w/ per-leg hues + dashed developing leg; rightDepth default 2; showZigZag toggle (checkpoint)
- [Trading Indicator Library] 261-945_FE-IMPL-INDICATOR-LIB: render path — series type/dashArray/pointColorMapping bindings + per-point color theming (checkpoint)
- [Trading Indicator Library] 261-945_DOCS-INDICATOR-LIB: PRD/IMPL/TEST sync — surviving-anchor leg overlay (checkpoint)
- [Trading Indicator Library] 261-945_DOCS-INDICATOR-LIB: #945 CODE-REVIEW (PASS) + #954 UAT doc (checkpoint)
- [Portfolio Allocation] 576-780_FE-IMPL-PORTFOLIO: dense-table() mixin + missing M3 tokens in global :root (outline-variant, surface-container-low — M2 indigo-pink emits none; hairlines/hover/tints app-wide were silently dead)
- [Portfolio Allocation] 576-780_FE-IMPL-PORTFOLIO: allocation buckets (expando mini-table + totals) + positions tables migrated to dense-table, inline styles -> styleUrl scss
- [Portfolio Allocation] 576-780_FE-IMPL-PORTFOLIO: equity/option/open-orders/order-history migrated to dense-table (.num numerics, sticky chrome, pinned totals) — commit also lands fused in-flight work (sortable headers, Entry column, open-orders Mark/Dist/select/modify) + removes rowShim dev scaffolding
- [Portfolio Dashboard] 219-979_FE-IMPL-PORTFOLIO: replaceEquityOrder extracted — confirmed-cancel gate + bounded place loop; updateEquityStopOrder delegates; cancelOptionOrder wrapper
- [Portfolio Dashboard] 219-979_FE-IMPL-PORTFOLIO: Order Modify routed through replaceEquityOrder (phase-mapped snackbars, always-refresh); bulk cancel parallelized via allSettled
- [Paper Trading Infra] 553-980_BE-VERIFY-PAPER-TRADING: auto-paper dispatch script parameterized {runId, marketDate, triggeredBy} — drives live gate + ingest QA legs
- [Paper Trading Infra] 553-980_DOCS-PAPER-TRADING: #980 CODE-REVIEW (PASS) + #981 UAT (Complete) — live dispatch evidence for all trigger legs
### Changed
- [Robinhood MCP] 657-690_BE-IMPL-RH-MCP: Discovery assembler emits main index doc + 9 per-category children; flat dot-path response shapes; inventory verifier aggregates across children
- [Robinhood MCP] 657-689_DOCS-RH-MCP: Canonical discovery doc split into main index + 9 category docs with bidirectional links
- [Robinhood MCP] 657-792_DOCS-RH-MCP: CODE-REVIEW (PASS) + UAT (Complete) for the 76-tool observation page
- [Trading Indicator Library] 261-932_FE-REFACTOR-INDICATOR-LIB: bindTriggerBandsRequest shared lean-request binding replaces triplicated computed+effect twins (checkpoint)
- [Trading Indicator Library] 261-932_FE-REFACTOR-INDICATOR-LIB: BESPOKE_MAIN_PANE_INDICATORS set replaces the five-clause !== template chain (checkpoint)
- [Trading Indicator Library] 261-932_DOCS-INDICATOR-LIB: #932 CODE-REVIEW (PASS, rounds 2-4) + UAT doc for #939 (checkpoint)
- [Portfolio Allocation] 576-780_FE-REFACTOR-PORTFOLIO: position entryDate derived from order history; closed-trades section dropped from dashboard state
- [Portfolio Allocation] 576-780_DOCS-PORTFOLIO: #780 CODE-REVIEW (PASS, 2 rounds) + #978 UAT (Complete)
- [Portfolio Dashboard] 219-979_DOCS-PORTFOLIO: #979 CODE-REVIEW (PASS, round 2 — cancel→place race fixed) + #982 UAT (Complete)
### Fixed
- [Trading Indicator Library] 261-932_FE-BUG-INDICATOR-LIB: IndicatorSeriesStore.clearCache(symbol) never matched the callable|symbol|... key layout; ChartStore.loadCharts blanks symbolDataVersion at fetch start — no stale-key fetch or cross-symbol overlay (checkpoint)
- [Portfolio Allocation] 576-780_FE-BUG-PORTFOLIO: /portfolio renders once all section data loads — tab group gated on globalLoading instead of 4 concurrent table spinners (mid-QA finding); includes fused #979 order-table wiring + dialog deps
- [Paper Trading Infra] 553-980_BE-FIX-PAPER-TRADING: auto-paper trigger gate — stAutoPaperIngest admits nightly+manual only; pdr/symbol-added/absent triggers skip non-post-trigger (intraday runs no longer mint trades)



- [Portfolio Dashboard] 219-979_FE-FIX-PORTFOLIO: open-orders bulk bar + selection affordances gated on agenticAllowed; dead MatCheckboxModule dropped; order-mark spec added
- [Portfolio Dashboard] 219-979_FE-FIX-PORTFOLIO: buildModifyOrderTicket fail-fast on missing symbol/zero remainder; modify dialog rejects same-price + non-positive; safe mark @if
- [Portfolio Dashboard] 219-979_FE-FIX-PORTFOLIO: open-orders bulk bar + selection affordances gated on agenticAllowed; dead MatCheckboxModule dropped; order-mark spec added

## [2026-10-12]

### Fixed
- [Portfolio Dashboard] 219-952_FE-BUG-PORTFOLIO: Trailing scroll room on .pg-body — the last card's @defer (on viewport) placeholder could pin below the clipped scrollport edge at max scroll and never activate the chart
- [Paper Trading Infra] 553-931_BE-IMPL-PAPER-TRADING: stSignalHistory flattened-signals reader — prod signal docs carry literal `signals.{type}` top-level fields (all 3 writers emit via set(merge)) but the callable read a nested map and returned []; signalEntriesFromDoc canonical both-shape read boundary + StRunIdDoc/StSignalHistoryDoc signals? optional — verified broken live then returning real entries post-deploy
- [Paper Trading Infra] 553-931_BE-REFACTOR-PAPER-TRADING: auto-paper ingest repointed to the shared reader — signalEntriesFromRunDoc moved verbatim out of the pass, zero behavior change
- [Paper Trading Infra] 553-931_BE-VERIFY-PAPER-TRADING: st-signal-history-931-reader prod script (real docs → real entries) + #916-inputs third reader copy deduped to the canonical boundary

### Added
- [Paper Trading Infra] 553-931_BE-TEST-PAPER-TRADING: signalEntriesFromDoc specs — flattened/nested/merge/precedence/sourceRunId/empty, wired as test:st-signals
- [Paper Trading Infra] 553-931_DOCS-PAPER-TRADING: #931 CODE-REVIEW (PASS, 1 round) + #975 UAT (Complete — verified live on deployed callable)
- [Options Trading Support] 942-960_FE-IMPL-OPTIONS: MCP client option chain/instrument methods — getOptionChains + getOptionInstruments typed methods, OptionChain/OptionInstrument/OptionInstrumentFilters types, capture-verified fields, active/tradable pins, data.next truncation warn, batch-composable ToolSpecs
- [Options Trading Support] 942-960_DOCS-OPTIONS: #960 CODE-REVIEW (PASS, in-review remediation) + #973 UAT (Complete)
- [Portfolio Allocation] 576-778_FE-IMPL-PORTFOLIO: Dashboard adopts shared account switcher in the header bar — name-only pills, non-agentic chip, half-height toggles via --mat-button-toggle-height: 24px; agentic-preferred default selection in both stores
- [Portfolio Allocation] 576-778_FE-IMPL-PORTFOLIO: Allocation shell — account stat strip + New bucket button into the header bar (full column for tab panes); retired bucket list removed entirely
- [Portfolio Allocation] 576-778_DOCS-PORTFOLIO: #789 UAT (Complete — 9/9 scenarios, both refinement rounds recorded)
- [Portfolio Dashboard] 219-952_FE-IMPL-PORTFOLIO: Position card chart — cloned gallery-card-chart minus signal entity (symbol input, no occurrence dots); shared card-chart/indicator/mount-queue stores; per-card D/W + ±50; mount-once latch (scroll-out keeps chart mounted, releases on data loss)
- [Portfolio Dashboard] 219-952_FE-IMPL-PORTFOLIO: Position card mounts real chart via @defer viewport + prefetch idle
- [Portfolio Dashboard] 219-952_DOCS-PORTFOLIO: #952 IMPL/TEST corrections + CODE-REVIEW (PASS) + #976 UAT (Complete — last-card activation finding resolved mid-QA)
- [On-demand Screenshot Capture] 746-850_SHARED-IMPL-SCREENSHOT: per-artifact ScreenshotIndexEntry (interval + svgPath/pngPath), CaptureChartResult PT date/time stamp, symbol-prefixed artifact basenames, buildScreenshotIndexDocId ({SYMBOL}-{PTdate}-{PTtime}-{event}[-{refId6}]-{interval})
- [On-demand Screenshot Capture] 746-850_BE-IMPL-SCREENSHOT: capture timestamps are Pacific Time (DST-aware, h23) instead of UTC; filenames carry the symbol; captureChartSnapshot writes one swallowed index doc per stored artifact; lifecycle capture writes the same readable per-artifact ids inside the carrier transaction
- [On-demand Screenshot Capture] 746-850_FE-IMPL-SCREENSHOT: OrderExecutionService fires captureChartSnapshot on confirmed placement (order-placed) or synchronous fill (order-filled) — refId/groupId = ticket refId, fire-and-forget, failures can never affect the order result; live-verified with real resting orders post-deploy
- [On-demand Screenshot Capture] 746-850_DOCS-SCREENSHOT: #850 CODE-REVIEW (PASS, in-loop sync-throw fix) + #936 UAT (Complete)
- [Options Trading Support] 942-961_FE-IMPL-OPTIONS: Option contract + staging utils — parseOptionPaste/chainsToExpirations/selectsToInstrumentArgs/premiumNotional/fatfingerBlock (fail-closed on any non-finite input, default 25) + buildOptionSignalTicket; ticket id {SYMBOL}-OPT-{LONG|SHORT}-{occId}-{ts} prevents PT-minute .set() collisions
- [Options Trading Support] 942-961_DOCS-OPTIONS: #961 CODE-REVIEW (PASS, 3 rounds) + #977 UAT (Complete) + IMPL-948 caller-contract pins for #963/#964
- [Portfolio Dashboard] 219-887_SHARED-IMPL-PORTFOLIO: get_equity_orders single-order lookup (order_id arg — terminal orders ARE returned, live-verified) + partially_filled_rest_cancelled in OrderState/VALID_STATES
- [Portfolio Dashboard] 219-887_FE-IMPL-PORTFOLIO: updateEquityStopOrder primitive — cancel → order_id confirm-poll → bounded replacement retry on same refId; phase/unprotected reporting; three-channel tool-error extraction (a rejected cancel can no longer report success); fill-adjacent aborts (fills/executions/ambiguous-cum-quantity → refresh-first); live-denylist place responses (PLACEMENT_DEAD vs PLACEMENT_UNCONFIRMED)
- [Portfolio Dashboard] 219-887_FE-IMPL-PORTFOLIO: Store + dialog hardening for ambiguous placement — clean-dead mints+persists fresh refId, dead-with-fills keeps burned refId; dialogs disableClose through in-flight + close(true) on any submission attempt
- [Portfolio Dashboard] 219-887_FE-VERIFY-PORTFOLIO: portfolio-update-stop-887 live probe — exercised the real path on SCHB (27.38 → 27.28; old confirmed cancelled via order_id poll, replacement confirmed)
- [Portfolio Dashboard] 219-887_DOCS-PORTFOLIO: IMPL/TEST synced to as-built contract + #887 CODE-REVIEW (PASS, 7 rounds) + #925 UAT (Complete — live-verified)

## [2026-10-11]

### Fixed
- [Portfolio Dashboard] 219-951_FE-BUG-PORTFOLIO: Retry symbol-profile load after a failed fetch — getAllSymbols fails soft and left the session degraded (no tier chips, sector/industry, cap sort); facade effect + refresh() retry path, store self-guards

### Added
- [Portfolio Dashboard] 219-951_FE-IMPL-PORTFOLIO: PositionCard sort/group/order refinements — dimension-primary group order (alphabetical, tier rank for cap-tier) with sinks last, empty-string sinking, unhandled-dim throw, degenerate-quote day-change guards, isStopLossProtecting widened to Pick + quantity>0 long-only invariant
- [Portfolio Dashboard] 219-951_FE-IMPL-PORTFOLIO: Position card — cap-tier badge left of symbol + LONG/SHORT chip, econ/meta rows (qty@cost, mark, position-signed day change, P&L, value, days, bucket, sector·industry), PROTECTED @ price (pct) / UNPROTECTED badge, action row above chart cell (Close/Stop emit; Add/Detail/Orders stubs)
- [Portfolio Dashboard] 219-951_FE-IMPL-PORTFOLIO: Position gallery group expando — label, N positions, ↑/↓ side tallies; retained dormant behind useExpandos pending flat-vs-expando confirmation
- [Portfolio Dashboard] 219-951_FE-IMPL-PORTFOLIO: Group-sorted flat grid — facade.orderedCards (flat cap sort in NONE, contiguous dimension blocks otherwise), useExpandos flag, expand-all hidden while expandos dormant
- [Portfolio Dashboard] 219-951_DOCS-PORTFOLIO: #951 IMPL/TEST corrections + CODE-REVIEW (PASS, 2 rounds) + #969 UAT (Complete)
- [Portfolio Dashboard] 219-950_FE-REFACTOR-PORTFOLIO: Shared scheduleIdle/cancelIdle util + SYMBOL_LIST_SENTINEL_OPTIONS extracted; signal gallery view + header consume both
- [Portfolio Dashboard] 219-950_FE-IMPL-PORTFOLIO: PositionCard join model + PortfolioGalleryFacade + PortfolioGalleryUiStore — dashboard/quotes/profiles/attribution/buckets/orders compose into cards with independent degradation; signed short day-P&L, closed/zero-qty filter, long-only protection guard, per-slice partialErrors, watchers keyed on primitive accountNumber
- [Portfolio Dashboard] 219-950_FE-IMPL-PORTFOLIO: Portfolio-v2 page shell — 7-stat summary strip, All/Long/Short pills, Chart D/W, Group + List dropdowns, refresh, loading/error/no-agentic/empty/filtered-empty/warn states, stub flat grid
- [Portfolio Dashboard] 219-950_FE-IMPL-PORTFOLIO: portfolio-v2 lazy route behind authGuard + PAGE_INFO + route spec
- [Portfolio Dashboard] 219-950_DOCS-PORTFOLIO: Portfolio gallery thread docs — PRD + IMPL/TEST plans + #950 CODE-REVIEW (PASS, 1 round) + #966 UAT (Complete)


## [2026-10-08]

### Fixed
- [Trading Indicator Library] 261-872_FE-IMPL-INDICATOR-LIB: historyStart now compares the pivot's session date (ISO 'YYYY-MM-DD' string on bar.date), not the bar's x epoch — production x is a PT-midnight instant, so the boundary shifted for users west of PT; Candidate/pivotTime deleted; parseIsoDateLocal shared helper + regression test pushes every x to 2030

### Added
- [Paper Trading Infra] 553-916_SHARED-IMPL-PAPER-TRADING: Auto-paper signal stamps + stats scope ids — signalTradeDesc (EQV{n}{L|S}, fails loud off trend-rider daily), signalDedupeKey, six statsScope* builders, 10 optional PaperTrade stamp fields, AUTO_PAPER_USER_ID
- [Paper Trading Infra] 553-916_BE-IMPL-PAPER-TRADING: PaperTradeOverrides stamp whitelist + auto-paper verify scripts (no-cred contracts + ADC prod-inputs — caught the flattened signals.* run-ids shape)
- [Paper Trading Infra] 553-916_DOCS-PAPER-TRADING: Signals Auto Paper Trade PRD + IMPL/TEST plans (shared/BE/FE) + #916 CODE-REVIEW (PASS, 2 rounds) + #929 UAT (Complete)
- [Trading Indicator Library] 261-872_FE-IMPL-INDICATOR-LIB: Anchored VWAP sandbox params panel — 10-param override surface gated on enable (number min/max + color swatches), empty-control reverts to default, mat-datepicker + ISO text + clear for historyStart; IndicatorParamDef.input discriminator
- [Trading Indicator Library] 261-872_DOCS-INDICATOR-LIB: FE IMPL/TEST plan sync + #872 CODE-REVIEW (PASS — J1 major epoch-vs-session-date remediated in-loop) + #930 UAT (Complete — A1-A11 automated, M1-M10 user-verified)
- [Trading Indicator Library] 261-871_FE-IMPL-INDICATOR-LIB: ST Anchored VWAP in the flex-chart - indicator definition with 8 params, fixed 12-series builder (4 slots x active + 2 alternating history, null gap breaks), registry/menu opt-in, adapter computed with theme + log-scale mapping, dedicated template render loop; 42 new tests
- [Trading Indicator Library] 261-871_DOCS-INDICATOR-LIB: #871 CODE-REVIEW (PASS, 2 rounds - Syncfusion null-Gap verified from source) + #902 UAT (Complete - A1-A9 automated, M1-M6 user-verified) + FE IMPL/TEST plan sync
- [Portfolio Dashboard] 219-886_SHARED-IMPL-PORTFOLIO: StopLossFormComponent full param surface — timeInForce/marketHours model() inputs (gtc/regular_hours), StopLossSubmit payload, TIF + Hours pills (Extended/All Day disabled — RH rejects non-regular stops, live-verified), showOrderParams + initialStopPrice prefill inputs
- [Portfolio Dashboard] 219-886_FE-IMPL-PORTFOLIO: Stop param plumbing at both consumers — dialog threads StopLossSubmit; regular_hours pinned at both submission seams; order ticket binds neither pill (no silent Day stops); dead onPlaceStopLoss fallback + canPlaceStopLoss removed
- [Portfolio Dashboard] 219-886_DOCS-PORTFOLIO: #886 CODE-REVIEW (PASS) + #912 UAT (Complete — 5 live stops placed) + PRD US16/IMPL amendments for the confirmed regular-hours constraint
- [Portfolio Allocation] 576-778_FE-IMPL-PORTFOLIO: Shared AccountSwitcherComponent — single-select pill group (accountName per account, non-agentic flag chip with tooltip+ARIA, deselect guard) shared by dashboard header and allocation page
- [Portfolio Allocation] 576-779_FE-IMPL-PORTFOLIO: Visual-language mixins — page-host (calc(100vh − --header-height) fixes the one-header-height viewport clip), stat-strip, tab-scroll-pane; bounded-tab-group emits a live ::ng-deep .mat-mdc-tab-body-wrapper bound + 32px dense tab row
- [Portfolio Allocation] 576-693_FE-CHORE-PORTFOLIO: Bucket-row expansion — inline detail panel under each bucket/Unassigned row (stats + positions mini-table, multi-expand, retired-section support) replacing the detail dialog; shared isUnassignedRow/fmtQty/positionPnl helpers; carries #779's table-wrap row-scroll + sticky header + dense controls
- [Portfolio Allocation] 576-779_FE-IMPL-PORTFOLIO: Allocation page shell — header bar (switcher pills + Portfolio link + refresh), tokenized account strip (Value/Allocated/Cash/Unassigned + as-of), single Buckets|Positions tab row at 0ms animation, bounded scroll chain, shared loading/error/empty states incl. accountsLoaded-driven true empty state
- [Portfolio Allocation] 576-693_DOCS-PORTFOLIO: #693 IMPL + code review + #839 UAT record
- [Portfolio Allocation] 576-778_DOCS-PORTFOLIO: #778 code review (PASS) + #789 UAT record
- [Portfolio Allocation] 576-779_DOCS-PORTFOLIO: #779 code review (PASS) + #897 UAT (Complete — 12 scenarios PASS incl. two in-loop fixes)
- [Portfolio Allocation] 576-693_DOCS-PORTFOLIO: #839 UAT Complete — all 14 scenarios PASS; the scroll-clip + nested-wrapper findings resolved by #779's shell work
- [Navigation and Workflows] 625-854_FE-IMPL-WORKFLOWS: PageIdentityService — route-driven title+icon shared by rs-header and the shell; fullscreen reveal becomes an identity chip (icon + title + exit); .page-title promoted to h1
- [Navigation and Workflows] 625-854_FE-IMPL-WORKFLOWS: Sidenav Dev submenu — NavItem.children + mat-menu popup; Tools ▸ Dev lists dev/flex-chart, dev/gallery, dev/screenshot without polluting the workflow nav
- [Navigation and Workflows] 625-854_FE-IMPL-WORKFLOWS: Page title sweep (21 surfaces) + default-header fullscreen flip (auto setFullscreen(true) removed from 13 pages + signal-review facade; ngOnDestroy cleanup kept) + right-anchored action bars
- [Navigation and Workflows] 625-854_DOCS-WORKFLOWS: #854 CODE-REVIEW (PASS, 2 rounds) + page inventory (38/38) + #898 UAT (Complete — nav-surface-scoped)
- [Trading Indicator Library] 261-880_SHARED-IMPL-INDICATOR-LIB: Trigger Bands Pine palette — ST_TRIGGER_BANDS_COLORS (white neutral, cross-side yellow/blue state colors), dot colors keyed by backend signalType, uniform line width
- [Trading Indicator Library] 261-880_BE-IMPL-INDICATOR-LIB: Pullback dots on every armed-state bar — dot emission keyed on longPullbackState/shortPullbackState (Pine plot semantics; dots stop when breakout clears the state), verify script + golden fixture updated
- [Trading Indicator Library] 261-880_FE-IMPL-INDICATOR-LIB: Trigger Bands dev gate + sandbox wiring — FlexChartConfig.dev strips dev-typed configs in effectiveConfig, ST_DEV_INDICATOR_OPTIONS, dev/flex-chart picker + lean opt-in request (D+W, own cache key) + "TB dots" sub-toggle, two MultiColoredLine series with step-expanded hinge+level data reproducing TV's right-endpoint coloring, dot scatter overlay; carries #879's renderer lineage
- [Trading Indicator Library] 261-880_DOCS-INDICATOR-LIB: #879 + #880 CODE-REVIEWs (both PASS) + #910 UAT (Complete) + IMPL/TEST plans synced to as-built armed-state dots and two-series renderer
- [Trading Indicator Library] 261-273_SHARED-IMPL-INDICATOR-LIB: Land rb-st-std-dev-lines.pine Pine export — referenced by Topic #261, copied from sibling rb-ps project (checkpoint)
- [Trading Indicator Library] 261-311_SHARED-IMPL-INDICATOR-LIB: Land rb-st-zones.pine Pine export — referenced by Topic #261, copied from sibling rb-ps project (checkpoint)


## [2026-10-07]

### Added
- [Robinhood MCP] 657-813_FE-IMPL-RH-MCP: executeTools batch client + portfolio fan-out — one /batch request per phase per account, ordered per-item results, toolError gates, flat 90s timeout
- [Robinhood MCP] 657-813_DOCS-RH-MCP: #813 code review (PASS, 2 rounds) + #900 UAT (Complete)
- [Robinhood MCP] 657-809_BE-IMPL-RH-MCP: POST /batch — shared-session sequential tool execution with ordered per-item results, 20-call cap, 75s budget, session-failure envelope
- [Robinhood MCP] 657-809_DOCS-RH-MCP: #809 code review (PASS) + #893 UAT (Complete)
- [Navigation and Workflows] 625-853_FE-IMPL-WORKFLOWS: rs-header page-identity zone — icon+title after brand via NavigationEnd + pathFromRoot + resolvePageInfo; wordmark collapses <720px
- [Navigation and Workflows] 625-853_DOCS-WORKFLOWS: #853 review (PASS, 2 rounds) + #868 UAT (Complete — 8/8 incl. signed-out/narrow-viewport/icon-glyph checks)
- [Navigation and Workflows] 625-852_FE-IMPL-WORKFLOWS: PAGE_INFO page-identity registry (title + icon, Record<AppRoutes> exhaustive) + resolvePageInfo longest-prefix/normalized lookup + Route.title wired on all 38 leaf routes — tab titles flow from the registry via TitleStrategy
- [Navigation and Workflows] 625-852_DOCS-WORKFLOWS: #824 PRD + #837 IMPL/TEST + #852 review (PASS, 2 rounds) + #859 UAT (Complete — tab titles user-verified on dev server)
- [Robinhood MCP] 657-810_BE-IMPL-RH-MCP: rhApi CORS layer — shared ST_ALLOWED_ORIGINS allowlist + cors middleware w/ maxAge 86400, preflights answer before the auth/KMS handler build
- [Robinhood MCP] 657-810_FE-IMPL-RH-MCP: env-driven rhApiBaseUrl (prod calls the cloudfunctions.net URL — App Hosting has no rewrite support) + Firebase ID-token attach on listTools/executeTool/reauthenticate
- [Robinhood MCP] 657-810_DOCS-RH-MCP: #810 review (PASS, 3 rounds) + #857 UAT (live CORS matrix verified; prod-portfolio scenario pending post-push smoke)
- [On-demand Screenshot Capture] 746-844_SH-IMPL-SCREENSHOT: CaptureChartSpec.groupId (campaign root → {symbol}/{groupId}/ path level) + PositionType strategy tags (vertical-debit-spread/calendar/option-single) + group-segment sanitizer
- [On-demand Screenshot Capture] 746-844_BE-IMPL-SCREENSHOT: captureChartSnapshot parses groupId + enum-membership positionType + grouped-path verify script (12/12 vs real bucket)
- [On-demand Screenshot Capture] 746-844_DOCS-SCREENSHOT: #826 PRD (approved) + IMPL/TEST plans + #844 CODE-REVIEW (PASS) + #858 UAT (Complete)
- [Trading Indicator Library] 261-869_FE-IMPL-INDICATOR-LIB: computeZigZagAnchorEvents — every ZigZag anchor incl. later-replaced ones with its confirmation bar (pivot bar + rightDepth), via one pivot walk shared with computeZigZagPivots (output unchanged; 10,240-combination equivalence check vs previous implementation)
- [Trading Indicator Library] 261-869_DOCS-INDICATOR-LIB: ST Anchored VWAP PRD (approved) + FE/SHARED IMPL/TEST plans + #869 CODE-REVIEW (PASS) + #882 UAT (Complete) + Anchored VWAP / Anchor Pivot / Confirmation Bar / History Window glossary terms
- [Trading Indicator Library] 261-870_FE-IMPL-INDICATOR-LIB: computeAnchoredVwap — Anchored VWAP segments for two retracement scales: lines drawn from each anchor's confirmation bar (VWAP accumulating from the pivot bar), handed off on the next same-side anchor's confirmation bar, replaced anchors drawn, hlc3 x volume with flat-carry and a pivot-bar seed, History Window in both modes (per scale, both sides combined); 42 tests incl. an independent direct-summation reference, the T1 anchor events as oracle and a no-lookahead property
- [Trading Indicator Library] 261-870_DOCS-INDICATOR-LIB: #870 CODE-REVIEW (PASS) + #891 UAT (Complete) + PRD story 6 clarification (line content vs History Window)
- [Trading Indicator Library] 261-876_BE-IMPL-INDICATOR-LIB: computeStTriggerBands engine (body-based length-3 Donchian bands + long/short pullback, pullback-state and breakout flags) with 21 unit tests, SPY/AAPL real-data verify script (18/18) and TradingView export parity script (490 AAPL daily bars, bands + 4 flags identical)
- [Trading Indicator Library] 261-876_DOCS-INDICATOR-LIB: ST Trigger Bands PRD (approved, indicator-only) + BE/FE IMPL/TEST plans + #876 CODE-REVIEW (PASS) + #881 UAT (Complete)
- [Trading Indicator Library] 261-877_BE-IMPL-INDICATOR-LIB: Trigger Bands in the indicator-series callable - TriggerBandsPoint (bands + six pullback/breakout flags), pullback and breakout dot markers (version TB), D/W/M series independent of the 30-bar gate, opt-in via IndicatorFamily.TRIGGER_BANDS (default response unchanged), filterResponse extracted to a pure module; 14 integration tests + real-data verify script (21/21)
- [Trading Indicator Library] 261-877_DOCS-INDICATOR-LIB: #877 CODE-REVIEW (PASS) + #894 UAT (Complete) + BE plan updates
- [On-demand Screenshot Capture] 746-845_BE-IMPL-SCREENSHOT: captureLifecycleEvent intake — transactional pending→captured ledger on the carrier doc's capturedEvents map, await-capped (10s) executeCaptureChart, st-screenshots index at {groupId}-{refId}-{event}; failed markers retryable, nothing propagates to the order path
- [On-demand Screenshot Capture] 746-845_DOCS-SCREENSHOT: #845 CODE-REVIEW (PASS — undefined-groupId index write fixed in-loop) + #883 UAT (Complete)
- [On-demand Screenshot Capture] 746-846_BE-FE-IMPL-SCREENSHOT: shared lifecycle-tracking contracts (CapturedEventEntry, LifecycleCarrier, ScreenshotIndexEntry, OrderIntentTrackingFields) as the single FE+BE source; tracking.ts carriers + anchored doc paths + intent tracking I/O behind a narrow TrackingDb seam (undefined-key strip before merge-set); BaseOrderTicket extends OrderIntentTrackingFields; Collection.ST_SCREENSHOTS (restored — dropped by af900f68)
- [On-demand Screenshot Capture] 746-846_DOCS-SCREENSHOT: #846 CODE-REVIEW (PASS — explicit-undefined tracking write fixed in-loop) + #896 UAT (Complete) (restored — dropped by af900f68)
- [On-demand Screenshot Capture] 746-847_BE-IMPL-SCREENSHOT: lifecycle hooks at the ledger seams — onTradeLifecycle dep on LedgerDeps fired post-commit (applyEntryFill/applyPendingFill → order-filled; applyExitFill → position-closed), markPositionSettled position-closed on terminal statuses; screenshot-lifecycle.ts (positionTypeForLegs, cohort/position group roots, lazy-loaded swallow-and-log hook, ledgerDepsWithCapture wiring); 14 tsx tests
- [On-demand Screenshot Capture] 746-847_DOCS-SCREENSHOT: #847 CODE-REVIEW (PASS) + #899 UAT (Complete)
- [On-demand Screenshot Capture] 746-848_BE-IMPL-SCREENSHOT: lifecycle-capture verify script — seeds a scratch carrier and drives captureLifecycleEvent through real prod seams (Firestore txns + bucket writes); 24-check ledger contract incl. dedup rerun no-op; FIREBASE_CONFIG seeded for local default-bucket access; run-all + README + guide registered
- [On-demand Screenshot Capture] 746-848_DOCS-SCREENSHOT: #848 CODE-REVIEW (PASS) + #903 UAT (Complete)
- [Portfolio Dashboard] 219-885_SHARED-IMPL-PORTFOLIO: BrokerOrder gains verbatim timeInForce/marketHours — normalizeOrder parses time_in_force/market_hours (absent → undefined) + specs
- [Portfolio Dashboard] 219-885_FE-IMPL-PORTFOLIO: EquityTimeInForce/EquityMarketHours unions on BaseOrderTicket + StopOrderParams threaded through stop builders (gtc/regular_hours defaults) + buildStopLossUpdateTicket (stop_loss_update sourceRef) + toEquityTimeInForce/toEquityMarketHours narrowing helpers
- [Portfolio Dashboard] 219-885_DOCS-PORTFOLIO: Update Stop Loss PRD (#832) + IMPL/TEST plans (#861) + #885 CODE-REVIEW (PASS) + #895 UAT (Complete) + Update Stop / Trailing Stop / Water Mark / Trail Distance glossary terms
- [Gallery Order Ticket View] 743-820_FE-IMPL-GALLERY-VIEW: flat 'None' grouping — GroupDimension sentinel (getGroupKey throws on it), facade flatCards sorted market-cap desc, Sunk cards still pinned in the Sunk expando below the flat grid
- [Gallery Order Ticket View] 743-838_FE-IMPL-GALLERY-VIEW: store seams — stale-response guard on loadSymbolsWithSignals (run-switch mid-fetch can't clobber the new run), failed symbol-history loads no longer cache [] (refresh retries), ui-store chartTimeframe + resync tick, card-chart cacheEpoch dropping stale writes
- [Gallery Order Ticket View] 743-860_FE-IMPL-GALLERY-VIEW: GalleryChartMountQueueService — one chart mount per requestAnimationFrame, FIFO, dead grants skipped free, re-entrant/throwing grants can't strand the queue; card-chart mounts grant-gated on inWindow+bars+no-error (fixes the 16-card flat-page hang)
- [Gallery Order Ticket View] 743-819_FE-IMPL-GALLERY-VIEW: card chart D/W toggle + per-card override + header resync, labeled Trade/Reject/Paper/Chart toolbar, meta rows incl. price+day-change before exchange, leaf computeds killing the cross-symbol re-render storm, flat-grid render, symbol overlay in the chart cell
- [Gallery Order Ticket View] 743-819_DOCS-GALLERY-VIEW: CODE-REVIEW docs for #819/#820/#838/#860 (all PASS) + UAT sections F/H/M in the accumulating doc + #819 task UAT (QA #840/#841/#856/#865 all PASS)

## [2026-10-06]

### Added
- [Gallery Order Ticket View] 743-756_FE-IMPL-GALLERY-VIEW: Per-symbol GalleryCardChartStore (daily bars + symbol-data version cache, IndicatorSeriesStore warm with quick-charts filter keys) + LocalBarReadService.getSymbolDataVersion$
- [Gallery Order Ticket View] 743-756_FE-IMPL-GALLERY-VIEW: GalleryCardChartComponent — full quick-charts daily stack (trend bands/strength, zone V1/V2, weekly HTF window, strategy dots) + card-occurrence price-pane dots; 40-bar log-scale cell, no chrome
- [Gallery Order Ticket View] 743-756_FE-IMPL-GALLERY-VIEW: Card chart cell @defer (on viewport; prefetch on idle) + page idle prefetch of visible card symbols; flex-chart --fc-min-height override; jsdom IntersectionObserver stub
- [Gallery Order Ticket View] 743-756_DOCS-GALLERY-VIEW: #756 code review (PASS, remediation round) + #817 UAT (Complete — C1-C4, C6 user-verified; C5 removed as impossible) + IMPL doc updated to shipped design + newest-first UAT section convention
- [On-demand Screenshot Capture] 746-771_BE-IMPL-SCREENSHOT: MIN_CAPTURE_WIDTH/HEIGHT spec floor + clip-id regression test
- [On-demand Screenshot Capture] 746-771_FE-IMPL-SCREENSHOT: Per-interval variant re-renders (fixes failed-precondition on unequal bar counts), placeholder-not-banner on thin data, takeUntilDestroyed + defer() hardening
- [On-demand Screenshot Capture] 746-771_DOCS-SCREENSHOT: #771 code review (PASS, remediation round) + #822 UAT (Complete — 9/9 user-verified) + IMPL/TEST doc drift fixes
- [On-demand Screenshot Capture] 746-770_BE-IMPL-SCREENSHOT: renderOnly contract flag (default true, skips rasterize + GCS writes), geometry-scoped SVG clip ids fixing cross-SVG pane bleed, shared capture geometry constants
- [On-demand Screenshot Capture] 746-770_FE-IMPL-SCREENSHOT: /dev/screenshot playground — authGuarded lazy route, spec form → captureChartSnapshot → inline SVG artifacts + paths, Store-to-GCS gate, width variants + last-15 zoom via re-render, stale-response guard (incl. #771 in-place work)
- [On-demand Screenshot Capture] 746-770_DOCS-SCREENSHOT: #770 code review (PASS, remediation round) + #818 UAT (Complete — 7/7 user-verified)
- [Robinhood MCP] 657-805_CONFIG-IMPL-RH-MCP: rh-agent-credentials explicit deny in firestore.rules (read/write: if false under root default-deny; deployed); KMS key + IAM + RH_CREDENTIAL_KEY_NAME/RH_OWNER_UID provisioning verified live (13/13)
- [Robinhood MCP] 657-805_DOCS-RH-MCP: #805 code review (PASS) + #816 UAT (Complete, 6/6) + KMS rotation-vs-destroy semantics fix in the credentials primer
- [Robinhood MCP] 657-806_BE-IMPL-RH-MCP: upload-rh-credential CLI + upload-credential-bundle core (seed/--replace CAS, full-field round-trip check, structural-only evidence) + live verify script + describeBundle shared redaction; production rh-agent-credentials/bundle seeded at revision 1
- [Robinhood MCP] 657-806_DOCS-RH-MCP: #806 code review (PASS, remediation round) + #825 UAT (Complete — 8/8 incl. live-doc seed guard + token hygiene) + verify guide
- [Robinhood MCP] 657-807_BE-IMPL-RH-MCP: Shared /api/rh dispatch — route table extracted to api-shared/ (tools list, tool POST, reauth; pre-parsed req.body for onRequest, 413 without socket destroy, null-body 400); local observation API delegates with loopback guard + 90s timeout
- [Robinhood MCP] 657-807_BE-IMPL-RH-MCP: rhApi onRequest (us-central1, 120s, 512MiB, concurrency 8) — Firebase verifyIdToken + RH_OWNER_UID gate (401/403 before dispatch), KMS/Firestore credential repository, structural rh_api_call/rh_api_auth_reject audit, REAUTHORIZATION_REQUIRED reauth route
- [Robinhood MCP] 657-807_BE-IMPL-RH-MCP: Connect-path hardening — refresh CAS conflict adopts the concurrent winner's bundle (no stranded rotation), reloadBundle cache invariant, wrapped reload errors; 30s connect timeout closes late sessions; fetchFn test seam
- [Robinhood MCP] 657-807_DOCS-RH-MCP: #807 code review (PASS, 2 rounds — CAS race + orphan-close remediated) + #833 UAT (Complete — 6/6 live scenarios incl. non-owner 403 + log hygiene) + verify guide; 13-test cloud suite + 48/48 surface green

### Changed
- [Gallery Order Ticket View] 743-756_FE-REFACTOR-GALLERY-VIEW: ohlcToPriceBar hoisted to shared savant-trader utils; chart.service maps via it (dedupe for card-chart store)


## [2026-10-05]

### Added
- [On-demand Screenshot Capture] 746-769_BE-IMPL-SCREENSHOT: PNG rasterization in captureChartSnapshot — @resvg/resvg-js@2.6.2 via font.fontFiles + loadSystemFonts:false over bundled Roboto 400/500/700 (Apache-2.0, LICENSE vendored); .png sibling per .svg at the same path stem, image/png contentType, artifacts[].pngPath + interleaved paths; --external:@resvg/resvg-js build flag; 6 rasterizer + 48 callable specs; live verify 17/17
- [On-demand Screenshot Capture] 746-769_DOCS-SCREENSHOT: #769 code review (PASS, 1 remediation round) + UAT (Complete — incl. manual PNG visual check)
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: Card + sink model — GalleryCard status/allRejected/actionedAt/ticket; deriveCardStatus precedence (watched > rejected > ticket lifecycle); findCardTickets canonical decision-id matching (run/side/occurrence-scoped, legacy ids, decisionIds:[] fallback); allRejected verdict over the full occurrence set pre-timeframe-trim; isSunkCard + pinned Sunk group ordered by actionedAt desc
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: GalleryCardActionsService — tradeCard/paperCard/rejectCard/openTicketDialog with busyCardKeys in-flight guards; stale-state recheck inside busy window (STAGED reopens, non-staged bails); rejected occurrences excluded from staged decisionIds; friendly snackbars
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: Facade pared to view-model seam (actionContext computed); page wires actions service + actionBusy; GalleryTicketDialogComponent MatDialog host (tradingConfig via MAT_DIALOG_DATA, closes on broker/paper-accepted only); .gallery-page height via --header-height var
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: Card toolbar — labeled ghost chips (Trade primary / Reject·Restore / Paper / disabled Chart stub); status chip title-cased; ticketLine formatter ($-notional vs qty×limit); per-button disabled + actionBusy through gallery-group; sunk dimming; 1px-border chart placeholder
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: Order-ticket store — stageTicketAndWait pessimistic persist; sendTicketToPaper shared transaction (source-state re-read + eligibility guard, transient SUBMITTING, revert-before-persist); loadTickets preserves local SUBMITTING/PAPER over stale STAGED
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: Ticket paths — editedPartial shared helper; onAcceptAsPaper persists edits before confirm dialog + send (acceptingPaper spans the save window); order.component bulk paper delegates to store path; dead acceptAsPaper + dead injections removed
- [Gallery Order Ticket View] 743-755_FE-IMPL-GALLERY-VIEW: signal-order-staging.util — DEFAULT_DOLLAR_AMOUNT const (replaces ?? 100s) + quantity-based whole-share ticket shape; signal-review facade consumes it
- [Gallery Order Ticket View] 743-755_DOCS-GALLERY-VIEW: #755 code review (PASS, 4 rounds) + UAT A1–A11 + refinement (Complete) + IMPL/TEST/CONTEXT updates
- [Robinhood MCP] 657-684_BE-IMPL-RH-MCP: Read-only sweep captures — 235 redacted response files under docs/topics/657-rh-mcp/captures/ (204 ok / 28 err / 1 declined mutation + drift + tools/list meta)
- [Robinhood MCP] 657-684_BE-IMPL-RH-MCP: Sweep manifest grown to 233 gated probes across 54 tools + rh-mcp-runner-683.ts verify-script latent-bug fix (prompt-by-type, missing env vars) + rh-mcp-runner-683.md dead-link fix
- [Robinhood MCP] 657-684_BE-DOCS-RH-MCP: TEST-doc sweep results, #684 code review (PASS, 1 remediation round), #797 UAT (QA PASS)
- [Robinhood MCP] 657-804_BE-REFACTOR-RH-MCP: Canonical credential contract surface — CredentialCipher + typed error classes (conflict/busy/invalid-bundle/malformed-doc) in credential-repository.ts, shared parseBundle codec (ISO-8601 timestamp shape), env + portable repos migrated to canonical taxonomy/validation
- [Robinhood MCP] 657-804_BE-IMPL-RH-MCP: KmsCipher (CredentialCipher over Cloud KMS, fail-closed on unset RH_CREDENTIAL_KEY_NAME) + KmsFirestoreCredentialRepository — ciphertext-only doc at rh-agent-credentials/bundle, transactional revision CAS via CredentialDocStore port (real txn body unit-tested offline), @google-cloud/kms@6.2.0, 13 unit tests
- [Robinhood MCP] 657-804_BE-IMPL-RH-MCP: Live verify script rh-mcp-kms-repository-804.ts (scratch doc, refuses live path, exit 0/1/2) + run-all needsEnv gate + guide
- [Robinhood MCP] 657-804_DOCS-RH-MCP: Thread #795 PRD + BE/FE IMPL/TEST docs, KMS primer DESIGN doc, #804 code review (PASS, 2 rounds) + UAT (Complete — live round-trip deferred to #805)


- [Robinhood MCP] 657-688_BE-IMPL-RH-MCP: Discovery doc assembler — manifest × captures × live tools/list → canonical draft (lib + CLI, 12 unit tests wired into test:rh-agent-mcp-discovery; review remediations: ToolCatalogDrift import, full descriptions, unprobed-vs-missing messaging)
- [Robinhood MCP] 657-688_BE-DOCS-RH-MCP: Canonical discovery draft rh-mcp-tool-discovery-canonical-657-658-689.md (76 tools / 9 domains / 233 capture links / drift) + #688 code review PASS + #815 UAT QA PASS

## [2026-10-04]

### Added
- [Portfolio Allocation] 576-776_FE-IMPL-PORTFOLIO: Shared visual-language SCSS partial — feature-internal _pd-visual-language.scss with page-shell/content-column/header-bar/dense-table/state-block/error-banner mixins + $up/$down accents, all mat-sys tokens (dark-theme safe)
- [Portfolio Allocation] 576-776_DOCS-PORTFOLIO: Visual-consistency Thread docs — PRD (Approved), IMPL:FE, TEST:FE, code review (PASS), UAT (Complete)
- [Portfolio Allocation] 576-777_FE-IMPL-PORTFOLIO: Dashboard shell — header bar (icon + title + scoreboard + actions) and 1100px centered content column on _pd-visual-language mixins; account tabs → mat-button-toggle pill row; single section tab row (Equities/Options/Orders/History/Account) with per-pane scrolling
- [Portfolio Allocation] 576-777_FE-IMPL-PORTFOLIO: Header scoreboard with signal-order font treatment; dollar totals masked by default until opt-in eye toggle (localStorage-persisted); Allocations link in header + ← Portfolio back link on allocation page
- [Portfolio Allocation] 576-777_DOCS-PORTFOLIO: #777 code review (PASS) + UAT (Complete, round-2 redesign approved)
- [Signal Pipeline Maintenance] 433-433_FE-IMPL-SIGNAL-REVIEW: Signal-review UAT fix batch — pageInitializing loading gate (no empty-state flash), DAILY/LONG entry filter defaults, Signals {n} pill, expand-before-scroll prev/next into collapsed groups, scroll-to-top rows, ChartStore in-flight cancellation + 250ms load debounce (rapid-nav OOM); #755 staging-util extraction rides along (checkpoint)
- [Signal Pipeline Maintenance] 433-433_DOCS-SIGNAL-REVIEW: As-built signal-review page UAT — ~60 scenarios covering the current implementation incl. all fix-batch expectations (checkpoint)

- [On-demand Screenshot Capture] 746-765_SHARED-IMPL-SCREENSHOT: Screenshot capture contract types — canonical ChartInterval, CaptureInterval D/W subset, CaptureEvent, PositionType (stock), CaptureChartSpec/Artifact/Result, capture defaults (D+W, 30 bars, 'all' sentinel)
- [On-demand Screenshot Capture] 746-765_SHARED-IMPL-SCREENSHOT: Screenshot capture path + result builders — buildScreenshotStoragePath (st-trade-screenshots/, HHmmss never-overwrite, 6-char refId, empty-symbol throw) + buildCaptureChartResult (svg/paths derived from artifacts)
- [On-demand Screenshot Capture] 746-765_CONFIG-IMPL-SCREENSHOT: @screenshot-capture/{contracts,utils} aliases in root + functions tsconfigs and jest moduleNameMapper

### Changed
- [On-demand Screenshot Capture] 746-765_BE-REFACTOR-SCREENSHOT: indicator-computation.ts re-exports canonical ChartInterval (enum unified in shared/, identical wire values)
- [On-demand Screenshot Capture] 746-765_FE-REFACTOR-SCREENSHOT: indicator.types.ts re-exports canonical ChartInterval (fixes FE/BE enum duplication)
- [On-demand Screenshot Capture] 746-765_DOCS-SCREENSHOT: Topic docs — PRD, BE-SH + FE IMPL/TEST, code review (PASS, 2 rounds), UAT (Complete)

### Added
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: Shared helpers — signalsBySymbolForRun/hasPendingRunHistory run-history accessors, marketCapTierRank export (Object.hasOwn), fillSignalClosePrices
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: SymbolHistoryStore — fills missing signal closePrice from the firing bar's close (backend never wrote `close`; fixes signal-review's signalPrice anchor too)
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: GalleryUiStore — page-local timeframe/direction/list/sort state
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: Card aggregation utils — one card per symbol+side, D/W merge, opposite directions two cards; canonical list filter; sector/market-cap/list sorts
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: GalleryFacade — latest-completed-run resolution + eager loads; init gating covers history fan-out (no empty flash)
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: Gallery page — header filters/sort, responsive card grid, loading/error/empty/filtered-empty states
- [Gallery Order Ticket View] 743-754_FE-IMPL-GALLERY-VIEW: Lazy dev/gallery route under authGuard (promotion to trading/gallery is #762)
- [Gallery Order Ticket View] 743-754_DOCS-GALLERY-VIEW: Topic docs — PRD, IMPL, TEST, ADR-009, code review (PASS, 2 rounds), UAT (Complete); AGENTS.md hierarchy-display convention
- [Gallery Order Ticket View] 743-783_FE-IMPL-GALLERY-VIEW: Grouping model — GalleryUiStore groupDimension + expandedGroups (collapsed default) replace sort/groupBy, entry defaults Daily+Long+PRIMARY+Sector; groupGalleryCards util (sector/industry/market-cap, (Unknown) last, within-group marketCap desc); sort API removed
- [Gallery Order Ticket View] 743-783_FE-IMPL-GALLERY-VIEW: GalleryGroup component — expando panel with "N signals" + D/W + long/short count chips (signal-review conventions)
- [Gallery Order Ticket View] 743-783_FE-IMPL-GALLERY-VIEW: Page wiring — "Group" select replaces Sort, expand/collapse-all icon button, flat grid → grouped panel stack
- [Gallery Order Ticket View] 743-783_DOCS-GALLERY-VIEW: #783 code review (PASS, 1 round + post-review tweaks) + UAT scenarios G1–G8 (Complete) + IMPL Phase 1b updated to shipped design
- [Flex Chart Visual Polish] 213-731_FE-IMPL-SAVANT-TRADER: Add ±50 visible-bar controls to the quick-charts daily chart — −50/+50 buttons in the Daily label row, floor 30 / ceiling = loaded bars; includes 250ms symbol-change load debounce (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-REFACTOR-FLEX-CHART: Remove theme/scale-math re-export shims — deleted flex-chart/chart-theme.ts, strategies/log-transform.ts, strategies/price-format.ts; all consumers import @flex-chart/theme and @flex-chart/scale-math directly; specs moved to shared/ beside their modules (checkpoint)

### Added
- [On-demand Screenshot Capture] 746-766_SHARED-IMPL-SCREENSHOT: Canonical shared/ chart theme + scale math (CHART_PALETTES, log/linear ticks) + @flex-chart/* aliases in both tsconfigs and jest
- [On-demand Screenshot Capture] 746-766_BE-IMPL-SCREENSHOT: Server-side SVG renderer — ChartRenderModel → deterministic SVG (panes, per-kind series, windows layers, header metadata, data-* crop attributes); 39 specs + verify script (9 checks)
- [On-demand Screenshot Capture] 746-766_DOCS-SCREENSHOT: #766 code review (PASS, 2 rounds) + UAT (Complete)
- [On-demand Screenshot Capture] 746-767_SHARED-IMPL-SCREENSHOT: shared/flex-chart-indicator-visuals.ts — canonical ST indicator visual vocabulary (zone/uptick/signal-dot/TS/std-dev/band/HTF-window constants); capture default dimensions moved to contracts
- [On-demand Screenshot Capture] 746-767_BE-IMPL-SCREENSHOT: Chart data assembler — getCachedBars → computeSymbolIndicatorSeries → render model with FE parity (z-order, pane gating, std-dev lines/fills via real computation, HTF window shading); 24 specs incl. positional FE std-dev parity + real-data verify (20 checks)
- [On-demand Screenshot Capture] 746-767_DOCS-SCREENSHOT: #767 code review (PASS, 2 rounds) + UAT (Complete)

### Changed
- [On-demand Screenshot Capture] 746-766_FE-IMPL-SCREENSHOT: flex-chart chart-theme/log-transform/price-format converted to shared/ re-export shims (drift impossible by construction)
- [On-demand Screenshot Capture] 746-767_FE-IMPL-SCREENSHOT: 10 FE indicator/converter files migrated to the shared visual vocabulary — FE changes propagate to server captures by construction

### Added
- [On-demand Screenshot Capture] 746-768_SHARED-IMPL-SCREENSHOT: symbolPathSegment + MAX_CAPTURE_DIMENSION (4096) shared contract additions
- [On-demand Screenshot Capture] 746-768_BE-IMPL-SCREENSHOT: captureChartSnapshot onCall — auth-gated spec validation → assemble → render → SVG writes to st-trade-screenshots/ in the default bucket; InsufficientBarsError → failed-precondition; 47 specs + real-GCS verify (14 checks)
- [On-demand Screenshot Capture] 746-768_DOCS-SCREENSHOT: #768 code review (PASS, 2 rounds) + UAT (Complete)

## [2026-10-01]

### Added
- [Paper Trading Infra] 553-724_BE-IMPL-PAPER-TRADING: Engine settlement parity — expired legs now settle on `expiration <= runDate` (missed nights retry instead of zombifying); shared `getUnderlyingCloseOnOrBefore` walks back to the last trading-day close (weekend/holiday expirations), floored at the position open date; ITM legs refuse worthless settlement when no brokerage checker is wired; `markPositionSettled` tightened to OPEN-only; orphaned `settlement-pass.test.ts` registered
- [Paper Trading Infra] 553-724_DOCS-PAPER-TRADING: Code review (PASS, 2 rounds) + UAT (Complete — automated evidence; manual pass deferred to the strategy-builder UI) for #724
- [Robinhood MCP] 657-683_SHARED-IMPL-RH-MCP: toolError on ToolExecutionSuccess — envelope-level isError surfaced separately (parsed can't see it when error text is JSON); executor + adapter propagate; listOrders options declare `since`
- [Robinhood MCP] 657-683_BE-IMPL-RH-MCP: Manifest-driven probe runner — sequential execution, read pacing/backoff/retry-prompts, per-call mutation gate (no bypass, re-gate on retry), post-mutation settle poll, redacted+env-scrubbed atomic captures, `--only/--group/--from/--dry-run` CLI; loader gains settle-args schema validation, orders-tool settle convention, pending-state vocabulary; 118-spec suite + 6-check offline verify
- [Robinhood MCP] 657-683_DOCS-RH-MCP: Probe-runner code review (PASS, 21 rounds) + UAT (Complete — live read probe, gate decline, flag matrix) + manifest settle args + captures + verify wiring
- [Signal Pipeline Maintenance] 433-438_FE-IMPL-SIGNAL-REVIEW: Batch A — #717 requeue/modify regenerates burned refId (no more RH 409) + terminal rows get Requeue/dismiss; #719 removing a ticket clears all its occurrence decisions (signalContext.decisionIds; canonicalizes legacy ids) so the Accept toggle un-checks; #723 shared ticketCostBasisPrice — limit price vs live quote, live recalc, sell rows labelled Proceeds; #707 header cash nets resting limit-buy notional; #709 staged-only checkboxes + Select all/Clear + sequential Send-N-to-paper with in-flight SUBMITTING guard, per-ticket errors, summary counts
- [Signal Pipeline Maintenance] 433-438_DOCS-SIGNAL-REVIEW: Batch A code review (PASS, converged) + UAT (Complete — scenario 1 FAIL→fixed for multi-decision bug, 2–22 user-approved) + inventory promotions
- [Navigation and Workflows] 625-700_FE-IMPL-WORKFLOWS: NavSection + NAV_SECTIONS in PRD group order — NAV_MENU_ITEMS now derived flat; NavItem slimmed to name/text/href; dead AppRoutes members, topnav mixins, and .global-topnav-menu-css removed; nav-sections spec
- [Navigation and Workflows] 625-700_FE-DOCS-WORKFLOWS: Code review (PASS) + UAT (Complete, 10 scenarios) for #700
- [Navigation and Workflows] 625-625_DOCS-WORKFLOWS: Topic rename sweep — "Trading Workflows"→"Navigation and Workflows" across doc headers + PRD titles; commits previously-untracked #648/#655 docs
- [Navigation and Workflows] 625-701_FE-IMPL-WORKFLOWS: Sidenav grouped rendering + auth gating — NAV_SECTIONS render as labeled groups gated on AuthStore.isAuthenticated; signed-out menu shows Log in/Sign up only; nav items now real buttons; SIGNED_OUT_SECTIONS + unguarded-href invariant + CoreComponent navigate-wiring specs (#740 rides along)
- [Navigation and Workflows] 625-701_FE-DOCS-WORKFLOWS: Code review (PASS, 2 rounds converged) + UAT (Complete, 10 scenarios user-executed) for #701
- [Flex Chart Visual Polish] 213-731_DOCS-FLEX-CHART: Add PRD for flex-chart visual polish (checkpoint)
- [Flex Chart Visual Polish] 213-731_DOCS-FLEX-CHART: Add implementation and test plans (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-IMPL-FLEX-CHART: Add chart theme palette and appearance support (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-IMPL-FLEX-CHART: Extend FlexChartConfig for appearance, visibleBars, mainPanePercent (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-IMPL-FLEX-CHART: Wire theme palette into flex-chart component (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-IMPL-FLEX-CHART: Implement configurable main/lower pane split (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-BUG-FLEX-CHART: Anchor Category axis and prevent phantom bars (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-IMPL-FLEX-CHART: Add right margin and visibleBars handling (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-IMPL-FLEX-CHART: Apply palette slots to indicator defaults (checkpoint)
- [Flex Chart Visual Polish] 213-731_FE-IMPL-SAVANT-TRADER: Adopt flex-chart config changes across consumers (checkpoint)
- [Flex Chart Visual Polish] 213-731_FE-IMPL-SAVANT-TRADER: Enable signal dots and trend riders by default in sandbox (checkpoint)
- [Flex Chart Visual Polish] 213-731_FE-IMPL-SAVANT-TRADER: Add indicator-converter unit tests (checkpoint)
- [Flex Chart Visual Polish] 213-731_SHARED-BUG-FLEX-CHART: Keep price as the Category-axis anchor when Trend Bands is off (checkpoint)
- [Flex Chart Visual Polish] 213-731_FE-IMPL-SAVANT-TRADER: Wire backend signal dots and Trend Rider dots into the flex-chart sandbox (checkpoint)
- [Flex Chart Visual Polish] 213-731_FE-IMPL-SAVANT-TRADER: Log swallowed bar-load errors in ChartService (checkpoint)

### Changed
- [Navigation and Workflows] Topic #625 renamed from "Trading Workflows" (2026-10-01) — issue title, all `**Topic:**` doc headers, PRD title subtitles, and CONTEXT.md reference updated; `WORKFLOWS` domain label, `625-workflows/` dir, and `trading-workflows` slugs unchanged. Prior changelog entries retain the `[Trading Workflows]` tag as shipped

## [2026-09-30]

### Added
- [Paper Trading Infra] 553-668_BE-IMPL-PAPER-TRADING: Terminal-guard seeding + instance governingVariant resolution — seedVariantRuns rejects non-terminal/'none'/unparseable governing keys; strategy launches honor the stored trailing-{pct} (warn + trailing-8 fallback); no shadow runs
- [Paper Trading Infra] 553-668_FE-IMPL-PAPER-TRADING: Builder governing select — trailing-stop only per US4 ('none' removed, default 8%, range validation, ineligible stored keys coerce to default on edit)
- [Paper Trading Infra] 553-668_SHARED-IMPL-PAPER-TRADING: Governing-eligibility contracts — NONE_VARIANT_KEY + shared isGoverningEligiblePct bound + governingVariant field on StrategyInstanceConfig
- [Paper Trading Infra] 553-668_DOCS-PAPER-TRADING: Trade-exits execution-fidelity amendments + code review (PASS, 4 rounds) + UAT (Complete) for #668
- [Paper Trading Infra] 553-669_BE-VERIFY-PAPER-TRADING: Trade-exits prod verify — 26-check composed script (prod seeding audit, instance-resolution round trips, seed guards, cancel/close guards) + guide + registered in both run-all runners; full paper-trading verify chain (561–669) registered
- [Robinhood MCP] 657-682_BE-IMPL-RH-MCP: Catalog drift check — live tools/list vs bundled catalog (structural schema diff, rename hints, name-collision detection) + refresh-tool-catalog writer; captures 00-drift.json + 01-live-tools-list.json; 25-case spec + 6-check offline verify
- [Robinhood MCP] 657-682_BE-CHORE-RH-MCP: Regenerate tool catalog from live — 49→76 tools (+27 new: crypto, alerts, SEC filings, politician trades, historicals, scanners)
- [Robinhood MCP] 657-682_DOCS-RH-MCP: Drift/live-list captures + 76-tool amendments to discovery PRD/IMPL/TEST + code review (PASS, 4 rounds) + UAT (Complete) for #682
- [Signal Pipeline Maintenance] 433-706_FE-IMPL-SIGNAL-REVIEW: Queue rows show anchor → live price → %Δ — signalPrice at generation ("At signal") → avg cost (FILLED only) → stop/limit; direction-colored %, line-2 badges, <1200px date hide, ≥$1000 whole-dollar
- [Signal Pipeline Maintenance] 433-706_DOCS-SIGNAL-REVIEW: Code review (PASS, 3 rounds) + UAT (PASS) for #706; inventory items 11–12 promoted (#717 ref_id requeue 409, #719 accept-toggle desync) + doc-header convention
- [Portfolio] 576-592_SHARED-IMPL-PORTFOLIO: bucketId attribution contract comment — ticket stores the bucket doc id directly; name-slug resolution dropped
- [Portfolio] 576-592_FE-IMPL-PORTFOLIO: bucketTargetWarnings — bucket over-target warn-not-block naming bucket/exposure/order cost/projected/target; buy-side only
- [Portfolio] 576-592_FE-IMPL-PORTFOLIO: AllocationStore.ensureAccount — load a non-selected account's buckets/stats for the order-ticket picker without stealing page selection
- [Portfolio] 576-592_FE-IMPL-PORTFOLIO: seedFromTicket$ — fill-time attribution by bucketId; txn verifies bucket exists/ACTIVE/same-account; linkKey = orderId; buy-only, no overwrite
- [Portfolio] 576-592_FE-IMPL-PORTFOLIO: reconcileTerminalStatuses seeds attribution on FILLED tickets carrying bucketId; sells/cancels never seed
- [Portfolio] 576-592_FE-IMPL-PORTFOLIO: Order-ticket bucket picker + read-only Signal row — optional, never gates submit; per-option [selected] binding; confirm-dialog warning-item styling hardened
- [Portfolio] 576-592_FE-CHORE-PORTFOLIO: drop unused DecimalPipe on allocation page
- [Portfolio] 576-592_DOCS-PORTFOLIO: PRD/IMPL amended to direct bucketId (no auto-stamp, no name resolution); attribution-lifecycle diagram; code review (PASS) + UAT (Complete, 8 scenarios) for #592
- [Trading Workflows] 625-702_FE-DOCS-WORKFLOWS: Code review (PASS, 1 round) + UAT (Complete, 11 scenarios) for #702

### Changed
- [Trading Workflows] 625-699_FE-IMPL-WORKFLOWS: Canonical route tree — AppRoutes renamed to domain-prefixed paths (portfolio, signals/runs|review|charts, trading/live|paper, options/*, analysis/swings, tools/account, dev/flex-chart); '/'→/portfolio landing + /signals & /options parent redirects; post-login lands on /portfolio; literal nav sweep + route-table spec (66 assertions)
- [Trading Workflows] 625-699_DOCS-WORKFLOWS: Journey navigation PRD + impl/test plans + code review (PASS) + UAT (Complete) for #699
- [Trading Workflows] 625-702_FE-IMPL-WORKFLOWS: Savant Trader header — slim 48px dark bar (brand renamed, refresh-time component + store deleted, dead select-stock-dialog service removed); global fullscreen toggle + floating reveal chevron in core shell; 16 hardcoded calc(100vh - 64px|4rem) sites swept to var(--header-height, 48px)

### Removed
- [Signal Pipeline Maintenance] 433-705_FE-IMPL-SIGNAL-REVIEW: Order queue cleanup — Paper status group + PAPER badge and SIG/POS/MAN source chips removed; selection clamps to next row after accept-as-paper
- [Signal Pipeline Maintenance] 433-705_DOCS-SIGNAL-REVIEW: Inventory promotion + code review (PASS) + UAT (Complete) for #705

### Fixed
- [Trading Workflows] 625-702_FE-BUG-WORKFLOWS: Signal Order + signal-action-report left UiStateService.fullscreen stuck true after navigation, hiding the shell header globally — both pages now reset on OnDestroy


## [2026-09-28]

### Added
- [Robinhood MCP] 657-681_BE-IMPL-RH-MCP: Probe manifest loader/validator — fail-closed mutation gate (definition flag OR static set), strict arg checks, $ENV placeholders, dry-run plan printer
- [Robinhood MCP] 657-681_DOCS-RH-MCP: Discovery PRD/IMPL/TEST + seed manifest + code review (PASS, 4 rounds) + UAT (Complete) + verify script (9/9) for #681
- [Paper Trading Infra] 553-667_BE-IMPL-PAPER-TRADING: Live-quote close — closePaperTrade callable (per-leg live marks → net order price, unavailable on miss, governing run finalized)
- [Paper Trading Infra] 553-667_DOCS-PAPER-TRADING: Prod verify (7/7 real quote round-trip) + code review (PASS, 2 rounds) + UAT (Complete) for #667
- [GitHub read-only issue UI] 619-697-715_SHARED-IMPL-DEV-TOOLS: stageOrdinal helper — single source for stage-ordinal derivation (tree chips + left-pane dots)
- [GitHub read-only issue UI] 619-697-715_FE-IMPL-DEV-TOOLS: Topic Viewer visual polish — 430px left pane, chip-free rows w/ stage dot, Topic: prefix strip, title ellipsis, stage-colored chips, depth guides, centered caret (touch-target bleed fix), context header, styled banners/empty states
- [GitHub read-only issue UI] 619-697-715_DOCS-DEV-TOOLS: Misc-fixes inventory (#713) + code review (PASS, 2 rounds) + UAT (Complete) for #715
- [GitHub read-only issue UI] 619-621-641_BE-IMPL-DEV-TOOLS: Deploy getLifecycleTree + GITHUB_READ_TOKEN secret + av-proxy-api whitelist (BE + FE mirror)
- [GitHub read-only issue UI] 619-621-641_DOCS-DEV-TOOLS: Code review (PASS) + UAT (Complete) for #641
- [GitHub read-only issue UI] 619-621-644_FE-IMPL-DEV-TOOLS: Topic Viewer route + nav — /tools/topic-viewer lazy route (auth-gated), nav entry, dev-lifecycle→topic-viewer rename
- [GitHub read-only issue UI] 619-621-644_DOCS-DEV-TOOLS: Code review (PASS, 2 iterations) + UAT (Complete) for #644
- [GitHub read-only issue UI] 619-621-643_FE-IMPL-DEV-TOOLS: Lifecycle viewer page + tree — repo picker, grouped topic list, expand/collapse tree, banners, empty states
- [GitHub read-only issue UI] 619-621-643_DOCS-DEV-TOOLS: Code review (PASS, 2 iterations) + UAT (Complete) for #643
- [Paper Trading Infra] 553-665_SHARED-IMPL-PAPER-TRADING: Trade-exits contracts — CANCELLED status, trailing-8 seeding defaults (no shadows), TERMINAL_VARIANT_FAMILIES, close/cancel callable shapes
- [Paper Trading Infra] 553-665_BE-IMPL-PAPER-TRADING: Cancelled stats exclusion + doc-userId owner resolution (governing closes now reach signal trades) + consumer re-baselines
- [Paper Trading Infra] 553-665_DOCS-PAPER-TRADING: Trade Exits PRD/IMPL/TEST docs, code review (PASS, 3 rounds) + UAT (Complete) for #665, contract verify script
- [GitHub read-only issue UI] 619-621-642_FE-IMPL-DEV-TOOLS: DevLifecycleService + LifecycleStore — callable wrapper, grouped topic sections, expansion-gated tree, stale-response guard
- [GitHub read-only issue UI] 619-621-642_DOCS-DEV-TOOLS: Code review (PASS, 2 iterations) + UAT (Complete) for #642
- [GitHub read-only issue UI] 619-621-640_BE-IMPL-DEV-TOOLS: getLifecycleTree callable — auth gate, repo validation, truncation-guard, grouping degrade, error mapping
- [GitHub read-only issue UI] 619-621-640_DOCS-DEV-TOOLS: Code review (PASS, 2 iterations) + UAT (Complete) for #640
- [Trading Workflows] 625-647_DOCS-WORKFLOWS: Workflow template + conventions — PRD/IMPL/TEST, conventions doc, code review (PASS, 2 rounds), UAT (Complete) for #647
- [Trading Workflows] 625-647_DOCS-WORKFLOWS: Workflow template conformance verify script (workflows-template-647.ts) + run-all/README registrations
- [GitHub read-only issue UI] 619-621-639_BE-IMPL-DEV-TOOLS: Lifecycle GraphQL fetch shell — paginated topic search, batched BFS, subIssues pagination, truncation counting, Status decode
- [GitHub read-only issue UI] 619-621-639_DOCS-DEV-TOOLS: Code review (PASS, 3 iterations) + UAT (Complete) for #639
- [Portfolio] 576-582-589_CONFIG-PORTFOLIO: Firestore rules get-vs-list split — txn id-probes (create/rename/attribution) no longer denied
- [Portfolio] 576-582-589_FE-IMPL-PORTFOLIO: Buckets tab — unified config+analytics table, create/edit/retire/delete dialogs (writes stay open until success), retired section, >100% warn
- [Portfolio] 576-582-589_DOCS-PORTFOLIO: Buckets-tab code review (PASS, 2 rounds) + UAT (Complete)
- [Portfolio] 576-582-590_FE-IMPL-PORTFOLIO: Positions tab — assign/move/unassign dialog, bulk select + Actions menu, single-txn batched writes, resting-order stub filter
- [Portfolio] 576-582-590_DOCS-PORTFOLIO: Positions-tab code review (PASS, 2 rounds) + UAT (Complete)

- [GitHub read-only issue UI] 619-621-637_SHARED-IMPL-DEV-TOOLS: Lifecycle tree contract + transforms — closed-label decode, node typing, tree assembly with subtree-max updatedAt, inventory-doc grouping
- [GitHub read-only issue UI] 619-621-637_DOCS-DEV-TOOLS: PRD + IMPL/TEST plans + code review (PASS, 4 iterations) + UAT (Complete) for #637
- [Swing Analysis Page] 594-509_FE-IMPL-SWING-ANALYSIS: Company info strip in page header — all profile fields inline, em-dash fallbacks, never blocks chart (tasks #507–509)
- [Swing Analysis Page] 594-509_FE-IMPL-SWING-ANALYSIS: Nav autocomplete picker — tracked-only, ticker + company-name match, commit/revert guards; settings-dialog free-text symbol input removed
- [Watchlist Management] 465-523-528_CONFIG-IMPL-WATCHLIST: Legacy bare-id symbol-list docs readable/deletable by authed users — lazy rekey support
- [Swing Analysis Page] 594-509_DOCS-SWING-ANALYSIS: QA PASS (#529) + UAT Complete for #507–509
- [Watchlist Management] 465-528_DOCS-WATCHLIST: Code review (PASS) + QA PASS (#532) + UAT Complete for #528

### Changed
- [Watchlist Management] 465-523-528_FE-IMPL-WATCHLIST: All list surfaces rewired to catalog computeds — SymbolListName/enum-era plumbing retired, role-aware untriaged, deleted-list filter fallback

### Fixed
- [Watchlist Management] 465-523-528_FE-IMPL-WATCHLIST: Triage chips render icons again (fiber_new/star/visibility/remove_circle_outline/trending_down/block/history) with per-list active colors — text-pill regression reverted

## [2026-09-27]

### Added
- [Swing Analysis Page] 594-609_FE-IMPL-SWING-ANALYSIS: Config sets + stricter save paths (set_ doc keys, paramsId rename passthrough, empty-input error)
- [Swing Analysis Page] 594-609_FE-IMPL-SWING-ANALYSIS: Store — SWING_PRESETS, runtime configEnabled flag, set ops (save/apply/clone-all/clear), batch removal
- [Swing Analysis Page] 594-609_FE-IMPL-SWING-ANALYSIS: Dialog two-list config manager — narrow active rows + per-row on/off, chart enable-filter
- [Swing Analysis Page] 594-609_DOCS-SWING-ANALYSIS: PRD/IMPL amendments + code review (PASS) + UAT (Complete)
- [Portfolio] 576-582-588_FE-IMPL-PORTFOLIO: Allocation page shell — /portfolio-allocation route + nav, account tabs (non-agentic flagged), header/subtabs, refresh; store selection-preservation
- [Portfolio] 576-582-588_DOCS-PORTFOLIO: Page-shell code review (PASS, 3 rounds) + UAT (Complete)
- [Swing Analysis Page] 594-608_FE-IMPL-SWING-ANALYSIS: Dialog compact control styling — inline label+input rows, compact inputs/buttons
- [Swing Analysis Page] 594-608_DOCS-SWING-ANALYSIS: Code review (PASS) + UAT (Complete)
- [Swing Analysis Page] 594-607_FE-IMPL-SWING-ANALYSIS: Dialog — two-list config manager (presets + saved library, active-row clone/remove/save-to-library); legacy snapshot store APIs removed
- [Swing Analysis Page] 594-607_DOCS-SWING-ANALYSIS: Code review (PASS, 5 rounds) + UAT (Complete)

## [2026-09-26]

### Added
- [Paper Trading Infra] 553-559-568_FE-IMPL-PAPER-TRADING: Strategy-builder governing-variant selector — family + param → BE-parseable keys, registry-driven options
- [Paper Trading Infra] 553-559-568_DOCS-PAPER-TRADING: Code review (PASS, 4 rounds — param validation, silent-error surface)
- [Paper Trading Infra] 553-559-569_FE-IMPL-PAPER-TRADING: Paper trading dashboard — account header, 5-dim group-by, cohort drill-down, per-scope equity curve
- [Paper Trading Infra] 553-559-569_DOCS-PAPER-TRADING: Code review (PASS, 2 rounds — caught Map/Object.entries production bug)
- [Paper Trading Infra] 553-559-567_FE-IMPL-PAPER-TRADING: Accept-as-paper on signal-order — PAPER status, confirm dialog paper mode, staged-signal gating
- [Paper Trading Infra] 553-559-567_FE-IMPL-PAPER-TRADING: Queue Paper group + teal PAPER badge; PAPER visible pre-RH-load; remove-skip guards cohort provenance
- [Paper Trading Infra] 553-559-567_DOCS-PAPER-TRADING: Code review (PASS, 4 rounds)
- [Paper Trading Infra] 553-559-566_FE-IMPL-PAPER-TRADING: PaperTradingService — five-callable wrapper + CallableName entries + service spec
- [Paper Trading Infra] 553-559-566_FE-IMPL-PAPER-TRADING: PaperTradingStore — account/trades/stats/variants state, groupTradesBy selectors, merge-vs-replace stats, 18 specs
- [Paper Trading Infra] 553-559-566_DOCS-PAPER-TRADING: Code review (PASS, 3 rounds)
- [Swing Analysis Page] 594-606_FE-IMPL-SWING-ANALYSIS: Store config library + always-N configs
- [Swing Analysis Page] 594-606_FE-IMPL-SWING-ANALYSIS: Retire saved-sets panel + dual-mode toggle
- [Portfolio] 576-582-586_SHARED-IMPL-PORTFOLIO: Owner-scoped allocation contracts — required userId on buckets + attributions
- [Portfolio] 576-582-586_SHARED-IMPL-PORTFOLIO: Anchored collection paths — portfolio/{buckets,attributions}/items
- [Portfolio] 576-582-586_CONFIG-IMPL-PORTFOLIO: @portfolio-allocation tsconfig/jest aliases
- [Portfolio] 576-585-586_CONFIG-IMPL-PORTFOLIO: Owner-scoped Firestore rules for allocation collections
- [Portfolio] 576-585-586_CONFIG-IMPL-PORTFOLIO: Composite indexes — items userId+accountNumber(+status)
- [Portfolio] 576-582-586_FE-IMPL-PORTFOLIO: Broker order legs + executions on the MCP client
- [Portfolio] 576-582-586_FE-IMPL-PORTFOLIO: MCP→domain allocation mappers (positions/fills, leg expansion, sell→close inference)
- [Portfolio] 576-582-586_FE-IMPL-PORTFOLIO: AllocationBucketService — txn-guarded CRUD, frozen slug ids
- [Portfolio] 576-582-586_FE-IMPL-PORTFOLIO: PositionAttributionService — atomic linkKey groups, ticket seeding, unassign
- [Portfolio] 576-582-586_FE-IMPL-PORTFOLIO: AllocationDataService — all-accounts list, snapshot/positions/fills seam
- [Portfolio] 576-582-586_DOCS-PORTFOLIO: Prod verify round-trip + code review (PASS) + UAT + anchored-collection doc sync
- [Portfolio] 576-582-587_SHARED-IMPL-PORTFOLIO: Shared buildEquityCurve + exported well-formed position guard
- [Portfolio] 576-582-587_FE-IMPL-PORTFOLIO: AllocationStore — account-scoped selectors, Unassigned/Cash pseudo-rows, write delegation
- [Portfolio] 576-582-587_DOCS-PORTFOLIO: Store code review (PASS) + UAT (Complete)
- [Swing Analysis Page] 594-605_FE-IMPL-SWING-ANALYSIS: st-swing-configs config library - slim docs, paramsId-keyed CRUD, showTriggerDots hashing
- [Swing Analysis Page] 594-605_CONFIG-IMPL-SWING-ANALYSIS: st-swing-configs security rules
- [Swing Analysis Page] 594-605_FE-IMPL-SWING-ANALYSIS: Prod verify script - st-swing-configs round-trip
- [Portfolio] 576-577-584_SHARED-IMPL-PORTFOLIO: Allocation rollup utils?" target/drift/warn predicates, position attribution join, FIFO realized P&L, computeBucketStats seam, cash residual + cashCheck; contracts gain netValue + linkKey
- [Portfolio] 576-577-584_DOCS-PORTFOLIO: Rollup-utils code review (PASS) + process diagrams + PRD/IMPL sync (cash-as-basis, atomic multi-leg)
- [Paper Trading Infra] 553-554-563_SHARED-IMPL-PAPER-TRADING: Exit-variant contract doc corrections (exit-event price bases, working-state conventions)
- [Paper Trading Infra] 553-554-563_BE-IMPL-PAPER-TRADING: Exit-variant registry — pure rules + typed params (initial/trailing/time-stop, limit-stddev stub)
- [Paper Trading Infra] 553-554-563_BE-IMPL-PAPER-TRADING: Ledger + repo seams — dedup + governing invariant, EXITED-terminal runs, adapter realized-P&L stats bridge
- [Paper Trading Infra] 553-554-563_BE-IMPL-PAPER-TRADING: Nightly exit-eval pass — governing close, shadow counterfactuals, backfill, mark-gap tolerance, orchestrator wiring
- [Paper Trading Infra] 553-554-563_BE-IMPL-PAPER-TRADING: Settlement run-finalization (intrinsic-value exit events) + PT market-date mark keys
- [Paper Trading Infra] 553-554-563_BE-IMPL-PAPER-TRADING: Exit-eval verification script (15 prod checks), guide, run-all wiring, settle-finalization checks in 562 verify
- [Paper Trading Infra] 553-554-563_DOCS-PAPER-TRADING: Exit-engine code review (PASS, 5 passes)
- [Paper Trading Infra] 553-554-564_SHARED-IMPL-PAPER-TRADING: Signal expression templates (LONG→csp/lc, SHORT→sc/lp), shadow-variant defaults, PaperTrade.expressionTemplate + userId, signal-order contract
- [Paper Trading Infra] 553-554-564_BE-IMPL-PAPER-TRADING: Pending-trade ledger seams — createPendingTrade (PENDING, no cash) + applyPendingFill (PENDING→OPEN atomic) + PaperTradeOverrides whitelist
- [Paper Trading Infra] 553-554-564_BE-REFACTOR-PAPER-TRADING: Canonical RH MCP response shapes (rh-mcp-shapes.ts); resolver + quote provider migrated — fixes nested instrument_id extraction
- [Paper Trading Infra] 553-554-564_BE-IMPL-PAPER-TRADING: paperSignalOrder callable (ticket provenance, acceptance-quote equity fill, cohort + PENDING fan-out, idempotent retry) + noon-PT expression-fill pass (chains→instruments→quotes→delta/DTE selection→OPEN)
- [Paper Trading Infra] 553-554-564_CHORE-PAPER-TRADING: Signal→paper prod verification script (16 checks), guide, run-all registration
- [Paper Trading Infra] 553-554-564_DOCS-PAPER-TRADING: Signal→paper code review (PASS, 4 rounds)
- [Paper Trading Infra] 553-554-565_SHARED-IMPL-PAPER-TRADING: Canonical EquityCurvePoint in shared/common.ts + getPaperStats scope semantics
- [Paper Trading Infra] 553-554-565_BE-IMPL-PAPER-TRADING: Generalized stats pass — all/inst/var/cohort/sig/sym rollups nightly post-settlement; tradeToPosition qty-aware premium fix
- [Paper Trading Infra] 553-554-565_BE-IMPL-PAPER-TRADING: listExitVariantConfigs registry defaults + key↔params cross-check
- [Paper Trading Infra] 553-554-565_BE-IMPL-PAPER-TRADING: Read callables — listPaperTrades, getPaperStats, getPaperAccount, listExitVariants
- [Paper Trading Infra] 553-554-565_CHORE-PAPER-TRADING: Read-APIs prod verification (20 checks, self-healing cleanup) + guide + run-all
- [Paper Trading Infra] 553-554-565_DOCS-PAPER-TRADING: Code review (PASS)
- [Swing Analysis Page] 594-595-594_DOCS-SWING-ANALYSIS: Re-parented swing-analysis docs from #261 to #594 — 34 docs moved to docs/topics/594-swing-analysis-page/ with renumbered prefixes, headers, and domain; TOPICS-INVENTORY.md grouped reference added (checkpoint)
- [Portfolio Allocation] 576-577-583_SHARED-IMPL-PORTFOLIO: Allocation bucket + attribution contracts and id builders — freeze-at-creation ids, slug-equality uniqueness, as-of rollups, 19 specs
- [Portfolio Allocation] 576-577-583_DOCS-PORTFOLIO: Allocation Manager PRD/IMPL/TEST docs + #583 code review (PASS, 4 rounds); AGENTS.md portfolio- prefix; CONTEXT.md Allocation Bucket term

## [2026-09-25]

### Added
- [Paper Trading Infra] 553-554-562_SHARED-REFACTOR-PAPER-TRADING: PaperTrade.legacyStatus for engine status round-trips
- [Paper Trading Infra] 553-554-562_BE-REFACTOR-PAPER-TRADING: Engine migration onto paper-trading collections — passes + repositories under engine/, trade+account atomic open/settle, idempotent migration script, 24-check prod verify
- [Paper Trading Infra] 553-554-562_CONFIG-REFACTOR-PAPER-TRADING: Firestore rules + composite index for paper-trading anchors
- [Paper Trading Infra] 553-554-562_FE-IMPL-PAPER-TRADING: Strategy builder persists instances to paper-trading/instances/items
- [Paper Trading Infra] 553-554-562_DOCS-PAPER-TRADING: Engine-migration code review (PASS, 5 passes) + verify guide
- [Paper Trading Infra] 553-554-561_SHARED-IMPL-PAPER-TRADING: PaperTrade.variantKeys denormalized for array-contains variantKey filtering
- [Paper Trading Infra] 553-554-561_BE-IMPL-PAPER-TRADING: Ledger core — 6-kind repository, transactional applyEntryFill/applyExitFill, real-prod verification script
- [Paper Trading Infra] 553-554-561_DOCS-PAPER-TRADING: Ledger-core code review doc (PASS, 2nd pass) + verify guide
- [Paper Trading Infra] 553-554-560_SHARED-REFACTOR-PAPER-TRADING: Shared ID segment formatters (YYMMDD/delta/DTE) extracted to shared/id-format.ts; strategy-instance-id consumes them
- [Paper Trading Infra] 553-554-560_SHARED-IMPL-PAPER-TRADING: Paper-trading record contracts (lifecycle-aggregate PaperTrade, discriminated PaperTradeLeg, variant runs), collection-path helpers, human-readable ID builders
- [Paper Trading Infra] 553-554-560_CONFIG-IMPL-PAPER-TRADING: @paper-trading/contracts + @paper-trading/ids path aliases for app, functions, and jest
- [Paper Trading Infra] 553-554-560_SHARED-IMPL-PAPER-TRADING: Permanent verification script + credential-free run-all skipping
- [Paper Trading Infra] 553-554-560_DOCS-PAPER-TRADING: PRD, SHARED/BE/FE impl + test plans, second-pass code review (PASS), AGENTS.md collection-layout exception

## [2026-09-24]

### Added
- [Flex Chart Maintenance] 468_FE-REFACTOR-FLEX-CHART: Shared LogScalePillComponent (power icons, aria-pressed, focus-visible) replaces 3 inline copies; flex-chart ResizeObserver dedupes on measured size
- [Flex Chart Maintenance] 468-538-547_FE-IMPL-FLEX-CHART: Signal-detail defaults to log scale + dot-indicator extras upsert by id (NG0955 fix)
- [Flex Chart Maintenance] 468-538-547_DOCS-FLEX-CHART: Code review doc for signal-detail rollout (PASS, 2nd pass)
- [Options Current Pricing] 486-502_FE-IMPL-OPTIONS: Contract hover popup + shared DelegatedCellHover controller (also ships in-session filters/picker/shading work nominally scoped to #503)
- [Options Current Pricing] 486-502_DOCS-OPTIONS: Code review doc (PASS, 2nd pass) + IMPL/TEST icon-hover updates
- [Options Current Pricing] 486-503_FE-IMPL-OPTIONS: Filter/header/date-controls + DTE-band column picker + absolute-from-baseline scroll sync (self-healing at boundaries, centered output re-anchors panes)
- [Options Current Pricing] 486-503_DOCS-OPTIONS: Code review doc (PASS, 2nd pass) + AS-BUILT for Topic #486
- [Flex Chart Maintenance] 468-538-546_FE-IMPL-FLEX-CHART: Swing-analysis header Log Y-axis pill wired to the chart config
- [Flex Chart Maintenance] 468-538-546_DOCS-FLEX-CHART: Code review doc for swing-analysis rollout
- [Flex Chart Maintenance] 468-538-545_FE-IMPL-FLEX-CHART: Quick-charts panel Log Y-axis pill wired to all three charts
- [Flex Chart Maintenance] 468-538-545_DOCS-FLEX-CHART: Code review doc for quick-charts rollout
- [Watchlist management] 465-523-527_FE-IMPL-WATCHLIST: Generic RhSelectMenu option values and grouped option rendering
- [Watchlist management] 465-523-527_FE-IMPL-WATCHLIST: Catalog-derived Triage/My lists filter options and shared filter sentinel
- [Watchlist management] 465-523-527_FE-IMPL-WATCHLIST: Grouped catalog list filters in chart review with deleted-list fallback
- [Watchlist management] 465-523-527_FE-IMPL-WATCHLIST: Typed grouped list filters in signal review
- [Watchlist management] 465-523-527_DOCS-WATCHLIST: Code review doc for grouped list filters (PASS, 2nd pass)

## [2026-09-23]

### Added
- [Flex Chart Maintenance] 468-538-544_FE-IMPL-FLEX-CHART: FlexChartComponent default logScale and ChartToolbarComponent log toggle
- [Flex Chart Maintenance] 468-538-544_DOCS-FLEX-CHART: Rollout PRD, impl/test plans, code review doc, and changelog entry

## [2026-09-22]

### Added
- [Option Chain Pct Change Grid] 326-473_FE-IMPL-OPTIONS: Shared delta-default filter, config merge, and capped snapshot fetches
- [Option Chain Pct Change Grid] 326-472_FE-IMPL-OPTIONS: Swing-compare entry at sidebar top; manual controls collapsed; shared Filters panel
- [Option Chain Pct Change Grid] 326-483_FE-IMPL-OPTIONS: Delineate run containers; suppress cell tooltips during chart popup; penny-cell exclusion
- [Option Chain Pct Change Grid] 326-357_DOCS-DOCS-OPTIONS: Code review docs for misc-fixes batch (472/473/483)
- [Watchlist management] 465-466_FE-IMPL-SAVANT-TRADER: Rename PAST_SIGNALS to MONITOR and add canonical list-filter constants (checkpoint)
- [Watchlist management] 465-525_FE-IMPL-WATCHLIST: Store catalog computeds over watchLists$ — snapshot-truth mutations, role-routed toggles, role-aware untriaged
- [Watchlist management] 465-525_DOCS-WATCHLIST: Code review doc for store catalog computeds ship
- [Watchlist management] 465-492-465_BE-IMPL-WATCHLIST: New-symbols inbox — backend writer targets NEW (checkpoint)
- [Watchlist management] 465-492-465_FE-IMPL-WATCHLIST: NEW exclusive system list — seed, probe, exclusive-key sets (checkpoint)
- [Watchlist management] 465-492-465_DOCS-WATCHLIST: CONTEXT glossary — registry defs, Monitor, New symbols inbox (checkpoint)
- [Watchlist management] 465-492-526_FE-IMPL-WATCHLIST: User-list CRUD API — create/rename/delete/reorder with system-key guards and ghost-resurrection-safe writes
- [Watchlist management] 465-492-526_DOCS-WATCHLIST: Code review doc for user-list CRUD (PASS, 2nd pass)
- [Option Chain Pct Change Grid] 326-518_DOCS-OPTIONS: SA corpus handoff spec — swing platform, enabled-options corpus, endpoint contract (no fetch-on-miss)
- [Option Chain Pct Change Grid] 326-519_BE-IMPL-OPTIONS: OPTIONS_NOT_ENABLED maps to callable failed-precondition; partner code embedded in error message
- [Option Chain Pct Change Grid] 326-516_FE-IMPL-OPTIONS: Corpus-chain error handling (unsupported-symbol message), per-date resilience with retry rows, live-fetch source badge (tasks 516/517/520)
- [Watchlist management] 465-466_FE-IMPL-SAVANT-TRADER: Wire canonical list filters and membership-driven Monitor across review surfaces (checkpoint)
- [Watchlist management] 465-466_DOCS-SAVANT-TRADER: Add watchlist misc-issues PRD and code review doc (checkpoint)
- [Current option pricing] 486-497_FE-IMPL-OPTIONS: Option chain page skeleton, route, and nav entry
- [Current option pricing] 486-497_DOCS-OPTIONS: PRD, FE impl/test plans, code review doc, and glossary terms
- [Current option pricing] 486-498_FE-IMPL-OPTIONS: Session-resolution utils (1PM PT boundary, weekend/holiday walk-back, 7-day cap)
- [Current option pricing] 486-498_DOCS-OPTIONS: Code review doc for session-resolution utils
- [Current option pricing] 486-499_FE-IMPL-OPTIONS: Option-chain store data pipeline (session+prior snapshots, underlying closes, priorError isolation)
- [Current option pricing] 486-499_DOCS-OPTIONS: Code review doc for chain store
- [Current option pricing] 486-501_SHARED-REFACTOR-OPTIONS: Shared option-grid helpers — normalizeOptionType, daysBetween, chainContracts, formatAtmDiff
- [Current option pricing] 486-501_FE-IMPL-OPTIONS: Calls/puts/both layout toggle, compact pct-change-parity cells, per-side strike orientation, gated ATM scroll
- [Current option pricing] 486-501_DOCS-OPTIONS: Code review doc for layout/orientation ship
- [Trading Indicator Library] 261-506_DOCS-DOCS-INDICATOR-LIB: Symbol picker + company info header — PRD, IMPL, TEST (checkpoint)
- [Trading Indicator Library] 261-444_DOCS-DOCS-INDICATOR-LIB: PRD — persist swing configurations (checkpoint)
- [Flex Chart Maintenance] 468-477_FE-IMPL-FLEX-CHART: Auth-guarded flex-chart sandbox page (symbol, D/W/M, log toggle, debug readout)
- [Flex Chart Maintenance] 468-479_FE-IMPL-FLEX-CHART: Manual log-scale Y-axis — log10 transform on Double axis, visible-range extents, exact-position stripLine ticks + gutter labels
- [Flex Chart Maintenance] 468-476_DOCS-FLEX-CHART: Log Y-axis PRD, IMPL/TEST plans, and code review doc
- [Flex Chart Maintenance] 468-478_FE-IMPL-FLEX-CHART: Synthetic data mode + edge-case presets (100x range, penny, bad-tick) for the sandbox
- [Flex Chart Maintenance] 468-478_DOCS-FLEX-CHART: Code review doc for synthetic data mode
- [Watchlist management] 465-524_FE-IMPL-WATCHLIST: Symbol list registry read path — defs, composite doc ids, live watchLists$, lazy migration
- [Watchlist management] 465-524_DOCS-WATCHLIST: Unified list infrastructure PRD, IMPL/TEST plans, code review
- [Flex Chart Maintenance] 468-482_FE-IMPL-FLEX-CHART: Sandbox edge cases — decade-aware log ticks, sub-$1 label formatting, floor-clamped tick path, fullscreen page, indicator picker dismiss
- [Flex Chart Maintenance] 468-482_DOCS-FLEX-CHART: Code review doc for edge-cases + PRD acceptance pass

### Changed
- [Watchlist management] 465-466_FE-REFACTOR-SAVANT-TRADER: Consolidate list state ownership in SymbolListStore (checkpoint)

### Fixed
- [Watchlist management] 465-466_FE-BUG-SAVANT-TRADER: Fix nav position, filter-jump, and saved-sets sync (checkpoint)
- [Flex Chart Maintenance] 468-482_FE-BUG: Guard setPersistence so HMR re-bootstrap can't wipe the Firebase auth session

## [2026-09-21]

### Added
- [Option Chain Pct Change Grid] 326-426_BE-IMPL-OPTIONS: Map upstream HTTP status to callable error codes
- [Option Chain Pct Change Grid] 326-426_FE-IMPL-OPTIONS: Dialog-based swing-compare builder + per-date snapshot resilience
- [Option Chain Pct Change Grid] 326-426_DOCS-DOCS-OPTIONS: Phase code review doc + doc status updates
- [Trading Indicator Library] 261-429_FE-IMPL-INDICATOR-LIB: Add batch sweep UI and scope swing-set reads to the user
- [Trading Indicator Library] 261-446_CONFIG-IMPL-INDICATOR-LIB: Add bulk swing seed script (921 symbols x 4 configs swept)
- [Trading Indicator Library] 261-429_DOCS-DOCS-INDICATOR-LIB: Update docs for st-swing-sets and add batch-UI code review
- [Trading Indicator Library] 261-430_FE-IMPL-INDICATOR-LIB: Saved-sets browser — lazy load, symbol filter, N-slot multi-load
- [Trading Indicator Library] 261-462_FE-IMPL-INDICATOR-LIB: Symbol nav store slice (symbol-nav.feature)
- [Trading Indicator Library] 261-463_464_FE-IMPL-INDICATOR-LIB: Symbol nav UI — prev/next, N of M, watchlist filter + chips
- [Trading Indicator Library] 261-461_DOCS-DOCS-INDICATOR-LIB: Nav thread docs (PRD/IMPL/TEST)

### Changed
- [Trading Indicator Library] 261-430_FE-IMPL-INDICATOR-LIB: Saved-sets symbol-first picker; manual controls + batch sweep behind settings dialog; seeded-matching defaults (10/10/10, 3/3/3)
- [Trading Indicator Library] 261-429_CONFIG-CONFIG-INDICATOR-LIB: Rename swing sets to st-swing-sets and tighten list rule

## [2026-09-20]

### Changed
- [Signal Pipeline Maintenance] 433-440_FE-IMPL-SIGNAL-REVIEW: Order queue row data (shares/units/$) + staged group aggregates
- [Signal Pipeline Maintenance] 433-440_DOCS-DOCS-SIGNAL-REVIEW: #440 code review (PASS) + IMPL as-built note
- [Signal Pipeline Maintenance] 433-439_FE-IMPL-SIGNAL-REVIEW: Enable actions on any completed run; fix isCurrentInLatestRun
- [Signal Pipeline Maintenance] 433-447_FE-IMPL-SIGNAL-REVIEW: Repair specs for jest-30 — Firebase stubs, required inputs, spec drift
- [Signal Pipeline Maintenance] 433-447_BE-IMPL-SIGNAL-REVIEW: Explicit firebase-admin type imports in st-collections
- [Signal Pipeline Maintenance] 433-447_CONFIG-CHORE-SIGNAL-REVIEW: Extend jasmine shim for jest-30 CallData + transform jose
- [Signal Pipeline Maintenance] 433-447_DOCS-DOCS-SIGNAL-REVIEW: Document jest-30 testing patterns + code review
- [Signal Pipeline Maintenance] 433-439_DOCS-DOCS-SIGNAL-REVIEW: Misc-fixes topic docs + #439 code review

## [2026-09-19]

### Added
- [Option Chain Pct Change Grid] 326-425_FE-IMPL-OPTIONS: RunSection lazy grids + run-scope chart popup (checkpoint)
- [Option Chain Pct Change Grid] 326-425_DOCS-OPTIONS: Add Task #425 code review (PASS) (checkpoint)
- [Option Chain Pct Change Grid] 326-424_FE-IMPL-OPTIONS: SwingCompare container + RunSection shell (checkpoint)
- [Option Chain Pct Change Grid] 326-424_DOCS-OPTIONS: Add Task #424 code review (PASS) (checkpoint)
- [Option Chain Pct Change Grid] 326-423_FE-IMPL-OPTIONS: SwingSetPicker component + zigzag geometry (checkpoint)
- [Option Chain Pct Change Grid] 326-423_DOCS-OPTIONS: Add Task #423 code review (PASS) (checkpoint)
- [Option Chain Pct Change Grid] 326-422_FE-IMPL-OPTIONS: Swing-compare state + date-list utilities (checkpoint)
- [Option Chain Pct Change Grid] 326-422_DOCS-OPTIONS: Add Task #422 code review (PASS) (checkpoint)
- [Option Chain Pct Change Grid] 326-421_FE-IMPL-OPTIONS: Review fixes — shared signal cache, stale-fetch cancellation, lifecycle guards (checkpoint)
- [Option Chain Pct Change Grid] 326-421_DOCS-OPTIONS: Add Task #421 code review (PASS) (checkpoint)
- [Option Chain Pct Change Grid] 326-421_FE-IMPL-OPTIONS: Load saved swing sets + signal history into the store (checkpoint)
- [Option Chain Pct Change Grid] 326-418_DOCS-OPTIONS: Add PRD, IMPL, and TEST docs for pivot-signal selector (checkpoint)
- [Trading Indicator Library] 261-428_FE-IMPL-INDICATOR-LIB: Add store-owned batch sweep for swing analyses
- [Trading Indicator Library] 261-428_DOCS-DOCS-INDICATOR-LIB: Blueprint IMPL/TEST docs and #428 code review

## [2026-09-18]

### Added
- [Option Chain Pct Change Grid] 326-431_FE-IMPL-OPTIONS: Misc grid UI fixes — layout, contrast modes, highlights, selector refactor
- [Option Chain Pct Change Grid] 326-431_DOCS-DOCS-OPTIONS: Code review for misc grid UI fixes batch
- [Option Chain Pct Change Grid] 326-374_CONFIG-CONFIG-OPTIONS: Switch Jest to jest-preset-angular transformer
- [Option Chain Pct Change Grid] 326-374_SHARED-IMPL-OPTIONS: Harden pct-change-config pure utils
- [Option Chain Pct Change Grid] 326-374_FE-IMPL-OPTIONS: Add ConfirmDialogComponent
- [Option Chain Pct Change Grid] 326-374_FE-IMPL-OPTIONS: Fix grid component self-reference and color test
- [Option Chain Pct Change Grid] 326-374_FE-IMPL-OPTIONS: Harden target type selector sync and input handling
- [Option Chain Pct Change Grid] 326-374_FE-IMPL-OPTIONS: Harden pct-change store state management
- [Option Chain Pct Change Grid] 326-374_FE-IMPL-OPTIONS: Integrate config UI into page
- [Option Chain Pct Change Grid] 326-374_DOCS-DOCS-OPTIONS: Add code review doc for Task #374
- [Trading Indicator Library] 261-389_SHARED-IMPL-INDICATOR-LIB: Add lineColor to ZigZagConfig type
- [Trading Indicator Library] 261-389_FE-IMPL-INDICATOR-LIB: Pass lineColor through buildZigZagIndicator
- [Trading Indicator Library] 261-389_DOCS-INDICATOR-LIB: Add code review doc for Task #389
- [Trading Indicator Library] 261-390_SHARED-IMPL-INDICATOR-LIB: Multi-ZigZag rendering in flex-chart
- [Trading Indicator Library] 261-390_DOCS-INDICATOR-LIB: Add code review doc for Task #390
- [Trading Indicator Library] 261-391_FE-IMPL-INDICATOR-LIB: Remove bars from saved analyses
- [Trading Indicator Library] 261-391_DOCS-INDICATOR-LIB: Add code review doc for Task #391
- [Trading Indicator Library] 261-392_FE-IMPL-INDICATOR-LIB: Refactor SwingAnalysisStore to configs array
- [Trading Indicator Library] 261-392_DOCS-INDICATOR-LIB: Add code review doc for Task #392
- [Trading Indicator Library] 261-393_FE-IMPL-INDICATOR-LIB: Add dual-mode toggle and config UI
- [Trading Indicator Library] 261-393_DOCS-INDICATOR-LIB: Add review doc and update changelog for Task #393 ship
- [Option Chain Pct Change Grid] 326-404_FE-IMPL-OPTIONS: Add extractContractSeries util for contract chart popup
- [Option Chain Pct Change Grid] 326-404_DOCS-OPTIONS: Add contract chart popup lifecycle docs
- [Option Chain Pct Change Grid] 326-406_FE-IMPL-OPTIONS: Add contract selection state for chart popup
- [Option Chain Pct Change Grid] 326-406_DOCS-OPTIONS: Add Task #406 code review doc
- [Option Chain Pct Change Grid] 326-405_FE-IMPL-OPTIONS: Add ContractMiniChartComponent
- [Option Chain Pct Change Grid] 326-405_DOCS-OPTIONS: Add Task #405 review doc + IMPL sync
- [Option Chain Pct Change Grid] 326-407_FE-IMPL-OPTIONS: Wire contract chart popup into the grid
- [Option Chain Pct Change Grid] 326-407_DOCS-OPTIONS: Add Task #407 review doc + IMPL sync
- [Option Chain Pct Change Grid] 326-412_FE-IMPL-OPTIONS: Fix chart popup overlay crash + per-point annotations (checkpoint)
- [Option Chain Pct Change Grid] 326-412_DOCS-OPTIONS: Add Task #412 code review doc (checkpoint)
- [Trading Indicator Library] 261-394_FE-IMPL-INDICATOR-LIB: Add nested tree swing table
- [Trading Indicator Library] 261-394_DOCS-INDICATOR-LIB: Add review doc and update plan docs for Task #394 ship
- [Trading Indicator Library] 261-395_FE-IMPL-INDICATOR-LIB: Add stats panel large/small/all toggle
- [Trading Indicator Library] 261-395_DOCS-INDICATOR-LIB: Add code review doc for Task #395
- [Trading Indicator Library] 261-261_SHARED-IMPL-INDICATOR-LIB: Add reversal-trigger dots to ZigZag chart series (checkpoint)
- [Trading Indicator Library] 261-261_FE-IMPL-INDICATOR-LIB: Tune swing-analysis defaults, layout, and fullscreen (checkpoint)
- [Trading Indicator Library] 261-414_FE-IMPL-INDICATOR-LIB: Debounce lineColor picker and default small swings to black (checkpoint)
- [Trading Indicator Library] 261-414_SHARED-IMPL-INDICATOR-LIB: Flatten saved swing sets to swing-sets/{symbol}_{paramsId} (checkpoint)

## [2026-09-17]

### Added
- [Trading Indicator Library] 261-336_FE-IMPL-INDICATOR-LIB: Add swing table component for ZigZag swing analysis
- [Trading Indicator Library] 261-337_FE-IMPL-INDICATOR-LIB: Add stats panel component for ZigZag swing analysis
- [Trading Indicator Library] 261-338_FE-IMPL-INDICATOR-LIB: Add swing analysis page + route (page shell)
- [Trading Indicator Library] 261-336_DOCS-INDICATOR-LIB: Add code review and UAT docs for swing table
- [Trading Indicator Library] 261-337_DOCS-INDICATOR-LIB: Add code review doc for stats panel
- [Trading Indicator Library] 261-338_DOCS-INDICATOR-LIB: Add code review doc for swing analysis page
- [Option Chain Pct Change Grid] 326-361_DOCS-OPTIONS: Add blueprint docs for save param configuration Thread (checkpoint)
- [Option Chain Pct Change Grid] 326-368_SHARED-IMPL-OPTIONS: Add pct-change config shared types
- [Option Chain Pct Change Grid] 326-368_DOCS-OPTIONS: Add code review doc for Task #368
- [Option Chain Pct Change Grid] 326-369_BE-IMPL-OPTIONS: Add Firestore rules for configs collection
- [Option Chain Pct Change Grid] 326-369_DOCS-OPTIONS: Add code review doc for Task #369
- [Option Chain Pct Change Grid] 326-370_FE-IMPL-OPTIONS: Add pct-change config pure functions
- [Option Chain Pct Change Grid] 326-370_DOCS-OPTIONS: Add code review doc for pct-change config pure functions
- [Option Chain Pct Change Grid] 326-371_FE-IMPL-OPTIONS: Add pct-change config service
- [Option Chain Pct Change Grid] 326-371_DOCS-OPTIONS: Add code review doc for Task #371
- [Option Chain Pct Change Grid] 326-372_FE-IMPL-OPTIONS: Add target type selector component
- [Option Chain Pct Change Grid] 326-372_DOCS-OPTIONS: Add code review doc for Task #372
- [Option Chain Pct Change Grid] 326-373_FE-IMPL-OPTIONS: Add config state to store
- [Option Chain Pct Change Grid] 326-373_DOCS-OPTIONS: Add code review doc for Task #373
- [Trading Indicator Library] 261-339_SHARED-IMPL-INDICATOR-LIB: Port ZigZag to standalone Pine with leftDepth/rightDepth split
- [Trading Indicator Library] 261-339_DOCS-INDICATOR-LIB: Add code review doc for ZigZag Pine export
- [Trading Indicator Library] 261-383_DOCS-INDICATOR-LIB: Add PRD and blueprint docs for Dual ST ZigZag Overlay (checkpoint)
- [Trading Indicator Library] 261-261_DOCS-INDICATOR-LIB: Add project workflow conventions to AGENTS.md (checkpoint)

## [2026-09-16]

### Changed
- [Option Chain Pct Change Grid] 326-345_FE-IMPL-OPTIONS: Add resolvePrice fallback, normalizeType, underlying price fields, and rewritten color mapping
- [Option Chain Pct Change Grid] 326-346_FE-IMPL-OPTIONS: Add underlying price fetch, default QQQ/2025-04-07, and pass prices to grid computation
- [Option Chain Pct Change Grid] 326-347_FE-IMPL-OPTIONS: Extract external templates/styles, add fullscreen, sticky headers, delta/ATM/underlying display, and shrink cells

### Added
- [Option Chain Pct Change Grid] 326-355_DOCS-OPTIONS: Add AS-BUILT doc for Topic #326 ship

### Changed
- [Trading Indicator Library] 261-335_FE-IMPL-INDICATOR-LIB: Harden swing analysis Firestore service + security rules

### Added
- [Trading Indicator Library] 261-335_DOCS-INDICATOR-LIB: Add code review doc + update verification script for swing analysis service

### Added
- [Trading Indicator Library] 261-334_FE-IMPL-INDICATOR-LIB: Add swing analysis store (SignalStore) + Firestore service
- [Trading Indicator Library] 261-334_DOCS-INDICATOR-LIB: Add code review doc for swing analysis store (PASS)
- [Trading Indicator Library] 261-334_DOCS-INDICATOR-LIB: Add Firestore round-trip verification script for swing analysis
- [Trading Indicator Library] 261-333_FE-IMPL-INDICATOR-LIB: Add ZigZag chart indicator + registry integration
- [Trading Indicator Library] 261-333_FE-IMPL-INDICATOR-LIB: Add ZigZag indicator test suite — 19 tests
- [Trading Indicator Library] 261-333_DOCS-INDICATOR-LIB: Add code review doc for ZigZag chart indicator (PASS)
- [Trading Indicator Library] 261-332_FE-IMPL-INDICATOR-LIB: Add ZigZag pure engine — pivots, swings, stats
- [Trading Indicator Library] 261-332_FE-IMPL-INDICATOR-LIB: Add ZigZag engine test suite — 40 tests across 4 specs
- [Trading Indicator Library] 261-332_DOCS-INDICATOR-LIB: Add code review doc for ZigZag engine (PASS)
- [Option Chain Pct Change Grid] 326-343_SHARED-IMPL-OPTIONS: Add chain snapshot shared types and promote historical options types
- [Option Chain Pct Change Grid] 326-343_DOCS-OPTIONS: Add code review doc for Task #343
- [Option Chain Pct Change Grid] 326-344_BE-IMPL-OPTIONS: Add getHistoricalOptionsChain callable
- [Option Chain Pct Change Grid] 326-344_DOCS-OPTIONS: Add code review doc for Task #344
- [Option Chain Pct Change Grid] 326-345_FE-IMPL-OPTIONS: Add computePctChange + pctChangeToColor utilities — 36 tests
- [Option Chain Pct Change Grid] 326-345_DOCS-OPTIONS: Add code review doc for Task #345
- [Option Chain Pct Change Grid] 326-346_FE-IMPL-OPTIONS: Add getHistoricalOptionsChain$ service method + OptionChainPctChangeStore — 20 tests
- [Option Chain Pct Change Grid] 326-346_DOCS-OPTIONS: Add code review doc for Task #346
- [Option Chain Pct Change Grid] 326-347_FE-IMPL-OPTIONS: Add pct change grid component + page + routing — 22 tests
- [Option Chain Pct Change Grid] 326-347_DOCS-OPTIONS: Add code review doc for Task #347

## [2026-09-15]

### Added
- [Option Chain Pct Change Grid] 326-326_DOCS-OPTIONS: Add PRD and SA caching proposal for option chain pct change grid (checkpoint)
- [Option Chain Pct Change Grid] 326-326_SHARED-DOCS-OPTIONS: Add implementation and test plans for shared chain snapshot types (checkpoint)
- [Option Chain Pct Change Grid] 326-326_BE-DOCS-OPTIONS: Add implementation and test plans for chain snapshot callable (checkpoint)
- [Option Chain Pct Change Grid] 326-326_FE-DOCS-OPTIONS: Add implementation and test plans for pct change grid feature (checkpoint)
- [Indicator Library] 261-325_DOCS-INDICATOR-LIB: Add ZigZag PRD, implementation plans, test plans, and reference source (checkpoint)
- [Indicator Library] 261-320_DOCS-INDICATOR-LIB: Add code review doc for Trend Rider Zero Cross FE BE-dots migration (checkpoint)

### Changed
- [Indicator Library] 261-320_FE-IMPL-INDICATOR-LIB: Remove client-side zero-cross dot detection, use BE dots (checkpoint)

## [2026-09-14]

### Added
- [Indicator Library] 261-319_BE-IMPL-INDICATOR-LIB: Add zero-cross detection to BE signal pipeline
- [Indicator Library] 261-319_DOCS-INDICATOR-LIB: Add PRD, IMPL, TEST, and code review docs for Task #319
- [Portfolio Dashboard] 219-314_SHARED-IMPL-PORTFOLIO: Add PnlTrade types and getPnlTradeHistory client method
- [Portfolio Dashboard] 219-314_FE-IMPL-PORTFOLIO: Wire closed trades into portfolio dashboard store and component
- [Portfolio Dashboard] 219-314_FE-IMPL-PORTFOLIO: Add tests for closed trades dashboard wiring
- [Portfolio Dashboard] 219-314_DOCS-PORTFOLIO: Add code review doc and update changelog for Task #314
- [Indicator Library] 261-311_SHARED-IMPL-INDICATOR-LIB: Add Trend Rider Zero Cross plots to ST Zones Pine
- [Indicator Library] 261-311_DOCS-INDICATOR-LIB: Add code review doc for Task #311
- [Indicator Library] 261-310_SHARED-IMPL-INDICATOR-LIB: Add Trend Rider Zero Cross detector and indicator options
- [Indicator Library] 261-310_FE-IMPL-INDICATOR-LIB: Wire zero-cross dots into ST chart extras
- [Indicator Library] 261-310_DOCS-INDICATOR-LIB: Add Trend Rider Zero Cross PRD, IMPL, TEST, and code review docs
- [Portfolio Dashboard] 219-297_FE-IMPL-PORTFOLIO: Wire stop-loss action into equity positions table
- [Portfolio Dashboard] 219-297_DOCS-PORTFOLIO: Add code review doc for Task #297

## [2026-09-13]

### Added
- [Indicator Library] 261-273_SHARED-IMPL-INDICATOR-LIB: Export ST StdDevLines to PineScript
- [Indicator Library] 261-273_DOCS-INDICATOR-LIB: Add code review doc for Pine export
- [Portfolio Dashboard] 219-296_FE-IMPL-PORTFOLIO: Add stop-loss dialog component
- [Portfolio Dashboard] 219-296_DOCS-PORTFOLIO: Add code review doc for Task #296
- [Portfolio Dashboard] 219-295_FE-IMPL-PORTFOLIO: Wire close-position action into equity positions table
- [Portfolio Dashboard] 219-295_DOCS-PORTFOLIO: Add code review doc for Task #295
- [Portfolio Dashboard] 219-294_FE-IMPL-PORTFOLIO: Add close-position utility and dialog component
- [Portfolio Dashboard] 219-294_DOCS-PORTFOLIO: Add code review doc for Task #294
- [Portfolio Dashboard] 219-293_SHARED-IMPL-PORTFOLIO: Extract StopLossFormComponent for reuse
- [Portfolio Dashboard] 219-293_FE-IMPL-PORTFOLIO: Embed StopLossFormComponent in OrderTicketComponent
- [Portfolio Dashboard] 219-293_DOCS-PORTFOLIO: Add planning and review docs for Task #293

## [2026-09-12]

### Added
- [Portfolio Dashboard] 219-287_FE-IMPL-PORTFOLIO: Add Cost Basis, Value columns, totals footer, and closed-position toggle to position tables
- [Portfolio Dashboard] 219-287_FE-IMPL-PORTFOLIO: Wire section components into dashboard shell with store signals
- [Portfolio Dashboard] 219-287_DOCS-PORTFOLIO: Add code review doc for Task #287 integration + wiring
- [Portfolio Dashboard] 219-286_FE-IMPL-PORTFOLIO: Add 5 portfolio dashboard section components
- [Portfolio Dashboard] 219-286_DOCS-PORTFOLIO: Add code review doc for Task #286 section components
- [Portfolio Dashboard] 219-285_FE-IMPL-PORTFOLIO: Add Portfolio Dashboard routing and shell component
- [Portfolio Dashboard] 219-285_DOCS-PORTFOLIO: Add Task #285 code review document
- [Portfolio Dashboard] 219-284_FE-IMPL-PORTFOLIO: Add PortfolioDashboardStore with state, selectors, and load methods
- [Portfolio Dashboard] 219-284_DOCS-PORTFOLIO: Add code review doc for Task #284 PortfolioDashboardStore
- [Portfolio Dashboard] 219-283_FE-IMPL-PORTFOLIO: Add pure PnL and stop-loss protection utilities
- [Portfolio Dashboard] 219-283_DOCS-PORTFOLIO: Add code review doc for Task #283 pure utilities

### Fixed
- [Portfolio Dashboard] 219-287_FE-BUG-PORTFOLIO: Fix quote, order, and option position parsing
- [Portfolio Dashboard] 219-287_FE-BUG-PORTFOLIO: Add unconfirmed to LIVE_ORDER_STATES
- [Portfolio Dashboard] 219-286_FE-BUG-PORTFOLIO: Show all Robinhood accounts instead of filtering to agentic-allowed

## [2026-09-11]

### Added
- [Portfolio Dashboard] 219-282_FE-IMPL-PORTFOLIO: Add RobinhoodMcpClient typed wrapper with quote batching
- [Portfolio Dashboard] 219-282_DOCS-PORTFOLIO: Add portfolio dashboard planning and review docs

### Changed
- [Portfolio Dashboard] 219-282_FE-REFACTOR-PORTFOLIO: Move RobinhoodMcpObservationService to core

## [2026-09-10]

### Added
- [Trading Indicator Library] 261-269_FE-IMPL-INDICATOR-LIB: Std Dev Lines chart indicator + tests
- [Trading Indicator Library] 261-269_DOCS-DOCS-INDICATOR-LIB: Code review for Std Dev Lines chart indicator
- [Trading Indicator Library] 261-268_BE-CHORE-INDICATOR-LIB: Std Dev Lines verification script + guide
- [Trading Indicator Library] 261-268_DOCS-DOCS-INDICATOR-LIB: Code review for Std Dev Lines verification script

## [2026-09-09]

### Added
- [Trading Indicator Library] 261-267_BE-IMPL-INDICATOR-LIB: Std Dev Lines computation engine + unit tests
- [Trading Indicator Library] 261-267_DOCS-DOCS-INDICATOR-LIB: Std Dev Lines PRD, plans, and code review
- [Trading Strategy Library] 106-258_BE-IMPL-BACKTEST: Add open-close strategy comparison script runner
- [Trading Strategy Library] 106-258_BE-CHORE-BACKTEST: Add verification scripts for script runner
- [Trading Strategy Library] 106-258_DOCS-DOCS-STRAT-LIB: Add code review doc for #258 script runner
- [Trading Strategy Library] 106-257_BE-IMPL-BACKTEST: Add open-close return computation module
- [Trading Strategy Library] 106-257_BE-CHORE-BACKTEST: Add verification scripts for compute module
- [Trading Strategy Library] 106-257_DOCS-DOCS-STRAT-LIB: Add Topic #106 strategy library docs
- [Robinhood Trading UI] 176-212_SHARED-IMPL-SAVANT-TRADER: Add terminalAt field to OrderTicket type (checkpoint)
- [Robinhood Trading UI] 176-212_SHARED-IMPL-SAVANT-TRADER: Centralize RH state mapping and fix isActiveStopLoss (checkpoint)
- [Robinhood Trading UI] 176-212_SHARED-IMPL-SAVANT-TRADER: Batch terminal reconciliation in service and store (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Signal order page RH merge and requeue guard (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Order queue restore Resting group and remove dead helpers (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Order ticket remove dead code and restore RESTING cancel guards (checkpoint)
- [Robinhood Trading UI] 176-212_DOCS-DOCS-SAVANT-TRADER: Code review for #212 order UI cleanup (checkpoint)

## [2026-09-08]

### Added
- [Robinhood Trading UI] 176-241_SHARED-IMPL-SAVANT-TRADER: Remove Trading Case contracts, add broker-types
- [Robinhood Trading UI] 176-241_BE-IMPL-SAVANT-TRADER: Update broker normalizer/adapter for broker-types
- [Robinhood Trading UI] 176-241_FE-IMPL-SAVANT-TRADER: Order Ticket write-once model + intent→ticket rename
- [Robinhood Trading UI] 176-241_BE-CHORE-SAVANT-TRADER: Add broker MCP verification scripts
- [Robinhood Trading UI] 176-241_DOCS-DOCS-SAVANT-TRADER: Add ADR-008, review docs, and update domain model

### Changed
- [Robinhood Trading UI] 176-241_CONFIG-CONFIG-SAVANT-TRADER: Remove trading-case alias, exclude scripts/verify
- [Export ST indicators to PineScript for TradingView] 221-251_SHARED-IMPL-SAVANT-TRADER: Add stepped HTF Trend Strength histogram to Pine and local indicators

## [2026-09-07]

### Added
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Add HTTP timeout interceptor for MCP calls (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Add QUEUED/RESTING states and broker order parsing (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Add broker position hydration and stop-loss reconciliation (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Add fractional close intent builder and utils (checkpoint)
- [Robinhood Trading UI] 176-212_FE-IMPL-SAVANT-TRADER: Update order workspace UI for UAT (checkpoint)
- [Robinhood Trading UI] 176-240_SHARED-IMPL-SAVANT-TRADER: Add isPlainObject utility and skipped field to broker contracts
- [Robinhood Trading UI] 176-240_BE-IMPL-SAVANT-TRADER: Add Robinhood broker order and position normalizer
- [Robinhood Trading UI] 176-240_BE-IMPL-SAVANT-TRADER: Add broker order and position normalizer/adapter tests
- [Robinhood Trading UI] 176-240_DOCS-DOCS-SAVANT-TRADER: Add broker order verification scripts and code review
- [Robinhood Trading UI] 176-239_SHARED-IMPL-SAVANT-TRADER: Define Trading Case and reconciliation contracts
- [Robinhood Trading UI] 176-239_SHARED-IMPL-SAVANT-TRADER: Add Trading Case contract tests
- [Robinhood Trading UI] 176-239_DOCS-DOCS-SAVANT-TRADER: Document broker-authoritative reconciliation architecture
### Changed
- [Robinhood Trading UI] 176-239_CONFIG-CONFIG-SAVANT-TRADER: Wire Trading Case test infrastructure
- [Export ST indicators to PineScript for TradingView] 221-232_SHARED-IMPL-SAVANT-TRADER: Port ST Trend Strength
- [Export ST indicators to PineScript for TradingView] 221-232_DOCS-DOCS-SAVANT-TRADER: Record Trend Strength review
- [Export ST indicators to PineScript for TradingView] 221-233_SHARED-IMPL-SAVANT-TRADER: Add Zone V1/V2 price-pane event overlay
- [Export ST indicators to PineScript for TradingView] 221-233_DOCS-DOCS-SAVANT-TRADER: Record Zone V1/V2 event overlay review

## [2026-09-06]

### Added
- [Export ST indicators to PineScript for TradingView] 221-231_SHARED-IMPL-SAVANT-TRADER: Port ST Trend Bands and zones
- [Export ST indicators to PineScript for TradingView] 221-231_DOCS-DOCS-SAVANT-TRADER: Record Trend Bands and zones review

## [2026-09-05]

### Added
- [Export ST indicators to PineScript for TradingView] 221-228_SHARED-IMPL-SAVANT-TRADER: Add Pine v6 indicator foundation
- [Export ST indicators to PineScript for TradingView] 221-228_DOCS-DOCS-SAVANT-TRADER: Record Pine foundation planning and review
- [Export ST indicators to PineScript for TradingView] 221-229_SHARED-IMPL-SAVANT-TRADER: Translate shared ST math and state behavior
- [Export ST indicators to PineScript for TradingView] 221-229_DOCS-DOCS-SAVANT-TRADER: Record shared ST math review

## [2026-09-02]

### Added
- [Savant Trader] 176-212_BE-CHORE-SAVANT-TRADER: Remove isEnabled field and add occurrence decision TTL cleanup (checkpoint)
- [Savant Trader] 176-212_SHARED-IMPL-SAVANT-TRADER: Add cross-run decision loading and staleness display (checkpoint)
- [Savant Trader] 176-212_FE-IMPL-SAVANT-TRADER: Fix persistence, prev/next navigation, and review/accept separation (checkpoint)
- [Savant Trader] 176-212_FE-IMPL-SAVANT-TRADER: UI cleanup for order queue, ticket, quick-charts, and dashboard (checkpoint)
- [Savant Trader] 176-212_BE-CHORE-SAVANT-TRADER: Add backfill-overview and migrate-st-collections scripts (checkpoint)
- [Savant Trader] 176-212_DOCS-DOCS-SAVANT-TRADER: Add UAT results, decision pipeline PRD, ADR-006, and code review (checkpoint)
- [Savant Trader] 176-212_CONFIG-CONFIG-PROJ: Update .devin/skills submodule pointer (checkpoint)

## [2026-08-27]

### Fixed
- [Data Pipeline] 159-210_BE-BUG-DATA-PIPELINE: Fix intraday run completion path
- [Data Pipeline] 159-210_BE-BUG-DATA-PIPELINE: Fix fallback symbol normalization

### Added
- [Data Pipeline] 159-210_DOCS-DOCS-DATA-PIPELINE: Add code review doc for intraday fix

## [2026-08-25]

### Added
- [Savant Trader] 176-192_SHARED-IMPL-SAVANT-TRADER: Add OrderIntent discriminated union type model
- [Savant Trader] 176-177_DOCS-DOCS-SAVANT-TRADER: Add code review doc for Savant Trader rename
- [Savant Trader] 176-189-190_DOCS-DOCS-SAVANT-TRADER: Add code review doc for S1f/S1g store and page rename
- [Savant Trader] 176-194_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-A1 review flag wiring
- [Savant Trader] 176-195_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-A2 ephemeral status collapse
- [Savant Trader] 176-196_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-B1 order intent service + staging store
- [Savant Trader] 176-197_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-B2 order execution service
- [Savant Trader] 176-198_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-B3 account number preference
- [Savant Trader] 176-199_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-C1a signal order screen
- [Savant Trader] 176-200_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-C1b order ticket
- [Savant Trader] 176-201_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-D1 signal pipeline wiring
- [Savant Trader] 176-202_DOCS-DOCS-SAVANT-TRADER: Add code review doc for FE-D2a agent-order rename
- [Savant Trader] 176-203_DOCS-DOCS-SAVANT-TRADER: Verify Robinhood simultaneous resting orders

### Changed
- [Savant Trader] 176-188_SHARED-REFACTOR-SAVANT-TRADER: Rename services/ files and classes, fix callable names
- [Savant Trader] 176-191_SHARED-REFACTOR-SAVANT-TRADER: Rename utils/ and common/ files and classes
- [Savant Trader] 176-193_BE-REFACTOR-SAVANT-TRADER: Rename BE directory, files, classes, collection constants, and firestore rules
- [Savant Trader] 176-189-190_BE-REFACTOR-SAVANT-TRADER: Fix broken BE script imports and update st-cloud-function README
- [Savant Trader] 176-189-190_SHARED-REFACTOR-SAVANT-TRADER: Rename stores, pages, components, services, types, and constants
- [Savant Trader] 176-189-190_TESTS-REFACTOR-SAVANT-TRADER: Update test imports and mock methods for st- rename
- [Savant Trader] 176-194_FE-IMPL-SAVANT-TRADER: Wire TriageStore review flag methods to TriageService
- [Savant Trader] 176-195_FE-IMPL-SAVANT-TRADER: Collapse ephemeral decision status into durable store
- [Savant Trader] 176-196_FE-IMPL-SAVANT-TRADER: Add OrderIntentService and OrderStagingStore
- [Savant Trader] 176-197_FE-IMPL-SAVANT-TRADER: Add OrderExecutionService for equity order placement and reconciliation
- [Savant Trader] 176-198_FE-IMPL-SAVANT-TRADER: Add TradingConfigService for account number preference
- [Savant Trader] 176-199_FE-IMPL-SAVANT-TRADER: Add signal order screen with master-detail queue layout
- [Savant Trader] 176-200_FE-IMPL-SAVANT-TRADER: Add order ticket component with confirmation dialog
- [Savant Trader] 176-201_FE-IMPL-SAVANT-TRADER: Wire signal pipeline to stage accepted intents
- [Savant Trader] 176-202_FE-IMPL-SAVANT-TRADER: Rename agent-order directory to signal-order

## [2026-08-24]

### Added
- [Data Pipeline PDR Migration] 159-167_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS completion detection with set-based schema
- [Data Pipeline PDR Migration] 159-167_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS watchdog for stale runs and sequences
- [Data Pipeline PDR Migration] 159-167_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS downstream consumer dispatch
- [Data Pipeline PDR Migration] 159-167_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS completion unit tests (52 tests)
- [Data Pipeline PDR Migration] 159-167_BE-CHORE-DATA-PIPELINE-PDR-MIGRATION: Add SDS completion verification script
- [Data Pipeline PDR Migration] 159-167_DOCS-DATA-PIPELINE-PDR-MIGRATION: Add ADR-005, code review, and task order docs
- [Data Pipeline PDR Migration] 159-168_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS fallback timer with createPostRun extraction
- [Data Pipeline PDR Migration] 159-168_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add open pass timer with 5-minute slot computation
- [Data Pipeline PDR Migration] 159-168_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add fallback and open pass timer unit tests (17 tests)
- [Data Pipeline PDR Migration] 159-168_BE-CHORE-DATA-PIPELINE-PDR-MIGRATION: Add fallback and open pass timer verification scripts
- [Data Pipeline PDR Migration] 159-168_DOCS-DATA-PIPELINE-PDR-MIGRATION: Add code review doc for fallback and open pass timer
- [Data Pipeline PDR Migration] 159-169_BE-CHORE-DATA-PIPELINE: Add verification script for PDRv2 cleanup
- [Data Pipeline PDR Migration] 159-169_DOCS-DATA-PIPELINE: Add code review, monitoring doc, update task order
- [Data Pipeline PDR Migration] 159-170_FE-IMPL-DATA-PIPELINE: Add LocalBarReadService with PT date math and shared OhlcBar type
- [Data Pipeline PDR Migration] 159-170_FE-CHORE-DATA-PIPELINE: Add verification script for local bar-read service
- [Data Pipeline PDR Migration] 159-170_DOCS-DATA-PIPELINE: Add code review doc for local bar-read service
- [Data Pipeline PDR Migration] 159-171_FE-IMPL-DATA-PIPELINE: Migrate option chart to local bar store
- [Data Pipeline PDR Migration] 159-171_FE-CHORE-DATA-PIPELINE: Add verification script for option chart migration
- [Data Pipeline PDR Migration] 159-171_DOCS-DATA-PIPELINE: Add code review doc for option chart migration
- [Data Pipeline PDR Migration] 159-172_FE-IMPL-DATA-PIPELINE: Migrate spread chart to local bar store
- [Data Pipeline PDR Migration] 159-172_FE-CHORE-DATA-PIPELINE: Add verification script for spread chart migration
- [Data Pipeline PDR Migration] 159-172_DOCS-DATA-PIPELINE: Add code review doc for spread chart migration

### Changed
- [Data Pipeline PDR Migration] 159-167_BE-REFACTOR-DATA-PIPELINE-PDR-MIGRATION: Delete rhAgentPdrTrigger and wire SDS exports
- [Data Pipeline PDR Migration] 159-168_BE-REFACTOR-DATA-PIPELINE-PDR-MIGRATION: Delete old optionsOpenPass cron and wire new exports
- [Data Pipeline PDR Migration] 159-169_BE-CHORE-DATA-PIPELINE: Fix sds_fallback_start logging and update stale references

### Removed
- [Data Pipeline PDR Migration] 159-169_BE-CHORE-DATA-PIPELINE: Remove dead symbol-driven pipeline and PDRv2 currentPrice side-effect

## [2026-08-23]

### Added
- [Data Pipeline PDR Migration] 159-166_DOCS-DATA-PIPELINE-PDR-MIGRATION: Update PRD, IMPL, TEST for intraday design revision
- [Data Pipeline PDR Migration] 159-166_DOCS-DATA-PIPELINE-PDR-MIGRATION: Add code review doc for SDS core
- [Data Pipeline PDR Migration] 159-166_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add PDR parser with interval normalization
- [Data Pipeline PDR Migration] 159-166_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS core message handler with run/sequence management
- [Data Pipeline PDR Migration] 159-166_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS worker with transactional counter updates
- [Data Pipeline PDR Migration] 159-166_BE-IMPL-DATA-PIPELINE-PDR-MIGRATION: Add SDS Pub/Sub subscriber and wire exports
- [Data Pipeline PDR Migration] 159-166_BE-CHORE-DATA-PIPELINE-PDR-MIGRATION: Add SDS verification scripts and test runner
- [Data Pipeline PDR Migration] 159-161_DOCS-DATA-PIPELINE-PDR-MIGRATION: Add blueprint docs for PDR migration (checkpoint)

### Changed
- [Data Pipeline PDR Migration] 159-166_BE-REFACTOR-DATA-PIPELINE-PDR-MIGRATION: Delete syncTrackedSymbolsDaily and fix tracked symbol extraction

## [2026-08-19]

### Added
- [Strategy Builder UI] 137-149_FE-IMPL-STRAT-BUILD-UI: Add compact dialog form for creating and editing strategy instances
- [Strategy Builder UI] 137-149_FE-IMPL-STRAT-BUILD-UI: Add exit policy compatibility validation and openTimePT format validation
- [Strategy Builder UI] 137-149_FE-IMPL-STRAT-BUILD-UI: Add 32 component tests for form validation, ID preview, exit policies, and edit pre-fill

### Changed
- [Strategy Builder UI] 137-149_SHARED-BUG-STRAT-BUILD-UI: Include openTimePT in strategy instance ID to prevent collisions for strategies with identical symbol/delta/DTE but different opening times
- [Strategy Builder UI] 137-149_FE-REFACTOR-STRAT-BUILD-UI: Switch list component from route-based create/edit to MatDialog
- [Strategy Builder UI] 137-149_FE-REFACTOR-STRAT-BUILD-UI: Replace text action buttons with icon buttons, add Target Delta column
- [Strategy Builder UI] 137-149_FE-REFACTOR-STRAT-BUILD-UI: Pass openTimePT to generateInstanceId, clean up store finalize import
- [Strategy Builder UI] 137-149_DOCS-STRAT-BUILD-UI: Update docs to reflect dialog design (stepper abandoned) and openTimePT ID format

## [2026-08-18]

### Added
- [Strategy Builder UI] 137-148_FE-FEATURE-STRAT-BUILD-UI: Add Strategy Builder list component
- [Strategy Builder UI] 137-148_FE-FEATURE-STRAT-BUILD-UI: Add Strategy Builder component tests
- [Strategy Builder UI] 137-148_FE-FEATURE-STRAT-BUILD-UI: Register Strategy Builder routes
- [Strategy Builder UI] 137-148_FE-FEATURE-STRAT-BUILD-UI: Add Manage Strategies link to dashboard
- [Strategy Builder UI] 137-148_DOCS-STRAT-BUILD-UI: Add code review document for Task #148
- [Strategy Builder UI] 137-147_FE-CONFIG-STRAT-BUILD-UI: Add path aliases and collection constant
- [Strategy Builder UI] 137-147_FE-FEATURE-STRAT-BUILD-UI: Add Strategy Builder Firestore service
- [Strategy Builder UI] 137-147_FE-FEATURE-STRAT-BUILD-UI: Add Strategy Builder SignalStore
- [Strategy Builder UI] 137-147_DOCS-STRAT-BUILD-UI: Add code review document for Task #147

### Changed
- [Strategy Builder UI] 137-148_CHORE-STRAT-BUILD-UI: Remove @topic file locks after ship
- [Strategy Builder UI] 137-147_CHORE-STRAT-BUILD-UI: Remove @topic file locks after ship

## [2026-08-17]

### Added
- [Strategy Builder UI] 137-146_BE-IMPL-STRAT-BUILD-UI: Add Firestore-backed strategy instance repository
- [Strategy Builder UI] 137-146_BE-REFACTOR-STRAT-BUILD-UI: Migrate pass orchestrators to repository and split modules
- [Strategy Builder UI] 137-146_BE-CONFIG-STRAT-BUILD-UI: Add user-scoped Firestore rules for options-strategy-instances
- [Strategy Builder UI] 137-146_BE-CONFIG-STRAT-BUILD-UI: Add seed script for legacy QQQM-WHEEL instance
- [Strategy Builder UI] 137-146_DOCS-STRAT-BUILD-UI: Add code review document for Task #146
- [Strategy Builder UI] 137-145_SHARED-IMPL-STRAT-BUILD-UI: Unified types, enums, and ID generator
- [Strategy Builder UI] 137-145_SHARED-TESTS-STRAT-BUILD-UI: Add tests for ID generator and unified contracts
- [Strategy Builder UI] 137-145_BE-TESTS-STRAT-BUILD-UI: Add spreadTypeToOptionSide and config shape tests

### Changed
- [Strategy Builder UI] 137-146_CHORE-CHORE-STRAT-BUILD-UI: Add missing @topic tag to options-strategy-engine collections
- [Strategy Builder UI] 137-146_CHORE-CHORE-STRAT-BUILD-UI: Remove @topic file locks after ship
- [Strategy Builder UI] 137-145_BE-IMPL-STRAT-BUILD-UI: Migrate BE to unified shared types
- [Strategy Builder UI] 137-145_DOCS-DOCS-STRAT-BUILD-UI: Update PRD, IMPL, TEST, and CODE-REVIEW docs

### Fixed
- [Strategy Builder UI] 137-145_BE-IMPL-STRAT-BUILD-UI: Populate flat fields in registry seed instance

### Changed
- [Strategy Builder UI] 137-145_CHORE-CHORE-STRAT-BUILD-UI: Remove @topic file locks after ship

## [2026-08-16]

### Added
- [Strategy Builder UI] 137-137_DOCS-STRAT-BUILD-UI: Add PRD, IMPL, and TEST docs for Strategy Builder UI (checkpoint)
- [Options Position Strategy Engine] 108-112_FE-IMPL-OPTIONS: Add options strategy FE types and status labels
- [Options Position Strategy Engine] 108-112_FE-IMPL-OPTIONS: Add options strategy callable wrapper service
- [Options Position Strategy Engine] 108-112_FE-IMPL-OPTIONS: Register options strategy dashboard route
- [Options Position Strategy Engine] 108-112_FE-IMPL-OPTIONS: Add options strategy dashboard SignalStore
- [Options Position Strategy Engine] 108-112_FE-IMPL-OPTIONS: Add options strategy dashboard component
- [Options Position Strategy Engine] 108-112_DOCS-DOCS-OPTIONS: Add FE code review and update impl/test doc status
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Add strategy query service and listAllPositions repository helper
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Add listStrategyPositions and getStrategyEquityCurve callables
- [Options Position Strategy Engine] 108-111_DOCS-DOCS-OPTIONS: Add three-axis code review for dashboard callables + update doc status
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Add pure stats utility functions for max drawdown and stats computation
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Add stats repository with atomic recompute and incremental open-pass update
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Wire stats pass into nightly schedule and add open-pass incremental update
- [Options Position Strategy Engine] 108-111_DOCS-DOCS-OPTIONS: Add three-axis code review for stats rollup + update doc status
- [Options Position Strategy Engine] 108-111_BE-REFACTOR-OPTIONS: Extract shared settlement types, repository helpers, and de-duplicate findPrimaryLeg
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Implement settlement pass for expiring short-put positions
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Implement held-shares daily mark pass for assigned positions
- [Options Position Strategy Engine] 108-111_BE-IMPL-OPTIONS: Wire settlement and held-shares passes into nightly schedule
- [Options Position Strategy Engine] 108-111_DOCS-DOCS-OPTIONS: Add three-axis code review for settlement + held-shares passes

### Changed
- [Options Position Strategy Engine] 108-111_CHORE-OPTIONS: Remove @topic #108 file locks from shipped files (criterion #6)
- [Options Position Strategy Engine] 108-111_CHORE-OPTIONS: Remove @topic #108 file locks from shipped files (criterion #7)
- [Options Position Strategy Engine] 108-111_CHORE-OPTIONS: Remove @topic #108 file locks from shipped files (criteria #8+#9)

## [2026-08-15]

### Added
- [Options Strategy Engine — Hybrid Quote Provider] 114-120_SHARED-IMPL-HYBRID-QUOTE-PROVIDER: Add shared options strategy engine contracts and OptionQuoteSource enum
- [Options Strategy Engine — Hybrid Quote Provider] 114-121_BE-IMPL-HYBRID-QUOTE-PROVIDER: Add AV EOD provider, nightly selection orchestrator, OCC→RH instrument map service, and closed-form Black-Scholes simulator
- [Options Strategy Engine — Hybrid Quote Provider] 114-121_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add tests for AV EOD quote provider, selection, instrument map, and Black-Scholes simulator
- [Options Strategy Engine — Hybrid Quote Provider] 114-122_BE-IMPL-HYBRID-QUOTE-PROVIDER: Add RH MCP session manager, quote provider, and OptionContractRef validation
- [Options Strategy Engine — Hybrid Quote Provider] 114-122_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add tests for RH MCP session manager, quote provider, and instrument map service
- [Options Strategy Engine — Hybrid Quote Provider] 114-123_BE-IMPL-HYBRID-QUOTE-PROVIDER: Implement open pass and mark pass
- [Options Strategy Engine — Hybrid Quote Provider] 114-123_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add unit tests for open pass and mark pass
- [Options Strategy Engine — Hybrid Quote Provider] 114-124_BE-IMPL-HYBRID-QUOTE-PROVIDER: Wire scheduled cloud functions for options strategy passes
- [Options Strategy Engine — Hybrid Quote Provider] 114-124_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add unit tests for config bridge helpers
- [Options Strategy Engine — Hybrid Quote Provider] 114-129_SHARED-TESTS-HYBRID-QUOTE-PROVIDER: Add shared unit tests for OCC helpers and options strategy engine contracts
- [Options Strategy Engine — Hybrid Quote Provider] 114-130_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add integration tests for selection -> open -> mark flow

### Changed
- [Options Strategy Engine — Hybrid Quote Provider] 114-114_CHORE-HYBRID-QUOTE-PROVIDER: Remove @topic #114 file locks and close Topic #114

### Added (checkpoints)
- [Options Strategy Engine — Hybrid Quote Provider] 114-129_SHARED-TESTS-HYBRID-QUOTE-PROVIDER: Add shared unit tests for OCC helpers and options strategy engine contracts (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-130_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add integration tests for selection -> open -> mark flow (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-129_DOCS-DOCS-HYBRID-QUOTE-PROVIDER: Add gate review for tasks #129 and #130 with fixes (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-124_BE-IMPL-HYBRID-QUOTE-PROVIDER: Wire scheduled cloud functions for options strategy passes (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-124_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add unit tests for config bridge helpers (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-124_DOCS-DOCS-HYBRID-QUOTE-PROVIDER: Add interim code review for task #124 with findings and fixes (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-123_SHARED-IMPL-HYBRID-QUOTE-PROVIDER: Add interpolatedClose field to OptionQuote (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-123_BE-IMPL-HYBRID-QUOTE-PROVIDER: Implement open pass and mark pass (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-123_BE-TESTS-HYBRID-QUOTE-PROVIDER: Add unit tests for open pass and mark pass (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-121_BE-IMPL-HYBRID-QUOTE-PROVIDER: Add AV EOD provider, nightly selection orchestrator, OCC→RH instrument map service, and closed-form Black-Scholes simulator (checkpoint)

## [2026-08-14]

### Added
- [Options Strategy Engine — Hybrid Quote Provider] 114-120_SHARED-IMPL-HYBRID-QUOTE-PROVIDER: Add shared options strategy engine contracts and tests (checkpoint)
- [Options Strategy Engine — Hybrid Quote Provider] 114-115_SHARED-DOCS-HYBRID-QUOTE-PROVIDER: Refine hybrid quote provider PRD (checkpoint)
- [Options Position Strategy Engine] 108-108_SHARED-DOCS-OPTIONS: Checkpoint options strategy engine blueprint docs (checkpoint)

## [2026-08-06]

### Added
- [Spread Time Series Viewer] 77-83_77-84_BE-IMPL-SPREAD-VIEWER: Add fetchWithRetry POST support and spread proxy
- [Spread Time Series Viewer] 77-85_BE-IMPL-SPREAD-VIEWER: Add spread run orchestrator, worker, and model
- [Spread Time Series Viewer] 77-86_BE-CONFIG-SPREAD-VIEWER: Add Firestore rules and code review for spread viewer backend
- [Spread Time Series Viewer] 77-80_SHARED-IMPL-SPREAD-VIEWER: Add shared types and OCC contract ID helpers
- [Spread Time Series Viewer] 77-80_DOCS-DOCS-SPREAD-VIEWER: Add code review doc for SHARED task

### Changed
- [Spread Time Series Viewer] 77-80_CHORE-CHORE-SPREAD-VIEWER: Remove @topic tags after ship
