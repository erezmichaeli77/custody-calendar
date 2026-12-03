import { useEffect, useMemo, useState } from 'react';
import art from '../assets/art.webp';
import { APP_VERSION, icsFeedUrl } from '../config';
import * as api from '../lib/api';
import { MONTHS_HE, diffDays, timeAgo } from '../lib/dates';
import { ageLabel, birthdayDate } from '../lib/birthdays';
import { purgeCalendar, reconcileAll } from '../lib/googleSync';
import { haptic } from '../lib/native';
import { useCanEdit, useName, useStore, useVisibleEvents } from '../lib/store';
import { invalidateDeviceEvents, loadCalendars } from '../lib/useDeviceEvents';
import { DeviceCalendar, type DeviceCalendarInfo, calendarLabel, isNative, isNoiseCalendar } from '../plugins/deviceCalendar';
import { Segmented, Toggle } from '../components/Chrome';
import { IconCopy, IconEdit, IconGoogle, IconLock, IconPlus, IconRefresh } from '../components/Icons';

const calendarsSupported = isNative || import.meta.env.DEV;

export function SettingsScreen() {
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const canEdit = useCanEdit();

  return (
    <div className="screen settings-screen">
      <header className="about-card">
        <img src={art} alt="" className="about-art" />
        <div>
          <h1>לוח ראות</h1>
          <p>
            גרסה {APP_VERSION} · {canEdit ? 'מצב עורך' : 'מצב צפייה'}
          </p>
        </div>
      </header>

      <EditorSection />

      <BirthdaysSection />

      <Section title="תצוגה">
        <Row label="ערכת צבעים">
          <Segmented
            value={prefs.theme}
            onChange={(v) => setPrefs({ theme: v })}
            options={[
              { value: 'system', label: 'אוטומטי' },
              { value: 'light', label: 'בהיר' },
              { value: 'dark', label: 'כהה' },
            ]}
          />
        </Row>
        <Row label="איך לקרוא לבתים" hint="רק במכשיר הזה">
          <Segmented
            value={prefs.nameStyle}
            onChange={(v) => setPrefs({ nameStyle: v })}
            options={[
              { value: 'names', label: 'שמות' },
              { value: 'parents', label: 'אבא / אמא' },
            ]}
          />
        </Row>
        <Row label="דף בית בפתיחה" hint="הסרטון והמצב של היום, לפני הלוח">
          <Toggle checked={prefs.homePage} onChange={(v) => setPrefs({ homePage: v })} />
        </Row>
        <Row label="רטט במגע">
          <Toggle checked={prefs.haptics} onChange={(v) => setPrefs({ haptics: v })} />
        </Row>
      </Section>

      <Section title="חגים ומועדים בישראל" hint="מחושב במכשיר, עובד גם בלי אינטרנט">
        <Row label="חגים, ערבי חג וחול המועד">
          <Toggle checked={prefs.holidays.holidays} onChange={(v) => setPrefs({ holidays: { ...prefs.holidays, holidays: v } })} />
        </Row>
        <Row label="ימי זיכרון ויום העצמאות">
          <Toggle checked={prefs.holidays.modern} onChange={(v) => setPrefs({ holidays: { ...prefs.holidays, modern: v } })} />
        </Row>
        <Row label="ראשי חודשים">
          <Toggle checked={prefs.holidays.roshChodesh} onChange={(v) => setPrefs({ holidays: { ...prefs.holidays, roshChodesh: v } })} />
        </Row>
        <Row label="צומות">
          <Toggle checked={prefs.holidays.fasts} onChange={(v) => setPrefs({ holidays: { ...prefs.holidays, fasts: v } })} />
        </Row>
      </Section>

      {canEdit && <CalendarsSection />}

      <SubscribeSection />

      <ServerSection />

      <p className="footer-note">
        {canEdit
          ? 'חלוקת הימים, האירועים וימי ההולדת נשמרים בשרת ומתעדכנים בזמן אמת אצל כולם. היומנים מהטלפון (אישי ועבודה) נשארים רק אצלך ולא נשלחים לשום מקום.'
          : 'מצב צפייה: חלוקת הימים, חגים, אירועים וימי הולדת — מתעדכן בזמן אמת.'}
      </p>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="set-section">
      <div className="set-title">
        <h2>{title}</h2>
        {hint && <span>{hint}</span>}
      </div>
      <div className="set-card">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: React.ReactNode; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  );
}

/* ─────────────────────────── Editor ─────────────────────────── */

function EditorSection() {
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const isEditor = useStore((s) => s.isEditor);
  const editorEmail = useStore((s) => s.editorEmail);
  const setEditor = useStore((s) => s.setEditor);
  const openSheet = useStore((s) => s.openSheet);
  const setTab = useStore((s) => s.setTab);
  const toast = useStore((s) => s.toast);
  const serverV2 = useStore((s) => s.serverV2);
  const on = prefs.editorMode && isEditor;

  const toggle = async (v: boolean) => {
    if (v) {
      if (!serverV2) {
        toast('צריך קודם להריץ את קובץ ה-SQL בשרת', 'error');
        return;
      }
      openSheet({ kind: 'signin' });
    } else {
      await api.signOut();
      useStore.setState({ events: [] });
      setEditor(null, false);
      setPrefs({ editorMode: false, googleSync: { ...prefs.googleSync, enabled: false } });
      toast('מצב עורך כבוי — המכשיר במצב צפייה', 'info');
      useStore.getState().refresh(true);
    }
  };

  return (
    <Section title="עריכה">
      <Row label={<b>מצב עורך</b>} hint={on ? `מחובר כ-${editorEmail ?? ''}` : 'כבוי — אפשר רק לצפות'}>
        <Toggle checked={on} onChange={toggle} label="מצב עורך" />
      </Row>
      {on ? (
        <>
          <button className="set-link" onClick={() => openSheet({ kind: 'names' })}>
            <IconEdit size={16} /> שינוי שמות הבתים
          </button>
          <button className="set-link" onClick={() => setTab('log')}>
            <IconRefresh size={16} /> יומן שינויים
          </button>
        </>
      ) : (
        <div className="set-hint">
          <IconLock size={14} /> מצב צפייה מציג את חלוקת הימים, החגים, האירועים וימי ההולדת. עריכה, היומנים מהטלפון וסנכרון ל-Google — רק במצב עורך, עם התחברות.
        </div>
      )}
    </Section>
  );
}

/* ─────────────────────────── Birthdays ─────────────────────────── */

function BirthdaysSection() {
  const birthdays = useStore((s) => s.birthdays);
  const today = useStore((s) => s.today);
  const openSheet = useStore((s) => s.openSheet);
  const canEdit = useCanEdit();

  // Sorted by the next time each birthday comes around
  const list = useMemo(() => {
    const y = Number(today.slice(0, 4));
    return birthdays
      .map((b) => {
        let date = birthdayDate(b, y);
        if (date < today) date = birthdayDate(b, y + 1);
        const age = b.year ? Number(date.slice(0, 4)) - b.year : null;
        return { b, date, age, inDays: diffDays(today, date) };
      })
      .sort((a, z) => a.inDays - z.inDays);
  }, [birthdays, today]);

  if (!canEdit && list.length === 0) return null;

  return (
    <Section title="ימי הולדת" hint="חוזרים כל שנה · כולם רואים בלוח">
      {list.length === 0 && <div className="set-hint">עוד אין ימי הולדת. הוסף ויופיעו בלוח לכולם, בגוון של מי שהילדים אצלו באותו יום.</div>}
      {list.map(({ b, age, inDays }) => (
        <button key={b.id} className="bd-row" onClick={canEdit ? () => openSheet({ kind: 'birthday', draft: b }) : undefined} disabled={!canEdit}>
          <span className="bd-icon">{b.icon}</span>
          <span className="bd-main">
            <b>{b.name}</b>
            <small>
              {b.day} ב{MONTHS_HE[b.month - 1]}
              {age !== null ? ` · ${ageLabel(age)}` : ''}
            </small>
          </span>
          <span className={`bd-when ${inDays <= 7 ? 'soon' : ''}`}>{inDays === 0 ? 'היום! 🎉' : inDays === 1 ? 'מחר' : `בעוד ${inDays} ימים`}</span>
        </button>
      ))}
      {canEdit && (
        <button className="set-link" onClick={() => openSheet({ kind: 'birthday', draft: {} })}>
          <IconPlus size={16} /> הוספת יום הולדת
        </button>
      )}
    </Section>
  );
}

/* ─────────────────────────── Calendars (show + sync) ─────────────────────────── */

/**
 * One list of the phone's calendars with two independent columns:
 *   בלוח     – show that calendar's events on the app's month (read, stays on the phone)
 *   ל-Google – copy the custody days + app events into it (write)
 */
function CalendarsSection() {
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const events = useVisibleEvents();
  const toast = useStore((s) => s.toast);
  const [perm, setPerm] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [cals, setCals] = useState<DeviceCalendarInfo[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [showSystem, setShowSystem] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string[] | null>(null);
  const show = prefs.deviceCalendars.selected;
  const gs = prefs.googleSync;

  const load = async () => {
    const list = await loadCalendars(true);
    setCals(list);
    // How many events each calendar has in the next 30 days — proves reading works.
    try {
      const now = Date.now();
      const { events: evs } = await DeviceCalendar.listEvents({ start: now, end: now + 30 * 86_400_000, calendarIds: list.map((c) => c.id) });
      const c: Record<string, number> = {};
      for (const e of evs) if (!e.description?.includes('[cc')) c[e.calendarId] = (c[e.calendarId] ?? 0) + 1;
      setCounts(c);
    } catch {
      setCounts({});
    }
  };

  useEffect(() => {
    if (!calendarsSupported) return;
    (async () => {
      try {
        const p = await DeviceCalendar.checkPermissions();
        if (p.calendar === 'granted') {
          setPerm('granted');
          await load();
        } else setPerm(p.calendar === 'denied' ? 'denied' : 'unknown');
      } catch {
        setPerm('unknown');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byAccount = useMemo(() => {
    const m = new Map<string, DeviceCalendarInfo[]>();
    for (const c of cals) {
      if (!showSystem && isNoiseCalendar(c)) continue;
      m.set(c.account, [...(m.get(c.account) ?? []), c]);
    }
    return [...m.entries()];
  }, [cals, showSystem]);

  if (!calendarsSupported) {
    return (
      <Section title="היומנים שלי">
        <div className="set-hint">הצגת היומן האישי ויומן העבודה וסנכרון ל-Google זמינים באפליקציית האנדרואיד.</div>
      </Section>
    );
  }

  const connect = async () => {
    const p = await DeviceCalendar.requestPermissions().catch(() => ({ calendar: 'denied' as const }));
    if (p.calendar !== 'granted') {
      setPerm('denied');
      toast('לא ניתנה הרשאה ליומן — אפשר לאשר בהגדרות האנדרואיד › אפליקציות › לוח ראות › הרשאות', 'error');
      return;
    }
    setPerm('granted');
    await load();
  };

  const setShow = (id: string, on: boolean) => {
    const sel = new Set(useStore.getState().prefs.deviceCalendars.selected);
    if (on) sel.add(id);
    else sel.delete(id);
    setPrefs({ deviceCalendars: { enabled: sel.size > 0, selected: [...sel] } });
    invalidateDeviceEvents();
  };

  const setSync = async (id: string, on: boolean) => {
    const cur = useStore.getState().prefs.googleSync;
    const ids = new Set(cur.calendarIds);
    if (on) ids.add(id);
    else ids.delete(id);
    setPrefs({ googleSync: { ...cur, enabled: ids.size > 0, calendarIds: [...ids] } });
    setResult(null);
    if (!on) {
      const n = await purgeCalendar(id).catch(() => 0);
      if (n) toast(`הוסרו ${n} פריטים של לוח ראות מהיומן הזה`, 'info');
    }
  };

  const toggleCustody = async (v: boolean) => {
    const cur = useStore.getState().prefs.googleSync;
    setPrefs({ googleSync: { ...cur, custody: v } });
    setResult(null);
    if (!v) {
      let n = 0;
      for (const id of cur.calendarIds) n += await purgeCalendar(id, 'custody').catch(() => 0);
      if (n) toast(`ימי הראות הוסרו מ-Google (${n})`, 'info');
    }
  };

  const syncNow = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await reconcileAll(events);
      const lines: string[] = [];
      if (r.calendars === 0) lines.push('לא סומן אף יומן בעמודת "ל-Google".');
      else {
        lines.push('הסנכרון הושלם');
        if (r.custodyOn) lines.push(r.custodyCreated + r.custodyRemoved === 0 ? 'ימי ראות: כבר מעודכנים' : `ימי ראות: ${r.custodyCreated} נוספו · ${r.custodyRemoved} הוסרו`);
        if (r.events === 0) lines.push('אירועים: עוד אין אירועים באפליקציה');
        else if (r.created + r.updated + r.removed === 0) lines.push(`אירועים: כל ה-${r.events} כבר מעודכנים`);
        else lines.push(`אירועים: ${r.created} נוספו · ${r.updated} עודכנו · ${r.removed} הוסרו`);
        // Verify on the phone itself: count what is now inside each target calendar.
        for (const id of useStore.getState().prefs.googleSync.calendarIds) {
          const cal = cals.find((c) => c.id === id);
          const custody = (await DeviceCalendar.findEvents({ calendarId: id, marker: '[cc-custody:' })).events.length;
          const evs = (await DeviceCalendar.findEvents({ calendarId: id, marker: '[cc:' })).events.length;
          lines.push(`ביומן ${cal?.name ?? id}: ${custody} ימי ראות, ${evs} אירועים`);
        }
        lines.push('Google מעדכן את היומן תוך כמה דקות. אם לא מופיע — ודא שסנכרון היומן פעיל בהגדרות › חשבונות.');
      }
      setResult(lines);
      haptic.success();
    } catch (e: any) {
      toast(`הסנכרון נכשל: ${e.message ?? e}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="היומנים שלי ו-Google" hint="אישי ועבודה — מהטלפון">
      {perm !== 'granted' ? (
        <>
          <div className="set-hint">כדי להציג את היומן האישי ויומן העבודה בלוח, ולהעתיק את ימי הראות ל-Google, צריך לאשר גישה ליומנים בטלפון.</div>
          <button className="btn primary solid block" onClick={connect}>
            חיבור היומנים בטלפון
          </button>
        </>
      ) : (
        <>
          <div className="cal-legend">
            <span>
              <b>בלוח</b> — מציג באפליקציה את האירועים של היומן
            </span>
            <span>
              <b>ל-Google</b> — מעתיק לתוכו את ימי הראות והאירועים מהאפליקציה
            </span>
          </div>
          <div className="cal-cols">
            <span />
            <span>בלוח</span>
            <span>ל-Google</span>
          </div>
          {byAccount.map(([account, list]) => (
            <div key={account} className="cal-account">
              <div className="cal-acc-head">
                <span className="cal-acc-name">{account}</span>
                <span className="pill">{calendarLabel(list[0])}</span>
              </div>
              {list.map((c) => (
                <div key={c.id} className="cal-row two">
                  <i className="cal-color" style={{ background: c.color }} />
                  <span className="cal-name">
                    {c.name}
                    <small>{counts[c.id] ? `${counts[c.id]} אירועים ב-30 הימים הקרובים` : 'אין אירועים ב-30 הימים הקרובים'}</small>
                  </span>
                  <input type="checkbox" className="check" aria-label={`הצג את ${c.name} בלוח`} checked={show.includes(c.id)} onChange={(e) => setShow(c.id, e.target.checked)} />
                  {c.writable ? (
                    <input type="checkbox" className="check sync" aria-label={`סנכרן אל ${c.name}`} checked={gs.calendarIds.includes(c.id)} onChange={(e) => setSync(c.id, e.target.checked)} />
                  ) : (
                    <span className="cal-ro">—</span>
                  )}
                </div>
              ))}
            </div>
          ))}
          {cals.length === 0 && <div className="set-hint">לא נמצאו יומנים בטלפון. ודא שחשבונות Google מסונכרנים בהגדרות › חשבונות.</div>}
          {cals.length > 0 && (
            <button className="set-link subtle" onClick={() => setShowSystem(!showSystem)}>
              {showSystem ? 'הסתר יומני מערכת (חגים, ימי הולדת)' : 'הצג גם יומני מערכת'}
            </button>
          )}
          {gs.calendarIds.length > 0 && (
            <>
              <Row label="להעתיק גם את ימי הראות" hint="אירוע אחד לכל רצף ימים · פרטי · לא חוסם פגישות">
                <Toggle checked={gs.custody} onChange={toggleCustody} />
              </Row>
              <button className="btn ghost block" disabled={busy} onClick={syncNow}>
                <IconGoogle size={18} /> {busy ? 'מסנכרן…' : 'סנכרן ל-Google עכשיו'}
                {busy && <IconRefresh size={16} className="spin" />}
              </button>
              {result && (
                <div className="sync-result">
                  {result.map((l) => (
                    <div key={l}>{l}</div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </Section>
  );
}

/* ─────────────────────────── Calendar feed ─────────────────────────── */

function SubscribeSection() {
  const toast = useStore((s) => s.toast);
  const name = useName();
  const copy = async (owner: 'araz' | 'hila') => {
    const url = icsFeedUrl(owner);
    try {
      await navigator.clipboard.writeText(url);
      haptic.success();
      toast('הקישור הועתק — הדבק ב-Google Calendar › הוספת יומן › מכתובת URL', 'success');
    } catch {
      toast(url, 'info');
    }
  };
  return (
    <Section title="ימי ראות ביומן Google" hint="מנוי שמתעדכן לבד — לכל מי שרוצה">
      <div className="ics-row">
        <button className="btn ghost o-araz-ink" onClick={() => copy('araz')}>
          <IconCopy size={16} /> הקישור של {name('araz')}
        </button>
        <button className="btn ghost o-hila-ink" onClick={() => copy('hila')}>
          <IconCopy size={16} /> הקישור של {name('hila')}
        </button>
      </div>
    </Section>
  );
}

/* ─────────────────────────── Server ─────────────────────────── */

function ServerSection() {
  const status = useStore((s) => s.status);
  const statusText = useStore((s) => s.statusText);
  const lastSync = useStore((s) => s.lastSync);
  const live = useStore((s) => s.live);
  const serverV2 = useStore((s) => s.serverV2);
  const refresh = useStore((s) => s.refresh);
  const [, force] = useState(0);

  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <Section title="שרת וסנכרון">
      <Row label="מצב" hint={lastSync ? `עודכן ${timeAgo(new Date(lastSync).toISOString())}` : undefined}>
        <span className={`status-dot s-${status}`} />
        <span className="status-text">{status === 'ok' ? (live ? 'מחובר · זמן אמת' : 'מחובר') : statusText}</span>
      </Row>
      {!serverV2 && <div className="notice warn">השרת בגרסה הישנה: הצפייה עובדת, אבל עריכה, אירועים ויומן שינויים יופעלו רק אחרי הרצת קובץ ה-SQL (supabase/migrations).</div>}
      <button className="btn ghost block" onClick={() => refresh()}>
        <IconRefresh size={16} className={status === 'loading' ? 'spin' : ''} /> רענון עכשיו
      </button>
    </Section>
  );
}
