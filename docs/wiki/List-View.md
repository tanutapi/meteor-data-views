# List View

![List view: control panel with title, search and pager above a sortable list of contacts](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/list-flat.png?raw=true)

![Grouped list: contacts grouped by Country, then Company / Individual, with Thailand > No expanded](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/list-grouped.png?raw=true)

## Usage

```tsx
import { ControlPanel, ListView, Pager, SearchView, useListSource, useSearch } from '@tanutapi/meteor-data-views/client';

const search = useSearch(PartnerModel, partnerSearch);
const [sort, setSort] = useState<SortSpec>([{ field: 'name', dir: 'asc' }]);
const grouped = search.groupBy.length > 0;
const list = useListSource(PartnerModel, Partners, {
  domain: search.domain,
  sort,
  enabled: !grouped, // grouped lists load each open group on its own
});

return (
  <>
    <ControlPanel
      title="Contacts"
      search={<SearchView search={search} />}
      pager={!grouped && <Pager offset={list.offset} limit={list.limit} total={list.total} onChange={list.setOffset} />}
    />
    <ListView
      model={PartnerModel}
      collection={Partners}
      list={list}
      columns={[{ field: 'name', sticky: true }, 'email', 'country', 'isCompany', 'credit', 'createdAt']}
      domain={search.domain}
      groupBy={search.groupBy}
      sort={sort}
      onSortChange={setSort}
      onSelectionChange={(ids) => console.log(ids)}
    />
  </>
);
```

## Live mode

Set `live` on `useListSource` (and on `defineListSource`) to keep the list current while records change: see [[Live Lists]].

## Columns

Values are formatted by field type: numbers right-aligned with 2 decimals for `float` / `monetary`, selection labels, read-only checkboxes for booleans, local dates.

## Sorting

Click the header of a `sortable` field to sort; click again to flip. Changing the sort goes back to page 1.

## Sticky header and pinned columns

The list scrolls inside its own area, so the header row stays visible. Give it a height with `maxHeight` (for example `maxHeight="70vh"`) or a flex layout (the demo uses `display: flex; height: 100vh` with the list on `flex: 1; min-height: 0`).

Mark leading columns `{ field: 'name', sticky: true }` to pin them on the left when scrolling sideways. The row checkbox is pinned with them, and group labels stay in view too.

## Selection

Row checkboxes plus a select-all for the current page. Pass `selection` to control it, or just listen with `onSelectionChange`. To act on the selection, see [[Actions]].

## Pager

"1-80 / 5,000" with wrap-around previous / next. Click the range to type one, for example `81-200`; `onChange(offset, limit)` gets the new page size too.

## Grouping

With `groupBy`, the list shows one row per group with its record count (method `ui-next.<model>.groups`, a Mongo aggregation). Groups open on click and can nest several levels. An open group loads its records with the same ids-then-subscribe approach and has its own pager.

Group-by fields must be `searchable` and of type `char`, `selection`, `boolean`, `integer`, `date` or `datetime`. Dates group by month (UTC). At most `maxLimit` groups are listed per level.

## Group sums and footer totals

![Contacts grouped by Country with the credit sum on each group row and the overall total in the footer](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/grouped-sums.png?raw=true)

Give a numeric field an aggregate:

```ts
{ name: 'credit', type: 'monetary', searchable: true, aggregate: 'sum' }, // or 'avg', 'min', 'max'
```

Group rows then show each group's total in that column, and the list gets a footer row with the total of the whole search (not just the page), kept in view at the bottom of the scroll area. Totals are computed on the server with the same `scope` as the list. The flat list asks for them once per search, not on every page change.

## Optional columns

Mark columns the user may hide or show:

```tsx
columns={[
  { field: 'name', sticky: true },
  'email',
  { field: 'phone', optional: 'show' },     // shown until hidden
  { field: 'isCompany', optional: 'hide' }, // hidden until shown
]}
```

A sliders button at the end of the header opens the column menu. Choices are remembered in `localStorage` per model, or per `columnsKey` when one model has several lists.

## Opening records

`onRowClick(row)` is called when a row is clicked; the demo navigates to the record's form there. See [[Form View]] and [[Routing]].
