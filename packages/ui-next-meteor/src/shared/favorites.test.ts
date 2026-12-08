import { describe, expect, it } from 'vitest';
import { isValidFacets, sameFacets } from './favorites';
import type { Facet } from './search';

const facets: Facet[] = [
  { type: 'field', field: 'name', values: [{ value: 'som', label: 'som', op: 'ilike' }] },
  { type: 'filter', group: 'type', names: ['companies'] },
  { type: 'filter', group: 'date:created', names: ['created@month:12', 'created@year:2026'] },
  { type: 'groupBy', fields: ['country', 'city'] },
];

describe('isValidFacets', () => {
  it('accepts what the search bar produces', () => {
    expect(isValidFacets(facets)).toBe(true);
    expect(isValidFacets([])).toBe(true);
  });

  it('rejects other shapes', () => {
    expect(isValidFacets(null)).toBe(false);
    expect(isValidFacets({})).toBe(false);
    expect(isValidFacets([{ type: 'evil' }])).toBe(false);
    expect(isValidFacets([{ type: 'field', field: 'name', values: [] }])).toBe(false);
    expect(isValidFacets([{ type: 'field', field: 'name', values: [{ value: { $gt: '' }, label: 'x', op: '=' }] }])).toBe(false);
    expect(isValidFacets([{ type: 'field', field: 'name', values: [{ value: 'x', label: 'x', op: '$where' }] }])).toBe(false);
    expect(isValidFacets([{ type: 'filter', group: 'g', names: [{}] }])).toBe(false);
    expect(isValidFacets([{ type: 'groupBy', fields: [] }])).toBe(false);
  });

  it('rejects oversized searches', () => {
    const big = [{ type: 'field', field: 'name', values: [{ value: 'x'.repeat(30_000), label: 'x', op: 'ilike' }] }];
    expect(isValidFacets(big)).toBe(false);
    expect(isValidFacets(Array.from({ length: 51 }, () => facets[1]))).toBe(false);
  });
});

it('sameFacets compares by content', () => {
  expect(sameFacets(facets, JSON.parse(JSON.stringify(facets)))).toBe(true);
  expect(sameFacets(facets, facets.slice(1))).toBe(false);
});
