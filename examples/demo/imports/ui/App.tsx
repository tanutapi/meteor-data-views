import React, { useState } from 'react';
import { fieldLabel, useListSource, type Domain, type SortSpec } from 'ui-next-meteor/client';
import { PartnerModel, Partners } from '/imports/api/partners';

// Step 2 test page for the data layer. The real Search and List views replace it.
export function App() {
  const [text, setText] = useState('');
  const [sort, setSort] = useState<SortSpec>([{ field: 'name', dir: 'asc' }]);
  const domain: Domain = text ? [{ field: 'name', op: 'ilike', value: text }] : [];
  const list = useListSource(PartnerModel, Partners, { domain, sort });
  const columns = PartnerModel.fields.filter((f) => ['name', 'email', 'city', 'country', 'credit'].includes(f.name));

  const toggleSort = (field: string) =>
    setSort((s) => [{ field, dir: s[0]?.field === field && s[0].dir === 'asc' ? 'desc' : 'asc' }]);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>{PartnerModel.label}</h1>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <input placeholder="Search name…" value={text} onChange={(e) => setText(e.target.value)} />
        <button onClick={list.previous} disabled={list.offset === 0}>‹</button>
        <span>
          {list.total === 0 ? 0 : list.offset + 1}-{Math.min(list.offset + list.limit, list.total)} / {list.total}
        </span>
        <button onClick={list.next} disabled={list.offset + list.limit >= list.total}>›</button>
        <button onClick={list.refresh}>Refresh</button>
        {list.loading && <span>Loading…</span>}
        {list.error && <span style={{ color: 'crimson' }}>{list.error.message}</span>}
      </div>
      <table style={{ marginTop: 12, borderCollapse: 'collapse' }}>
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
