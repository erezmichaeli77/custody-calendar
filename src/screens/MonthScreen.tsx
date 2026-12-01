import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Owner, type OverrideMap, countOwners, isChanged, nextHandover, ownerOf } from '../lib/custody';
import {
  type DateKey,
  type MonthRef,
  MONTHS_HE,
  WEEKDAYS_HE,
  monthGrid,
  monthOf,
  parseKey,
  sameMonth,
  shiftMonth,
  weekday,
} from '../lib/dates';
import { birthdaysByDay } from '../lib/birthdays';
import { dayIconMap, weekStrip } from '../lib/monthContent';
import { type Holiday, holidaysOn } from '../lib/hebrew';
import { haptic } from '../lib/native';
import { useCanEdit, useName, useStore, useVisibleEvents } from '../lib/store';
import { type DayDeviceEvent, useDeviceEvents } from '../lib/useDeviceEvents';
import { IconChevronLeft, IconChevronRight, IconCloudOff, IconHome, IconPlus, IconSelect, IconShare, IconX } from '../components/Icons';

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
  const birthdays = useStore((s) => s.birthdays);
  const bdays = useMemo(() => birthdaysByDay(birthdays, from, to), [birthdays, from, to]);
  /** icons for each day: holiday, events, birthdays (the square shows up to two) */
  const dayIcons = useMemo(() => dayIconMap(from, to, events, bdays, prefs.holidays), [bdays, events, from, to, prefs.holidays]);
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
  const weeks = useMemo(() => Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7)), [cells]);

  // The squares keep their shape; any spare height goes into the spacing
  // between the weeks (capped), so the month reaches down to the tab bar.
  const viewportRef = useRef<HTMLDivElement>(null);
  const [wgap, setWgap] = useState(6);
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const fit = () => {
      const rows = weeks.length;
      const nav = document.querySelector('.bottom-nav');
      const limit = (nav ? nav.getBoundingClientRect().top : window.innerHeight) - 12;
      const r = el.getBoundingClientRect();
      const gapNow = parseFloat(getComputedStyle(el).getPropertyValue('--wgap')) || 6;
      const natural = r.height - (rows - 1) * gapNow;
      const free = limit - r.top - natural;
      const next = Math.round(Math.max(6, Math.min(28, free / (rows - 1))));
      setWgap((g) => (g === next ? g : next));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [weeks, events, birthdays, prefs.holidays, canEdit, changedCount, selecting]);

  return (
    <div className="screen month-screen">
      <MonthHeader month={month} onPrev={() => go(-1)} onNext={() => go(1)} onToday={goToday} isCurrent={sameMonth(month, monthOf(today))} />

      <div className="today-row">
        <TodayStrip />
        {canEdit && (
          <button
            className="add-btn"
            aria-label="אירוע חדש"
            onClick={() => {
              haptic.tap();
              const start = sameMonth(month, monthOf(today)) ? today : cells.find((c) => c.inMonth)!.key;
              openSheet({ kind: 'event', draft: { start_date: start, end_date: start, category: 'other' } });
            }}
          >
            <IconPlus size={24} />
          </button>
        )}
      </div>

      <MonthPills counts={counts} changed={canEdit ? changedCount : 0} />

      <section className="cal-card" aria-label={`${MONTHS_HE[month.m]} ${month.y}`}>
        <div className="wk-row">
          {WEEKDAYS_HE.map((d, i) => (
            <div key={d} className={`wk ${i >= 5 ? 'wk-end' : ''}`}>
              {d}
            </div>
          ))}
        </div>
        <div className="cal-viewport" ref={viewportRef} style={{ '--wgap': `${wgap}px` } as React.CSSProperties}>
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div
              key={`${month.y}-${month.m}`}
              className="cal-weeks"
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
              {weeks.map((week, r) => {
                const strip = weekStrip(week, events, bdays, prefs.holidays, overrides);
                return (
                  <div className="week-block" key={r}>
                    <div className="week">
                      {week.map((c, i) =>
                        c.inMonth ? (
                          <Tile
                            key={c.key}
                            col={i + 1}
                            date={c.key}
                            isToday={c.key === today}
                            isPast={c.key < today}
                            overrides={overrides}
                            icons={dayIcons.get(c.key) ?? []}
                            device={device.get(c.key)}
                            holidays={holidaysOn(c.key, prefs.holidays)}
                            selected={selSet.has(c.key)}
                            onTap={onDay}
                            onLong={onLongDay}
                          />
                        ) : (
                          <div key={c.key} className="tile ghost" style={{ gridColumn: i + 1 }} aria-hidden="true">
                            <span className="tile-num">{parseKey(c.key).d}</span>
                          </div>
                        ),
                      )}
                    </div>
                    {strip.length > 0 && (
                      <div className="wstrip">
                        {strip.map((it) => (
                          <button
                            key={it.key}
                            className={`wchip k-${it.kind} ${it.owner ? `o-${it.owner}` : ''}`}
                            style={it.color ? ({ '--c': it.color } as React.CSSProperties) : undefined}
                            onClick={() => onDay(it.date)}
                          >
                            <span className="wchip-icon">{it.icon}</span>
                            <span className="wchip-text">{it.text}</span>
                            <span className="wchip-when">{it.when}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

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

/**
 * Slim "today" strip: who has the kids today and when the next handover is.
 * One row, so the calendar keeps most of the screen. Tap → today's details.
 */
export function TodayStrip() {
  const today = useStore((s) => s.today);
  const overrides = useStore((s) => s.overrides);
  const holidayPrefs = useStore((s) => s.prefs.holidays);
  const openSheet = useStore((s) => s.openSheet);
  const name = useName();

  const owner = ownerOf(today, overrides);
  const next = nextHandover(today, overrides);
  const hol = holidaysOn(today, holidayPrefs)[0];
  const { d, m } = parseKey(today);

  let when = '';
  if (next) when = next.inDays === 1 ? 'מחר' : next.inDays === 2 ? 'מחרתיים' : `בעוד ${next.inDays} ימים`;

  return (
    <button className={`tstrip o-${owner}`} onClick={() => openSheet({ kind: 'day', date: today })} aria-label={`היום אצל ${name(owner)}`}>
      <span className="ts-main">
        <span className="ts-title">
          היום אצל <b>{name(owner)}</b>
        </span>
        <span className="ts-date">
          יום {WEEKDAYS_HE[weekday(today)]}, {d} ב{MONTHS_HE[m]}
          {hol ? ` · ${hol.short}` : ''}
        </span>
      </span>
      {next && (
        <span className={`ts-next o-${next.to}`}>
          <span className="ts-house">
            <IconHome size={15} />
          </span>
          <span className="ts-next-text">
            <small>{when}</small>
            <b>{name(next.to)}</b>
          </span>
        </span>
      )}
    </button>
  );
}

/** Legend: one row, never scrolls. Days per parent, and (editor) how many days were changed. */
function MonthPills({ counts, changed }: { counts: Record<Owner, number>; changed: number }) {
  const name = useName();
  return (
    <section className="mpills">
      {(['araz', 'hila'] as Owner[]).map((o) => (
        <span key={o} className={`mpill o-${o}`}>
          <i />
          {name(o)} · <b>{counts[o]}</b> ימים
        </span>
      ))}
      {changed > 0 && (
        <span className="mpill changed" title="ימים ששונו ידנית מהלוח הקבוע">
          <i />
          {changed === 1 ? 'יום אחד שונה' : `${changed} ימים שונו`}
        </span>
      )}
    </section>
  );
}

interface TileProps {
  col: number;
  icons: string[]; // holiday / events / birthdays on this day
  date: DateKey;
  isToday: boolean;
  isPast: boolean;
  overrides: OverrideMap;
  device?: DayDeviceEvent[];
  holidays: Holiday[];
  selected: boolean;
  onTap: (k: DateKey) => void;
  onLong: (k: DateKey) => void;
}

const Tile = memo(function Tile(p: TileProps) {
  const name = useName();
  const owner = ownerOf(p.date, p.overrides);
  const changed = isChanged(p.date, p.overrides);
  const { d } = parseKey(p.date);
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

  const deviceList = p.device ?? [];
  const shownIcons = p.icons.slice(0, 2);
  const moreIcons = p.icons.length - shownIcons.length;

  return (
    <button
      className={['tile', `o-${owner}`, p.isToday ? 'today' : '', p.isPast && !p.isToday ? 'past' : '', p.selected ? 'sel' : '', dayOff ? 'dayoff' : hol ? 'hol' : ''].join(' ')}
      style={{ gridColumn: p.col }}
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
      aria-label={`${d} — ${name(owner)}${hol ? ` · ${hol.title}` : ''}${changed ? ' · שונה מהלוח הקבוע' : ''}`}
    >
      {/* right column: number on top, the parent's name at the bottom */}
      <span className="tile-num">{d}</span>
      <span className="tile-name">{name(owner)}</span>
      {/* left column: up to two icons, stacked */}
      {shownIcons.length > 0 && (
        <span className="tile-icons" aria-hidden="true">
          {shownIcons.map((ic, i) => (
            <span key={i}>{ic}</span>
          ))}
          {moreIcons > 0 && <em>+{moreIcons}</em>}
        </span>
      )}
      {(changed || deviceList.length > 0) && (
        <span className="tile-marks" aria-hidden="true">
          {changed && <i className="tile-flag" />}
          {deviceList.slice(0, 2).map((e, i) => (
            <i key={`${e.id}-${i}`} style={{ background: e.calendarColor }} />
          ))}
        </span>
      )}
      {p.selected && (
        <span className="tile-check">
          <IconSelect size={13} />
        </span>
      )}
    </button>
  );
});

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
