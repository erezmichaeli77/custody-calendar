import { motion } from 'motion/react';
import { useMemo } from 'react';
import { ownerOf } from '../lib/custody';
import { type DateKey, MONTHS_HE, WEEKDAYS_HE, addDays, parseKey, relativeDayLabel, weekday } from '../lib/dates';
import { categoryMeta, clockLabel, eventIcon, eventTimeLabel, eventsByDay } from '../lib/events';
import { ageLabel, birthdaysByDay } from '../lib/birthdays';
import { hebrewDate, holidaysOn } from '../lib/hebrew';
import { useName, useStore, useVisibleEvents } from '../lib/store';
import { useDeviceEvents } from '../lib/useDeviceEvents';
import { DeviceCalendar } from '../plugins/deviceCalendar';
import { IconSwap } from '../components/Icons';

const DAYS = 45;

export function AgendaScreen() {
  const today = useStore((s) => s.today);
  const overrides = useStore((s) => s.overrides);
  const events = useVisibleEvents();
  const birthdays = useStore((s) => s.birthdays);
  const prefs = useStore((s) => s.prefs);
  const openSheet = useStore((s) => s.openSheet);
  const name = useName();

  const end = addDays(today, DAYS - 1);
  const shared = useMemo(() => eventsByDay(events, today, end), [events, today, end]);
  const device = useDeviceEvents(today, end);
  const bdays = useMemo(() => birthdaysByDay(birthdays, today, end), [birthdays, today, end]);

  const days = useMemo(() => {
    const out: { key: DateKey; items: React.ReactNode[] }[] = [];
    for (let i = 0; i < DAYS; i++) {
      const key = addDays(today, i);
      const owner = ownerOf(key, overrides);
      const prev = ownerOf(addDays(key, -1), overrides);
      const items: React.ReactNode[] = [];
      if (prev !== owner && i > 0) {
        items.push(
          <div key="h" className={`ag-item handover o-${owner}`}>
            <span className="ag-icon">
              <IconSwap size={16} />
            </span>
            <span className="ag-title">
              עוברים ל{name(owner)}
            </span>
          </div>,
        );
      }
      for (const o of bdays.get(key) ?? []) {
        items.push(
          <div key={`bd-${o.b.id}`} className={`ag-item bday o-${owner}`}>
            <span className="ag-icon">{o.b.icon || '🎂'}</span>
            <span className="ag-title">
              יום הולדת ל{o.b.name}
              {o.age !== null && <small> · {ageLabel(o.age)}</small>}
            </span>
          </div>,
        );
      }
      for (const h of holidaysOn(key, prefs.holidays)) {
        items.push(
          <div key={`hol-${h.title}`} className={`ag-item hol k-${h.kind}`}>
            <span className="ag-icon">{h.dayOff ? '🕎' : '✨'}</span>
            <span className="ag-title">{h.title}</span>
          </div>,
        );
      }
      for (const e of shared.get(key) ?? []) {
        const meta = categoryMeta(e.category);
        const cont = e.start_date < key;
        items.push(
          <button key={`ev-${e.id}`} className="ag-item ev" style={{ '--c': meta.color } as React.CSSProperties} onClick={() => openSheet({ kind: 'day', date: key })}>
            <span className="ag-icon">{eventIcon(e)}</span>
            <span className="ag-title">
              {e.title}
              {cont && <small> (המשך)</small>}
            </span>
            <span className="ag-time">{eventTimeLabel(e)}</span>
          </button>,
        );
      }
      for (const e of device.get(key) ?? []) {
        items.push(
          <button key={`d-${e.id}-${e.begin}`} className="ag-item dev" onClick={() => DeviceCalendar.openEvent({ id: e.id, begin: e.begin, end: e.end }).catch(() => {})}>
            <span className="ag-dot" style={{ background: e.calendarColor }} />
            <span className="ag-title">{e.title || '(ללא כותרת)'}</span>
            <span className="ag-time">{e.allDay ? 'כל היום' : clockLabel(e.begin)}</span>
          </button>,
        );
      }
      if (i === 0 || items.length > 0) out.push({ key, items });
    }
    return out;
  }, [today, overrides, shared, device, bdays, prefs.holidays, name, openSheet]);

  return (
    <div className="screen agenda-screen">
      <header className="page-head">
        <h1>מה קורה בקרוב</h1>
        <p>{DAYS} הימים הבאים — מעברים, חגים, אירועים וימי הולדת</p>
      </header>
      <div className="agenda">
        {days.map(({ key, items }, idx) => {
          const owner = ownerOf(key, overrides);
          const rel = relativeDayLabel(key, today);
          const { d, m } = parseKey(key);
          return (
            <motion.section
              key={key}
              className="ag-day"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.025, 0.3) }}
            >
              <button className={`ag-date o-${owner}`} onClick={() => openSheet({ kind: 'day', date: key })}>
                <span className="ag-dnum">{d}</span>
                <span className="ag-dmon">{MONTHS_HE[m].slice(0, 3)}</span>
              </button>
              <div className="ag-content">
                <div className="ag-head">
                  <span className="ag-wd">{rel ?? `יום ${WEEKDAYS_HE[weekday(key)]}`}</span>
                  <span className="ag-heb">{hebrewDate(key).full}</span>
                  <span className={`ag-owner o-${owner}`}>{name(owner)}</span>
                </div>
                {items.length === 0 ? <div className="ag-empty">אין אירועים מיוחדים</div> : items}
              </div>
            </motion.section>
          );
        })}
      </div>
    </div>
  );
}
