import { Random } from 'meteor/random';
import { Partners, type Partner } from '/imports/api/partners';

const FIRST = ['Anan', 'Somchai', 'Mali', 'Kanya', 'Hiro', 'Yuki', 'Wei', 'Mei', 'John', 'Emma', 'Lucas', 'Chloe', 'Niran', 'Ploy'];
const LAST = ['Srisuk', 'Wongsa', 'Tanaka', 'Sato', 'Tan', 'Lim', 'Smith', 'Brown', 'Peeters', 'Janssens', 'Chaiyo', 'Boonmee'];
const COMPANIES = ['Azure Interior', 'Deco Addict', 'Gemini Furniture', 'Lumber Inc', 'Ready Mat', 'Wood Corner', 'Siam Trading', 'Kyoto Works'];
const PLACES: Array<[string, string]> = [
  ['TH', 'Bangkok'], ['TH', 'Chiang Mai'], ['SG', 'Singapore'], ['JP', 'Tokyo'], ['JP', 'Osaka'],
  ['US', 'New York'], ['US', 'San Francisco'], ['BE', 'Brussels'], ['BE', 'Ghent'],
];

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

export async function seedPartners(count = 5000) {
  if (await Partners.find({}, { limit: 1 }).countAsync()) return;

  const docs: Partner[] = [];
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const isCompany = Math.random() < 0.2;
    const company = pick(COMPANIES);
    const [country, city] = pick(PLACES);
    const first = pick(FIRST);
    const last = pick(LAST);
    const name = isCompany ? `${company} ${i}` : `${first} ${last}`;
    docs.push({
      _id: Random.id(),
      name,
      email: `${(isCompany ? company : `${first}.${last}`).toLowerCase().replace(/\s+/g, '.')}${i}@example.com`,
      phone: `+66 ${String(800000000 + i).replace(/(\d{2})(\d{3})(\d{4})/, '$1 $2 $3')}`,
      company,
      city,
      country,
      isCompany,
      credit: Math.round(Math.random() * 100000) / 100,
      createdAt: new Date(now - Math.floor(Math.random() * 365 * 24 * 3600 * 1000)),
      stage: pick(['new', 'new', 'qualified', 'customer', 'customer', 'lost'] as const),
      ownerId: 'demo',
      internalNotes: `secret note ${i}`,
    });
  }
  await Partners.rawCollection().insertMany(docs as any[]);
  console.log(`[ui-next demo] seeded ${count} partners`);
}
