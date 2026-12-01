import type { SharedEvent } from './api';
import type { BirthdayOccurrence } from './birthdays';
import { type Owner, type OverrideMap, ownerOf } from './custody';
import { type DateKey, WEEKDAYS_SHORT_HE, addDays, parseKey, weekday } from './dates';
import { categoryMeta, eventIcon } from './events';
import { type HolidayPrefs, holidayIcon, holidaysOn } from './hebrew';

/**
 * What goes into the month view — shared by the screen and the share image,
 * so both always show the same thing.
 */

/** Icons for each day: holiday first, then events, then birthdays. */
export function dayIconMap(
  from: DateKey,
  to: DateKey,
  events: SharedEvent[],
  bdays: Map<DateKey, BirthdayOccurrence[]>,
  holidayPrefs: HolidayPrefs,
): Map<DateKey, string[]> {
  const map = new Map<DateKey, string[]>();
  const add = (k: DateKey, icon: string) => map.set(k, [...(map.get(k) ?? []), icon]);
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const h = holidaysOn(k, holidayPrefs)[0];
    if (h) add(k, holidayIcon(h));
  }
  for (const e of events) {
    for (let k = e.start_date < from ? from : e.start_date, i = 0; k <= e.end_date && k <= to && i < 62; k = addDays(k, 1), i++) add(k, eventIcon(e));
  }
  for (const [k, list] of bdays) for (const o of list) if (k >= from && k <= to) add(k, o.b.icon || '🎂');
  return map;
}

export interface StripItem {
  key: string;
  date: DateKey;
  kind: 'event' | 'birthday' | 'holiday';
  icon: string;
  text: string;
  when: string;
  color?: string;
  owner?: Owner;
}

const wdShort = (k: DateKey) => WEEKDAYS_SHORT_HE[weekday(k)];
const dayMonth = (k: DateKey) => {
  const { d, m } = parseKey(k);
  return `${d}/${m + 1}`;
};

/**
 * Everything in one week, in full text, for the strip under its squares:
 * holidays (grouped, e.g. "🕎 חנוכה · ו׳–ש׳"), events and birthdays.
 */
export function weekStrip(
  week: { key: DateKey; inMonth: boolean }[],
  events: SharedEvent[],
  bdays: Map<DateKey, BirthdayOccurrence[]>,
  holidayPrefs: HolidayPrefs,
  overrides: OverrideMap,
): StripItem[] {
  const days = week.filter((c) => c.inMonth).map((c) => c.key);
  if (days.length === 0) return [];
  const first = days[0];
  const last = days[days.length - 1];
  const out: StripItem[] = [];

  let run: (StripItem & { base: string }) | null = null;
  for (const k of days) {
    const h = holidaysOn(k, holidayPrefs)[0];
    if (!h) {
      run = null;
      continue;
    }
    const base = h.short.includes('חנוכה') ? 'חנוכה' : h.short; // the eve joins the run
    if (run && run.base === base) {
      run.when = `${wdShort(run.date)}–${wdShort(k)}`;
      continue;
    }
    run = { key: 'h' + k, date: k, kind: 'holiday', icon: holidayIcon(h), text: base, when: wdShort(k), base };
    out.push(run);
  }

  for (const e of events) {
    if (e.end_date < first || e.start_date > last) continue;
    const within = e.start_date >= first && e.end_date <= last;
    const when =
      e.start_date === e.end_date ? wdShort(e.start_date) : within ? `${wdShort(e.start_date)}–${wdShort(e.end_date)}` : `${dayMonth(e.start_date)}–${dayMonth(e.end_date)}`;
    out.push({ key: 'e' + e.id, date: e.start_date < first ? first : e.start_date, kind: 'event', icon: eventIcon(e), text: e.title, when, color: categoryMeta(e.category).color });
  }

  for (const k of days) {
    for (const o of bdays.get(k) ?? []) {
      out.push({ key: 'b' + o.b.id + k, date: k, kind: 'birthday', icon: o.b.icon || '🎂', text: o.b.name, when: wdShort(k), owner: ownerOf(k, overrides) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
