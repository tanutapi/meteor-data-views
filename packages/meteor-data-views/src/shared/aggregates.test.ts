import { describe, expect, it } from 'vitest';
import { aggregateAccumulators, aggregateDisplayField, aggregateFields, readAggregates, rollupAccumulators } from './aggregates';
import { groupPipeline } from './groups';
import { defineModel, type FieldDef } from './model';

const model = defineModel({
  name: 'sale.order',
  fields: [
    { name: 'name', type: 'char', searchable: true },
    { name: 'amount', type: 'monetary', aggregate: 'sum' },
    { name: 'qty', type: 'integer', aggregate: 'avg' },
    { name: 'low', type: 'float', aggregate: 'min' },
    { name: 'high', type: 'float', aggregate: 'max' },
  ],
});

describe('defineModel aggregate checks', () => {
  it('rejects aggregates on non-numeric fields', () => {
    expect(() => defineModel({ name: 'x', fields: [{ name: 'a', type: 'char', aggregate: 'sum' }] })).toThrow(/numeric/);
  });
  it('rejects unknown aggregators', () => {
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'a', type: 'float', aggregate: 'median' as never }] }),
    ).toThrow(/unknown aggregate/);
  });
});

describe('accumulators', () => {
  it('uses positional keys, never field names', () => {
    expect(aggregateFields(model).map((f) => f.name)).toEqual(['amount', 'qty', 'low', 'high']);
    expect(Object.keys(aggregateAccumulators(model))).toEqual(['a0', 'a0n', 'a1', 'a1n', 'a2', 'a3']);
    expect(Object.keys(rollupAccumulators(model))).toEqual(['a0', 'a0n', 'a1', 'a1n', 'a2', 'a3']);
  });

  it('adds the accumulators and an overall facet to the group pipeline', () => {
    const m = defineModel({ ...model, fields: [...model.fields, { name: 'state', type: 'char', searchable: true }] });
    const pipeline = groupPipeline(m, {}, 'state', 10) as any[];
    expect(Object.keys(pipeline[1].$group)).toEqual(['_id', 'count', 'a0', 'a0n', 'a1', 'a1n', 'a2', 'a3']);
    expect(pipeline[2].$facet.all[0].$group._id).toBeNull();
  });
});

describe('readAggregates', () => {
  it('turns accumulated values into totals by field', () => {
    expect(readAggregates(model, { a0: 150, a0n: 3, a1: 9, a1n: 4, a2: 1.5, a3: 7 })).toEqual({
      amount: 150,
      qty: 2.25,
      low: 1.5,
      high: 7,
    });
  });

  it('gives null when no record had a number', () => {
    expect(readAggregates(model, { a0: 0, a0n: 0, a1: 0, a1n: 0, a2: null, a3: null })).toEqual({
      amount: null,
      qty: null,
      low: null,
      high: null,
    });
    expect(readAggregates(model, undefined)).toEqual({ amount: null, qty: null, low: null, high: null });
  });
});

it('formats an average of integers with decimals', () => {
  const qty = model.fields[2] as FieldDef;
  expect(aggregateDisplayField(qty).type).toBe('float');
  expect(aggregateDisplayField(model.fields[1] as FieldDef).type).toBe('monetary');
});
