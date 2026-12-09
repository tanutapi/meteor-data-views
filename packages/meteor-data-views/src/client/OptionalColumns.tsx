import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Column visibility the user chose, by field name, kept in localStorage. */
export type ColumnVisibility = Record<string, boolean>;

const storage = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // e.g. blocked by privacy settings
  }
};

function read(key: string): ColumnVisibility {
  try {
    const raw = storage()?.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Remembers which optional columns are shown, per list (`key`). */
export function useColumnVisibility(key: string): [ColumnVisibility, (field: string, visible: boolean) => void] {
  const storageKey = `mdv-columns:${key}`;
  const [state, setState] = useState<ColumnVisibility>(() => read(storageKey));
  useEffect(() => setState(read(storageKey)), [storageKey]);
  const set = useCallback(
    (field: string, visible: boolean) =>
      setState((prev) => {
        const next = { ...prev, [field]: visible };
        try {
          storage()?.setItem(storageKey, JSON.stringify(next));
        } catch {
          // storage full or unavailable: keep the choice for this session only
        }
        return next;
      }),
    [storageKey],
  );
  return [state, set];
}

export interface OptionalColumnItem {
  field: string;
  label: string;
  visible: boolean;
}

const sliders = (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" className="mdv-icon">
    <path
      fill="currentColor"
      d="M1 3h8.2a2 2 0 0 1 3.6 0H15v1.5h-2.2a2 2 0 0 1-3.6 0H1V3Zm0 4.25h2.2a2 2 0 0 1 3.6 0H15v1.5H6.8a2 2 0 0 1-3.6 0H1v-1.5Zm0 4.25h8.2a2 2 0 0 1 3.6 0H15V13h-2.2a2 2 0 0 1-3.6 0H1v-1.5Z"
    />
  </svg>
);

/**
 * The header's "optional columns" toggler (Odoo's sliders icon at the end of the
 * header). The menu is positioned on the page so the list's scroll area can't clip it.
 */
export function OptionalColumnsToggle({
  items,
  onToggle,
}: {
  items: OptionalColumnItem[];
  onToggle: (field: string, visible: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close as EventListener);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close as EventListener);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`mdv-list-optional-toggle${open ? ' is-open' : ''}`}
        aria-label="Show or hide columns"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {sliders}
      </button>
      {open && pos && (
        <div
          ref={menuRef}
          className="mdv-dropdown mdv-list-optional-menu"
          style={{ position: 'fixed', top: pos.top, right: pos.right }}
          role="menu"
        >
          {items.map((item) => (
            <label key={item.field} className="mdv-list-optional-item" role="menuitemcheckbox" aria-checked={item.visible}>
              <input type="checkbox" checked={item.visible} onChange={() => onToggle(item.field, !item.visible)} />
              {item.label}
            </label>
          ))}
        </div>
      )}
    </>
  );
}
