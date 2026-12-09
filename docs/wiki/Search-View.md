# Search View

![Search view with filter and group-by facets, and the Filters / Group By panel open](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/search-panel.png?raw=true)

![Autocomplete: typing "thai" offers "Search Name for: thai" and "Search Country for: Thailand"](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/search-autocomplete.png?raw=true)

## Describe the search

Like Odoo's `<search>` arch:

```ts
import type { SearchSpec } from '@tanutapi/meteor-data-views';

export const partnerSearch: SearchSpec = {
  // Typing in the box offers "Search <field> for: ..." for each of these.
  fields: [{ field: 'name' }, { field: 'email' }, { field: 'country' }],
  // Filters in the same group are ORed; different groups are ANDed.
  filters: [
    { name: 'companies', label: 'Companies', group: 'type',
      domain: [{ field: 'isCompany', op: '=', value: true }] },
    { name: 'individuals', label: 'Individuals', group: 'type',
      domain: [{ field: 'isCompany', op: '=', value: false }] },
    { name: 'created', label: 'Created on', date: 'createdAt' }, // date filter
  ],
  groupBy: [{ field: 'country' }, { field: 'city' }],
};
```

## Connect it

```tsx
import { SearchView, useListSource, useSearch } from '@tanutapi/meteor-data-views/client';

const search = useSearch(PartnerModel, partnerSearch, { defaultFilters: ['companies'] });
const list = useListSource(PartnerModel, Partners, { domain: search.domain });

return <SearchView search={search} />;
```


`search.domain` is the combined domain and `search.groupBy` holds the chosen group-bys in order, for [[List View]].

## Behaviour

As in Odoo:

- Values typed for the same field are ORed into one facet ("Name: a or b").
- Backspace in an empty box removes the last facet.
- Arrow keys and Enter pick an autocomplete row.
- Enter always runs the search again, so pressing it in an empty box reloads the list and open groups with the current facets, and clears a live Reload pill. Lists given `search.domain` do this on their own. `search.refresh()` does the same from code.
- Text fields use `ilike`, selection fields match option labels, numeric fields match exact numbers.
- Everything still goes through the server checks, so filters can only touch `searchable` fields.

## Relative filters

A filter's `domain` can be a function. It runs each time the search runs, and again on Enter, so a window like "Last 24 hours" always ends now:

```ts
{
  name: 'recent',
  label: 'Last 24 hours',
  domain: () => [{ field: 'createdAt', op: '>=', value: new Date(Date.now() - 24 * 60 * 60 * 1000) }],
}
```

## Date filters

![Filters panel with "Created on" expanded into months, quarters and years](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/date-filter.png?raw=true)

A filter with `date` instead of `domain` offers months, quarters and years. It expands into the current month and the two before it, Q1 to Q4, and the current year and the two before it. Months and quarters combine with the chosen years ("Created on: Q2 2026 or December 2026"). Picking a month alone also picks this year, and unticking the last year clears the filter. Periods use the browser's time zone. The field must be `searchable`.

## Custom filters

![Add Custom Filter dialog: match any of Name contains "som", Credit > 500](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/custom-filter.png?raw=true)

"Add Custom Filter" at the bottom of the Filters column opens a dialog of rules (field, operator, value) with "Match all / any of the following rules". Only `searchable` fields are offered, operators depend on the field type, and the result is a facet such as `Name contains "som" or Credit > 500.00`. Turn it off with `<SearchView customFilters={false} />`.

## Saved searches

See [[Favorites]].
