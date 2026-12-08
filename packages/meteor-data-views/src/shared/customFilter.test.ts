import { describe, expect, it } from 'vitest';
import { buildCustomFilter, customFilterFields, customOperators, defaultRule, ruleToCondition } from './customFilter';
import { isValidFacets } from './favorites';
import { defineModel } from './model';
import { domainToSelector } from './query';
import { addCustomFilter, describeFacet, facetsToDomain, toggleFilter, type SearchSpec } from './search';

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'name', type: 'char', searchable: true },
    { name: 'credit', type: 'monetary', searchable: true },
    { name: 'age', type: 'integer', searchable: true },
    { name: 'isCompany', type: 'boolean', searchable: true, label: 'Is a Company' },
    { name: 'country', type: 'selection', searchable: true, selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
    { name: 'createdAt', type: 'datetime', searchable: true, label: 'Created on' },
    { name: 'secret', type: 'char' },
  ],
});

describe('custom filter fields and operators', () => {
  it('offers only searchable fields', () => {
    expect(customFilterFields(model).map((f) => f.name)).not.toContain('secret');
  });

  it('gives each type its operators', () => {
    expect(customOperators(model.fields[0]).map((o) => o.op)).toEqual(['ilike', '=', '!=', 'set', 'not set']);
    expect(customOperators(model.fields[3]).map((o) => o.op)).toEqual(['=']);
  });

  it('starts new rules on the first field, or the one given', () => {
    expect(defaultRule(model)).toEqual({ field: 'name', op: 'ilike', value: '' });
    expect(defaultRule(model, 'country')).toEqual({ field: 'country', op: '=', value: 'TH' });
  });
});

describe('ruleToCondition', () => {
  it('parses values by field type', () => {
    expect(ruleToCondition(model, { field: 'credit', op: '>', value: '1,500.5' })).toEqual({ field: 'credit', op: '>', value: 1500.5 });
    expect(ruleToCondition(model, { field: 'isCompany', op: '=', value: false })).toEqual({ field: 'isCompany', op: '=', value: false });
    expect(ruleToCondition(model, { field: 'name', op: 'set' })).toEqual({ field: 'name', op: 'set' });
    const date = ruleToCondition(model, { field: 'createdAt', op: '>=', value: '2026-12-01' }) as any;
    expect(new Date(date.value)).toEqual(new Date(2026, 11, 1));
  });

  it('reports bad input', () => {
    expect(ruleToCondition(model, { field: 'credit', op: '>', value: 'abc' })).toEqual({ error: 'Credit: enter a number' });
    expect(ruleToCondition(model, { field: 'age', op: '=', value: '1.5' })).toEqual({ error: 'Age: enter a whole number' });
    expect(ruleToCondition(model, { field: 'name', op: 'ilike', value: '  ' })).toEqual({ error: 'Name: enter a value' });
    expect(ruleToCondition(model, { field: 'country', op: '=', value: 'XX' })).toEqual({ error: 'Country: pick a value' });
    expect(ruleToCondition(model, { field: 'createdAt', op: '>=', value: '' })).toEqual({ error: 'Created on: pick a date' });
    expect(ruleToCondition(model, { field: 'secret', op: '=', value: 'x' })).toEqual({ error: 'Pick a field' });
    expect(ruleToCondition(model, { field: 'name', op: '>', value: 'x' })).toEqual({ error: 'Name: pick an operator' });
  });
});

describe('buildCustomFilter', () => {
  const rules = [
    { field: 'name', op: 'ilike' as const, value: 'som' },
    { field: 'credit', op: '>' as const, value: '500' },
  ];

  it('ANDs rules for "all" and ORs them for "any"', () => {
    const all = buildCustomFilter(model, rules, 'all') as any;
    expect(all.domain).toEqual([{ and: [{ field: 'name', op: 'ilike', value: 'som' }, { field: 'credit', op: '>', value: 500 }] }]);
    expect(all.label).toBe('Name contains "som" and Credit > 500.00');
    const any = buildCustomFilter(model, rules, 'any') as any;
    expect(any.domain[0].or).toHaveLength(2);
    expect(any.label).toContain(' or ');
  });

  it('collects every error', () => {
    expect(buildCustomFilter(model, [{ field: 'credit', op: '>', value: '' }, { field: 'age', op: '=', value: 'x' }], 'all')).toEqual({
      errors: ['Credit: enter a number', 'Age: enter a number'],
    });
    expect(buildCustomFilter(model, [], 'all')).toEqual({ errors: ['Add at least one rule'] });
  });

  it('becomes a facet that is ANDed with the search, accepted by the server and saveable', () => {
    const spec: SearchSpec = { filters: [{ name: 'th', label: 'Thai', domain: [{ field: 'country', op: '=', value: 'TH' }] }] };
    const custom = buildCustomFilter(model, rules, 'any') as any;
    const facets = addCustomFilter(toggleFilter([], spec, 'th'), custom);
    const domain = facetsToDomain(spec, facets);
    expect(domain).toHaveLength(2);
    expect(() => domainToSelector(model, domain)).not.toThrow();
    expect(describeFacet(model, spec, facets[1])).toEqual({ title: 'Filter', values: [custom.label] });
    expect(isValidFacets(facets)).toBe(true);
  });
});
