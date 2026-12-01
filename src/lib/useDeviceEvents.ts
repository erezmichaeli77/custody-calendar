import { useEffect, useMemo, useState } from 'react';
import { type DateKey, addDays, keyFromDate, makeKey, parseKey } from './dates';
import { DeviceCalendar, type DeviceCalendarInfo, type DeviceEvent } from '../plugins/deviceCalendar';
import { useStore } from './store';

/** A phone-calendar event, expanded onto each local day it touches. */
export interface DayDeviceEvent extends DeviceEvent {
  calendarName: string;
  calendarColor: string;
}

let calendarsCache: DeviceCalendarInfo[] | null = null;
const listeners = new Set<() => void>();
let version = 0;

export function invalidateDeviceEvents() {
  version++;
  calendarsCache = null;
  listeners.forEach((l) => l());
}

export async function loadCalendars(force = false): Promise<DeviceCalendarInfo[]> {
  if (calendarsCache && !force) return calendarsCache;
  const { calendars } = await DeviceCalendar.listCalendars();
  calendarsCache = calendars;
  return calendars;
}

/**
 * Events from the selected phone calendars between [from, to] (inclusive),
 * keyed by day. Empty when the feature is off or permission is missing.
 */
export function useDeviceEvents(from: DateKey, to: DateKey): Map<DateKey, DayDeviceEvent[]> {
  const enabled = useStore((s) => s.prefs.deviceCalendars.enabled && s.prefs.editorMode && s.isEditor);
  const selected = useStore((s) => s.prefs.deviceCalendars.selected);
  const [tick, setTick] = useState(version);
  const [byDay, setByDay] = useState<Map<DateKey, DayDeviceEvent[]>>(new Map());

  useEffect(() => {
    const l = () => setTick(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const selKey = selected.join(',');

  useEffect(() => {
    let cancelled = false;
    if (!enabled || selected.length === 0) {
      setByDay(new Map());
      return;
    }
    (async () => {
      try {
        const perm = await DeviceCalendar.checkPermissions();
        if (perm.calendar !== 'granted') {
          if (!cancelled) setByDay(new Map());
          return;
        }
        const cals = await loadCalendars();
        const calMap = new Map(cals.map((c) => [c.id, c]));
        const a = parseKey(from);
        const b = parseKey(addDays(to, 1));
        const { events } = await DeviceCalendar.listEvents({
          start: new Date(a.y, a.m, a.d).getTime(),
          end: new Date(b.y, b.m, b.d).getTime(),
          calendarIds: selected,
        });
        const map = new Map<DateKey, DayDeviceEvent[]>();
        for (const ev of events) {
          if (ev.declined) continue;
          // Skip our own mirrored copies — they're already shown as shared events.
          if (ev.description?.includes('[cc:') || ev.description?.includes('[cc-custody:')) continue;
          const cal = calMap.get(ev.calendarId);
          const item: DayDeviceEvent = {
            ...ev,
            calendarName: cal?.name ?? '',
            calendarColor: ev.color ?? cal?.color ?? '#888',
          };
          // All-day events are stored in UTC; timed events in local time.
          let startKey: DateKey;
          let endKey: DateKey;
          if (ev.allDay) {
            const s = new Date(ev.begin);
            const e = new Date(ev.end - 1);
            startKey = makeKey(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
            endKey = makeKey(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate());
          } else {
            startKey = keyFromDate(new Date(ev.begin));
            endKey = keyFromDate(new Date(Math.max(ev.begin, ev.end - 1)));
          }
          for (let k = startKey, i = 0; k <= endKey && i < 62; k = addDays(k, 1), i++) {
            if (k < from || k > to) continue;
            const list = map.get(k) ?? [];
            list.push(item);
            map.set(k, list);
          }
        }
        for (const list of map.values()) list.sort((x, y) => Number(y.allDay) - Number(x.allDay) || x.begin - y.begin);
        if (!cancelled) setByDay(map);
      } catch {
        if (!cancelled) setByDay(new Map());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, selKey, from, to, tick]);

  return useMemo(() => byDay, [byDay]);
}
