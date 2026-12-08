import { Random } from 'meteor/random';
import type { ActionHandler } from '@tanutapi/meteor-data-views/server';
import { PartnerModel, Partners, type Partner } from '/imports/api/partners';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const csvCell = (v: unknown) => {
  const text = v instanceof Date ? v.toISOString() : v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// Handlers for the actions declared in PartnerModel.actions. `ids` are already
// limited to records the user may read (the list source's scope).
export const partnerActions: Record<string, ActionHandler<Partner>> = {
  setCompany: {
    maxRecords: 10000, // the demo offers "Select all 5,000"
    async run({ ids }) {
      const n = await Partners.updateAsync({ _id: { $in: ids } }, { $set: { isCompany: true } }, { multi: true });
      return { message: `${plural(n, 'contact')} set as company` };
    },
  },
  setIndividual: {
    maxRecords: 10000, // the demo offers "Select all 5,000"
    async run({ ids }) {
      const n = await Partners.updateAsync({ _id: { $in: ids } }, { $set: { isCompany: false } }, { multi: true });
      return { message: `${plural(n, 'contact')} set as individual` };
    },
  },
  exportCsv: {
    maxRecords: 10000,
    async run({ ids }) {
      // Export only the model's declared fields, never internalNotes.
      const fields = PartnerModel.fields.map((f) => f.name);
      const docs = await Partners.find({ _id: { $in: ids } }, { sort: { name: 1 } }).fetchAsync();
      const lines = [fields.join(','), ...docs.map((d) => fields.map((f) => csvCell((d as any)[f])).join(','))];
      return {
        download: { filename: 'contacts.csv', content: lines.join('\n'), mimeType: 'text/csv;charset=utf-8' },
        message: `Exported ${plural(docs.length, 'contact')}`,
        reload: false,
      };
    },
  },
  duplicate: {
    maxRecords: 100,
    async run({ ids }) {
      const docs = await Partners.find({ _id: { $in: ids } }).fetchAsync();
      for (const doc of docs) {
        await Partners.insertAsync({ ...doc, _id: Random.id(), name: `${doc.name} (copy)`, createdAt: new Date() });
      }
      return { message: `Duplicated ${plural(docs.length, 'contact')}` };
    },
  },
  delete: {
    async run({ ids }) {
      const n = await Partners.removeAsync({ _id: { $in: ids } });
      return { message: `Deleted ${plural(n, 'contact')}` };
    },
  },
};
