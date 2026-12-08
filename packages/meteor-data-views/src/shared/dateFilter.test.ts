import { describe, expect, it } from 'vitest';
import { dateFilterOptions, datePeriods, datePeriodsTerm, parseDateOption } from './dateFilter';
import { defineModel } from './model';
import { domainToSelector } from './query';
import {
  describeFacet,
  facetsToDomain,
  isDateOptionActive,
  selectedDateOptions,
  toggleDateOption,
  toggleFilter,
  type Facet,
  type SearchSpec,
} from './search';

const now = new Date(2026, 11, 8); // 8 Dec 2026, local time

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'isCompany', type: 'boolean', searchable: true },
    { name: 'createdAt', type: 'datetime', searchable: true },
  ],
});

const spec: SearchSpec = {
  filters: [
    { name: 'companies', label: 'Companies', domain: [{ field: 'isCompany', op: '=', value: true }] },
    { name: 'created', label: 'Created on', date: 'createdAt' },
  ],
};

describe('dateFilterOptions', () => {
  it('offers the last three months, four quarters and three years', () => {
    expect(dateFilterOptions(now).map((o) => o.id)).toEqual([
      'month:12', 'month:11', 'month:10',
      'quarter:1', 'quarter:2', 'quarter:3', 'quarter:4',
      'year:2026', 'year:2025', 'year:2024',
    ]);
  });

  it('wraps months across the year boundary', () => {
    const ids = dateFilterOptions(new Date(2027, 0, 15)).filter((o) => o.kind === 'month').map((o) => o.label);
    expect(ids).toEqual(['January', 'December', 'November']);
  });
});

describe('parseDateOption', () => {
  it('rejects malformed or out-of-range ids', () => {
    expect(parseDateOption('month:13')).toBeNull();
    expect(parseDateOption('quarter:0')).toBeNull();
    expect(parseDateOption('week:1')).toBeNull();
    expect(parseDateOption('year:2026')).toEqual({ kind: 'year', value: 2026 });
  });
});

describe('datePeriods', () => {
  it('uses the whole year when only years are selected', () => {
    const [p] = datePeriods(['year:2025'], now);
    expect(p.label).toBe('2025');
    expect(p.start).toEqual(new Date(2025, 0, 1));
    expect(p.end).toEqual(new Date(2026, 0, 1));
  });

  it('combines months and quarters with each selected year', () => {
    const labels = datePeriods(['month:12', 'quarter:2', 'year:2026', 'year:2025'], now).map((p) => p.label);
    expect(labels).toEqual(['Q2 2026', 'December 2026', 'Q2 2025', 'December 2025']);
  });

  it('defaults to the current year', () => {
    const [p] = datePeriods(['month:2'], now);
    expect(p.start).toEqual(new Date(2026, 1, 1));
    expect(p.end).toEqual(new Date(2026, 2, 1));
  });
});

describe('datePeriodsTerm', () => {
  it('builds half-open ranges that the server accepts', () => {
    const term = datePeriodsTerm('createdAt', datePeriods(['month:12', 'month:11', 'year:2026'], now))!;
    const selector = domainToSelector(model, [term]) as any;
    expect(selector.$or).toHaveLength(2);
    const range = selector.$or[0].$and;
    expect(range[0].createdAt.$gte).toBeInstanceOf(Date);
    expect(range[1].createdAt.$lt).toBeInstanceOf(Date);
  });

  it('returns null without periods', () => {
    expect(datePeriodsTerm('createdAt', [])).toBeNull();
  });
});

describe('date filters in the search model', () => {
  it('adds the current year when a month is picked alone', () => {
    const f = toggleDateOption([], spec, 'created', 'month:12', now);
    expect(selectedDateOptions(f, 'created').sort()).toEqual(['month:12', 'year:2026']);
    expect(isDateOptionActive(f, 'created', 'year:2026')).toBe(true);
  });

  it('clears the filter when the last year is removed', () => {
    let f: Facet[] = toggleDateOption([], spec, 'created', 'quarter:3', now);
    f = toggleDateOption(f, spec, 'created', 'year:2026', now);
    expect(f).toEqual([]);
  });

  it('a year alone is a valid filter, and toggling it off removes the facet', () => {
    let f = toggleDateOption([], spec, 'created', 'year:2025', now);
    expect(selectedDateOptions(f, 'created')).toEqual(['year:2025']);
    f = toggleDateOption(f, spec, 'created', 'year:2025', now);
    expect(f).toEqual([]);
  });

  it('ignores unknown filters and bad options', () => {
    expect(toggleDateOption([], spec, 'companies', 'year:2025', now)).toEqual([]);
    expect(toggleDateOption([], spec, 'created', 'nope', now)).toEqual([]);
  });

  it('is ANDed with other filter groups and described in the chip', () => {
    let f = toggleFilter([], spec, 'companies');
    f = toggleDateOption(f, spec, 'created', 'month:12', now);
    expect(f).toHaveLength(2);
    const domain = facetsToDomain(spec, f);
    expect(domain).toHaveLength(2);
    expect(() => domainToSelector(model, domain)).not.toThrow();
    expect(describeFacet(model, spec, f[1]).values).toEqual(['Created on: December 2026']);
  });
});
