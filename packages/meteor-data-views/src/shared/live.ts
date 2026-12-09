import type { ModelDef } from './model';
import { isGroupable } from './groups';

/**
 * Client-only collection that carries live signals: one document per live
 * subscription, `{ _id: key, v: number }`. `v` goes up each time the records
 * matching the subscription's domain change in a way that can move the list.
 */
export const LIVE_SIGNAL_COLLECTION = 'ui-next.liveSignals';

/** How a live list reacts to a signal. */
export type LiveMode = 'auto' | 'notify';

export interface LiveParams {
  /** Random key chosen by the client; it names the signal document. */
  key: string;
  domain?: unknown;
}

export interface LiveSignal {
  _id: string;
  /** Change counter; starts at 0 when the subscription is ready. */
  v: number;
  /** True when the server polls the count instead of watching (too many records). */
  polling?: boolean;
}

export function livePublicationName(model: ModelDef) {
  return `ui-next.${model.name}.live`;
}

/** `true` / `'auto'` → auto, `'notify'` → notify, anything falsy → off. */
export function normalizeLiveMode(live: boolean | LiveMode | undefined | null): LiveMode | null {
  if (!live) return null;
  return live === 'notify' ? 'notify' : 'auto';
}

/**
 * Fields whose changes can move a record within the list or change its
 * numbers: sortable, groupable and aggregate fields. Changes to other fields
 * of visible rows already arrive through the byIds publication, and whether a
 * record matches the domain is decided by the watcher itself.
 */
export function liveWatchedFields(model: ModelDef): Record<string, 1> {
  const out: Record<string, 1> = { _id: 1 };
  for (const f of model.fields) {
    if (f.sortable || f.aggregate || isGroupable(f)) out[f.name] = 1;
  }
  return out;
}

/** A key is 8–64 word characters, so it can't collide with Mongo operators. */
export function isLiveKey(key: unknown): key is string {
  return typeof key === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(key);
}
