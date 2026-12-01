import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { memo, useMemo, useRef, useState } from 'react';
import type { SharedEvent } from '../lib/api';
import { type Owner, type OverrideMap, countOwners, isChanged, nextHandover, ownerOf, streak } from '../lib/custody';
import {
  type DateKey,
  type MonthRef,
  MONTHS_HE,
  WEEKDAYS_SHORT_HE,
  addDays,
  formatMedium,
  monthGrid,
  monthOf,
  parseKey,
  sameMonth,
  shiftMonth,
  weekday,
} from '../lib/dates';
import { categoryMeta, eventsByDay } from '../lib/events';
import { type Holiday, hebrewDate, hebrewMonthSpan, holidaysOn } from '../lib/hebrew';
import { haptic } from '../lib/native';
import { useCanEdit, useName, useStore, useVisibleEvents } from '../lib/store';
import { type DayDeviceEvent, useDeviceEvents } from '../lib/useDeviceEvents';
import { IconChevronLeft, IconChevronRight, IconCloudOff, IconEdit, IconPlus, IconSelect, IconShare, IconX } from '../components/Icons';

export function MonthScreen() {
  const month = useStore((s) => s.month);
  const setMonth = useStore((s) => s.setMonth);
  const today = useStore((s) => s.today);
  const overrides = useStore((s) => s.overrides);
  const events = useVisibleEvents();
  const prefs = useStore((s) => s.prefs);
  const selecting = useStore((s) => s.selecting);
  const selected = useStore((s) => s.selected);
  const openSheet = useStore((s) => s.openSheet);
  const setSelecting = useStore((s) => s.setSelecting);
  const toggleSelected = useStore((s) => s.toggleSelected);
  const canEdit = useCanEdit();
  const [dir, setDir] = useState(0);

  const cells = useMemo(() => monthGrid(month), [month]);
  const from = cells[0].key;
  const to = cells[cells.length - 1].key;
  const shared = useMemo(() => eventsByDay(events, from, to), [events, from, to]);
  const device = useDeviceEvents(from, to);

  const go = (delta: number) => {
    haptic.tap();
    setDir(delta);
    setMonth(shiftMonth(month, delta));
  };
  const goToday = () => {
    const t = monthOf(today);
    setDir(t.y * 12 + t.m > month.y * 12 + month.m ? 1 : -1);
    setMonth(t);
  };

  // RTL: dragging to the right reveals the next month (it sits to the left).
  const dragging = useRef(false);
  const onDragEnd = (_: unknown, info: PanInfo) => {
    window.setTimeout(() => (dragging.current = false), 80);
    if (info.offset.x > 70 || info.velocity.x > 500) go(1);
    else if (info.offset.x < -70 || info.velocity.x < -500) go(-1);
  };

  const onDay = (key: DateKey) => {
    if (dragging.current) return;
    if (selecting) {
      haptic.select();
      toggleSelected(key);
      return;
    }
    haptic.tap();
    openSheet({ kind: 'day', date: key });
  };

  const onLongDay = (key: DateKey) => {
    if (!canEdit || dragging.current) return;
    haptic.success();
    if (!selecting) setSelecting(true);
    toggleSelected(key);
  };

  const selSet = useMemo(() => new Set(selected), [selected]);
  const inMonthKeys = cells.filter((c) => c.inMonth).map((c) => c.key);
  const counts = countOwners(inMonthKeys, overrides);
  const changedCount = inMonthKeys.filter((k) => isChanged(k, overrides)).length;

  return (
    <div className="screen month-screen">
      <MonthHeader month={month} onPrev={() => go(-1)} onNext={() => go(1)} onToday={goToday} isCurrent={sameMonth(month, monthOf(today))} />

      <TodayHero />

      <MonthBalance counts={counts} changed={changedCount} />

      <section className="cal-card" aria-label={`${MONTHS_HE[month.m]} ${month.y}`}>
        <div className="wk-row">
          {WEEKDAYS_SHORT_HE.map((d, i) => (
            <div key={d} className={`wk ${i >= 5 ? 'wk-end' : ''}`}>
              {d}
            </div>
          ))}
        </div>
        <div className="cal-viewport">
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div
              key={`${month.y}-${month.m}`}
              className="cal-grid"
              custom={dir}
              variants={{
                enter: (d: number) => ({ x: d > 0 ? '-40%' : d < 0 ? '40%' : 0, opacity: 0 }),
                center: { x: 0, opacity: 1 },
                exit: (d: number) => ({ x: d > 0 ? '40%' : d < 0 ? '-40%' : 0, opacity: 0 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ x: { type: 'spring', damping: 32, stiffness: 320 }, opacity: { duration: 0.18 } }}
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.25}
              onDragStart={() => (dragging.current = true)}
              onDragEnd={onDragEnd}
            >
              {cells.map((c) => (
                <DayCell
                  key={c.key}
                  date={c.key}
                  inMonth={c.inMonth}
                  isToday={c.key === today}
                  isPast={c.key < today}
                  overrides={overrides}
                  shared={shared.get(c.key)}
                  device={device.get(c.key)}
                  holidays={holidaysOn(c.key, prefs.holidays)}
                  showHeb={prefs.showHebrewDates}
                  selected={selSet.has(c.key)}
                  selecting={selecting}
                  onTap={onDay}
                  onLong={onLongDay}
                />
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      <Legend />

      {canEdit && !selecting && (
        <div className="fab-row">
          <button
            className="fab"
            aria-label="אירוע חדש"
            onClick={() => {
              haptic.tap();
              const start = sameMonth(month, monthOf(today)) ? today : cells.find((c) => c.inMonth)!.key;
              openSheet({ kind: 'event', draft: { start_date: start, end_date: start, category: 'other' } });
            }}
          >
            <IconPlus size={24} />
          </button>
        </div>
      )}

      <AnimatePresence>{selecting && <SelectionBar />}</AnimatePresence>
    </div>
  );
}

function MonthHeader({ month, onPrev, onNext, onToday, isCurrent }: { month: MonthRef; onPrev: () => void; onNext: () => void; onToday: () => void; isCurrent: boolean }) {
  const status = useStore((s) => s.status);
  const setTab = useStore((s) => s.setTab);
  const openSheet = useStore((s) => s.openSheet);
  return (
    <header className="mhead">
      <button className="mhead-title" onClick={() => setTab('year')} aria-label="תצוגת שנה">
        <span className="mh-line">
          <span className="mh-month">{MONTHS_HE[month.m]}</span>
          <span className="mh-year">{month.y}</span>
        </span>
        <span className="mh-heb">{hebrewMonthSpan(month)}</span>
      </button>
      <div className="mhead-end">
        {status === 'offline' && (
          <span className="pill warn" title="לא מחובר">
            <IconCloudOff size={14} />
          </span>
        )}
        <AnimatePresence>
          {!isCurrent && (
            <motion.button className="pill today-pill" onClick={onToday} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
              היום
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      <button className="icon-btn" onClick={() => openSheet({ kind: 'share', month })} aria-label="שיתוף החודש כתמונה">
        <IconShare size={20} />
      </button>
      <button className="icon-btn" onClick={onPrev} aria-label="החודש הקודם">
        <IconChevronRight />
      </button>
      <button className="icon-btn" onClick={onNext} aria-label="החודש הבא">
        <IconChevronLeft />
      </button>
    </header>
  );
}

export function TodayHero() {
  const today = useStore((s) => s.today);
  const overrides = useStore((s) => s.overrides);
  const events = useVisibleEvents();
  const holidayPrefs = useStore((s) => s.prefs.holidays);
  const openSheet = useStore((s) => s.openSheet);
  const name = useName();

  const owner = ownerOf(today, overrides);
  const st = streak(today, overrides);
  const next = nextHandover(today, overrides);
  const heb = hebrewDate(today);
  const hol = holidaysOn(today, holidayPrefs)[0];
  const todays = eventsByDay(events, today, today).get(today) ?? [];
  const { d, m } = parseKey(today);

  const progress = st.length > 0 ? (st.index + 1) / st.length : 1;
  const R = 30;
  const C = 2 * Math.PI * R;

  let countText = '';
  let countSub = '';
  if (next) {
    if (next.inDays === 1) {
      countText = 'מחר';
      countSub = `אצל ${name(next.to)}`;
    } else if (next.inDays === 2) {
      countText = 'מחרתיים';
      countSub = `אצל ${name(next.to)}`;
    } else {
      countText = String(next.inDays);
      countSub = `ימים עד ${name(next.to)}`;
    }
  }

  return (
    <motion.button
      className={`hero o-${owner}`}
      onClick={() => openSheet({ kind: 'day', date: today })}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      layout
    >
      <span className="hero-glow" />
      <div className="hero-main">
        <div className="hero-label">היום אצל</div>
        <div className="hero-name">{name(owner)}</div>
        <div className="hero-date">
          {WEEKDAYS_SHORT_HE[weekday(today)]} {d} ב{MONTHS_HE[m]} · {heb.full}
        </div>
        {(hol || todays.length > 0) && (
          <div className="hero-chips">
            {hol && <span className="hero-chip">✨ {hol.short}</span>}
            {todays.slice(0, 2).map((e) => (
              <span key={e.id} className="hero-chip">
                {categoryMeta(e.category).emoji} {e.title}
              </span>
            ))}
          </div>
        )}
      </div>
      {next && (
        <div className="hero-side">
          <svg className="hero-ring" width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
            <circle cx="38" cy="38" r={R} className="ring-track" />
            <motion.circle
              cx="38"
              cy="38"
              r={R}
              className="ring-fill"
              strokeDasharray={C}
              initial={{ strokeDashoffset: C }}
              animate={{ strokeDashoffset: C * (1 - progress) }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              transform="rotate(-90 38 38)"
            />
          </svg>
          <div className="hero-count">
            <span className={`hero-count-num ${countText.length > 2 ? 'word' : ''}`}>{countText}</span>
          </div>
          <div className="hero-count-sub">{countSub}</div>
          <div className="hero-count-date">{formatMedium(next.date)}</div>
        </div>
      )}
    </motion.button>
  );
}

function MonthBalance({ counts, changed }: { counts: Record<Owner, number>; changed: number }) {
  const name = useName();
  const total = counts.araz + counts.hila || 1;
  return (
    <section className="balance">
      <div className="balance-labels">
        <span className="bl o-araz">
          <i />
          {name('araz')} <b>{counts.araz}</b>
        </span>
        {changed > 0 && (
          <span className="bl-changed">
            <IconEdit size={12} /> {changed} שינויים החודש
          </span>
        )}
        <span className="bl o-hila">
          {name('hila')} <b>{counts.hila}</b>
          <i />
        </span>
      </div>
      <div className="balance-bar">
        <motion.span className="seg-araz" animate={{ width: `${(counts.araz / total) * 100}%` }} transition={{ type: 'spring', damping: 30, stiffness: 200 }} />
        <motion.span className="seg-hila" animate={{ width: `${(counts.hila / total) * 100}%` }} transition={{ type: 'spring', damping: 30, stiffness: 200 }} />
      </div>
    </section>
  );
}

interface CellProps {
  date: DateKey;
  inMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  overrides: OverrideMap;
  shared?: SharedEvent[];
  device?: DayDeviceEvent[];
  holidays: Holiday[];
  showHeb: boolean;
  selected: boolean;
  selecting: boolean;
  onTap: (k: DateKey) => void;
  onLong: (k: DateKey) => void;
}

const DayCell = memo(function DayCell(p: CellProps) {
  const name = useName();
  const owner = ownerOf(p.date, p.overrides);
  const prev = ownerOf(addDays(p.date, -1), p.overrides);
  const next = ownerOf(addDays(p.date, 1), p.overrides);
  const wd = weekday(p.date);
  // A new month (or week row) always starts a new visible stretch.
  const { m: thisMonth } = parseKey(p.date);
  const runStart = prev !== owner || wd === 0 || parseKey(addDays(p.date, -1)).m !== thisMonth;
  const runEnd = next !== owner || wd === 6 || parseKey(addDays(p.date, 1)).m !== thisMonth;
  // Name on every stretch start, and always on today so it's never just a bare bar.
  const showName = p.inMonth && (runStart || p.isToday);
  const changed = isChanged(p.date, p.overrides);
  const { d } = parseKey(p.date);
  const heb = p.showHeb ? hebrewDate(p.date) : null;
  const hol = p.holidays[0];
  const dayOff = p.holidays.some((h) => h.dayOff);

  const timer = useRef<number | null>(null);
  const longFired = useRef(false);
  const origin = useRef<{ x: number; y: number } | null>(null);

  const start = (e: React.PointerEvent) => {
    longFired.current = false;
    origin.current = { x: e.clientX, y: e.clientY };
    timer.current = window.setTimeout(() => {
      longFired.current = true;
      p.onLong(p.date);
    }, 480);
  };
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const sharedList = p.shared ?? [];
  const deviceList = p.device ?? [];
  const chips = sharedList.slice(0, 2);
  const extra = sharedList.length - chips.length;

  return (
    <button
      className={[
        'day',
        `o-${owner}`,
        p.inMonth ? '' : 'out',
        p.isToday ? 'today' : '',
        p.isPast && !p.isToday ? 'past' : '',
        p.selected ? 'sel' : '',
        p.selecting ? 'selecting' : '',
        dayOff ? 'dayoff' : '',
        wd >= 5 ? 'weekend' : '',
      ].join(' ')}
      onClick={() => {
        if (longFired.current) return;
        p.onTap(p.date);
      }}
      onPointerDown={start}
      onPointerMove={(e) => {
        const o = origin.current;
        if (o && Math.abs(e.clientX - o.x) + Math.abs(e.clientY - o.y) > 10) cancel();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`${d} — ${name(owner)}${hol ? ` · ${hol.title}` : ''}`}
    >
      <div className="day-top">
        <span className="day-num">{d}</span>
        {heb && <span className={`day-heb ${heb.day === 'א׳' ? 'rc' : ''}`}>{heb.day === 'א׳' ? heb.month : heb.day}</span>}
      </div>
      {hol && <div className={`day-hol k-${hol.kind}`}>{hol.short}</div>}
      <div className="day-evs">
        {chips.map((e) => (
          <span key={e.id} className="ev-chip" style={{ '--c': categoryMeta(e.category).color } as React.CSSProperties}>
            {e.title}
          </span>
        ))}
        {(deviceList.length > 0 || extra > 0) && (
          <span className="ev-dots">
            {deviceList.slice(0, 3).map((e, i) => (
              <i key={`${e.id}-${i}`} style={{ background: e.calendarColor }} />
            ))}
            {extra + Math.max(0, deviceList.length - 3) > 0 && <em>+{extra + Math.max(0, deviceList.length - 3)}</em>}
          </span>
        )}
      </div>
      <div className={`ribbon ${runStart ? 'rs' : ''} ${runEnd ? 're' : ''}`}>
        {showName && <span className="ribbon-name">{name(owner)}</span>}
      </div>
      {changed && <span className="day-flag" title="שונה מהלוח הקבוע" />}
      {p.selected && (
        <span className="day-check">
          <IconSelect size={14} />
        </span>
      )}
    </button>
  );
});

function Legend() {
  const name = useName();
  return (
    <div className="legend">
      <span className="lg">
        <i className="sw o-araz" />
        {name('araz')}
      </span>
      <span className="lg">
        <i className="sw o-hila" />
        {name('hila')}
      </span>
      <span className="lg">
        <i className="sw-flag" />
        שונה מהלוח
      </span>
      <span className="lg">
        <i className="sw-hol" />
        חג
      </span>
    </div>
  );
}

function SelectionBar() {
  const selected = useStore((s) => s.selected);
  const setSelecting = useStore((s) => s.setSelecting);
  const openSheet = useStore((s) => s.openSheet);
  const name = useName();
  const n = selected.length;

  return (
    <motion.div className="selbar" initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 340 }}>
      <div className="selbar-top">
        <span className="selbar-count">{n === 0 ? 'הקש על ימים כדי לבחור' : n === 1 ? 'יום אחד נבחר' : `${n} ימים נבחרו`}</span>
        <button className="icon-btn ghost small" onClick={() => setSelecting(false)} aria-label="ביטול בחירה">
          <IconX size={18} />
        </button>
      </div>
      <div className="selbar-actions">
        <button className="btn o-araz solid" disabled={n === 0} onClick={() => openSheet({ kind: 'apply', target: 'araz' })}>
          אצל {name('araz')}
        </button>
        <button className="btn o-hila solid" disabled={n === 0} onClick={() => openSheet({ kind: 'apply', target: 'hila' })}>
          אצל {name('hila')}
        </button>
        <button className="btn ghost" disabled={n === 0} onClick={() => openSheet({ kind: 'apply', target: 'schedule' })}>
          ללוח הקבוע
        </button>
      </div>
    </motion.div>
  );
}
