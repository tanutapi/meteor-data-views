import { validateActionDefs, type ActionDef } from './actions';
import { AGGREGATORS, type Aggregator } from './aggregates';
import { isValidFieldPath, pathsOverlap, getPath } from './path';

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
  | 'selection'
  /** Id of a record in another collection, shown by its label (Odoo's many2one). Needs `relation`. */
  | 'many2one'
  /** A list of strings, edited as chips (like Odoo's many2many_tags, but storing the strings). */
  | 'tags'
  /**
   * An uploaded image, stored as its file id (a string). The package doesn't store
   * files: the app's `ImageAdapter` (on <Field image={...}>) uploads and gives URLs.
   */
  | 'image';

/**
 * A field that isn't stored at its own name: the server publishes the `from`
 * paths and the client reads the value with `get`. Virtual fields can't be
 * searched, sorted or grouped. An editable virtual field needs the list
 * source's `write.handler` (and `create.handler`), which decide how to store it.
 */
export interface VirtualField {
  /** Stored paths the value is read from (published instead of the field's name). */
  from: ReadonlyArray<string>;
  /** Reads the value from a record that holds the `from` paths. */
  get: (doc: any) => unknown;
}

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
  /** Longest text the server accepts. Default 1,000 for `char`, 100,000 for `text`, 100 per tag. */
  maxLength?: number;
  /**
   * `many2one`: name of a relation registered on the server with `defineRelation`
   * (the collection to pick from). `tags`: optional, suggests the relation's labels.
   */
  relation?: string;
  /** `tags` only: most tags the server accepts. Default 200. */
  maxItems?: number;
  /** Not stored at `name`; see VirtualField. */
  virtual?: VirtualField;
  /**
   * Filter on whether the value exists, without ever sending it to the browser,
   * e.g. `services.password` ("has a password"). The field is never published,
   * accepts only the `set` / `not set` operators, and can't be edited, sorted,
   * grouped or aggregated. Needs `searchable: true`.
   */
  presenceOnly?: boolean;
  /**
   * Not stored on the record: the list source's `search[name]` turns each
   * condition into a selector on the server, e.g. "has qualification X" from
   * another collection (Odoo's computed field with a `search` method). Never
   * published; can't be editable, sortable, grouped, aggregated, virtual or
   * required. Needs `searchable: true`.
   */
  searchOnly?: boolean;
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
  // Stored paths the projection will hold, to refuse parent/child clashes.
  const stored: string[] = [];
  const addStored = (path: string, owner: string) => {
    for (const other of stored) {
      if (other !== path && pathsOverlap(other, path)) {
        throw new Error(
          `meteor-data-views: fields "${other}" and "${path}" overlap in model ${model.name}; declare one or the other (field "${owner}")`,
        );
      }
    }
    if (!stored.includes(path)) stored.push(path);
  };
  for (const field of model.fields) {
    if (!isValidFieldPath(field.name)) {
      throw new Error(`meteor-data-views: invalid field name "${field.name}" in model ${model.name}`);
    }
    if (seen.has(field.name)) {
      throw new Error(`meteor-data-views: duplicate field "${field.name}" in model ${model.name}`);
    }
    if (field.virtual) {
      const v = field.virtual;
      if (!Array.isArray(v.from) || v.from.length === 0 || typeof v.get !== 'function') {
        throw new Error(`meteor-data-views: virtual field "${field.name}" needs \`from\` paths and a \`get\` function`);
      }
      if (field.searchable || field.sortable || field.aggregate) {
        throw new Error(`meteor-data-views: virtual field "${field.name}" can't be searchable, sortable or aggregated`);
      }
      for (const path of v.from) {
        if (!isValidFieldPath(path)) {
          throw new Error(`meteor-data-views: invalid path "${path}" in virtual field "${field.name}"`);
        }
        addStored(path, field.name);
      }
    } else if (!field.searchOnly) {
      addStored(field.name, field.name);
    }
    if (field.presenceOnly) {
      if (!field.searchable || field.editable || field.sortable || field.aggregate || field.virtual || field.required) {
        throw new Error(
          `meteor-data-views: presence-only field "${field.name}" must be searchable and can't be editable, sortable, aggregated, virtual or required`,
        );
      }
    }
    if (field.searchOnly) {
      if (!field.searchable || field.editable || field.sortable || field.aggregate || field.virtual || field.required || field.presenceOnly) {
        throw new Error(
          `meteor-data-views: search-only field "${field.name}" must be searchable and can't be editable, sortable, aggregated, virtual, required or presence-only`,
        );
      }
    }
    if (field.type === 'image' && (field.searchable || field.sortable)) {
      throw new Error(`meteor-data-views: image field "${field.name}" can't be searchable or sortable`);
    }
    if (field.type === 'many2one' && !field.relation) {
      throw new Error(`meteor-data-views: many2one field "${field.name}" needs a relation`);
    }
    if (field.relation !== undefined && field.type !== 'many2one' && field.type !== 'tags') {
      throw new Error(`meteor-data-views: only many2one and tags fields take a relation ("${field.name}")`);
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
  // A virtual name that is also a stored path would be confusing; refuse it.
  for (const field of model.fields) {
    if (field.virtual && stored.some((p) => pathsOverlap(p, field.name)) && !field.virtual.from.includes(field.name)) {
      throw new Error(`meteor-data-views: virtual field "${field.name}" overlaps a stored field in model ${model.name}`);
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

/** A field's value in a record: the embedded path, or the virtual getter. */
export function readField(field: FieldDef, doc: unknown): unknown {
  if (!doc) return undefined;
  return field.virtual ? field.virtual.get(doc) : getPath(doc, field.name);
}
