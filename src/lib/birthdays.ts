import type { Birthday } from './api';
import { type DateKey, daysInMonth, makeKey, parseKey } from './dates';

export interface BirthdayOccurrence {
  b: Birthday;
  date: DateKey;
  /** Age turned on that day, when the birth year is known. */
  age: number | null;
}

/** The date a birthday falls on in a given year (29 Feb → 28 Feb in common years). */
export function birthdayDate(b: Birthday, year: number): DateKey {
  const m = b.month - 1;
  return makeKey(year, m, Math.min(b.day, daysInMonth(year, m)));
}

export function birthdaysByDay(list: Birthday[], from: DateKey, to: DateKey): Map<DateKey, BirthdayOccurrence[]> {
  const map = new Map<DateKey, BirthdayOccurrence[]>();
  const y0 = parseKey(from).y;
  const y1 = parseKey(to).y;
  for (const b of list) {
    for (let y = y0; y <= y1; y++) {
      const date = birthdayDate(b, y);
      if (date < from || date > to) continue;
      const occ = { b, date, age: b.year ? y - b.year : null };
      map.set(date, [...(map.get(date) ?? []), occ]);
    }
  }
  for (const l of map.values()) l.sort((x, z) => x.b.name.localeCompare(z.b.name, 'he'));
  return map;
}

export function ageLabel(age: number | null): string {
  if (age === null || age < 0) return '';
  return age === 0 ? 'נולד/ה היום' : `בן/בת ${age}`;
}
