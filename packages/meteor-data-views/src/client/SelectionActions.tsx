import React, { useEffect, useRef, useState } from 'react';
import { Meteor } from 'meteor/meteor';
import type { ModelDef } from '../shared/model';
import { actionMethodName, type Domain } from '../shared/query';
import { groupActions, type ActionDef, type ActionResult, type ActionTarget } from '../shared/actions';
import type { RecordValues } from '../shared/record';
import type { ListSelection } from './useListSelection';
import { ActionDialog } from './ActionDialog';
import { ACTION_ICONS } from './icons';
import { useIsSmall } from './useIsSmall';

/** An action that runs in the browser instead of calling the server. */
export interface ClientAction extends ActionDef {
  run: (
    target: ActionTarget,
    count: number,
    params: RecordValues,
  ) => Promise<ActionResult | void> | ActionResult | void;
  /**
   * Doesn't act on records, e.g. "Import" or "Batch register": shown in the ⚙
   * menu while nothing is selected (like Odoo's cog next to the list title) and
   * hidden once rows are ticked. `run` gets `{ ids: [] }` and a count of 0.
   */
  noSelection?: boolean;
}

export interface SelectionActionsProps {
  model: ModelDef;
  selection: ListSelection;
  /** Records matching the search (for "Select all N"). */
  total: number;
  /** Ids on the current page; "Select all" is offered once they are all ticked. */
  pageIds?: string[];
  /** Current search domain, sent with "Select all". */
  domain?: Domain;
  /** Offer "Select all N". Turn off for grouped lists. Default true. */
  canSelectAll?: boolean;
  /** Extra browser-side actions for this screen, after the model's actions. */
  extraActions?: ClientAction[];
  /** Called after an action ran, e.g. to reload the list. */
  onDone?: (action: ActionDef, result: ActionResult) => void;
}

/** Starts a browser download of text content, or of base64-encoded bytes with `base64`. */
export function downloadFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8', base64 = false) {
  const body: BlobPart = base64 ? base64ToBytes(content) : content;
  const url = URL.createObjectURL(new Blob([body], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Runs one of the model's server actions on a target, with the values of its `params`. */
export async function runServerAction(
  model: ModelDef,
  name: string,
  target: ActionTarget,
  params?: RecordValues,
): Promise<ActionResult> {
  return (await Meteor.callAsync(actionMethodName(model), params ? { name, target, params } : { name, target })) ?? {};
}

/** Message of a failed method call: the reason of a Meteor.Error, or the message. */
export function errorText(e: unknown, fallback = 'The action failed'): string {
  const err = e as { reason?: string; message?: string } | null;
  return err?.reason || err?.message || fallback;
}

/** Whether an action asks something before running (a confirm text or params). */
export function needsDialog(action: ActionDef): boolean {
  return !!action.confirm || !!action.params?.length;
}

const fmt = new Intl.NumberFormat();

/**
 * Odoo 20 selection bar: "N selected" pill (with "Select all" and ✕), action
 * buttons, and the ⚙ Actions dropdown. Renders nothing when no row is selected.
 */
export function SelectionActions({
  model,
  selection,
  total,
  pageIds = [],
  domain = [],
  canSelectAll = true,
  extraActions = [],
  onDone,
}: SelectionActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, setPending] = useState<ActionDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // On phones, button actions move into the menu and labels get shorter (as in Odoo).
  const small = useIsSmall();

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const count = selection.count(total);
  const globalActions = extraActions.filter((a) => a.noSelection);
  const all: ActionDef[] = selection.isEmpty
    ? globalActions
    : [...(model.actions ?? []), ...extraActions.filter((a) => !a.noSelection)];
  const buttons = small ? [] : all.filter((a) => a.display === 'button');
  const menu = groupActions(small ? all : all.filter((a) => a.display !== 'button'));

  const pageAllTicked = pageIds.length > 0 && pageIds.every((id) => selection.ids.includes(id));
  const showSelectAll = canSelectAll && !selection.allSelected && pageAllTicked && total > selection.ids.length;

  const execute = async (action: ActionDef, params: RecordValues = {}) => {
    setBusy(true);
    setDialogError(null);
    let keepDialog = false;
    try {
      const target: ActionTarget = (action as ClientAction).noSelection ? { ids: [] } : selection.target(domain);
      const client = extraActions.find((a) => a.name === action.name);
      const result: ActionResult =
        (client
          ? await client.run(target, client.noSelection ? 0 : count, params)
          : await runServerAction(model, action.name, target, action.params?.length ? params : undefined)) ?? {};
      if (result.download) {
        const d = result.download;
        downloadFile(d.filename, d.content, d.mimeType, d.base64);
      }
      if (result.message) setToast({ text: result.message });
      if (result.reload !== false && !(action as ClientAction).noSelection) selection.clear();
      onDone?.(action, result);
    } catch (e) {
      // A wizard stays open on errors, so what was typed isn't lost.
      if (action.params?.length) {
        keepDialog = true;
        setDialogError(errorText(e));
      } else setToast({ text: errorText(e), error: true });
    } finally {
      setBusy(false);
      if (!keepDialog) setPending(null);
    }
  };

  const start = (action: ActionDef) => {
    setMenuOpen(false);
    setDialogError(null);
    if (needsDialog(action)) setPending(action);
    else void execute(action);
  };

  const menuEl = (
    <>
      {menu.length > 0 && (
        <div className="mdv-actions" ref={menuRef}>
          <button
            type="button"
            className={`mdv-btn${menuOpen ? ' is-open' : ''}`}
            aria-label="Actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={busy}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {ACTION_ICONS.settings}
            {!small && ' Actions'}
          </button>
          {menuOpen && (
            <div className="mdv-dropdown mdv-actions-menu" role="menu">
              {menu.map((group, gi) => (
                <React.Fragment key={gi}>
                  {gi > 0 && <div role="separator" className="mdv-dropdown-divider" />}
                  {group.map((a) => (
                    <button
                      key={a.name}
                      type="button"
                      role="menuitem"
                      className={`mdv-dropdown-item${a.danger ? ' is-danger' : ''}`}
                      onClick={() => start(a)}
                    >
                      <span className="mdv-dropdown-item-icon">{a.icon && ACTION_ICONS[a.icon]}</span>
                      {a.label}
                    </button>
                  ))}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
  const dialogEl = (
    <>
      {pending && (
        <ActionDialog
          action={pending}
          count={count}
          busy={busy}
          error={dialogError}
          onRun={(params) => void execute(pending, params)}
          onCancel={() => !busy && setPending(null)}
        />
      )}
    </>
  );

  const toastEl = toast && (
    <div className={`mdv-toast${toast.error ? ' is-error' : ''}`} role="status">
      {toast.text}
    </div>
  );

  if (selection.isEmpty) {
    if (globalActions.length === 0) return toastEl || null;
    return (
      <div className="mdv-selection mdv-selection-empty">
        {menuEl}
        {dialogEl}
        {toastEl}
      </div>
    );
  }

  return (
    <div className="mdv-selection">
      <span className="mdv-selection-box">
        {selection.allSelected ? (
          <span>
            All <b>{fmt.format(total)}</b> selected
          </span>
        ) : (
          <span>
            <b>{fmt.format(selection.ids.length)}</b> selected
          </span>
        )}
        {showSelectAll && (
          <button
            type="button"
            className="mdv-selection-all"
            title="Select all records matching the search"
            onClick={selection.selectAll}
          >
            {small ? (
              'All'
            ) : (
              <>
                {ACTION_ICONS.arrow} Select all {fmt.format(total)}
              </>
            )}
          </button>
        )}
        <button type="button" className="mdv-selection-clear" title="Unselect all" onClick={selection.clear}>
          {ACTION_ICONS.close}
        </button>
      </span>

      {buttons.map((a) => (
        <button
          key={a.name}
          type="button"
          className={`mdv-btn${a.danger ? ' mdv-btn-danger-outline' : ''}`}
          disabled={busy}
          onClick={() => start(a)}
        >
          {a.icon && ACTION_ICONS[a.icon]} {a.label}
        </button>
      ))}

      {menuEl}

      {dialogEl}
      {toastEl}
    </div>
  );
}
