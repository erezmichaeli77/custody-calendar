import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { type Owner, isChanged, ownerOf } from '../lib/custody';
import { MONTHS_HE, WEEKDAYS_SHORT_HE, makeKey, monthGrid, rangeKeys, weekday } from '../lib/dates';
import { hebrewYear, isDayOff } from '../lib/hebrew';
import { haptic } from '../lib/native';
import { useName, useStore } from '../lib/store';
import { IconChevronLeft, IconChevronRight } from '../components/Icons';

export function YearScreen() {
  const today = useStore((s) => s.today);
  const overrides = useStore((s) => s.overrides);
  const setMonth = useStore((s) => s.setMonth);
  const setTab = useStore((s) => s.setTab);
  const name = useName();
  const [year, setYear] = useState(Number(today.slice(0, 4)));

  const stats = useMemo(() => {
    const keys = rangeKeys(makeKey(year, 0, 1), makeKey(year, 11, 31));
    const total: Record<Owner, number> = { araz: 0, hila: 0 };
    const weekend: Record<Owner, number> = { araz: 0, hila: 0 };
    const chag: Record<Owner, number> = { araz: 0, hila: 0 };
    let changed = 0;
    for (const k of keys) {
      const o = ownerOf(k, overrides);
      total[o]++;
      if (weekday(k) === 5 || weekday(k) === 6) weekend[o]++;
      if (isDayOff(k)) chag[o]++;
      if (isChanged(k, overrides)) changed++;
    }
    return { total, weekend, chag, changed };
  }, [year, overrides]);

  const shift = (d: number) => {
    haptic.tap();
    setYear(year + d);
  };

  return (
    <div className="screen year-screen">
      <header className="mhead">
        <div className="mhead-title static">
          <span className="mh-line">
            <span className="mh-month">{year}</span>
          </span>
          <span className="mh-heb">
            {hebrewYear(makeKey(year, 0, 1))}–{hebrewYear(makeKey(year, 11, 31))}
          </span>
        </div>
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="השנה הקודמת">
          <IconChevronRight />
        </button>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="השנה הבאה">
          <IconChevronLeft />
        </button>
      </header>

      <section className="stat-grid">
        <Stat title="ימים בשנה" data={stats.total} name={name} />
        <Stat title="שישי ושבת" data={stats.weekend} name={name} />
        <Stat title="ימי חג" data={stats.chag} name={name} />
        <div className="stat-card solo">
          <div className="stat-title">שינויים מהלוח הקבוע</div>
          <div className="stat-big">{stats.changed}</div>
          <div className="stat-sub">ימים השנה</div>
        </div>
      </section>

      <section className="year-grid">
        {Array.from({ length: 12 }, (_, m) => (
          <motion.button
            key={m}
            className="mini-month"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              haptic.tap();
              setMonth({ y: year, m });
              setTab('month');
            }}
          >
            <div className="mini-title">{MONTHS_HE[m]}</div>
            <div className="mini-wk">
              {WEEKDAYS_SHORT_HE.map((d) => (
                <span key={d}>{d.slice(0, 1)}</span>
              ))}
            </div>
            <div className="mini-grid">
              {monthGrid({ y: year, m }).map((c) =>
                c.inMonth ? (
                  <span key={c.key} className={`mini-day o-${ownerOf(c.key, overrides)} ${c.key === today ? 'today' : ''} ${isDayOff(c.key) ? 'off' : ''}`} />
                ) : (
                  <span key={c.key} className="mini-day blank" />
                ),
              )}
            </div>
          </motion.button>
        ))}
      </section>
    </div>
  );
}

function Stat({ title, data, name }: { title: string; data: Record<Owner, number>; name: (o: Owner) => string }) {
  const total = data.araz + data.hila || 1;
  return (
    <div className="stat-card">
      <div className="stat-title">{title}</div>
      <div className="stat-row">
        <span className="o-araz-ink">
          {name('araz')} <b>{data.araz}</b>
        </span>
        <span className="o-hila-ink">
          <b>{data.hila}</b> {name('hila')}
        </span>
      </div>
      <div className="balance-bar thin">
        <span className="seg-araz" style={{ width: `${(data.araz / total) * 100}%` }} />
        <span className="seg-hila" style={{ width: `${(data.hila / total) * 100}%` }} />
      </div>
    </div>
  );
}
