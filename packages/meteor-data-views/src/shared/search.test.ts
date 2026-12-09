import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { domainToSelector } from './query';
import {
  addFieldValue,
  describeFacet,
  facetsGroupBy,
  facetsToDomain,
  removeFacet,
  suggestionsFor,
  toggleFilter,
  toggleGroupBy,
  type Facet,
  type SearchSpec,
} from './search';

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'name', type: 'char', searchable: true },
    { name: 'credit', type: 'monetary', searchable: true },
    { name: 'isCompany', type: 'boolean', searchable: true },
    { name: 'country', type: 'selection', searchable: true, selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
  ],
});

const spec: SearchSpec = {
  fields: [{ field: 'name' }, { field: 'country' }, { field: 'credit' }],
  filters: [
    { name: 'companies', label: 'Companies', domain: [{ field: 'isCompany', op: '=', value: true }], group: 'type' },
    { name: 'people', label: 'Individuals', domain: [{ field: 'isCompany', op: '=', value: false }], group: 'type' },
    {
      name: 'bigTH',
      label: 'Big Thai accounts',
      domain: [
        { field: 'country', op: '=', value: 'TH' },
        { field: 'credit', op: '>=', value: 500 },
      ],
    },
  ],
  groupBy: [{ field: 'country' }],
};

describe('suggestionsFor', () => {
  it('offers text search and matching selection options', () => {
    const s = suggestionsFor(model, spec, 'thai');
    expect(s.map((x) => x.text)).toEqual(['Search Name for: thai', 'Search Country for: Thailand']);
  });
  it('offers numbers only when the input is numeric', () => {
    expect(suggestionsFor(model, spec, '1,200').some((x) => x.field === 'credit' && x.value.value === 1200)).toBe(true);
    expect(suggestionsFor(model, spec, 'abc').some((x) => x.field === 'credit')).toBe(false);
  });
  it('returns nothing for blank input', () => {
    expect(suggestionsFor(model, spec, '  ')).toEqual([]);
  });
});

describe('facets', () => {
  it('ORs values of one field and ANDs facets', () => {
    let f: Facet[] = [];
    f = addFieldValue(f, 'name', { value: 'a', label: 'a', op: 'ilike' });
    f = addFieldValue(f, 'name', { value: 'b', label: 'b', op: 'ilike' });
    f = addFieldValue(f, 'name', { value: 'b', label: 'b', op: 'ilike' }); // duplicate ignored
    f = toggleFilter(f, spec, 'companies');
    expect(facetsToDomain(spec, f)).toEqual([
      { or: [{ field: 'name', op: 'ilike', value: 'a' }, { field: 'name', op: 'ilike', value: 'b' }] },
      { field: 'isCompany', op: '=', value: true },
    ]);
  });

  it('calls a function domain each time the domain is built', () => {
    let n = 0;
    const relSpec: SearchSpec = {
      filters: [{ name: 'recent', label: 'Recent', domain: () => [{ field: 'credit', op: '>=', value: ++n }] }],
    };
    const f = toggleFilter([], relSpec, 'recent');
    expect(facetsToDomain(relSpec, f)).toEqual([{ field: 'credit', op: '>=', value: 1 }]);
    expect(facetsToDomain(relSpec, f)).toEqual([{ field: 'credit', op: '>=', value: 2 }]);
  });

  it('ORs filters of the same group and toggles them off', () => {
    let f = toggleFilter([], spec, 'companies');
    f = toggleFilter(f, spec, 'people');
    expect(f).toEqual([{ type: 'filter', group: 'type', names: ['companies', 'people'] }]);
    f = toggleFilter(f, spec, 'companies');
    f = toggleFilter(f, spec, 'people');
    expect(f).toEqual([]);
  });

  it('keeps multi-term filters as an AND inside the OR, and the server accepts it', () => {
    const f = toggleFilter(toggleFilter([], spec, 'bigTH'), spec, 'companies');
    const domain = facetsToDomain(spec, f);
    expect(domain[0]).toEqual({
      and: [
        { field: 'country', op: '=', value: 'TH' },
        { field: 'credit', op: '>=', value: 500 },
      ],
    });
    expect(domainToSelector(model, domain)).toEqual({
      $and: [{ $and: [{ country: 'TH' }, { credit: { $gte: 500 } }] }, { isCompany: true }],
    });
  });

  it('tracks group-by order separately from the domain', () => {
    let f = toggleGroupBy([], 'country');
    f = toggleGroupBy(f, 'isCompany');
    expect(facetsGroupBy(f)).toEqual(['country', 'isCompany']);
    expect(facetsToDomain(spec, f)).toEqual([]);
    expect(describeFacet(model, spec, f[0])).toEqual({ title: 'Group By', values: ['Country', 'Is Company'] });
  });

  it('removes a facet by index', () => {
    const f = toggleGroupBy(toggleFilter([], spec, 'people'), 'country');
    expect(removeFacet(f, 0)).toEqual([{ type: 'groupBy', fields: ['country'] }]);
  });
});
