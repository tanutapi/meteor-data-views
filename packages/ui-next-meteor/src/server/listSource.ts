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
  groupsMethodName,
  actionMethodName,
  type ListPage,
  type ListParams,
} from '../shared/query';
import { groupPipeline, type GroupPage, type GroupParams } from '../shared/groups';
import { aggregateAccumulators, aggregateFields, readAggregates } from '../shared/aggregates';
import { checkActionHandlers, isActionTarget, type ActionResult, type ActionTarget } from '../shared/actions';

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
  /**
   * Handlers for the actions declared in `model.actions`, by name. Each runs on the
   * selected ids after they are checked against `scope`.
   */
  actions?: Record<string, ActionHandler<T>>;
}

export interface ActionContext<T extends { _id: string }> {
  /** Selected records the user can read (already filtered by `scope`). */
  ids: string[];
  userId: string | null;
  collection: Mongo.Collection<T>;
  model: ModelDef;
}

export interface ActionHandler<T extends { _id: string }> {
  run: (ctx: ActionContext<T>) => Promise<ActionResult | void> | ActionResult | void;
  /** Extra permission check, e.g. only admins may delete. Default: allowed. */
  allowed?: (userId: string | null) => boolean | Promise<boolean>;
  /** Most records one run may touch. Default 1000. */
  maxRecords?: number;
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
  const { model, collection, scope = defaultScope, maxLimit = 200, actions = {} } = options;
  checkActionHandlers(model.name, model.actions, actions);
  const projection = modelProjection(model);
  const hasAggregates = aggregateFields(model).length > 0;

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

      const wantAggregates = params.aggregates === true && hasAggregates;
      const [total, docs, totals] = await Promise.all([
        collection.find(full as Mongo.Selector<T>).countAsync(),
        collection
          .find(full as Mongo.Selector<T>, { sort, skip: offset, limit, fields: { _id: 1 } } as any)
          .fetchAsync(),
        wantAggregates
          ? collection
              .rawCollection()
              .aggregate([{ $match: full }, { $group: { _id: null, ...aggregateAccumulators(model) } }])
              .toArray()
          : Promise.resolve(null),
      ]);
      const page: ListPage = { total, ids: docs.map((d) => d._id) };
      if (totals) page.aggregates = readAggregates(model, totals[0] as Record<string, unknown> | undefined);
      return page;
    },
  });

  Meteor.methods({
    async [groupsMethodName(model)](this: Meteor.MethodThisType, params: GroupParams): Promise<GroupPage> {
      check(params, Match.ObjectIncluding({ groupBy: String }));
      const scopeSelector = await scope(this.userId);
      if (!scopeSelector) throw new Meteor.Error('ui-next.forbidden', 'Access denied');
      const { limit } = normalizePaging(0, params.limit, maxLimit);
      let pipeline: Record<string, unknown>[];
      try {
        const selector = withScope(scopeSelector, domainToSelector(model, params.domain));
        pipeline = groupPipeline(model, selector, params.groupBy, limit);
      } catch (e) {
        if (e instanceof QueryError) throw new Meteor.Error('ui-next.bad-query', e.message);
        throw e;
      }
      const [result] = (await collection.rawCollection().aggregate(pipeline).toArray()) as Array<{
        groups: Array<{ _id: GroupPage['groups'][number]['key']; count: number } & Record<string, unknown>>;
        total: Array<{ n: number }>;
        all: Array<Record<string, unknown>>;
      }>;
      return {
        groups: (result?.groups ?? []).map((g) => ({
          key: g._id,
          count: g.count,
          ...(hasAggregates ? { aggregates: readAggregates(model, g) } : {}),
        })),
        totalGroups: result?.total[0]?.n ?? 0,
        ...(hasAggregates ? { aggregates: readAggregates(model, result?.all[0]) } : {}),
      };
    },
  });

  if (model.actions?.length) {
    Meteor.methods({
      async [actionMethodName(model)](
        this: Meteor.MethodThisType,
        params: { name: string; target: ActionTarget },
      ): Promise<ActionResult> {
        check(params, Match.ObjectIncluding({ name: String }));
        const handler = Object.prototype.hasOwnProperty.call(actions, params.name) ? actions[params.name] : undefined;
        if (!handler) throw new Meteor.Error('ui-next.unknown-action', 'Unknown action');
        if (!isActionTarget(params.target)) throw new Meteor.Error('ui-next.bad-query', 'Invalid target');

        const scopeSelector = await scope(this.userId);
        if (!scopeSelector) throw new Meteor.Error('ui-next.forbidden', 'Access denied');
        if (handler.allowed && !(await handler.allowed(this.userId))) {
          throw new Meteor.Error('ui-next.forbidden', 'You are not allowed to run this action');
        }

        const maxRecords = handler.maxRecords ?? 1000;
        let selector: Selector;
        try {
          if ('ids' in params.target) {
            if (params.target.ids.length > maxRecords) throw new QueryError(`At most ${maxRecords} records per action`);
            selector = { _id: { $in: params.target.ids } };
          } else {
            selector = domainToSelector(model, params.target.domain);
          }
        } catch (e) {
          if (e instanceof QueryError) throw new Meteor.Error('ui-next.bad-query', e.message);
          throw e;
        }

        const docs = await collection
          .find(withScope(scopeSelector, selector) as Mongo.Selector<T>, { fields: { _id: 1 }, limit: maxRecords + 1 } as any)
          .fetchAsync();
        if (docs.length > maxRecords) {
          throw new Meteor.Error('ui-next.too-many', `At most ${maxRecords} records per action`);
        }
        const result = await handler.run({ ids: docs.map((d) => d._id), userId: this.userId, collection, model });
        return result ?? {};
      },
    });
  }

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
