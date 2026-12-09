import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { checkActionHandlers, checkActionParams, confirmText, defaultParams, groupActions, isActionTarget, validateActionDefs } from './actions';
import { RecordError } from './record';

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

describe('action params', () => {
  const wizard = {
    name: 'change_password',
    label: 'Change password',
    params: [
      { name: 'password', type: 'char', label: 'New password', required: true, minLength: 8, maxLength: 64, widget: 'password' },
      { name: 'confirm', type: 'char', label: 'Confirm', required: true, sameAs: 'password', widget: 'password' },
      { name: 'notify', type: 'boolean', label: 'Notify' },
    ],
  } as const;

  it('accepts valid params and fills booleans', () => {
    expect(checkActionParams(wizard, { password: 'secret123', confirm: 'secret123' })).toEqual({
      password: 'secret123',
      confirm: 'secret123',
      notify: false,
    });
  });

  it('reports required, too short and mismatched values', () => {
    const errs = (raw: unknown) => {
      try {
        checkActionParams(wizard, raw);
      } catch (e) {
        return (e as RecordError).errors.map((x) => x.field);
      }
      return [];
    };
    expect(errs({})).toEqual(['password', 'confirm']);
    expect(errs({ password: 'short', confirm: 'short' })).toEqual(['password']);
    expect(errs({ password: 'secret123', confirm: 'secret124' })).toEqual(['confirm']);
    expect(errs({ password: 'x'.repeat(65), confirm: 'x'.repeat(65) })).toEqual(['password']);
  });

  it('refuses unknown keys and non-objects', () => {
    expect(() => checkActionParams(wizard, { password: 'secret123', confirm: 'secret123', admin: true })).toThrow(/unknown param/);
    expect(() => checkActionParams(wizard, 'x')).toThrow(RecordError);
    expect(() => checkActionParams(wizard, { password: 12345678, confirm: 12345678 })).toThrow(RecordError);
  });

  it('treats actions without params as taking none', () => {
    expect(checkActionParams({}, undefined)).toEqual({});
    expect(() => checkActionParams({}, { x: 1 })).toThrow(/unknown param/);
  });

  it('validates param declarations', () => {
    const bad = (params: unknown) => () => validateActionDefs('m', [{ name: 'a', label: 'A', params } as any]);
    expect(bad([{ name: 'p', type: 'image' }])).toThrow(/can't be of type/);
    expect(bad([{ name: 'p', type: 'char' }, { name: 'p', type: 'char' }])).toThrow(/duplicate param/);
    expect(bad([{ name: 'p.q', type: 'char' }])).toThrow(/invalid param name/);
    expect(bad([{ name: 'p', type: 'selection' }])).toThrow(/selection list/);
    expect(bad([{ name: 'p', type: 'char', sameAs: 'nope' }])).toThrow(/unknown sameAs/);
    expect(bad([{ name: 'p', type: 'char' }])).not.toThrow();
  });

  it('gives defaults', () => {
    expect(defaultParams({ params: [{ name: 'a', type: 'integer', default: 3 }, { name: 'b', type: 'char' }] })).toEqual({ a: 3 });
  });
});

describe('relation params', () => {
  it('accepts many2one and tags with a relation', () => {
    const a = {
      name: 'assign',
      label: 'Assign',
      params: [
        { name: 'groups', type: 'tags', relation: 'groups', required: true, maxItems: 3 },
        { name: 'dept', type: 'many2one', relation: 'departments' },
      ],
    } as const;
    expect(() => validateActionDefs('m', [a as any])).not.toThrow();
    expect(checkActionParams(a, { groups: [' A ', 'B', 'A'], dept: 'd1' })).toEqual({ groups: ['A', 'B'], dept: 'd1' });
    expect(() => checkActionParams(a, { groups: [] })).toThrow(/required/);
    expect(() => checkActionParams(a, { groups: ['a', 'b', 'c', 'd'] })).toThrow(/at most 3/);
  });

  it('needs a relation for many2one, and only for relation types', () => {
    const bad = (params: unknown) => () => validateActionDefs('m', [{ name: 'a', label: 'A', params } as any]);
    expect(bad([{ name: 'p', type: 'many2one' }])).toThrow(/needs a relation/);
    expect(bad([{ name: 'p', type: 'char', relation: 'x' }])).toThrow(/take a relation/);
  });
});

describe('confirm plurals', () => {
  it('picks the singular or plural word', () => {
    const a = { confirm: 'Add {count:user:users} to the groups? ({count})' };
    expect(confirmText(a, 1)).toBe('Add 1 user to the groups? (1)');
    expect(confirmText(a, 1234)).toBe(`Add ${(1234).toLocaleString()} users to the groups? (${(1234).toLocaleString()})`);
  });
});
