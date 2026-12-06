/// <reference types="jest" />
/**
 * IvRankComponent — dumb-view contract pins for the `/options/iv-rank`
 * table (#1798, Thread #1785).
 *
 * The component binds chrome (filter/sort headers) to store
 * methods, renders `visibleRows` verbatim, gates rank/pct cells on the
 * contract's ivN floors, and routes a row click to chart-view with the
 * `iv=1` deep-link. The store itself is spec-pinned separately — this
 * suite exercises the binding surface with a stub.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { Router } from '@angular/router';

import { IvRankComponent, IV_RANK_COLUMNS, ivRankCellText, ivRankRowDeepLink } from './iv-rank.component';
import { IvRankStore, type IvRankDisplayRow } from '../../stores/iv-rank.store';
import { AppRoutes } from '../../../../core/common/interfaces';
import { IV_RANK_WINDOWS } from '@iv-metrics/contracts';

// ── Fixtures ─────────────────────────────────────────────────────────────────

function row(symbol: string, over: Partial<IvRankDisplayRow> = {}): IvRankDisplayRow {
  return {
    symbol,
    asOfDate: '2026-11-27',
    ivN30: 35, ivN60: 55, ivN180: 160, ivN360: 250,
    ivRank30: 40, ivRank60: 50, ivRank180: 60, ivRank360: 70,
    ivPct30: 41, ivPct60: 51, ivPct180: 61, ivPct360: 71,
    updatedAt: '2026-11-28T03:02:18.000Z',
    ...over,
  };
}

let visibleRows: ReturnType<typeof signal<IvRankDisplayRow[]>>;
let displayRows: ReturnType<typeof signal<IvRankDisplayRow[]>>;
let listMembers: ReturnType<typeof signal<string[]>>;
let rows: ReturnType<typeof signal<IvRankDisplayRow[]>>;
let loading: ReturnType<typeof signal<boolean>>;
let error: ReturnType<typeof signal<string | null>>;
let sortField: ReturnType<typeof signal<string>>;
let sortDir: ReturnType<typeof signal<'asc' | 'desc'>>;
let filter: ReturnType<typeof signal<string>>;
let routerNavigate: jest.Mock;
let storeMock: Record<string, unknown>;

async function setup(): Promise<{
  fixture: ComponentFixture<IvRankComponent>;
  component: IvRankComponent;
}> {
  visibleRows = signal<IvRankDisplayRow[]>([]);
  displayRows = signal<IvRankDisplayRow[]>([]);
  listMembers = signal<string[]>([]);
  rows = signal<IvRankDisplayRow[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  sortField = signal('ivRank360');
  sortDir = signal<'asc' | 'desc'>('desc');
  filter = signal('');
  routerNavigate = jest.fn().mockResolvedValue(true);
  storeMock = {
    visibleRows,
    displayRows,
    listMembers,
    loading,
    error,
    // Same derivation as the real store — rows-keyed, not visibleRows.
    isEmpty: () => !loading() && !error() && rows().length === 0,
    asOfDate: () => '2026-11-27',
    sortField,
    sortDir,
    filter,
    rows,
    load: jest.fn(),
    setFilter: jest.fn(),
    setSort: jest.fn(),
  };

  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [IvRankComponent],
    providers: [
      provideZonelessChangeDetection(),
      { provide: IvRankStore, useValue: storeMock },
      { provide: Router, useValue: { navigate: routerNavigate } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(IvRankComponent);
  const component = fixture.componentInstance;
  fixture.detectChanges();
  return { fixture, component };
}

function el(fixture: ComponentFixture<IvRankComponent>): HTMLElement {
  return fixture.nativeElement;
}

describe('IvRankComponent', () => {
  it('calls store.load() on init', async () => {
    await setup();
    expect(storeMock.load).toHaveBeenCalledTimes(1);
  });

  it('renders one tr per visibleRow + the 13-column header set', async () => {
    const { fixture } = await setup();
    visibleRows.set([row('AAA'), row('BBB')]);
    rows.set([row('AAA'), row('BBB')]);
    fixture.detectChanges();

    const headers = Array.from(el(fixture).querySelectorAll('th')).map((th) =>
      th.textContent!.trim().replace(/[↑↓]/g, ''),
    );
    expect(headers).toEqual([
      'Symbol',
      'ivRank30', 'ivPct30', 'ivN30',
      'ivRank60', 'ivPct60', 'ivN60',
      'ivRank180', 'ivPct180', 'ivN180',
      'ivRank360', 'ivPct360', 'ivN360',
    ]);
    expect(el(fixture).querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('gates rank cells on ivN>=2 and pct cells on ivN>0 — never 0', async () => {
    const { fixture } = await setup();
    // ivN30=1: rank30 gated ('—'), pct30 passes (ivN>0). ivRank60 absent → '—'.
    visibleRows.set([
      row('AAA', { ivN30: 1, ivRank30: 42, ivPct30: 33, ivRank60: undefined }),
    ]);
    rows.set([
      row('AAA', { ivN30: 1, ivRank30: 42, ivPct30: 33, ivRank60: undefined }),
    ]);
    fixture.detectChanges();

    const cells = Array.from(el(fixture).querySelectorAll('tbody tr td')).map((td) =>
      td.textContent!.trim(),
    );
    // [symbol, rank30, pct30, n30, rank60, ...]
    expect(cells[0]).toBe('AAA');
    expect(cells[1]).toBe('—');   // ivRank30 gated: ivN30=1 < 2
    expect(cells[2]).toBe('33');  // ivPct30 passes: ivN30=1 > 0
    expect(cells[3]).toBe('1');   // ivN30 always renders
    expect(cells[4]).toBe('—');   // ivRank60 absent → '—'
  });

  it('the header carries member-coverage — ranked count over member count', async () => {
    const { fixture } = await setup();
    listMembers.set(['AAA', 'BBB', 'CCC']);
    displayRows.set([row('AAA')]);
    visibleRows.set([row('AAA')]);
    rows.set([row('AAA')]);
    fixture.detectChanges();

    expect(el(fixture).querySelector('.coverage')!.textContent)
      .toContain('1 of 3 list members ranked');
  });

  it('filter input forwards to store.setFilter', async () => {
    const { fixture } = await setup();
    const input = el(fixture).querySelector<HTMLInputElement>('[data-testid="symbol-filter"]')!;
    input.value = 'qq';
    input.dispatchEvent(new Event('input'));
    expect(storeMock.setFilter).toHaveBeenCalledWith('qq');
  });

  it('header click sorts via store.setSort; active column carries the arrow', async () => {
    const { fixture, component } = await setup();
    visibleRows.set([row('AAA')]);
    rows.set([row('AAA')]);
    fixture.detectChanges();

    const headers = Array.from(el(fixture).querySelectorAll('th.clickable'));
    (headers[1] as HTMLElement).click(); // ivRank30
    expect(storeMock.setSort).toHaveBeenCalledWith('ivRank30');

    sortField.set('ivRank30');
    sortDir.set('asc');
    fixture.detectChanges();
    expect(component.sortIndicator('ivRank30')).toBe('↑');
    expect(component.sortIndicator('ivRank60')).toBe('');
  });

  it('row click navigates to chart-view with {symbol, iv: 1}', async () => {
    const { fixture } = await setup();
    visibleRows.set([row('QQQ')]);
    rows.set([row('QQQ')]);
    fixture.detectChanges();

    (el(fixture).querySelector('tbody tr') as HTMLElement).click();
    expect(routerNavigate).toHaveBeenCalledWith(
      ['/' + AppRoutes.CHART_VIEW],
      { queryParams: { symbol: 'QQQ', iv: 1 } },
    );
  });

  it('error + empty + loading states bind store signals', async () => {
    const { fixture } = await setup();

    loading.set(true);
    fixture.detectChanges();
    expect(el(fixture).querySelector('[role="progressbar"]')).toBeTruthy();

    loading.set(false);
    fixture.detectChanges();
    expect(el(fixture).querySelector('.empty-state')).toBeTruthy();

    error.set('Failed to load IV ranks');
    fixture.detectChanges();
    expect(el(fixture).querySelector('.error-banner')!.textContent).toContain('Failed to load');
  });

  it('shows the empty-table message when refinement narrows to zero rows', async () => {
    const { fixture } = await setup();
    // Snapshot rows exist (not the isEmpty branch) but visibleRows is
    // empty — a bare 13-column header would render without the message.
    rows.set([row('AAA')]);
    visibleRows.set([]);
    fixture.detectChanges();

    expect(el(fixture).querySelector('.empty-table-message')).toBeTruthy();
    expect(el(fixture).querySelectorAll('tbody tr')).toHaveLength(0);
  });

  it('exported seams — IV_RANK_COLUMNS gates + ivRankCellText + ivRankRowDeepLink (#1801 verify leg)', () => {
    // The verify script exercises these module-scope seams directly; the
    // component delegates to them. Column contract: 1 + 3 per window.
    expect(IV_RANK_COLUMNS).toHaveLength(1 + IV_RANK_WINDOWS.length * 3);
    const rank30 = IV_RANK_COLUMNS.find((c) => c.field === 'ivRank30')!;
    expect(rank30.gateNField).toBe('ivN30');
    expect(rank30.gateMinN).toBe(2);
    const pct30 = IV_RANK_COLUMNS.find((c) => c.field === 'ivPct30')!;
    expect(pct30.gateMinN).toBe(1);
    // Gate floor + absent + formatting through the seam itself.
    expect(ivRankCellText(row('AAA', { ivN30: 1, ivRank30: 55 }), rank30)).toBe('—');
    expect(ivRankCellText(row('AAA'), rank30)).toBe('40');
    expect(ivRankCellText(row('AAA', { ivRank30: 40.25 }), rank30)).toBe('40.3');
    expect(ivRankRowDeepLink('QQQ')).toEqual({ symbol: 'QQQ', iv: 1 });
  });
});
