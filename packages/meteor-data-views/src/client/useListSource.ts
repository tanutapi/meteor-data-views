import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Meteor } from 'meteor/meteor';
import type { Mongo } from 'meteor/mongo';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import type { ModelDef } from '../shared/model';
import { aggregateFields, type Aggregates } from '../shared/aggregates';
import {
  listMethodName,
  listPublicationName,
  type Domain,
  type ListPage,
  type SortSpec,
} from '../shared/query';

export interface UseListSourceOptions {
  domain?: Domain;
  sort?: SortSpec;
  /** Rows per page. Default 80, like Odoo. */
  limit?: number;
  /** Set to false to skip loading, e.g. while the list is grouped. Default true. */
  enabled?: boolean;
  /** Change this value to reload the current page, e.g. after an action. */
  refreshKey?: unknown;
  /**
   * Load totals of the model's aggregate fields for the whole search (list
   * footer). Fetched once per search, not on every page. Default true.
   */
  aggregates?: boolean;
}

export interface ListSourceState<T> {
  /** Rows on the current page, in server order. Deleted rows drop out live. */
  rows: T[];
  total: number;
  /** Totals over the whole search, for fields with `aggregate`. */
  aggregates: Aggregates | null;
  offset: number;
  limit: number;
  /** True while the method or subscription is loading. */
  loading: boolean;
  error: Meteor.Error | Error | null;
  setOffset: (offset: number) => void;
  next: () => void;
  previous: () => void;
  /** Re-run the search, e.g. to pick up records created since the page loaded. */
  refresh: () => void;
}

/**
 * Loads one page of a list: calls the search method for the page's ids, then
 * subscribes to those ids. Records added by others don't shift the page;
 * changing domain or sort goes back to the first page.
 */
export function useListSource<T extends { _id: string }>(
  model: ModelDef,
  collection: Mongo.Collection<T>,
  { domain = [], sort = [], limit = 80, enabled = true, refreshKey, aggregates: withAggregates = true }: UseListSourceOptions = {},
): ListSourceState<T> {
  const queryKey = JSON.stringify([domain, sort, limit]);
  const [offset, setOffsetState] = useState(0);
  const [page, setPage] = useState<ListPage>({ total: 0, ids: [] });
  const [calling, setCalling] = useState(true);
  const [error, setError] = useState<Meteor.Error | Error | null>(null);
  const [nonce, setNonce] = useState(0);
  const requestId = useRef(0);
  const [aggregates, setAggregates] = useState<Aggregates | null>(null);
  // The search the current totals belong to: [query, nonce, refreshKey].
  const aggregatesFor = useRef<unknown[] | null>(null);
  const wantsAggregates = withAggregates && aggregateFields(model).length > 0;

  // Back to page 1 whenever the query changes.
  const lastKey = useRef(queryKey);
  let effectiveOffset = offset;
  if (lastKey.current !== queryKey) {
    lastKey.current = queryKey;
    effectiveOffset = 0;
    if (offset !== 0) setOffsetState(0);
  }

  useEffect(() => {
    const id = ++requestId.current;
    if (!enabled) {
      setPage({ total: 0, ids: [] });
      setCalling(false);
      return;
    }
    setCalling(true);
    const aggKey = [JSON.stringify([domain]), nonce, refreshKey];
    const prev = aggregatesFor.current;
    const needAggregates =
      wantsAggregates && !(prev && prev[0] === aggKey[0] && prev[1] === aggKey[1] && Object.is(prev[2], aggKey[2]));
    Meteor.callAsync(listMethodName(model), {
      domain,
      sort,
      offset: effectiveOffset,
      limit,
      ...(needAggregates ? { aggregates: true } : {}),
    })
      .then((result: ListPage) => {
        if (id !== requestId.current) return; // a newer request superseded this one
        setPage(result);
        setError(null);
        if (needAggregates) {
          aggregatesFor.current = aggKey;
          setAggregates(result.aggregates ?? null);
        }
      })
      .catch((e: Meteor.Error | Error) => {
        if (id !== requestId.current) return;
        setPage({ total: 0, ids: [] });
        setError(e);
        aggregatesFor.current = null;
        setAggregates(null);
      })
      .finally(() => {
        if (id === requestId.current) setCalling(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.name, queryKey, effectiveOffset, nonce, enabled, refreshKey]);

  const isSubLoading = useSubscribe(page.ids.length ? listPublicationName(model) : undefined, page.ids);
  const subLoading = isSubLoading();

  const rows = useTracker(() => {
    if (page.ids.length === 0) return [] as T[];
    const docs = collection.find({ _id: { $in: page.ids } } as Mongo.Selector<T>).fetch();
    const byId = new Map(docs.map((d) => [d._id, d]));
    return page.ids.map((id) => byId.get(id)).filter((d): d is T => d !== undefined);
  }, [collection, page.ids]);

  const setOffset = useCallback(
    (next: number) => setOffsetState(Math.max(0, Math.floor(next))),
    [],
  );

  return useMemo(
    () => ({
      rows,
      total: page.total,
      aggregates,
      offset: effectiveOffset,
      limit,
      loading: calling || subLoading,
      error,
      setOffset,
      next: () => {
        if (effectiveOffset + limit < page.total) setOffset(effectiveOffset + limit);
      },
      previous: () => setOffset(Math.max(0, effectiveOffset - limit)),
      refresh: () => setNonce((n) => n + 1),
    }),
    [rows, page.total, aggregates, effectiveOffset, limit, calling, subLoading, error, setOffset],
  );
}
