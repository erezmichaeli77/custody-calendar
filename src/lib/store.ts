import { create } from 'zustand';
import * as api from './api';
import type { AuditEntry, Birthday, Names, SharedEvent } from './api';
import type { OverrideMap } from './custody';
import { type DateKey, type MonthRef, monthOf, todayKey } from './dates';
import { loadPrefs, savePrefs, type Prefs } from './prefs';

export type Tab = 'month' | 'agenda' | 'year' | 'log' | 'settings';

export type SheetState =
  | { kind: 'day'; date: DateKey }
  | { kind: 'event'; draft: Partial<SharedEvent> & { start_date: DateKey } }
  | { kind: 'signin' }
  | { kind: 'apply'; target: 'araz' | 'hila' | 'schedule' }
  | { kind: 'names' }
  | { kind: 'birthday'; draft: Partial<Birthday> }
  | { kind: 'share'; month: MonthRef };

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

type SyncStatus = 'loading' | 'ok' | 'offline' | 'error';

const CACHE_KEY = 'cc.cache.v2';

interface Cached {
  overrides: OverrideMap;
  events: SharedEvent[];
  birthdays?: Birthday[];
  names: Names;
  serverV2: boolean;
  savedAt: number;
}

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

function writeCache(c: Cached) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    /* ignore */
  }
}

interface State {
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;

  // shared data
  overrides: OverrideMap;
  events: SharedEvent[];
  birthdays: Birthday[];
  names: Names;
  serverV2: boolean;
  status: SyncStatus;
  statusText: string;
  lastSync: number | null;
  live: boolean;
  refresh: (quiet?: boolean) => Promise<void>;

  // editor
  editorEmail: string | null;
  isEditor: boolean;
  setEditor: (email: string | null, isEditor: boolean) => void;

  // audit log
  log: AuditEntry[] | null;
  logError: string | null;
  loadLog: () => Promise<void>;

  // navigation
  /** The home page is showing (on top of everything). */
  homeOpen: boolean;
  setHomeOpen: (open: boolean) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  month: MonthRef;
  setMonth: (m: MonthRef) => void;
  today: DateKey;
  setToday: (k: DateKey) => void;

  // sheets (stack)
  sheets: SheetState[];
  openSheet: (s: SheetState) => void;
  closeSheet: () => void;
  replaceSheet: (s: SheetState) => void;

  // multi-day selection (editor)
  selecting: boolean;
  selected: DateKey[];
  setSelecting: (on: boolean) => void;
  toggleSelected: (k: DateKey) => void;
  clearSelected: () => void;

  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

const cache = readCache();
let toastSeq = 1;

export const useStore = create<State>((set, get) => ({
  prefs: loadPrefs(),
  setPrefs: (patch) => {
    const prefs = { ...get().prefs, ...patch };
    savePrefs(prefs);
    set({ prefs });
  },

  overrides: cache?.overrides ?? {},
  events: cache?.events ?? [],
  birthdays: cache?.birthdays ?? [],
  names: cache?.names ?? { araz: 'ארז', hila: 'הילה' },
  serverV2: cache?.serverV2 ?? true,
  status: 'loading',
  statusText: cache ? 'מעדכן…' : 'טוען…',
  lastSync: cache?.savedAt ?? null,
  live: false,

  refresh: async (quiet = false) => {
    if (!quiet) set({ status: 'loading', statusText: 'מעדכן…' });
    try {
      const snap = await api.fetchSnapshot();
      const savedAt = Date.now();
      writeCache({ ...snap, savedAt });
      set({ ...snap, status: 'ok', statusText: 'מעודכן', lastSync: savedAt });
    } catch (e: any) {
      const offline = e?.code === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);
      set({ status: offline ? 'offline' : 'error', statusText: offline ? 'לא מחובר — מוצג מידע שמור' : e?.message ?? 'שגיאה' });
    }
  },

  editorEmail: null,
  isEditor: false,
  setEditor: (email, isEditor) => set({ editorEmail: email, isEditor }),

  log: null,
  logError: null,
  loadLog: async () => {
    try {
      const log = await api.fetchLog();
      set({ log, logError: null });
    } catch (e: any) {
      set({ logError: e?.message ?? 'שגיאה' });
    }
  },

  homeOpen: loadPrefs().homePage,
  setHomeOpen: (homeOpen) => set({ homeOpen }),
  tab: 'month',
  setTab: (tab) => set({ tab }),
  month: monthOf(todayKey()),
  setMonth: (month) => set({ month }),
  today: todayKey(),
  setToday: (today) => set({ today }),

  sheets: [],
  openSheet: (s) => set({ sheets: [...get().sheets, s] }),
  closeSheet: () => set({ sheets: get().sheets.slice(0, -1) }),
  replaceSheet: (s) => set({ sheets: [...get().sheets.slice(0, -1), s] }),

  selecting: false,
  selected: [],
  setSelecting: (on) => set({ selecting: on, selected: on ? get().selected : [] }),
  toggleSelected: (k) => {
    const cur = get().selected;
    set({ selected: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k].sort() });
  },
  clearSelected: () => set({ selected: [] }),

  toasts: [],
  toast: (text, tone = 'info') => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts.slice(-2), { id, text, tone }] });
    setTimeout(() => get().dismissToast(id), tone === 'error' ? 5000 : 2800);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

/** Editing is allowed only when the checkbox is on AND the server confirmed the editor. */
export const useCanEdit = () => useStore((s) => s.prefs.editorMode && s.isEditor);

export function displayName(owner: 'araz' | 'hila', names: Names, style: Prefs['nameStyle']): string {
  if (style === 'parents') return owner === 'araz' ? 'אבא' : 'אמא';
  return names[owner];
}

export const useName = () => {
  const names = useStore((s) => s.names);
  const style = useStore((s) => s.prefs.nameStyle);
  return (o: 'araz' | 'hila') => displayName(o, names, style);
};

/**
 * Events added in the app are shared with everyone (viewers too).
 * Only the phone's own calendars stay private to the editor.
 */
export const useVisibleEvents = () => useStore((s) => s.events);
