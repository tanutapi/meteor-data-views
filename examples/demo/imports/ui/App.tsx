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
  useSearchFavorites,
  type SortSpec,
} from 'ui-next-meteor/client';
import { PartnerModel, Partners } from '/imports/api/partners';
import { partnerSearch } from '/imports/api/partnerSearch';

// Contacts list, Odoo style: control panel (title, selection actions, search, pager)
// above a list view.
export function App() {
  const search = useSearch(PartnerModel, partnerSearch);
  const favorites = useSearchFavorites(search);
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
        search={<SearchView search={search} favorites={favorites} />}
        pager={
          <div className="demo-right">
            {!grouped && (
              <Pager
                offset={list.offset}
                limit={list.limit}
                total={list.total}
                onChange={(offset, newLimit) => {
                  if (newLimit) setLimit(newLimit);
                  list.setOffset(offset);
                }}
              />
            )}
            <ThemeToggle />
          </div>
        }
      />
      <ListView
        model={PartnerModel}
        collection={Partners}
        list={list}
        columns={[
          { field: 'name', sticky: true },
          'email',
          { field: 'phone', optional: 'show' },
          'company',
          { field: 'city', optional: 'show' },
          'country',
          { field: 'isCompany', optional: 'hide' },
          'credit',
          { field: 'createdAt', optional: 'show' },
        ]}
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

const THEMES = ['auto', 'light', 'dark'] as const;
const THEME_LABEL = { auto: '◐ Auto', light: '☀ Light', dark: '☾ Dark' };

// Cycles the library theme: follow the OS, light, dark.
function ThemeToggle() {
  const [theme, setTheme] = useState(
    () => (document.documentElement.getAttribute('data-uin-theme') as (typeof THEMES)[number]) ?? 'auto',
  );
  const next = () => {
    const t = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    document.documentElement.setAttribute('data-uin-theme', t);
    localStorage.setItem('uin-theme', t);
    setTheme(t);
  };
  return (
    <button type="button" className="uin-btn" title="Switch theme" onClick={next}>
      {THEME_LABEL[theme]}
    </button>
  );
}
