import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Meteor } from 'meteor/meteor';
import {
  MAX_RELATION_IDS,
  relationLabelsMethodName,
  relationSearchMethodName,
  type RelationOption,
} from '../shared/relation';

/*
 * Labels of many2one values. Ids are collected for a tick and fetched in one
 * call per relation, then cached for the page's lifetime, so a list of 80 rows
 * makes one request.
 */

type Entry = { label: string } | { missing: true };

const cache = new Map<string, Map<string, Entry>>();
const pending = new Map<string, Set<string>>();
const listeners = new Set<() => void>();
let version = 0;
let scheduled = false;

const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

function relationCache(relation: string) {
  let m = cache.get(relation);
  if (!m) cache.set(relation, (m = new Map()));
  return m;
}

function flush() {
  scheduled = false;
  for (const [relation, idSet] of pending) {
    pending.delete(relation);
    const ids = Array.from(idSet);
    for (let i = 0; i < ids.length; i += MAX_RELATION_IDS) {
      const chunk = ids.slice(i, i + MAX_RELATION_IDS);
      Meteor.callAsync(relationLabelsMethodName(relation), chunk)
        .then((options: RelationOption[]) => {
          const m = relationCache(relation);
          const found = new Set<string>();
          for (const o of options) {
            m.set(o.id, { label: o.label });
            found.add(o.id);
          }
          for (const id of chunk) if (!found.has(id)) m.set(id, { missing: true });
          notify();
        })
        .catch(() => {
          const m = relationCache(relation);
          for (const id of chunk) if (!m.has(id)) m.set(id, { missing: true });
          notify();
        });
    }
  }
}

function request(relation: string, id: string) {
  if (relationCache(relation).has(id)) return;
  let set = pending.get(relation);
  if (!set) pending.set(relation, (set = new Set()));
  set.add(id);
  if (!scheduled) {
    scheduled = true;
    setTimeout(flush, 0);
  }
}

/** Remembers a label the picker already knows, so it shows without a round trip. */
export function rememberRelationLabel(relation: string, option: RelationOption) {
  relationCache(relation).set(option.id, { label: option.label });
  notify();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Label of one many2one value: undefined while loading, null if the record can't be read. */
export function useRelationLabel(relation: string | undefined, id: unknown): string | null | undefined {
  useSyncExternalStore(subscribe, () => version, () => version);
  if (!relation || typeof id !== 'string' || id === '') return null;
  const entry = relationCache(relation).get(id);
  if (!entry) {
    request(relation, id);
    return undefined;
  }
  return 'label' in entry ? entry.label : null;
}

/** Shows a many2one value by its label. */
export function RelationLabel({ relation, id }: { relation?: string; id: unknown }) {
  const label = useRelationLabel(relation, id);
  if (typeof id !== 'string' || id === '') return null;
  if (label === undefined) return <span className="mdv-relation-loading">…</span>;
  if (label === null) return <span className="mdv-relation-missing" title={id}>(unknown)</span>;
  return <>{label}</>;
}

/** Searches a relation as the user types (debounced). */
function useRelationSearch(relation: string | undefined, text: string, open: boolean) {
  const [options, setOptions] = useState<RelationOption[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!relation || !open) return;
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      Meteor.callAsync(relationSearchMethodName(relation), { text })
        .then((res: RelationOption[]) => {
          if (cancelled) return;
          setOptions(res);
          for (const o of res) relationCache(relation).set(o.id, { label: o.label });
        })
        .catch(() => !cancelled && setOptions([]))
        .finally(() => !cancelled && setLoading(false));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [relation, text, open]);
  return { options, loading };
}

interface PickerProps {
  id: string;
  relation: string;
  invalid: boolean;
  placeholder?: string;
}

/** Odoo's many2one input: type to search, pick a record, × to clear. */
export function Many2oneInput({
  id,
  relation,
  value,
  invalid,
  required,
  placeholder,
  onChange,
}: PickerProps & { value: unknown; required: boolean; onChange: (v: string | null) => void }) {
  const label = useRelationLabel(relation, value);
  const [text, setText] = useState<string | null>(null); // null: show the label
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { options, loading } = useRelationSearch(relation, text ?? '', open);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
        setText(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const pick = (o: RelationOption) => {
    rememberRelationLabel(relation, o);
    onChange(o.id);
    setText(null);
    setOpen(false);
  };
  const shown = text ?? (typeof label === 'string' ? label : '');
  const listId = `${id}-options`;

  return (
    <div className="mdv-m2o" ref={boxRef}>
      <span className="mdv-input-wrap">
        <input
          id={id}
          className={`mdv-input${invalid ? ' is-invalid' : ''}`}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          value={shown}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, options.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && open && options[active]) {
              e.preventDefault();
              pick(options[active]);
            } else if (e.key === 'Escape') {
              setOpen(false);
              setText(null);
            }
          }}
        />
        {!required && typeof value === 'string' && value !== '' && (
          <button
            type="button"
            className="mdv-input-link mdv-m2o-clear"
            aria-label="Clear"
            title="Clear"
            onClick={() => {
              onChange(null);
              setText(null);
            }}
          >
            ×
          </button>
        )}
      </span>
      {open && (
        <ul className="mdv-m2o-menu" role="listbox" id={listId}>
          {options.map((o, i) => (
            <li
              key={o.id}
              role="option"
              aria-selected={i === active}
              className={`mdv-m2o-option${i === active ? ' is-active' : ''}${o.id === value ? ' is-selected' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
            >
              {o.label || <em>(no name)</em>}
            </li>
          ))}
          {!loading && options.length === 0 && <li className="mdv-m2o-empty">No records found</li>}
          {loading && options.length === 0 && <li className="mdv-m2o-empty">Searching…</li>}
        </ul>
      )}
    </div>
  );
}

/** Chips for a list of strings: Enter or comma adds, × or Backspace removes, optional suggestions. */
export function TagsInput({
  id,
  relation,
  value,
  invalid,
  placeholder,
  maxLength,
  onChange,
}: Omit<PickerProps, 'relation'> & {
  relation?: string;
  value: unknown;
  maxLength?: number;
  onChange: (v: string[]) => void;
}) {
  const tags = Array.isArray(value) ? (value.filter((t) => typeof t === 'string') as string[]) : [];
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const { options } = useRelationSearch(relation, text, open && !!relation);
  const suggestions = options.map((o) => o.label).filter((l) => l && !tags.includes(l));

  const add = (raw: string) => {
    const t = raw.trim();
    if (!t || tags.includes(t)) return setText('');
    onChange([...tags, t]);
    setText('');
  };
  const remove = (t: string) => onChange(tags.filter((x) => x !== t));

  return (
    <div className={`mdv-tags mdv-input${invalid ? ' is-invalid' : ''}`} onClick={() => document.getElementById(id)?.focus()}>
      {tags.map((t) => (
        <span key={t} className="mdv-tag">
          {t}
          <button type="button" className="mdv-tag-remove" aria-label={`Remove ${t}`} onClick={() => remove(t)}>
            ×
          </button>
        </span>
      ))}
      <input
        id={id}
        className="mdv-tags-input"
        value={text}
        maxLength={maxLength}
        placeholder={tags.length === 0 ? placeholder : undefined}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          if (text.trim()) add(text);
        }}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(',')) add(v.slice(0, -1));
          else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(text);
          } else if (e.key === 'Backspace' && text === '' && tags.length) {
            remove(tags[tags.length - 1]);
          }
        }}
      />
      {open && suggestions.length > 0 && (
        <ul className="mdv-m2o-menu" role="listbox">
          {suggestions.map((l) => (
            <li
              key={l}
              role="option"
              aria-selected={false}
              className="mdv-m2o-option"
              onMouseDown={(e) => {
                e.preventDefault();
                add(l);
              }}
            >
              {l}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Read-only chips. With `max`, the rest collapse into a "+N" chip (the title lists them all). */
export function TagsView({ value, max }: { value: unknown; max?: number }) {
  const tags = (Array.isArray(value) ? value.filter((t) => typeof t === 'string' && t !== '') : []) as string[];
  const shown = max !== undefined && tags.length > max ? tags.slice(0, max) : tags;
  const rest = tags.length - shown.length;
  return (
    <span className={`mdv-tags-view${max !== undefined ? ' is-compact' : ''}`} title={rest > 0 ? tags.join(', ') : undefined}>
      {shown.map((t) => (
        <span key={t} className="mdv-tag">
          {t}
        </span>
      ))}
      {rest > 0 && <span className="mdv-tag mdv-tag-more">+{rest}</span>}
    </span>
  );
}
