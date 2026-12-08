import React, { useState } from 'react';
import { useNavigate } from '/imports/ui/router';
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
// above a list view. Clicking a row opens /contacts/:id; the list stays mounted
// under the form so its search, page and scroll survive the round trip.
export function ContactsList({
  onPageIds,
  refreshKey: outerRefreshKey = 0,
}: {
  /** Ids of the rows on screen: the form's record pager moves through them. */
  onPageIds: (ids: string[]) => void;
  /** Bumped by the form after it creates or deletes a contact. */
  refreshKey?: number;
}) {
  const navigate = useNavigate();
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
    refreshKey: `${refreshKey}.${outerRefreshKey}`,
  });
  const pageIds = list.rows.map((r) => r._id);
  const pageKey = pageIds.join(',');
  React.useEffect(() => onPageIds(pageIds), [pageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="demo-app">
      <ControlPanel
        title={
          <span className="demo-title">
            <button type="button" className="uin-btn uin-btn-primary" onClick={() => navigate('/contacts/new')}>
              New
            </button>
            {PartnerModel.label}
          </span>
        }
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
          { field: 'stage', optional: 'show' },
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
        refreshKey={`${refreshKey}.${outerRefreshKey}`}
        onRowClick={(row) => navigate(`/contacts/${row._id}`)}
      />
    </div>
  );
}

const THEMES = ['auto', 'light', 'dark'] as const;
const THEME_LABEL = { auto: '◐ Auto', light: '☀ Light', dark: '☾ Dark' };

// Cycles the library theme: follow the OS, light, dark.
export function ThemeToggle() {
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
