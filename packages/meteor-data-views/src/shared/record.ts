import { fieldLabel, getField, type FieldDef, type ModelDef } from './model';

/**
 * Checks for the form view's write and create methods. The client runs them to
 * show errors early; the server runs them again and trusts nothing else.
 */

export type RecordValues = Record<string, unknown>;

export interface WriteParams {
  id: string;
  /** Changed fields only. `null` clears a field. */
  values: RecordValues;
}

export interface CreateParams {
  values: RecordValues;
}

/** A value problem on one field, e.g. a required field left empty. */
export interface FieldError {
  field: string;
  message: string;
}

export class RecordError extends Error {
  constructor(public readonly errors: FieldError[]) {
    super(errors.map((e) => e.message).join('; '));
    this.name = 'RecordError';
  }
}

const MAX_KEYS = 200;
const DEFAULT_MAX = { char: 1000, text: 100000 } as const;
const DEFAULT_TAG_MAX = 100;
const DEFAULT_MAX_TAGS = 200;

export function writeMethodName(model: ModelDef) {
  return `mdv.${model.name}.write`;
}

export function createMethodName(model: ModelDef) {
  return `mdv.${model.name}.create`;
}

/** Odoo's notion of "not set": null, undefined, an empty or blank string, an empty list. */
export function isEmptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** Type-checks one value for a field. `null` (clear) is always allowed here; `required` is checked separately. */
export function checkFieldValue(field: FieldDef, value: unknown): unknown {
  const bad = (what: string): never => {
    throw new RecordError([{ field: field.name, message: `${fieldLabel(field)}: ${what}` }]);
  };
  if (value === null) return null;
  switch (field.type) {
    case 'char':
    case 'text': {
      if (typeof value !== 'string') return bad('expected text');
      const max = field.maxLength ?? DEFAULT_MAX[field.type];
      if (value.length > max) return bad(`at most ${max} characters`);
      return value;
    }
    case 'selection':
      if (typeof value !== 'string' || !field.selection!.some(([v]) => v === value)) return bad('unknown value');
      return value;
    case 'image':
      // A file id from the app's upload; the app's write handler checks the file.
      if (typeof value !== 'string' || value === '' || value.length > 200) return bad('expected an uploaded image');
      return value;
    case 'many2one':
      // Whether the id exists (and may be picked) is checked by the server's relation.
      if (typeof value !== 'string' || value === '' || value.length > 200) return bad('expected a record');
      return value;
    case 'tags': {
      if (!Array.isArray(value)) return bad('expected a list');
      const max = field.maxItems ?? DEFAULT_MAX_TAGS;
      const maxLen = field.maxLength ?? DEFAULT_TAG_MAX;
      const out: string[] = [];
      for (const tag of value) {
        if (typeof tag !== 'string') return bad('expected text tags');
        const t = tag.trim();
        if (t === '') continue;
        if (t.length > maxLen) return bad(`tags of at most ${maxLen} characters`);
        if (!out.includes(t)) out.push(t);
      }
      if (out.length > max) return bad(`at most ${max} tags`);
      return out;
    }
    case 'integer':
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) return bad('expected a whole number');
      return value;
    case 'float':
    case 'monetary':
      if (typeof value !== 'number' || !Number.isFinite(value)) return bad('expected a number');
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') return bad('expected true or false');
      return value;
    case 'date':
    case 'datetime': {
      const d = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
      if (!d || Number.isNaN(d.getTime())) return bad('expected a date');
      return d;
    }
  }
  return bad('unsupported field type');
}

/**
 * Validates values sent by a client. Every key must be an `editable` field of the
 * model; values are type-checked and returned as a clean object. Throws
 * RecordError listing every problem.
 */
export function sanitizeValues(model: ModelDef, values: unknown): RecordValues {
  if (!isPlainObject(values)) throw new RecordError([{ field: '', message: 'values must be an object' }]);
  const keys = Object.keys(values);
  if (keys.length > MAX_KEYS) throw new RecordError([{ field: '', message: 'too many fields' }]);
  const out: RecordValues = {};
  const errors: FieldError[] = [];
  for (const key of keys) {
    const field = getField(model, key);
    if (!field || !field.editable) {
      errors.push({ field: key, message: `field "${key}" is not editable` });
      continue;
    }
    try {
      out[key] = checkFieldValue(field, values[key]);
    } catch (e) {
      if (e instanceof RecordError) errors.push(...e.errors);
      else throw e;
    }
  }
  if (errors.length) throw new RecordError(errors);
  return out;
}

/** Required fields that are empty in `record`. */
export function missingRequired(model: ModelDef, record: RecordValues, onlyKeys?: string[]): FieldError[] {
  return model.fields
    .filter((f) => f.required && (!onlyKeys || onlyKeys.includes(f.name)) && isEmptyValue(record[f.name]))
    .map((f) => ({ field: f.name, message: `${fieldLabel(f)} is required` }));
}

/** Values of a new record: each field's `default` (functions are called). */
export function defaultValues(model: ModelDef): RecordValues {
  const out: RecordValues = {};
  for (const f of model.fields) {
    if (f.default === undefined) continue;
    out[f.name] = typeof f.default === 'function' ? (f.default as () => unknown)() : f.default;
  }
  return out;
}

/** Compares two field values the way the form decides whether a field changed. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (isEmptyValue(a) && isEmptyValue(b)) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  return Object.is(a, b);
}
