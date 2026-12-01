import { useEffect, useRef } from 'react';
import { ICON_GROUPS } from '../lib/events';
import { haptic } from '../lib/native';

/**
 * One swipeable row of emoji icons — compact, so the rest of the form stays
 * in view. Groups (trips, celebrations, school…) are separated by a thin line.
 */
export function IconPicker({ value, onChange, icons }: { value: string; onChange: (v: string) => void; icons?: string[] }) {
  const groups = icons ? [{ id: 'x', label: '', icons }] : ICON_GROUPS;
  const ref = useRef<HTMLDivElement>(null);

  // Bring the selected icon into view when editing an existing item
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.ip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="icon-picker" ref={ref} role="radiogroup">
      {groups.map((g, gi) => (
        <div key={g.id} className="ip-group" title={g.label}>
          {gi > 0 && <i className="ip-sep" aria-hidden="true" />}
          {g.icons.map((ic) => (
            <button
              key={ic}
              type="button"
              role="radio"
              aria-checked={value === ic}
              className={`ip ${value === ic ? 'on' : ''}`}
              onClick={() => {
                haptic.select();
                onChange(ic);
              }}
            >
              {ic}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
