import type { DomainTerm } from './query';

/**
 * Odoo-style date filter options: the current month and the two before it,
 * Q1 to Q4, and the current year and the two before it. Months and quarters
 * combine with the selected years (e.g. "Q2" + "2026" = Q2 2026).
 */
export interface DateOption {
  /** `month:12`, `quarter:2` or `year:2026`. */
  id: string;
  label: string;
  kind: 'month' | 'quarter' | 'year';
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function dateFilterOptions(now: Date = new Date()): DateOption[] {
  const out: DateOption[] = [];
  for (let i = 0; i < 3; i++) {
    const m = (now.getMonth() - i + 12) % 12;
    out.push({ id: `month:${m + 1}`, label: MONTHS[m], kind: 'month' });
  }
  for (let q = 1; q <= 4; q++) out.push({ id: `quarter:${q}`, label: `Q${q}`, kind: 'quarter' });
  for (let i = 0; i < 3; i++) {
    const y = now.getFullYear() - i;
    out.push({ id: `year:${y}`, label: String(y), kind: 'year' });
  }
  return out;
}

export function parseDateOption(id: string): { kind: DateOption['kind']; value: number } | null {
  const m = /^(month|quarter|year):(\d{1,4})$/.exec(id);
  if (!m) return null;
  const kind = m[1] as DateOption['kind'];
  const value = Number(m[2]);
  if (kind === 'month' && (value < 1 || value > 12)) return null;
  if (kind === 'quarter' && (value < 1 || value > 4)) return null;
  if (kind === 'year' && (value < 1900 || value > 9999)) return null;
  return { kind, value };
}

export interface DatePeriod {
  start: Date;
  end: Date;
  label: string;
}

/**
 * Expands selected option ids into periods (local time). Without a year the
 * current year is used; with only years, each whole year is a period.
 */
export function datePeriods(optionIds: string[], now: Date = new Date()): DatePeriod[] {
  const parsed = optionIds.map(parseDateOption).filter((x): x is NonNullable<typeof x> => !!x);
  const years = parsed.filter((p) => p.kind === 'year').map((p) => p.value).sort((a, b) => b - a);
  const months = parsed.filter((p) => p.kind === 'month').map((p) => p.value).sort((a, b) => a - b);
  const quarters = parsed.filter((p) => p.kind === 'quarter').map((p) => p.value).sort((a, b) => a - b);
  const ys = years.length ? years : [now.getFullYear()];
  const out: DatePeriod[] = [];
  for (const y of ys) {
    if (months.length === 0 && quarters.length === 0) {
      out.push({ start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1), label: String(y) });
      continue;
    }
    for (const q of quarters) {
      out.push({ start: new Date(y, (q - 1) * 3, 1), end: new Date(y, q * 3, 1), label: `Q${q} ${y}` });
    }
    for (const m of months) {
      out.push({ start: new Date(y, m - 1, 1), end: new Date(y, m, 1), label: `${MONTHS[m - 1]} ${y}` });
    }
  }
  return out;
}

/** Domain term matching any of the periods on `field`. */
export function datePeriodsTerm(field: string, periods: DatePeriod[]): DomainTerm | null {
  const terms: DomainTerm[] = periods.map((p) => ({
    and: [
      { field, op: '>=', value: p.start.toISOString() },
      { field, op: '<', value: p.end.toISOString() },
    ],
  }));
  if (terms.length === 0) return null;
  return terms.length === 1 ? terms[0] : { or: terms };
}
