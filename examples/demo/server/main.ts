import { Meteor } from 'meteor/meteor';
import { defineListSource, defineSearchFavorites } from 'ui-next-meteor/server';
import { PartnerModel, Partners } from '/imports/api/partners';
import { seedPartners } from './seed';
import { partnerActions } from './partnerActions';

Meteor.startup(async () => {
  await Partners.createIndexAsync({ name: 1 });
  await Partners.createIndexAsync({ createdAt: -1 });
  await seedPartners();
});

defineListSource({
  model: PartnerModel,
  collection: Partners,
  // The demo has no accounts, so everyone sees the demo owner's records.
  // A real app would return e.g. { ownerId: userId }, or null to deny.
  scope: () => ({ ownerId: 'demo' }),
  actions: partnerActions,
});

// Saved searches. A real app keeps the default (favorites of the logged-in
// user); the demo has no accounts, so visitors share one "demo" owner.
defineSearchFavorites({ owner: (userId) => userId ?? 'demo' });
