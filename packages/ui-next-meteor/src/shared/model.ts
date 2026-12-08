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
  /** Document key in Mongo. */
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
}

export interface ModelDef {
  /** Technical name, e.g. `res.partner`. Used to name the method and publication. */
  name: string;
  /** Display name, e.g. `Contacts`. */
  label?: string;
  fields: ReadonlyArray<FieldDef>;
}

export function defineModel<const M extends ModelDef>(model: M): M {
  const seen = new Set<string>();
  for (const field of model.fields) {
    if (!field.name || field.name.startsWith('$')) {
      throw new Error(`ui-next: invalid field name "${field.name}" in model ${model.name}`);
    }
    if (seen.has(field.name)) {
      throw new Error(`ui-next: duplicate field "${field.name}" in model ${model.name}`);
    }
    seen.add(field.name);
    if (field.type === 'selection' && !field.selection?.length) {
      throw new Error(`ui-next: selection field "${field.name}" needs a selection list`);
    }
  }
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
