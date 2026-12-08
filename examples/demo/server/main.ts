import { Meteor } from 'meteor/meteor';
import { Partners } from '/imports/api/partners';
import { seedPartners } from './seed';

Meteor.startup(async () => {
  await Partners.createIndexAsync({ name: 1 });
  await Partners.createIndexAsync({ createdAt: -1 });
  await seedPartners();
});

// Temporary smoke-test method for step 1. Replaced by the list data layer in step 2.
Meteor.methods({
  async 'demo.partnerCount'() {
    return Partners.find().countAsync();
  },
});
