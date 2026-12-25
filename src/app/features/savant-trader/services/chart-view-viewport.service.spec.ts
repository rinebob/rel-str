/// <reference types="jest" />
import { TestBed } from '@angular/core/testing';
import { computed, provideZonelessChangeDetection, signal } from '@angular/core';

import { SymbolListStore } from '../stores/symbol-list.store';
import { LatestRunStore } from '../stores/latest-run.store';
import { ChartViewViewportService } from './chart-view-viewport.service';
import { DERIVED_ANY, NO_MEMBERSHIP, OPTIONS_ENABLED, isScanSource, scanSourceRecipeId, type DerivedListFilter } from '../common/constants';
import type { RhSelectOptionGroup } from '../components/rh-select-menu/rh-select-menu.component';
import type { SymbolListDef } from '../common/symbol-list-defs';
import type { ScanLatestRun } from '@st/scanner';
import { scanRun } from '../testing/scan-fixtures';

function listDef(key: string, symbols: string[]): SymbolListDef {
  return { key, label: key, order: 100, role: 'nonexclusive', hidden: false, symbols };
}

describe('isScanSource / scanSourceRecipeId', () => {
  it('scan:{recipeId} keys parse back to the recipe id', () => {
    expect(isScanSource('scan:quality-large')).toBe(true);
    expect(scanSourceRecipeId('scan:quality-large')).toBe('quality-large');
  });

  it('list keys, ALL, and NO_MEMBERSHIP are never scan sources', () => {
    expect(isScanSource('ALL')).toBe(false);
    expect(isScanSource(NO_MEMBERSHIP)).toBe(false);
    expect(isScanSource('my-picks')).toBe(false);
    expect(scanSourceRecipeId('my-picks')).toBeNull();
  });
});

describe('ChartViewViewportService', () => {
  function setup(
    catalog: SymbolListDef[] = [],
    untriaged: string[] = [],
    tracked: string[] = [],
    latestRuns: Map<string, ScanLatestRun> = new Map(),
    zwLists: Record<string, string[]> = {},
    enabled: string[] = [],
  ) {
    const listCatalog = signal(catalog);
    const symbolListStore = {
      catalog: computed(() => listCatalog()),
      byKey: computed(() => new Map(listCatalog().map((d) => [d.key, d]))),
      symbolLists: computed(() => ({
        ...Object.fromEntries(listCatalog().map((d) => [d.key, d.symbols])),
        ...zwLists,
      })),
      untriagedSymbols: signal(untriaged),
      trackedSymbols: signal(tracked),
      optionsEnabledSymbols: signal(enabled),
      derivedFilterOptionGroups: signal<RhSelectOptionGroup<DerivedListFilter>[]>([]),
      loadTrackedSymbols: jest.fn(),
    };
    // Signal-backed mock — same contract as the real store (latestRuns
    // signal + rowsFor reading it), not a closed-over snapshot.
    const runsSignal = signal(latestRuns);
    const latestRunStore = {
      latestRuns: runsSignal,
      rowsFor: jest.fn((recipeId: string) => runsSignal().get(recipeId)?.rows ?? []),
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: SymbolListStore, useValue: symbolListStore },
        { provide: LatestRunStore, useValue: latestRunStore },
      ],
    });
    return {
      service: TestBed.inject(ChartViewViewportService),
      listCatalog,
      symbolListStore,
      latestRunStore,
    };
  }

  it('defaults to ALL — the union of every list member, deduped', () => {
    const { service } = setup([
      listDef('primary', ['AAPL', 'MSFT']),
      listDef('secondary', ['MSFT', 'TSLA']),
    ]);
    expect(service.activeList()).toBe('ALL');
    expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT', 'TSLA']);
  });

  it('a list source returns that list’s members', () => {
    const { service } = setup([listDef('primary', ['AAPL'])]);
    service.setActiveSource('primary');
    expect(service.viewportSymbols()).toEqual(['AAPL']);
  });

  it('a zw:* source resolves the derived list — and is never masked to ALL', () => {
    const { service } = setup(
      [listDef('primary', ['AAPL'])],
      [],
      [],
      new Map(),
      { 'zw:w-long': ['AAPL', 'MSFT'] },
    );
    service.setActiveSource('zw:w-long');
    expect(service.activeList()).toBe('zw:w-long');
    expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT']);
  });

  it('the ALL union excludes derived zw:* lists — only real list members', () => {
    const { service } = setup(
      [listDef('primary', ['AAPL'])],
      [],
      [],
      new Map(),
      { 'zw:w-long': ['MSFT', 'TSLA'] },
    );
    expect(service.viewportSymbols()).toEqual(['AAPL']);
  });

  it('NO_MEMBERSHIP returns untriaged symbols and lazily loads the tracked universe', () => {
    const { service, symbolListStore } = setup([], ['NEW1', 'NEW2']);
    service.setActiveSource(NO_MEMBERSHIP);
    expect(service.viewportSymbols()).toEqual(['NEW1', 'NEW2']);
    expect(symbolListStore.loadTrackedSymbols).toHaveBeenCalled();
  });

  it('OPTIONS_ENABLED resolves enabled ∩ tracked and lazily loads the tracked universe (#1869)', () => {
    const { service, symbolListStore } = setup(
      [],
      [],
      ['AAPL', 'MSFT', 'TSLA'],
      new Map(),
      {},
      ['AAPL', 'MSFT', 'QQQ'],
    );
    service.setActiveSource(OPTIONS_ENABLED);
    // QQQ is enabled but untracked; TSLA tracked but not enabled.
    expect(service.activeList()).toBe(OPTIONS_ENABLED);
    expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT']);
    expect(symbolListStore.loadTrackedSymbols).toHaveBeenCalled();
  });

  it('OPTIONS_ENABLED with an empty mirror yields an empty pane — no ALL fallback, no error (#1869)', () => {
    const { service } = setup([listDef('primary', ['AAPL'])], [], ['AAPL']);
    service.setActiveSource(OPTIONS_ENABLED);
    expect(service.activeList()).toBe(OPTIONS_ENABLED);
    expect(service.viewportSymbols()).toEqual([]);
  });

  it('a deleted list key masks back to ALL', () => {
    const { service, listCatalog } = setup([listDef('gone', ['AAPL'])]);
    service.setActiveSource('gone');
    expect(service.activeList()).toBe('gone');
    listCatalog.set([]);
    expect(service.activeList()).toBe('ALL');
  });

  it('scan:{id} sources are live keys — never masked to ALL; a cold cache yields an empty pane (#1258)', () => {
    const { service } = setup([listDef('primary', ['AAPL'])]);
    service.setActiveSource('scan:quality-large');
    expect(service.activeList()).toBe('scan:quality-large');
    expect(service.viewportSymbols()).toEqual([]);
  });

  it('a scan source resolves the cache doc rows to tickers (#1258)', () => {
    const { service } = setup(
      [],
      [],
      [],
      new Map([['quality-large', scanRun('quality-large', ['NEW1', 'NEW2'])]]),
    );
    service.setActiveSource('scan:quality-large');
    expect(service.viewportSymbols()).toEqual(['NEW1', 'NEW2']);
  });

  it('New-only on a scan source lazily loads the tracked universe — the filter never runs against [] (#1258)', () => {
    const { service, symbolListStore } = setup(
      [],
      [],
      [],
      new Map([['gainers', scanRun('gainers', ['NEW1'])]]),
    );
    service.setActiveSource('scan:gainers');
    expect(symbolListStore.loadTrackedSymbols).toHaveBeenCalled();
    // Toggling back on while a scan is active re-ensures the load.
    symbolListStore.loadTrackedSymbols.mockClear();
    service.setNewOnly(false);
    expect(symbolListStore.loadTrackedSymbols).not.toHaveBeenCalled();
    service.setNewOnly(true);
    expect(symbolListStore.loadTrackedSymbols).toHaveBeenCalled();
  });

  it('a scan source dedupes repeated tickers like the ALL path (#1258)', () => {
    const { service } = setup(
      [],
      [],
      [],
      new Map([['gainers', scanRun('gainers', ['NEW1', 'NEW1', 'NEW2'])]]),
    );
    service.setActiveSource('scan:gainers');
    expect(service.viewportSymbols()).toEqual(['NEW1', 'NEW2']);
  });

  it('New only (default on) filters scan rows to symbols outside the tracked universe (#1258)', () => {
    const { service } = setup(
      [],
      [],
      ['TRACKED1'],
      new Map([['gainers', scanRun('gainers', ['NEW1', 'TRACKED1', 'NEW2'])]]),
    );
    service.setActiveSource('scan:gainers');
    // Tracked rows are filtered out by default…
    expect(service.newOnly()).toBe(true);
    expect(service.viewportSymbols()).toEqual(['NEW1', 'NEW2']);
    // …and reappear when the toggle goes off — all rows, original order.
    service.setNewOnly(false);
    expect(service.viewportSymbols()).toEqual(['NEW1', 'TRACKED1', 'NEW2']);
    service.setNewOnly(true);
    expect(service.viewportSymbols()).toEqual(['NEW1', 'NEW2']);
  });

  it('the New-only toggle never filters list sources (#1258)', () => {
    const { service } = setup([listDef('primary', ['AAPL', 'MSFT'])], [], ['AAPL', 'MSFT']);
    service.setActiveSource('primary');
    service.setNewOnly(true);
    expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT']);
    service.setNewOnly(false);
    expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT']);
  });

  it('selecting a list after a scan source leaves exactly one active source', () => {
    const { service } = setup([listDef('primary', ['AAPL'])]);
    service.setActiveSource('scan:quality-large');
    service.setActiveSource('primary');
    expect(service.activeList()).toBe('primary');
    expect(service.viewportSymbols()).toEqual(['AAPL']);
  });

  // #1991 — the derived pick intersects the resolved source set: the pane
  // renders `list ∩ derived` via the shared resolveDerivedSymbols seam.
  // Scan sources are unhandled by design — the pick never narrows them.
  describe('derived filter (#1991)', () => {
    const zw = { 'zw:w-long': ['AAPL'] };

    it('defaults to DERIVED_ANY — the source pick alone decides the pane', () => {
      const { service } = setup([listDef('primary', ['AAPL', 'MSFT'])], [], [], new Map(), zw);
      expect(service.activeDerived()).toBe(DERIVED_ANY);
      expect(service.derivedFilterOptionGroups()).toEqual([]);
      service.setActiveSource('primary');
      expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT']);
    });

    it('intersects a named list — a list member outside the window drops', () => {
      const { service } = setup([listDef('primary', ['AAPL', 'MSFT'])], [], [], new Map(), zw);
      service.setActiveSource('primary');
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual(['AAPL']);
    });

    it('excludes a window member that is not in the list — derived never widens the pool', () => {
      const { service } = setup(
        [listDef('primary', ['AAPL'])],
        [],
        [],
        new Map(),
        { 'zw:w-long': ['AAPL', 'TSLA'] },
      );
      service.setActiveSource('primary');
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual(['AAPL']);
    });

    it('narrows the ALL union — tracked ∩ derived', () => {
      const { service } = setup(
        [listDef('primary', ['AAPL', 'MSFT']), listDef('secondary', ['TSLA'])],
        [],
        [],
        new Map(),
        zw,
      );
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual(['AAPL']);
    });

    it('narrows the untriaged pool — NO_MEMBERSHIP ∩ derived', () => {
      const { service } = setup([], ['NEW1', 'NEW2'], [], new Map(), { 'zw:w-long': ['NEW2'] });
      service.setActiveSource(NO_MEMBERSHIP);
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual(['NEW2']);
    });

    it('an absent zw:* key narrows to empty — never pass-through', () => {
      const { service } = setup([listDef('primary', ['AAPL'])], [], [], new Map(), zw);
      service.setActiveSource('primary');
      service.setActiveDerivedFilter('zw:w-short');
      expect(service.viewportSymbols()).toEqual([]);
    });

    it('empty intersection → empty pane, no fallback', () => {
      const { service } = setup(
        [listDef('primary', ['MSFT'])],
        [],
        [],
        new Map(),
        zw,
      );
      service.setActiveSource('primary');
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual([]);
    });

    it('DERIVED_ANY restores the full resolved pool', () => {
      const { service } = setup([listDef('primary', ['AAPL', 'MSFT'])], [], [], new Map(), zw);
      service.setActiveSource('primary');
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual(['AAPL']);
      service.setActiveDerivedFilter(DERIVED_ANY);
      expect(service.viewportSymbols()).toEqual(['AAPL', 'MSFT']);
    });

    it('the pick persists across source switches — root-scoped like activeSource', () => {
      const { service } = setup(
        [listDef('primary', ['AAPL', 'MSFT']), listDef('secondary', ['TSLA', 'NVDA'])],
        [],
        [],
        new Map(),
        { 'zw:w-long': ['AAPL', 'NVDA'] },
      );
      service.setActiveDerivedFilter('zw:w-long');
      service.setActiveSource('primary');
      expect(service.viewportSymbols()).toEqual(['AAPL']);
      service.setActiveSource('secondary');
      expect(service.viewportSymbols()).toEqual(['NVDA']);
    });

    it('scan sources are unhandled — the derived pick never narrows scan rows', () => {
      const { service } = setup(
        [],
        [],
        [],
        new Map([['gainers', scanRun('gainers', ['NEW1', 'NEW2'])]]),
        zw,
      );
      service.setNewOnly(false);
      service.setActiveSource('scan:gainers');
      service.setActiveDerivedFilter('zw:w-long');
      expect(service.viewportSymbols()).toEqual(['NEW1', 'NEW2']);
    });
  });
});
