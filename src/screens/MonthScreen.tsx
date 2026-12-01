import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { memo, useMemo, useRef, useState } from 'react';
import type { SharedEvent } from '../lib/api';
import { type Owner, type OverrideMap, countOwners, isChanged, nextHandover, ownerOf } from '../lib/custody';
import {
  type DateKey,
  type MonthRef,
  MONTHS_HE,
  WEEKDAYS_HE,
  WEEKDAYS_SHORT_HE,
  monthGrid,
  monthOf,
  parseKey,
  sameMonth,
  shiftMonth,
  weekday,
} from '../lib/dates';
import { birthdaysByDay } from '../lib/birthdays';
import { categoryMeta, eventIcon } from '../lib/events';
import { type Holiday, hebrewDate, hebrewMonthSpan, holidaysOn } from '../lib/hebrew';
import { haptic } from '../lib/native';
import { useCanEdit, useName, useStore, useVisibleEvents } from '../lib/store';
import { type DayDeviceEvent, useDeviceEvents } from '../lib/useDeviceEvents';
import { IconChevronLeft, IconChevronRight, IconCloudOff, IconPlus, IconSelect, IconShare, IconX } from '../components/Icons';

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
  const dayLabels = useMemo(() => {
    const map = new Map<DateKey, DayLabel[]>();
    const add = (k: DateKey, l: DayLabel) => map.set(k, [...(map.get(k) ?? []), l]);
    for (const [k, list] of birthdaysByDay(birthdays, from, to)) {
      for (const o of list) add(k, { key: 'b' + o.b.id, icon: o.b.icon || '🎂', text: o.b.name, birthday: true });
    }
    for (const e of events) {
      if (e.start_date !== e.end_date || e.start_date < from || e.start_date > to) continue;
      add(e.start_date, { key: 'e' + e.id, icon: eventIcon(e), text: e.title, color: categoryMeta(e.category).color, birthday: false });
    }
    return map;
  }, [birthdays, events, from, to]);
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
  const hasHoliday = inMonthKeys.some((k) => holidaysOn(k, prefs.holidays).length > 0);
  const weeks = useMemo(() => Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7)), [cells]);
  const name = useName();

  return (
    <div className="screen month-screen">
      <MonthHeader month={month} onPrev={() => go(-1)} onNext={() => go(1)} onToday={goToday} isCurrent={sameMonth(month, monthOf(today))} />

      <TodayStrip />

      <MonthPills counts={counts} changed={canEdit ? changedCount : 0} hasHoliday={hasHoliday} />

      <section className="cal-card" aria-label={`${MONTHS_HE[month.m]} ${month.y}`}>
        <div className="wk-row">
          {WEEKDAYS_HE.map((d, i) => (
            <div key={d} className={`wk ${i >= 5 ? 'wk-end' : ''}`}>
              {d}
            </div>
          ))}
        </div>
        <div className="cal-viewport">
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
                const { placed, lanes, overflow } = weekLanes(week, events);
                return (
                <div className="week" key={r} style={{ '--lanes': lanes } as React.CSSProperties}>
                  {week.map((c, i) =>
                    c.inMonth ? (
                      <Tile
                        key={c.key}
                        col={i + 1}
                        date={c.key}
                        isToday={c.key === today}
                        isPast={c.key < today}
                        overrides={overrides}
                        labels={dayLabels.get(c.key)}
                        extra={overflow[i]}
                        device={device.get(c.key)}
                        holidays={holidaysOn(c.key, prefs.holidays)}
                        showHeb={prefs.showHebrewDates}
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
                  {stretches(week, overrides).map((run) => (
                    <div
                      key={run.from}
                      className={`bar o-${run.owner} ${week[run.to].key < today ? 'past' : ''}`}
                      style={{ gridColumn: `${run.from + 1} / ${run.to + 2}` }}
                      aria-hidden="true"
                    >
                      {name(run.owner)}
                    </div>
                  ))}
                  {placed.map((it) => (
                    <div
                      key={it.key}
                      className={`ebar ${it.kind === 'birthday' ? `bday o-${it.owner}` : ''} ${it.cutStart ? 'cut-s' : ''} ${it.cutEnd ? 'cut-e' : ''} ${it.from === it.to ? 'single' : ''}`}
                      style={{ gridColumn: `${it.from + 1} / ${it.to + 2}`, '--lane': it.lane, '--c': it.color } as React.CSSProperties}
                      aria-hidden="true"
                    >
                      <span className="ebar-icon">{it.icon}</span>
                      <span className="ebar-label">{it.label}</span>
                    </div>
                  ))}
                </div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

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
  const heb = hebrewDate(today);
  const hol = holidaysOn(today, holidayPrefs)[0];
  const { d, m } = parseKey(today);

  let when = '';
  if (next) when = next.inDays === 1 ? 'מחר' : next.inDays === 2 ? 'מחרתיים' : `בעוד ${next.inDays} ימים`;

  return (
    <button className={`tstrip o-${owner}`} onClick={() => openSheet({ kind: 'day', date: today })} aria-label={`היום אצל ${name(owner)}`}>
      <span className="ts-avatar">{name(owner).slice(0, 1)}</span>
      <span className="ts-main">
        <span className="ts-title">
          היום אצל <b>{name(owner)}</b>
        </span>
        <span className="ts-date">
          {WEEKDAYS_SHORT_HE[weekday(today)]} {d} ב{MONTHS_HE[m]} · {heb.full}
          {hol ? ` · ${hol.short}` : ''}
        </span>
      </span>
      {next && (
        <span className="ts-next">
          <small>{when}</small>
          <span>
            ← <b>{name(next.to)}</b>
          </span>
        </span>
      )}
    </button>
  );
}

const MAX_LANES = 2;

interface LaneItem {
  key: string;
  kind: 'event' | 'birthday';
  from: number;
  to: number;
  label: string;
  icon: string;
  color?: string;
  owner?: Owner;
  cutStart: boolean; // continues from the previous week
  cutEnd: boolean; // continues into the next week
  lane: number;
}

/**
 * Event and birthday bars for one week row. Multi-day events become a single
 * bar; up to MAX_LANES rows of bars, anything beyond is counted per day.
 */
function weekLanes(week: { key: DateKey; inMonth: boolean }[], events: SharedEvent[]) {
  const idx = week.map((c, i) => (c.inMonth ? i : -1)).filter((i) => i >= 0);
  const overflow = new Array<number>(7).fill(0);
  if (idx.length === 0) return { placed: [] as LaneItem[], lanes: 0, overflow };
  const first = week[idx[0]].key;
  const last = week[idx[idx.length - 1]].key;
  const items: LaneItem[] = [];

  for (const e of events) {
    if (e.start_date === e.end_date) continue; // one-day events live inside the tile
    if (e.end_date < first || e.start_date > last) continue;
    const s = e.start_date < first ? first : e.start_date;
    const t = e.end_date > last ? last : e.end_date;
    items.push({
      key: 'e' + e.id,
      kind: 'event',
      from: week.findIndex((c) => c.key === s),
      to: week.findIndex((c) => c.key === t),
      label: e.title,
      icon: eventIcon(e),
      color: categoryMeta(e.category).color,
      cutStart: e.start_date < first,
      cutEnd: e.end_date > last,
      lane: 0,
    });
  }
  items.sort((a, b) => a.from - b.from || b.to - b.from - (a.to - a.from));
  const laneEnds: number[] = [];
  const placed: LaneItem[] = [];
  for (const it of items) {
    let lane = laneEnds.findIndex((end) => end < it.from);
    if (lane === -1 && laneEnds.length < MAX_LANES) lane = laneEnds.length;
    if (lane === -1) {
      for (let d = it.from; d <= it.to; d++) overflow[d]++;
      continue;
    }
    laneEnds[lane] = it.to;
    placed.push({ ...it, lane });
  }
  return { placed, lanes: laneEnds.length, overflow };
}

/** Consecutive days with the same parent inside one week row (current month only). */
function stretches(week: { key: DateKey; inMonth: boolean }[], overrides: OverrideMap) {
  const out: { from: number; to: number; owner: Owner }[] = [];
  let i = 0;
  while (i < 7) {
    if (!week[i].inMonth) {
      i++;
      continue;
    }
    const owner = ownerOf(week[i].key, overrides);
    let j = i;
    while (j + 1 < 7 && week[j + 1].inMonth && ownerOf(week[j + 1].key, overrides) === owner) j++;
    out.push({ from: i, to: j, owner });
    i = j + 1;
  }
  return out;
}

function MonthPills({ counts, changed, hasHoliday }: { counts: Record<Owner, number>; changed: number; hasHoliday: boolean }) {
  const name = useName();
  return (
    <section className="mpills">
      {(['araz', 'hila'] as Owner[]).map((o) => (
        <span key={o} className={`mpill o-${o}`}>
          <i />
          {name(o)} · <b>{counts[o]}</b> ימים
        </span>
      ))}
      {hasHoliday && (
        <span className="mpill gold">
          <i />
          חג
        </span>
      )}
      {changed > 0 && (
        <span className="mpill muted">
          <i />
          {changed === 1 ? 'יום אחד שונה' : `${changed} ימים שונו`}
        </span>
      )}
    </section>
  );
}

interface DayLabel {
  key: string;
  icon: string;
  text: string;
  color?: string;
  birthday: boolean;
}

interface TileProps {
  col: number;
  labels?: DayLabel[];
  date: DateKey;
  isToday: boolean;
  isPast: boolean;
  overrides: OverrideMap;
  extra: number; // events/birthdays that did not fit in the bars
  device?: DayDeviceEvent[];
  holidays: Holiday[];
  showHeb: boolean;
  selected: boolean;
  onTap: (k: DateKey) => void;
  onLong: (k: DateKey) => void;
}

const Tile = memo(function Tile(p: TileProps) {
  const name = useName();
  const owner = ownerOf(p.date, p.overrides);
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

  const deviceList = p.device ?? [];
  const labels = p.labels ?? [];
  const shown = labels.slice(0, 2);
  const more = p.extra + (labels.length - shown.length) + Math.max(0, deviceList.length - 3);

  return (
    <button
      className={['tile', `o-${owner}`, p.isToday ? 'today' : '', p.isPast && !p.isToday ? 'past' : '', p.selected ? 'sel' : '', dayOff ? 'dayoff' : ''].join(' ')}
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
      <div className="tile-top">
        <span className="tile-num">{d}</span>
        {changed && <i className="tile-flag" />}
        {heb && <span className={`tile-heb ${heb.day === 'א׳' ? 'rc' : ''}`}>{heb.day === 'א׳' ? heb.month : heb.day}</span>}
      </div>
      {hol && <div className={`tile-hol k-${hol.kind}`}>{hol.short}</div>}
      {shown.map((l) => (
        <span key={l.key} className={`dlabel ${l.birthday ? 'bday' : ''}`} style={l.color ? ({ '--c': l.color } as React.CSSProperties) : undefined}>
          <span className="dlabel-icon">{l.icon}</span>
          {l.text}
        </span>
      ))}
      {(deviceList.length > 0 || more > 0) && (
        <span className="ev-dots">
          {deviceList.slice(0, 3).map((e, i) => (
            <i key={`${e.id}-${i}`} style={{ background: e.calendarColor }} />
          ))}
          {more > 0 && <em>+{more}</em>}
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
