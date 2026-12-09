import type { Domain } from './query';
import type { FieldDef } from './model';
import { checkFieldValue, isEmptyValue, RecordError, type FieldError, type RecordValues } from './record';

/** Built-in icon names for actions (rendered as inline SVG on the client). */
export type ActionIcon = 'trash' | 'download' | 'copy' | 'check' | 'archive' | 'edit' | 'user' | 'building';

/**
 * An action on selected records, declared on the model (like Odoo's server actions
 * bound to a model). The server supplies the handler under the same `name`.
 */
export interface ActionDef {
  /** Identifier, also the handler key on the server. Letters, digits, `_` and `-`. */
  name: string;
  label: string;
  icon?: ActionIcon;
  /**
   * `menu` (default): an item in the ⚙ Actions dropdown.
   * `button`: a button next to the selection, like Odoo's list header buttons.
   */
  display?: 'menu' | 'button';
  /** Menu items with the same group sit together, separated by a divider. */
  group?: string;
  /** Shown in red, e.g. Delete. */
  danger?: boolean;
  /** Ask before running. `{count}` is replaced by the number of records; `{count:record:records}` adds the right word. */
  confirm?: string;
  /**
   * Inputs the user fills in before the action runs (a wizard, like Odoo's
   * transient models): shown in the action's dialog, checked on the client and
   * again on the server, and passed to the handler as `ctx.params`. Values are
   * never stored or published by the package.
   */
  params?: ReadonlyArray<ActionParam>;
  /**
   * Form view only: hide the action for this record, e.g. Archive on an archived
   * record. The server doesn't check it; use the handler for that.
   */
  invisible?: (values: RecordValues) => boolean;
}

/**
 * One input of an action's dialog: a scalar type, or `many2one` / `tags` with a
 * `relation` (a picker; the server checks many2one ids against the relation).
 */
export interface ActionParam
  extends Pick<FieldDef, 'name' | 'type' | 'label' | 'selection' | 'required' | 'maxLength' | 'maxItems' | 'relation' | 'default'> {
  /** Shortest text accepted (`char` and `text`). */
  minLength?: number;
  /** Must equal another param, e.g. a "Confirm password" input. */
  sameAs?: string;
  /** `password` hides what is typed; the other widgets are the form's. */
  widget?: 'password' | 'email' | 'phone' | 'url' | 'radio';
  placeholder?: string;
  /** Short help under the input. */
  help?: string;
}

const PARAM_TYPES = new Set(['char', 'text', 'integer', 'float', 'monetary', 'boolean', 'date', 'datetime', 'selection', 'many2one', 'tags']);
const PARAM_NAME = /^[A-Za-z][\w]{0,63}$/;

/** What an action runs on: explicit ids, or every record matching a search ("Select all"). */
export type ActionTarget = { ids: string[] } | { domain: Domain };

export interface ActionResult {
  /** Short text shown to the user after the action, e.g. "3 contacts updated". */
  message?: string;
  /**
   * A file the browser should download, e.g. a CSV export. For a binary file
   * such as .xlsx, send the bytes base64-encoded and set `base64: true`.
   */
  download?: { filename: string; content: string; mimeType?: string; base64?: boolean };
  /** Set to false if the list doesn't need reloading. Default true. */
  reload?: boolean;
}

export const ACTION_NAME = /^[A-Za-z][\w-]{0,63}$/;

export function validateActionDefs(modelName: string, actions: ReadonlyArray<ActionDef> = []): void {
  const seen = new Set<string>();
  for (const a of actions) {
    if (!ACTION_NAME.test(a.name)) throw new Error(`meteor-data-views: invalid action name "${a.name}" in model ${modelName}`);
    if (seen.has(a.name)) throw new Error(`meteor-data-views: duplicate action "${a.name}" in model ${modelName}`);
    seen.add(a.name);
    if (a.params !== undefined) validateActionParams(modelName, a);
  }
}

function validateActionParams(modelName: string, action: ActionDef): void {
  const where = `action "${action.name}" of model ${modelName}`;
  if (!Array.isArray(action.params)) throw new Error(`meteor-data-views: params of ${where} must be a list`);
  const names = new Set<string>();
  for (const p of action.params) {
    if (!PARAM_NAME.test(p.name)) throw new Error(`meteor-data-views: invalid param name "${p.name}" in ${where}`);
    if (names.has(p.name)) throw new Error(`meteor-data-views: duplicate param "${p.name}" in ${where}`);
    names.add(p.name);
    if (!PARAM_TYPES.has(p.type)) throw new Error(`meteor-data-views: param "${p.name}" in ${where} can't be of type ${p.type}`);
    if (p.type === 'many2one' && !p.relation) {
      throw new Error(`meteor-data-views: many2one param "${p.name}" in ${where} needs a relation`);
    }
    if (p.relation !== undefined && p.type !== 'many2one' && p.type !== 'tags') {
      throw new Error(`meteor-data-views: only many2one and tags params take a relation ("${p.name}" in ${where})`);
    }
    if (p.type === 'selection' && !p.selection?.length) {
      throw new Error(`meteor-data-views: selection param "${p.name}" in ${where} needs a selection list`);
    }
  }
  for (const p of action.params) {
    if (p.sameAs !== undefined && (!names.has(p.sameAs) || p.sameAs === p.name)) {
      throw new Error(`meteor-data-views: param "${p.name}" in ${where} has an unknown sameAs "${p.sameAs}"`);
    }
  }
}

/** Initial values of an action's dialog: each param's `default`. */
export function defaultParams(action: Pick<ActionDef, 'params'>): RecordValues {
  const out: RecordValues = {};
  for (const p of action.params ?? []) {
    if (p.default === undefined) continue;
    out[p.name] = typeof p.default === 'function' ? (p.default as () => unknown)() : p.default;
  }
  return out;
}

/**
 * Checks the values of an action's params, on the client before running and on
 * the server before the handler. Unknown keys are refused. Returns clean values
 * (empty ones as null). Throws RecordError listing every problem.
 */
export function checkActionParams(action: Pick<ActionDef, 'params'>, raw: unknown): RecordValues {
  const params = action.params ?? [];
  if (raw === undefined || raw === null) raw = {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RecordError([{ field: '', message: 'params must be an object' }]);
  }
  const input = raw as Record<string, unknown>;
  const errors: FieldError[] = [];
  for (const key of Object.keys(input)) {
    if (!params.some((p) => p.name === key)) errors.push({ field: key, message: `unknown param "${key}"` });
  }
  const out: RecordValues = {};
  for (const p of params) {
    const field = { ...p, editable: true } as FieldDef;
    const label = p.label ?? p.name;
    let v = Object.prototype.hasOwnProperty.call(input, p.name) ? input[p.name] : null;
    if (v === undefined || (typeof v === 'string' && v === '')) v = null;
    if (p.type === 'boolean' && v === null) v = false;
    try {
      v = checkFieldValue(field, v);
    } catch (e) {
      if (e instanceof RecordError) {
        errors.push(...e.errors);
        continue;
      }
      throw e;
    }
    if (p.required && isEmptyValue(v)) {
      errors.push({ field: p.name, message: `${label} is required` });
      continue;
    }
    if (p.minLength !== undefined && typeof v === 'string' && v.length < p.minLength) {
      errors.push({ field: p.name, message: `${label}: at least ${p.minLength} characters` });
      continue;
    }
    out[p.name] = v;
  }
  for (const p of params) {
    if (p.sameAs === undefined || errors.some((e) => e.field === p.name || e.field === p.sameAs)) continue;
    const a = out[p.name];
    const b = out[p.sameAs];
    if (!(a === b || (a instanceof Date && b instanceof Date && a.getTime() === b.getTime()))) {
      const other = params.find((x) => x.name === p.sameAs)!;
      errors.push({ field: p.name, message: `${p.label ?? p.name} doesn't match ${other.label ?? other.name}` });
    }
  }
  if (errors.length) throw new RecordError(errors);
  return out;
}

/** Checks that declared actions and server handlers match one to one. */
export function checkActionHandlers(
  modelName: string,
  declared: ReadonlyArray<ActionDef> = [],
  handlers: Record<string, unknown> = {},
): void {
  const names = new Set(declared.map((a) => a.name));
  for (const name of names) {
    if (!handlers[name]) throw new Error(`meteor-data-views: action "${name}" of model ${modelName} has no server handler`);
  }
  for (const name of Object.keys(handlers)) {
    if (!names.has(name)) throw new Error(`meteor-data-views: handler "${name}" is not declared in model ${modelName}.actions`);
  }
}

/**
 * Fills in `{count}` (e.g. "1,234"), and `{count:user:users}` with the singular or
 * plural word after the number ("1 user", "3 users").
 */
export function confirmText(action: Pick<ActionDef, 'confirm'>, count: number): string {
  const n = count.toLocaleString();
  return (action.confirm ?? '')
    .replace(/\{count:([^:{}]*):([^:{}]*)\}/g, (_m, one: string, many: string) => `${n} ${count === 1 ? one : many}`)
    .replace(/\{count\}/g, n);
}

/** Splits menu actions into groups, keeping the declared order. */
export function groupActions<T extends Pick<ActionDef, 'group'>>(actions: T[]): T[][] {
  const groups: T[][] = [];
  const index = new Map<string, number>();
  for (const a of actions) {
    const key = a.group ?? '';
    if (!index.has(key)) {
      index.set(key, groups.length);
      groups.push([]);
    }
    groups[index.get(key)!].push(a);
  }
  return groups;
}

export function isActionTarget(value: unknown): value is ActionTarget {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if ('ids' in v) return Array.isArray(v.ids) && v.ids.every((id) => typeof id === 'string');
  if ('domain' in v) return Array.isArray(v.domain);
  return false;
}
