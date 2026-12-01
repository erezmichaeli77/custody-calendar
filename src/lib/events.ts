import type { EventCategory, SharedEvent } from './api';
import { type DateKey, addDays, hhmm } from './dates';

export const CATEGORIES: { id: EventCategory; label: string; emoji: string; color: string }[] = [
  { id: 'school', label: 'בית ספר', emoji: '🎒', color: '#8B5CF6' },
  { id: 'activity', label: 'חוג', emoji: '⚽', color: '#10B981' },
  { id: 'medical', label: 'רופא', emoji: '🩺', color: '#EF4444' },
  { id: 'trip', label: 'טיול / חופשה', emoji: '🧳', color: '#0EA5E9' },
  { id: 'birthday', label: 'יום הולדת', emoji: '🎂', color: '#F59E0B' },
  { id: 'family', label: 'משפחה', emoji: '👨‍👧‍👦', color: '#EC4899' },
  { id: 'other', label: 'אחר', emoji: '📌', color: '#64748B' },
];

export const categoryMeta = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

/** Shared events laid out on each day of [from, to]. */
export function eventsByDay(events: SharedEvent[], from: DateKey, to: DateKey): Map<DateKey, SharedEvent[]> {
  const map = new Map<DateKey, SharedEvent[]>();
  for (const ev of events) {
    if (ev.end_date < from || ev.start_date > to) continue;
    let k = ev.start_date < from ? from : ev.start_date;
    const end = ev.end_date > to ? to : ev.end_date;
    for (let i = 0; k <= end && i < 400; k = addDays(k, 1), i++) {
      const list = map.get(k) ?? [];
      list.push(ev);
      map.set(k, list);
    }
  }
  for (const list of map.values()) list.sort(compareEvents);
  return map;
}

export function compareEvents(a: SharedEvent, b: SharedEvent) {
  if (!a.start_time && b.start_time) return -1;
  if (a.start_time && !b.start_time) return 1;
  return (a.start_time ?? '').localeCompare(b.start_time ?? '') || a.title.localeCompare(b.title, 'he');
}

export function eventTimeLabel(ev: SharedEvent): string {
  if (!ev.start_time) return 'כל היום';
  return ev.end_time ? `⁦${hhmm(ev.start_time)}–${hhmm(ev.end_time)}⁩` : hhmm(ev.start_time);
}

export function clockLabel(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Icon library for events. Picking an icon also sets the event's colour
 * family (its category), so the calendar stays readable at a glance.
 */
export const ICON_GROUPS: { id: EventCategory; label: string; icons: string[] }[] = [
  { id: 'trip', label: 'חופשות ונסיעות', icons: ['🏖️', '🧳', '✈️', '🚗', '⛺', '🏕️', '⛷️', '🏝️', '🚆', '🗺️'] },
  { id: 'birthday', label: 'חגיגות', icons: ['🎂', '🎉', '🎁', '🎈', '🥳', '🍰', '🎊'] },
  { id: 'school', label: 'בית ספר', icons: ['🎒', '📚', '✏️', '🎓', '🏫', '🧪'] },
  { id: 'activity', label: 'חוגים וספורט', icons: ['⚽', '🏀', '🏊', '🎾', '🥋', '🎹', '🎨', '🎭', '🩰', '🚴'] },
  { id: 'medical', label: 'בריאות', icons: ['🩺', '🦷', '💊', '🏥', '👓'] },
  { id: 'family', label: 'משפחה ובית', icons: ['🏠', '👨‍👧‍👦', '👵', '🐶', '🍽️', '🛒'] },
  { id: 'other', label: 'כללי', icons: ['📌', '⭐', '❤️', '📞', '🎬', '🎵', '🎮', '💼'] },
];

export const BIRTHDAY_ICONS = ['🎂', '🎉', '🎁', '🎈', '🥳', '🍰', '⭐', '❤️'];

export const categoryOfIcon = (icon: string): EventCategory => ICON_GROUPS.find((g) => g.icons.includes(icon))?.id ?? 'other';

/** The icon shown for an event (older events fall back to their category's emoji). */
export const eventIcon = (ev: Pick<SharedEvent, 'icon' | 'category'>) => ev.icon || categoryMeta(ev.category).emoji;
