import { validateActionDefs, type ActionDef } from './actions';
import { AGGREGATORS, type Aggregator } from './aggregates';
import { isValidFieldPath, pathsOverlap } from './path';

/**
 * A model describes a collection the way an Odoo model does: a technical name
 * plus a list of typed fields. Both client and server components read it, so
 * define it once in a shared file (e.g. `imports/api/partners.ts`).
 */

export type FieldType =
  | 'char'
  | 'text'
  | 'integer'
  | 'float'
  | 'monetary'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'selection';

export interface FieldDef {
  /**
   * Document key in Mongo. May be a dotted path into an embedded document,
   * e.g. `profile.name` (no array indexes, and no two fields where one is the
   * parent of the other).
   */
  name: string;
  type: FieldType;
  /** Human label; defaults to a title-cased `name`. */
  label?: string;
  /**
   * Whether clients may filter on this field. Fields that are not searchable
   * are rejected by the server, so hidden or secret fields can't be probed.
   */
  searchable?: boolean;
  /** Whether clients may sort on this field. */
  sortable?: boolean;
  /** For `selection` fields: [value, label] pairs. */
  selection?: ReadonlyArray<readonly [string, string]>;
  /**
   * Numeric fields only: total shown in group rows and the list footer
   * (Odoo's `aggregator`). Computed on the server over the whole search.
   */
  aggregate?: Aggregator;
  /**
   * Whether the form view may change this field. The server's write and create
   * methods reject every other key, so read-only and secret fields can't be set.
   */
  editable?: boolean;
  /** The form refuses to save while this field is empty (checked on the server too). */
  required?: boolean;
  /** Value for new records: a constant, or a function called when the form opens. */
  default?: unknown | (() => unknown);
  /** Longest text the server accepts. Default 1,000 for `char`, 100,000 for `text`. */
  maxLength?: number;
}

export interface ModelDef {
  /** Technical name, e.g. `res.partner`. Used to name the method and publication. */
  name: string;
  /** Display name, e.g. `Contacts`. */
  label?: string;
  fields: ReadonlyArray<FieldDef>;
  /** Actions on selected records, shown in the list's selection bar. */
  actions?: ReadonlyArray<ActionDef>;
}

export function defineModel(model: ModelDef): ModelDef {
  const seen = new Set<string>();
  for (const field of model.fields) {
    if (!isValidFieldPath(field.name)) {
      throw new Error(`meteor-data-views: invalid field name "${field.name}" in model ${model.name}`);
    }
    if (seen.has(field.name)) {
      throw new Error(`meteor-data-views: duplicate field "${field.name}" in model ${model.name}`);
    }
    for (const other of seen) {
      if (pathsOverlap(other, field.name)) {
        throw new Error(
          `meteor-data-views: fields "${other}" and "${field.name}" overlap in model ${model.name}; declare one or the other`,
        );
      }
    }
    seen.add(field.name);
    if (field.type === 'selection' && !field.selection?.length) {
      throw new Error(`meteor-data-views: selection field "${field.name}" needs a selection list`);
    }
    if (field.aggregate !== undefined) {
      if (!AGGREGATORS.includes(field.aggregate)) {
        throw new Error(`meteor-data-views: unknown aggregate "${field.aggregate}" on field "${field.name}"`);
      }
      if (!['integer', 'float', 'monetary'].includes(field.type)) {
        throw new Error(`meteor-data-views: field "${field.name}" must be numeric to aggregate`);
      }
    }
    if (field.name === '_id' && field.editable) {
      throw new Error(`meteor-data-views: _id can't be editable in model ${model.name}`);
    }
  }
  validateActionDefs(model.name, model.actions);
  return model;
}

export function fieldLabel(field: FieldDef): string {
  if (field.label) return field.label;
  return field.name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_.]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function getField(model: ModelDef, name: string): FieldDef | undefined {
  return model.fields.find((f) => f.name === name);
}

export function searchableFields(model: ModelDef): FieldDef[] {
  return model.fields.filter((f) => f.searchable);
}

export function sortableFields(model: ModelDef): FieldDef[] {
  return model.fields.filter((f) => f.sortable);
}

export function editableFields(model: ModelDef): FieldDef[] {
  return model.fields.filter((f) => f.editable);
}
