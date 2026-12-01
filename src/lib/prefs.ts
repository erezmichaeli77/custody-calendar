import { DEFAULT_HOLIDAY_PREFS, type HolidayPrefs } from './hebrew';

/** Per-device settings. Never leave the phone. */
export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  /** The editor checkbox. Off by default; turning it on requires signing in. */
  editorMode: boolean;
  showHebrewDates: boolean;
  holidays: HolidayPrefs;
  /** How to label the two homes on this device. */
  nameStyle: 'names' | 'parents';
  /** Phone calendars (personal / work) overlaid on the month. */
  deviceCalendars: { enabled: boolean; selected: string[] };
  /** Mirror shared events into one Google calendar on this phone. */
  googleSync: { enabled: boolean; calendarId: string | null };
  haptics: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  editorMode: false,
  showHebrewDates: true,
  holidays: DEFAULT_HOLIDAY_PREFS,
  nameStyle: 'names',
  deviceCalendars: { enabled: false, selected: [] },
  googleSync: { enabled: false, calendarId: null },
  haptics: true,
};

const KEY = 'cc.prefs.v2';

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Prefs>;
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
