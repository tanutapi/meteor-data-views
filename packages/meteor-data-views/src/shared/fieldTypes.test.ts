import { describe, expect, it } from 'vitest';
import { defineModel, readField } from './model';
import { conditionValue, domainToSelector, modelProjection, searchOnlyConditions, type Condition } from './query';
import { checkFieldValue, isEmptyValue, missingRequired, sameValue, sanitizeValues } from './record';
import { formatValue } from './format';
import { isGroupable } from './groups';

const model = defineModel({
  name: 'test.users',
  fields: [
    { name: 'username', type: 'char', searchable: true },
    { name: 'profile.idDepartment', type: 'many2one', relation: 'departments', searchable: true, editable: true },
    { name: 'profile.groups', type: 'tags', relation: 'groups', searchable: true, editable: true, maxItems: 3, maxLength: 5 },
    {
      name: 'email',
      type: 'char',
      editable: true,
      virtual: { from: ['emails.address'], get: (doc: any) => doc.emails?.[0]?.address },
    },
  ],
});
const field = (name: string) => model.fields.find((f) => f.name === name)!;

describe('model rules for the new field types', () => {
  it('needs a relation on many2one, and only many2one / tags take one', () => {
    expect(() => defineModel({ name: 'x', fields: [{ name: 'a', type: 'many2one' }] })).toThrow(/relation/);
    expect(() => defineModel({ name: 'x', fields: [{ name: 'a', type: 'char', relation: 'r' }] })).toThrow(/relation/);
  });

  it('refuses searchable virtual fields and virtual fields without from/get', () => {
    const get = () => 1;
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'v', type: 'char', searchable: true, virtual: { from: ['a'], get } }] }),
    ).toThrow(/can't be searchable/);
    expect(() => defineModel({ name: 'x', fields: [{ name: 'v', type: 'char', virtual: { from: [], get } }] })).toThrow(/from/);
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'v', type: 'char', virtual: { from: ['a.$b'], get } }] }),
    ).toThrow(/invalid path/);
  });

  it('refuses a virtual name that clashes with a stored path, and overlapping from paths', () => {
    const get = () => 1;
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'profile.name', type: 'char' }, { name: 'profile', type: 'char', virtual: { from: ['p'], get } }] }),
    ).toThrow(/overlaps/);
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'emails', type: 'char' }, { name: 'email', type: 'char', virtual: { from: ['emails.address'], get } }] }),
    ).toThrow(/overlap/);
  });

  it('publishes the from paths of virtual fields instead of their name', () => {
    const p = modelProjection(model);
    expect(p).toMatchObject({ 'emails.address': 1, 'profile.idDepartment': 1, 'profile.groups': 1 });
    expect(p).not.toHaveProperty('email');
  });

  it('reads virtual and dotted values', () => {
    const doc = { username: 'a', emails: [{ address: 'a@x.io' }], profile: { idDepartment: 'd1' } };
    expect(readField(field('email'), doc)).toBe('a@x.io');
    expect(readField(field('profile.idDepartment'), doc)).toBe('d1');
  });
});

describe('many2one values', () => {
  it('accepts an id or null', () => {
    expect(checkFieldValue(field('profile.idDepartment'), 'd1')).toBe('d1');
    expect(checkFieldValue(field('profile.idDepartment'), null)).toBeNull();
    expect(() => checkFieldValue(field('profile.idDepartment'), '')).toThrow();
    expect(() => checkFieldValue(field('profile.idDepartment'), { $ne: 1 })).toThrow();
  });

  it('filters by id and can be grouped', () => {
    expect(domainToSelector(model, [{ field: 'profile.idDepartment', op: '=', value: 'd1' }])).toEqual({ 'profile.idDepartment': 'd1' });
    expect(() => domainToSelector(model, [{ field: 'profile.idDepartment', op: '>', value: 'd1' }])).toThrow();
    expect(isGroupable(field('profile.idDepartment'))).toBe(true);
  });
});

describe('tags values', () => {
  const tags = field('profile.groups');

  it('trims, drops empties and duplicates', () => {
    expect(checkFieldValue(tags, [' A ', 'B', 'A', ''])).toEqual(['A', 'B']);
  });

  it('enforces type, length and count', () => {
    expect(() => checkFieldValue(tags, 'A')).toThrow(/list/);
    expect(() => checkFieldValue(tags, [1])).toThrow(/text/);
    expect(() => checkFieldValue(tags, ['TOOLONG'])).toThrow(/5 characters/);
    expect(() => checkFieldValue(tags, ['A', 'B', 'C', 'D'])).toThrow(/at most 3/);
  });

  it('counts an empty list as empty for required', () => {
    expect(isEmptyValue([])).toBe(true);
    const m = defineModel({ name: 'r', fields: [{ name: 't', type: 'tags', required: true, editable: true }] });
    expect(missingRequired(m, { t: [] })).toHaveLength(1);
  });

  it('compares lists by value', () => {
    expect(sameValue(['A', 'B'], ['A', 'B'])).toBe(true);
    expect(sameValue(['A', 'B'], ['B', 'A'])).toBe(false);
  });

  it('searches inside the list and checks set / not set on elements', () => {
    expect(domainToSelector(model, [{ field: 'profile.groups', op: 'ilike', value: 'cr' }])).toEqual({
      'profile.groups': { $regex: 'cr', $options: 'i' },
    });
    expect(domainToSelector(model, [{ field: 'profile.groups', op: 'set' }])).toEqual({
      'profile.groups': { $elemMatch: { $nin: [null, ''] } },
    });
    expect(domainToSelector(model, [{ field: 'profile.groups', op: 'not set' }])).toEqual({
      $nor: [{ 'profile.groups': { $elemMatch: { $nin: [null, ''] } } }],
    });
    expect(isGroupable(tags)).toBe(false);
  });

  it('formats as a comma list', () => {
    expect(formatValue(tags, ['A', 'B'])).toBe('A, B');
  });
});

describe('editable virtual fields', () => {
  it('pass the client checks like any editable field', () => {
    expect(sanitizeValues(model, { email: 'b@x.io' })).toEqual({ email: 'b@x.io' });
  });
});

describe('image fields', () => {
  it('stores a file id and refuses search', () => {
    const m = defineModel({ name: 'img.test', fields: [{ name: 'photo', type: 'image', editable: true }] });
    expect(checkFieldValue(m.fields[0], 'abc')).toBe('abc');
    expect(checkFieldValue(m.fields[0], null)).toBe(null);
    expect(() => checkFieldValue(m.fields[0], '')).toThrow();
    expect(() => checkFieldValue(m.fields[0], { id: 'x' })).toThrow();
    expect(formatValue(m.fields[0], 'abc')).toBe('');
    expect(() => defineModel({ name: 'img.bad', fields: [{ name: 'photo', type: 'image', searchable: true }] })).toThrow(/image/);
  });
});

describe('presence-only fields', () => {
  const m = defineModel({
    name: 'presence.test',
    fields: [
      { name: 'username', type: 'char', searchable: true },
      { name: 'services.password.bcrypt', type: 'char', searchable: true, presenceOnly: true },
    ],
  });
  const f = m.fields[1];

  it('is never published', () => {
    expect(modelProjection(m)).toEqual({ username: 1 });
  });

  it('allows only set and not set', () => {
    expect(domainToSelector(m, [{ field: f.name, op: 'set' }])).toEqual({ 'services.password.bcrypt': { $nin: [null, ''] } });
    expect(domainToSelector(m, [{ field: f.name, op: 'not set' }])).toEqual({ 'services.password.bcrypt': { $in: [null, ''] } });
    expect(() => domainToSelector(m, [{ field: f.name, op: '=', value: '$2b$10' }])).toThrow(/only "set"/);
    expect(() => domainToSelector(m, [{ field: f.name, op: 'ilike', value: '$2' }])).toThrow(/only "set"/);
    expect(isGroupable(f)).toBe(false);
  });

  it('refuses unsafe combinations', () => {
    const bad = (extra: object) => () =>
      defineModel({ name: 'p.bad', fields: [{ name: 'secret', type: 'char', presenceOnly: true, searchable: true, ...extra }] });
    expect(bad({ editable: true })).toThrow(/presence-only/);
    expect(bad({ sortable: true })).toThrow(/presence-only/);
    expect(bad({ searchable: false })).toThrow(/presence-only/);
    expect(bad({})).not.toThrow();
  });
});

describe('search-only fields', () => {
  const m = defineModel({
    name: 'searchonly.test',
    fields: [
      { name: 'username', type: 'char', searchable: true },
      { name: 'qualification', type: 'char', searchable: true, searchOnly: true },
      { name: 'role', type: 'selection', searchable: true, searchOnly: true, selection: [['admin', 'Admin'], ['trainee', 'Trainee']] },
    ],
  });

  it('is never published or grouped', () => {
    expect(modelProjection(m)).toEqual({ username: 1 });
    expect(isGroupable(m.fields[2])).toBe(false);
  });

  it('finds its conditions and their checked values', () => {
    const q = { field: 'qualification', op: '=' as const, value: 'QF1' };
    const r = { field: 'role', op: 'in' as const, value: ['admin'] };
    const domain = [{ field: 'username', op: 'ilike' as const, value: 'a' }, { or: [q, r] }];
    expect(searchOnlyConditions(m, domain)).toEqual([q, r]);
    expect(conditionValue(m, r)).toEqual(['admin']);
    expect(() => conditionValue(m, { field: 'role', op: '=', value: 'root' })).toThrow(/unknown selection/);
    const computed = new Map<Condition, Record<string, unknown>>([
      [q, { _id: { $in: ['u1'] } }],
      [r, { _id: { $in: ['u2'] } }],
    ]);
    expect(domainToSelector(m, domain, computed)).toEqual({
      $and: [{ username: { $regex: 'a', $options: 'i' } }, { $or: [{ _id: { $in: ['u1'] } }, { _id: { $in: ['u2'] } }] }],
    });
  });

  it('refuses to run without the server selectors', () => {
    expect(() => domainToSelector(m, [{ field: 'qualification', op: '=', value: 'QF1' }])).toThrow(/server only/);
  });

  it('refuses unsafe combinations', () => {
    expect(() =>
      defineModel({ name: 's.bad', fields: [{ name: 'x', type: 'char', searchOnly: true, searchable: true, editable: true }] }),
    ).toThrow(/search-only/);
    expect(() => defineModel({ name: 's.bad2', fields: [{ name: 'x', type: 'char', searchOnly: true }] })).toThrow(/search-only/);
  });
});
