import { useMemo } from 'react';
import { Mongo } from 'meteor/mongo';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import type { ModelDef } from '../shared/model';
import type { Domain } from '../shared/query';
import { LIVE_SIGNAL_COLLECTION, livePublicationName, type LiveSignal } from '../shared/live';

let signals: Mongo.Collection<LiveSignal> | null = null;
/** The client-side collection the live publications write to, created on first use. */
function signalCollection(): Mongo.Collection<LiveSignal> {
  if (!signals) signals = new Mongo.Collection<LiveSignal>(LIVE_SIGNAL_COLLECTION);
  return signals;
}

function randomKey(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface LiveSignalState {
  /** Names the current subscription; it changes with the domain. */
  key: string;
  /** Change counter from the server; `null` until the subscription is ready. */
  version: number | null;
  /** The server polls the count instead of watching every record. */
  polling: boolean;
}

/**
 * Subscribes to a model's live publication for one domain and returns the
 * server's change counter. Needs `live` in the model's `defineListSource`.
 */
export function useLiveSignal(model: ModelDef, domain: Domain, enabled = true): LiveSignalState {
  const domainKey = JSON.stringify(domain);
  // A new key per domain, so a counter from the previous search is never mistaken for this one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const params = useMemo(() => ({ key: randomKey(), domain }), [domainKey]);
  const { key } = params;
  useSubscribe(enabled ? livePublicationName(model) : undefined, params);
  return useTracker(() => {
    if (!enabled) return { key, version: null, polling: false };
    const doc = signalCollection().findOne(key);
    return { key, version: doc?.v ?? null, polling: !!doc?.polling };
  }, [enabled, key]);
}
