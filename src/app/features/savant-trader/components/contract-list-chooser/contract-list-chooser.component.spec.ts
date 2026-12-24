/**
 * ContractListChooserComponent specs (#1361, #2046).
 *
 * Instance-selection dialog for the picker session: live strategy
 * instances from `StrategyManageService.loadInstances$()` (service
 * order — createdAt desc, no re-sort), default-filtered to the page's
 * symbol with an All-symbols widen toggle; a row select closes with
 * the instance so the page can fetch its positions and mint the
 * session (IMPL-FE §3–4).
 */
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { DS_DIALOG_DATA, DsDialogRef } from '../../../../shared/ds/ds-dialog';
import { of, Subject } from 'rxjs';

import type { ManageInstance } from '@manage/instance-contracts';
import { StrategyManageService } from '../../services/strategy-manage.service';
import { ContractListChooserComponent } from './contract-list-chooser.component';

const instance = (over: Partial<ManageInstance> = {}): ManageInstance =>
  ({
    id: 'QQQ-CDS-30-50-40-ALL',
    variantRef: 'v-cds',
    variant: { name: 'CDS 30/50 40DTE' },
    symbol: 'QQQ',
    runState: 'ACTIVE',
    userId: 'u1',
    lastFiredAt: '2026-06-15T10:00:00Z',
    createdAt: '2026-06-16T10:00:00Z',
    updatedAt: '2026-06-16T10:00:00Z',
    ...over,
  }) as ManageInstance;

describe('ContractListChooserComponent', () => {
  let loadInstances$: jest.Mock;
  let close: jest.Mock;

  const make = (instances: ManageInstance[], symbol = 'QQQ') => {
    loadInstances$ = jest.fn(() => of(instances));
    close = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: StrategyManageService, useValue: { loadInstances$ } },
        { provide: DS_DIALOG_DATA, useValue: { symbol } },
        { provide: DsDialogRef, useValue: { close } },
      ],
    });
    return TestBed.runInInjectionContext(() => new ContractListChooserComponent());
  };

  it('defaults to the page symbol; widening shows every instance in service order', () => {
    const cmp = make([
      instance({ id: 'q-new', createdAt: '2026-06-16T10:00:00Z' }),
      instance({ id: 's-1', symbol: 'SPY', createdAt: '2026-06-16T12:00:00Z' }),
      instance({ id: 'q-old', createdAt: '2026-06-15T10:00:00Z' }),
    ]);

    // Default filter: only QQQ instances.
    expect(cmp.visibleInstances().map((i) => i.id)).toEqual(['q-new', 'q-old']);

    // Widen → all symbols, service order (createdAt desc) preserved
    // verbatim — s-1's newer createdAt keeps it between the QQQ rows.
    cmp.showAll.set(true);
    expect(cmp.visibleInstances().map((i) => i.id)).toEqual(['q-new', 's-1', 'q-old']);
  });

  it('toggling All symbols off re-applies the symbol filter', () => {
    const cmp = make([instance({ id: 's-1', symbol: 'SPY' }), instance({ id: 'q-1' })]);
    cmp.showAll.set(true);
    expect(cmp.visibleInstances()).toHaveLength(2);
    cmp.showAll.set(false);
    expect(cmp.visibleInstances().map((i) => i.id)).toEqual(['q-1']);
  });

  it('excludes unfired instances — lastFiredAt marks a position-bearing instance', () => {
    const cmp = make([
      instance({ id: 'q-fired' }),
      instance({ id: 'q-dormant', lastFiredAt: undefined }),
    ]);
    expect(cmp.visibleInstances().map((i) => i.id)).toEqual(['q-fired']);
  });

  it('selecting an instance closes the dialog with it — the page fetches positions', () => {
    const cmp = make([instance({ id: 'q-1' })]);
    const picked = cmp.visibleInstances()[0];
    cmp.select(picked);
    expect(close).toHaveBeenCalledWith(picked);
  });

  it('renders variant name, symbol, runState badge, createdAt, and instance id on each row', async () => {
    make([
      instance({
        id: 'QQQ-CDS-30-50-40-ALL',
        runState: 'ACTIVE',
        createdAt: '2026-06-16T10:00:00Z',
      }),
    ]);
    const fixture = TestBed.createComponent(ContractListChooserComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.row-main')?.textContent).toContain('CDS 30/50 40DTE · QQQ');
    const badge = el.querySelector<HTMLElement>('.runstate-badge');
    expect(badge?.textContent?.trim()).toBe('ACTIVE');
    expect(badge?.getAttribute('data-runstate')).toBe('ACTIVE');
    expect(el.querySelector('.row-sub')?.textContent?.trim()).toBe('2026-06-16');
    expect(el.querySelector('.row-id')?.textContent?.trim()).toBe('QQQ-CDS-30-50-40-ALL');
  });

  it('shows a spinner until the first emission — the empty state never flashes during load (#2048 QA F3)', async () => {
    const source = new Subject<ManageInstance[]>();
    loadInstances$ = jest.fn(() => source);
    close = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: StrategyManageService, useValue: { loadInstances$ } },
        { provide: DS_DIALOG_DATA, useValue: { symbol: 'QQQ' } },
        { provide: DsDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(ContractListChooserComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.loading()).toBe(true);
    expect(el.querySelector('.dse-spinner')).not.toBeNull();
    expect(el.querySelector('.chooser-empty')?.textContent).not.toContain('No strategy instances');

    source.next([]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.loading()).toBe(false);
    expect(el.querySelector('.dse-spinner')).toBeNull();
    expect(el.querySelector('.chooser-empty')?.textContent).toContain('No strategy instances found.');
  });

  it('renders the empty state when no instances match', async () => {
    make([instance({ id: 's-1', symbol: 'SPY' })]);
    const fixture = TestBed.createComponent(ContractListChooserComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.chooser-empty')?.textContent).toContain(
      'No strategy instances found.',
    );
  });
});
