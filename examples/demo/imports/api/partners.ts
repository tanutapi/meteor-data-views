import { Mongo } from 'meteor/mongo';
import { defineModel } from '@tanutapi/meteor-data-views';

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
  /** Pipeline stage, shown as the form's statusbar. */
  stage: 'new' | 'qualified' | 'customer' | 'lost';
  /** Notes anyone may read and edit (unlike internalNotes). */
  notes?: string;
  ownerId: string;
  /** Secret: never searchable, never published. */
  internalNotes: string;
}

export const Partners = new Mongo.Collection<Partner>('partners');

export const PartnerModel = defineModel({
  name: 'res.partner',
  label: 'Contacts',
  fields: [
    // `editable` fields can be changed in the form view; the server rejects the rest.
    { name: 'name', type: 'char', searchable: true, sortable: true, editable: true, required: true },
    { name: 'email', type: 'char', searchable: true, sortable: true, editable: true },
    { name: 'phone', type: 'char', searchable: true, editable: true },
    { name: 'company', type: 'char', searchable: true, sortable: true, editable: true },
    { name: 'city', type: 'char', searchable: true, sortable: true, editable: true },
    {
      name: 'country',
      type: 'selection',
      searchable: true,
      sortable: true,
      editable: true,
      selection: [
        ['TH', 'Thailand'],
        ['SG', 'Singapore'],
        ['JP', 'Japan'],
        ['US', 'United States'],
        ['BE', 'Belgium'],
      ],
    },
    { name: 'isCompany', type: 'boolean', label: 'Is a Company', searchable: true, editable: true, default: false },
    { name: 'credit', type: 'monetary', searchable: true, sortable: true, aggregate: 'sum', editable: true, default: 0 },
    {
      name: 'stage',
      type: 'selection',
      searchable: true,
      sortable: true,
      editable: true,
      required: true,
      default: 'new',
      selection: [
        ['new', 'New'],
        ['qualified', 'Qualified'],
        ['customer', 'Customer'],
        ['lost', 'Lost'],
      ],
    },
    { name: 'notes', type: 'text', editable: true },
    // Set by the server on create, read-only in the form.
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
