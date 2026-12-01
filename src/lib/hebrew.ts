import { HDate, HebrewCalendar, flags, gematriya, type Event as HebEvent } from '@hebcal/core';
import { type DateKey, type MonthRef, daysInMonth, keyFromDate, localDate, makeKey } from './dates';

/**
 * Hebrew dates and Israeli holidays, computed fully offline with @hebcal/core
 * (replaces the hand-typed date table of v1).
 */

const LOCALE = 'he-x-NoNikud';

export type HolidayKind = 'chag' | 'holiday' | 'erev' | 'cholhamoed' | 'modern' | 'roshchodesh' | 'fast';

export interface Holiday {
  date: DateKey;
  title: string; // full Hebrew title
  short: string; // compact label for the calendar cell
  kind: HolidayKind;
  /** No school / no work in Israel (Yom Tov) */
  dayOff: boolean;
}

export interface HolidayPrefs {
  holidays: boolean; // chagim, erev, chol hamoed, Chanukah, Purim…
  modern: boolean; // Yom HaZikaron, Yom HaAtzmaut, Yom HaShoah, Yom Yerushalayim…
  roshChodesh: boolean;
  fasts: boolean;
}

export const DEFAULT_HOLIDAY_PREFS: HolidayPrefs = { holidays: true, modern: true, roshChodesh: false, fasts: false };

// Low-signal entries that only add clutter on a family calendar.
const SKIP_DESC = new Set([
  'Leil Selichot',
  'Purim Katan',
  'Shushan Purim Katan',
  'Chag HaBanot',
  'Pesach Sheni',
  "Tu B'Av",
  'Yom HaAliyah School Observance',
  'Sigd',
  'Ben-Gurion Day',
  'Herzl Day',
  'Jabotinsky Day',
  'Hebrew Language Day',
  'Family Day',
  'Yitzhak Rabin Memorial Day',
  'Swords of Iron War Memorial Day',
  "Yom HaAliyah",
  'Shabbat Mevarchim Chodesh',
]);

function classify(ev: HebEvent): HolidayKind | null {
  const f = ev.getFlags();
  if (SKIP_DESC.has(ev.getDesc())) return null;
  if (f & flags.ROSH_CHODESH) return 'roshchodesh';
  if (f & (flags.MAJOR_FAST | flags.MINOR_FAST)) {
    // Yom Kippur is both CHAG and MAJOR_FAST — treat as chag.
    if (f & flags.CHAG) return 'chag';
    return 'fast';
  }
  if (f & flags.MODERN_HOLIDAY) return 'modern';
  if (f & flags.CHAG) return 'chag';
  if (f & flags.CHOL_HAMOED) return 'cholhamoed';
  if (f & flags.EREV) return 'erev';
  if (f & flags.MINOR_HOLIDAY) return 'holiday';
  return null;
}

function shortTitle(ev: HebEvent, title: string): string {
  const desc = ev.getDesc();
  const f = ev.getFlags();
  if (f & flags.CHANUKAH_CANDLES || desc.startsWith('Chanukah')) {
    const words = (title.split(':')[1]?.trim() ?? '').split(' ');
    const n = words[0] === 'יום' ? words[1] : words[0]; // 'ג׳ נרות' → ג׳ · 'יום ח׳' → ח׳
    return n ? `חנוכה ${n}` : 'חנוכה';
  }
  if (desc.includes('Hoshana Raba')) return 'הושענא רבה';
  if (f & flags.CHOL_HAMOED) return desc.startsWith('Sukkot') ? 'חוה״מ סוכות' : 'חוה״מ פסח';
  if (desc.startsWith('Rosh Hashana')) return desc.endsWith('II') ? 'ראש השנה ב׳' : 'ראש השנה';
  if (desc.startsWith('Rosh Chodesh')) return title.replace('ראש חודש', 'ר״ח');
  return title.replace(/\s\d{4}$/, '');
}

const yearCache = new Map<number, Map<DateKey, Holiday[]>>();

function holidaysForYear(year: number): Map<DateKey, Holiday[]> {
  const cached = yearCache.get(year);
  if (cached) return cached;
  const map = new Map<DateKey, Holiday[]>();
  const events = HebrewCalendar.calendar({
    year,
    isHebrewYear: false,
    il: true,
    locale: LOCALE,
    noSpecialShabbat: true,
  });
  for (const ev of events) {
    const kind = classify(ev);
    if (!kind) continue;
    const title = ev.render(LOCALE);
    const date = keyFromDate(ev.getDate().greg());
    const h: Holiday = {
      date,
      title: title.replace(/\s\d{4}$/, ''),
      short: shortTitle(ev, title),
      kind,
      dayOff: kind === 'chag',
    };
    const list = map.get(date) ?? [];
    // De-duplicate (hebcal sometimes emits two events with the same label)
    if (!list.some((x) => x.short === h.short)) list.push(h);
    map.set(date, list);
  }
  yearCache.set(year, map);
  return map;
}

function allowed(h: Holiday, p: HolidayPrefs): boolean {
  switch (h.kind) {
    case 'chag':
    case 'erev':
    case 'cholhamoed':
    case 'holiday':
      return p.holidays;
    case 'modern':
      return p.modern;
    case 'roshchodesh':
      return p.roshChodesh;
    case 'fast':
      return p.fasts;
  }
}

const KIND_RANK: Record<HolidayKind, number> = { chag: 0, cholhamoed: 1, erev: 2, holiday: 3, modern: 4, fast: 5, roshchodesh: 6 };

export function holidaysOn(key: DateKey, p: HolidayPrefs): Holiday[] {
  const y = Number(key.slice(0, 4));
  return (holidaysForYear(y).get(key) ?? []).filter((h) => allowed(h, p)).sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind]);
}

/** All holidays (any kind) — used for statistics regardless of display prefs. */
export function isDayOff(key: DateKey): boolean {
  const y = Number(key.slice(0, 4));
  return (holidaysForYear(y).get(key) ?? []).some((h) => h.dayOff);
}

const hebCache = new Map<DateKey, { day: string; full: string; month: string }>();

export function hebrewDate(key: DateKey): { day: string; full: string; month: string } {
  const c = hebCache.get(key);
  if (c) return c;
  const hd = new HDate(localDate(key));
  const full = hd.renderGematriya(true, true); // 'כ״א כסלו'
  const day = gematriya(hd.getDate());
  const month = full.slice(full.indexOf(' ') + 1);
  const v = { day, full, month };
  hebCache.set(key, v);
  return v;
}

export function hebrewYear(key: DateKey): string {
  const hd = new HDate(localDate(key));
  return gematriya(hd.getFullYear());
}

/** e.g. 'כסלו–טבת תשפ״ז' */
export function hebrewMonthSpan(ref: MonthRef): string {
  const first = makeKey(ref.y, ref.m, 1);
  const last = makeKey(ref.y, ref.m, daysInMonth(ref.y, ref.m));
  const a = hebrewDate(first).month;
  const b = hebrewDate(last).month;
  const year = hebrewYear(last);
  return a === b ? `${a} ${year}` : `${a}–${b} ${year}`;
}
