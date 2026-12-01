import type { SharedEvent } from './api';
import { type Owner, type OverrideMap, ownerOf } from './custody';
import { type DateKey, addDays, parseKey, todayKey } from './dates';
import { eventIcon } from './events';
import { DeviceCalendar, type DeviceEventInput } from '../plugins/deviceCalendar';
import { displayName, useStore } from './store';

/**
 * Mirrors the editor's data into one or more Google calendars on the phone.
 * Android's calendar sync adapter then pushes them to Google Calendar.
 *
 *  • Events  — every app event, tagged "[cc:<uuid>]" in its description.
 *  • Custody — one all-day event per stretch with the same parent
 *              ("🏠 אצל ארז", 3 days), tagged "[cc-custody:<start>:<end>:<owner>]".
 *
 * Everything written is marked private (colleagues on a shared work calendar
 * see only "busy"/nothing) and custody stretches are "free" so they never
 * block meeting slots. The tags make the sync idempotent: "Sync now" can
 * always reconcile from scratch.
 */

const MAP_KEY = 'cc.gsync.map.v2';
type SyncMap = Record<string, { deviceId: string; stamp: string }>; // key: `${eventId}@${calendarId}`

const EVENT_TAG = '[cc:';
const CUSTODY_TAG = '[cc-custody:';
/** Bumped when the look of the custody events changes, so old copies get rewritten. */
const CUSTODY_STYLE = '[cc-style:2]';
/** Google palette: Blueberry for Erez, Tomato (red) for Hila — easy to tell apart. */
const CUSTODY_COLOR: Record<Owner, string> = { araz: '#3F51B5', hila: '#D50000' };
const eventMarker = (id: string) => `${EVENT_TAG}${id}]`;

/** Custody window kept in Google: from ~1 month back to ~6 months ahead. */
const CUSTODY_BACK_DAYS = 31;
const CUSTODY_AHEAD_DAYS = 190;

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


function utcMidnight(key: DateKey): number {
  const { y, m, d } = parseKey(key);
  return Date.UTC(y, m, d);
}

function eventInput(ev: SharedEvent, calendarId: string): DeviceEventInput {
  const description = [ev.notes?.trim(), `— לוח ראות ${eventMarker(ev.id)}`].filter(Boolean).join('\n\n');
  const title = `${eventIcon(ev)} ${ev.title}`.trim();
  const base = { calendarId, title, description, location: ev.location ?? undefined, private: true };
  if (!ev.start_time) {
    return { ...base, allDay: true, start: utcMidnight(ev.start_date), end: utcMidnight(addDays(ev.end_date, 1)), timeZone: 'UTC' };
  }
  const s = parseKey(ev.start_date);
  const [sh, sm] = ev.start_time.split(':').map(Number);
  const start = new Date(s.y, s.m, s.d, sh, sm).getTime();
  let end = start + 3_600_000;
  if (ev.end_time) {
    const e = parseKey(ev.end_date);
    const [eh, em] = ev.end_time.split(':').map(Number);
    const t = new Date(e.y, e.m, e.d, eh, em).getTime();
    if (t > start) end = t;
  }
  return { ...base, allDay: false, start, end, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem' };
}

interface Run {
  start: DateKey;
  end: DateKey;
  owner: Owner;
}

const runKey = (r: Run) => `${r.start}:${r.end}:${r.owner}`;

function custodyRuns(overrides: OverrideMap): Run[] {
  const today = todayKey();
  // Snap the window to whole stretches so keys stay stable as days pass.
  let from = addDays(today, -CUSTODY_BACK_DAYS);
  for (let i = 0; i < 60 && ownerOf(addDays(from, -1), overrides) === ownerOf(from, overrides); i++) from = addDays(from, -1);
  let to = addDays(today, CUSTODY_AHEAD_DAYS);
  for (let i = 0; i < 60 && ownerOf(addDays(to, 1), overrides) === ownerOf(to, overrides); i++) to = addDays(to, 1);

  const runs: Run[] = [];
  let cur: Run | null = null;
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const o = ownerOf(k, overrides);
    if (cur && cur.owner === o) cur.end = k;
    else {
      cur = { start: k, end: k, owner: o };
      runs.push(cur);
    }
  }
  return runs;
}

function custodyInput(r: Run, calendarId: string): DeviceEventInput {
  const { names } = useStore.getState();
  const name = displayName(r.owner, names, 'names');
  return {
    calendarId,
    title: `🏠 אצל ${name}`,
    description: `לוח ראות — הילדים אצל ${name}\n${CUSTODY_TAG}${runKey(r)}] ${CUSTODY_STYLE}`,
    allDay: true,
    start: utcMidnight(r.start),
    end: utcMidnight(addDays(r.end, 1)),
    timeZone: 'UTC',
    private: true,
    free: true,
    color: CUSTODY_COLOR[r.owner],
  };
}

function targets(): string[] {
  const { prefs, isEditor } = useStore.getState();
  if (!isEditor || !prefs.editorMode || !prefs.googleSync.enabled) return [];
  return prefs.googleSync.calendarIds;
}

async function permitted(): Promise<boolean> {
  try {
    return (await DeviceCalendar.checkPermissions()).calendar === 'granted';
  } catch {
    return false;
  }
}

// ─── Events ─────────────────────────────────────────────────────────────────

async function upsertEvent(ev: SharedEvent, calendarId: string, map: SyncMap) {
  const key = `${ev.id}@${calendarId}`;
  const input = eventInput(ev, calendarId);
  let id: string | null = map[key]?.deviceId ?? null;
  if (!id) id = (await DeviceCalendar.findEvents({ calendarId, marker: eventMarker(ev.id) })).events[0]?.id ?? null;
  if (id && (await DeviceCalendar.updateEvent({ ...input, id })).updated === 0) id = null;
  if (!id) id = (await DeviceCalendar.createEvent(input)).id;
  map[key] = { deviceId: id, stamp: ev.updated_at };
}

/** Create or update the Google copies of one event. Returns how many calendars got it. */
export async function syncEvent(ev: SharedEvent): Promise<number> {
  const cals = targets();
  if (!cals.length || !(await permitted())) return 0;
  const map = readMap();
  for (const cal of cals) await upsertEvent(ev, cal, map);
  writeMap(map);
  return cals.length;
}

export async function unsyncEvent(id: string): Promise<void> {
  const cals = targets();
  if (!cals.length || !(await permitted())) return;
  const map = readMap();
  for (const cal of cals) {
    const found = await DeviceCalendar.findEvents({ calendarId: cal, marker: eventMarker(id) });
    for (const e of found.events) await DeviceCalendar.deleteEvent({ id: e.id });
    delete map[`${id}@${cal}`];
  }
  writeMap(map);
}

// ─── Custody ────────────────────────────────────────────────────────────────

const CUSTODY_RE = /\[cc-custody:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2}):(araz|hila)\]/;

/** Exact titles of the stretches ("🏠 אצל ארז"), to catch copies whose tag got lost. */
function custodyTitles(): string[] {
  const { names } = useStore.getState();
  return (['araz', 'hila'] as Owner[]).map((o) => `🏠 אצל ${displayName(o, names, 'names')}`);
}

/**
 * Exactly one copy per stretch, in the current look. Everything else this app
 * wrote — duplicates, copies from older versions, stretches that changed,
 * copies whose tag can't be read — is deleted and written again. Stretches that
 * ended before the window are history and stay as they are.
 */
async function reconcileCustodyIn(calendarId: string, overrides: OverrideMap) {
  const res = { created: 0, removed: 0 };
  const runs = custodyRuns(overrides);
  const windowStart = runs[0]?.start ?? todayKey();
  const desired = new Map(runs.map((r) => [runKey(r), r]));

  const existing = await DeviceCalendar.findEvents({ calendarId, marker: CUSTODY_TAG, titles: custodyTitles() });
  const seen = new Set<string>();
  for (const e of existing.events) {
    const d = e.description ?? '';
    const m = CUSTODY_RE.exec(d);
    const key = m ? `${m[1]}:${m[2]}:${m[3]}` : null;
    if (m && key && !seen.has(key)) {
      const history = m[2] < windowStart;
      const current = desired.has(key) && d.includes(CUSTODY_STYLE);
      if (history || current) {
        seen.add(key);
        continue;
      }
    }
    await DeviceCalendar.deleteEvent({ id: e.id });
    res.removed++;
  }
  for (const [key, r] of desired) {
    if (seen.has(key)) continue;
    await DeviceCalendar.createEvent(custodyInput(r, calendarId));
    res.created++;
  }
  return res;
}

/** Keep the custody stretches in every target calendar up to date. */
export async function reconcileCustody(): Promise<{ created: number; removed: number }> {
  const total = { created: 0, removed: 0 };
  const { prefs, overrides } = useStore.getState();
  const cals = targets();
  if (!prefs.googleSync.custody || !cals.length || !(await permitted())) return total;
  for (const cal of cals) {
    const r = await reconcileCustodyIn(cal, overrides);
    total.created += r.created;
    total.removed += r.removed;
  }
  return total;
}

// ─── Full reconcile ("Sync now") ────────────────────────────────────────────

export interface SyncReport {
  calendars: number;
  events: number; // events considered
  created: number;
  updated: number;
  removed: number;
  custodyCreated: number;
  custodyRemoved: number;
  custodyOn: boolean;
}

export async function reconcileAll(events: SharedEvent[]): Promise<SyncReport> {
  const cals = targets();
  const { prefs } = useStore.getState();
  const since = addDays(todayKey(), -30);
  const relevant = events.filter((e) => e.end_date >= since);
  const rep: SyncReport = { calendars: cals.length, events: relevant.length, created: 0, updated: 0, removed: 0, custodyCreated: 0, custodyRemoved: 0, custodyOn: prefs.googleSync.custody };
  if (!cals.length || !(await permitted())) return rep;

  const map = readMap();
  const alive = new Set(events.map((e) => e.id));

  for (const cal of cals) {
    const ours = await DeviceCalendar.findEvents({ calendarId: cal, marker: EVENT_TAG });
    const byEventId = new Map<string, string[]>();
    for (const d of ours.events) {
      const m = /\[cc:([0-9a-f-]{36})\]/.exec(d.description ?? '');
      if (m) byEventId.set(m[1], [...(byEventId.get(m[1]) ?? []), d.id]);
    }

    for (const ev of relevant) {
      const key = `${ev.id}@${cal}`;
      const copies = byEventId.get(ev.id) ?? [];
      const input = eventInput(ev, cal);
      if (copies.length === 0) {
        map[key] = { deviceId: (await DeviceCalendar.createEvent(input)).id, stamp: ev.updated_at };
        rep.created++;
      } else {
        const [keep, ...dupes] = copies;
        if (map[key]?.stamp !== ev.updated_at || map[key]?.deviceId !== keep) {
          await DeviceCalendar.updateEvent({ ...input, id: keep });
          rep.updated++;
        }
        for (const d of dupes) await DeviceCalendar.deleteEvent({ id: d });
        map[key] = { deviceId: keep, stamp: ev.updated_at };
      }
      byEventId.delete(ev.id);
    }

    // Copies of events that were deleted in the app
    for (const [id, copies] of byEventId) {
      if (alive.has(id)) continue; // older past event — keep
      for (const d of copies) await DeviceCalendar.deleteEvent({ id: d });
      delete map[`${id}@${cal}`];
      rep.removed++;
    }
  }
  writeMap(map);

  if (prefs.googleSync.custody) {
    const c = await reconcileCustody();
    rep.custodyCreated = c.created;
    rep.custodyRemoved = c.removed;
    // stretches left behind in calendars that are no longer ticked
    const { calendars } = await DeviceCalendar.listCalendars();
    for (const cal of calendars) {
      if (!cal.writable || cals.includes(cal.id)) continue;
      const left = await DeviceCalendar.findEvents({ calendarId: cal.id, marker: CUSTODY_TAG });
      for (const e of left.events) {
        await DeviceCalendar.deleteEvent({ id: e.id });
        rep.custodyRemoved++;
      }
    }
  }
  return rep;
}

/** Remove everything this app wrote into a calendar (used when it's unticked). */
export async function purgeCalendar(calendarId: string, what: 'all' | 'custody' = 'all'): Promise<number> {
  if (!(await permitted())) return 0;
  let n = 0;
  const tags = what === 'custody' ? [CUSTODY_TAG] : [EVENT_TAG, CUSTODY_TAG];
  for (const tag of tags) {
    const found = await DeviceCalendar.findEvents({ calendarId, marker: tag });
    for (const e of found.events) {
      await DeviceCalendar.deleteEvent({ id: e.id });
      n++;
    }
  }
  if (what === 'all') {
    const map = readMap();
    for (const k of Object.keys(map)) if (k.endsWith(`@${calendarId}`)) delete map[k];
    writeMap(map);
  }
  return n;
}
