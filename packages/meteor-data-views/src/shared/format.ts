import type { FieldDef } from './model';

const num = (digits: number) =>
  new Intl.NumberFormat(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Display text for a cell, following Odoo's widgets for each field type. */
export function formatValue(field: FieldDef, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  switch (field.type) {
    case 'monetary':
    case 'float':
      return typeof value === 'number' ? num(2).format(value) : String(value);
    case 'integer':
      return typeof value === 'number' ? num(0).format(value) : String(value);
    case 'boolean':
      return value ? 'Yes' : 'No';
    case 'selection':
      return field.selection?.find(([v]) => v === value)?.[1] ?? String(value);
    case 'image':
      // A file id means nothing to read; lists can show a thumbnail with a column `render`.
      return '';
    case 'tags':
      return Array.isArray(value) ? value.filter((t) => t !== null && t !== '').join(', ') : String(value);
    case 'date':
      return value instanceof Date ? value.toLocaleDateString() : String(value);
    case 'datetime':
      return value instanceof Date
        ? value.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
        : String(value);
    default:
      return String(value);
  }
}

export function isNumericField(field: FieldDef): boolean {
  return field.type === 'integer' || field.type === 'float' || field.type === 'monetary';
}
