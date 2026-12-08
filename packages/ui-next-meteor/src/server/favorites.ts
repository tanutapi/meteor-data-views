import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import { Mongo } from 'meteor/mongo';
import { FAVORITE_LIMITS, favoritesMethods, isValidFacets, type Favorite } from '../shared/favorites';
import type { Facet } from '../shared/search';

interface FavoriteDoc extends Favorite {
  ownerId: string;
}

export interface SearchFavoritesOptions {
  /** Where favorites are stored. Default: a `ui_next_favorites` collection. */
  collection?: Mongo.Collection<any>;
  /**
   * Who owns the favorites of this caller. Default: the logged-in user, and
   * no favorites for anonymous callers. Return `null` to deny.
   */
  owner?: (userId: string | null) => string | null | Promise<string | null>;
}

let registered = false;

/**
 * Registers the methods behind saved searches (Odoo's favorites). Each user
 * sees and changes only their own favorites. Call once on the server.
 */
export function defineSearchFavorites(options: SearchFavoritesOptions = {}) {
  if (registered) throw new Error('ui-next: defineSearchFavorites() was already called');
  registered = true;
  const collection: Mongo.Collection<FavoriteDoc> = options.collection ?? new Mongo.Collection<FavoriteDoc>('ui_next_favorites');
  const owner = options.owner ?? ((userId: string | null) => userId);

  Meteor.startup(async () => {
    await collection.createIndexAsync({ ownerId: 1, model: 1, key: 1 });
  });

  const ownerOf = async (userId: string | null) => {
    const id = await owner(userId);
    if (!id) throw new Meteor.Error('ui-next.forbidden', 'Log in to use favorites');
    return id;
  };

  const ListKey = Match.Where((x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= FAVORITE_LIMITS.key);

  Meteor.methods({
    async [favoritesMethods.list](this: Meteor.MethodThisType, model: string, key: string = 'default'): Promise<Favorite[]> {
      check(model, ListKey);
      check(key, ListKey);
      const ownerId = await ownerOf(this.userId);
      const docs = await collection
        .find({ ownerId, model, key }, { sort: { name: 1 }, limit: FAVORITE_LIMITS.perList } as any)
        .fetchAsync();
      return docs.map(({ ownerId: _o, ...fav }) => fav);
    },

    async [favoritesMethods.save](
      this: Meteor.MethodThisType,
      params: { model: string; key?: string; name: string; facets: Facet[]; isDefault?: boolean },
    ): Promise<string> {
      check(params, {
        model: ListKey,
        key: Match.Maybe(ListKey),
        name: String,
        facets: Match.Where(isValidFacets),
        isDefault: Match.Maybe(Boolean),
      });
      const ownerId = await ownerOf(this.userId);
      const name = params.name.trim();
      if (!name || name.length > FAVORITE_LIMITS.name) {
        throw new Meteor.Error('ui-next.bad-favorite', `Name must be 1 to ${FAVORITE_LIMITS.name} characters`);
      }
      const model = params.model;
      const key = params.key ?? 'default';
      const isDefault = !!params.isDefault;

      const existing = await collection.findOneAsync({ ownerId, model, key, name });
      if (!existing && (await collection.find({ ownerId, model, key }).countAsync()) >= FAVORITE_LIMITS.perList) {
        throw new Meteor.Error('ui-next.bad-favorite', `At most ${FAVORITE_LIMITS.perList} favorites per list`);
      }
      if (isDefault) {
        await collection.updateAsync({ ownerId, model, key, isDefault: true }, { $set: { isDefault: false } }, { multi: true });
      }
      // Saving under an existing name replaces that favorite, like Odoo.
      if (existing) {
        await collection.updateAsync(existing._id, { $set: { facets: params.facets, isDefault } });
        return existing._id;
      }
      return collection.insertAsync({ ownerId, model, key, name, facets: params.facets, isDefault, createdAt: new Date() } as FavoriteDoc);
    },

    async [favoritesMethods.remove](this: Meteor.MethodThisType, id: string): Promise<void> {
      check(id, String);
      const ownerId = await ownerOf(this.userId);
      await collection.removeAsync({ _id: id, ownerId });
    },
  });
}
