import { getField, type FieldDef, type ModelDef } from './model';
import { QueryError, type Domain } from './query';
import { aggregateAccumulators, rollupAccumulators, type Aggregates } from './aggregates';

/** Key of one group: the field value, `null` for "None", or `YYYY-MM` for dates. */
export type GroupKey = string | number | boolean | null;

export interface ListGroup {
  key: GroupKey;
  count: number;
  /** Totals of the model's aggregate fields within this group. */
  aggregates?: Aggregates;
}

export interface GroupParams {
  domain?: Domain;
  groupBy: string;
  limit?: number;
}

export interface GroupPage {
  groups: ListGroup[];
  /** Number of distinct groups, which may exceed `groups.length`. */
  totalGroups: number;
  /** Totals over every group (the whole search). */
  aggregates?: Aggregates;
}

const GROUPABLE = new Set(['char', 'selection', 'boolean', 'integer', 'date', 'datetime', 'many2one']);

/** A field can be grouped on when it is searchable and of a groupable type. */
export function isGroupable(field: FieldDef | undefined): field is FieldDef {
  return !!field && !!field.searchable && !field.presenceOnly && !field.searchOnly && GROUPABLE.has(field.type);
}

export function groupableField(model: ModelDef, name: string): FieldDef {
  const field = getField(model, name);
  if (!isGroupable(field)) throw new QueryError(`field "${name}" can't be grouped on`);
  return field;
}

const isDate = (f: FieldDef) => f.type === 'date' || f.type === 'datetime';

/** Aggregation pipeline that counts records per group (dates are grouped by month, UTC). */
export function groupPipeline(
  model: ModelDef,
  selector: Record<string, unknown>,
  groupBy: string,
  limit: number,
): Record<string, unknown>[] {
  const field = groupableField(model, groupBy);
  const path = '$' + field.name;
  const key = isDate(field)
    ? { $cond: [{ $eq: [{ $type: path }, 'date'] }, { $dateToString: { format: '%Y-%m', date: path } }, null] }
    : // Missing, null and "" are all "None", matching the `not set` domain of that group.
      { $cond: [{ $in: [{ $ifNull: [path, null] }, [null, '']] }, null, path] };
  return [
    { $match: selector },
    { $group: { _id: key, count: { $sum: 1 }, ...aggregateAccumulators(model) } },
    {
      $facet: {
        groups: [{ $sort: { _id: 1 } }, { $limit: limit }],
        total: [{ $count: 'n' }],
        all: [{ $group: { _id: null, ...rollupAccumulators(model) } }],
      },
    },
  ];
}

function monthRange(key: string): [Date, Date] {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) throw new QueryError('invalid month key');
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  return [new Date(Date.UTC(y, mo, 1)), new Date(Date.UTC(y, mo + 1, 1))];
}

/** Domain that selects the records of one group, to AND with the search domain. */
export function groupKeyDomain(model: ModelDef, groupBy: string, key: GroupKey): Domain {
  const field = groupableField(model, groupBy);
  if (key === null || key === '') return [{ field: field.name, op: 'not set' }];
  if (isDate(field)) {
    const [start, end] = monthRange(String(key));
    return [
      { field: field.name, op: '>=', value: start.toISOString() },
      { field: field.name, op: '<', value: end.toISOString() },
    ];
  }
  return [{ field: field.name, op: '=', value: key }];
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function groupKeyLabel(field: FieldDef, key: GroupKey): string {
  if (key === null || key === '') return 'None';
  if (isDate(field)) {
    const [y, m] = String(key).split('-');
    return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
  }
  if (field.type === 'boolean') return key ? 'Yes' : 'No';
  if (field.type === 'selection') return field.selection?.find(([v]) => v === key)?.[1] ?? String(key);
  return String(key);
}
