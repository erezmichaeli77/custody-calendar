import { motion, useDragControls, type PanInfo } from 'motion/react';
import type { ReactNode } from 'react';
import { IconX } from './Icons';

/**
 * Bottom sheet with drag-to-dismiss (drag the handle or header).
 * Rendered by <SheetHost/>; `onClose` pops it from the sheet stack.
 */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
  accent,
  tall,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  accent?: 'araz' | 'hila' | null;
  tall?: boolean;
}) {
  const controls = useDragControls();

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 600) onClose();
  };

  return (
    <div className="sheet-layer">
      <motion.div
        className="sheet-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.div
        className={`sheet ${tall ? 'sheet-tall' : ''} ${accent ? `accent-${accent}` : ''}`}
        role="dialog"
        aria-modal="true"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 34, stiffness: 380, mass: 0.9 }}
        drag="y"
        dragListener={false}
        dragControls={controls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={onDragEnd}
      >
        <div className="sheet-grip" onPointerDown={(e) => controls.start(e)}>
          <span />
        </div>
        {(title || subtitle) && (
          <header className="sheet-head" onPointerDown={(e) => controls.start(e)}>
            <div className="sheet-titles">
              {title && <h2>{title}</h2>}
              {subtitle && <div className="sheet-sub">{subtitle}</div>}
            </div>
            <button className="icon-btn ghost" onClick={onClose} aria-label="סגור">
              <IconX size={20} />
            </button>
          </header>
        )}
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </motion.div>
    </div>
  );
}
