/**
 * Date helpers built on plain 'YYYY-MM-DD' keys.
 * All arithmetic is done on UTC day numbers so daylight-saving changes can
 * never shift a day.
 */
export type DateKey = string; // 'YYYY-MM-DD'

const DAY_MS = 86_400_000;

export const MONTHS_HE = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const WEEKDAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const WEEKDAYS_SHORT_HE = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const pad = (n: number) => String(n).padStart(2, '0');

export function makeKey(y: number, m: number /* 0-11 */, d: number): DateKey {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

export function parseKey(key: DateKey): { y: number; m: number; d: number } {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m: m - 1, d };
}

/** Days since 1970-01-01 (UTC). */
export function dayNumber(key: DateKey): number {
  const { y, m, d } = parseKey(key);
  return Math.round(Date.UTC(y, m, d) / DAY_MS);
}

export function fromDayNumber(n: number): DateKey {
  const dt = new Date(n * DAY_MS);
  return makeKey(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

export function addDays(key: DateKey, n: number): DateKey {
  return fromDayNumber(dayNumber(key) + n);
}

export function diffDays(a: DateKey, b: DateKey): number {
  return dayNumber(b) - dayNumber(a);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(key: DateKey): number {
  return (((dayNumber(key) + 4) % 7) + 7) % 7;
}

export function todayKey(now = new Date()): DateKey {
  return makeKey(now.getFullYear(), now.getMonth(), now.getDate());
}

export function keyFromDate(dt: Date): DateKey {
  return makeKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

/** Local Date at midnight for a key. */
export function localDate(key: DateKey): Date {
  const { y, m, d } = parseKey(key);
  return new Date(y, m, d);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

export interface MonthRef {
  y: number;
  m: number; // 0-11
}

export function shiftMonth(ref: MonthRef, delta: number): MonthRef {
  const t = ref.y * 12 + ref.m + delta;
  return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 };
}

export function monthOf(key: DateKey): MonthRef {
  const { y, m } = parseKey(key);
  return { y, m };
}

export function sameMonth(a: MonthRef, b: MonthRef) {
  return a.y === b.y && a.m === b.m;
}

/** Calendar grid for a month (weeks start Sunday). Always whole weeks. */
export function monthGrid(ref: MonthRef): { key: DateKey; inMonth: boolean }[] {
  const first = makeKey(ref.y, ref.m, 1);
  const start = addDays(first, -weekday(first));
  const count = daysInMonth(ref.y, ref.m);
  const cells = Math.ceil((weekday(first) + count) / 7) * 7;
  const out: { key: DateKey; inMonth: boolean }[] = [];
  for (let i = 0; i < cells; i++) {
    const key = addDays(start, i);
    out.push({ key, inMonth: parseKey(key).m === ref.m });
  }
  return out;
}

export function rangeKeys(from: DateKey, to: DateKey): DateKey[] {
  const out: DateKey[] = [];
  const a = dayNumber(from);
  const b = dayNumber(to);
  for (let n = a; n <= b; n++) out.push(fromDayNumber(n));
  return out;
}

export function formatShort(key: DateKey): string {
  const { m, d } = parseKey(key);
  return `${d}/${m + 1}`;
}

export function formatLong(key: DateKey): string {
  const { y, m, d } = parseKey(key);
  return `יום ${WEEKDAYS_HE[weekday(key)]}, ${d} ב${MONTHS_HE[m]} ${y}`;
}

export function formatMedium(key: DateKey): string {
  const { m, d } = parseKey(key);
  return `${WEEKDAYS_SHORT_HE[weekday(key)]} ${d} ב${MONTHS_HE[m]}`;
}

export function relativeDayLabel(key: DateKey, today = todayKey()): string | null {
  const diff = diffDays(today, key);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  if (diff === 2) return 'מחרתיים';
  if (diff === -1) return 'אתמול';
  return null;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const sec = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (sec < 60) return 'עכשיו';
  const min = Math.floor(sec / 60);
  if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr === 1 ? 'לפני שעה' : hr === 2 ? 'לפני שעתיים' : `לפני ${hr} שעות`;
  const days = Math.floor(hr / 24);
  if (days === 1) return 'אתמול';
  if (days < 30) return `לפני ${days} ימים`;
  const dt = new Date(iso);
  return `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`;
}

export function formatClock(iso: string): string {
  const dt = new Date(iso);
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

/** 'HH:MM[:SS]' → 'HH:MM' */
export function hhmm(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : '';
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : `${n} ${many}`;
}
