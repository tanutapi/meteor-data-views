import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { checkActionHandlers, confirmText, groupActions, isActionTarget } from './actions';

const base = { name: 'res.partner', fields: [{ name: 'name', type: 'char' as const }] };

describe('model actions', () => {
  it('validates names and duplicates', () => {
    expect(() => defineModel({ ...base, actions: [{ name: 'bad name', label: 'x' }] })).toThrow(/invalid action/);
    expect(() =>
      defineModel({ ...base, actions: [{ name: 'a', label: 'x' }, { name: 'a', label: 'y' }] }),
    ).toThrow(/duplicate action/);
  });

  it('requires a handler for each declared action and no extras', () => {
    const declared = [{ name: 'delete', label: 'Delete' }];
    expect(() => checkActionHandlers('m', declared, {})).toThrow(/no server handler/);
    expect(() => checkActionHandlers('m', declared, { delete: {}, extra: {} })).toThrow(/not declared/);
    expect(() => checkActionHandlers('m', declared, { delete: {} })).not.toThrow();
  });

  it('fills {count} in confirm text', () => {
    expect(confirmText({ confirm: 'Delete {count} records?' }, 1200)).toMatch(/Delete 1.?200 records\?/);
  });

  it('groups menu items in declared order', () => {
    const g = groupActions([
      { name: 'a', group: 'x' },
      { name: 'b' },
      { name: 'c', group: 'x' },
    ] as any);
    expect(g.map((x) => x.map((a: any) => a.name))).toEqual([['a', 'c'], ['b']]);
  });

  it('checks action targets', () => {
    expect(isActionTarget({ ids: ['a', 'b'] })).toBe(true);
    expect(isActionTarget({ ids: ['a', 1] })).toBe(false);
    expect(isActionTarget({ domain: [] })).toBe(true);
    expect(isActionTarget({ $where: 'x' })).toBe(false);
    expect(isActionTarget(null)).toBe(false);
  });
});
