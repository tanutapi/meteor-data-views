import React, { useEffect, useState } from 'react';
import { Meteor } from 'meteor/meteor';
import { fieldLabel } from 'ui-next-meteor/client';
import { PartnerModel } from '/imports/api/partners';

// Step 1 smoke test: proves the library loads on the client and the server seeded data.
// The real Search and List views replace this in steps 3 and 4.
export function App() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    Meteor.callAsync('demo.partnerCount').then(setCount);
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>{PartnerModel.label}</h1>
      <p>{count === null ? 'Loading…' : `${count.toLocaleString()} records in the database`}</p>
      <p>Columns from the model: {PartnerModel.fields.map(fieldLabel).join(', ')}</p>
    </main>
  );
}
