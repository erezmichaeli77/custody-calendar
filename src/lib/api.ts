import { createClient, type RealtimeChannel, type Session } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';
import type { Owner, Override, OverrideMap } from './custody';
import type { DateKey } from './dates';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'cc.auth' },
  realtime: { params: { eventsPerSecond: 5 } },
});

export type EventCategory = 'school' | 'activity' | 'medical' | 'trip' | 'birthday' | 'family' | 'other';

export interface SharedEvent {
  id: string;
  title: string;
  notes: string | null;
  location: string | null;
  category: EventCategory;
  icon: string | null; // emoji from the icon library
  start_date: DateKey;
  end_date: DateKey;
  start_time: string | null; // 'HH:MM:SS' — null = all day
  end_time: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type EventDraft = Omit<SharedEvent, 'id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'> & { id?: string };

export interface Birthday {
  id: string;
  name: string;
  month: number; // 1-12
  day: number;
  year: number | null; // optional — used for the age
  icon: string;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type BirthdayDraft = Pick<Birthday, 'name' | 'month' | 'day' | 'year' | 'icon'> & { id?: string };

export interface Names {
  araz: string;
  hila: string;
}

export interface Snapshot {
  overrides: OverrideMap;
  events: SharedEvent[];
  birthdays: Birthday[];
  names: Names;
  /** false until the v2 SQL migration has been applied on the server */
  serverV2: boolean;
}

export interface CustodyChange {
  date: DateKey;
  owner: Owner | null; // null = back to the regular schedule
  from: Owner;
  to: Owner;
}

export interface AuditEntry {
  id: number;
  created_at: string;
  actor: string;
  action: 'custody.update' | 'event.create' | 'event.update' | 'event.delete' | 'settings.update' | string;
  summary: string | null;
  note: string | null;
  changes: any[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    public code: 'offline' | 'auth' | 'forbidden' | 'not_migrated' | 'server',
  ) {
    super(message);
  }
}

function mapError(e: any): ApiError {
  const msg = String(e?.message ?? e ?? 'שגיאה');
  const code = String(e?.code ?? '');
  if (code === '42501' || msg.includes('not_authorized')) return new ApiError('אין הרשאת עריכה לחשבון הזה', 'forbidden');
  if (code === 'PGRST202' || code === 'PGRST205' || msg.includes('Could not find the function'))
    return new ApiError('השרת עדיין לא עודכן לגרסה 2 — יש להריץ את קובץ ה-SQL', 'not_migrated');
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network'))
    return new ApiError('אין חיבור לאינטרנט', 'offline');
  if (code === 'PGRST301' || msg.includes('JWT')) return new ApiError('פג תוקף ההתחברות — התחבר שוב', 'auth');
  return new ApiError(msg, 'server');
}

// ─── Reads ──────────────────────────────────────────────────────────────────

export async function fetchSnapshot(): Promise<Snapshot> {
  const [ov, st, ev, bd] = await Promise.all([
    sb.from('overrides').select('date, owner, changed_by, note, updated_at'),
    sb.from('settings').select('key, value'),
    sb.from('cc_events').select('*').order('start_date'),
    sb.from('cc_birthdays').select('*').order('month').order('day'),
  ]);
  if (ov.error) throw mapError(ov.error);
  if (st.error) throw mapError(st.error);

  const overrides: OverrideMap = {};
  for (const r of (ov.data ?? []) as Override[]) overrides[r.date] = r;

  const names: Names = { araz: 'ארז', hila: 'הילה' };
  for (const r of st.data ?? []) {
    if (r.key === 'name_araz' && r.value) names.araz = r.value;
    if (r.key === 'name_hila' && r.value) names.hila = r.value;
  }

  let serverV2 = true;
  let events: SharedEvent[] = [];
  if (ev.error) {
    if (ev.error.code === 'PGRST205') serverV2 = false;
    else throw mapError(ev.error);
  } else {
    events = (ev.data ?? []) as SharedEvent[];
  }
  // Birthdays arrive with migration 003 — until then there are none.
  const birthdays = bd.error ? [] : ((bd.data ?? []) as Birthday[]);
  return { overrides, events, birthdays, names, serverV2 };
}

export async function fetchLog(limit = 300): Promise<AuditEntry[]> {
  const { data, error } = await sb.from('cc_audit_log').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw mapError(error);
  return (data ?? []) as AuditEntry[];
}

// ─── Writes (editor only, enforced by the server) ───────────────────────────

export async function applyCustody(changes: CustodyChange[], note: string): Promise<void> {
  const { error } = await sb.rpc('cc_apply_custody', { p_changes: changes, p_note: note || null });
  if (error) throw mapError(error);
}

export async function saveEvent(draft: EventDraft): Promise<SharedEvent> {
  const { data, error } = await sb.rpc('cc_save_event', { p_event: draft });
  if (error) throw mapError(error);
  return data as SharedEvent;
}

export async function deleteEvent(id: string): Promise<void> {
  const { error } = await sb.rpc('cc_delete_event', { p_id: id });
  if (error) throw mapError(error);
}

export async function saveBirthday(draft: BirthdayDraft): Promise<Birthday> {
  const { data, error } = await sb.rpc('cc_save_birthday', { p_birthday: draft });
  if (error) throw mapError(error);
  return data as Birthday;
}

export async function deleteBirthday(id: string): Promise<void> {
  const { error } = await sb.rpc('cc_delete_birthday', { p_id: id });
  if (error) throw mapError(error);
}

export async function saveNames(names: Names): Promise<void> {
  const { error } = await sb.rpc('cc_set_settings', { p_values: { name_araz: names.araz, name_hila: names.hila } });
  if (error) throw mapError(error);
}

// ─── Auth ───────────────────────────────────────────────────────────────────

export interface WhoAmI {
  email: string | null;
  is_editor: boolean;
  actor: string;
}

export async function signIn(email: string, password: string): Promise<WhoAmI> {
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (error.message.toLowerCase().includes('invalid')) throw new ApiError('אימייל או סיסמה שגויים', 'auth');
    throw mapError(error);
  }
  const who = await whoAmI();
  if (!who.is_editor) {
    await sb.auth.signOut();
    throw new ApiError('החשבון מחובר אבל אינו מוגדר כעורך בשרת', 'forbidden');
  }
  return who;
}

export async function whoAmI(): Promise<WhoAmI> {
  const { data, error } = await sb.rpc('cc_whoami');
  if (error) throw mapError(error);
  return data as WhoAmI;
}

export async function signOut() {
  await sb.auth.signOut();
}

export async function currentSession(): Promise<Session | null> {
  const { data } = await sb.auth.getSession();
  return data.session;
}

// ─── Realtime ───────────────────────────────────────────────────────────────

let channel: RealtimeChannel | null = null;

export function subscribe(onChange: () => void, onStatus: (ok: boolean) => void) {
  unsubscribe();
  channel = sb
    .channel('cc-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'overrides' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_events' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_birthdays' }, onChange)
    .subscribe((status) => onStatus(status === 'SUBSCRIBED'));
}

export function unsubscribe() {
  if (channel) {
    sb.removeChannel(channel);
    channel = null;
  }
}
