/**
 * Chart View Viewport Service
 *
 * List/scan source selection for the chart-view page — the lean counterpart
 * to the retired ChartReviewViewportService: same cross-store derivation
 * minus TriageStore (chart-view has no run/review coupling, #1232/#1256).
 */
import { Injectable, inject, computed, signal } from '@angular/core';

import {
  DERIVED_ANY,
  isLiveListFilter,
  isScanSource,
  scanSourceRecipeId,
  NO_MEMBERSHIP,
  OPTIONS_ENABLED,
  type DerivedListFilter,
  type SymbolListFilter,
} from '../common/constants';
import { resolveDerivedSymbols } from '../utils/utils';
import { SymbolListStore } from '../stores/symbol-list.store';
import { LatestRunStore } from '../stores/latest-run.store';

@Injectable({ providedIn: 'root' })
export class ChartViewViewportService {
  private readonly symbolListStore = inject(SymbolListStore);
  private readonly latestRunStore = inject(LatestRunStore);

  /** The selected source — 'ALL', a list key, NO_MEMBERSHIP, or
   *  'scan:{recipeId}'. List and scan sources are mutually exclusive by
   *  construction: this single slot is the only source state. */
  readonly activeSource = signal<SymbolListFilter>('ALL');

  /** Scan-source filter — hide rows already in the tracked universe
   *  (default on: scans exist to surface NEW symbols; OFF shows every
   *  row so tracked ones are never locked out, #1258). List sources
   *  ignore it. */
  readonly newOnly = signal(true);

  /** The selected derived pick (#1991) — DERIVED_ANY = no narrowing.
   *  Root-scoped like activeSource: the pick persists across page
   *  visits. zw:* keys are compile-time constants — no liveness mask. */
  readonly activeDerived = signal<DerivedListFilter>(DERIVED_ANY);

  /** Grouped derived-filter options for the second dropdown — the
   *  #1992 header binding seam. */
  readonly derivedFilterOptionGroups = computed(() => this.symbolListStore.derivedFilterOptionGroups());

  /** The live source — masks a deleted list key back to 'ALL'. Scan keys
   *  are never live-list filters and pass through untouched. */
  readonly activeList = computed<SymbolListFilter>(() => {
    const source = this.activeSource();
    if (isScanSource(source)) return source;
    return isLiveListFilter(source, (key) => this.symbolListStore.byKey().has(key))
      ? source
      : 'ALL';
  });

  /**
   * Pane symbols for the active source:
   * - 'ALL': union of every list's members
   * - NO_MEMBERSHIP: untriaged tracked symbols
   * - list key: that list's members
   * - 'scan:{id}': the cache doc's row tickers — New-only filtered to
   *   untracked symbols while the toggle is on (#1258)
   */
  readonly viewportSymbols = computed((): string[] => {
    const source = this.activeList();

    if (isScanSource(source)) {
      const recipeId = scanSourceRecipeId(source);
      const tickers = new Set(
        (recipeId ? this.latestRunStore.rowsFor(recipeId) : []).map((r) => r.ticker),
      );
      if (!this.newOnly()) return [...tickers];
      const tracked = new Set(this.symbolListStore.trackedSymbols());
      return [...tickers].filter((t) => !tracked.has(t));
    }

    const resolveSourceSymbols = (): string[] => {
      if (source === 'ALL') {
        // Union of real list members only — derived zw:* lists live in
        // symbolLists for keyed lookups but aren't "the user's lists".
        const all = new Set<string>();
        for (const def of this.symbolListStore.catalog()) {
          for (const s of def.symbols) all.add(s);
        }
        return [...all];
      }

      if (source === NO_MEMBERSHIP) {
        return this.symbolListStore.untriagedSymbols();
      }

      if (source === OPTIONS_ENABLED) {
        const enabled = new Set(
          this.symbolListStore.optionsEnabledSymbols().map((s) => s.toUpperCase()),
        );
        return this.symbolListStore
          .trackedSymbols()
          .filter((s) => enabled.has(s.toUpperCase()));
      }

      return this.symbolListStore.symbolLists()[source] ?? [];
    };
    const resolved = resolveSourceSymbols();

    // Derived post-filter (#1991) — every list-class source narrows to
    // `source ∩ derived`; scan sources returned above, unhandled by
    // design. Empty set empties the pane, never falls back.
    const derived = resolveDerivedSymbols(this.symbolListStore.symbolLists(), this.activeDerived());
    return derived ? resolved.filter((s) => derived.has(s.toUpperCase())) : resolved;
  });

  /** Set the active source. NO_MEMBERSHIP, OPTIONS_ENABLED and scan
   *  sources (with New-only on) all need the tracked-symbols universe —
   *  load it lazily so the filter never runs against an unloaded empty
   *  set. */
  setActiveSource(source: SymbolListFilter): void {
    if (
      source === NO_MEMBERSHIP ||
      source === OPTIONS_ENABLED ||
      (isScanSource(source) && this.newOnly())
    ) {
      this.symbolListStore.loadTrackedSymbols();
    }
    this.activeSource.set(source);
  }

  /** Flip the scan-source New-only filter. Turning it on filters against
   *  the tracked universe — ensure it is loaded first. */
  setNewOnly(value: boolean): void {
    if (value && isScanSource(this.activeSource())) {
      this.symbolListStore.loadTrackedSymbols();
    }
    this.newOnly.set(value);
  }

  /** Set the derived pick — DERIVED_ANY clears the intersect. */
  setActiveDerivedFilter(filter: DerivedListFilter): void {
    this.activeDerived.set(filter);
  }
}
