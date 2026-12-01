import { useEffect, useState } from 'react';
import type { Birthday, SharedEvent } from '../lib/api';
import { type BirthdayOccurrence, ageLabel } from '../lib/birthdays';
import type { Owner } from '../lib/custody';
import { type DateKey, localDate } from '../lib/dates';
import { categoryMeta, eventIcon } from '../lib/events';
import type { DayDeviceEvent } from '../lib/useDeviceEvents';
import { DeviceCalendar } from '../plugins/deviceCalendar';

/**
 * Hour-by-hour view of one day: all-day items on top, timed items as blocks
 * placed by their real start/end; overlapping items share the width.
 */

const HOUR = 52; // px per hour
const MIN_START = 8;
const MIN_END = 20;

interface Item {
  id: string;
  title: string;
  sub: string;
  color: string;
  emoji?: string;
  /** birthdays take the colour of the parent who has the kids that day */
  ownerTint?: Owner;
  start: number; // minutes from midnight
  end: number;
  allDay: boolean;
  onClick?: () => void;
}

interface Placed extends Item {
  col: number;
  cols: number;
}

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const fmt = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** Time range kept left-to-right inside Hebrew text (otherwise it renders as 11:00–10:00). */
const range = (a: number, b: number) => `⁦${fmt(a)}–${fmt(b)}⁩`;

/** Greedy column layout per cluster of overlapping items. */
function layout(items: Item[]): Placed[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    out.push(...cluster);
    cluster = [];
  };
  for (const it of sorted) {
    if (cluster.length && it.start >= clusterEnd) flush();
    const busy = new Set(cluster.filter((p) => p.end > it.start).map((p) => p.col));
    let col = 0;
    while (busy.has(col)) col++;
    cluster.push({ ...it, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  if (cluster.length) flush();
  return out;
}

function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function DayTimeline({
  date,
  isToday,
  owner,
  shared,
  birthdays,
  device,
  onShared,
  onBirthday,
}: {
  date: DateKey;
  isToday: boolean;
  owner: Owner;
  shared: SharedEvent[];
  birthdays: BirthdayOccurrence[];
  device: DayDeviceEvent[];
  onShared?: (e: SharedEvent) => void;
  onBirthday?: (b: Birthday) => void;
}) {
  const [now, setNow] = useState(nowMinutes());
  useEffect(() => {
    if (!isToday) return;
    const t = setInterval(() => setNow(nowMinutes()), 60_000);
    return () => clearInterval(t);
  }, [isToday]);

  const dayStart = localDate(date).getTime();
  const dayEnd = dayStart + 86_400_000;
  const items: Item[] = [];

  for (const o of birthdays) {
    items.push({
      id: `b-${o.b.id}`,
      title: `יום הולדת ל${o.b.name}`,
      sub: ageLabel(o.age),
      color: '',
      emoji: o.b.icon || '🎂',
      ownerTint: owner,
      start: 0,
      end: 1440,
      allDay: true,
      onClick: onBirthday ? () => onBirthday(o.b) : undefined,
    });
  }

  for (const e of shared) {
    const meta = categoryMeta(e.category);
    const allDay = !e.start_time;
    const start = allDay ? 0 : e.start_date === date ? toMin(e.start_time!) : 0;
    const end = allDay ? 1440 : e.end_date === date ? (e.end_time ? toMin(e.end_time) : start + 60) : 1440;
    items.push({
      id: `s-${e.id}`,
      title: e.title,
      sub: [allDay ? 'כל היום' : range(start, Math.max(end, start + 15)), e.location].filter(Boolean).join(' · '),
      color: meta.color,
      emoji: eventIcon(e),
      start,
      end: Math.max(end, start + 15),
      allDay,
      onClick: onShared ? () => onShared(e) : undefined,
    });
  }

  for (const e of device) {
    const start = e.allDay ? 0 : Math.round((Math.max(e.begin, dayStart) - dayStart) / 60_000);
    const end = e.allDay ? 1440 : Math.round((Math.min(e.end, dayEnd) - dayStart) / 60_000);
    items.push({
      id: `d-${e.id}-${e.begin}`,
      title: e.title || '(ללא כותרת)',
      sub: [e.allDay ? 'כל היום' : range(start, Math.max(end, start + 15)), e.location, e.calendarName].filter(Boolean).join(' · '),
      color: e.calendarColor,
      start,
      end: Math.max(end, start + 15),
      allDay: e.allDay || (start === 0 && end >= 1440),
      onClick: () => DeviceCalendar.openEvent({ id: e.id, begin: e.begin, end: e.end }).catch(() => {}),
    });
  }

  const allDay = items.filter((i) => i.allDay);
  const timed = layout(items.filter((i) => !i.allDay));

  let startH = MIN_START;
  let endH = MIN_END;
  for (const t of timed) {
    startH = Math.min(startH, Math.floor(t.start / 60));
    endH = Math.max(endH, Math.ceil(t.end / 60));
  }
  if (isToday) {
    startH = Math.min(startH, Math.floor(now / 60));
    endH = Math.max(endH, Math.ceil((now + 1) / 60));
  }
  startH = Math.max(0, startH);
  endH = Math.min(24, endH);
  const height = (endH - startH) * HOUR;
  const y = (min: number) => ((min - startH * 60) / 60) * HOUR;

  return (
    <div className="tl">
      {allDay.length > 0 && (
        <div className="tl-allday">
          {allDay.map((it) => (
            <button key={it.id} className={`tl-chip ${it.ownerTint ? `bday o-${it.ownerTint}` : ''}`} style={it.ownerTint ? undefined : ({ '--c': it.color } as React.CSSProperties)} onClick={it.onClick}>
              {it.emoji && <span>{it.emoji}</span>}
              <b>{it.title}</b>
              {it.ownerTint && it.sub && <small>{it.sub}</small>}
            </button>
          ))}
        </div>
      )}

      {timed.length === 0 && !isToday ? (
        <div className="empty-line">אין אירועים עם שעה ביום הזה</div>
      ) : (
        <div className="tl-grid" style={{ height }}>
          {Array.from({ length: endH - startH + 1 }, (_, i) => startH + i).map((h) => (
            <div key={h} className="tl-hour" style={{ top: (h - startH) * HOUR }}>
              <span>{fmt(h * 60)}</span>
            </div>
          ))}
          <div className="tl-events">
            {timed.map((it) => {
              const top = y(it.start);
              const h = Math.max(24, y(it.end) - top - 2);
              return (
                <button
                  key={it.id}
                  className={`tl-ev ${h < 44 ? 'short' : ''}`}
                  style={
                    {
                      '--c': it.color,
                      top,
                      height: h,
                      width: `calc(${100 / it.cols}% - 4px)`,
                      insetInlineStart: `${(100 / it.cols) * it.col}%`,
                    } as React.CSSProperties
                  }
                  onClick={it.onClick}
                >
                  <span className="tl-ev-title">
                    {it.emoji && `${it.emoji} `}
                    {it.title}
                  </span>
                  <span className="tl-ev-sub">{it.sub}</span>
                </button>
              );
            })}
            {isToday && now >= startH * 60 && now <= endH * 60 && (
              <div className="tl-now" style={{ top: y(now) }}>
                <i />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
