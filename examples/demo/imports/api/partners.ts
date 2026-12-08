import { Mongo } from 'meteor/mongo';
import { defineModel } from 'ui-next-meteor';

export interface Partner {
  _id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  country: string;
  isCompany: boolean;
  credit: number;
  createdAt: Date;
  ownerId: string;
  /** Secret: never searchable, never published. */
  internalNotes: string;
}

export const Partners = new Mongo.Collection<Partner>('partners');

export const PartnerModel = defineModel({
  name: 'res.partner',
  label: 'Contacts',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'email', type: 'char', searchable: true, sortable: true },
    { name: 'phone', type: 'char', searchable: true },
    { name: 'company', type: 'char', searchable: true, sortable: true },
    { name: 'city', type: 'char', searchable: true, sortable: true },
    {
      name: 'country',
      type: 'selection',
      searchable: true,
      sortable: true,
      selection: [
        ['TH', 'Thailand'],
        ['SG', 'Singapore'],
        ['JP', 'Japan'],
        ['US', 'United States'],
        ['BE', 'Belgium'],
      ],
    },
    { name: 'isCompany', type: 'boolean', label: 'Is a Company', searchable: true },
    { name: 'credit', type: 'monetary', searchable: true, sortable: true, aggregate: 'sum' },
    { name: 'createdAt', type: 'datetime', label: 'Created on', searchable: true, sortable: true },
  ],
  // Actions on selected rows. The server handlers live in server/partnerActions.ts.
  actions: [
    { name: 'setCompany', label: 'Set as company', icon: 'building', display: 'button' },
    { name: 'setIndividual', label: 'Set as individual', icon: 'user' },
    { name: 'exportCsv', label: 'Export', icon: 'download' },
    { name: 'duplicate', label: 'Duplicate', icon: 'copy', group: 'edit' },
    { name: 'delete', label: 'Delete', icon: 'trash', group: 'edit', danger: true, confirm: 'Are you sure you want to delete {count} records?' },
  ],
});
