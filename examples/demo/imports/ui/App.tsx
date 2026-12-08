import React, { useState } from 'react';
import { fieldLabel, SearchView, useListSource, useSearch, type SortSpec } from 'ui-next-meteor/client';
import { PartnerModel, Partners } from '/imports/api/partners';
import { partnerSearch } from '/imports/api/partnerSearch';

// Step 3 demo: the real SearchView on top of a temporary table.
// The List view (step 4) replaces the table.
export function App() {
  const search = useSearch(PartnerModel, partnerSearch);
  const [sort, setSort] = useState<SortSpec>([{ field: 'name', dir: 'asc' }]);
  const list = useListSource(PartnerModel, Partners, { domain: search.domain, sort });
  const columns = PartnerModel.fields.filter((f) => ['name', 'email', 'city', 'country', 'credit'].includes(f.name));

  const toggleSort = (field: string) =>
    setSort((s) => [{ field, dir: s[0]?.field === field && s[0].dir === 'asc' ? 'desc' : 'asc' }]);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 12 }}>
        <h1 style={{ margin: 0, fontSize: 20 }}>{PartnerModel.label}</h1>
        <SearchView search={search} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', whiteSpace: 'nowrap' }}>
          <span>
            {list.total === 0 ? 0 : list.offset + 1}-{Math.min(list.offset + list.limit, list.total)} / {list.total}
          </span>
          <button onClick={list.previous} disabled={list.offset === 0}>‹</button>
          <button onClick={list.next} disabled={list.offset + list.limit >= list.total}>›</button>
        </div>
      </div>
      {list.error && <p style={{ color: 'crimson' }}>{list.error.message}</p>}
      {search.groupBy.length > 0 && <p style={{ color: '#6b7280' }}>Grouping arrives with the list view (step 4).</p>}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.name} onClick={() => c.sortable && toggleSort(c.name)} style={{ textAlign: 'left', padding: 4, cursor: c.sortable ? 'pointer' : 'default' }}>
                {fieldLabel(c)} {sort[0]?.field === c.name ? (sort[0].dir === 'asc' ? '▲' : '▼') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.rows.map((r) => (
            <tr key={r._id}>
              {columns.map((c) => (
                <td key={c.name} style={{ padding: 4, borderTop: '1px solid #ddd' }}>
                  {String((r as any)[c.name] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
