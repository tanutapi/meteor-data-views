import { Meteor } from 'meteor/meteor';
import { defineListSource, defineSearchFavorites } from '@tanutapi/meteor-data-views/server';
import { PartnerModel, Partners } from '/imports/api/partners';
import { seedPartners } from './seed';
import { partnerActions } from './partnerActions';

Meteor.startup(async () => {
  await Partners.createIndexAsync({ name: 1 });
  await Partners.createIndexAsync({ createdAt: -1 });
  await seedPartners();
  // Databases seeded before the form view have no stage yet.
  await Partners.updateAsync({ stage: { $exists: false } }, { $set: { stage: 'new' } }, { multi: true });
});

// Business rule on top of the library's type checks. Naming the field in the
// error's details marks it red in the form.
function checkEmail(values: Record<string, unknown>) {
  if (typeof values.email === 'string' && values.email && !/^[^@\s]+@[^@\s]+$/.test(values.email)) {
    throw new Meteor.Error('ui-next.invalid', 'Email: not a valid address', JSON.stringify({ fields: ['email'] }));
  }
}

defineListSource({
  model: PartnerModel,
  collection: Partners,
  // The demo has no accounts, so everyone sees the demo owner's records.
  // A real app would return e.g. { ownerId: userId }, or null to deny.
  scope: () => ({ ownerId: 'demo' }),
  actions: partnerActions,
  // Lists with `live` set stay current while records change (see useListSource).
  live: true,
  // Form view: edit and create contacts. Only `editable` fields of the model can be
  // written; internalNotes and ownerId can't be read or set from the client.
  write: {
    // A real app might check e.g. that the user owns the record or is a manager.
    allowed: () => true,
    validate: checkEmail,
  },
  create: {
    validate: checkEmail,
    // Server-side fields of a new contact; the record must match `scope`.
    defaults: () => ({ ownerId: 'demo', createdAt: new Date(), internalNotes: '' }),
  },
});

// Saved searches. A real app keeps the default (favorites of the logged-in
// user); the demo has no accounts, so visitors share one "demo" owner.
defineSearchFavorites({ owner: (userId) => userId ?? 'demo' });
