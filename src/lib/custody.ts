import { type DateKey, addDays, dayNumber } from './dates';

export type Owner = 'araz' | 'hila';
export const OWNERS: Owner[] = ['araz', 'hila'];
export const other = (o: Owner): Owner => (o === 'araz' ? 'hila' : 'araz');

/**
 * The regular two-week schedule (unchanged from v1).
 * Anchor: Sunday 1 June 2025 = week A, day 0.
 *   Week A (Sun→Sat): E H H E H E E
 *   Week B (Sun→Sat): H E E H E H H
 */
const WEEK_A: Owner[] = ['araz', 'hila', 'hila', 'araz', 'hila', 'araz', 'araz'];
const WEEK_B: Owner[] = ['hila', 'araz', 'araz', 'hila', 'araz', 'hila', 'hila'];
const CYCLE = [...WEEK_A, ...WEEK_B];
const ANCHOR = dayNumber('2025-06-01');

export function scheduledOwner(key: DateKey): Owner {
  const n = dayNumber(key) - ANCHOR;
  return CYCLE[((n % 14) + 14) % 14];
}

export interface Override {
  date: DateKey;
  owner: Owner;
  changed_by: string | null;
  note: string | null;
  updated_at?: string | null;
}

export type OverrideMap = Record<DateKey, Override>;

export function ownerOf(key: DateKey, overrides: OverrideMap): Owner {
  return overrides[key]?.owner ?? scheduledOwner(key);
}

/** True when the day differs from the regular schedule. */
export function isChanged(key: DateKey, overrides: OverrideMap): boolean {
  const o = overrides[key];
  return !!o && o.owner !== scheduledOwner(key);
}

export interface Handover {
  date: DateKey; // first day with the new owner
  to: Owner;
  inDays: number;
}

/** Next day (after `from`) on which the owner changes. */
export function nextHandover(from: DateKey, overrides: OverrideMap, limit = 120): Handover | null {
  const current = ownerOf(from, overrides);
  for (let i = 1; i <= limit; i++) {
    const k = addDays(from, i);
    const o = ownerOf(k, overrides);
    if (o !== current) return { date: k, to: o, inDays: i };
  }
  return null;
}

export function isHandoverDay(key: DateKey, overrides: OverrideMap): boolean {
  return ownerOf(key, overrides) !== ownerOf(addDays(key, -1), overrides);
}

export function countOwners(keys: DateKey[], overrides: OverrideMap): Record<Owner, number> {
  const out: Record<Owner, number> = { araz: 0, hila: 0 };
  for (const k of keys) out[ownerOf(k, overrides)]++;
  return out;
}
