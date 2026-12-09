import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Meteor } from 'meteor/meteor';
import { Tracker } from 'meteor/tracker';
import {
  MAX_RELATION_IDS,
  relationLabelsMethodName,
  relationSearchMethodName,
  type RelationOption,
} from '../shared/relation';

/*
 * Labels of many2one values. Ids are collected for a tick and fetched in one
 * call per relation, so a list of 80 rows makes one request. Labels older than
 * LABEL_TTL_MS are still shown but fetched again (a renamed record updates), a
 * failed fetch is retried after RETRY_MS, and the cache is emptied when the
 * logged-in user changes (another user may see other records).
 */

const LABEL_TTL_MS = 60_000;
const RETRY_MS = 10_000;

type Entry = { label: string; at: number } | { missing: true; at: number } | { failed: true; at: number };

const cache = new Map<string, Map<string, Entry>>();
const pending = new Map<string, Set<string>>();
const inflight = new Map<string, Set<string>>();
const listeners = new Set<() => void>();
let version = 0;
let scheduled = false;
let userWatch: { stop: () => void } | null = null;
let lastUserId: string | null | undefined;

const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

function setOf(map: Map<string, Set<string>>, relation: string) {
  let s = map.get(relation);
  if (!s) map.set(relation, (s = new Set()));
  return s;
}

function relationCache(relation: string) {
  let m = cache.get(relation);
  if (!m) cache.set(relation, (m = new Map()));
  return m;
}

/** Empties the label cache, for one relation or all; shown labels are fetched again. */
export function clearRelationLabels(relation?: string) {
  if (relation) cache.delete(relation);
  else cache.clear();
  notify();
}

// Starts once, on the first label request: clears the cache when the user changes.
function watchUser() {
  if (userWatch || typeof Meteor.userId !== 'function') return;
  // nonreactive: never tie this watcher to a computation that happens to be running.
  userWatch = Tracker.nonreactive(() => Tracker.autorun(() => {
    const uid = Meteor.userId();
    if (lastUserId !== undefined && uid !== lastUserId) {
      cache.clear();
      inflight.clear();
      Tracker.afterFlush(notify);
    }
    lastUserId = uid;
  }));
}

function flush() {
  scheduled = false;
  for (const [relation, idSet] of pending) {
    pending.delete(relation);
    const ids = Array.from(idSet);
    const flying = setOf(inflight, relation);
    ids.forEach((id) => flying.add(id));
    for (let i = 0; i < ids.length; i += MAX_RELATION_IDS) {
      const chunk = ids.slice(i, i + MAX_RELATION_IDS);
      const done = () => chunk.forEach((id) => inflight.get(relation)?.delete(id));
      Meteor.callAsync(relationLabelsMethodName(relation), chunk)
        .then((options: RelationOption[]) => {
          done();
          const m = relationCache(relation);
          const at = Date.now();
          const found = new Set<string>();
          for (const o of options) {
            m.set(o.id, { label: o.label, at });
            found.add(o.id);
          }
          for (const id of chunk) if (!found.has(id)) m.set(id, { missing: true, at });
          notify();
        })
        .catch(() => {
          done();
          // Keep a label we already had; otherwise retry later instead of showing "(unknown)" for good.
          const m = relationCache(relation);
          const at = Date.now();
          for (const id of chunk) {
            const old = m.get(id);
            if (old && 'label' in old) m.set(id, { ...old, at: at - LABEL_TTL_MS + RETRY_MS });
            else m.set(id, { failed: true, at });
          }
          notify();
          // Render again once the retry is due, so the label is asked for again.
          setTimeout(notify, RETRY_MS + 50);
        });
    }
  }
}

function request(relation: string, id: string) {
  watchUser();
  if (inflight.get(relation)?.has(id)) return;
  setOf(pending, relation).add(id);
  if (!scheduled) {
    scheduled = true;
    setTimeout(flush, 0);
  }
}

function isStale(entry: Entry, now: number) {
  return 'failed' in entry ? now - entry.at > RETRY_MS : now - entry.at > LABEL_TTL_MS;
}

/** Remembers a label the picker already knows, so it shows without a round trip. */
export function rememberRelationLabel(relation: string, option: RelationOption) {
  relationCache(relation).set(option.id, { label: option.label, at: Date.now() });
  notify();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * Label of one many2one value: undefined while loading (or after a failed fetch,
 * until the retry), null if the record doesn't exist or can't be read.
 */
export function useRelationLabel(relation: string | undefined, id: unknown): string | null | undefined {
  useSyncExternalStore(subscribe, () => version, () => version);
  if (!relation || typeof id !== 'string' || id === '') return null;
  const entry = relationCache(relation).get(id);
  if (!entry || isStale(entry, Date.now())) request(relation, id);
  if (!entry || 'failed' in entry) return undefined;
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
          const at = Date.now();
          for (const o of res) relationCache(relation).set(o.id, { label: o.label, at });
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
          onBlur={() => {
            // Leaving without picking (Tab, click elsewhere) puts the current label back.
            setOpen(false);
            setText(null);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.max(0, Math.min(a + 1, options.length - 1)));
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
        <ul className="mdv-m2o-menu" role="listbox" onMouseDown={(e) => e.preventDefault()} id={listId}>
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
        <ul className="mdv-m2o-menu" role="listbox" onMouseDown={(e) => e.preventDefault()}>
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
