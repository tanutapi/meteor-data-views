# UI Next for Meteor

Odoo-style data components for Meteor + React. The first two are the **search view**
(the search bar with filters, group-by and facets) and the **list view** (sortable,
paginated table), modelled on Odoo's
[view architectures](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html).

## Layout

| Path | What it is |
| --- | --- |
| `packages/ui-next-meteor` | The library, published as the npm package `ui-next-meteor`. Entry points: `ui-next-meteor` (shared model helpers), `ui-next-meteor/client` (React components and hooks), `ui-next-meteor/server` (method and publication helpers). |
| `examples/demo` | A Meteor 3.6 app that uses the library, with 5,000 seeded contacts. |

## Run the demo

```sh
cd packages/ui-next-meteor && npm install && npm run build
cd ../../examples/demo && meteor npm install && meteor run
```

Open http://localhost:3000. While working on the library, run `npm run dev` in
`packages/ui-next-meteor` so `dist/` rebuilds on save.

## Data loading design

Pagination should not jump when other users add records, so a list loads in two steps:

1. A **method** takes the search domain, sort, page and page size, and returns the total
   count plus the `_id`s of the rows on the current page.
2. The client **subscribes** to exactly those `_id`s. The publication checks permissions
   again and publishes only declared fields.

Rows on the page stay reactive (edits and deletes show up), but new records only appear
after a refresh or page change. Changing a filter or sort goes back to page 1. The server
only accepts filters and sorts on fields the model marks as `searchable` / `sortable`.

## Library development

```sh
cd packages/ui-next-meteor
npm test        # vitest
npm run typecheck
npm run build   # tsup -> dist/
```
