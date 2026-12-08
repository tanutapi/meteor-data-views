import { fieldLabel, getField, type ModelDef } from './model';
import type { Domain, DomainTerm, Operator } from './query';

/**
 * Search view definition, following Odoo's <search> arch:
 * - `fields`: fields the user can type into the search box for;
 * - `filters`: predefined filters. Filters in the same `group` are ORed,
 *   different groups are ANDed (Odoo's separators);
 * - `groupBy`: fields offered under "Group By".
 */
export interface SearchFieldSpec {
  field: string;
  label?: string;
  /** Default: `ilike` for text, `=` for everything else. */
  op?: Operator;
}

export interface SearchFilterSpec {
  name: string;
  label: string;
  domain: Domain;
  /** Filters sharing a group are ORed. Default group: "default". */
  group?: string;
}

export interface SearchGroupBySpec {
  field: string;
  label?: string;
}

export interface SearchSpec {
  fields?: SearchFieldSpec[];
  filters?: SearchFilterSpec[];
  groupBy?: SearchGroupBySpec[];
}

export interface FieldFacetValue {
  value: unknown;
  /** Text shown in the facet chip. */
  label: string;
  op: Operator;
}

export type Facet =
  | { type: 'field'; field: string; values: FieldFacetValue[] }
  | { type: 'filter'; group: string; names: string[] }
  | { type: 'groupBy'; fields: string[] };

export interface Suggestion {
  field: string;
  value: FieldFacetValue;
  /** e.g. "Search Name for: som". */
  text: string;
}

const groupOf = (f: SearchFilterSpec) => f.group ?? 'default';

export function searchFieldLabel(model: ModelDef, spec: SearchFieldSpec): string {
  if (spec.label) return spec.label;
  const field = getField(model, spec.field);
  return field ? fieldLabel(field) : spec.field;
}

/** Autocomplete rows for what the user typed, one or more per search field. */
export function suggestionsFor(model: ModelDef, spec: SearchSpec, input: string): Suggestion[] {
  const text = input.trim();
  if (!text) return [];
  const out: Suggestion[] = [];
  for (const sf of spec.fields ?? []) {
    const field = getField(model, sf.field);
    if (!field) continue;
    const label = searchFieldLabel(model, sf);
    switch (field.type) {
      case 'char':
      case 'text':
        out.push({ field: field.name, value: { value: text, label: text, op: sf.op ?? 'ilike' }, text: `Search ${label} for: ${text}` });
        break;
      case 'selection': {
        const needle = text.toLowerCase();
        for (const [value, optionLabel] of field.selection ?? []) {
          if (optionLabel.toLowerCase().includes(needle) || value.toLowerCase() === needle) {
            out.push({ field: field.name, value: { value, label: optionLabel, op: '=' }, text: `Search ${label} for: ${optionLabel}` });
          }
        }
        break;
      }
      case 'integer':
      case 'float':
      case 'monetary': {
        const n = Number(text.replace(/,/g, ''));
        if (text !== '' && Number.isFinite(n) && (field.type !== 'integer' || Number.isInteger(n))) {
          out.push({ field: field.name, value: { value: n, label: text, op: sf.op ?? '=' }, text: `Search ${label} for: ${text}` });
        }
        break;
      }
      default:
        break; // booleans and dates are better served by filters
    }
  }
  return out;
}

/** Adds a value to the field's facet (values of one field are ORed, like Odoo). */
export function addFieldValue(facets: Facet[], field: string, value: FieldFacetValue): Facet[] {
  const i = facets.findIndex((f) => f.type === 'field' && f.field === field);
  if (i === -1) return [...facets, { type: 'field', field, values: [value] }];
  const facet = facets[i] as Extract<Facet, { type: 'field' }>;
  if (facet.values.some((v) => v.value === value.value && v.op === value.op)) return facets;
  const next = [...facets];
  next[i] = { ...facet, values: [...facet.values, value] };
  return next;
}

export function toggleFilter(facets: Facet[], spec: SearchSpec, name: string): Facet[] {
  const filter = spec.filters?.find((f) => f.name === name);
  if (!filter) return facets;
  const group = groupOf(filter);
  const i = facets.findIndex((f) => f.type === 'filter' && f.group === group);
  if (i === -1) return [...facets, { type: 'filter', group, names: [name] }];
  const facet = facets[i] as Extract<Facet, { type: 'filter' }>;
  const names = facet.names.includes(name) ? facet.names.filter((n) => n !== name) : [...facet.names, name];
  const next = [...facets];
  if (names.length === 0) next.splice(i, 1);
  else next[i] = { ...facet, names };
  return next;
}

export function toggleGroupBy(facets: Facet[], field: string): Facet[] {
  const i = facets.findIndex((f) => f.type === 'groupBy');
  if (i === -1) return [...facets, { type: 'groupBy', fields: [field] }];
  const facet = facets[i] as Extract<Facet, { type: 'groupBy' }>;
  const fields = facet.fields.includes(field) ? facet.fields.filter((f) => f !== field) : [...facet.fields, field];
  const next = [...facets];
  if (fields.length === 0) next.splice(i, 1);
  else next[i] = { ...facet, fields };
  return next;
}

export function removeFacet(facets: Facet[], index: number): Facet[] {
  return facets.filter((_, i) => i !== index);
}

export function isFilterActive(facets: Facet[], name: string): boolean {
  return facets.some((f) => f.type === 'filter' && f.names.includes(name));
}

export function isGroupByActive(facets: Facet[], field: string): boolean {
  return facets.some((f) => f.type === 'groupBy' && f.fields.includes(field));
}

/** Combines facets into a domain: values inside a facet are ORed, facets are ANDed. */
export function facetsToDomain(spec: SearchSpec, facets: Facet[]): Domain {
  const domain: Domain = [];
  const orOf = (terms: DomainTerm[]): DomainTerm | null =>
    terms.length === 0 ? null : terms.length === 1 ? terms[0] : { or: terms };

  for (const facet of facets) {
    if (facet.type === 'field') {
      const term = orOf(facet.values.map((v) => ({ field: facet.field, op: v.op, value: v.value })));
      if (term) domain.push(term);
    } else if (facet.type === 'filter') {
      const terms: DomainTerm[] = [];
      for (const name of facet.names) {
        const filter = spec.filters?.find((f) => f.name === name);
        if (!filter || filter.domain.length === 0) continue;
        // A filter's own domain is a list of ANDed terms.
        terms.push(filter.domain.length === 1 ? filter.domain[0] : { and: filter.domain });
      }
      const term = orOf(terms);
      if (term) domain.push(term);
    }
  }
  return domain;
}

export function facetsGroupBy(facets: Facet[]): string[] {
  const facet = facets.find((f) => f.type === 'groupBy') as Extract<Facet, { type: 'groupBy' }> | undefined;
  return facet ? facet.fields : [];
}

/** Title and value labels for a facet chip. */
export function describeFacet(model: ModelDef, spec: SearchSpec, facet: Facet): { title: string; values: string[] } {
  if (facet.type === 'field') {
    const sf = spec.fields?.find((f) => f.field === facet.field) ?? { field: facet.field };
    return { title: searchFieldLabel(model, sf), values: facet.values.map((v) => v.label) };
  }
  if (facet.type === 'filter') {
    return {
      title: 'Filter',
      values: facet.names.map((n) => spec.filters?.find((f) => f.name === n)?.label ?? n),
    };
  }
  return {
    title: 'Group By',
    values: facet.fields.map((name) => {
      const g = spec.groupBy?.find((x) => x.field === name);
      const field = getField(model, name);
      return g?.label ?? (field ? fieldLabel(field) : name);
    }),
  };
}
