import type { SharedEvent } from './api';
import { addDays, parseKey, todayKey } from './dates';
import { DeviceCalendar, type DeviceEventInput } from '../plugins/deviceCalendar';
import { useStore } from './store';

/**
 * Mirrors shared events into one Google calendar on the editor's phone.
 * Android's calendar sync adapter then pushes them to Google Calendar.
 *
 * Every mirrored event carries a marker "[cc:<uuid>]" in its description so
 * the link survives re-installs and can be reconciled at any time.
 */

const MAP_KEY = 'cc.gsync.map';
type SyncMap = Record<string, { deviceId: string; calendarId: string; stamp: string }>;

const marker = (id: string) => `[cc:${id}]`;

function readMap(): SyncMap {
  try {
    return JSON.parse(localStorage.getItem(MAP_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function writeMap(m: SyncMap) {
  try {
    localStorage.setItem(MAP_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

const CATEGORY_EMOJI: Record<string, string> = {
  school: '🎒',
  activity: '⚽',
  medical: '🩺',
  trip: '🧳',
  birthday: '🎂',
  family: '👨‍👧‍👦',
  other: '📌',
};

function toInput(ev: SharedEvent, calendarId: string): DeviceEventInput {
  const desc = [ev.notes?.trim(), `— לוח ראות ${marker(ev.id)}`].filter(Boolean).join('\n\n');
  const title = `${CATEGORY_EMOJI[ev.category] ?? ''} ${ev.title}`.trim();
  if (!ev.start_time) {
    const s = parseKey(ev.start_date);
    const e = parseKey(addDays(ev.end_date, 1));
    return {
      calendarId,
      title,
      description: desc,
      location: ev.location ?? undefined,
      allDay: true,
      start: Date.UTC(s.y, s.m, s.d),
      end: Date.UTC(e.y, e.m, e.d),
      timeZone: 'UTC',
    };
  }
  const s = parseKey(ev.start_date);
  const [sh, sm] = ev.start_time.split(':').map(Number);
  const start = new Date(s.y, s.m, s.d, sh, sm).getTime();
  let end: number;
  if (ev.end_time) {
    const e = parseKey(ev.end_date);
    const [eh, em] = ev.end_time.split(':').map(Number);
    end = new Date(e.y, e.m, e.d, eh, em).getTime();
    if (end <= start) end = start + 3_600_000;
  } else {
    end = start + 3_600_000;
  }
  return {
    calendarId,
    title,
    description: desc,
    location: ev.location ?? undefined,
    allDay: false,
    start,
    end,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem',
  };
}

function target(): string | null {
  const { prefs } = useStore.getState();
  if (!prefs.googleSync.enabled || !prefs.googleSync.calendarId) return null;
  return prefs.googleSync.calendarId;
}

async function permitted(): Promise<boolean> {
  try {
    return (await DeviceCalendar.checkPermissions()).calendar === 'granted';
  } catch {
    return false;
  }
}

async function findDeviceId(ev: SharedEvent, calendarId: string, map: SyncMap): Promise<string | null> {
  const known = map[ev.id];
  if (known && known.calendarId === calendarId) return known.deviceId;
  const found = await DeviceCalendar.findEvents({ calendarId, marker: marker(ev.id) });
  return found.events[0]?.id ?? null;
}

/** Create or update the Google copy of one event. Returns true if it synced. */
export async function syncEvent(ev: SharedEvent): Promise<boolean> {
  const calendarId = target();
  if (!calendarId || !(await permitted())) return false;
  const map = readMap();
  const input = toInput(ev, calendarId);
  let deviceId = await findDeviceId(ev, calendarId, map);
  if (deviceId) {
    const r = await DeviceCalendar.updateEvent({ ...input, id: deviceId });
    if (r.updated === 0) deviceId = null;
  }
  if (!deviceId) deviceId = (await DeviceCalendar.createEvent(input)).id;
  map[ev.id] = { deviceId, calendarId, stamp: ev.updated_at };
  writeMap(map);
  return true;
}

export async function unsyncEvent(id: string): Promise<void> {
  const calendarId = target();
  if (!calendarId || !(await permitted())) return;
  const map = readMap();
  const ids = new Set<string>();
  if (map[id]) ids.add(map[id].deviceId);
  const found = await DeviceCalendar.findEvents({ calendarId, marker: marker(id) });
  found.events.forEach((e) => ids.add(e.id));
  for (const deviceId of ids) await DeviceCalendar.deleteEvent({ id: deviceId });
  delete map[id];
  writeMap(map);
}

/**
 * Full reconcile: every current/future shared event gets an up-to-date Google
 * copy, and Google copies of events that were deleted are removed.
 */
export async function reconcileAll(events: SharedEvent[]): Promise<{ created: number; updated: number; removed: number }> {
  const calendarId = target();
  const res = { created: 0, updated: 0, removed: 0 };
  if (!calendarId || !(await permitted())) return res;

  const since = addDays(todayKey(), -30);
  const relevant = events.filter((e) => e.end_date >= since);
  const map = readMap();

  // All copies we own in the target calendar
  const ours = await DeviceCalendar.findEvents({ calendarId, marker: '[cc:' });
  const byEventId = new Map<string, string[]>();
  for (const d of ours.events) {
    const m = /\[cc:([0-9a-f-]{36})\]/.exec(d.description ?? '');
    if (!m) continue;
    byEventId.set(m[1], [...(byEventId.get(m[1]) ?? []), d.id]);
  }

  for (const ev of relevant) {
    const copies = byEventId.get(ev.id) ?? [];
    const input = toInput(ev, calendarId);
    if (copies.length === 0) {
      const { id } = await DeviceCalendar.createEvent(input);
      map[ev.id] = { deviceId: id, calendarId, stamp: ev.updated_at };
      res.created++;
    } else {
      const [keep, ...dupes] = copies;
      if (map[ev.id]?.stamp !== ev.updated_at || map[ev.id]?.deviceId !== keep) {
        await DeviceCalendar.updateEvent({ ...input, id: keep });
        res.updated++;
      }
      for (const d of dupes) await DeviceCalendar.deleteEvent({ id: d });
      map[ev.id] = { deviceId: keep, calendarId, stamp: ev.updated_at };
    }
    byEventId.delete(ev.id);
  }

  // Leftover copies whose shared event no longer exists
  const alive = new Set(events.map((e) => e.id));
  for (const [id, copies] of byEventId) {
    if (alive.has(id)) continue; // old past event — leave it
    for (const d of copies) await DeviceCalendar.deleteEvent({ id: d });
    delete map[id];
    res.removed++;
  }
  writeMap(map);
  return res;
}
