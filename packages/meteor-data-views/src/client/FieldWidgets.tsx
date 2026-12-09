import React, { useEffect, useState } from 'react';
import type { FieldDef } from '../shared/model';
import { formatValue } from '../shared/format';
import { Many2oneInput, RelationLabel, TagsInput, TagsView } from './relation';
import { ImageInput, type ImageAdapter } from './ImageInput';

/** `password` hides what is typed (for action params; a form shows dots when read-only). */
export type FieldWidgetName = 'email' | 'phone' | 'url' | 'radio' | 'password';

export interface FieldWidgetProps {
  id: string;
  field: FieldDef;
  value: unknown;
  readonly: boolean;
  required: boolean;
  invalid: boolean;
  widget?: FieldWidgetName;
  placeholder?: string;
  onChange: (value: unknown) => void;
  /** The input holds text that isn't a valid value yet (e.g. "12a" in a number). */
  onInputError: (bad: boolean) => void;
  /** `image` fields: uploads files and gives their URLs. */
  image?: ImageAdapter;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date -> value of <input type="date"> (local day). */
export function toDateInput(v: unknown): string {
  if (!(v instanceof Date) || Number.isNaN(v.getTime())) return '';
  return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
}

/** Date -> value of <input type="datetime-local">. */
export function toDateTimeInput(v: unknown): string {
  if (!(v instanceof Date) || Number.isNaN(v.getTime())) return '';
  return `${toDateInput(v)}T${pad(v.getHours())}:${pad(v.getMinutes())}`;
}

/** Parses what the user typed in a number field; accepts thousands separators. */
export function parseNumberInput(text: string, integer: boolean): number | null | 'invalid' {
  const t = text.trim().replace(/[,\s]/g, '');
  if (t === '') return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return 'invalid';
  const n = Number(t);
  if (!Number.isFinite(n) || (integer && !Number.isSafeInteger(n))) return 'invalid';
  return n;
}

function linkFor(widget: FieldWidgetName | undefined, value: string): string | null {
  if (!value) return null;
  if (widget === 'email') return `mailto:${value}`;
  if (widget === 'phone') return `tel:${value.replace(/[^\d+]/g, '')}`;
  if (widget === 'url') return /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return null;
}

/** The input for one field, by type, following Odoo's field widgets. */
export function FieldWidget(props: FieldWidgetProps) {
  const { id, field, value, readonly, required, invalid, widget, placeholder, onChange } = props;
  const cls = `mdv-input${invalid ? ' is-invalid' : ''}`;

  if (field.type === 'image') {
    return <ImageInput id={id} value={value} adapter={props.image} readonly={readonly} invalid={invalid} onChange={onChange} />;
  }

  if (readonly) {
    if (widget === 'password') {
      return (
        <span id={id} className="mdv-field-readonly">
          {value ? '••••••••' : ''}
        </span>
      );
    }
    if (field.type === 'many2one') {
      return (
        <span id={id} className="mdv-field-readonly">
          <RelationLabel relation={field.relation} id={value} />
        </span>
      );
    }
    if (field.type === 'tags') {
      return (
        <span id={id} className="mdv-field-readonly">
          <TagsView value={value} />
        </span>
      );
    }
    if (field.type === 'boolean') {
      return <input id={id} type="checkbox" className="mdv-checkbox" checked={!!value} disabled readOnly />;
    }
    const text = formatValue(field, value);
    const href = typeof value === 'string' ? linkFor(widget, value) : null;
    return (
      <span id={id} className="mdv-field-readonly">
        {href ? (
          <a href={href} target={widget === 'url' ? '_blank' : undefined} rel="noreferrer">
            {text}
          </a>
        ) : (
          text
        )}
      </span>
    );
  }

  switch (field.type) {
    case 'many2one':
      return (
        <Many2oneInput
          id={id}
          relation={field.relation!}
          value={value}
          invalid={invalid}
          required={required}
          placeholder={placeholder}
          onChange={onChange}
        />
      );
    case 'tags':
      return (
        <TagsInput
          id={id}
          relation={field.relation}
          value={value}
          invalid={invalid}
          placeholder={placeholder}
          maxLength={field.maxLength}
          onChange={onChange}
        />
      );
    case 'boolean':
      return (
        <input
          id={id}
          type="checkbox"
          className="mdv-checkbox"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case 'selection':
      if (widget === 'radio') {
        return (
          <div className={`mdv-radio-group${invalid ? ' is-invalid' : ''}`} role="radiogroup" id={id}>
            {field.selection!.map(([v, l]) => (
              <label key={v} className="mdv-radio">
                <input type="radio" name={id} checked={value === v} onChange={() => onChange(v)} /> {l}
              </label>
            ))}
          </div>
        );
      }
      return (
        <select id={id} className={cls} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          {(!required || value == null || value === '') && <option value="">{placeholder ?? ''}</option>}
          {field.selection!.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      );
    case 'text':
      return (
        <textarea
          id={id}
          className={`${cls} mdv-textarea`}
          rows={3}
          value={(value as string) ?? ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'integer':
    case 'float':
    case 'monetary':
      return <NumberInput {...props} className={cls} />;
    case 'date':
    case 'datetime': {
      const isDate = field.type === 'date';
      return (
        <input
          id={id}
          type={isDate ? 'date' : 'datetime-local'}
          className={cls}
          value={isDate ? toDateInput(value) : toDateTimeInput(value)}
          onChange={(e) => {
            const s = e.target.value;
            if (!s) return onChange(null);
            // Dates are stored at local midnight, like the list's date filters.
            const d = isDate ? new Date(`${s}T00:00`) : new Date(s);
            if (!Number.isNaN(d.getTime())) onChange(d);
          }}
        />
      );
    }
    default: {
      const text = (value as string) ?? '';
      const href = linkFor(widget, text);
      return (
        <span className="mdv-input-wrap">
          <input
            id={id}
            type={
              widget === 'email'
                ? 'email'
                : widget === 'phone'
                  ? 'tel'
                  : widget === 'url'
                    ? 'url'
                    : widget === 'password'
                      ? 'password'
                      : 'text'
            }
            autoComplete={widget === 'password' ? 'new-password' : undefined}
            className={cls}
            value={text}
            placeholder={placeholder}
            maxLength={field.maxLength}
            onChange={(e) => onChange(e.target.value)}
          />
          {href && (
            <a
              className="mdv-input-link"
              href={href}
              target={widget === 'url' ? '_blank' : undefined}
              rel="noreferrer"
              title={widget === 'email' ? 'Send an email' : widget === 'phone' ? 'Call' : 'Open link'}
              tabIndex={-1}
            >
              {widget === 'email' ? '✉' : widget === 'phone' ? '☏' : '↗'}
            </a>
          )}
        </span>
      );
    }
  }
}

/**
 * Number input: shows the formatted value ("1,234.50") and the raw number while
 * focused. Text that isn't a number marks the field invalid instead of being lost.
 */
function NumberInput({ id, field, value, invalid, placeholder, onChange, onInputError, className }: FieldWidgetProps & { className: string }) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState('');
  const integer = field.type === 'integer';

  // Follow outside changes (discard, live updates) while not typing.
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (focused || (bad && invalid)) return;
    setText(typeof value === 'number' ? String(value) : '');
    setBad(false);
  }, [value, focused, bad, invalid]);

  return (
    <input
      id={id}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      className={`${className} mdv-input-number`}
      placeholder={placeholder}
      value={focused || (bad && invalid) ? text : formatValue(field, value)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseNumberInput(e.target.value, integer);
        const invalid = n === 'invalid';
        setBad(invalid);
        onInputError(invalid);
        if (!invalid) onChange(n);
      }}
    />
  );
}
