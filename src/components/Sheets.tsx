import { AnimatePresence } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api';
import type { EventCategory, SharedEvent } from '../lib/api';
import { type Owner, OWNERS, isChanged, ownerOf, scheduledOwner } from '../lib/custody';
import { type DateKey, addDays, formatLong, formatMedium, hhmm, relativeDayLabel, timeAgo } from '../lib/dates';
import { CATEGORIES, categoryMeta, clockLabel, eventTimeLabel, eventsByDay } from '../lib/events';
import { syncEvent, unsyncEvent } from '../lib/googleSync';
import { hebrewDate, hebrewYear, holidaysOn } from '../lib/hebrew';
import { haptic } from '../lib/native';
import { type SheetState, useCanEdit, useName, useStore, useVisibleEvents } from '../lib/store';
import { useDeviceEvents } from '../lib/useDeviceEvents';
import { DeviceCalendar } from '../plugins/deviceCalendar';
import { Segmented, Toggle } from './Chrome';
import { IconClock, IconEdit, IconExternal, IconLock, IconPin, IconPlus, IconTrash, IconUndo } from './Icons';
import { Sheet } from './Sheet';
import { ShareSheet } from './ShareSheet';

export function SheetHost() {
  const sheets = useStore((s) => s.sheets);
  return (
    <AnimatePresence>
      {sheets.map((s, i) => (
        <SheetSwitch key={`${i}-${s.kind}`} sheet={s} />
      ))}
    </AnimatePresence>
  );
}

function SheetSwitch({ sheet }: { sheet: SheetState }) {
  switch (sheet.kind) {
    case 'day':
      return <DaySheet date={sheet.date} />;
    case 'event':
      return <EventSheet draft={sheet.draft} />;
    case 'apply':
      return <ApplySheet target={sheet.target} />;
    case 'signin':
      return <SignInSheet />;
    case 'names':
      return <NamesSheet />;
    case 'share':
      return <ShareSheet month={sheet.month} />;
  }
}

/* ─────────────────────────── Day details ─────────────────────────── */

function DaySheet({ date }: { date: DateKey }) {
  const overrides = useStore((s) => s.overrides);
  const events = useVisibleEvents();
  const prefs = useStore((s) => s.prefs);
  const close = useStore((s) => s.closeSheet);
  const openSheet = useStore((s) => s.openSheet);
  const refresh = useStore((s) => s.refresh);
  const toast = useStore((s) => s.toast);
  const canEdit = useCanEdit();
  const name = useName();

  const owner = ownerOf(date, overrides);
  const scheduled = scheduledOwner(date);
  const ov = overrides[date];
  const changed = isChanged(date, overrides);
  const prevOwner = ownerOf(addDays(date, -1), overrides);
  const heb = hebrewDate(date);
  const holidays = holidaysOn(date, prefs.holidays);
  const shared = useMemo(() => eventsByDay(events, date, date).get(date) ?? [], [events, date]);
  const device = useDeviceEvents(date, date).get(date) ?? [];
  const rel = relativeDayLabel(date);

  const [pick, setPick] = useState<Owner>(owner);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setPick(owner), [owner]);

  const save = async (target: Owner | null) => {
    setBusy(true);
    try {
      const to = target ?? scheduled;
      await api.applyCustody([{ date, owner: target === scheduled ? null : target, from: owner, to }], note.trim());
      haptic.success();
      toast(target === null ? 'הוחזר ללוח הקבוע' : `${formatMedium(date)} — אצל ${name(to)}`, 'success');
      setNote('');
      await refresh(true);
    } catch (e: any) {
      haptic.error();
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      onClose={close}
      accent={owner}
      title={
        <>
          {rel && <span className={`rel-chip ${rel === 'היום' ? 'now' : ''}`}>{rel}</span>}
          {formatLong(date)}
        </>
      }
      subtitle={`${heb.full} ${hebrewYear(date)}`}
    >
      <div className={`custody-card o-${owner}`}>
        <div className="cc-avatar">{name(owner).slice(0, 1)}</div>
        <div className="cc-text">
          <div className="cc-label">הילדים אצל</div>
          <div className="cc-name">{name(owner)}</div>
          <div className="cc-meta">
            {changed ? (
              <>
                <IconEdit size={12} /> שונה מהלוח הקבוע{ov?.changed_by ? ` · ${ov.changed_by}` : ''}
                {ov?.updated_at ? ` · ${timeAgo(ov.updated_at)}` : ''}
              </>
            ) : (
              'לפי הלוח הקבוע'
            )}
          </div>
          {ov?.note && changed && <div className="cc-note">״{ov.note}״</div>}
        </div>
        {prevOwner !== owner && (
          <div className="cc-handover" title="יום מעבר">
            <span>יום מעבר</span>
            <small>
              מ{name(prevOwner)} ל{name(owner)}
            </small>
          </div>
        )}
      </div>

      {canEdit && (
        <div className="edit-box">
          <div className="edit-row">
            <Segmented
              value={pick}
              onChange={(v) => setPick(v)}
              options={OWNERS.map((o) => ({ value: o, label: name(o), tone: `o-${o}` }))}
              className="seg-owners"
            />
          </div>
          {(pick !== owner || changed) && (
            <>
              <input className="input" placeholder="הערה (לא חובה) — למשל: חופשה, החלפה…" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="edit-actions">
                {pick !== owner && (
                  <button className={`btn solid o-${pick}`} disabled={busy} onClick={() => save(pick)}>
                    שמור — אצל {name(pick)}
                  </button>
                )}
                {changed && (
                  <button className="btn ghost" disabled={busy} onClick={() => save(null)}>
                    <IconUndo size={16} /> החזר ללוח הקבוע ({name(scheduled)})
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {holidays.length > 0 && (
        <section className="ds-section">
          {holidays.map((h) => (
            <div key={h.title} className={`hol-row k-${h.kind}`}>
              <span className="hol-icon">{h.dayOff ? '🕎' : '✨'}</span>
              <span className="hol-title">{h.title}</span>
              {h.dayOff && <span className="pill gold">חג</span>}
            </div>
          ))}
        </section>
      )}

      {canEdit && (
        <section className="ds-section">
          <div className="ds-head">
            <h3>אירועים</h3>
            <button className="link-btn" onClick={() => openSheet({ kind: 'event', draft: { start_date: date, end_date: date, category: 'other' } })}>
              <IconPlus size={16} /> הוסף
            </button>
          </div>
          {shared.length === 0 ? (
            <div className="empty-line">אין אירועים ביום הזה</div>
          ) : (
            shared.map((e) => <SharedEventRow key={e.id} ev={e} onEdit={() => openSheet({ kind: 'event', draft: e })} />)
          )}
        </section>
      )}

      {canEdit && prefs.deviceCalendars.enabled && (
        <section className="ds-section">
          <div className="ds-head">
            <h3>מהיומנים בטלפון</h3>
          </div>
          {device.length === 0 ? (
            <div className="empty-line">אין אירועים ביומנים שנבחרו</div>
          ) : (
            device.map((e, i) => (
              <button key={`${e.id}-${i}`} className="dev-row" onClick={() => DeviceCalendar.openEvent({ id: e.id, begin: e.begin, end: e.end }).catch(() => {})}>
                <i className="dev-dot" style={{ background: e.calendarColor }} />
                <span className="dev-time">{e.allDay ? 'כל היום' : `${clockLabel(e.begin)}–${clockLabel(e.end)}`}</span>
                <span className="dev-title">{e.title || '(ללא כותרת)'}</span>
                <span className="dev-cal">{e.calendarName}</span>
                <IconExternal size={14} />
              </button>
            ))
          )}
        </section>
      )}
    </Sheet>
  );
}

export function SharedEventRow({ ev, onEdit }: { ev: SharedEvent; onEdit?: () => void }) {
  const meta = categoryMeta(ev.category);
  const multi = ev.start_date !== ev.end_date;
  return (
    <div className="ev-row" style={{ '--c': meta.color } as React.CSSProperties} onClick={onEdit} role={onEdit ? 'button' : undefined}>
      <span className="ev-emoji">{meta.emoji}</span>
      <div className="ev-body">
        <div className="ev-title">{ev.title}</div>
        <div className="ev-meta">
          <span>
            <IconClock size={12} /> {eventTimeLabel(ev)}
            {multi && ` · ${formatMedium(ev.start_date)} – ${formatMedium(ev.end_date)}`}
          </span>
          {ev.location && (
            <span>
              <IconPin size={12} /> {ev.location}
            </span>
          )}
        </div>
        {ev.notes && <div className="ev-notes">{ev.notes}</div>}
      </div>
      {onEdit && <IconEdit size={16} className="ev-edit" />}
    </div>
  );
}

/* ─────────────────────────── Event editor ─────────────────────────── */

function EventSheet({ draft }: { draft: Partial<SharedEvent> & { start_date: DateKey } }) {
  const close = useStore((s) => s.closeSheet);
  const refresh = useStore((s) => s.refresh);
  const toast = useStore((s) => s.toast);
  const gsync = useStore((s) => s.prefs.googleSync);
  const isNew = !draft.id;

  const [title, setTitle] = useState(draft.title ?? '');
  const [category, setCategory] = useState<EventCategory>((draft.category as EventCategory) ?? 'other');
  const [startDate, setStartDate] = useState(draft.start_date);
  const [endDate, setEndDate] = useState(draft.end_date ?? draft.start_date);
  const [allDay, setAllDay] = useState(!draft.start_time);
  const [startTime, setStartTime] = useState(hhmm(draft.start_time) || '16:00');
  const [endTime, setEndTime] = useState(hhmm(draft.end_time) || '17:00');
  const [location, setLocation] = useState(draft.location ?? '');
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const error =
    !title.trim() ? 'צריך כותרת' : endDate < startDate ? 'תאריך הסיום לפני ההתחלה' : !allDay && startDate === endDate && endTime && endTime <= startTime ? 'שעת הסיום לפני ההתחלה' : null;

  const save = async () => {
    if (error) {
      haptic.error();
      toast(error, 'error');
      return;
    }
    setBusy(true);
    try {
      const saved = await api.saveEvent({
        id: draft.id,
        title: title.trim(),
        category,
        start_date: startDate,
        end_date: endDate,
        start_time: allDay ? null : startTime,
        end_time: allDay ? null : endTime || null,
        location: location.trim() || null,
        notes: notes.trim() || null,
      });
      haptic.success();
      let synced = 0;
      try {
        synced = await syncEvent(saved);
      } catch {
        toast('נשמר, אבל הסנכרון ל-Google נכשל', 'error');
      }
      toast(isNew ? (synced ? 'האירוע נוסף וסונכרן ל-Google' : 'האירוע נוסף') : synced ? 'האירוע עודכן גם ב-Google' : 'האירוע עודכן', 'success');
      await refresh(true);
      close();
    } catch (e: any) {
      haptic.error();
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft.id) return;
    if (!confirmDelete) {
      haptic.tap();
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    try {
      await api.deleteEvent(draft.id);
      try {
        await unsyncEvent(draft.id);
      } catch {
        /* Google copy can be cleaned with "sync now" */
      }
      haptic.success();
      toast('האירוע נמחק', 'success');
      await refresh(true);
      close();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      onClose={close}
      tall
      title={isNew ? 'אירוע חדש' : 'עריכת אירוע'}
      subtitle="נראה רק במצב עורך · מסונכרן ל-Google אם הסנכרון פעיל"
      footer={
        <div className="foot-actions">
          {!isNew && (
            <button className={`btn ${confirmDelete ? 'danger solid' : 'ghost danger'}`} onClick={remove} disabled={busy}>
              <IconTrash size={16} /> {confirmDelete ? 'למחוק?' : 'מחיקה'}
            </button>
          )}
          <button className="btn primary solid grow" onClick={save} disabled={busy}>
            {busy ? 'שומר…' : isNew ? 'הוספה' : 'שמירה'}
          </button>
        </div>
      }
    >
      <label className="field">
        <span>כותרת</span>
        <input className="input big" autoFocus={isNew} value={title} maxLength={120} placeholder="למשל: אסיפת הורים, חוג כדורגל…" onChange={(e) => setTitle(e.target.value)} />
      </label>

      <div className="field">
        <span>סוג</span>
        <div className="cat-grid">
          {CATEGORIES.map((c) => (
            <button key={c.id} className={`cat ${category === c.id ? 'on' : ''}`} style={{ '--c': c.color } as React.CSSProperties} onClick={() => setCategory(c.id)}>
              <span>{c.emoji}</span>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <label className="field">
          <span>מתאריך</span>
          <input
            className="input"
            type="date"
            value={startDate}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              setStartDate(v);
              if (endDate < v) setEndDate(v);
            }}
          />
        </label>
        <label className="field">
          <span>עד תאריך</span>
          <input className="input" type="date" value={endDate} min={startDate} onChange={(e) => e.target.value && setEndDate(e.target.value)} />
        </label>
      </div>

      <div className="field switch-field">
        <span>כל היום</span>
        <Toggle checked={allDay} onChange={setAllDay} label="כל היום" />
      </div>

      {!allDay && (
        <div className="field-row">
          <label className="field">
            <span>משעה</span>
            <input className="input" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </label>
          <label className="field">
            <span>עד שעה</span>
            <input className="input" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </label>
        </div>
      )}

      <label className="field">
        <span>מיקום</span>
        <input className="input" value={location} maxLength={200} placeholder="לא חובה" onChange={(e) => setLocation(e.target.value)} />
      </label>

      <label className="field">
        <span>הערות</span>
        <textarea className="input" rows={3} value={notes} maxLength={2000} placeholder="לא חובה" onChange={(e) => setNotes(e.target.value)} />
      </label>

      <div className={`sync-note ${gsync.enabled ? 'on' : ''}`}>
        {gsync.enabled ? '✓ יסונכרן אוטומטית ליומן Google שבחרת' : 'סנכרון ל-Google כבוי — אפשר להפעיל בהגדרות'}
      </div>
    </Sheet>
  );
}

/* ─────────────────────────── Bulk custody change ─────────────────────────── */

function ApplySheet({ target }: { target: Owner | 'schedule' }) {
  const selected = useStore((s) => s.selected);
  const overrides = useStore((s) => s.overrides);
  const close = useStore((s) => s.closeSheet);
  const setSelecting = useStore((s) => s.setSelecting);
  const refresh = useStore((s) => s.refresh);
  const toast = useStore((s) => s.toast);
  const name = useName();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const changes = useMemo(
    () =>
      selected
        .map((date) => {
          const from = ownerOf(date, overrides);
          const sched = scheduledOwner(date);
          const to: Owner = target === 'schedule' ? sched : target;
          const hasOverride = !!overrides[date];
          const noop = from === to && !(target === 'schedule' && hasOverride) && !(to === sched && hasOverride);
          return { date, from, to, owner: to === sched ? null : to, noop };
        })
        .filter((c) => !c.noop),
    [selected, overrides, target],
  );

  const apply = async () => {
    if (changes.length === 0) {
      close();
      setSelecting(false);
      return;
    }
    setBusy(true);
    try {
      await api.applyCustody(
        changes.map(({ date, owner, from, to }) => ({ date, owner, from, to })),
        note.trim(),
      );
      haptic.success();
      toast(`עודכנו ${changes.length} ימים`, 'success');
      await refresh(true);
      close();
      setSelecting(false);
    } catch (e: any) {
      haptic.error();
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const title = target === 'schedule' ? 'החזרה ללוח הקבוע' : `העברה ל${name(target)}`;

  return (
    <Sheet
      onClose={close}
      title={title}
      subtitle={changes.length === 0 ? 'אין מה לשנות — הימים כבר כך' : `${changes.length} ימים ישתנו`}
      accent={target === 'schedule' ? null : target}
      footer={
        <div className="foot-actions">
          <button className="btn ghost" onClick={close}>
            ביטול
          </button>
          <button className={`btn solid grow ${target === 'schedule' ? 'primary' : `o-${target}`}`} disabled={busy} onClick={apply}>
            {busy ? 'שומר…' : changes.length === 0 ? 'סגירה' : 'אישור ושמירה'}
          </button>
        </div>
      }
    >
      <div className="change-list">
        {changes.map((c) => (
          <div key={c.date} className="change-row">
            <span className="cr-date">{formatMedium(c.date)}</span>
            <span className={`cr-owner o-${c.from} faded`}>{name(c.from)}</span>
            <span className="cr-arrow">←</span>
            <span className={`cr-owner o-${c.to}`}>{name(c.to)}</span>
            {c.owner === null && <span className="pill">קבוע</span>}
          </div>
        ))}
      </div>
      <label className="field">
        <span>הערה ליומן השינויים</span>
        <input className="input" placeholder="למשל: חופשת חנוכה, החלפת סופ״ש…" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
    </Sheet>
  );
}

/* ─────────────────────────── Editor sign-in ─────────────────────────── */

function SignInSheet() {
  const close = useStore((s) => s.closeSheet);
  const setPrefs = useStore((s) => s.setPrefs);
  const setEditor = useStore((s) => s.setEditor);
  const toast = useStore((s) => s.toast);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const who = await api.signIn(email, password);
      setEditor(who.email, true);
      useStore.getState().refresh(true); // load the editor-only events
      setPrefs({ editorMode: true });
      haptic.success();
      toast(`מצב עורך פעיל — שלום ${who.actor}`, 'success');
      close();
    } catch (e: any) {
      haptic.error();
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={close} title="כניסת עורך" subtitle="רק העורך יכול לשנות ימים ולהוסיף אירועים">
      <form className="signin" onSubmit={submit}>
        <div className="signin-icon">
          <IconLock size={28} />
        </div>
        <label className="field">
          <span>אימייל</span>
          <input className="input ltr" type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>סיסמה</span>
          <input className="input ltr" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <div className="form-error">{err}</div>}
        <button className="btn primary solid block" type="submit" disabled={busy || !email || !password}>
          {busy ? 'מתחבר…' : 'התחברות והפעלת מצב עורך'}
        </button>
        <p className="fine">ההתחברות נשמרת במכשיר הזה בלבד. כיבוי מצב העורך מנתק את החשבון.</p>
      </form>
    </Sheet>
  );
}

/* ─────────────────────────── Names ─────────────────────────── */

function NamesSheet() {
  const names = useStore((s) => s.names);
  const close = useStore((s) => s.closeSheet);
  const refresh = useStore((s) => s.refresh);
  const toast = useStore((s) => s.toast);
  const [a, setA] = useState(names.araz);
  const [h, setH] = useState(names.hila);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.saveNames({ araz: a.trim(), hila: h.trim() });
      toast('השמות עודכנו לכולם', 'success');
      await refresh(true);
      close();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      onClose={close}
      title="שמות הבתים"
      subtitle="השמות מוצגים לכל מי שמשתמש באפליקציה"
      footer={
        <button className="btn primary solid block" disabled={busy || !a.trim() || !h.trim()} onClick={save}>
          שמירה
        </button>
      }
    >
      <label className="field">
        <span className="lbl-dot o-araz">בית ראשון (כחול)</span>
        <input className="input" value={a} maxLength={30} onChange={(e) => setA(e.target.value)} />
      </label>
      <label className="field">
        <span className="lbl-dot o-hila">בית שני (ורוד)</span>
        <input className="input" value={h} maxLength={30} onChange={(e) => setH(e.target.value)} />
      </label>
    </Sheet>
  );
}

