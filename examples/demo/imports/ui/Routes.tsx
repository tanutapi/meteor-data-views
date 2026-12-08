import React, { useCallback, useRef, useState } from 'react';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  useBlocker,
  useMatch,
  useNavigate,
  useOutletContext,
  useParams,
} from '/imports/ui/router';
import {
  DiscardChangesDialog,
  Field,
  FormView,
  Group,
  Header,
  HeaderButton,
  Notebook,
  Page,
  Sheet,
  StatusBar,
  Title,
} from 'ui-next-meteor/client';
import { PartnerModel, Partners } from '/imports/api/partners';
import { ContactsList, ThemeToggle } from './App';

// Routes: /contacts (list), /contacts/new and /contacts/:id (form).
export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/contacts" replace /> },
  {
    path: '/contacts',
    element: <ContactsLayout />,
    children: [
      { index: true, element: null },
      { path: 'new', element: <ContactForm /> },
      { path: ':id', element: <ContactForm /> },
    ],
  },
  { path: '*', element: <Navigate to="/contacts" replace /> },
]);

interface ContactsContext {
  pageIds: string[];
  reloadList: () => void;
}

// The list stays mounted while a form is open (under it, and inert), so going back
// keeps the search, page and scroll position, like Odoo's breadcrumbs.
function ContactsLayout() {
  const formOpen = useMatch('/contacts/:id') !== null;
  const [pageIds, setPageIds] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const reloadList = useCallback(() => setRefreshKey((k) => k + 1), []);
  return (
    <>
      <div className="demo-app" inert={formOpen} aria-hidden={formOpen}>
        <ContactsList onPageIds={setPageIds} refreshKey={refreshKey} />
      </div>
      <Outlet context={{ pageIds, reloadList } satisfies ContactsContext} />
    </>
  );
}

function ContactForm() {
  const { id } = useParams();
  const recordId = id && id !== 'new' ? id : null;
  const navigate = useNavigate();
  const { pageIds, reloadList } = useOutletContext<ContactsContext>();

  // Browser back / forward and links: ask before throwing away unsaved changes.
  // The form reports its state synchronously, so its own (already confirmed)
  // navigations pass through.
  const dirty = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty.current && currentLocation.pathname !== nextLocation.pathname,
  );

  return (
    <div className="demo-form">
      <FormView
        model={PartnerModel}
        collection={Partners}
        recordId={recordId}
        onDirtyChange={(d) => {
          dirty.current = d;
        }}
        onBack={() => navigate('/contacts')}
        pager={{ ids: pageIds, onChange: (next) => navigate(`/contacts/${next}`) }}
        onNew={() => navigate('/contacts/new')}
        onCreated={(newId) => {
          reloadList();
          navigate(`/contacts/${newId}`, { replace: true });
        }}
        onDeleted={() => {
          reloadList();
          navigate('/contacts');
        }}
        extra={<ThemeToggle />}
      >
        <Header>
          <HeaderButton action="setCompany" primary invisible={(r) => !!r.isCompany} />
          <HeaderButton action="setIndividual" invisible={(r) => !r.isCompany} />
          <StatusBar field="stage" clickable />
        </Header>
        <Sheet>
          <Title field="name" placeholder={'e.g. Brandon Freeman'} />
          <Group>
            <Group>
              <Field name="company" invisible={(r) => !!r.isCompany} />
              <Field name="city" />
              <Field name="country" />
            </Group>
            <Group>
              <Field name="email" widget="email" />
              <Field name="phone" widget="phone" />
              <Field name="isCompany" />
            </Group>
          </Group>
          <Notebook>
            <Page title="Sales & Purchase">
              <Group>
                <Group title="Sales">
                  <Field name="credit" />
                  <Field name="stage" widget="radio" />
                </Group>
                <Group title="Info">
                  <Field name="createdAt" />
                </Group>
              </Group>
            </Page>
            <Page title="Internal Notes">
              <Field name="notes" placeholder="Internal notes..." />
            </Page>
          </Notebook>
        </Sheet>
      </FormView>
      {blocker.state === 'blocked' && (
        <DiscardChangesDialog onConfirm={() => blocker.proceed()} onCancel={() => blocker.reset()} />
      )}
    </div>
  );
}
