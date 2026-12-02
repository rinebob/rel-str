/**
 * Unit tests for OccurrenceListComponent — the dumb-view rows (#1759
 * computed-source pivot): checkbox reflect+emit with pending and
 * non-mintable disable, the detector-family + suppressed chips, the
 * "new since last visit" divider at the store-provided index, and the
 * per-row error line.
 */

import { TestBed, ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { OccurrenceListComponent } from './occurrence-list.component';
import type { SignalReviewComputedOccurrence } from '@paper-trading/contracts';

const occ = (over: Partial<SignalReviewComputedOccurrence> = {}): SignalReviewComputedOccurrence => ({
  occurrenceId: 'AAPL_2026-11-14_D_ST_TREND_RIDER_V2_LONG',
  symbol: 'AAPL',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  signalBarDate: '2026-11-14',
  direction: 'long',
  version: 'V2',
  suppressed: false,
  mintable: true,
  checked: false,
  rejected: false,
  ...over,
});

describe('OccurrenceListComponent', () => {
  let fixture: ComponentFixture<OccurrenceListComponent>;
  let component: OccurrenceListComponent;

  const rows = () => fixture.debugElement.queryAll(By.css('.occ-row'));
  const rowEl = (i: number) => rows()[i].nativeElement as HTMLElement;
  const checkbox = (i: number) =>
    rowEl(i).querySelector<HTMLInputElement>('input[type=checkbox]')!;

  const setup = (
    occurrences: SignalReviewComputedOccurrence[],
    over: { dividerIndex?: number; togglePending?: Record<string, true>; rejectPending?: Record<string, true>; rowErrors?: Record<string, string> } = {},
  ) => {
    fixture = TestBed.createComponent(OccurrenceListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('occurrences', occurrences);
    fixture.componentRef.setInput('dividerIndex', over.dividerIndex ?? occurrences.length);
    fixture.componentRef.setInput('togglePending', over.togglePending ?? {});
    fixture.componentRef.setInput('rejectPending', over.rejectPending ?? {});
    fixture.componentRef.setInput('rowErrors', over.rowErrors ?? {});
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [OccurrenceListComponent] });
  });

  it('renders a row per occurrence with date, direction, and family chip — no type cell (#1802)', () => {
    setup([
      occ({ occurrenceId: 'o1', signalBarDate: '2026-11-14', signalType: 'D_ST_TREND_RIDER_V2_LONG', version: 'V2' }),
      occ({ occurrenceId: 'o2', signalBarDate: '2026-11-13', signalType: 'D_ST_TREND_RIDER_V1_SHORT', direction: 'short', version: 'V1' }),
    ]);
    expect(rows()).toHaveLength(2);
    expect(rowEl(0).textContent).toContain('2026-11-14');
    // The signal-type name cell is gone — direction + version chip carry
    // the identity at this density.
    expect(rowEl(0).querySelector('.occ-type')).toBeNull();
    expect(rowEl(0).querySelector('.occ-chip.family')!.textContent).toContain('V2');
    expect(rowEl(1).querySelector('.occ-dir')!.textContent).toContain('short');
  });

  it('bands alternate per signalBarDate month — same-month rows share the band (#1802)', () => {
    setup([
      occ({ occurrenceId: 'o1', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o2', signalBarDate: '2026-11-13' }),
      occ({ occurrenceId: 'o3', signalBarDate: '2026-10-30' }),
      occ({ occurrenceId: 'o4', signalBarDate: '2026-10-02' }),
      occ({ occurrenceId: 'o5', signalBarDate: '2026-09-15' }),
    ]);
    const band = (i: number) => rowEl(i).classList.contains('month-band');
    expect([0, 1, 2, 3, 4].map(band)).toEqual([false, false, true, true, false]);
  });

  it('year boundaries band by YYYY-MM, not bare month', () => {
    setup([
      occ({ occurrenceId: 'o1', signalBarDate: '2026-01-14' }),
      occ({ occurrenceId: 'o2', signalBarDate: '2025-12-31' }),
      occ({ occurrenceId: 'o3', signalBarDate: '2025-01-20' }),
    ]);
    const band = (i: number) => rowEl(i).classList.contains('month-band');
    expect([0, 1, 2].map(band)).toEqual([false, true, false]);
  });

  it('suppressed rows carry a flagged chip; emitted rows do not', () => {
    setup([
      occ({ occurrenceId: 'o1', suppressed: true }),
      occ({ occurrenceId: 'o2' }),
    ]);
    expect(rowEl(0).querySelector('.occ-chip.suppressed')).toBeTruthy();
    expect(rowEl(1).querySelector('.occ-chip.suppressed')).toBeNull();
  });

  it('non-mintable rows render a dash in place of the checkbox + explanation', () => {
    setup([occ({ occurrenceId: 'o1', mintable: false })]);
    // A disabled checkbox read as an enabled one at this density — the
    // dash makes "no affordance here" unmissable (QA #1769 refinement).
    expect(rowEl(0).querySelector('input[type=checkbox]')).toBeNull();
    const dash = rowEl(0).querySelector<HTMLElement>('.occ-nomint');
    expect(dash).toBeTruthy();
    expect(dash!.title).toContain('not paper-tradable');
  });

  it('checkbox reflects checked and emits the occurrence on change', () => {
    const checked = occ({ occurrenceId: 'o1', checked: true, tradeId: 't-1' });
    const unchecked = occ({ occurrenceId: 'o2' });
    setup([checked, unchecked]);
    const emitted: SignalReviewComputedOccurrence[] = [];
    component.toggle.subscribe((o) => emitted.push(o));

    expect(checkbox(0).checked).toBe(true);
    expect(checkbox(1).checked).toBe(false);
    expect(rowEl(0).classList.contains('checked')).toBe(true);
    expect(rowEl(1).classList.contains('checked')).toBe(false);

    checkbox(1).click();
    expect(emitted).toEqual([unchecked]);
  });

  it('snaps the box back to model state on tap — confirmed, never optimistic', () => {
    const row = occ({ occurrenceId: 'o1', checked: true, tradeId: 't-1' });
    setup([row]);
    // A refused delete leaves occ.checked true — the click's native flip
    // must not stick, or the box would show unchecked against a live trade.
    checkbox(0).click();
    expect(checkbox(0).checked).toBe(true);
  });

  it('disables the checkbox while the row is pending', () => {
    const pending = occ({ occurrenceId: 'o1' });
    setup([pending, occ({ occurrenceId: 'o2' })], {
      togglePending: { o1: true },
    });
    expect(checkbox(0).disabled).toBe(true);
    expect(checkbox(1).disabled).toBe(false);
  });

  it('renders the divider before the first old row when a new section exists', () => {
    setup([
      occ({ occurrenceId: 'o1', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o2', signalBarDate: '2026-11-12' }),
      occ({ occurrenceId: 'o3', signalBarDate: '2026-11-10' }),
    ], { dividerIndex: 1 });
    const items = fixture.debugElement.queryAll(By.css('.occ-list > li'));
    expect(items[1].nativeElement.classList.contains('visit-divider')).toBe(true);
    expect(items[1].nativeElement.textContent).toContain('new since last visit');
    expect(fixture.debugElement.queryAll(By.css('.visit-divider'))).toHaveLength(1);
  });

  it('renders no divider when all rows are old (index 0) or all new (index = length)', () => {
    setup([occ({ occurrenceId: 'o1' })], { dividerIndex: 0 });
    expect(fixture.debugElement.queryAll(By.css('.visit-divider'))).toHaveLength(0);

    setup([occ({ occurrenceId: 'o1' })], { dividerIndex: 1 });
    expect(fixture.debugElement.queryAll(By.css('.visit-divider'))).toHaveLength(0);
  });

  it('renders the per-row error line from rowErrors', () => {
    const failing = occ({ occurrenceId: 'o1', checked: true, tradeId: 't-1' });
    setup([failing], {
      dividerIndex: 1,
      rowErrors: { o1: 'cohort membership — not signal-scoped' },
    });
    const err = rowEl(0).querySelector('.occ-error');
    expect(err).toBeTruthy();
    expect(err!.textContent).toContain('cohort membership — not signal-scoped');
  });

  it('shows no error line when the row has none', () => {
    setup([occ({ occurrenceId: 'o1' })]);
    expect(rowEl(0).querySelector('.occ-error')).toBeNull();
  });

  // #1761 — the page passes occurrenceIds whose bar the cursor snapped
  // to; every matching row flags (multiple signals share a bar).
  it('marks rows in highlightedIds with .bar-hit — every match highlights', () => {
    setup([
      occ({ occurrenceId: 'o1', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o2', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o3', signalBarDate: '2026-11-10' }),
    ], { dividerIndex: 3 });
    fixture.componentRef.setInput('highlightedIds', new Set(['o1', 'o2']));
    fixture.detectChanges();

    expect(rowEl(0).classList.contains('bar-hit')).toBe(true);
    expect(rowEl(1).classList.contains('bar-hit')).toBe(true);
    expect(rowEl(2).classList.contains('bar-hit')).toBe(false);

    fixture.componentRef.setInput('highlightedIds', new Set<string>());
    fixture.detectChanges();
    expect(fixture.debugElement.queryAll(By.css('.occ-row.bar-hit'))).toHaveLength(0);
  });

  it('scrolls the first highlighted row into view when the set changes', () => {
    setup([
      occ({ occurrenceId: 'o1' }),
      occ({ occurrenceId: 'o2' }),
      occ({ occurrenceId: 'o3' }),
    ]);
    const spy = jest.fn();
    // jsdom lacks scrollIntoView — stub it on the target row.
    rowEl(1).scrollIntoView = spy;

    fixture.componentRef.setInput('highlightedIds', new Set(['o2']));
    fixture.detectChanges();

    expect(spy).toHaveBeenCalledWith({ block: 'nearest' });
  });

  // ── #1805 — reject flow + row→chart nav ──────────────────────────────────

  it('reject button emits the row — propagation stopped so no navigate', () => {
    const row = occ({ occurrenceId: 'o1' });
    setup([row]);
    const rejects: SignalReviewComputedOccurrence[] = [];
    const navs: SignalReviewComputedOccurrence[] = [];
    component.reject.subscribe((o) => rejects.push(o));
    component.navigate.subscribe((o) => navs.push(o));

    const btn = rowEl(0).querySelector<HTMLButtonElement>('.occ-reject')!;
    btn.click();
    expect(rejects).toEqual([row]);
    expect(navs).toHaveLength(0);
  });

  it('rejected row: .rejected shading, undo icon, no checkbox, explain-dash', () => {
    setup([occ({ occurrenceId: 'o1', rejected: true })]);
    expect(rowEl(0).classList.contains('rejected')).toBe(true);
    expect(rowEl(0).querySelector('input[type=checkbox]')).toBeNull();
    const dash = rowEl(0).querySelector<HTMLElement>('.occ-nomint')!;
    expect(dash.title).toContain('un-reject to mint');
    const btn = rowEl(0).querySelector<HTMLButtonElement>('.occ-reject')!;
    expect(btn.classList.contains('is-rejected')).toBe(true);
    expect(btn.title).toContain('Un-reject');
  });

  it('checked row: reject button disabled with the unmint-first reason', () => {
    setup([occ({ occurrenceId: 'o1', checked: true, tradeId: 't-1' })]);
    const btn = rowEl(0).querySelector<HTMLButtonElement>('.occ-reject')!;
    expect(btn.disabled).toBe(true);
    expect(btn.title).toContain('Minted');
  });

  it('reject button disables while the toggle is in flight', () => {
    setup([occ({ occurrenceId: 'o1' })], { rejectPending: { o1: true } });
    const btn = rowEl(0).querySelector<HTMLButtonElement>('.occ-reject')!;
    expect(btn.disabled).toBe(true);
  });

  // Review MAJOR-1 — cross-disable while the PEER mutator is in flight:
  // the row's disposition hasn't flipped yet, so pending maps are the
  // only gate against a claim+ruling race.
  it('reject button also disables while a mint is in flight', () => {
    setup([occ({ occurrenceId: 'o1' })], { togglePending: { o1: true } });
    const btn = rowEl(0).querySelector<HTMLButtonElement>('.occ-reject')!;
    expect(btn.disabled).toBe(true);
  });

  it('mint checkbox also disables while a reject is in flight', () => {
    setup([occ({ occurrenceId: 'o1' })], { rejectPending: { o1: true } });
    expect(checkbox(0).disabled).toBe(true);
  });

  it('row-body click emits navigate; checkbox click does not', () => {
    const row = occ({ occurrenceId: 'o1' });
    setup([row]);
    const navs: SignalReviewComputedOccurrence[] = [];
    const toggles: SignalReviewComputedOccurrence[] = [];
    component.navigate.subscribe((o) => navs.push(o));
    component.toggle.subscribe((o) => toggles.push(o));

    rowEl(0).click();
    expect(navs).toEqual([row]);
    expect(toggles).toHaveLength(0);

    navs.length = 0;
    checkbox(0).click();
    // The label stopPropagation swallows the checkbox click — nav stays empty.
    expect(navs).toHaveLength(0);
    expect(toggles).toEqual([row]);
  });

  // #1805 QA — the hover feed the page turns into the chart dot ring.
  it('emits the row on mouseenter and null on mouseleave', () => {
    const row = occ({ occurrenceId: 'o1' });
    setup([row]);
    const emits: (SignalReviewComputedOccurrence | null)[] = [];
    component.hovered.subscribe((o) => emits.push(o));

    rowEl(0).dispatchEvent(new MouseEvent('mouseenter'));
    rowEl(0).dispatchEvent(new MouseEvent('mouseleave'));
    expect(emits).toEqual([row, null]);
  });

  // #1805 QA — V1/V2 family chips carry distinct color classes.
  it('family chips carry the v1/v2 color class', () => {
    setup([
      occ({ occurrenceId: 'o1', version: 'V1' }),
      occ({ occurrenceId: 'o2', version: 'V2' }),
    ]);
    const chip = (i: number) => rowEl(i).querySelector('.occ-chip.family')!;
    expect(chip(0).classList.contains('v1')).toBe(true);
    expect(chip(0).classList.contains('v2')).toBe(false);
    expect(chip(1).classList.contains('v2')).toBe(true);
    expect(chip(1).classList.contains('v1')).toBe(false);
  });
});
