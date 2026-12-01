import { HebrewCalendar, flags, type Event as HebEvent } from '@hebcal/core';
import { type DateKey, keyFromDate } from './dates';

/**
 * Israeli holidays, computed fully offline with @hebcal/core.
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
    // hebcal names each date by the candles lit that evening: "1 Candle" is the
    // eve, "2 Candles" is the first day … "8 Candles" the 7th, then "8th Day".
    const DAY = ['', 'א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ז׳', 'ח׳'];
    if (/8th Day/.test(desc)) return 'חנוכה ח׳';
    const candles = Number(desc.match(/(\d) Candle/)?.[1] ?? 0);
    if (candles === 1) return 'ערב חנוכה';
    return candles > 1 ? `חנוכה ${DAY[candles - 1]}` : 'חנוכה';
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

/** A small icon for a holiday, used in day squares and week strips. */
export function holidayIcon(h: Holiday): string {
  const t = h.title;
  if (t.includes('חנוכה')) return '🕎';
  if (t.includes('פורים')) return '🎭';
  if (t.includes('פסח')) return '🍷';
  if (t.includes('ראש השנה')) return '🍎';
  if (t.includes('כיפור')) return '🕊️';
  if (t.includes('סוכות') || t.includes('הושענא') || t.includes('שמיני עצרת') || t.includes('שמחת תורה')) return '🌿';
  if (t.includes('שבועות')) return '🌾';
  if (t.includes('בשבט')) return '🌳';
  if (t.includes('בעומר')) return '🔥';
  if (t.includes('העצמאות')) return '🇮🇱';
  if (t.includes('ירושלים')) return '🏛️';
  if (t.includes('זכרון') || t.includes('זיכרון') || t.includes('השואה')) return '🕯️';
  if (h.kind === 'roshchodesh') return '🌙';
  if (h.kind === 'fast') return '🕯️';
  return '✨';
}
