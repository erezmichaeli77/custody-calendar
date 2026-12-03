import { DEFAULT_HOLIDAY_PREFS, type HolidayPrefs } from './hebrew';

/** Per-device settings. Never leave the phone. */
export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  /** The editor checkbox. Off by default; turning it on requires signing in. */
  editorMode: boolean;
  holidays: HolidayPrefs;
  /** How to label the two homes on this device. */
  nameStyle: 'names' | 'parents';
  /** Phone calendars (personal / work) overlaid on the month. */
  deviceCalendars: { enabled: boolean; selected: string[] };
  /** Mirror events (and optionally custody stretches) into Google calendars on this phone. */
  googleSync: { enabled: boolean; calendarIds: string[]; custody: boolean };
  haptics: boolean;
  /** Open on the home page (poster animation + today) instead of straight on the month. */
  homePage: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  editorMode: false,
  holidays: DEFAULT_HOLIDAY_PREFS,
  nameStyle: 'names',
  deviceCalendars: { enabled: false, selected: [] },
  googleSync: { enabled: false, calendarIds: [], custody: true },
  haptics: true,
  homePage: true,
};

const KEY = 'cc.prefs.v2';

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    // v2.0.0 stored a single target calendar
    const legacy = p.googleSync as unknown as { calendarId?: string | null } | undefined;
    if (p.googleSync && !Array.isArray(p.googleSync.calendarIds)) {
      p.googleSync = { ...DEFAULT_PREFS.googleSync, enabled: !!p.googleSync.enabled, calendarIds: legacy?.calendarId ? [legacy.calendarId] : [] };
    }
    return {
      ...DEFAULT_PREFS,
      ...p,
      holidays: { ...DEFAULT_HOLIDAY_PREFS, ...(p.holidays ?? {}) },
      deviceCalendars: { ...DEFAULT_PREFS.deviceCalendars, ...(p.deviceCalendars ?? {}) },
      googleSync: { ...DEFAULT_PREFS.googleSync, ...(p.googleSync ?? {}) },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable — prefs stay in memory */
  }
}
