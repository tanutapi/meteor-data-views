import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPath, withPathsSet } from '../shared/path';
import { defineModel, type ModelDef } from '../shared/model';

// Minimal stand-ins for the Meteor packages the server code imports.
const methods: Record<string, (...args: any[]) => any> = {};
vi.mock('meteor/meteor', () => {
  class MeteorError extends Error {
    constructor(public error: string, public reason?: string, public details?: string) {
      super(reason ?? error);
    }
  }
  return {
    Meteor: {
      isDevelopment: false,
      Error: MeteorError,
      methods: (defs: Record<string, (...args: any[]) => any>) => Object.assign(methods, defs),
      publish: () => {},
    },
  };
});
vi.mock('meteor/check', () => ({
  check: () => {},
  Match: { ObjectIncluding: () => ({}), Maybe: () => ({}), Where: () => ({}) },
}));

const { defineListSource } = await import('./listSource');

type Doc = { _id: string } & Record<string, unknown>;

/** Equality-only selector matching, with $and: enough for these scopes. */
function matches(doc: Record<string, unknown>, selector: Record<string, unknown>): boolean {
  return Object.entries(selector).every(([k, v]) =>
    k === '$and' ? (v as Record<string, unknown>[]).every((s) => matches(doc, s)) : getPath(doc, k) === v,
  );
}

function fakeCollection(docs: Doc[], dbMatches = matches) {
  return {
    docs,
    findOneAsync: async (sel: Record<string, unknown>) => docs.find((d) => dbMatches(d, sel)),
    updateAsync: async (sel: Record<string, unknown>, mod: { $set?: Record<string, unknown>; $unset?: Record<string, ''> }) => {
      const i = docs.findIndex((d) => dbMatches(d, sel));
      if (i < 0) return 0;
      let next = withPathsSet(docs[i], mod.$set ?? {}) as Doc;
      for (const k of Object.keys(mod.$unset ?? {})) delete next[k];
      docs[i] = next;
      return 1;
    },
    insertAsync: async (doc: Record<string, unknown>) => {
      const _id = `n${docs.length + 1}`;
      docs.push({ _id, ...doc });
      return _id;
    },
    removeAsync: async () => 0,
  };
}

const model = defineModel({
  name: 'test.scoped',
  fields: [
    { name: 'name', type: 'char', editable: true },
    { name: 'companyId', type: 'char', editable: true },
  ],
});
const scope = () => ({ companyId: 'c1' });
const call = (name: string, ...args: unknown[]) => methods[name].apply({ userId: 'u1' }, args);

beforeEach(() => {
  for (const k of Object.keys(methods)) delete methods[k];
  (globalThis as any).Package = {
    minimongo: {
      Minimongo: {
        Matcher: class {
          constructor(private sel: Record<string, unknown>) {}
          documentMatches(doc: Record<string, unknown>) {
            return { result: matches(doc, this.sel) };
          }
        },
      },
    },
  };
});
afterEach(() => {
  delete (globalThis as any).Package;
});

describe('write', () => {
  it('does not call write.handler for a change that leaves scope', async () => {
    const handler = vi.fn();
    defineListSource({ model, collection: fakeCollection([{ _id: 'a', name: 'A', companyId: 'c1' }]) as any, scope, write: { handler } });
    await expect(call('mdv.test.scoped.write', { id: 'a', values: { companyId: 'c2' } })).rejects.toThrow(/outside/);
    expect(handler).not.toHaveBeenCalled();
  });

  it('calls write.handler for a change inside scope', async () => {
    const handler = vi.fn();
    defineListSource({ model, collection: fakeCollection([{ _id: 'a', name: 'A', companyId: 'c1' }]) as any, scope, write: { handler } });
    await call('mdv.test.scoped.write', { id: 'a', values: { name: 'B' } });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('undoes a default save that the database finds out of scope, even when the matcher passed', async () => {
    // Minimongo says yes to everything; the database is the stricter one.
    (globalThis as any).Package.minimongo.Minimongo.Matcher = class {
      documentMatches() {
        return { result: true };
      }
    };
    const col = fakeCollection([{ _id: 'a', name: 'A', companyId: 'c1' }]);
    defineListSource({ model, collection: col as any, scope, write: {} });
    await expect(call('mdv.test.scoped.write', { id: 'a', values: { companyId: 'c2' } })).rejects.toThrow(/outside/);
    expect(col.docs[0]).toMatchObject({ companyId: 'c1', name: 'A' });
  });
});

describe('create', () => {
  it('does not call create.handler when the values are out of scope', async () => {
    const handler = vi.fn(async () => 'x');
    defineListSource({ model, collection: fakeCollection([]) as any, scope, create: { handler } });
    await expect(call('mdv.test.scoped.create', { values: { name: 'A', companyId: 'c2' } })).rejects.toThrow(/outside/);
    expect(handler).not.toHaveBeenCalled();
  });

  it('lets create.defaults supply the scope fields', async () => {
    const col = fakeCollection([]);
    const handler = vi.fn(async (values: Record<string, unknown>) => col.insertAsync(values));
    defineListSource({ model, collection: col as any, scope, create: { handler, defaults: () => ({ companyId: 'c1' }) } });
    await expect(call('mdv.test.scoped.create', { values: { name: 'A', companyId: 'c2' } })).resolves.toBe('n1');
    expect(handler).toHaveBeenCalledOnce();
  });
});

describe('model check', () => {
  it('refuses a model object that skips defineModel and breaks its rules', () => {
    const bad = {
      name: 'test.bad',
      fields: [{ name: 'services.password', type: 'char', searchable: true, presenceOnly: true, editable: true }],
    } as ModelDef;
    expect(() => defineListSource({ model: bad, collection: fakeCollection([]) as any, scope })).toThrow(/presence-only/);
  });
});
