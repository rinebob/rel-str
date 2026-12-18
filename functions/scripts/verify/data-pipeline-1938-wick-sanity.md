# data-pipeline-1938-wick-sanity — verify guide (task #1938)

Verification for the giant-upper-wick ingest guard. SA's
`partnerTimeSeriesV2` served corrupt `h` values (2026-12-07 → 12-10) that
flowed silently into stored `symbol-data` bars. `normalizeBar` now:

- **repairs structural impossibles** — `h < max(o,c)` → `h = max(o,c)`;
  `l > min(o,c)` → `l = min(o,c)`. These are corrupt by definition; zero
  false-positive risk.
- **flags implausible wicks** — `h > 1.5×body` or `l < body/1.5` pushes a
  date-prefixed `d:h-flag@Nx` / `d:l-flag@Nx` entry into the optional
  `repairs` sink, but the served value is stored unchanged.

**Why flag-only, not clip:** a real bar can legitimately exceed any
static bound — VTYX 2026-01-06 (`h=25` vs body `10.05`, +149%) is real,
verified against SA's feed, as are COVID-era and IPO-week weekly wicks.
Clipping falsifies real history permanently; a stored corrupt wick
self-heals via merge-by-date once upstream re-serves. The incident's
actual failure was *silent* propagation — the flag + `sds_worker_bars_repaired` /
`symbol_data_backfill_bars_repaired` warn-logs close that gap. The logs
split `structural` (repaired impossibles — always corruption) from
`flagged` (implausible wicks — possibly real) so an alert on the count
can tell "upstream broke" from "a squeeze day."

## Script: `data-pipeline-1938-wick-sanity.ts`

```bash
cd functions
npx tsx scripts/verify/data-pipeline-1938-wick-sanity.ts
SKIP_LIVE=true npx tsx scripts/verify/data-pipeline-1938-wick-sanity.ts
```

| Flag / env | Effect |
|---|---|
| `SKIP_LIVE=true` | Runs leg 1 only — no ADC needed, no prod reads. |

### Leg 1 — seam self-test (offline)

SA-shaped raw bars through the real `normalizeBar`:

- TTMI incident shape (`h` ≈ 2× body) → `2026-12-09:h-flag@2.0x`, value preserved.
- VTYX-shape real spike (`h` = 2.5× body) → bar survives intact.
- ELVN-shape corrupt low (`l` ≈ body/22, live-served 2026-12-17) →
  `l-flag` entry, value preserved.
- Structural impossibles (`h` under body, `l` above body) → repaired to body.
- FAIL-loud proof: asserts the flag entry is emitted.

### Leg 2 — prod census (needs ADC, read-only)

Scans every `symbol-data` doc: **all** bars in **all** daily year shards
plus **all** bars in `weekly/all` and `monthly/all` — residual corruption
in older shards is covered, not just the incremental fetch window.

- `>50%` wick on a **daily** bar → FAIL, unless the `symbol:date` pair is:
  - in `KNOWN_REAL_SPIKES` — probed upstream and SA re-serves the
    identical value (stored is served-truth; most are real microcap
    spikes — SRRK 32M vol, VIR 12M vol, MNPR/EDRY/RZLT squeeze days), or
  - in `KNOWN_UPSTREAM_ANOMALIES` **and** inside `HEAL_WINDOW_DAYS` (30d)
    of the bar date — SA serving the incident signature live; stored
    matches upstream verbatim, so it self-heals on re-pull once SA
    fixes. Past the window a still-flagged bar is unhealed residual →
    FAIL. First live catch 2026-12-17 (`SITM` h=472, `ELVN` l=2.31):
    SA corrected within ~25 min, stored bars healed on the next
    re-serve, entries removed — end-to-end proof of heal-on-repull.
- `>50%` wick on a **weekly or monthly** bar → report-only (COVID-era and
  squeeze weeks legitimately exceed it).
- 5–50% wicks → report-only context count.
- Any consecutive same-ISO-week weekly bars → dup-period count (#1941
  class; reads 0 post-dedup-fix).
- Any per-symbol read error → FAIL (a skipped symbol could hide
  corruption — a partial census proves nothing).

**PASS:** all checks PASS, exit 0. **FAIL:** any daily bar outside the
tolerated set carries a >50% wick — upstream corruption or unhealed
residual damage; investigate before shipping data-pipeline changes.

### Re-validating `KNOWN_REAL_SPIKES`

The tolerated set is static — it does not drift-check itself. To
re-validate an entry, fetch the bar upstream:

```bash
cd functions
npx tsx -e "import { callPartnerTimeSeries } from './src/partner-proxy'; \
  callPartnerTimeSeries({ symbol: 'VTYX', interval: 'DAILY', adjusted: true, \
    from: '2026-01-02', to: '2026-01-09', limit: 10 }).then(r => console.log(r.bars))"
```

If upstream no longer serves the spiked `h`, remove the entry — the
stored bar will heal on the next re-pull and the gate stays green.

### `KNOWN_UPSTREAM_ANOMALIES` lifecycle

Entries here are **upstream bugs in flight** — the served value matches
our stored value, so the right fix is upstream-side plus a re-pull, not
a local patch. Triage for each new catastrophic daily hit:

1. Probe upstream for the same bar (snippet above). If SA serves a
   different value, the stored bar is stale residual → investigate the
   sync path, do not tolerate.
2. If SA serves the same corrupt-looking value, add `SYMBOL:date` to
   `KNOWN_UPSTREAM_ANOMALIES` and report it to SA.
3. When SA confirms a fix (or the served values simply correct — the
   2026-12-17 SITM/ELVN anomalies self-corrected upstream within ~25
   min), let the re-pull heal the stored bar, then remove the entry.
   The 30-day window is the backstop: if it expires while the bar still
   flags, the FAIL means cleanup needs a targeted re-pull/backfill.
