# Changelog

All notable changes to `@tanutapi/meteor-data-views`. Entries marked **Requires app change** only take effect after you change your app code.

## 0.9.0

- New: `noSelection` browser actions (`extraActions`) show in a ⚙ menu while no row is selected, for actions that don't act on records (e.g. batch register, import).
- New: `download.base64` in an action result downloads binary files such as .xlsx (content sent base64-encoded).
- New: `{count:user:users}` in an action's `confirm` text picks the singular or plural word.
- New: `searchOnly` fields with a server `search` handler on `defineListSource`, to filter on data from other collections (e.g. users with a qualification or a role). Never published.
- New: action params of type `many2one` and `tags` with a `relation` (a picker in the dialog; many2one ids are checked against the relation).
- Fix: the control panel's actions (e.g. New and ⚙) sit on one line, and on phones the title stays visible while only the no-selection ⚙ menu shows.

## 0.8.0

- New: `presenceOnly` fields filter on whether a value is set (e.g. a user's password hash) without publishing it. Only `set` / `not set` are accepted.
- New: actions with input (wizards). `params` on an action declares inputs (with a `password` widget, `minLength`, `sameAs`) shown in the action's dialog, checked in the browser and on the server, and passed to the handler as `ctx.params`. Errors from the server show in the dialog. Works from the list's selection and the form's ⚙ menu.
- New: `invisible(values)` on an action hides it in the form's ⚙ menu and on `<HeaderButton>` for records where it doesn't apply.
- New: `image` fields store a file id; `<Field image={adapter}>` uploads through your app's file storage and previews the picture, with Upload / Replace / Remove. A picture that fails to load shows the placeholder. `defineListSource` warns in development when an editable image field is saved without a `handler` or `validate` to check the file id.
- New: `<ButtonBox>` and `<StatButton>`, Odoo's smart buttons in the top-right of a form's sheet (icon, count and label; a link or a button).
- New: `<Ribbon>` in a form's `<Sheet>`, a diagonal band in the top-right corner (e.g. red "Archived").
- Change: the form view now fills its container's height (`height: 100%`), so with a sized container only the sheet scrolls.
- New: `many2one` fields with `defineRelation` on the server: label shown in lists and forms, a searchable picker in the form, group-by, and a server check that the picked id is inside the relation's scope. Labels refresh after a minute (or with `clearRelationLabels`), and `defineRelation` without `scope` warns in development.
- Change: the form gets only the model's declared fields from the record (dotted paths and virtual fields resolved), so `form.values` no longer holds undeclared fields that another subscription may have published.
- New: `tags` fields (string lists as chips), with optional suggestions from a relation. List cells show at most 3 chips on one line and a "+N" chip for the rest.
- New: virtual fields (`virtual: { from, get }`) for values not stored at their own name, such as a user's first email. Editable ones are saved by `write.handler` / `create.handler`.
- New: dotted field names such as `profile.name` read and write embedded documents in lists, forms, search, sorting and grouping. Paths with array indexes, and a field that is the parent of another field, are refused by `defineModel`.
- New: `render` on list columns draws a cell yourself, and a column without `field` (with `name` and `render`) is a computed column, e.g. data from another collection or a button.
- New: `write.handler` and `create.handler` on `defineListSource` save through your own code (for example an existing method with an audit trail) after the built-in checks, instead of the default `$set` / insert.
- Fix: group-by puts missing, null and empty-string values in one "None" group (before, `""` made a second "None").
- New: `getPath`, `expandPaths` and `isValidFieldPath` are exported from the shared entry point.
- Security: `mdv.<model>.write` refuses a change that would move the record outside `scope` (e.g. an editable many2one `companyId` set to another company). It checks before saving with Minimongo's matcher, or after saving (undoing the change) for scopes the matcher can't run. A `write.handler` change that leaves `scope` now makes the method throw, like `create.handler` (the handler's change is kept).
- Security: the default create checks `scope` before inserting, so an out-of-scope record is never inserted and removed again.
- Security: `write.handler` and `create.handler` only run when the values match `scope` (tested like the default save, virtual fields aside). **Requires app change** if a `create.handler` adds scope fields itself: give them in `create.defaults` instead.
- Security: the default write also re-checks `scope` in the database after saving and undoes the change if it fails, which covers scopes Minimongo reads differently from Mongo and two saves at once.
- Security: `defineListSource` validates the model like `defineModel`, so a model object built without it can't skip those rules.
- Publishing: workflow actions are pinned to commit SHAs, and a release only publishes when its tag is on `main`.

## 0.7.0

- Fix: pressing Enter in the search bar now reloads the list without any wiring. Lists and grouped lists that are given `search.domain` reload by themselves, and a live "Reload" pill goes away. In 0.6.2 this only worked if the app also passed `search.refreshKey` as `refreshKey`. That still works but is no longer needed.
- New: relative search filters. A filter's `domain` can be a function, called on every search and on Enter (e.g. "Last 24 hours").
- New: `defineListSource` without `scope` logs a warning in development, because then every logged-in user can read all records. Behaviour is unchanged.

## 0.6.2

- Enter in the search bar re-runs the search (Odoo-style), even when no facet changed. **Requires app change** in this version: pass `search.refreshKey` to `useListSource` and `<ListView>`. Fixed in 0.7.0.

## 0.6.1

- No library changes. Tested the npm publish workflow (GitHub release → npm with provenance).

## 0.6.0

- First npm release.
- Live lists: `useListSource({ live: 'auto' | 'notify' })` with `defineListSource({ live: true })`.
- Renamed the `ui-next` / `uin` prefixes to `mdv` (methods, CSS classes, CSS variables, theme attribute).
