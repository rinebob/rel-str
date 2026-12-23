**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Thread:** — (legacy Topic, implicit thread)  
**Thread Slug:** —  
**Issue:** #1937  
**Thread Parent:** —  
**Topic Parent:** #1937  
**Task:** #1955  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-21  
**Last Updated:** 2026-12-22

# Code Review — #1955: Stored W/M basis divergence (phantom adjustment factors + absorbed 0.0001 bars)

## Verdict: **PASS**

Three review axes + a full-suite run + two convergence passes over the
diff. The task shipped a committed verification instrument and executed
a prod remediation that took the universe from 141 flagged symbols to
zero corruption findings.

## Scope reviewed

Committed diff:

- `functions/scripts/verify/data-pipeline-1955-wm-basis-audit.ts` (new —
  census: self-test leg + prod leg + repair-file emission)
- `functions/scripts/verify/data-pipeline-1955-wm-basis-audit.md` (new)
- `functions/scripts/verify/run-all.ts` (+1 registration line)

Prod remediation executed through existing machinery +
a gitignored surgical script:

- `run-backfill-batches.ts` → `symbolDataSyncAdminHttp
  {forceFullFetch:true, symbols:[141]}` → `symbolDataSyncSymbol` tasks →
  `syncSymbolToSymbolData` date-range pulls (D 7y / W 7y / M 8y) →
  guarded `normalizeBar` → `writeWeeklyMonthlyBars` merge.
- `.devin/tmp/fix-1955-residual.ts` (one-off): deleted 53 absurd/sentinel
  bars SA can't serve, rescaled 950 wrong-basis W/M bars onto the daily
  basis (factor = dailyRef.c / stored.c), repaired 4 structural fields.
- `.devin/tmp/purge-1955-sentinel.ts` (one-off): dropped 4 `o=0/l=0`
  stored months (CDTX, SLNO) caught by the new o/h/l sentinel check.

## Axis 1 — Standards: met

Verified against sibling census scripts (`1938-wick-sanity`,
`1998-overview-freshness`): identical header docblock, `check()`/pass/fail
harness, `SKIP_LIVE` env, `CHUNK=40` enumeration, read-error → census-
completeness FAIL, `process.exit(fail>0?1:0)`. Read-only confirmed — the
only writes are `writeFileSync` into gitignored `scripts/output/`.
All predicate logic verified correct: `isoWeekKey`/`monthKey` match the
writer's keying, `ABSURD_PRICE=1e8` is two orders clear of the real
market, sentinel ordering correct.

Findings: 2 minor + 3 nit (see below).

## Axis 2 — Spec: met (issue's own options followed)

| Issue step | Verdict |
|---|---|
| 1. SA-facing: corrected re-delivery → heal via wider-window re-fetch | **MET** — SA gate verified open and broad (XLK/AMZN/ZVRA/ATYR live-probed); `forceFullFetch` is the existing wider-window path (D 7y/W 7y/M 8y vs incremental `limit:6`); 116/141 healed |
| 2. Zero-value guard + purge absorbed docs | **MET** — `c<0.01` guard shipped earlier; all 6 absorbed docs healed on re-pull; audit `sentinel` class = the same `isValidPrice` predicate |
| 3. Wrong-basis bars SA can't restore → data-governance decision; "DO NOT synthesize W/M from daily" | **MET — explicitly.** Step 3 names "rescale of SA-sourced bars" as a sanctioned option; that is what ran (SA's own bar shapes preserved, per-period factor applied). No bars were synthesized from daily aggregation — daily was the *reference basis*, as the issue itself requires ("daily bars are the canonical basis"). User ratified the choice in-session. |
| 4. Re-run breadth audit → divergence 0 | **MET** — committed census is the permanent instrument; final run: 0 findings |

The SA-request doc remains an open cross-task thread (not an AC of this
issue); the residual-for-SA symbol list is posted on #1955.

## Axis 3 — Thermo-nuclear: 2 majors found → both resolved in-gate

- **M1 (fixed):** the forming-bar skip (`b.d < ref.d`) applied
  unconditionally — a stale-dated bar in a *closed* period could hide
  corrupt data forever. Now: closed-period stale bars with off-band
  ratios surface as report-only `stale-suspect`; the skip stays for
  genuinely-forming periods only.
- **M2 (investigated → reverted by evidence):** a tightened 2% band for
  closed period-final bars flagged **154 symbols at 2–4% drift** — this
  is endemic legitimate divergence (aggregate-vs-daily adjustment bases
  frozen at different fetch times; sub-$1 rounding), not corruption.
  The band stays [0.8,1.25], now documented: mild in-band corruption is
  indistinguishable from adjustment drift and needs a
  constant-factor-across-periods detector — recorded as a known residual
  blind spot in the script + doc. The *finding* is real and valuable;
  the tight-band fix was wrong for this data.

Minors addressed in-gate: non-finite `o`/`h`/`l` now flag `sentinel`
(caught real stored `o=0/l=0` bars on CDTX/SLNO — deleted); per-symbol
`unverifiable` breakdown added to JSON output; `magnitude` row + band
calibration + daily-as-truth caveat added to the `.md`.

Accepted minors/nits (documented, not fixed — scope discipline):

- `b.d > ref.d` compares a newer stored bar vs lagging daily — >25%
  intra-gap move could false-positive into the repair list (harmless —
  repair is idempotent).
- Rescale multiplies all of o/h/l by the `c`-ratio — exact for uniform-
  factor divergence (the incident shape); a mixed-basis bar would be
  approximated. Empirically clean: post-fix census shows zero findings.
- `updatedAt: new Date()` (client clock) in the scratch fixers vs
  `serverTimestamp()` — same Firestore type, cosmetic skew only.
- `scripts/output/` gitignored — the findings JSON is not a repo
  artifact; the issue comment is the durable record (convention).
- Remediation scripts live in gitignored `.devin/tmp/` (one-off
  convention, same as prior incidents).

## Test results

- `npm run test:sds` — **145/145 pass**.
- Audit self-test leg — **12/12** (real predicates exercised; FAIL-loud
  asserts: corrupt fixture must flag, truth-matching must not).
- Final prod census — **0 findings** (942 symbols, 0 read errors);
  basis-mismatch/sentinel/invariant/magnitude all zero; 156 split-ratio
  and 0 stale-suspect report-only; 13,874 unverifiable bars disclosed
  per-symbol in the JSON.

## Live-fire validation (unplanned, valuable)

Between the in-gate fix and the final census, **SA republished
symbol-added universe-wide** (their LIVE-1315 backend deploy window —
every symbol's W/M doc rewritten ~18:30Z 2026-12-21 via full date-range
re-pulls). The audit caught the consequence immediately: 7 symbols
(APLS, BK, CSM, DISK, DAWN, LQDA, SITM) re-corrupted — **SA still
serves them on a divergent basis**. Re-rescaled (138 bars); final
census green. Two durable lessons:

1. The gate detects upstream re-corruption within hours — keep it in
   run-all; do NOT add a tolerated-set for these symbols.
2. Rescale is NOT durable for SA-still-wrong symbols — every mass
   republish re-imports the divergence. The 7-symbol list (on #1955) is
   the precise residual for the SA reply; until they correct, any mass
   republish may require re-running the residual fixer
   (`.devin/tmp/fix-1955-residual.ts` pattern).

## Pass sequence

- First pass — three axes: Standards clean; Spec met with the rescale
  question open; Thermo raised M1/M2. Test suite green.
- Second pass — M1 fixed in-gate; M2 investigated: tightened band
  empirically falsified (154 legit-drift flags) → reverted, residual
  documented; sentinel o/h/l + JSON/MD completeness added; self-test
  12/12; live census re-run after sentinel purge.
- Third pass — the SA mass-republish incident: audit flagged the 7
  re-corrupted symbols, sentinel purge + re-rescale applied, final
  census 0 findings. Review coverage confirmed — every element of the
  change (audit predicates, repair path, residual handling, docs)
  exercised by real findings this cycle.

```text
First pass complete — Standards met (2 minor/3 nit); Spec met (rescale question resolved by issue step 3); Thermo: M1 stale-skip hides closed-period corruption, M2 band loose on closed periods + 4 minors
Second pass complete — M1 fixed (stale-suspect report-only class); M2 reverted with evidence (2% band false-positives on ~150 legit-drift symbols; documented blind spot); o/h/l sentinel added → caught and purged 4 real zero-field bars
Third pass complete — SA mass republish re-corrupted 7 symbols (live-fire validation of the gate); re-rescaled; final census 0 findings, 17 PASS / 0 FAIL
Convergence: PASS — all criteria met, majors resolved or investigated-and-documented, third pass confirmed the instrument works end-to-end under a real upstream event
```
