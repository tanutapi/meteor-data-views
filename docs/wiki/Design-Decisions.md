# Design Decisions

## Pagination that doesn't jump

A list loads in two steps:

1. A **method** takes the search domain, sort, offset and limit, and returns the total count plus the `_id`s of the rows on the current page.
2. The client **subscribes** to exactly those `_id`s.

Rows on the page stay reactive (edits show at once, deleted rows drop out), but records created by others don't shift the page. They appear after **Refresh** or a page change. Open groups in a grouped list load the same way.

Lists that should follow the database can opt in to [[Live Lists]] instead, which update by themselves or show a Reload pill.

## Changing a filter or sort goes back to page 1

Any change to the search or the sort resets the offset.

## Secrets stay secret

Each model field is opted in with `searchable`, `sortable` and `editable`. The server rejects filters, sorts or writes on any other field, type-checks every value, escapes text search, and caps domain size and page size. The publication only sends fields declared on the model, so a field left off the model (say `internalNotes`) never reaches the browser.

## Permissions on every endpoint

A `scope(userId)` function returns the Mongo selector a user may read (or `null` to deny). The search method, the publication, group counts, totals, actions and form writes all apply it. See [[Data Layer]].

## Easy to reuse

One npm package, `@tanutapi/meteor-data-views`, with separate client, server and shared entry points, and its own stylesheet instead of a CSS framework. See [[Getting Started]].

## Odoo 20 as the reference

Layout and behaviour follow Odoo 20 (the Odoo source on GitHub `master`): the control panel, facets, the selection bar, the always-editable form with no auto-save.
