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

`char`, `text`, `integer`, `float`, `monetary`, `boolean`, `date`, `datetime`, `selection`, `many2one`, `tags`, `image`.

### many2one

The id of a record in another collection, shown by its label, like Odoo's many2one. Name a relation, then register it on the server:

```ts
// shared model
{ name: 'profile.idDepartment', type: 'many2one', relation: 'departments', label: 'Department', searchable: true, editable: true },

// server
import { defineRelation } from '@tanutapi/meteor-data-views/server';

defineRelation({
  name: 'departments',
  collection: Departments,
  label: 'name',                                   // shown and searched; default `name`
  scope: (userId) => (userId ? { enabled: { $ne: false } } : null), // what may be seen and picked
});
```

The relation adds methods `mdv.rel.<name>.search` and `mdv.rel.<name>.labels`, which only read `_id` and the label field. The list and form show the label (fetched in one batch per page). The form shows a searchable dropdown. On save the server refuses an id outside the relation's `scope`. Lists can filter on the id (`=`, `!=`, `in`, set) and group by it.

Labels are cached in the browser and fetched again after a minute, so a renamed record updates without a reload; call `clearRelationLabels(name?)` from the client to refresh them at once. The cache empties when the logged-in user changes. Without `scope`, `defineRelation` logs a warning in development, because every logged-in user can then look up every label.

Limits for now: grouping and sorting on a many2one field order by the stored id, not by the label, and the search bar can't search a many2one by its label yet.

### tags

A list of strings edited as chips (Enter or comma adds, × removes). The server trims values, drops empties and duplicates, and checks `maxLength` per tag (default 100) and `maxItems` (default 200). With `relation`, the input suggests the relation's labels as you type. Search with `ilike` matches any tag. `set` means at least one non-empty tag.

### image

An uploaded picture, stored as a file id (a string). The package doesn't store files: the form's `<Field>` takes an `image` adapter that uploads with your own file storage and says where to load an id from:

```tsx
const pictureAdapter = {
  accept: 'image/jpeg,image/png,image/webp',
  maxBytes: 2 * 1024 * 1024,
  upload: (file) => new Promise((resolve, reject) => {
    const up = ProfilePictures.insert({ file, chunkSize: 'dynamic' }, false);
    up.on('end', (err, fileObj) => (err ? reject(err) : resolve(fileObj._id)));
    up.start();
  }),
  // ostrio:files 2+: the client find() is async-only, so read the local cursor's collection.
  // The file records must be published to the client (subscribe to the ids the form shows).
  src: (id) => {
    const doc = ProfilePictures.collection.findOne(id);
    return doc ? ProfilePictures.link(doc) : null;
  },
};

<Field name="profile.idFile" label="Picture" image={pictureAdapter} />
```

The widget shows a preview with Upload (Replace) and Remove. Uploading only sets the field; the record changes when the form is saved, so check the file in `write.handler` or `validate` (it exists, it is an image, the user uploaded it): the default save accepts any id. In development, `defineListSource` warns when an editable image field has neither. A discarded upload leaves an unused file for your app to clean up. `accept` and `maxBytes` are checked in the browser before uploading; check them on the upload server too. Image fields can't be searchable or sortable, and list cells are empty unless the column has a `render`.

## Presence-only fields

Filter on whether a value exists without ever sending it to the browser, e.g. users who have a password:

```ts
{ name: 'services.password.bcrypt', type: 'char', label: 'Password (bcrypt)', searchable: true, presenceOnly: true },
{ name: 'services.password.argon2', type: 'char', label: 'Password (argon2)', searchable: true, presenceOnly: true },

// search filters
{ name: 'has_password', label: 'Has password', domain: [{ or: [
  { field: 'services.password.bcrypt', op: 'set' },
  { field: 'services.password.argon2', op: 'set' },
] }] },
{ name: 'no_password', label: 'No password', domain: [
  { field: 'services.password.bcrypt', op: 'not set' },
  { field: 'services.password.argon2', op: 'not set' },
] },
```

A presence-only field is left out of the publication, accepts only the `set` and `not set` operators (the server refuses `=`, `ilike` and the rest, so the value can't be guessed through searches), and can't be editable, sortable, grouped, aggregated, virtual or required. Don't put it in list columns or forms: it has no value on the client.

`set` means the value is neither missing, `null` nor `''`; `not set` matches missing, `null` and `''`.

## Search-only fields

Filter on something that isn't stored on the record, such as "has qualification X" or "has role Y" for users, like Odoo's computed fields with a `search` method. Declare the field on the model and give the server a `search` handler that turns each condition into a selector on this collection:

```ts
// shared model
{ name: 'qualification', type: 'char', label: 'Qualification', searchable: true, searchOnly: true },
{ name: 'role', type: 'selection', label: 'Role', searchable: true, searchOnly: true,
  selection: [['adminuser', 'Admin'], ['trainee', 'Trainee']] },

// server
defineListSource({
  model: UsersModel,
  collection: Meteor.users,
  search: {
    async qualification({ op, value }) {
      if (op !== '=') throw new Meteor.Error('mdv.bad-query', 'Pick one qualification code');
      const ids = await Qualifications.rawCollection().distinct('idUser', { code: value, active: true, until: { $gte: new Date() } });
      return { _id: { $in: ids } };
    },
    async role({ op, value }) {
      const roles = op === 'in' ? value : [value];
      const ids = await Meteor.roleAssignment.rawCollection().distinct('user._id', { 'role._id': { $in: roles } });
      return op === '!=' || op === 'not in' ? { _id: { $nin: ids } } : { _id: { $in: ids } };
    },
  },
});
```

The handler gets the operator and the value already checked against the field's type (a list for `in` / `not in`), and the user id. It runs on every search, count, group, live list and "Select all" action that uses the field; the selector is ANDed with `scope` as usual. A search-only field is never published and can't be editable, sortable, grouped, aggregated, virtual or required. `defineListSource` refuses to start if a search-only field has no handler. Live lists only notice changes to this collection, not to the one the handler reads.

Tips:
- **Big id lists:** when the ids are most of the collection (e.g. "Trainee" is 11,600 of 11,700 users), return `{ _id: { $nin: others } }` with the smaller complement instead of a huge `$in`. Read the ids with `rawCollection().distinct(...)` and an index on the filter.
- **Operators:** the client may send any operator valid for the field's type (the custom filter dialog offers them). Support the ones that make sense and throw `new Meteor.Error('mdv.bad-query', '...')` for the rest; the message is shown to the user.
- **Typing in the search bar:** add the field to the search spec's `fields` with an `op`, e.g. `{ field: 'qualification', op: '=' }`, to offer "Search Qualification for: ...".

## Virtual fields

A field whose value isn't stored at its name, e.g. the first email of a Meteor user:

```ts
{
  name: 'email', type: 'char', label: 'Email', editable: true,
  virtual: { from: ['emails.address'], get: (doc) => doc.emails?.[0]?.address },
},
```

The server publishes the `from` paths instead of the name, whole: `from: ['emails']` publishes every email with its `verified` flag, and a path such as `services` would publish password hashes, so name the narrowest paths you need. The list and form read the value with `get`. Virtual fields can't be searched, sorted or grouped. An editable virtual field needs `write.handler` (and `create.handler` if `create` is on), which decide how to store it: `defineListSource` refuses to start without them. See [[Form View]].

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

Don't make the fields used by `scope` (such as `ownerId`) editable. Set them on the server in `create.defaults` instead. This matters for `create.handler` too: the values plus `defaults` must match `scope` before the handler runs, so a handler that adds `ownerId` itself is refused.

Always build models with `defineModel`. `defineListSource` runs the same checks again, so a model object made without it fails at startup instead of slipping past rules such as "presence-only fields can't be editable".
