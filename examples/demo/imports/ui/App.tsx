import React, { useState } from 'react';
import {
  ControlPanel,
  ListView,
  Pager,
  SearchView,
  SelectionActions,
  useListSelection,
  useListSource,
  useSearch,
  type SortSpec,
} from 'ui-next-meteor/client';
import { PartnerModel, Partners } from '/imports/api/partners';
import { partnerSearch } from '/imports/api/partnerSearch';

// Contacts list, Odoo style: control panel (title, selection actions, search, pager)
// above a list view.
export function App() {
  const search = useSearch(PartnerModel, partnerSearch);
  const [sort, setSort] = useState<SortSpec>([{ field: 'name', dir: 'asc' }]);
  const [limit, setLimit] = useState(80);
  const [refreshKey, setRefreshKey] = useState(0);
  const selection = useListSelection([search.domain, search.groupBy]); // cleared when the search changes
  const grouped = search.groupBy.length > 0;

  const list = useListSource(PartnerModel, Partners, {
    domain: search.domain,
    sort,
    limit,
    enabled: !grouped, // grouped lists load per group instead
    refreshKey,
  });

  return (
    <div className="demo-app">
      <ControlPanel
        title={PartnerModel.label}
        actions={
          <SelectionActions
            model={PartnerModel}
            selection={selection}
            total={list.total}
            pageIds={list.rows.map((r) => r._id)}
            domain={search.domain}
            canSelectAll={!grouped}
            onDone={(_action, result) => {
              if (result.reload !== false) setRefreshKey((k) => k + 1);
            }}
          />
        }
        search={<SearchView search={search} />}
        pager={
          !grouped && (
            <Pager
              offset={list.offset}
              limit={list.limit}
              total={list.total}
              onChange={(offset, newLimit) => {
                if (newLimit) setLimit(newLimit);
                list.setOffset(offset);
              }}
            />
          )
        }
      />
      <ListView
        model={PartnerModel}
        collection={Partners}
        list={list}
        columns={[{ field: 'name', sticky: true }, 'email', 'phone', 'company', 'city', 'country', 'isCompany', 'credit', 'createdAt']}
        className="demo-list"
        domain={search.domain}
        groupBy={search.groupBy}
        sort={sort}
        onSortChange={setSort}
        selection={selection.ids}
        onSelectionChange={selection.setIds}
        allSelected={selection.allSelected}
        refreshKey={refreshKey}
      />
    </div>
  );
}
