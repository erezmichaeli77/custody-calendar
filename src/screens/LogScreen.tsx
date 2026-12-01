import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api';
import type { AuditEntry } from '../lib/api';
import { type Owner, ownerOf, scheduledOwner } from '../lib/custody';
import { MONTHS_HE, formatClock, formatMedium, timeAgo } from '../lib/dates';
import { eventIcon } from '../lib/events';
import { haptic } from '../lib/native';
import { useName, useStore } from '../lib/store';
import { IconEdit, IconPlus, IconRefresh, IconTrash, IconUndo } from '../components/Icons';

type Filter = 'all' | 'custody' | 'events';

export function LogScreen() {
  const log = useStore((s) => s.log);
  const logError = useStore((s) => s.logError);
  const loadLog = useStore((s) => s.loadLog);
  const serverV2 = useStore((s) => s.serverV2);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(false);

  const reload = async () => {
    setLoading(true);
    await loadLog();
    setLoading(false);
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups = useMemo(() => {
    const list = (log ?? []).filter((e) => filter === 'all' || (filter === 'custody' ? e.action === 'custody.update' : e.action.startsWith('event.')));
    const out: { day: string; items: AuditEntry[] }[] = [];
    for (const e of list) {
      const dt = new Date(e.created_at);
      const day = `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`;
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  }, [log, filter]);

  return (
    <div className="screen log-screen">
      <header className="page-head row">
        <div>
          <h1>יומן שינויים</h1>
          <p>כל שינוי נרשם בשרת — מי, מתי ומה</p>
        </div>
        <button className={`icon-btn ${loading ? 'spin' : ''}`} onClick={reload} aria-label="רענון">
          <IconRefresh size={20} />
        </button>
      </header>

      <div className="chip-row">
        {(
          [
            ['all', 'הכל'],
            ['custody', 'ימים'],
            ['events', 'אירועים'],
          ] as [Filter, string][]
        ).map(([id, label]) => (
          <button key={id} className={`chip ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>

      {!serverV2 && <div className="notice warn">השרת עדיין לא עודכן לגרסה 2 — יומן השינויים יופעל אחרי הרצת קובץ ה-SQL.</div>}
      {logError && <div className="notice warn">{logError}</div>}
      {log && groups.length === 0 && <div className="empty-state">עוד אין שינויים ביומן</div>}
      {!log && !logError && <div className="skeleton-list">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton" />)}</div>}

      {groups.map((g) => (
        <section key={g.day} className="log-group">
          <div className="log-day">{g.day}</div>
          {g.items.map((e, i) => (
            <motion.div key={e.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.2) }}>
              <LogEntry entry={e} onReverted={reload} />
            </motion.div>
          ))}
        </section>
      ))}
    </div>
  );
}

function LogEntry({ entry, onReverted }: { entry: AuditEntry; onReverted: () => void }) {
  const name = useName();
  const overrides = useStore((s) => s.overrides);
  const refresh = useStore((s) => s.refresh);
  const toast = useStore((s) => s.toast);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const isCustody = entry.action === 'custody.update';
  const changes = Array.isArray(entry.changes) ? entry.changes : [];

  const revert = async () => {
    if (!confirm) {
      haptic.tap();
      setConfirm(true);
      setTimeout(() => setConfirm(false), 4000);
      return;
    }
    setBusy(true);
    try {
      const inverse = changes
        .filter((c) => c.date && (c.from === 'araz' || c.from === 'hila'))
        .map((c) => {
          const target = c.from as Owner;
          const current = ownerOf(c.date, overrides);
          return { date: c.date as string, owner: target === scheduledOwner(c.date) ? null : target, from: current, to: target };
        });
      if (inverse.length === 0) return;
      await api.applyCustody(inverse, `שחזור שינוי מ-${formatMedium(entry.created_at.slice(0, 10))}`);
      haptic.success();
      toast('השינוי שוחזר', 'success');
      await refresh(true);
      onReverted();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  let icon = <IconEdit size={16} />;
  let title = '';
  let tone = 'custody';
  if (isCustody) {
    title = changes.length === 1 ? 'שינוי יום' : `שינוי ${changes.length} ימים`;
  } else if (entry.action === 'event.create') {
    icon = <IconPlus size={16} />;
    title = 'אירוע נוסף';
    tone = 'create';
  } else if (entry.action === 'event.update') {
    title = 'אירוע עודכן';
    tone = 'update';
  } else if (entry.action === 'event.delete') {
    icon = <IconTrash size={16} />;
    title = 'אירוע נמחק';
    tone = 'delete';
  } else if (entry.action.startsWith('birthday.')) {
    const verb = entry.action === 'birthday.create' ? 'נוסף' : entry.action === 'birthday.delete' ? 'נמחק' : 'עודכן';
    icon = entry.action === 'birthday.delete' ? <IconTrash size={16} /> : <span>🎂</span>;
    title = `יום הולדת ${verb}`;
    tone = entry.action === 'birthday.create' ? 'create' : entry.action === 'birthday.delete' ? 'delete' : 'update';
  } else if (entry.action === 'settings.update') {
    title = 'הגדרות עודכנו';
    tone = 'update';
  }

  const isBirthday = entry.action.startsWith('birthday.');
  const row = !isCustody ? (changes[0]?.after ?? changes[0]?.before) : null;
  const ev = row && !isBirthday && row.start_date ? row : null;
  const bd = row && isBirthday ? row : null;

  return (
    <article className={`log-entry t-${tone}`}>
      <div className="le-icon">{icon}</div>
      <div className="le-body">
        <div className="le-head">
          <span className="le-title">{title}</span>
          <span className="le-when" title={new Date(entry.created_at).toLocaleString('he-IL')}>
            {timeAgo(entry.created_at)} · {formatClock(entry.created_at)}
          </span>
        </div>
        <div className="le-actor">ע״י {entry.actor}</div>

        {isCustody && (
          <div className="le-changes">
            {changes.slice(0, 12).map((c, i) => (
              <div key={i} className="le-change">
                <span className="lc-date">{formatMedium(c.date)}</span>
                {c.from && <span className={`lc-owner o-${c.from} faded`}>{name(c.from)}</span>}
                <span className="lc-arrow">←</span>
                {c.to && <span className={`lc-owner o-${c.to}`}>{name(c.to)}</span>}
                {c.restored && <span className="pill">קבוע</span>}
              </div>
            ))}
            {changes.length > 12 && <div className="le-more">ועוד {changes.length - 12}…</div>}
          </div>
        )}

        {ev && (
          <div className="le-event">
            <span>{eventIcon(ev)}</span> <b>{ev.title}</b> · {formatMedium(ev.start_date)}
            {ev.end_date && ev.end_date !== ev.start_date ? ` – ${formatMedium(ev.end_date)}` : ''}
          </div>
        )}

        {bd && (
          <div className="le-event">
            <span>{bd.icon || '🎂'}</span> <b>{bd.name}</b> · {bd.day} ב{MONTHS_HE[(bd.month ?? 1) - 1]}
          </div>
        )}

        {entry.action === 'settings.update' &&
          changes.map((c, i) => (
            <div key={i} className="le-event">
              {c.from ?? '—'} ← <b>{c.to}</b>
            </div>
          ))}

        {entry.note && <div className="le-note">״{entry.note}״</div>}

        {isCustody && changes.some((c) => c.from) && (
          <button className={`le-revert ${confirm ? 'confirm' : ''}`} onClick={revert} disabled={busy}>
            <IconUndo size={14} /> {confirm ? 'ללחוץ שוב לאישור השחזור' : 'שחזר'}
          </button>
        )}
      </div>
    </article>
  );
}
