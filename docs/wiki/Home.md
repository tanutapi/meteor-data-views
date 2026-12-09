# meteor-data-views

Install from npm: `meteor npm install @tanutapi/meteor-data-views` (see [[Getting Started]]).

Odoo-style data components for **Meteor 3.6 + React**: a search view, a list view, actions on selected rows and a form view, modelled on Odoo 20's [view architectures](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html).

![Contacts list view with control panel: title, search bar and pager above a sortable list](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/list-flat.png?raw=true)

_The Contacts list in the Meteor 3.6.2 demo app (`examples/demo`), with 5,000 seeded contacts in MongoDB._

## Start here

| Page | What it covers |
| --- | --- |
| [[Getting Started]] | Install, entry points, and a working list screen in five steps |
| [[Design Decisions]] | Why pages don't jump, and how fields and permissions are locked down |
| [[Models and Fields]] | `defineModel`, field types and options |
| [[Data Layer]] | `defineListSource` on the server, `useListSource` on the client, domains |
| [[Search View]] | Search spec, facets, autocomplete, date filters, custom filters |
| [[Favorites]] | Saved searches per user |
| [[List View]] | Columns, sorting, sticky header, selection, pager, grouping, totals, optional columns |
| [[Live Lists]] | Opt-in live mode: lists that follow the database, automatically or with a Reload pill |
| [[Actions]] | The selection bar, the ⚙ Actions menu and server handlers |
| [[Form View]] | Opening, editing and creating records; server write and create checks |
| [[Routing]] | URLs per record and guarding the browser's back button |
| [[Theming and Phones]] | Dark mode, `setTheme`, CSS variables and the phone layout |
| [[Development]] | Building the library, running the demo, cloud sessions |

## Roadmap

| # | Step | Status |
| --- | --- | --- |
| 1 | Repo setup: library package + Meteor demo app with seeded data | Done |
| 2 | Data layer: search method returns page ids, publication by ids | Done |
| 3 | Search view: field search, preset filters, group-by, removable facets | Done |
| 4 | List view: columns, click-to-sort, row selection, Odoo pager, grouped rows | Done |
| 5 | Actions on selected rows (selection bar, ⚙ Actions menu, confirm dialog, Select all) | Done |
| 6 | Phone layout and dark mode | Done |
| 7 | Search and list polish: date filters, group sums and footer totals, optional columns, favorites, custom filters | Done |
| 8 | Form view: open, edit, create, record pager, statusbar, notebook, server checks, URL routes | Done (lib 0.5.0) |
| 9 | Live mode for the list view (auto or notify) | Done (lib 0.6.0) |
| - | Later: relational fields, inline list editing, kanban view | Ideas |

All finished steps were verified in the Meteor demo app.
