# Models and Fields

A model describes a collection's fields once, in shared code. Every view, the server checks and the publication read from it.

```ts
import { defineModel } from '@tanutapi/meteor-data-views';

export const PartnerModel = defineModel({
  name: 'res.partner',      // used in method and publication names
  label: 'Contacts',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true, editable: true, required: true },
    { name: 'country', type: 'selection', searchable: true, editable: true,
      selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
    { name: 'credit', type: 'monetary', sortable: true, aggregate: 'sum' },
    { name: 'createdAt', type: 'datetime', label: 'Created on', sortable: true },
    // internalNotes is not listed, so it can't be searched, sorted, edited or published.
  ],
  actions: [ /* see Actions */ ],
});
```

## Field types

`char`, `text`, `integer`, `float`, `monetary`, `boolean`, `date`, `datetime`, `selection`.

## Embedded fields

A field name may be a dotted path into an embedded document, such as `profile.name` on `Meteor.users`. Searching, sorting, grouping, publishing and the form's `$set` all use the path as Mongo does, and the list and form read the value from the embedded document.

```ts
{ name: 'profile.name', type: 'char', label: 'Name', searchable: true, sortable: true, editable: true },
```

Paths can't hold array indexes (`emails.0.address`), and one field can't be the parent of another (`profile` together with `profile.name`), because their projections would clash. Only the declared paths are published, so siblings such as `profile.secret` stay on the server.

## Field options

| Option | Effect |
| --- | --- |
| `label` | Column header and form label. Defaults to the field name, humanised. |
| `searchable` | May be used in filters, the search box, custom filters, date filters and group-by. |
| `sortable` | The list header sorts on click. |
| `selection` | `[value, label]` pairs for `selection` fields. |
| `aggregate` | `'sum' \| 'avg' \| 'min' \| 'max'` on numeric fields: group row values and the footer total. See [[List View]]. |
| `editable` | The form may change it. Fields are read-only unless opted in. See [[Form View]]. |
| `required` | Must have a value to save. |
| `default` | Value (or function) for new records. |
| `maxLength` | Text limit. Defaults to 1,000 for `char` and 100,000 for `text`. |

Group-by fields must be `searchable` and of type `char`, `selection`, `boolean`, `integer`, `date` or `datetime`.

Don't make the fields used by `scope` (such as `ownerId`) editable. Set them on the server in `create.defaults` instead.
