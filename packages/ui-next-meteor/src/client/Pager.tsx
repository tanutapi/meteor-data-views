import React, { useEffect, useState } from 'react';

export interface PagerProps {
  offset: number;
  limit: number;
  total: number;
  /** Called with the new offset, and a new page size when the user typed a range. */
  onChange: (offset: number, limit?: number) => void;
  /** Lets the user click the range and type e.g. "81-200", like Odoo. Default true. */
  editable?: boolean;
  className?: string;
}

const fmt = new Intl.NumberFormat();

/** Parses "81-160" or "81" into an offset (and optional new limit). */
export function parsePagerRange(text: string, total: number): { offset: number; limit?: number } | null {
  const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(text.replace(/,/g, ''));
  if (!m) return null;
  const start = Math.max(1, Number(m[1]));
  const end = m[2] !== undefined ? Number(m[2]) : undefined;
  if (start > Math.max(total, 1)) return null;
  if (end !== undefined && end < start) return null;
  return { offset: start - 1, limit: end !== undefined ? end - start + 1 : undefined };
}

/** Odoo pager: "1-80 / 5,000" with previous / next buttons that wrap around. */
export function Pager({ offset, limit, total, onChange, editable = true, className }: PagerProps) {
  const [editing, setEditing] = useState(false);
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + limit, total);
  const label = `${fmt.format(first)}-${fmt.format(last)}`;
  const [draft, setDraft] = useState(label);
  useEffect(() => setDraft(label), [label]);

  if (total <= 0) return null;

  // Odoo wraps around: "previous" on the first page jumps to the last one.
  const lastPageOffset = Math.max(0, Math.floor((total - 1) / limit) * limit);
  const prev = () => onChange(offset === 0 ? lastPageOffset : Math.max(0, offset - limit));
  const next = () => onChange(offset + limit >= total ? 0 : offset + limit);

  const commit = () => {
    setEditing(false);
    const parsed = parsePagerRange(draft, total);
    if (parsed) onChange(parsed.offset, parsed.limit);
  };

  return (
    <div className={`uin-pager${className ? ` ${className}` : ''}`}>
      <span className="uin-pager-value">
        {editing ? (
          <input
            autoFocus
            className="uin-pager-input"
            value={draft}
            size={Math.max(draft.length, 3)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') {
                setDraft(label);
                setEditing(false);
              }
            }}
          />
        ) : (
          <span
            className={editable ? 'uin-pager-range is-editable' : 'uin-pager-range'}
            onClick={() => editable && setEditing(true)}
          >
            {label}
          </span>
        )}
        <span className="uin-pager-total"> / {fmt.format(total)}</span>
      </span>
      <span className="uin-btn-group">
        <button type="button" className="uin-btn" aria-label="Previous" onClick={prev} disabled={total <= limit}>
          ‹
        </button>
        <button type="button" className="uin-btn" aria-label="Next" onClick={next} disabled={total <= limit}>
          ›
        </button>
      </span>
    </div>
  );
}
