# SA Feature Request: "Add symbol to tracked universe" partner endpoint

**Audience:** SavantApi (SA) backend — feature request + contract spec.
**Origin:** Savant Trader (ST) — rinebob/rel-str, Thread #1345 (Add to Tracked), Topic #465 (Watchlist management)
**Status:** SUPERSEDED as of 2026-11-30 — SA shipped the endpoint as `partnerAddTrackedSymbolV2`; the as-built contract lives at `av-proxy-api/docs/partner/add-tracked-symbol-endpoint.md` and this request spec is historical. ST-side reconciliation tracked in BUG #1839 (V2 path, `status:'failed'` event handling, response normalization).

## What we're asking SA to build

A partner-callable endpoint that enrolls a symbol in SA's tracked-symbols universe — the same list `partnerListTrackedSymbolsV2` enumerates — and routes the symbol through SA's normal onboarding: add → D/W/M backfill → publish `partner-symbol-added` when backfill completes.

An earlier ST PRD (late Oct 2026) noted "the partner endpoint is being built on the SA side in parallel." If it's already live or near-live, this doc becomes a contract-confirmation checklist instead of new work — please flag which.

## How ST will use it

Filing a symbol into an interest list (PRIMARY or SECONDARY) is the promote gesture: one user action both files the symbol locally and calls this endpoint. ST never promotes outside those two lists — suppression buckets (AVOID/HIDE) and the NEW inbox never trigger enrollment.

Usage shape:

- **Per-symbol calls.** A user filing rows one at a time during scanner/chart triage. No bulk payload needed for v1, but batch support is a nice-to-have for later.
- **Moderate rate.** Human triage pace — a handful of calls per session, not bulk imports.
- **End-to-end latency expectation ~1–2 minutes** (add → publish). ST's UX is built on "keep triaging; it's tracked by the time you look again" — confirm the realistic window so we can set expectations.

## Contract we need

### Transport

- **Path/method** — assumed to hang off the same function host as `partnerListTrackedSymbolsV2` (e.g. `partnerAddTrackedSymbol` — confirm actual name).
- **Auth** — same OIDC service-account proxy pattern as the existing partner endpoints (Bearer ID token minted by the ST caller service account, audience = function URL). Flag any grant/role the ST caller SA needs on the SA project before calls succeed.
- **Request schema** — `{ symbol: string }` minimum; optionally `source` (see attribution below). Confirm allowed fields.
- **Response schema** — synchronous accept/reject strongly preferred so ST can mark the pending state rejected immediately (see semantics below). If the ack is enqueue-only, say so.

### The closed loop (critical)

```
POST add → SA tracks symbol → SA backfills D/W/M → SA publishes partner-symbol-added
     → ST processSymbolAdded (existing consumer) → symbol-data backfill
     + st-symbols enable + overview + single-symbol ST run
```

The endpoint must trigger the **`partner-symbol-added` publish automatically** once backfill completes — same schema as SA-initiated onboarding (`{symbols[], addedAtUTC, availableIntervals, source}`). If the publish is a separate manual step on SA's side, that's a different integration — flag it.

### Semantics to pin

- **Source attribution.** The publish should carry `source` through to ST's consumer. ST stamps `st-symbols.source = 'manual-add'` for user-promoted symbols and uses it to skip the NEW-inbox landing (`addSymbolToDefaultList`) — a manually promoted symbol is already filed where the user put it, so dropping it in NEW would corrupt its exclusive-list membership. SA-initiated onboarding keeps landing in NEW as today.
- **Idempotent re-add.** Re-adding an already-tracked symbol should no-op cleanly (no duplicate publish spam needed; a harmless re-publish is acceptable since ST's consumer merges). ST's UI dedupes, but stale caches make repeat calls inevitable.
- **Rejects.** Delisted / non-equity / unsupported symbols need a machine-readable rejection (error code or per-symbol failure entry) — ST surfaces it to the user and marks the pending record rejected.
- **Latency documentation.** Typical add → publish window (ST assumes ~1–2 min — confirm).

## What ST builds on its side (context only — tracked in rel-str #1345)

- `promoteToTracked` callable → SA endpoint; fired as a sidecar of the existing `toggleSymbolInList`/`moveToList` write path when the target list is PRIMARY/SECONDARY and the symbol is untracked.
- A pending record (`st-symbols/{SYM}` with `enabled:false`, `source:'manual-add'`, `promotion.status:'pending'`) written at call time; the existing `partner-symbol-added` consumer upgrades it to `enabled:true` — dedup, audit trail, and the reject seam in one doc.
- Surface affordances: scanner row list menu (already files; gains enrollment), chart-view filing chips (unhidden for untracked symbols; replaces the "Add to tracked" stub).
- Everything after the publish is already built — `processSymbolAdded` runs unchanged except the NEW-landing gate described above.

## Future ask (not this feature)

A **remove-from-tracked** endpoint (demote/undo). Out of scope for v1 — no ST work is planned — but flagging it now so the add contract doesn't paint us into a corner (e.g., a symmetric `partnerRemoveTrackedSymbol` with the same auth/shape).

## Interim fallback (only if the endpoint is far out)

If this is weeks away, tell us — ST could ship an ST-side-only interim (write `st-symbols` + run the `processSymbolAdded` steps directly via the existing symbol-data backfill). Downside: the symbol still isn't in `partnerListTrackedSymbolsV2`, so surfaces keyed on the universe (scanner tracked badge, nightly SDS sync) won't see it until SA tracks it for real — a "tracked" symbol that silently decays. We'd rather not build it; only worth doing if the endpoint timeline is long.

## Acceptance

- ST enrolls a symbol with one authenticated call from the ST project — no SA-project credentials needed on the caller.
- The add flows through SA's normal onboarding: `partner-symbol-added` fires on backfill completion with `source` attribution, and the symbol appears in `partnerListTrackedSymbolsV2` within a documented window.
- Documented: endpoint contract, auth/grant requirements, idempotency and rejection semantics, expected add→publish latency.
