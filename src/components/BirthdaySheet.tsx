import { useState } from 'react';
import * as api from '../lib/api';
import type { Birthday } from '../lib/api';
import { MONTHS_HE } from '../lib/dates';
import { BIRTHDAY_ICONS } from '../lib/events';
import { haptic } from '../lib/native';
import { useStore } from '../lib/store';
import { IconTrash } from './Icons';
import { Sheet } from './Sheet';
import { IconPicker } from './IconPicker';

/** Add / edit a yearly birthday. Everyone sees birthdays on the calendar. */
export function BirthdaySheet({ draft }: { draft: Partial<Birthday> }) {
  const close = useStore((s) => s.closeSheet);
  const refresh = useStore((s) => s.refresh);
  const toast = useStore((s) => s.toast);
  const isNew = !draft.id;

  const [name, setName] = useState(draft.name ?? '');
  const [day, setDay] = useState(draft.day ?? 1);
  const [month, setMonth] = useState(draft.month ?? new Date().getMonth() + 1);
  const [year, setYear] = useState(draft.year ? String(draft.year) : '');
  const [icon, setIcon] = useState(draft.icon ?? '🎂');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const yearNum = year.trim() ? Number(year) : null;
  const error = !name.trim()
    ? 'צריך שם'
    : yearNum !== null && (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > new Date().getFullYear())
      ? 'שנת לידה לא תקינה'
      : null;

  const save = async () => {
    if (error) {
      haptic.error();
      toast(error, 'error');
      return;
    }
    setBusy(true);
    try {
      await api.saveBirthday({ id: draft.id, name: name.trim(), day, month, year: yearNum, icon });
      haptic.success();
      toast(isNew ? 'יום ההולדת נוסף — כולם יראו אותו בלוח' : 'יום ההולדת עודכן', 'success');
      await refresh(true);
      close();
    } catch (e: any) {
      haptic.error();
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft.id) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    try {
      await api.deleteBirthday(draft.id);
      toast('יום ההולדת נמחק', 'success');
      await refresh(true);
      close();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      onClose={close}
      title={isNew ? 'יום הולדת חדש' : 'עריכת יום הולדת'}
      subtitle="חוזר כל שנה · כולם רואים אותו בלוח"
      footer={
        <div className="foot-actions">
          {!isNew && (
            <button className={`btn ${confirmDelete ? 'danger solid' : 'ghost danger'}`} onClick={remove} disabled={busy}>
              <IconTrash size={16} /> {confirmDelete ? 'למחוק?' : 'מחיקה'}
            </button>
          )}
          <button className="btn primary solid grow" onClick={save} disabled={busy}>
            {busy ? 'שומר…' : isNew ? 'הוספה' : 'שמירה'}
          </button>
        </div>
      }
    >
      <label className="field">
        <span>של מי</span>
        <input className="input big" autoFocus={isNew} value={name} maxLength={60} placeholder="למשל: סבתא רותי, איתן" onChange={(e) => setName(e.target.value)} />
      </label>

      <div className="field-row three">
        <label className="field">
          <span>יום</span>
          <select className="input" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>חודש</span>
          <select className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTHS_HE.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>שנת לידה</span>
          <input className="input ltr" inputMode="numeric" placeholder="לא חובה" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      <p className="fine left">עם שנת לידה האפליקציה תציג גם את הגיל.</p>

      <div className="field">
        <span>אייקון</span>
        <IconPicker value={icon} onChange={setIcon} icons={BIRTHDAY_ICONS} />
      </div>
    </Sheet>
  );
}
