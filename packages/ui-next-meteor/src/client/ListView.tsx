import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Mongo } from 'meteor/mongo';
import { fieldLabel, getField, type FieldDef, type ModelDef } from '../shared/model';
import type { Domain, SortSpec } from '../shared/query';
import { formatValue, isNumericField } from '../shared/format';
import { groupKeyDomain, groupKeyLabel, type ListGroup } from '../shared/groups';
import { useListSource, type ListSourceState } from './useListSource';
import { useListGroups } from './useListGroups';
import { Pager } from './Pager';

export interface ListColumn {
  field: string;
  label?: string;
  width?: number | string;
}

export interface ListViewProps<T extends { _id: string }> {
  model: ModelDef;
  collection: Mongo.Collection<T>;
  /** Field names, or column objects, in display order. */
  columns: Array<string | ListColumn>;
  /** Page state from `useListSource`, used when the list is not grouped. */
  list: ListSourceState<T>;
  /** Search domain; needed for grouped lists (pass `search.domain`). */
  domain?: Domain;
  /** Group-by fields, outermost first (pass `search.groupBy`). */
  groupBy?: string[];
  sort?: SortSpec;
  onSortChange?: (sort: SortSpec) => void;
  /** Records per page inside an open group. Default 80. */
  groupLimit?: number;
  onRowClick?: (row: T) => void;
  /** Selected record ids. Leave out to let the list manage selection itself. */
  selection?: string[];
  onSelectionChange?: (ids: string[]) => void;
  className?: string;
}

interface ResolvedColumn {
  field: FieldDef;
  label: string;
  width?: number | string;
  numeric: boolean;
}

interface Ctx {
  model: ModelDef;
  collection: Mongo.Collection<any>;
  columns: ResolvedColumn[];
  sort: SortSpec;
  groupBy: string[];
  groupLimit: number;
  selected: Set<string>;
  toggleRow: (id: string) => void;
  onRowClick?: (row: any) => void;
}

const ListCtx = createContext<Ctx | null>(null);
const useCtx = () => useContext(ListCtx)!;

/** Odoo-style list view: sortable headers, row checkboxes and nested groups. */
export function ListView<T extends { _id: string }>(props: ListViewProps<T>) {
  const {
    model,
    collection,
    list,
    domain = [],
    groupBy = [],
    sort = [],
    onSortChange,
    groupLimit = 80,
    onRowClick,
    className,
  } = props;

  const columns = useMemo<ResolvedColumn[]>(
    () =>
      props.columns.flatMap((c) => {
        const spec = typeof c === 'string' ? { field: c } : c;
        const field = getField(model, spec.field);
        if (!field) return [];
        return [{ field, label: spec.label ?? fieldLabel(field), width: spec.width, numeric: isNumericField(field) }];
      }),
    [model, props.columns],
  );

  const [ownSelection, setOwnSelection] = useState<string[]>([]);
  const selectionIds = props.selection ?? ownSelection;
  const selected = useMemo(() => new Set(selectionIds), [selectionIds]);
  const setSelection = useCallback(
    (ids: string[]) => {
      if (!props.selection) setOwnSelection(ids);
      props.onSelectionChange?.(ids);
    },
    [props.selection, props.onSelectionChange],
  );
  const toggleRow = useCallback(
    (id: string) => setSelection(selected.has(id) ? selectionIds.filter((x) => x !== id) : [...selectionIds, id]),
    [selected, selectionIds, setSelection],
  );

  const grouped = groupBy.length > 0;
  const pageIds = grouped ? [] : list.rows.map((r) => r._id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const someOnPage = pageIds.some((id) => selected.has(id));
  const togglePage = () =>
    setSelection(
      allOnPage
        ? selectionIds.filter((id) => !pageIds.includes(id))
        : Array.from(new Set([...selectionIds, ...pageIds])),
    );

  const onHeaderClick = (col: ResolvedColumn) => {
    if (!col.field.sortable || !onSortChange) return;
    const current = sort[0];
    const dir = current?.field === col.field.name && current.dir === 'asc' ? 'desc' : 'asc';
    onSortChange([{ field: col.field.name, dir }]);
  };

  const ctx: Ctx = { model, collection, columns, sort, groupBy, groupLimit, selected, toggleRow, onRowClick };

  return (
    <ListCtx.Provider value={ctx}>
      <div className={`uin-list${list.loading && !grouped ? ' is-loading' : ''}${className ? ` ${className}` : ''}`}>
        <table className="uin-list-table">
          <thead>
            <tr>
              <th className="uin-list-select">
                {!grouped && (
                  <input
                    type="checkbox"
                    aria-label="Select all records on this page"
                    checked={allOnPage}
                    ref={(el) => {
                      if (el) el.indeterminate = someOnPage && !allOnPage;
                    }}
                    onChange={togglePage}
                  />
                )}
              </th>
              {columns.map((col) => {
                const isSorted = sort[0]?.field === col.field.name;
                return (
                  <th
                    key={col.field.name}
                    style={col.width !== undefined ? { width: col.width } : undefined}
                    className={[
                      col.numeric ? 'is-numeric' : '',
                      col.field.sortable && onSortChange ? 'is-sortable' : '',
                      isSorted ? `is-sorted-${sort[0].dir}` : '',
                    ].join(' ')}
                    aria-sort={isSorted ? (sort[0].dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    onClick={() => onHeaderClick(col)}
                  >
                    <span className="uin-list-th-label">{col.label}</span>
                    {isSorted && <span className="uin-list-sort-caret">{sort[0].dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {grouped ? (
              <GroupLevel domain={domain} level={0} />
            ) : list.rows.length > 0 ? (
              list.rows.map((row) => <Row key={row._id} row={row} level={0} />)
            ) : (
              !list.loading && (
                <tr className="uin-list-empty">
                  <td colSpan={columns.length + 1}>{list.error ? list.error.message : 'No records found'}</td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </ListCtx.Provider>
  );
}

function Row({ row, level }: { row: any; level: number }) {
  const { columns, selected, toggleRow, onRowClick } = useCtx();
  const isSelected = selected.has(row._id);
  return (
    <tr
      className={`uin-list-row${isSelected ? ' is-selected' : ''}${onRowClick ? ' is-clickable' : ''}`}
      onClick={() => onRowClick?.(row)}
    >
      <td className="uin-list-select" style={level ? { paddingLeft: 8 + level * 16 } : undefined}>
        <input
          type="checkbox"
          aria-label="Select record"
          checked={isSelected}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleRow(row._id)}
        />
      </td>
      {columns.map((col) => {
        const value = row[col.field.name];
        return (
          <td key={col.field.name} className={col.numeric ? 'is-numeric' : undefined}>
            {col.field.type === 'boolean' ? (
              <input type="checkbox" checked={!!value} disabled aria-label={col.label} />
            ) : (
              formatValue(col.field, value)
            )}
          </td>
        );
      })}
    </tr>
  );
}

function GroupLevel({ domain, level }: { domain: Domain; level: number }) {
  const { model, groupBy, columns } = useCtx();
  const field = groupBy[level];
  const groups = useListGroups(model, { domain, groupBy: field });
  const fieldDef = getField(model, field);

  if (groups.error) {
    return (
      <tr className="uin-list-empty">
        <td colSpan={columns.length + 1}>{groups.error.message}</td>
      </tr>
    );
  }
  if (!groups.loading && groups.groups.length === 0 && level === 0) {
    return (
      <tr className="uin-list-empty">
        <td colSpan={columns.length + 1}>No records found</td>
      </tr>
    );
  }
  return (
    <>
      {groups.groups.map((g) => (
        <GroupRow
          key={JSON.stringify(g.key)}
          group={g}
          label={fieldDef ? groupKeyLabel(fieldDef, g.key) : String(g.key)}
          domain={domain}
          level={level}
        />
      ))}
      {groups.totalGroups > groups.groups.length && (
        <tr className="uin-list-more">
          <td colSpan={columns.length + 1} style={{ paddingLeft: 8 + level * 16 }}>
            Showing {groups.groups.length} of {groups.totalGroups} groups. Narrow the search to see the rest.
          </td>
        </tr>
      )}
    </>
  );
}

function GroupRow({ group, label, domain, level }: { group: ListGroup; label: string; domain: Domain; level: number }) {
  const { model, groupBy, columns } = useCtx();
  const [open, setOpen] = useState(false);
  const childDomain = useMemo(
    () => [...domain, ...groupKeyDomain(model, groupBy[level], group.key)],
    [domain, model, groupBy, level, group.key],
  );
  return (
    <>
      <tr className={`uin-list-group${open ? ' is-open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <th colSpan={columns.length + 1} style={{ paddingLeft: 8 + level * 16 }}>
          <span className="uin-list-group-caret">{open ? '▾' : '▸'}</span>
          {label} <span className="uin-list-group-count">({group.count.toLocaleString()})</span>
        </th>
      </tr>
      {open &&
        (level + 1 < groupBy.length ? (
          <GroupLevel domain={childDomain} level={level + 1} />
        ) : (
          <GroupRecords domain={childDomain} level={level + 1} />
        ))}
    </>
  );
}

function GroupRecords({ domain, level }: { domain: Domain; level: number }) {
  const { model, collection, sort, groupLimit, columns } = useCtx();
  const list = useListSource(model, collection, { domain, sort, limit: groupLimit });
  return (
    <>
      {list.rows.map((row) => (
        <Row key={row._id} row={row} level={level} />
      ))}
      {list.total > list.limit && (
        <tr className="uin-list-group-pager">
          <td colSpan={columns.length + 1} style={{ paddingLeft: 8 + level * 16 }}>
            <Pager offset={list.offset} limit={list.limit} total={list.total} onChange={list.setOffset} editable={false} />
          </td>
        </tr>
      )}
    </>
  );
}
