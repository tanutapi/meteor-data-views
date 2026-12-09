import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Mongo } from 'meteor/mongo';
import { fieldLabel, getField, type FieldDef, type ModelDef } from '../shared/model';
import type { Domain, SortSpec } from '../shared/query';
import { formatValue, isNumericField } from '../shared/format';
import { readField } from '../shared/model';
import { RelationLabel, TagsView } from './relation';
import { groupKeyDomain, groupKeyLabel, type ListGroup } from '../shared/groups';
import { aggregateDisplayField, type Aggregates } from '../shared/aggregates';
import { useListSource, type ListSourceState } from './useListSource';
import { useListGroups } from './useListGroups';
import { Pager } from './Pager';
import { OptionalColumnsToggle, useColumnVisibility } from './OptionalColumns';
import { useReloadKey } from './searchRun';

export interface ListColumn<T = any> {
  /**
   * Model field shown in the column (a dotted path such as `profile.name` is
   * read from the embedded document). Leave out for a computed column, which
   * then needs `name` and `render`.
   */
  field?: string;
  /** Key of a computed column (no `field`), used for React keys and column choices. */
  name?: string;
  label?: string;
  /**
   * Draws the cell yourself, e.g. a lookup in another collection or a button.
   * Gets the row and the field's value (undefined for computed columns). The
   * row holds only the model's declared fields. Clicks inside bubble to
   * `onRowClick` unless you call `event.stopPropagation()`.
   */
  render?: (row: T, value: unknown) => React.ReactNode;
  width?: number | string;
  /**
   * Pin the column to the left while scrolling sideways. Only a leading run of
   * sticky columns is pinned (the row checkbox is pinned with them).
   */
  sticky?: boolean;
  /**
   * Lets the user hide or show the column from the header's column menu
   * (Odoo's `optional`): `'show'` starts visible, `'hide'` starts hidden.
   * The choice is remembered in localStorage.
   */
  optional?: 'show' | 'hide';
}

export interface ListViewProps<T extends { _id: string }> {
  model: ModelDef;
  collection: Mongo.Collection<T>;
  /** Field names, or column objects, in display order. */
  columns: Array<string | ListColumn<T>>;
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
  /**
   * Every record matching the search is selected ("Select all"): all boxes show
   * ticked, and unticking one switches back to the ids on this page.
   */
  allSelected?: boolean;
  /** Change to reload the list and open groups, e.g. after an action. */
  refreshKey?: unknown;
  /**
   * Height limit of the scroll area. The header row stays visible while the rows
   * scroll inside it. You can also size the list with CSS (e.g. a flex layout).
   */
  maxHeight?: number | string;
  /** Key under which optional column choices are stored. Default: the model name. */
  columnsKey?: string;
  className?: string;
}

interface ResolvedColumn {
  /** Field name, or the computed column's `name`. */
  key: string;
  /** Undefined for computed columns. */
  field?: FieldDef;
  render?: (row: any, value: unknown) => React.ReactNode;
  label: string;
  width?: number | string;
  numeric: boolean;
  sticky: boolean;
  optional?: 'show' | 'hide';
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
  /** Left offsets in px: [checkbox, ...sticky columns]. Empty when nothing is pinned. */
  stickyLeft: number[];
  allSelected: boolean;
  refreshKey: unknown;
  /** Live lists: the parent list's live version, so open groups reload with it. */
  liveVersion: number | null;
  /** Number of table columns: checkbox, data columns and the column-menu column. */
  colCount: number;
  /** Whether rows end with an empty cell under the column menu. */
  hasOptional: boolean;
  /** Index of the first column with an aggregate, or -1. */
  firstAggregate: number;
  /** Level-0 groups report the whole search's totals here, for the footer. */
  setGroupTotals: (totals: Aggregates | null) => void;
}

function aggregateText(col: ResolvedColumn, aggregates: Aggregates | null | undefined): string {
  if (!col.field?.aggregate || !aggregates) return '';
  const value = aggregates[col.field.name];
  return value === null || value === undefined ? '' : formatValue(aggregateDisplayField(col.field), value);
}

/** Class and style for a pinned cell; index -1 is the checkbox column. */
function stickyProps(stickyLeft: number[], index: number, extraClass = '') {
  const left = stickyLeft[index + 1];
  if (left === undefined) return { className: extraClass || undefined };
  const last = index + 2 === stickyLeft.length;
  return {
    className: `${extraClass} is-sticky${last ? ' is-sticky-last' : ''}`.trim(),
    style: { left },
  };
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
    maxHeight,
    allSelected = false,
    refreshKey,
    columnsKey,
    className,
  } = props;

  const allColumns = useMemo<ResolvedColumn[]>(
    () =>
      props.columns.flatMap((c): ResolvedColumn[] => {
        const spec: ListColumn<T> = typeof c === 'string' ? { field: c } : c;
        if (spec.field === undefined) {
          // Computed column: needs a name and a render function.
          if (!spec.name || !spec.render) return [];
          return [
            {
              key: spec.name,
              render: spec.render,
              label: spec.label ?? '',
              width: spec.width,
              numeric: false,
              sticky: !!spec.sticky,
              optional: spec.optional,
            },
          ];
        }
        const field = getField(model, spec.field);
        if (!field) return [];
        return [
          {
            key: field.name,
            field,
            render: spec.render,
            label: spec.label ?? fieldLabel(field),
            width: spec.width,
            numeric: isNumericField(field),
            sticky: !!spec.sticky,
            optional: spec.optional,
          },
        ];
      }),
    [model, props.columns],
  );

  const [visibility, setVisibility] = useColumnVisibility(columnsKey ?? model.name);
  const isVisible = (c: ResolvedColumn) => !c.optional || (visibility[c.key] ?? c.optional === 'show');
  const columns = useMemo(
    () => allColumns.filter(isVisible),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allColumns, visibility],
  );
  const optionalItems = allColumns
    .filter((c) => c.optional)
    .map((c) => ({ field: c.key, label: c.label, visible: isVisible(c) }));
  const hasOptional = optionalItems.length > 0;
  const colCount = columns.length + 1 + (hasOptional ? 1 : 0);

  // Pin only the leading run of sticky columns, plus the checkbox column.
  const stickyCount = useMemo(() => {
    const i = columns.findIndex((c) => !c.sticky);
    return i === -1 ? columns.length : i;
  }, [columns]);

  // Measure header cells so each pinned column knows its left offset.
  const headRowRef = useRef<HTMLTableRowElement>(null);
  const [stickyLeft, setStickyLeft] = useState<number[]>([]);
  useLayoutEffect(() => {
    const row = headRowRef.current;
    if (!row || stickyCount === 0) {
      setStickyLeft((prev) => (prev.length ? [] : prev));
      return;
    }
    const measure = () => {
      const cells = Array.from(row.cells).slice(0, stickyCount + 1);
      const next: number[] = [];
      let left = 0;
      for (const cell of cells) {
        next.push(left);
        left += cell.getBoundingClientRect().width;
      }
      setStickyLeft((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    Array.from(row.cells).slice(0, stickyCount + 1).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [stickyCount, columns]);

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
    (id: string) => {
      if (allSelected) {
        // Leave "select all": keep the other rows of this page ticked.
        setSelection(list.rows.map((r) => r._id).filter((x) => x !== id));
        return;
      }
      setSelection(selected.has(id) ? selectionIds.filter((x) => x !== id) : [...selectionIds, id]);
    },
    [allSelected, list.rows, selected, selectionIds, setSelection],
  );

  const grouped = groupBy.length > 0;
  const firstAggregate = columns.findIndex((c) => !!c.field?.aggregate);
  const [groupTotals, setGroupTotals] = useState<Aggregates | null>(null);
  const footerTotals = grouped ? groupTotals : list.aggregates;
  const pageIds = grouped ? [] : list.rows.map((r) => r._id);
  const allOnPage = pageIds.length > 0 && (allSelected || pageIds.every((id) => selected.has(id)));
  const someOnPage = pageIds.some((id) => selected.has(id));
  const togglePage = () =>
    setSelection(
      allSelected
        ? []
        : allOnPage
        ? selectionIds.filter((id) => !pageIds.includes(id))
        : Array.from(new Set([...selectionIds, ...pageIds])),
    );

  const onHeaderClick = (col: ResolvedColumn) => {
    if (!col.field?.sortable || !onSortChange) return;
    const current = sort[0];
    const dir = current?.field === col.field.name && current.dir === 'asc' ? 'desc' : 'asc';
    onSortChange([{ field: col.field.name, dir }]);
  };

  // Live lists: drop records that were deleted or filtered out from the selection.
  const goneIds = list.live?.goneIds;
  useEffect(() => {
    if (!goneIds?.size || allSelected) return;
    if (selectionIds.some((id) => goneIds.has(id))) setSelection(selectionIds.filter((id) => !goneIds.has(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goneIds]);

  // Open groups and the records inside them also reload on Enter in the search bar.
  const reloadKey = useReloadKey(refreshKey, domain);
  const ctx: Ctx = {
    model,
    collection,
    columns,
    sort,
    groupBy,
    groupLimit,
    selected,
    toggleRow,
    onRowClick,
    stickyLeft,
    allSelected,
    refreshKey: reloadKey,
    liveVersion: list.live ? list.live.version : null,
    firstAggregate,
    setGroupTotals,
    colCount,
    hasOptional,
  };

  return (
    <ListCtx.Provider value={ctx}>
      <div
        className={`mdv-list${list.loading && !grouped ? ' is-loading' : ''}${className ? ` ${className}` : ''}`}
        style={maxHeight !== undefined ? { maxHeight } : undefined}
      >
        {list.live?.changed && (
          <div className="mdv-list-live">
            <button type="button" className="mdv-list-live-pill" role="status" onClick={list.refresh}>
              <span>This list has changed.</span> <strong>Reload</strong>
            </button>
          </div>
        )}
        <table className="mdv-list-table">
          <thead>
            <tr ref={headRowRef}>
              <th {...stickyProps(stickyLeft, -1, 'mdv-list-select')}>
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
              {columns.map((col, ci) => {
                const isSorted = !!col.field && sort[0]?.field === col.field.name;
                const pin = stickyProps(stickyLeft, ci, [
                  col.numeric ? 'is-numeric' : '',
                  col.field?.sortable && onSortChange ? 'is-sortable' : '',
                  isSorted ? `is-sorted-${sort[0].dir}` : '',
                ].filter(Boolean).join(' '));
                return (
                  <th
                    key={col.key}
                    style={{ ...(col.width !== undefined ? { width: col.width, minWidth: col.width } : {}), ...pin.style }}
                    className={pin.className}
                    aria-sort={isSorted ? (sort[0].dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    onClick={() => onHeaderClick(col)}
                  >
                    <span className="mdv-list-th-label">{col.label}</span>
                    {isSorted && <span className="mdv-list-sort-caret">{sort[0].dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                );
              })}
              {hasOptional && (
                <th className="mdv-list-optional">
                  <OptionalColumnsToggle items={optionalItems} onToggle={setVisibility} />
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {grouped ? (
              <GroupLevel domain={domain} level={0} />
            ) : list.rows.length > 0 ? (
              list.rows.map((row) => <Row key={row._id} row={row} level={0} isNew={!!list.live?.newIds.has(row._id)} />)
            ) : (
              !list.loading && (
                <tr className="mdv-list-empty">
                  <td colSpan={colCount}>{list.error ? list.error.message : 'No records found'}</td>
                </tr>
              )
            )}
          </tbody>
          {firstAggregate !== -1 && (
            <tfoot>
              <tr className="mdv-list-footer">
                <td {...stickyProps(stickyLeft, -1, 'mdv-list-select')} />
                {columns.map((col, ci) => {
                  const pin = stickyProps(stickyLeft, ci, col.numeric ? 'is-numeric' : '');
                  return (
                    <td key={col.key} className={pin.className} style={pin.style}>
                      {aggregateText(col, footerTotals)}
                    </td>
                  );
                })}
                {hasOptional && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </ListCtx.Provider>
  );
}

function Row({ row, level, isNew = false }: { row: any; level: number; isNew?: boolean }) {
  const { columns, selected, toggleRow, onRowClick, stickyLeft, allSelected, hasOptional } = useCtx();
  const isSelected = allSelected || selected.has(row._id);
  return (
    <tr
      className={`mdv-list-row${isSelected ? ' is-selected' : ''}${onRowClick ? ' is-clickable' : ''}${isNew ? ' is-new' : ''}`}
      onClick={() => onRowClick?.(row)}
    >
      <td
        {...stickyProps(stickyLeft, -1, 'mdv-list-select')}
        style={{ ...stickyProps(stickyLeft, -1).style, ...(level ? { paddingLeft: 8 + level * 16 } : {}) }}
      >
        <input
          type="checkbox"
          aria-label="Select record"
          checked={isSelected}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleRow(row._id)}
        />
      </td>
      {columns.map((col, ci) => {
        const value = col.field ? readField(col.field, row) : undefined;
        const pin = stickyProps(stickyLeft, ci, col.numeric ? 'is-numeric' : '');
        return (
          <td key={col.key} className={pin.className} style={pin.style}>
            {col.render ? (
              col.render(row, value)
            ) : !col.field ? null : col.field.type === 'boolean' ? (
              <input type="checkbox" checked={!!value} disabled aria-label={col.label} />
            ) : col.field.type === 'many2one' ? (
              <RelationLabel relation={col.field.relation} id={value} />
            ) : col.field.type === 'tags' ? (
              <TagsView value={value} max={3} />
            ) : (
              formatValue(col.field, value)
            )}
          </td>
        );
      })}
      {hasOptional && <td className="mdv-list-optional-cell" />}
    </tr>
  );
}

function GroupLevel({ domain, level }: { domain: Domain; level: number }) {
  const { model, groupBy, colCount, refreshKey, liveVersion, setGroupTotals } = useCtx();
  const field = groupBy[level];
  const groups = useListGroups(model, { domain, groupBy: field, refreshKey, liveVersion });
  const fieldDef = getField(model, field);
  const totals = groups.loading ? undefined : groups.aggregates ?? null;
  useEffect(() => {
    if (level === 0 && totals !== undefined) setGroupTotals(totals);
  }, [level, totals, setGroupTotals]);

  if (groups.error) {
    return (
      <tr className="mdv-list-empty">
        <td colSpan={colCount}>{groups.error.message}</td>
      </tr>
    );
  }
  if (!groups.loading && groups.groups.length === 0 && level === 0) {
    return (
      <tr className="mdv-list-empty">
        <td colSpan={colCount}>No records found</td>
      </tr>
    );
  }
  return (
    <>
      {groups.groups.map((g) => (
        <GroupRow
          key={JSON.stringify(g.key)}
          group={g}
          label={
            fieldDef?.type === 'many2one' && g.key !== null && g.key !== '' ? (
              <RelationLabel relation={fieldDef.relation} id={g.key} />
            ) : fieldDef ? (
              groupKeyLabel(fieldDef, g.key)
            ) : (
              String(g.key)
            )
          }
          domain={domain}
          level={level}
        />
      ))}
      {groups.totalGroups > groups.groups.length && (
        <tr className="mdv-list-more">
          <td colSpan={colCount} style={{ paddingLeft: 8 + level * 16 }}>
            Showing {groups.groups.length} of {groups.totalGroups} groups. Narrow the search to see the rest.
          </td>
        </tr>
      )}
    </>
  );
}

function GroupRow({ group, label, domain, level }: { group: ListGroup; label: React.ReactNode; domain: Domain; level: number }) {
  const { model, groupBy, columns, firstAggregate, colCount, hasOptional } = useCtx();
  const [open, setOpen] = useState(false);
  // The label spans the checkbox and the columns before the first aggregate.
  const labelSpan = firstAggregate === -1 ? colCount : Math.max(firstAggregate, 1) + 1;
  const childDomain = useMemo(
    () => [...domain, ...groupKeyDomain(model, groupBy[level], group.key)],
    [domain, model, groupBy, level, group.key],
  );
  return (
    <>
      <tr className={`mdv-list-group${open ? ' is-open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <th colSpan={labelSpan}>
          <span className="mdv-list-group-label" style={{ paddingLeft: level * 16 }}>
            <span className="mdv-list-group-caret">{open ? '▾' : '▸'}</span>
            {label} <span className="mdv-list-group-count">({group.count.toLocaleString()})</span>
          </span>
        </th>
        {columns.slice(labelSpan - 1).map((col) => (
          <td key={col.key} className={`mdv-list-group-aggregate${col.numeric ? ' is-numeric' : ''}`}>
            {aggregateText(col, group.aggregates)}
          </td>
        ))}
        {hasOptional && firstAggregate !== -1 && <td className="mdv-list-group-aggregate" />}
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
  const { model, collection, sort, groupLimit, colCount, refreshKey, liveVersion } = useCtx();
  const list = useListSource(model, collection, {
    domain,
    sort,
    limit: groupLimit,
    refreshKey,
    aggregates: false,
    liveVersion,
  });
  return (
    <>
      {list.rows.map((row) => (
        <Row key={row._id} row={row} level={level} isNew={!!list.live?.newIds.has(row._id)} />
      ))}
      {list.total > list.limit && (
        <tr className="mdv-list-group-pager">
          <td colSpan={colCount} style={{ paddingLeft: 8 + level * 16 }}>
            <Pager offset={list.offset} limit={list.limit} total={list.total} onChange={list.setOffset} editable={false} />
          </td>
        </tr>
      )}
    </>
  );
}
