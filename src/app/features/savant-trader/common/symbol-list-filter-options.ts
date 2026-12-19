/**
 * Shared 'All' sentinel option for SymbolListFilter dropdowns — every
 * surface prepends the same option ahead of its live list groups.
 */
import type { RhSelectOption } from '../components/rh-select-menu/rh-select-menu.component';
import { DERIVED_ANY, type DerivedListFilter, type SymbolListFilter } from './constants';

export const SYMBOL_LIST_SENTINEL_OPTIONS: RhSelectOption<SymbolListFilter>[] = [
  { value: 'ALL', label: 'All' },
];

/**
 * Neutral option for the derived-filter dropdown — 'no narrowing'. Every
 * surface prepends it ahead of the derived groups, same shape as the
 * 'All' sentinel on the list dropdown (#1987).
 */
export const DERIVED_FILTER_SENTINEL_OPTIONS: RhSelectOption<DerivedListFilter>[] = [
  { value: DERIVED_ANY, label: 'Any window' },
];
