import { AnimatePresence, motion } from 'motion/react';
import { haptic } from '../lib/native';
import { type Tab, useCanEdit, useStore } from '../lib/store';
import { IconAgenda, IconCalendar, IconGrid, IconHistory, IconSettings } from './Icons';

export function BottomNav() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const canEdit = useCanEdit();

  const items: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'month', label: 'חודש', icon: <IconCalendar /> },
    { id: 'agenda', label: 'קרוב', icon: <IconAgenda /> },
    { id: 'year', label: 'שנה', icon: <IconGrid /> },
    ...(canEdit ? [{ id: 'log' as Tab, label: 'יומן שינויים', icon: <IconHistory /> }] : []),
    { id: 'settings', label: 'הגדרות', icon: <IconSettings /> },
  ];

  return (
    <nav className="bottom-nav" aria-label="ניווט">
      {items.map((it) => (
        <button
          key={it.id}
          className={`nav-item ${tab === it.id ? 'active' : ''}`}
          onClick={() => {
            if (tab !== it.id) haptic.select();
            setTab(it.id);
            window.scrollTo({ top: 0 });
          }}
          aria-current={tab === it.id ? 'page' : undefined}
        >
          {tab === it.id && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
          <span className="nav-icon">{it.icon}</span>
          <span className="nav-label">{it.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.button
            key={t.id}
            className={`toast ${t.tone}`}
            onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', damping: 26, stiffness: 380 }}
          >
            {t.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={() => {
        haptic.select();
        onChange(!checked);
      }}
    >
      <span className="switch-thumb" />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; tone?: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={`segmented ${className ?? ''}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          className={`seg ${value === o.value ? 'on' : ''} ${o.tone ?? ''}`}
          onClick={() => {
            haptic.select();
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
