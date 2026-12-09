import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import type { Mongo } from 'meteor/mongo';
import { defineModel, type ModelDef } from '../shared/model';
import {
  domainToSelector,
  searchOnlyConditions,
  conditionValue,
  type Condition,
  type Domain,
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
import {
  createMethodName,
  missingRequired,
  RecordError,
  sanitizeValues,
  writeMethodName,
  defaultValues,
  type CreateParams,
  type RecordValues,
  type WriteParams,
} from '../shared/record';
import { checkActionHandlers, checkActionParams, isActionTarget, type ActionResult, type ActionTarget } from '../shared/actions';
import { expandPaths, getPath, withPathsSet } from '../shared/path';
import { relationAllows } from './relation';
import { fieldLabel } from '../shared/model';
import { isLiveKey, LIVE_SIGNAL_COLLECTION, livePublicationName, liveWatchedFields } from '../shared/live';

type Selector = Record<string, unknown>;

export interface ListSourceOptions<T extends { _id: string }> {
  model: ModelDef;
  collection: Mongo.Collection<T>;
  /**
   * Which records this user may read. Return a Mongo selector that is ANDed with
   * every search and publication, `{}` for everything, or `null` to deny access.
   * Defaults to logged-in users seeing everything (with a warning in development).
   */
  scope?: (userId: string | null) => Selector | null | Promise<Selector | null>;
  /** Largest page size a client may ask for. Default 200. */
  maxLimit?: number;
  /**
   * Handlers for the actions declared in `model.actions`, by name. Each runs on the
   * selected ids after they are checked against `scope`.
   */
  actions?: Record<string, ActionHandler<T>>;
  /**
   * Turns on method `mdv.<model>.write` for the form view. Only fields marked
   * `editable` can be written, and only on records inside `scope`.
   */
  write?: WriteOptions<T>;
  /** Turns on method `mdv.<model>.create` for the form view's New button. */
  create?: CreateOptions;
  /**
   * Turns on publication `mdv.<model>.live` for lists with `live` set: it
   * watches the records matching the list's search and tells the client when
   * they change, so rows, counts and totals stay current. `true` uses the defaults.
   */
  live?: boolean | LiveOptions;
  /**
   * Server search for the model's `searchOnly` fields, by field name: turns one
   * condition into a selector on this collection, e.g. `{ _id: { $in: ids } }`
   * from another collection. Runs for every search, count, group, live list and
   * "Select all" action that uses the field. Throw a Meteor.Error to refuse.
   */
  search?: Record<string, SearchHandler>;
}

export interface SearchCondition {
  op: Condition['op'];
  /** The checked value: coerced to the field's type, a list for `in` / `not in`, undefined for `set` / `not set`. */
  value: unknown;
}

export type SearchHandler = (
  cond: SearchCondition,
  ctx: { userId: string | null },
) => Selector | Promise<Selector>;

export interface LiveOptions {
  /** At most one signal per this many milliseconds per list. Default 300. */
  throttleMs?: number;
  /**
   * Above this many matching records the server stops watching each record and
   * polls the count instead (only additions and removals are noticed). Default 10,000.
   */
  maxWatched?: number;
  /** Poll interval when over `maxWatched`. Default 10,000 ms. */
  pollMs?: number;
}

export interface WriteOptions<T extends { _id: string }> {
  /** Extra permission check on the record (only declared fields are loaded). Default: allowed. */
  allowed?: (userId: string | null, doc: T) => boolean | Promise<boolean>;
  /**
   * Business rules after the type checks, e.g. a unique email. Throw a
   * Meteor.Error to refuse; its reason is shown to the user.
   */
  validate?: (values: RecordValues, doc: T, userId: string | null) => void | Promise<void>;
  /**
   * Saves the record yourself instead of the default `$set`, e.g. to call an
   * existing method that keeps an audit trail. Runs after the scope, `allowed`,
   * type, required and `validate` checks, with the clean changed values (keys are
   * field names, possibly dotted; `null` clears a field). The changed record
   * must still match `scope`: it is tested before the handler runs and again
   * after. Throw a Meteor.Error to refuse; its reason is shown to the user.
   */
  handler?: (values: RecordValues, doc: T, userId: string | null) => void | Promise<void>;
}

export interface CreateOptions {
  allowed?: (userId: string | null) => boolean | Promise<boolean>;
  /**
   * Server-side fields of the new record, such as `ownerId` or `createdAt`. They
   * win over client values. The new record must match `scope`, or it is refused.
   */
  defaults?: (userId: string | null) => RecordValues | Promise<RecordValues>;
  validate?: (values: RecordValues, userId: string | null) => void | Promise<void>;
  /**
   * Creates the record yourself instead of the default insert (e.g. through
   * `Accounts.createUser`) and returns its id. Gets the checked values merged
   * with `defaults`, keys as field names (possibly dotted). Those values must
   * match `scope` before the handler runs, so give scope fields such as
   * `companyId` in `defaults`, not in the handler. The saved record is checked
   * again after: if it is out of scope the method throws, but the handler's
   * record is left in place.
   */
  handler?: (values: RecordValues, userId: string | null) => string | Promise<string>;
}

export interface ActionContext<T extends { _id: string }> {
  /** Selected records the user can read (already filtered by `scope`). */
  ids: string[];
  userId: string | null;
  collection: Mongo.Collection<T>;
  model: ModelDef;
  /**
   * Checked values of the action's `params` (empty object when it has none).
   * They may be secrets such as a new password: don't log or store them as-is.
   */
  params: RecordValues;
}

export interface ActionHandler<T extends { _id: string }> {
  run: (ctx: ActionContext<T>) => Promise<ActionResult | void> | ActionResult | void;
  /** Extra permission check, e.g. only admins may delete. Default: allowed. */
  allowed?: (userId: string | null) => boolean | Promise<boolean>;
  /** Most records one run may touch. Default 1000. */
  maxRecords?: number;
}

const defaultScope = (userId: string | null) => (userId ? {} : null);

interface ScopeMatcher {
  documentMatches(doc: unknown): { result: boolean };
}

/**
 * Minimongo's matcher for a scope selector, to test a record before it is saved.
 * `null` when minimongo isn't loaded or can't run the selector (e.g. `$where`,
 * `$text`); callers then check the saved record in the database instead.
 */
function scopeMatcher(scopeSelector: Selector): ScopeMatcher | null {
  const Minimongo = (globalThis as any).Package?.minimongo?.Minimongo;
  if (!Minimongo?.Matcher) return null;
  try {
    return new Minimongo.Matcher(scopeSelector) as ScopeMatcher;
  } catch {
    return null;
  }
}

const OUT_OF_SCOPE = 'This change would move the record outside what you can read';

/**
 * Registers the endpoints a list view needs:
 * - method `mdv.<model>.search`: returns `{ total, ids }` for one page;
 * - publication `mdv.<model>.byIds`: publishes those ids, declared fields only.
 *
 * Both re-apply `scope`, so a client can't read records it couldn't find.
 */
export function defineListSource<T extends { _id: string }>(options: ListSourceOptions<T>) {
  if (!options.scope && Meteor.isDevelopment) {
    console.warn(
      `meteor-data-views: defineListSource for "${options.model.name}" has no \`scope\`, so every logged-in user can read all of its records. ` +
        'Pass `scope: (userId) => selector | null` to restrict them, or `scope: (userId) => (userId ? {} : null)` to keep this behaviour.',
    );
  }
  const { model, collection, scope = defaultScope, maxLimit = 200, actions = {}, write, create, live, search = {} } = options;
  // Re-check the model here too, in case it wasn't built with defineModel: the
  // rules it enforces (valid paths, presence-only fields not editable, ...) are
  // what keep the methods below safe.
  defineModel(model);
  for (const f of model.fields) {
    if (f.searchOnly && typeof search[f.name] !== 'function') {
      throw new Error(`meteor-data-views: search-only field "${f.name}" of model ${model.name} has no \`search\` handler`);
    }
  }
  for (const name of Object.keys(search)) {
    if (!model.fields.some((f) => f.name === name && f.searchOnly)) {
      throw new Error(`meteor-data-views: search handler "${name}" is not a searchOnly field of model ${model.name}`);
    }
  }

  /** domainToSelector, with search-only conditions resolved by their server handlers. */
  const resolveDomain = async (domain: unknown, userId: string | null): Promise<Selector> => {
    const conds = searchOnlyConditions(model, domain as Domain);
    if (conds.length === 0) return domainToSelector(model, domain as Domain);
    const computed = new Map<Condition, Record<string, unknown>>();
    for (const cond of conds) {
      const sel = await search[cond.field]({ op: cond.op, value: conditionValue(model, cond) }, { userId });
      if (!sel || typeof sel !== 'object') throw new Error(`meteor-data-views: search handler "${cond.field}" must return a selector`);
      computed.set(cond, sel as Record<string, unknown>);
    }
    return domainToSelector(model, domain as Domain, computed);
  };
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
      if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');

      let selector: Selector;
      let sort: Record<string, 1 | -1>;
      try {
        selector = await resolveDomain(params.domain, this.userId);
        sort = sortToMongo(model, params.sort);
      } catch (e) {
        if (e instanceof QueryError) throw new Meteor.Error('mdv.bad-query', e.message);
        throw e;
      }
      const { offset, limit } = normalizePaging(params.offset, params.limit, maxLimit);
      const full = withScope(scopeSelector, selector);

      const wantAggregates = params.aggregates === true && hasAggregates;
      const previousIds = Array.isArray(params.previousIds)
        ? params.previousIds.filter((x): x is string => typeof x === 'string').slice(0, maxLimit)
        : null;
      const [total, docs, totals, stillThere] = await Promise.all([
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
        previousIds?.length
          ? collection
              .find(withScope(scopeSelector, { $and: [selector, { _id: { $in: previousIds } }] }) as Mongo.Selector<T>, {
                fields: { _id: 1 },
              } as any)
              .fetchAsync()
          : Promise.resolve(null),
      ]);
      const page: ListPage = { total, ids: docs.map((d) => d._id) };
      if (previousIds) {
        const kept = new Set((stillThere ?? []).map((d) => d._id));
        page.gone = previousIds.filter((x) => !kept.has(x));
      }
      if (totals) page.aggregates = readAggregates(model, totals[0] as Record<string, unknown> | undefined);
      return page;
    },
  });

  Meteor.methods({
    async [groupsMethodName(model)](this: Meteor.MethodThisType, params: GroupParams): Promise<GroupPage> {
      check(params, Match.ObjectIncluding({ groupBy: String }));
      const scopeSelector = await scope(this.userId);
      if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');
      const { limit } = normalizePaging(0, params.limit, maxLimit);
      let pipeline: Record<string, unknown>[];
      try {
        const selector = withScope(scopeSelector, await resolveDomain(params.domain, this.userId));
        pipeline = groupPipeline(model, selector, params.groupBy, limit);
      } catch (e) {
        if (e instanceof QueryError) throw new Meteor.Error('mdv.bad-query', e.message);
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
        params: { name: string; target: ActionTarget; params?: RecordValues },
      ): Promise<ActionResult> {
        check(params, Match.ObjectIncluding({ name: String }));
        const handler = Object.prototype.hasOwnProperty.call(actions, params.name) ? actions[params.name] : undefined;
        if (!handler) throw new Meteor.Error('mdv.unknown-action', 'Unknown action');
        if (!isActionTarget(params.target)) throw new Meteor.Error('mdv.bad-query', 'Invalid target');
        const def = model.actions!.find((a) => a.name === params.name)!;
        let actionParams: RecordValues;
        try {
          actionParams = checkActionParams(def, params.params);
        } catch (e) {
          return toMeteorError(e);
        }
        for (const p of def.params ?? []) {
          const v = actionParams[p.name];
          if (p.type === 'many2one' && typeof v === 'string' && !(await relationAllows(p.relation!, this.userId, v))) {
            return toMeteorError(new RecordError([{ field: p.name, message: `${p.label ?? p.name}: unknown record` }]));
          }
        }

        const scopeSelector = await scope(this.userId);
        if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');
        if (handler.allowed && !(await handler.allowed(this.userId))) {
          throw new Meteor.Error('mdv.forbidden', 'You are not allowed to run this action');
        }

        const maxRecords = handler.maxRecords ?? 1000;
        let selector: Selector;
        try {
          if ('ids' in params.target) {
            if (params.target.ids.length > maxRecords) throw new QueryError(`At most ${maxRecords} records per action`);
            selector = { _id: { $in: params.target.ids } };
          } else {
            selector = await resolveDomain(params.target.domain, this.userId);
          }
        } catch (e) {
          if (e instanceof QueryError) throw new Meteor.Error('mdv.bad-query', e.message);
          throw e;
        }

        const docs = await collection
          .find(withScope(scopeSelector, selector) as Mongo.Selector<T>, { fields: { _id: 1 }, limit: maxRecords + 1 } as any)
          .fetchAsync();
        if (docs.length > maxRecords) {
          throw new Meteor.Error('mdv.too-many', `At most ${maxRecords} records per action`);
        }
        const result = await handler.run({ ids: docs.map((d) => d._id), userId: this.userId, collection, model, params: actionParams });
        return result ?? {};
      },
    });
  }

  const toMeteorError = (e: unknown): never => {
    if (e instanceof RecordError) {
      throw new Meteor.Error('mdv.invalid', e.message, JSON.stringify({ fields: e.errors.map((x) => x.field) }));
    }
    throw e;
  };

  // A many2one value must be a record of its relation that this user may pick.
  const checkRelations = async (values: RecordValues, userId: string | null) => {
    const errors: { field: string; message: string }[] = [];
    for (const f of model.fields) {
      if (f.type !== 'many2one' || !f.relation) continue;
      const v = values[f.name];
      if (typeof v !== 'string') continue;
      if (!(await relationAllows(f.relation, userId, v))) {
        errors.push({ field: f.name, message: `${fieldLabel(f)}: unknown record` });
      }
    }
    if (errors.length) toMeteorError(new RecordError(errors));
  };

  // Values a scope check can test: virtual fields aren't stored at their name.
  const virtualNames = new Set(model.fields.filter((f) => f.virtual).map((f) => f.name));
  const storedValues = (values: RecordValues): RecordValues =>
    Object.fromEntries(Object.entries(values).filter(([k]) => !virtualNames.has(k)));

  // Editable virtual fields aren't stored at their name, so only app code can save them.
  const editableVirtual = model.fields.filter((f) => f.virtual && f.editable).map((f) => f.name);
  if (editableVirtual.length && write && !write.handler) {
    throw new Error(`meteor-data-views: model ${model.name} has editable virtual fields (${editableVirtual.join(', ')}); give write.handler`);
  }
  if (editableVirtual.length && create && !create.handler) {
    throw new Error(`meteor-data-views: model ${model.name} has editable virtual fields (${editableVirtual.join(', ')}); give create.handler`);
  }

  // The default save takes any file id for an image field; the app has to check it is the user's file.
  const editableImages = model.fields.filter((f) => f.type === 'image' && f.editable).map((f) => f.name);
  if (editableImages.length && Meteor.isDevelopment) {
    const unchecked = [
      write && !write.handler && !write.validate ? 'write' : '',
      create && !create.handler && !create.validate ? 'create' : '',
    ].filter(Boolean);
    if (unchecked.length) {
      console.warn(
        `meteor-data-views: model ${model.name} has editable image fields (${editableImages.join(', ')}) but ${unchecked.join(' and ')} ` +
          'has no handler or validate, so any file id is saved as is. Check in one of them that the file exists and belongs to the user.',
      );
    }
  }

  if (write) {
    Meteor.methods({
      async [writeMethodName(model)](this: Meteor.MethodThisType, params: WriteParams): Promise<void> {
        check(params, { id: String, values: Object });
        const scopeSelector = await scope(this.userId);
        if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');
        const doc = (await collection.findOneAsync(
          withScope(scopeSelector, { _id: params.id }) as Mongo.Selector<T>,
          { fields: projection } as any,
        )) as T | undefined;
        if (!doc) throw new Meteor.Error('mdv.not-found', 'This record does not exist or you cannot read it');
        if (write.allowed && !(await write.allowed(this.userId, doc))) {
          throw new Meteor.Error('mdv.forbidden', 'You are not allowed to change this record');
        }
        let values: RecordValues;
        try {
          values = sanitizeValues(model, params.values);
          const missing = missingRequired(model, values, Object.keys(values));
          if (missing.length) throw new RecordError(missing);
        } catch (e) {
          return toMeteorError(e);
        }
        if (Object.keys(values).length === 0) return;
        await checkRelations(values, this.userId);
        await write.validate?.(values, doc, this.userId);
        const scoped = withScope(scopeSelector, { _id: params.id }) as Mongo.Selector<T>;
        const stillVisible = async () =>
          !!(await collection.findOneAsync(scoped, { fields: { _id: 1 } } as any));
        // The saved record must still match `scope`, or a user could move it out of
        // their reach, e.g. into another company by changing an editable companyId.
        // Test the change before saving it, for the default save and for write.handler.
        const before = (await collection.findOneAsync(scoped)) as Record<string, unknown> | undefined;
        if (!before) throw new Meteor.Error('mdv.not-found', 'This record does not exist or you cannot read it');
        const matcher = scopeMatcher(scopeSelector);
        if (matcher && !matcher.documentMatches(withPathsSet(before, storedValues(values))).result) {
          throw new Meteor.Error('mdv.forbidden', OUT_OF_SCOPE);
        }
        if (write.handler) {
          await write.handler(values, doc, this.userId);
          // The handler saved it its own way; like create.handler, its change is left in place.
          if (!(await stillVisible())) throw new Meteor.Error('mdv.forbidden', OUT_OF_SCOPE);
          return;
        }
        // Dotted keys (`profile.name`) set one embedded field and keep its siblings.
        const n = await collection.updateAsync(scoped, { $set: values } as any);
        if (!n) throw new Meteor.Error('mdv.not-found', 'This record does not exist or you cannot read it');
        // Check the saved record in the database as well: Minimongo may read a scope
        // differently from Mongo, and two writes at once can each pass the check above
        // but not together.
        if (!(await stillVisible())) {
          // Undo this change, then refuse it.
          const $set: Record<string, unknown> = {};
          const $unset: Record<string, ''> = {};
          for (const k of Object.keys(values)) {
            const old = getPath(before, k);
            if (old === undefined) $unset[k] = '';
            else $set[k] = old;
          }
          await collection.updateAsync({ _id: params.id } as Mongo.Selector<T>, {
            ...(Object.keys($set).length ? { $set } : {}),
            ...(Object.keys($unset).length ? { $unset } : {}),
          } as any);
          throw new Meteor.Error('mdv.forbidden', OUT_OF_SCOPE);
        }
      },
    });
  }

  if (create) {
    Meteor.methods({
      async [createMethodName(model)](this: Meteor.MethodThisType, params: CreateParams): Promise<string> {
        check(params, { values: Object });
        const scopeSelector = await scope(this.userId);
        if (!scopeSelector) throw new Meteor.Error('mdv.forbidden', 'Access denied');
        if (create.allowed && !(await create.allowed(this.userId))) {
          throw new Meteor.Error('mdv.forbidden', 'You are not allowed to create records');
        }
        let values: RecordValues;
        try {
          // Model defaults fill fields the client left out, then the client's values.
          const withDefaults = { ...defaultValues(model), ...(params.values as RecordValues) };
          for (const k of Object.keys(withDefaults)) {
            if (!(k in (params.values as RecordValues)) && !model.fields.find((f) => f.name === k)?.editable) {
              delete withDefaults[k];
            }
          }
          values = sanitizeValues(model, withDefaults);
          const missing = missingRequired(model, values).filter((m) => model.fields.find((f) => f.name === m.field)?.editable);
          if (missing.length) throw new RecordError(missing);
        } catch (e) {
          return toMeteorError(e);
        }
        await checkRelations(values, this.userId);
        await create.validate?.(values, this.userId);
        const serverValues = (await create.defaults?.(this.userId)) ?? {};
        const merged = { ...values, ...serverValues };
        // Refuse before saving, so an out-of-scope record never exists, even briefly.
        // With create.handler, scope fields must come from the values or `defaults`.
        const matcher = scopeMatcher(scopeSelector);
        if (matcher && !matcher.documentMatches(expandPaths(storedValues(merged))).result) {
          throw new Meteor.Error('mdv.forbidden', 'The new record would be outside what you can read');
        }
        let id: string;
        if (create.handler) {
          id = await create.handler(merged, this.userId);
        } else {
          id = await collection.insertAsync(expandPaths(merged) as any);
        }
        if (typeof id !== 'string' || !id) throw new Meteor.Error('mdv.create-failed', 'The record was not created');
        const visible = await collection.findOneAsync(
          withScope(scopeSelector, { _id: id }) as Mongo.Selector<T>,
          { fields: { _id: 1 } } as any,
        );
        if (!visible) {
          if (!create.handler) await collection.removeAsync({ _id: id } as Mongo.Selector<T>);
          throw new Meteor.Error('mdv.forbidden', 'The new record would be outside what you can read');
        }
        return id;
      },
    });
  }

  Meteor.publish(listPublicationName(model), async function (ids: unknown) {
    check(ids, [String]);
    if ((ids as string[]).length > maxLimit) throw new Meteor.Error('mdv.bad-query', 'Too many ids');
    const scopeSelector = await scope(this.userId);
    if (!scopeSelector) return this.ready();
    return collection.find(
      withScope(scopeSelector, { _id: { $in: ids } }) as Mongo.Selector<T>,
      { fields: projection } as any,
    );
  });

  if (live) {
    const { throttleMs = 300, maxWatched = 10_000, pollMs = 10_000 } = live === true ? {} : live;
    const watched = liveWatchedFields(model);

    Meteor.publish(livePublicationName(model), async function (params: unknown) {
      check(params, Match.ObjectIncluding({ key: String }));
      const { key, domain } = params as { key: string; domain?: unknown };
      if (!isLiveKey(key)) throw new Meteor.Error('mdv.bad-query', 'Invalid key');
      const scopeSelector = await scope(this.userId);
      if (!scopeSelector) return this.ready();
      let selector: Selector;
      try {
        selector = withScope(scopeSelector, await resolveDomain(domain, this.userId));
      } catch (e) {
        if (e instanceof QueryError) throw new Meteor.Error('mdv.bad-query', e.message);
        throw e;
      }

      let v = 0;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let stopped = false;
      // Throttle: the first change starts a timer; changes until it fires are
      // folded into one signal, so a bulk update sends one, not thousands.
      const bump = () => {
        if (stopped || timer) return;
        timer = setTimeout(() => {
          timer = null;
          if (stopped) return;
          v += 1;
          this.changed(LIVE_SIGNAL_COLLECTION, key, { v });
        }, throttleMs);
      };
      const cursor = () => collection.find(selector as Mongo.Selector<T>, { fields: watched } as any);

      const count = await collection.find(selector as Mongo.Selector<T>).countAsync();
      let stop: () => void;
      if (count > maxWatched) {
        let last = count;
        const interval = setInterval(async () => {
          try {
            const n = await collection.find(selector as Mongo.Selector<T>).countAsync();
            if (n !== last) {
              last = n;
              bump();
            }
          } catch {
            // keep polling; a transient database error shouldn't end the subscription
          }
        }, pollMs);
        stop = () => clearInterval(interval);
        this.added(LIVE_SIGNAL_COLLECTION, key, { v, polling: true });
      } else {
        let initializing = true;
        const handle: { stop: () => void } = await (cursor() as any).observeChangesAsync({
          added: () => {
            if (!initializing) bump();
          },
          changed: bump,
          removed: bump,
        });
        initializing = false;
        stop = () => handle.stop();
        this.added(LIVE_SIGNAL_COLLECTION, key, { v });
      }
      this.onStop(() => {
        stopped = true;
        if (timer) clearTimeout(timer);
        stop();
      });
      this.ready();
    });
  }
}

