import { fieldLabel, getField, type FieldDef, type ModelDef } from './model';
import { formatValue } from './format';
import type { Condition, Domain, DomainTerm, Operator } from './query';

/**
 * Custom filters (Odoo's "Add Custom Filter"): rules of field, operator and
 * value on searchable fields, matched all together or any of them.
 */
export interface CustomRule {
  field: string;
  op: Operator;
  /** Raw input: text for text/number/date inputs, `true`/`false` for booleans. */
  value?: unknown;
}

export type CustomMatch = 'all' | 'any';

export interface OperatorOption {
  op: Operator;
  label: string;
  /** The operator takes no value (is set / is not set). */
  noValue?: boolean;
}

const SET: OperatorOption[] = [
  { op: 'set', label: 'is set', noValue: true },
  { op: 'not set', label: 'is not set', noValue: true },
];

export function customOperators(field: FieldDef): OperatorOption[] {
  if (field.presenceOnly) return SET;
  switch (field.type) {
    case 'char':
    case 'text':
    case 'tags':
      return [
        { op: 'ilike', label: 'contains' },
        { op: '=', label: 'is equal to' },
        { op: '!=', label: 'is not equal to' },
        ...SET,
      ];
    case 'integer':
    case 'float':
    case 'monetary':
      return [
        { op: '=', label: '=' },
        { op: '!=', label: '!=' },
        { op: '>', label: '>' },
        { op: '>=', label: '>=' },
        { op: '<', label: '<' },
        { op: '<=', label: '<=' },
        ...SET,
      ];
    case 'boolean':
      return [{ op: '=', label: 'is' }];
    case 'selection':
      return [{ op: '=', label: 'is' }, { op: '!=', label: 'is not' }, ...SET];
    case 'date':
    case 'datetime':
      return [
        { op: '>=', label: 'is on or after' },
        { op: '<', label: 'is before' },
        ...SET,
      ];
    default:
      return SET;
  }
}

/** Fields a custom filter can use: searchable ones only. */
export function customFilterFields(model: ModelDef): FieldDef[] {
  return model.fields.filter((f) => f.searchable);
}

/** A sensible new rule: the first searchable field and its first operator. */
export function defaultRule(model: ModelDef, fieldName?: string): CustomRule | null {
  const fields = customFilterFields(model);
  const field = (fieldName && fields.find((f) => f.name === fieldName)) || fields[0];
  if (!field) return null;
  return { field: field.name, op: customOperators(field)[0].op, value: defaultValue(field) };
}

export function defaultValue(field: FieldDef): unknown {
  if (field.type === 'boolean') return true;
  if (field.type === 'selection') return field.selection?.[0]?.[0] ?? '';
  return '';
}

/** `YYYY-MM-DD` from a date input, as local midnight. */
function parseDateInput(value: unknown): Date | null {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Turns a rule into a domain condition, or returns an error message for the
 * dialog. The server validates the result again like any search.
 */
export function ruleToCondition(model: ModelDef, rule: CustomRule): Condition | { error: string } {
  const field = getField(model, rule.field);
  if (!field || !field.searchable) return { error: 'Pick a field' };
  const option = customOperators(field).find((o) => o.op === rule.op);
  if (!option) return { error: `${fieldLabel(field)}: pick an operator` };
  if (option.noValue) return { field: field.name, op: rule.op };
  const label = fieldLabel(field);
  switch (field.type) {
    case 'integer':
    case 'float':
    case 'monetary': {
      const text = String(rule.value ?? '').replace(/,/g, '').trim();
      const n = Number(text);
      if (text === '' || !Number.isFinite(n)) return { error: `${label}: enter a number` };
      if (field.type === 'integer' && !Number.isInteger(n)) return { error: `${label}: enter a whole number` };
      return { field: field.name, op: rule.op, value: n };
    }
    case 'boolean':
      return { field: field.name, op: '=', value: rule.value === true || rule.value === 'true' };
    case 'date':
    case 'datetime': {
      const d = parseDateInput(rule.value);
      if (!d) return { error: `${label}: pick a date` };
      return { field: field.name, op: rule.op, value: d.toISOString() };
    }
    case 'selection': {
      const value = String(rule.value ?? '');
      if (!field.selection?.some(([v]) => v === value)) return { error: `${label}: pick a value` };
      return { field: field.name, op: rule.op, value };
    }
    default: {
      const value = String(rule.value ?? '').trim();
      if (!value) return { error: `${label}: enter a value` };
      return { field: field.name, op: rule.op, value };
    }
  }
}

function describeRule(model: ModelDef, rule: CustomRule, cond: Condition): string {
  const field = getField(model, rule.field)!;
  const option = customOperators(field).find((o) => o.op === rule.op)!;
  const label = fieldLabel(field);
  if (option.noValue) return `${label} ${option.label}`;
  let value: string;
  if (field.type === 'boolean') value = cond.value ? 'Yes' : 'No';
  else if (field.type === 'date' || field.type === 'datetime') value = parseDateInput(rule.value)!.toLocaleDateString();
  else if (field.type === 'char' || field.type === 'text') value = `"${String(cond.value)}"`;
  else value = formatValue(field, cond.value);
  return `${label} ${option.label} ${value}`;
}

export interface CustomFilterResult {
  domain: Domain;
  label: string;
}

/** Builds the domain and the facet label for a set of rules. */
export function buildCustomFilter(
  model: ModelDef,
  rules: CustomRule[],
  match: CustomMatch,
): CustomFilterResult | { errors: string[] } {
  if (rules.length === 0) return { errors: ['Add at least one rule'] };
  const errors: string[] = [];
  const terms: Condition[] = [];
  const parts: string[] = [];
  for (const rule of rules) {
    const cond = ruleToCondition(model, rule);
    if ('error' in cond) errors.push(cond.error);
    else {
      terms.push(cond);
      parts.push(describeRule(model, rule, cond));
    }
  }
  if (errors.length) return { errors };
  const term: DomainTerm = terms.length === 1 ? terms[0] : match === 'all' ? { and: terms } : { or: terms };
  return { domain: [term], label: parts.join(match === 'all' ? ' and ' : ' or ') };
}
