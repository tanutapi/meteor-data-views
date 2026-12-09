import { fieldLabel, getField, type ModelDef } from './model';
import type { Domain, DomainTerm, Operator } from './query';
import { datePeriods, datePeriodsTerm, parseDateOption } from './dateFilter';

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
  /**
   * Records the filter keeps. Not used by date filters. A function is called
   * each time the search runs (also on Enter), for relative filters such as
   * "Last 6 hours": `domain: () => [{ field: 'at', op: '>=', value: new Date(Date.now() - 6 * HOUR) }]`.
   */
  domain?: Domain | (() => Domain);
  /**
   * Makes this a date filter on the given date/datetime field: it offers months,
   * quarters and years (Odoo's date filter) instead of a fixed domain.
   */
  date?: string;
  /** Filters sharing a group are ORed. Default group: "default" (date filters: their own). */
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
  | { type: 'groupBy'; fields: string[] }
  /** A filter the user built with "Add Custom Filter". */
  | { type: 'custom'; label: string; domain: Domain };

export interface Suggestion {
  field: string;
  value: FieldFacetValue;
  /** e.g. "Search Name for: som". */
  text: string;
}

const groupOf = (f: SearchFilterSpec) => f.group ?? (f.date ? `date:${f.name}` : 'default');

/** Facet entries of a date filter are stored as `<filter name>@<option id>`. */
const DATE_SEP = '@';
const splitEntry = (entry: string) => {
  const i = entry.indexOf(DATE_SEP);
  return i === -1 ? { name: entry, option: null } : { name: entry.slice(0, i), option: entry.slice(i + 1) };
};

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
    if (!field || field.presenceOnly) continue;
    const label = searchFieldLabel(model, sf);
    switch (field.type) {
      case 'char':
      case 'text':
      case 'tags':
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

/**
 * Toggles one option (`month:12`, `quarter:2`, `year:2026`) of a date filter.
 * Like Odoo, picking a month or quarter with no year selected adds the current
 * year, and removing the last year clears the filter.
 */
export function toggleDateOption(
  facets: Facet[],
  spec: SearchSpec,
  name: string,
  optionId: string,
  now: Date = new Date(),
): Facet[] {
  const filter = spec.filters?.find((f) => f.name === name);
  const option = parseDateOption(optionId);
  if (!filter?.date || !option) return facets;
  const group = groupOf(filter);
  const i = facets.findIndex((f) => f.type === 'filter' && f.group === group);
  const current = i === -1 ? [] : (facets[i] as Extract<Facet, { type: 'filter' }>).names;
  const mine = current.filter((e) => splitEntry(e).name === name);
  const others = current.filter((e) => splitEntry(e).name !== name);
  const entry = `${name}${DATE_SEP}${optionId}`;

  let selected = mine.includes(entry) ? mine.filter((e) => e !== entry) : [...mine, entry];
  const hasYear = selected.some((e) => splitEntry(e).option?.startsWith('year:'));
  const hasPeriod = selected.some((e) => !splitEntry(e).option?.startsWith('year:'));
  if (hasPeriod && !hasYear) {
    if (option.kind === 'year') selected = []; // removed the last year
    else selected.push(`${name}${DATE_SEP}year:${now.getFullYear()}`);
  }

  const names = [...others, ...selected];
  const next = [...facets];
  if (i === -1) {
    if (names.length) next.push({ type: 'filter', group, names });
  } else if (names.length === 0) next.splice(i, 1);
  else next[i] = { ...(facets[i] as Extract<Facet, { type: 'filter' }>), names };
  return next;
}

export function isDateOptionActive(facets: Facet[], name: string, optionId: string): boolean {
  return isFilterActive(facets, `${name}${DATE_SEP}${optionId}`);
}

/** Option ids selected for one date filter. */
export function selectedDateOptions(facets: Facet[], name: string): string[] {
  const out: string[] = [];
  for (const f of facets) {
    if (f.type !== 'filter') continue;
    for (const e of f.names) {
      const { name: n, option } = splitEntry(e);
      if (n === name && option) out.push(option);
    }
  }
  return out;
}

/** Adds a custom filter as its own facet (ANDed with the rest of the search). */
export function addCustomFilter(facets: Facet[], filter: { label: string; domain: Domain }): Facet[] {
  if (!filter.domain.length) return facets;
  return [...facets, { type: 'custom', label: filter.label, domain: filter.domain }];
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
      const dateOptions = new Map<string, string[]>();
      for (const entry of facet.names) {
        const { name, option } = splitEntry(entry);
        const filter = spec.filters?.find((f) => f.name === name);
        if (!filter) continue;
        if (filter.date) {
          if (option) dateOptions.set(name, [...(dateOptions.get(name) ?? []), option]);
          continue;
        }
        const own = typeof filter.domain === 'function' ? filter.domain() : filter.domain;
        if (!own?.length) continue;
        // A filter's own domain is a list of ANDed terms.
        terms.push(own.length === 1 ? own[0] : { and: own });
      }
      for (const [name, options] of dateOptions) {
        const filter = spec.filters!.find((f) => f.name === name)!;
        const term = datePeriodsTerm(filter.date!, datePeriods(options));
        if (term) terms.push(term);
      }
      const term = orOf(terms);
      if (term) domain.push(term);
    } else if (facet.type === 'custom') {
      domain.push(...facet.domain);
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
    const values: string[] = [];
    const seenDate = new Set<string>();
    for (const entry of facet.names) {
      const { name, option } = splitEntry(entry);
      const filter = spec.filters?.find((f) => f.name === name);
      if (filter?.date && option) {
        if (seenDate.has(name)) continue;
        seenDate.add(name);
        const periods = datePeriods(selectedDateOptions([facet], name));
        values.push(`${filter.label}: ${periods.map((p) => p.label).join(' or ')}`);
      } else {
        values.push(filter?.label ?? name);
      }
    }
    return { title: 'Filter', values };
  }
  if (facet.type === 'custom') return { title: 'Filter', values: [facet.label] };
  return {
    title: 'Group By',
    values: facet.fields.map((name) => {
      const g = spec.groupBy?.find((x) => x.field === name);
      const field = getField(model, name);
      return g?.label ?? (field ? fieldLabel(field) : name);
    }),
  };
}
