import { Capacitor, registerPlugin, WebPlugin, type PermissionState } from '@capacitor/core';

/**
 * Bridge to Android's calendar provider (CalendarContract).
 * Reads every calendar synced to the phone — personal Google, work Google /
 * Exchange — and writes events into Google calendars, which Android then
 * syncs to Google Calendar. Native side: DeviceCalendarPlugin.java.
 */

export interface DeviceCalendarInfo {
  id: string;
  name: string;
  account: string;
  accountType: string;
  owner: string;
  color: string; // '#RRGGBB'
  writable: boolean;
  primary: boolean;
  visible: boolean;
}

export interface DeviceEvent {
  id: string;
  calendarId: string;
  title: string;
  location: string | null;
  description: string | null;
  begin: number; // epoch ms
  end: number;
  allDay: boolean;
  color: string | null;
  declined: boolean;
}

export interface DeviceEventInput {
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  start: number; // epoch ms (UTC midnight for all-day)
  end: number; // exclusive
  allDay: boolean;
  timeZone?: string;
  /** Google "private" visibility — others sharing the calendar see only busy/free. */
  private?: boolean;
  /** Show as "free" so it doesn't block meeting slots. */
  free?: boolean;
  /** "#RRGGBB"; on Google calendars the nearest colour of Google's palette is used */
  color?: string;
}

export interface DeviceCalendarPlugin {
  checkPermissions(): Promise<{ calendar: PermissionState }>;
  requestPermissions(): Promise<{ calendar: PermissionState }>;
  listCalendars(): Promise<{ calendars: DeviceCalendarInfo[] }>;
  listEvents(o: { start: number; end: number; calendarIds: string[] }): Promise<{ events: DeviceEvent[] }>;
  createEvent(o: DeviceEventInput): Promise<{ id: string }>;
  updateEvent(o: DeviceEventInput & { id: string }): Promise<{ updated: number }>;
  deleteEvent(o: { id: string }): Promise<{ deleted: number }>;
  /** Events whose description contains `marker` and/or whose title is exactly one of `titles`. */
  findEvents(o: { calendarId: string; marker?: string; titles?: string[] }): Promise<{ events: { id: string; description: string | null; title?: string | null }[] }>;
  openEvent(o: { id: string; begin?: number; end?: number }): Promise<void>;
}

/** Browser stand-in so the UI can be developed and tested outside Android. */
class DeviceCalendarWeb extends WebPlugin implements DeviceCalendarPlugin {
  private granted = false;
  private seq = 0;
  private store: (DeviceEventInput & { id: string })[] = [];

  private calendars: DeviceCalendarInfo[] = [
    { id: '1', name: 'erez@gmail.com', account: 'erez@gmail.com', accountType: 'com.google', owner: 'erez@gmail.com', color: '#039BE5', writable: true, primary: true, visible: true },
    { id: '2', name: 'Work', account: 'erez@company.com', accountType: 'com.google', owner: 'erez@company.com', color: '#7CB342', writable: true, primary: true, visible: true },
    { id: '3', name: 'חגים בישראל', account: 'erez@gmail.com', accountType: 'com.google', owner: 'he.jewish#holiday@group.v.calendar.google.com', color: '#0B8043', writable: false, primary: false, visible: true },
  ];

  async checkPermissions() {
    return { calendar: (this.granted ? 'granted' : 'prompt') as PermissionState };
  }
  async requestPermissions() {
    this.granted = true;
    return { calendar: 'granted' as PermissionState };
  }
  async listCalendars() {
    return { calendars: this.calendars };
  }
  async listEvents(o: { start: number; end: number; calendarIds: string[] }) {
    const events: DeviceEvent[] = [];
    const day = 86_400_000;
    for (let t = o.start; t < o.end; t += day) {
      const d = new Date(t);
      const seed = d.getDate() + d.getMonth() * 31;
      if (o.calendarIds.includes('2') && d.getDay() >= 0 && d.getDay() <= 4 && seed % 3 === 0) {
        const b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10, 0).getTime();
        events.push({ id: `w${seed}`, calendarId: '2', title: seed % 2 ? 'Weekly sync' : 'Client review', location: 'Zoom', description: null, begin: b, end: b + 3_600_000, allDay: false, color: '#7CB342', declined: false });
      }
      if (o.calendarIds.includes('1') && seed % 5 === 1) {
        const b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 19, 30).getTime();
        events.push({ id: `p${seed}`, calendarId: '1', title: seed % 2 ? 'חדר כושר' : 'ארוחת ערב עם חברים', location: null, description: null, begin: b, end: b + 5_400_000, allDay: false, color: '#039BE5', declined: false });
      }
    }
    for (const e of this.store) {
      if (o.calendarIds.includes(e.calendarId) && e.end > o.start && e.start < o.end) {
        events.push({ id: e.id, calendarId: e.calendarId, title: e.title, location: e.location ?? null, description: e.description ?? null, begin: e.start, end: e.end, allDay: e.allDay, color: null, declined: false });
      }
    }
    return { events };
  }
  async createEvent(o: DeviceEventInput) {
    const id = `m${++this.seq}`;
    this.store.push({ ...o, id });
    return { id };
  }
  async updateEvent(o: DeviceEventInput & { id: string }) {
    const i = this.store.findIndex((e) => e.id === o.id);
    if (i >= 0) this.store[i] = { ...o };
    return { updated: i >= 0 ? 1 : 0 };
  }
  async deleteEvent(o: { id: string }) {
    const n = this.store.length;
    this.store = this.store.filter((e) => e.id !== o.id);
    return { deleted: n - this.store.length };
  }
  async findEvents(o: { calendarId: string; marker?: string; titles?: string[] }) {
    return {
      events: this.store
        .filter((e) => e.calendarId === o.calendarId && ((!!o.marker && (e.description ?? '').includes(o.marker)) || (o.titles ?? []).includes(e.title)))
        .map((e) => ({ id: e.id, description: e.description ?? null, title: e.title })),
    };
  }
  async openEvent() {
    /* no-op on web */
  }
}

export const DeviceCalendar = registerPlugin<DeviceCalendarPlugin>('DeviceCalendar', {
  web: () => new DeviceCalendarWeb(),
});

export const isNative = Capacitor.isNativePlatform();

/** Heuristic label for a phone calendar: personal vs work vs other. */
export function calendarLabel(c: DeviceCalendarInfo): string {
  const acc = c.account.toLowerCase();
  if (c.owner.includes('#holiday@') || c.owner.includes('#contacts@')) return 'מערכת';
  if (acc.endsWith('@gmail.com') || acc.endsWith('@googlemail.com')) return 'אישי';
  if (c.accountType === 'com.google' || c.accountType.includes('exchange') || c.accountType.includes('outlook')) return 'עבודה';
  if (c.accountType === 'LOCAL') return 'מקומי';
  return 'אחר';
}

/** Google holiday / birthday calendars duplicate what the app already shows. */
export function isNoiseCalendar(c: DeviceCalendarInfo): boolean {
  return c.owner.includes('#holiday@') || c.owner.includes('#contacts@') || c.owner.includes('#weeknum@');
}
