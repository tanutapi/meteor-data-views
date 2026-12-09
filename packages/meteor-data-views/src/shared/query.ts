import { getField, type FieldDef, type ModelDef } from './model';

/**
 * Search domain, a JSON-safe cousin of Odoo's domain.
 * A domain is a list of terms that are ANDed together. A term is a condition,
 * `{ or: [...] }` whose terms are ORed (used when several filters of the same
 * group are active, like in Odoo's search panel), or `{ and: [...] }` to nest an
 * AND inside an OR.
 */
export type Operator =
  | '='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'in'
  | 'not in'
  | 'ilike'
  | 'set'
  | 'not set';

export interface Condition {
  field: string;
  op: Operator;
  value?: unknown;
}

export type DomainTerm = Condition | { or: DomainTerm[] } | { and: DomainTerm[] };
export type Domain = DomainTerm[];

export interface SortTerm {
  field: string;
  dir: 'asc' | 'desc';
}
export type SortSpec = SortTerm[];

export interface ListParams {
  domain?: Domain;
  sort?: SortSpec;
  offset?: number;
  limit?: number;
  /** Also return totals of the model's aggregate fields over the whole search. */
  aggregates?: boolean;
  /**
   * Live lists: ids from the previous page. The answer's `gone` lists those that
   * no longer match the search (deleted or filtered out), not those that only
   * moved to another page.
   */
  previousIds?: string[];
}

export interface ListPage {
  total: number;
  ids: string[];
  /** Present when asked for and the model has aggregate fields. */
  aggregates?: Record<string, number | null>;
  /** Present when `previousIds` was sent. */
  gone?: string[];
}

export class QueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QueryError';
  }
}

const COMPARE_OPS: Record<string, string> = { '>': '$gt', '>=': '$gte', '<': '$lt', '<=': '$lte' };
const MAX_DEPTH = 4;
const MAX_TERMS = 50;
const MAX_IN = 200;

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function coerceScalar(field: FieldDef, value: unknown): unknown {
  switch (field.type) {
    case 'char':
    case 'text':
    case 'tags':
      if (typeof value !== 'string') throw new QueryError(`${field.name}: expected a string`);
      return value;
    case 'image':
    case 'many2one':
      if (typeof value !== 'string' || value === '' || value.length > 200) throw new QueryError(`${field.name}: expected a record id`);
      return value;
    case 'selection': {
      if (typeof value !== 'string' || !field.selection!.some(([v]) => v === value)) {
        throw new QueryError(`${field.name}: unknown selection value`);
      }
      return value;
    }
    case 'integer':
    case 'float':
    case 'monetary':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new QueryError(`${field.name}: expected a number`);
      }
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') throw new QueryError(`${field.name}: expected a boolean`);
      return value;
    case 'date':
    case 'datetime': {
      const d = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
      if (!d || Number.isNaN(d.getTime())) throw new QueryError(`${field.name}: expected a date`);
      return d;
    }
  }
}

/** Selectors the server computed for search-only fields, by condition object. */
export type ComputedSelectors = ReadonlyMap<Condition, Record<string, unknown>>;

/** Checks a domain without the server's search-only selectors (for walking it first). */
const DRY_RUN: ComputedSelectors = new Map();

function conditionToSelector(model: ModelDef, cond: Condition, computed?: ComputedSelectors): Record<string, unknown> {
  const { field, selector } = checkCondition(model, cond);
  if (!field.searchOnly || computed === DRY_RUN) return selector;
  const sel = computed?.get(cond);
  if (!sel) throw new QueryError(`${field.name}: this search runs on the server only`);
  return sel;
}

/**
 * Checks a condition and returns its field and the plain selector (for a search-only
 * field, the selector on its name: only used to check the operator and value).
 */
function checkCondition(model: ModelDef, cond: Condition): { field: FieldDef; selector: Record<string, unknown> } {
  if (!cond || typeof cond !== 'object' || typeof cond.field !== 'string') throw new QueryError('invalid condition');
  const field = getField(model, cond.field);
  if (!field || !field.searchable) throw new QueryError(`field "${cond.field}" is not searchable`);
  return { field, selector: plainConditionSelector(field, cond) };
}

/**
 * The checked value of a condition, as a search-only field's server handler gets it:
 * the coerced value (a list for `in` / `not in`, undefined for `set` / `not set`).
 */
export function conditionValue(model: ModelDef, cond: Condition): unknown {
  const { field } = checkCondition(model, cond);
  switch (cond.op) {
    case 'set':
    case 'not set':
      return undefined;
    case 'in':
    case 'not in':
      return (cond.value as unknown[]).map((v) => coerceScalar(field, v));
    default:
      return coerceScalar(field, cond.value);
  }
}

/** Conditions on search-only fields in a domain (checked for size and depth first). */
export function searchOnlyConditions(model: ModelDef, domain: Domain = []): Condition[] {
  if (!Array.isArray(domain)) throw new QueryError('domain must be an array');
  domainToSelector(model, domain, DRY_RUN);
  const out: Condition[] = [];
  const walk = (t: DomainTerm) => {
    if ('or' in t) t.or.forEach(walk);
    else if ('and' in t) t.and.forEach(walk);
    else if (getField(model, (t as Condition).field)?.searchOnly) out.push(t as Condition);
  };
  domain.forEach(walk);
  return out;
}

function plainConditionSelector(field: FieldDef, cond: Condition): Record<string, unknown> {
  const name = field.name;
  if (field.presenceOnly && cond.op !== 'set' && cond.op !== 'not set') {
    throw new QueryError(`${name}: only "set" and "not set" are allowed`);
  }

  switch (cond.op) {
    case '=':
      return { [name]: coerceScalar(field, cond.value) };
    case '!=':
      return { [name]: { $ne: coerceScalar(field, cond.value) } };
    case '>':
    case '>=':
    case '<':
    case '<=':
      if (['boolean', 'selection', 'many2one', 'tags'].includes(field.type)) {
        throw new QueryError(`${name}: operator ${cond.op} not allowed`);
      }
      return { [name]: { [COMPARE_OPS[cond.op]]: coerceScalar(field, cond.value) } };
    case 'in':
    case 'not in': {
      if (!Array.isArray(cond.value) || cond.value.length > MAX_IN) {
        throw new QueryError(`${name}: expected a list of at most ${MAX_IN} values`);
      }
      const values = cond.value.map((v) => coerceScalar(field, v));
      return { [name]: { [cond.op === 'in' ? '$in' : '$nin']: values } };
    }
    case 'ilike': {
      if (field.type !== 'char' && field.type !== 'text' && field.type !== 'tags') {
        throw new QueryError(`${name}: ilike only works on text fields`);
      }
      const text = coerceScalar(field, cond.value) as string;
      if (text.length > 200) throw new QueryError(`${name}: search text too long`);
      return { [name]: { $regex: escapeRegExp(text), $options: 'i' } };
    }
    case 'set':
      // A tags field is set when it holds at least one non-empty tag.
      if (field.type === 'tags') return { [name]: { $elemMatch: { $nin: [null, ''] } } };
      return { [name]: { $nin: [null, ''] } };
    case 'not set':
      if (field.type === 'tags') return { $nor: [{ [name]: { $elemMatch: { $nin: [null, ''] } } }] };
      return { [name]: { $in: [null, ''] } };
    default:
      throw new QueryError(`unknown operator "${String((cond as Condition).op)}"`);
  }
}

function termToSelector(
  model: ModelDef,
  term: DomainTerm,
  depth: number,
  budget: { n: number },
  computed?: ComputedSelectors,
): Record<string, unknown> {
  if (++budget.n > MAX_TERMS) throw new QueryError('domain too large');
  if (depth > MAX_DEPTH) throw new QueryError('domain nested too deeply');
  if (term && typeof term === 'object' && 'or' in term) {
    if (!Array.isArray(term.or) || term.or.length === 0) throw new QueryError('empty or-term');
    return { $or: term.or.map((t: DomainTerm) => termToSelector(model, t, depth + 1, budget, computed)) };
  }
  if (term && typeof term === 'object' && 'and' in term) {
    if (!Array.isArray(term.and) || term.and.length === 0) throw new QueryError('empty and-term');
    return { $and: term.and.map((t: DomainTerm) => termToSelector(model, t, depth + 1, budget, computed)) };
  }
  return conditionToSelector(model, term as Condition, computed);
}

/**
 * Turns a client-supplied domain into a Mongo selector. Only fields marked
 * `searchable` are accepted and values are type-checked, so the result never
 * contains operators the client chose (no `$where`, no regex injection).
 */
export function domainToSelector(
  model: ModelDef,
  domain: Domain = [],
  computed?: ComputedSelectors,
): Record<string, unknown> {
  if (!Array.isArray(domain)) throw new QueryError('domain must be an array');
  const budget = { n: 0 };
  const parts = domain.map((t) => termToSelector(model, t, 0, budget, computed));
  if (parts.length === 0) return {};
  if (parts.length === 1) return parts[0];
  return { $and: parts };
}

/** Turns a sort spec into a Mongo sort, with `_id` as a stable tie-breaker. */
export function sortToMongo(model: ModelDef, sort: SortSpec = []): Record<string, 1 | -1> {
  if (!Array.isArray(sort) || sort.length > 5) throw new QueryError('invalid sort');
  const out: Record<string, 1 | -1> = {};
  for (const term of sort) {
    const field = term && getField(model, term.field);
    if (!field || !field.sortable) throw new QueryError(`field "${term?.field}" is not sortable`);
    if (term.dir !== 'asc' && term.dir !== 'desc') throw new QueryError('invalid sort direction');
    out[field.name] = term.dir === 'asc' ? 1 : -1;
  }
  if (!('_id' in out)) out._id = 1;
  return out;
}

export function normalizePaging(
  offset: unknown,
  limit: unknown,
  maxLimit: number,
): { offset: number; limit: number } {
  const o = typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 ? offset : 0;
  const l = typeof limit === 'number' && Number.isInteger(limit) && limit > 0 ? Math.min(limit, maxLimit) : Math.min(80, maxLimit);
  return { offset: o, limit: l };
}

/** Projection that publishes only the model's declared fields (virtual fields: their `from` paths). */
export function modelProjection(model: ModelDef): Record<string, 1> {
  const out: Record<string, 1> = {};
  for (const f of model.fields) {
    if (f.presenceOnly || f.searchOnly) continue; // filtered on, never published
    if (f.virtual) for (const p of f.virtual.from) out[p] = 1;
    else out[f.name] = 1;
  }
  return out;
}

export function listMethodName(model: ModelDef) {
  return `mdv.${model.name}.search`;
}

export function listPublicationName(model: ModelDef) {
  return `mdv.${model.name}.byIds`;
}

export function groupsMethodName(model: ModelDef) {
  return `mdv.${model.name}.groups`;
}

export function actionMethodName(model: ModelDef) {
  return `mdv.${model.name}.action`;
}
