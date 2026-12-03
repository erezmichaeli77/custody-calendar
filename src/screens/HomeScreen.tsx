import { motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import firstFrame from '../assets/home-first.webp';
import poster from '../assets/home-poster.webp';
import { IconChevronLeft, IconHome } from '../components/Icons';
import { birthdaysByDay } from '../lib/birthdays';
import { nextHandover, ownerOf } from '../lib/custody';
import { type DateKey, MONTHS_HE, WEEKDAYS_HE, addDays, parseKey, weekday } from '../lib/dates';
import { holidaysOn } from '../lib/hebrew';
import { weekStrip } from '../lib/monthContent';
import { haptic } from '../lib/native';
import { useName, useStore, useVisibleEvents } from '../lib/store';

/**
 * The animated poster. Drop the Gemini (Veo) clip at src/assets/home.mp4 (or
 * .webm) and the next build picks it up; until then the poster image is shown
 * with a gentle float.
 */
const clips = import.meta.glob('../assets/home.{mp4,webm}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const clip: string | null = Object.values(clips)[0] ?? null;

function HeroArt() {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!clip || failed || reduce) return <img className={`home-art ${reduce ? '' : 'float'}`} src={poster} alt="" draggable={false} />;
  return (
    <video
      ref={ref}
      className="home-art"
      src={clip}
      // the clip's own first frame, so nothing jumps while it starts
      poster={firstFrame}
      autoPlay
      muted
      playsInline
      preload="auto"
      onError={() => setFailed(true)}
      // plays once and rests on its last frame; a tap plays it again
      onClick={() => {
        const v = ref.current;
        if (!v) return;
        v.currentTime = 0;
        v.play().catch(() => {});
      }}
    />
  );
}

function whenLabel(today: DateKey, inDays: number): string {
  if (inDays === 1) return 'מחר';
  if (inDays === 2) return 'מחרתיים';
  if (inDays < 7) return `ביום ${WEEKDAYS_HE[weekday(addDays(today, inDays))]}`;
  return `בעוד ${inDays} ימים`;
}

/**
 * The page the app opens on (can be turned off in Settings): the poster
 * animation, who has the kids today, the next handover and what's coming up
 * this week — then one button into the calendar.
 */
export function HomeScreen() {
  const today = useStore((s) => s.today);
  const overrides = useStore((s) => s.overrides);
  const holidayPrefs = useStore((s) => s.prefs.holidays);
  const birthdays = useStore((s) => s.birthdays);
  const setHomeOpen = useStore((s) => s.setHomeOpen);
  const events = useVisibleEvents();
  const name = useName();

  const owner = ownerOf(today, overrides);
  const next = nextHandover(today, overrides);
  const hol = holidaysOn(today, holidayPrefs)[0];
  const { d, m } = parseKey(today);

  const coming = useMemo(() => {
    const week = Array.from({ length: 7 }, (_, i) => ({ key: addDays(today, i), inMonth: true }));
    const bdays = birthdaysByDay(birthdays, week[0].key, week[6].key);
    return weekStrip(week, events, bdays, holidayPrefs, overrides).slice(0, 3);
  }, [today, events, birthdays, holidayPrefs, overrides]);

  const enter = () => {
    haptic.tap();
    setHomeOpen(false);
  };

  return (
    <motion.div className="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -28 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
      <div className="home-brand">לוח ראות</div>

      <div className="home-hero">
        <HeroArt />
      </div>

      <motion.div className="home-body" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2, duration: 0.45, ease: 'easeOut' }}>
        <div className="home-today">
          <span className="ht-label">היום אצל</span>
          <span className={`ht-name o-${owner}`}>{name(owner)}</span>
        </div>
        <div className="ht-date">
          יום {WEEKDAYS_HE[weekday(today)]}, {d} ב{MONTHS_HE[m]}
          {hol ? ` · ${hol.short}` : ''}
        </div>

        {next && (
          <div className={`home-next o-${next.to}`}>
            <span className="hn-house">
              <IconHome size={16} />
            </span>
            <span>
              {whenLabel(today, next.inDays)} עוברים ל<b>{name(next.to)}</b>
            </span>
          </div>
        )}

        {coming.length > 0 && (
          <div className="home-week">
            {coming.map((it) => (
              <span key={it.key} className={`hw-chip k-${it.kind}`}>
                <i>{it.icon}</i>
                <b>{it.text}</b>
                <small>{it.when}</small>
              </span>
            ))}
          </div>
        )}
      </motion.div>

      <motion.button className="home-cta" onClick={enter} initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.35, duration: 0.45, ease: 'easeOut' }}>
        ללוח החודש
        <IconChevronLeft size={20} />
      </motion.button>
    </motion.div>
  );
}
