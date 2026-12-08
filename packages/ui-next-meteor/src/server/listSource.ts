import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import type { Mongo } from 'meteor/mongo';
import type { ModelDef } from '../shared/model';
import {
  domainToSelector,
  listMethodName,
  listPublicationName,
  modelProjection,
  normalizePaging,
  QueryError,
  sortToMongo,
  type ListPage,
  type ListParams,
} from '../shared/query';

type Selector = Record<string, unknown>;

export interface ListSourceOptions<T extends { _id: string }> {
  model: ModelDef;
  collection: Mongo.Collection<T>;
  /**
   * Which records this user may read. Return a Mongo selector that is ANDed with
   * every search and publication, `{}` for everything, or `null` to deny access.
   * Defaults to logged-in users seeing everything.
   */
  scope?: (userId: string | null) => Selector | null | Promise<Selector | null>;
  /** Largest page size a client may ask for. Default 200. */
  maxLimit?: number;
}

const defaultScope = (userId: string | null) => (userId ? {} : null);

/**
 * Registers the two endpoints a list view needs:
 * - method `ui-next.<model>.search`: returns `{ total, ids }` for one page;
 * - publication `ui-next.<model>.byIds`: publishes those ids, declared fields only.
 *
 * Both re-apply `scope`, so a client can't read records it couldn't find.
 */
export function defineListSource<T extends { _id: string }>(options: ListSourceOptions<T>) {
  const { model, collection, scope = defaultScope, maxLimit = 200 } = options;
  const projection = modelProjection(model);

  const withScope = (scopeSelector: Selector, selector: Selector): Selector => {
    const parts = [scopeSelector, selector].filter((s) => Object.keys(s).length > 0);
    if (parts.length === 0) return {};
    return parts.length === 1 ? parts[0] : { $and: parts };
  };

  Meteor.methods({
    async [listMethodName(model)](this: Meteor.MethodThisType, params: ListParams = {}): Promise<ListPage> {
      check(params, Match.ObjectIncluding({}));
      const scopeSelector = await scope(this.userId);
      if (!scopeSelector) throw new Meteor.Error('ui-next.forbidden', 'Access denied');

      let selector: Selector;
      let sort: Record<string, 1 | -1>;
      try {
        selector = domainToSelector(model, params.domain);
        sort = sortToMongo(model, params.sort);
      } catch (e) {
        if (e instanceof QueryError) throw new Meteor.Error('ui-next.bad-query', e.message);
        throw e;
      }
      const { offset, limit } = normalizePaging(params.offset, params.limit, maxLimit);
      const full = withScope(scopeSelector, selector);

      const [total, docs] = await Promise.all([
        collection.find(full as Mongo.Selector<T>).countAsync(),
        collection
          .find(full as Mongo.Selector<T>, { sort, skip: offset, limit, fields: { _id: 1 } } as any)
          .fetchAsync(),
      ]);
      return { total, ids: docs.map((d) => d._id) };
    },
  });

  Meteor.publish(listPublicationName(model), async function (ids: unknown) {
    check(ids, [String]);
    if ((ids as string[]).length > maxLimit) throw new Meteor.Error('ui-next.bad-query', 'Too many ids');
    const scopeSelector = await scope(this.userId);
    if (!scopeSelector) return this.ready();
    return collection.find(
      withScope(scopeSelector, { _id: { $in: ids } }) as Mongo.Selector<T>,
      { fields: projection } as any,
    );
  });
}
