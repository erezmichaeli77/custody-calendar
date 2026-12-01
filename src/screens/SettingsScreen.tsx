import { useEffect, useMemo, useState } from 'react';
import art from '../assets/art.webp';
import { APP_VERSION, icsFeedUrl } from '../config';
import * as api from '../lib/api';
import { timeAgo } from '../lib/dates';
import { purgeCalendar, reconcileAll } from '../lib/googleSync';
import { haptic } from '../lib/native';
import { useCanEdit, useName, useStore, useVisibleEvents } from '../lib/store';
import { invalidateDeviceEvents, loadCalendars } from '../lib/useDeviceEvents';
import { DeviceCalendar, type DeviceCalendarInfo, calendarLabel, isNative, isNoiseCalendar } from '../plugins/deviceCalendar';
import { Segmented, Toggle } from '../components/Chrome';
import { IconCopy, IconEdit, IconGoogle, IconLock, IconRefresh } from '../components/Icons';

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
        <Row label="תאריך עברי בכל יום">
          <Toggle checked={prefs.showHebrewDates} onChange={(v) => setPrefs({ showHebrewDates: v })} />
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

      {canEdit && <DeviceCalendarsSection />}

      {canEdit && <GoogleSyncSection />}

      <SubscribeSection />

      <ServerSection />

      <p className="footer-note">
        {canEdit
          ? 'חלוקת הימים נשמרת בשרת ומתעדכנת בזמן אמת בכל המכשירים. האירועים שלך נראים רק במצב עורך, והיומנים מהטלפון לא נשלחים לשום מקום.'
          : 'מצב צפייה: חלוקת הימים, חגים ותאריכים עבריים — מתעדכן בזמן אמת.'}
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
          <IconLock size={14} /> מצב צפייה מציג רק את חלוקת הימים, חגים ותאריכים עבריים. עריכה, אירועים, היומנים מהטלפון וסנכרון ל-Google — רק במצב עורך, עם התחברות.
        </div>
      )}
    </Section>
  );
}

/* ─────────────────────────── Phone calendars ─────────────────────────── */

function DeviceCalendarsSection() {
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const toast = useStore((s) => s.toast);
  const [cals, setCals] = useState<DeviceCalendarInfo[] | null>(null);
  const [showSystem, setShowSystem] = useState(false);
  const enabled = prefs.deviceCalendars.enabled;

  useEffect(() => {
    if (!enabled || !calendarsSupported) return;
    (async () => {
      try {
        const perm = await DeviceCalendar.checkPermissions();
        if (perm.calendar !== 'granted') {
          setCals([]);
          return;
        }
        setCals(await loadCalendars(true));
      } catch {
        setCals([]);
      }
    })();
  }, [enabled]);

  if (!calendarsSupported) {
    return (
      <Section title="היומנים שלי">
        <div className="set-hint">הצגת היומן האישי ויומן העבודה זמינה באפליקציית האנדרואיד.</div>
      </Section>
    );
  }

  const enable = async (v: boolean) => {
    if (!v) {
      setPrefs({ deviceCalendars: { ...prefs.deviceCalendars, enabled: false } });
      return;
    }
    const perm = await DeviceCalendar.requestPermissions().catch(() => ({ calendar: 'denied' as const }));
    if (perm.calendar !== 'granted') {
      toast('לא ניתנה הרשאה ליומן — אפשר לאשר בהגדרות האנדרואיד', 'error');
      return;
    }
    const list = await loadCalendars(true);
    setCals(list);
    // First time: pre-select the visible, non-system calendars.
    const selected = prefs.deviceCalendars.selected.length ? prefs.deviceCalendars.selected : list.filter((c) => c.visible && !isNoiseCalendar(c)).map((c) => c.id);
    setPrefs({ deviceCalendars: { enabled: true, selected } });
    invalidateDeviceEvents();
  };

  const toggleCal = (id: string, v: boolean) => {
    const sel = new Set(prefs.deviceCalendars.selected);
    if (v) sel.add(id);
    else sel.delete(id);
    setPrefs({ deviceCalendars: { ...prefs.deviceCalendars, selected: [...sel] } });
    invalidateDeviceEvents();
  };

  const byAccount = useMemo(() => {
    const m = new Map<string, DeviceCalendarInfo[]>();
    for (const c of cals ?? []) {
      if (!showSystem && isNoiseCalendar(c)) continue;
      m.set(c.account, [...(m.get(c.account) ?? []), c]);
    }
    return [...m.entries()];
  }, [cals, showSystem]);

  return (
    <Section title="היומנים שלי" hint="אישי ועבודה — מהטלפון">
      <Row label="הצג אירועים מהיומנים בטלפון" hint="נשאר במכשיר בלבד">
        <Toggle checked={enabled} onChange={enable} />
      </Row>
      {enabled &&
        byAccount.map(([account, list]) => (
          <div key={account} className="cal-account">
            <div className="cal-acc-head">
              <span className="cal-acc-name">{account}</span>
              <span className="pill">{calendarLabel(list[0])}</span>
            </div>
            {list.map((c) => (
              <label key={c.id} className="cal-row">
                <i className="cal-color" style={{ background: c.color }} />
                <span className="cal-name">{c.name}</span>
                <input type="checkbox" className="check" checked={prefs.deviceCalendars.selected.includes(c.id)} onChange={(e) => toggleCal(c.id, e.target.checked)} />
              </label>
            ))}
          </div>
        ))}
      {enabled && cals && cals.length > 0 && (
        <button className="set-link subtle" onClick={() => setShowSystem(!showSystem)}>
          {showSystem ? 'הסתר יומני מערכת (חגים, ימי הולדת)' : 'הצג גם יומני מערכת'}
        </button>
      )}
      {enabled && cals && cals.length === 0 && <div className="set-hint">לא נמצאו יומנים בטלפון. ודא שחשבונות Google מסונכרנים.</div>}
    </Section>
  );
}

/* ─────────────────────────── Google sync ─────────────────────────── */

function GoogleSyncSection() {
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const events = useVisibleEvents();
  const toast = useStore((s) => s.toast);
  const [cals, setCals] = useState<DeviceCalendarInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string[] | null>(null);
  const gs = prefs.googleSync;

  useEffect(() => {
    if (!calendarsSupported || !gs.enabled) return;
    (async () => {
      try {
        if ((await DeviceCalendar.checkPermissions()).calendar !== 'granted') return;
        setCals((await loadCalendars(true)).filter((c) => c.writable && !isNoiseCalendar(c)));
      } catch {
        /* ignore */
      }
    })();
  }, [gs.enabled]);

  const byAccount = useMemo(() => {
    const m = new Map<string, DeviceCalendarInfo[]>();
    for (const c of cals) m.set(c.account, [...(m.get(c.account) ?? []), c]);
    return [...m.entries()];
  }, [cals]);

  if (!calendarsSupported) return null;

  const setGs = (patch: Partial<typeof gs>) => setPrefs({ googleSync: { ...useStore.getState().prefs.googleSync, ...patch } });

  const enable = async (v: boolean) => {
    if (!v) {
      setGs({ enabled: false });
      setResult(null);
      return;
    }
    const perm = await DeviceCalendar.requestPermissions().catch(() => ({ calendar: 'denied' as const }));
    if (perm.calendar !== 'granted') {
      toast('צריך הרשאת יומן כדי לסנכרן ל-Google', 'error');
      return;
    }
    const list = (await loadCalendars(true)).filter((c) => c.writable && !isNoiseCalendar(c));
    setCals(list);
    const kept = gs.calendarIds.filter((id) => list.some((c) => c.id === id));
    const fallback = (list.find((c) => c.primary && c.account.endsWith('@gmail.com')) ?? list.find((c) => c.primary) ?? list[0])?.id;
    setGs({ enabled: true, calendarIds: kept.length ? kept : fallback ? [fallback] : [] });
  };

  const toggleCal = async (id: string, on: boolean) => {
    const ids = new Set(useStore.getState().prefs.googleSync.calendarIds);
    if (on) ids.add(id);
    else ids.delete(id);
    setGs({ calendarIds: [...ids] });
    setResult(null);
    if (!on) {
      const n = await purgeCalendar(id).catch(() => 0);
      if (n) toast(`הוסרו ${n} פריטים של לוח ראות מהיומן הזה`, 'info');
    }
  };

  const toggleCustody = async (v: boolean) => {
    setGs({ custody: v });
    setResult(null);
    if (!v) {
      let n = 0;
      for (const id of gs.calendarIds) n += await purgeCalendar(id, 'custody').catch(() => 0);
      if (n) toast(`ימי הראות הוסרו מ-Google (${n})`, 'info');
    }
  };

  const syncNow = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await reconcileAll(events);
      const lines: string[] = [];
      if (r.calendars === 0) lines.push('לא נבחר יומן — סמן לפחות יומן אחד למעלה.');
      else {
        lines.push(r.calendars === 1 ? 'יומן אחד' : `${r.calendars} יומנים`);
        if (r.custodyOn) lines.push(r.custodyCreated + r.custodyRemoved === 0 ? 'ימי ראות: כבר מעודכנים' : `ימי ראות: ${r.custodyCreated} נוספו · ${r.custodyRemoved} הוסרו`);
        if (r.events === 0) lines.push('אירועים: עוד אין אירועים באפליקציה — כל אירוע שתוסיף יסונכרן אוטומטית');
        else if (r.created + r.updated + r.removed === 0) lines.push(`אירועים: כל ה-${r.events} כבר מעודכנים`);
        else lines.push(`אירועים: ${r.created} נוספו · ${r.updated} עודכנו · ${r.removed} הוסרו`);
      }
      setResult(lines);
      haptic.success();
      toast('הסנכרון הושלם — Google יעדכן תוך כמה דקות', 'success');
    } catch (e: any) {
      toast(`הסנכרון נכשל: ${e.message ?? e}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="סנכרון ל-Google Calendar" hint="מה שתוסיף כאן יופיע גם ביומן Google">
      <Row
        label={
          <span className="row-icon">
            <IconGoogle size={18} /> סנכרון ל-Google
          </span>
        }
      >
        <Toggle checked={gs.enabled} onChange={enable} />
      </Row>
      {gs.enabled && (
        <>
          <Row label="גם ימי הראות" hint="אירוע אחד לכל רצף ימים · פרטי · לא חוסם פגישות">
            <Toggle checked={gs.custody} onChange={toggleCustody} />
          </Row>
          <div className="set-sub">לאילו יומנים לסנכרן (אפשר כמה)</div>
          {byAccount.map(([account, list]) => (
            <div key={account} className="cal-account">
              <div className="cal-acc-head">
                <span className="cal-acc-name">{account}</span>
                <span className="pill">{calendarLabel(list[0])}</span>
              </div>
              {list.map((c) => (
                <label key={c.id} className="cal-row">
                  <i className="cal-color" style={{ background: c.color }} />
                  <span className="cal-name">{c.name}</span>
                  <input type="checkbox" className="check" checked={gs.calendarIds.includes(c.id)} onChange={(e) => toggleCal(c.id, e.target.checked)} />
                </label>
              ))}
            </div>
          ))}
          {cals.length === 0 && <div className="set-hint">לא נמצאו יומנים שאפשר לכתוב אליהם. ודא שחשבון Google מסונכרן בטלפון.</div>}
          <button className="btn ghost block" disabled={busy || gs.calendarIds.length === 0} onClick={syncNow}>
            <IconRefresh size={16} className={busy ? 'spin' : ''} /> {busy ? 'מסנכרן…' : 'סנכרן עכשיו'}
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
