import { useEffect, useState } from 'react';
import { type MonthRef, MONTHS_HE } from '../lib/dates';
import { renderMonthImage, shareImage } from '../lib/monthImage';
import { haptic } from '../lib/native';
import { useStore } from '../lib/store';
import { Toggle } from './Chrome';
import { IconShare } from './Icons';
import { Sheet } from './Sheet';

/** Preview of the month picture + share button (WhatsApp, Gmail, Photos…). */
export function ShareSheet({ month }: { month: MonthRef }) {
  const close = useStore((s) => s.closeSheet);
  const toast = useStore((s) => s.toast);
  const overrides = useStore((s) => s.overrides);
  const names = useStore((s) => s.names);
  const holidays = useStore((s) => s.prefs.holidays);
  const events = useStore((s) => s.events);
  const birthdays = useStore((s) => s.birthdays);
  const [withExtras, setWithExtras] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setUrl(null);
    renderMonthImage(month, overrides, names, holidays, withExtras ? { events, birthdays } : null)
      .then((c) => alive && setUrl(c.toDataURL('image/png')))
      .catch((e) => toast(`יצירת התמונה נכשלה: ${e?.message ?? e}`, 'error'));
    return () => {
      alive = false;
    };
  }, [month, overrides, names, holidays, withExtras, events, birthdays, toast]);

  const share = async () => {
    if (!url) return;
    setBusy(true);
    try {
      const r = await shareImage(url, month);
      if (r === 'downloaded') toast('התמונה נשמרה', 'success');
      if (r !== 'cancelled') haptic.success();
    } catch (e: any) {
      toast(`השיתוף נכשל: ${e?.message ?? e}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      onClose={close}
      tall
      title={`שיתוף ${MONTHS_HE[month.m]} ${month.y}`}
      subtitle={withExtras ? 'חלוקה, חגים, אירועים וימי הולדת' : 'חלוקת הימים והחגים'}
      footer={
        <button className="btn primary solid block" disabled={!url || busy} onClick={share}>
          <IconShare size={18} /> {busy ? 'פותח…' : 'שיתוף בוואטסאפ ועוד'}
        </button>
      }
    >
      <div className="set-row share-opt">
        <div className="set-label">
          <span>כולל אירועים וימי הולדת</span>
          <small>כברירת מחדל — רק החלוקה והחגים</small>
        </div>
        <div className="set-control">
          <Toggle checked={withExtras} onChange={setWithExtras} />
        </div>
      </div>
      <div className="share-preview">{url ? <img src={url} alt={`${MONTHS_HE[month.m]} ${month.y}`} /> : <div className="skeleton share-skeleton" />}</div>
    </Sheet>
  );
}
