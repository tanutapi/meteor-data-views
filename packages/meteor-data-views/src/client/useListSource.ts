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
import { normalizeLiveMode, type LiveMode } from '../shared/live';
import { useReloadKey } from './searchRun';
import { useLiveSignal } from './useLiveSignal';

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
  /**
   * Keep the list current while records change on the server (needs `live` in
   * `defineListSource`). `true` or `'auto'` reloads by itself; `'notify'` only
   * sets `live.changed` (ListView shows a Reload bar) until `refresh()` is called.
   * The signal keeps running while `enabled` is false, so a grouped ListView can use it.
   */
  live?: boolean | LiveMode;
  /**
   * Reloads quietly (no loading state) whenever it changes. ListView passes the
   * parent list's `live.version` here for the lists inside open groups.
   */
  liveVersion?: number | null;
}

export interface ListLiveState {
  mode: LiveMode;
  /**
   * Goes up with every live reload (in `'notify'` mode, only when the user
   * reloads). ListView passes it to the lists inside open groups.
   */
  version: number;
  /** Notify mode: the server has changes that aren't shown yet. */
  changed: boolean;
  /** The server is polling the count only (more records than its `maxWatched`). */
  polling: boolean;
  /** Ids that appeared on this page in the last live reload, for a short highlight. */
  newIds: ReadonlySet<string>;
  /**
   * Ids that were on the page before the last live reload and no longer match the
   * search (deleted or filtered out). ListView drops them from the selection.
   */
  goneIds: ReadonlySet<string>;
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
  /** Present when the `live` option is on (or `liveVersion` is passed). */
  live: ListLiveState | null;
}

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Loads one page of a list: calls the search method for the page's ids, then
 * subscribes to those ids. Records added by others don't shift the page;
 * changing domain or sort goes back to the first page.
 */
export function useListSource<T extends { _id: string }>(
  model: ModelDef,
  collection: Mongo.Collection<T>,
  {
    domain = [],
    sort = [],
    limit = 80,
    enabled = true,
    refreshKey,
    aggregates: withAggregates = true,
    live,
    liveVersion,
  }: UseListSourceOptions = {},
): ListSourceState<T> {
  const liveMode = normalizeLiveMode(live);
  // Includes Enter in the search bar (see searchRun.ts).
  const reloadKey = useReloadKey(refreshKey, domain);
  const signal = useLiveSignal(model, domain, liveMode !== null);
  // The server counter the data on screen reflects, and a tick that goes up on
  // every live reload. A new subscription (new domain) only sets the baseline.
  const [shown, setShown] = useState<{ key: string; v: number } | null>(null);
  const [tick, setTick] = useState(0);
  if (liveMode && signal.version !== null) {
    if (!shown || shown.key !== signal.key) {
      setShown({ key: signal.key, v: signal.version });
    } else if (liveMode === 'auto' && shown.v !== signal.version) {
      setShown({ key: signal.key, v: signal.version });
      setTick((t) => t + 1);
    }
  }
  // A new reload key reloads the list, so a pending 'notify' change is now shown.
  const [seenReloadKey, setSeenReloadKey] = useState(reloadKey);
  if (!Object.is(seenReloadKey, reloadKey)) {
    setSeenReloadKey(reloadKey);
    if (liveMode && signal.version !== null && shown?.key === signal.key && shown.v !== signal.version) {
      setShown({ key: signal.key, v: signal.version });
    }
  }
  const changed =
    liveMode === 'notify' && signal.version !== null && shown?.key === signal.key && shown.v !== signal.version;
  const quietKey = liveMode ? tick : liveVersion ?? null;
  const [newIds, setNewIds] = useState<ReadonlySet<string>>(NO_IDS);
  const [goneIds, setGoneIds] = useState<ReadonlySet<string>>(NO_IDS);

  const queryKey = JSON.stringify([domain, sort, limit]);
  const [offset, setOffsetState] = useState(0);
  const [page, setPage] = useState<ListPage>({ total: 0, ids: [] });
  const [calling, setCalling] = useState(true);
  const [error, setError] = useState<Meteor.Error | Error | null>(null);
  const [nonce, setNonce] = useState(0);
  const requestId = useRef(0);
  const shownIds = useRef<string[]>([]);
  // Live reloads keep the current rows on screen (no loading state).
  const lastQuietKey = useRef(quietKey);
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
    const quiet = lastQuietKey.current !== quietKey;
    lastQuietKey.current = quietKey;
    if (!quiet) setCalling(true);
    const aggKey = [JSON.stringify([domain]), nonce, reloadKey, quietKey];
    const prev = aggregatesFor.current;
    const needAggregates =
      wantsAggregates && !(prev && prev.length === aggKey.length && prev.every((p, i) => Object.is(p, aggKey[i])));
    Meteor.callAsync(listMethodName(model), {
      domain,
      sort,
      offset: effectiveOffset,
      limit,
      ...(needAggregates ? { aggregates: true } : {}),
      ...(quiet && shownIds.current.length ? { previousIds: shownIds.current } : {}),
    })
      .then((result: ListPage) => {
        if (id !== requestId.current) return; // a newer request superseded this one
        // Records were deleted and this page is now past the end: step back.
        if (result.ids.length === 0 && result.total > 0 && effectiveOffset > 0) {
          setOffsetState(Math.max(0, Math.floor((result.total - 1) / limit) * limit));
          return;
        }
        if (quiet) {
          const before = new Set(shownIds.current);
          const added = result.ids.filter((x) => !before.has(x));
          setNewIds(added.length ? new Set(added) : NO_IDS);
          setGoneIds(result.gone?.length ? new Set(result.gone) : NO_IDS);
        } else {
          setNewIds(NO_IDS);
          setGoneIds(NO_IDS);
        }
        shownIds.current = result.ids;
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
  }, [model.name, queryKey, effectiveOffset, nonce, enabled, reloadKey, quietKey]);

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
      refresh: () => {
        if (changed && signal.version !== null) {
          setShown({ key: signal.key, v: signal.version });
          setTick((t) => t + 1);
        } else {
          setNonce((n) => n + 1);
        }
      },
      live:
        liveMode || (liveVersion !== undefined && liveVersion !== null)
        ? {
            mode: liveMode ?? 'auto',
            version: liveMode ? tick : liveVersion ?? 0,
            changed,
            polling: signal.polling,
            newIds,
            goneIds,
          }
        : null,
    }),
    [
      rows,
      page.total,
      aggregates,
      effectiveOffset,
      limit,
      calling,
      subLoading,
      error,
      setOffset,
      liveMode,
      signal.version,
      signal.key,
      signal.polling,
      tick,
      changed,
      newIds,
      goneIds,
      liveVersion,
    ],
  );
}
