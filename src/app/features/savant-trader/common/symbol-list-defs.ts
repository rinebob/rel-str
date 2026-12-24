/**
 * Registry model for Savant Trader symbol lists (Topic #465, Thread #492).
 *
 * Every list — system or user-created — is a doc in the
 * `st-symbol-lists` collection (`ST_SYMBOL_LISTS_ROOT`)
 * carrying its own metadata. `key` is the immutable machine identifier;
 * `label` is renameable cosmetics; `role` drives exclusivity behavior.
 *
 * SYSTEM_LIST_DEFS is the seed/migration template ONLY — it stamps metadata
 * when materializing or rekeying system docs. Read paths never consult it.
 */
import type { Timestamp } from '@angular/fire/firestore';

/** Exclusivity contract for a list. */
export type SymbolListRole = 'exclusive' | 'nonexclusive';

/** A single symbol list as a registry document. */
export interface SymbolListDef {
  /** Immutable machine id — reserved for system lists, generated slug for user lists. */
  key: string;
  /** Renameable display text. Never a lookup key. */
  label: string;
  /** Sort position — system block 0..5, user lists appended after. */
  order: number;
  role: SymbolListRole;
  /** Excluded from filter dropdowns when true. */
  hidden: boolean;
  /** No SymbolListActions toggle chip — curated system lists (ETFS) are
   *  maintained by a seed script, not the filing UI (#2077). */
  excludeFromActions?: boolean;
  /** Per-symbol tag map (`[groupTag, ...specificTags]`) — declared for the
   *  writer's typecheck; no FE reader consumes it until the grouping UI. */
  meta?: Record<string, { tags: string[] }>;
  symbols: string[];
  userId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** Registry doc id for a user's list: `{userId}_{key}`. */
export function symbolListDocId(userId: string, key: string): string {
  return `${userId}_${key}`;
}

/**
 * Canonical spelling for stored `def.symbols` — trim + uppercase, deduped,
 * non-strings/empties dropped (#1306). Backend writers (e.g. the
 * symbol-added inbox) store trimmed-but-not-uppercased entries and legacy
 * merges carry raw spellings; without one canonical form the read side
 * (membership maps) and the write side (`moveToList` strip / `inList`
 * check) disagree — a pick can't remove a variant spelling and a symbol
 * lands in two exclusive lists under different cases.
 */
export function normalizeListSymbols(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const s of raw) {
    if (typeof s !== 'string') continue;
    const n = s.trim().toUpperCase();
    if (n) out.add(n);
  }
  return [...out];
}

/** Reserved system keys in display order. */
export const SYSTEM_LIST_KEYS = {
  NEW: 'NEW',
  PRIMARY: 'PRIMARY',
  SECONDARY: 'SECONDARY',
  NEUTRAL: 'NEUTRAL',
  AVOID: 'AVOID',
  HIDE: 'HIDE',
  MONITOR: 'MONITOR',
  ETFS: 'ETFS',
} as const;

export type SystemListKey = (typeof SYSTEM_LIST_KEYS)[keyof typeof SYSTEM_LIST_KEYS];

/** Legacy Firestore name for the Monitor list — migrated to MONITOR. */
export const LEGACY_MONITOR_LIST_NAME = 'PAST_SIGNALS';

/**
 * Every pre-registry bare-name doc id that could hold membership: the
 * system names plus the legacy Monitor name. Probed directly on first
 * `watchLists$` emission because docs written without a `userId` field are
 * invisible to the filtered collection query. NEW is included — the
 * backend symbol-added writer still posts bare-name docs.
 */
export const ALL_LEGACY_LIST_IDS: readonly string[] = [
  'NEW',
  'PRIMARY', 'SECONDARY', 'NEUTRAL', 'AVOID', 'HIDE', 'MONITOR',
  LEGACY_MONITOR_LIST_NAME,
];

/** Synthetic `order` assigned to unknown legacy lists on migration —
 *  lands them after the 0..5 system block. */
export const USER_LIST_ORDER_START = 100;

/** Seed template — metadata stamped onto system docs at materialization. */
export const SYSTEM_LIST_DEFS: ReadonlyArray<
  Pick<SymbolListDef, 'key' | 'label' | 'order' | 'role' | 'hidden' | 'excludeFromActions'>
> = [
  // Inbox list — exclusive, sorts ahead of the triage block. A symbol sits
  // here until it's filed; moveToList strips NEW on re-filing like any
  // other exclusive list.
  { key: SYSTEM_LIST_KEYS.NEW,       label: 'New symbols', order: -1, role: 'exclusive',  hidden: false },
  { key: SYSTEM_LIST_KEYS.PRIMARY,   label: 'Primary',   order: 0, role: 'exclusive',    hidden: false },
  { key: SYSTEM_LIST_KEYS.SECONDARY, label: 'Secondary', order: 1, role: 'exclusive',    hidden: false },
  { key: SYSTEM_LIST_KEYS.NEUTRAL,   label: 'Neutral',   order: 2, role: 'exclusive',    hidden: false },
  { key: SYSTEM_LIST_KEYS.AVOID,     label: 'Avoid',     order: 3, role: 'exclusive',    hidden: false },
  { key: SYSTEM_LIST_KEYS.HIDE,      label: 'Hidden',    order: 4, role: 'exclusive',    hidden: false },
  { key: SYSTEM_LIST_KEYS.MONITOR,   label: 'Monitor',   order: 5, role: 'nonexclusive', hidden: false },
  // Curated ETF list — nonexclusive overlay seeded by
  // functions/scripts/seed-etf-list.ts (Thread #2077). Not a filing
  // bucket: excludeFromActions keeps its toggle chip off the chip row.
  { key: SYSTEM_LIST_KEYS.ETFS,      label: 'ETFs',      order: 6, role: 'nonexclusive', hidden: false, excludeFromActions: true },
];

const SYSTEM_DEF_BY_KEY = new Map(SYSTEM_LIST_DEFS.map((d) => [d.key, d]));

/** Seed template for a system key, or null for user/unknown keys. */
export function systemListDef(key: string) {
  return SYSTEM_DEF_BY_KEY.get(key) ?? null;
}

/**
 * Resolve the registry key for a pre-registry doc name/id. PAST_SIGNALS maps
 * to MONITOR; anything else passes through (system names map to themselves).
 */
export function legacyListKey(name: string): string {
  return name === LEGACY_MONITOR_LIST_NAME ? SYSTEM_LIST_KEYS.MONITOR : name;
}
