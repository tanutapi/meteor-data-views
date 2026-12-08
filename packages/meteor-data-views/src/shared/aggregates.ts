import type { FieldDef, ModelDef } from './model';

/**
 * Aggregates shown in group rows and the list footer, like Odoo's
 * `aggregator="sum"` on a field. Only numeric fields can declare one.
 */
export type Aggregator = 'sum' | 'avg' | 'min' | 'max';

export const AGGREGATORS: ReadonlyArray<Aggregator> = ['sum', 'avg', 'min', 'max'];

/** Aggregate values by field name; `null` when no record had a number. */
export type Aggregates = Record<string, number | null>;

export function aggregateFields(model: ModelDef): FieldDef[] {
  return model.fields.filter((f) => !!f.aggregate);
}

// Accumulator keys are positional (a0, a1, ...) so field names never reach
// Mongo as keys of $group.
const key = (i: number, suffix = '') => `a${i}${suffix}`;
const numberOr = (path: string, otherwise: unknown) => ({ $cond: [{ $isNumber: path }, path, otherwise] });

/** `$group` accumulators over records. */
export function aggregateAccumulators(model: ModelDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  aggregateFields(model).forEach((f, i) => {
    const path = '$' + f.name;
    switch (f.aggregate) {
      case 'sum':
      case 'avg':
        out[key(i)] = { $sum: numberOr(path, 0) };
        out[key(i, 'n')] = { $sum: { $cond: [{ $isNumber: path }, 1, 0] } };
        break;
      case 'min':
        out[key(i)] = { $min: numberOr(path, null) };
        break;
      case 'max':
        out[key(i)] = { $max: numberOr(path, null) };
        break;
    }
  });
  return out;
}

/** `$group` accumulators that combine already-grouped documents (for totals over groups). */
export function rollupAccumulators(model: ModelDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  aggregateFields(model).forEach((f, i) => {
    switch (f.aggregate) {
      case 'sum':
      case 'avg':
        out[key(i)] = { $sum: '$' + key(i) };
        out[key(i, 'n')] = { $sum: '$' + key(i, 'n') };
        break;
      case 'min':
        out[key(i)] = { $min: '$' + key(i) };
        break;
      case 'max':
        out[key(i)] = { $max: '$' + key(i) };
        break;
    }
  });
  return out;
}

/** Turns one accumulated document into `{ field: value }`. */
export function readAggregates(model: ModelDef, doc: Record<string, unknown> | undefined): Aggregates {
  const out: Aggregates = {};
  aggregateFields(model).forEach((f, i) => {
    const raw = doc?.[key(i)];
    const n = Number(doc?.[key(i, 'n')] ?? 0);
    const value = typeof raw === 'number' ? raw : null;
    if (f.aggregate === 'avg') out[f.name] = n > 0 && value !== null ? value / n : null;
    else if (f.aggregate === 'sum') out[f.name] = n > 0 ? value ?? 0 : null;
    else out[f.name] = value;
  });
  return out;
}

/** Field to format an aggregate with: an average of integers shows decimals. */
export function aggregateDisplayField(field: FieldDef): FieldDef {
  return field.aggregate === 'avg' && field.type === 'integer' ? { ...field, type: 'float' } : field;
}
