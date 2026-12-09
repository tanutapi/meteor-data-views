# Live Lists

By default a list never moves on its own: rows on the page update when they are edited, but new records, deleted records and the counts only change after a reload (see [[Design Decisions]]). **Live mode** is the opt-in alternative for screens that should follow the database, such as a queue of tickets or orders.

![A new contact, created from another browser, appears at the top of a live list with a short highlight](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/live-new-row.png?raw=true)

## Turning it on

On the server:

```ts
defineListSource({
  model: PartnerModel,
  collection: Partners,
  live: true, // or { throttleMs, maxWatched, pollMs }, see below
});
```

On the client, on the list's `useListSource`:

```tsx
const list = useListSource(PartnerModel, Partners, {
  domain: search.domain,
  sort,
  enabled: !grouped,
  live: 'auto', // true, 'auto' or 'notify'
});
```

`<ListView list={list} …>` picks it up from `list`: nothing else to pass, grouped lists included.

## Two modes

| Mode | What the user sees |
| --- | --- |
| `live: true` or `live: 'auto'` | Rows, the pager total, group counts, group sums and footer totals update by themselves within about half a second. Rows that newly appear on the page fade in from a highlight. |
| `live: 'notify'` | Nothing moves. A **This list has changed. Reload** pill floats over the list until the user clicks it, then everything updates at once. |

Use `'notify'` for lists people work through row by row, where rows moving under the cursor would be annoying.

![Notify mode: a pill reading "This list has changed. Reload" over the top of the list](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/live-notify.png?raw=true)

## What updates

- **New records** that match the search appear in their sorted place.
- **Deleted records**, and records that no longer match the search, drop out. If they were selected, they are removed from the selection.
- **Edits that change the order** (a sortable field) move the row. Edits to other fields of rows on screen were already live.
- **The pager total, group counts, group sums and footer totals** follow.
- The user stays on the same page. If deletions leave the page empty, it steps back to the last page.

## How it works

`live` adds publication `ui-next.<model>.live`. It takes the list's domain, applies `scope` like every other endpoint, and watches the matching records with Meteor's `observeChanges`, but only the fields that can move a row or change a number: `_id`, sortable fields, groupable fields and aggregate fields. When one of those records is added, removed or changed, it sends a counter to a small client-only collection (`ui-next.liveSignals`), at most once per `throttleMs`, so a bulk update of 1,000 records sends one signal.

On a signal the client calls the same search or groups method it already uses, without showing a loading state. Paging, permissions, grouping and totals therefore work exactly as they do without live mode. The search also gets the ids that were on the page, so the server can say which of them are gone for good (not just moved to another page) and the selection can drop them.

No record data goes through the live publication: rows still arrive through `ui-next.<model>.byIds`, with declared fields only.

## Options and cost

| Option | Default | Meaning |
| --- | --- | --- |
| `throttleMs` | `300` | At most one signal per list per this many milliseconds. |
| `maxWatched` | `10000` | Above this many matching records, the server polls the count instead of watching each record. Only additions and removals are noticed then; edits that re-sort are not. |
| `pollMs` | `10000` | Poll interval above `maxWatched`. |

Meteor shares one watcher between subscriptions with the same query, so many users on the same list cost about one watcher. With MongoDB's oplog (a replica set, `MONGO_OPLOG_URL`), watching is cheap. Without it, Meteor polls each watched query every 10 seconds, so changes can take that long to show.

Each live list keeps its watched set in server memory (ids plus watched fields), which is why `maxWatched` exists. Narrow searches (a scope per user, a default filter) keep it small.

## Try it in the demo

The demo list is live. Open it in two windows and create, edit or delete a contact in one of them. Add `?live=notify` to the URL for the notify mode, or `?live=off` to turn it off.
