import type { SearchSpec } from '@tanutapi/meteor-data-views';

// The demo's search view arch, like Odoo's <search> for res.partner.
export const partnerSearch: SearchSpec = {
  fields: [{ field: 'name' }, { field: 'email' }, { field: 'company' }, { field: 'city' }, { field: 'country' }],
  filters: [
    { name: 'companies', label: 'Companies', group: 'type', domain: [{ field: 'isCompany', op: '=', value: true }] },
    { name: 'individuals', label: 'Individuals', group: 'type', domain: [{ field: 'isCompany', op: '=', value: false }] },
    { name: 'asia', label: 'Asia', group: 'region', domain: [{ field: 'country', op: 'in', value: ['TH', 'SG', 'JP'] }] },
    { name: 'westerners', label: 'US & Europe', group: 'region', domain: [{ field: 'country', op: 'in', value: ['US', 'BE'] }] },
    {
      name: 'bigThai',
      label: 'Thai, credit over 500',
      group: 'credit',
      domain: [
        { field: 'country', op: '=', value: 'TH' },
        { field: 'credit', op: '>', value: 500 },
      ],
    },
    // Relative filter: the domain is a function, run on every search (and on
    // Enter), so "last 24 hours" always ends now.
    {
      name: 'recent',
      label: 'Last 24 hours',
      group: 'recent',
      domain: () => [{ field: 'createdAt', op: '>=', value: new Date(Date.now() - 24 * 60 * 60 * 1000) }],
    },
    // Date filter: offers months, quarters and years on createdAt.
    { name: 'created', label: 'Created on', date: 'createdAt' },
  ],
  groupBy: [{ field: 'country' }, { field: 'city' }, { field: 'company' }, { field: 'isCompany', label: 'Company / Individual' }],
};
