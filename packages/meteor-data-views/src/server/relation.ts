import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import type { Mongo } from 'meteor/mongo';
import { getPath, isValidFieldPath } from '../shared/path';
import { escapeRegExp } from '../shared/query';
import {
  MAX_RELATION_IDS,
  RELATION_NAME,
  relationLabelsMethodName,
  relationSearchMethodName,
  type RelationOption,
  type RelationSearchParams,
} from '../shared/relation';

type Selector = Record<string, unknown>;

export interface RelationOptions<T extends { _id: string }> {
  /** Name the model's fields use in `relation`, e.g. `departments`. */
  name: string;
  collection: Mongo.Collection<T>;
  /** Field shown in the picker and searched when typing (a dotted path is fine). Default `name`. */
  label?: string;
  /**
   * Which records this user may see and pick: a selector ANDed with every lookup,
   * `{}` for all, `null` to deny. Writes to a many2one field are refused unless
   * the id is inside it. Defaults to logged-in users seeing everything.
   */
  scope?: (userId: string | null) => Selector | null | Promise<Selector | null>;
  /** Most options one search returns. Default 20, at most 100. */
  searchLimit?: number;
}

interface Registered {
  exists: (userId: string | null, id: string) => Promise<boolean>;
}

const registry = new Map<string, Registered>();

const defaultScope = (userId: string | null) => (userId ? {} : null);

function withScope(scopeSelector: Selector, selector: Selector): Selector {
  const parts = [scopeSelector, selector].filter((s) => Object.keys(s).length > 0);
  if (parts.length === 0) return {};
  return parts.length === 1 ? parts[0] : { $and: parts };
}

/**
 * Registers a relation for `many2one` fields (and `tags` suggestions):
 * - method `mdv.rel.<name>.search` (`{ text, limit }`) → `[{ id, label }]`;
 * - method `mdv.rel.<name>.labels` (`ids`) → `[{ id, label }]`.
 * Only `_id` and the label field are ever read or returned.
 */
export function defineRelation<T extends { _id: string }>(options: RelationOptions<T>): void {
  if (!options.scope && Meteor.isDevelopment) {
    console.warn(
      `meteor-data-views: defineRelation "${options.name}" has no \`scope\`, so every logged-in user can look up the labels of all its records. ` +
        'Pass `scope: (userId) => selector | null` to restrict them, or `scope: (userId) => (userId ? {} : null)` to keep this behaviour.',
    );
  }
  const { name, collection, label = 'name', scope = defaultScope } = options;
  if (!RELATION_NAME.test(name)) throw new Error(`meteor-data-views: invalid relation name "${name}"`);
  if (!isValidFieldPath(label)) throw new Error(`meteor-data-views: invalid label field "${label}" in relation ${name}`);
  if (registry.has(name)) throw new Error(`meteor-data-views: relation "${name}" is defined twice`);
  const searchLimit = Math.min(Math.max(options.searchLimit ?? 20, 1), 100);
  const fields = { _id: 1, [label]: 1 };
  const toOption = (doc: any): RelationOption => {
    const v = getPath(doc, label);
    return { id: doc._id, label: v === null || v === undefined ? '' : String(v) };
  };

  Meteor.methods({
    async [relationSearchMethodName(name)](this: Meteor.MethodThisType, params: RelationSearchParams) {
      check(params, { text: Match.Maybe(String), limit: Match.Maybe(Number) });
      const scopeSelector = await scope(this.userId);
      if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');
      const text = (params.text ?? '').trim();
      if (text.length > 200) throw new Meteor.Error('mdv.bad-query', 'Search text too long');
      const selector = text ? { [label]: { $regex: escapeRegExp(text), $options: 'i' } } : {};
      const limit = Math.min(
        typeof params.limit === 'number' && Number.isInteger(params.limit) && params.limit > 0 ? params.limit : searchLimit,
        searchLimit,
      );
      const docs = await collection
        .find(withScope(scopeSelector, selector) as Mongo.Selector<T>, {
          fields,
          sort: { [label]: 1, _id: 1 },
          limit,
        } as any)
        .fetchAsync();
      return docs.map(toOption);
    },
    async [relationLabelsMethodName(name)](this: Meteor.MethodThisType, ids: string[]) {
      check(ids, [String]);
      if (ids.length > MAX_RELATION_IDS) throw new Meteor.Error('mdv.bad-query', 'Too many ids');
      const scopeSelector = await scope(this.userId);
      if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');
      if (ids.length === 0) return [];
      const docs = await collection
        .find(withScope(scopeSelector, { _id: { $in: ids } }) as Mongo.Selector<T>, { fields } as any)
        .fetchAsync();
      return docs.map(toOption);
    },
  });

  registry.set(name, {
    exists: async (userId, id) => {
      const scopeSelector = await scope(userId);
      if (!scopeSelector) return false;
      const doc = await collection.findOneAsync(withScope(scopeSelector, { _id: id }) as Mongo.Selector<T>, {
        fields: { _id: 1 },
      } as any);
      return !!doc;
    },
  });
}

/** Whether `id` is a record of `relation` that this user may pick. Unknown relations allow nothing. */
export async function relationAllows(relation: string, userId: string | null, id: string): Promise<boolean> {
  const r = registry.get(relation);
  if (!r) {
    // eslint-disable-next-line no-console
    console.warn(`meteor-data-views: relation "${relation}" is not defined; call defineRelation on the server`);
    return false;
  }
  return r.exists(userId, id);
}
