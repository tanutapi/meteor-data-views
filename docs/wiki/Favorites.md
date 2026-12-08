# Favorites

![Favorites column with a saved default search "Som or big credit" applied](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/favorites.png?raw=true)

Each user saves the current search bar under a name, and can mark one as the default that applies when the list opens. Favorites are stored on the server, private to their owner.

## Server

```ts
import { defineSearchFavorites } from '@tanutapi/meteor-data-views/server';

defineSearchFavorites(); // collection `ui_next_favorites`, owner = logged-in user
```

Options:

- `collection`: use your own collection.
- `owner(userId)`: decide whose favorites a caller gets. The demo has no accounts, so it uses one shared owner.

## Client

```tsx
const search = useSearch(PartnerModel, partnerSearch);
const favorites = useSearchFavorites(search); // { key: 'other-list' } for a second list of the same model
<SearchView search={search} favorites={favorites} />
```

The search panel gets a ★ Favorites column:

- Click a favorite to apply it. It shows a tick while the search matches it.
- "Save current search" saves it. Saving under an existing name replaces it.
- × deletes it.

The server checks the shape and size of what is saved, and a saved search goes through the usual field checks when it runs.
