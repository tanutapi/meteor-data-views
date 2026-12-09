import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Mongo } from 'meteor/mongo';
import { fieldLabel, getField, type ModelDef } from '../shared/model';
import { groupActions, type ActionDef, type ActionResult } from '../shared/actions';
import type { RecordValues } from '../shared/record';
import { useFormRecord, type FormRecord } from './useFormRecord';
import { downloadFile, errorText, needsDialog, runServerAction } from './SelectionActions';
import { ConfirmDialog } from './ConfirmDialog';
import { ActionDialog } from './ActionDialog';
import { ACTION_ICONS } from './icons';
import { useIsSmall } from './useIsSmall';
import { FieldWidget, type FieldWidgetName } from './FieldWidgets';
import type { ImageAdapter } from './ImageInput';

/** A boolean, or a function of the form's current values (like Odoo's `invisible="..."`). */
export type FormCondition = boolean | ((values: RecordValues) => boolean);

const evalCond = (c: FormCondition | undefined, values: RecordValues) =>
  typeof c === 'function' ? c(values) : !!c;

interface FormCtx {
  model: ModelDef;
  form: FormRecord<any>;
  readonly: boolean;
  /** Runs a model action on this record (header buttons). */
  runAction: (name: string) => void;
  busy: boolean;
  small: boolean;
}

const FormContext = createContext<FormCtx | null>(null);

function useForm(): FormCtx {
  const ctx = useContext(FormContext);
  if (!ctx) throw new Error('meteor-data-views: form components must be inside <FormView>');
  return ctx;
}

/** Inside an inner <Group>, fields render as label / value rows. */
const InGroupContext = createContext(false);

export interface RecordPagerProps {
  /** Ids the pager moves through, e.g. the list page the form was opened from. */
  ids: string[];
  onChange: (id: string) => void;
}

export interface FormViewProps<T extends { _id: string }> {
  model: ModelDef;
  collection: Mongo.Collection<T>;
  /** The record to show, or null for a new record. */
  recordId: string | null;
  children: React.ReactNode;
  /** Breadcrumb before the record name, e.g. "Contacts". Defaults to the model label. */
  backLabel?: React.ReactNode;
  /** Breadcrumb click: back to the list. Asks first if there are unsaved changes. */
  onBack?: () => void;
  /** Record pager ("3 / 80"), hidden when the record isn't in `ids`. */
  pager?: RecordPagerProps;
  /** Shows the New button. Called (after the unsaved-changes check) to open a new record. */
  onNew?: () => void;
  /** A new record was saved: usually navigate to its id. */
  onCreated?: (id: string) => void;
  /** The record was saved (new or existing). */
  onSaved?: (id: string) => void;
  /** The record disappeared after an action (e.g. Delete). Defaults to `onBack`. */
  onDeleted?: () => void;
  /** Called when unsaved changes appear or go away: use it to block your router. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Show the model's actions in the ⚙ menu next to the breadcrumb. Default true. */
  actions?: boolean;
  /** Breadcrumb name of the record. Default: the `name` field, or "New". */
  recordTitle?: (values: RecordValues) => React.ReactNode;
  /** Show every field as read-only (no save). */
  readonly?: boolean;
  /** Extra controls on the right of the control panel, before the pager. */
  extra?: React.ReactNode;
  /** Warn before closing the browser tab with unsaved changes. Default true. */
  guardUnload?: boolean;
  className?: string;
}

/**
 * Odoo 20 form view: control panel (breadcrumb, New, ⚙ actions, save / discard,
 * record pager) above the record. Lay out the record with <Header>, <Sheet>,
 * <Group>, <Field>, <Notebook> and <Page>, as in an Odoo form arch.
 *
 * There is no auto-save: leaving a record with unsaved changes (breadcrumb, pager,
 * New) asks whether to discard them. The view doesn't route; it calls `onBack`,
 * `pager.onChange` and `onNew`, and reports unsaved changes with `onDirtyChange`
 * so a router can block the browser's back button too.
 */
export function FormView<T extends { _id: string }>(props: FormViewProps<T>) {
  const {
    model,
    collection,
    recordId,
    children,
    backLabel = model.label ?? model.name,
    onBack,
    pager,
    onNew,
    onCreated,
    onSaved,
    onDeleted,
    onDirtyChange,
    actions = true,
    recordTitle,
    readonly = false,
    extra,
    guardUnload = true,
    className,
  } = props;
  const form = useFormRecord(model, collection, recordId);
  const small = useIsSmall();
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  const [pendingAction, setPendingAction] = useState<ActionDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const dirtyCb = useRef(onDirtyChange);
  dirtyCb.current = onDirtyChange;
  const reported = useRef(false);
  const report = useCallback((dirty: boolean) => {
    if (reported.current === dirty) return;
    reported.current = dirty;
    dirtyCb.current?.(dirty);
  }, []);
  useEffect(() => report(form.dirty), [form.dirty, report]);
  useEffect(() => () => report(false), [report]);
  useLeaveGuard(guardUnload && form.dirty);

  useEffect(() => {
    if (form.lastError) setToast({ text: form.lastError, error: true });
  }, [form.lastError]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  /** Runs `go` now, or after the user agrees to discard unsaved changes. */
  const leave = (go: () => void) => {
    if (form.dirty) setLeaving(() => go);
    else go();
  };
  const discardAndGo = (go: () => void) => {
    form.discard();
    report(false); // synchronously, so a router blocker lets this navigation through
    go();
  };

  const save = async () => {
    const id = await form.save();
    if (!id) return;
    report(false);
    if (form.isNew) onCreated?.(id);
    onSaved?.(id);
  };

  const discard = () => {
    form.discard();
    report(false);
    // Discarding a new record goes back, as in Odoo.
    if (form.isNew && onBack) onBack();
  };

  const index = pager && recordId ? pager.ids.indexOf(recordId) : -1;
  const showPager = !!pager && index >= 0 && pager.ids.length > 0;
  const step = (delta: number) => {
    if (!pager || index < 0) return;
    const n = pager.ids.length;
    const target = pager.ids[(index + delta + n) % n];
    if (target !== recordId) leave(() => pager.onChange(target));
  };

  // Odoo hotkeys: Alt+S save, Alt+J discard, Alt+C new, Alt+N / Alt+P next / previous.
  const keys = useRef<Record<string, () => void>>({});
  keys.current = {
    s: () => !readonly && void save(),
    j: () => (form.dirty || form.isNew) && discard(),
    c: () => onNew && leave(onNew),
    n: () => step(1),
    p: () => step(-1),
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const fn = keys.current[e.key.toLowerCase()] ?? keys.current[e.code.replace(/^Key/, '').toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const executeAction = async (action: ActionDef, params: RecordValues = {}) => {
    if (!recordId) return;
    setBusy(true);
    setDialogError(null);
    let keepDialog = false;
    try {
      const result: ActionResult = await runServerAction(
        model,
        action.name,
        { ids: [recordId] },
        action.params?.length ? params : undefined,
      );
      if (result.download) {
        const d = result.download;
        downloadFile(d.filename, d.content, d.mimeType, d.base64);
      }
      if (result.message) setToast({ text: result.message });
      // Method results arrive after the data they changed, so a deleted record is already gone.
      if (!collection.findOne({ _id: recordId } as Mongo.Selector<T>)) (onDeleted ?? onBack)?.();
    } catch (e) {
      if (action.params?.length) {
        keepDialog = true;
        setDialogError(errorText(e));
      } else setToast({ text: errorText(e), error: true });
    } finally {
      setBusy(false);
      if (!keepDialog) setPendingAction(null);
    }
  };
  const startAction = (action: ActionDef) => {
    setMenuOpen(false);
    setDialogError(null);
    if (needsDialog(action)) setPendingAction(action);
    else void executeAction(action);
  };
  const runAction = (name: string) => {
    const action = model.actions?.find((a) => a.name === name);
    if (action) startAction(action);
  };

  const title = recordTitle
    ? recordTitle(form.values)
    : (form.values.name as string | undefined) || (form.isNew ? 'New' : '');
  const menu = groupActions(
    (model.actions ?? []).filter((a) => (a.display !== 'button' || small) && !a.invisible?.(form.values)),
  );
  const showIndicator = !readonly && (form.dirty || form.isNew);

  const ctx: FormCtx = { model, form, readonly, runAction, busy, small };

  return (
    <FormContext.Provider value={ctx}>
      <div className={`mdv-form-view${className ? ` ${className}` : ''}`}>
        <div className="mdv-control-panel mdv-form-control-panel">
          <div className="mdv-control-panel-main">
            <div className="mdv-control-panel-left mdv-form-breadcrumbs">
              {onNew && !readonly && (
                <button type="button" className="mdv-btn mdv-btn-primary-outline" onClick={() => leave(onNew)}>
                  New
                </button>
              )}
              <nav className="mdv-breadcrumb" aria-label="Breadcrumb">
                {onBack && (
                  <>
                    <button type="button" className="mdv-breadcrumb-link" onClick={() => leave(onBack)}>
                      {backLabel}
                    </button>
                    <span className="mdv-breadcrumb-sep">/</span>
                  </>
                )}
                <span className="mdv-breadcrumb-current">{title}</span>
              </nav>
              {actions && menu.length > 0 && !form.isNew && (
                <div className="mdv-actions" ref={menuRef}>
                  <button
                    type="button"
                    className={`mdv-form-cog${menuOpen ? ' is-open' : ''}`}
                    aria-label="Actions"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    disabled={busy || form.dirty}
                    title={form.dirty ? 'Save or discard your changes first' : 'Actions'}
                    onClick={() => setMenuOpen((o) => !o)}
                  >
                    {ACTION_ICONS.settings}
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
                              onClick={() => startAction(a)}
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
              {showIndicator && (
                <span className="mdv-form-indicator">
                  <button
                    type="button"
                    className="mdv-form-indicator-btn"
                    title="Save manually (Alt+S)"
                    aria-label="Save manually"
                    disabled={form.saving}
                    onClick={() => void save()}
                  >
                    {FORM_ICONS.save}
                  </button>
                  <button
                    type="button"
                    className="mdv-form-indicator-btn"
                    title="Discard all changes (Alt+J)"
                    aria-label="Discard all changes"
                    disabled={form.saving}
                    onClick={discard}
                  >
                    {ACTION_ICONS.close}
                  </button>
                </span>
              )}
            </div>
            <div className="mdv-control-panel-right">
              {extra}
              {showPager && (
                <div className="mdv-pager mdv-record-pager">
                  <span className="mdv-pager-value">
                    {index + 1} / {pager!.ids.length}
                  </span>
                  <span className="mdv-btn-group">
                    <button type="button" className="mdv-btn" aria-label="Previous (Alt+P)" title="Previous (Alt+P)" onClick={() => step(-1)}>
                      ‹
                    </button>
                    <button type="button" className="mdv-btn" aria-label="Next (Alt+N)" title="Next (Alt+N)" onClick={() => step(1)}>
                      ›
                    </button>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mdv-form-scroll">
          {form.notFound ? (
            <div className="mdv-form-sheet mdv-form-empty">This record does not exist or you can't read it.</div>
          ) : form.loading ? (
            <div className="mdv-form-sheet mdv-form-empty">Loading…</div>
          ) : (
            <form
              className="mdv-form"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {children}
            </form>
          )}
        </div>

        {leaving && (
          <DiscardChangesDialog
            onConfirm={() => {
              const go = leaving;
              setLeaving(null);
              discardAndGo(go);
            }}
            onCancel={() => setLeaving(null)}
          />
        )}
        {pendingAction && (
          <ActionDialog
            action={pendingAction}
            count={1}
            busy={busy}
            error={dialogError}
            onRun={(params) => void executeAction(pendingAction, params)}
            onCancel={() => !busy && setPendingAction(null)}
          />
        )}
        {toast && (
          <div className={`mdv-toast${toast.error ? ' is-error' : ''}`} role="status">
            {toast.text}
          </div>
        )}
      </div>
    </FormContext.Provider>
  );
}

const FORM_ICONS = {
  save: (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="mdv-icon">
      <path
        fill="currentColor"
        d="M8 2a5 5 0 0 1 4.9 4A3.5 3.5 0 0 1 12.5 13H4a4 4 0 0 1-.7-7.9A5 5 0 0 1 8 2Zm0 3.2L5.3 7.9l1.1 1.1 .9-.9V11h1.5V8.1l.9.9 1.1-1.1L8 5.2Z"
      />
    </svg>
  ),
};

export interface DiscardChangesDialogProps {
  onConfirm: () => void;
  onCancel: () => void;
}

/** "Discard changes?" confirmation, also for your router's blocked navigations. */
export function DiscardChangesDialog({ onConfirm, onCancel }: DiscardChangesDialogProps) {
  return (
    <ConfirmDialog
      title="Unsaved changes"
      message="The record has been modified, your changes will be discarded. Do you want to proceed?"
      confirmLabel="Discard changes"
      cancelLabel="Stay here"
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/** Asks the browser to confirm closing or reloading the tab while `active`. */
export function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);
}

/* ---------- Layout components (Odoo form arch) ---------- */

/** The bar above the sheet: buttons on the left, <StatusBar> on the right. */
export function Header({ children }: { children: React.ReactNode }) {
  return <div className="mdv-form-header">{children}</div>;
}

export interface HeaderButtonProps {
  /** A model action to run on this record (its label, icon and confirm are used). */
  action?: string;
  label?: React.ReactNode;
  /** Your own handler instead of a model action. */
  onClick?: (values: RecordValues) => void;
  primary?: boolean;
  invisible?: FormCondition;
}

/**
 * A header button. It runs on the saved record, so it is disabled while there are
 * unsaved changes and on a new record.
 */
export function HeaderButton({ action, label, onClick, primary, invisible }: HeaderButtonProps) {
  const { model, form, runAction, busy } = useForm();
  if (evalCond(invisible, form.values)) return null;
  const def = action ? model.actions?.find((a) => a.name === action) : undefined;
  if (action && !def) throw new Error(`meteor-data-views: unknown action "${action}" in model ${model.name}`);
  if (def?.invisible?.(form.values)) return null;
  const blocked = form.dirty || form.isNew;
  return (
    <button
      type="button"
      className={`mdv-btn${primary ? ' mdv-btn-primary' : ''}`}
      disabled={busy || blocked}
      title={blocked ? 'Save or discard your changes first' : undefined}
      onClick={() => (onClick ? onClick(form.values) : action && runAction(action))}
    >
      {label ?? def?.label}
    </button>
  );
}

export interface StatusBarProps {
  /** A `selection` field. */
  field: string;
  /** Values always shown (Odoo's `statusbar_visible`); others only while current. Default: all. */
  visible?: string[];
  /** Let the user change the value by clicking a stage (needs an editable field). */
  clickable?: boolean;
}

/** Odoo's statusbar: the selection's stages as chevrons, the current one highlighted. */
export function StatusBar({ field: name, visible, clickable }: StatusBarProps) {
  const { model, form, readonly, small } = useForm();
  const field = getField(model, name);
  if (!field || field.type !== 'selection') throw new Error(`meteor-data-views: StatusBar needs a selection field, got "${name}"`);
  const current = form.values[name] as string | undefined;
  const options = field.selection!.filter(([v]) => !visible || visible.includes(v) || v === current);
  const canClick = !!clickable && !!field.editable && !readonly;

  if (small) {
    return (
      <div className="mdv-statusbar mdv-statusbar-small">
        <select
          aria-label={fieldLabel(field)}
          value={current ?? ''}
          disabled={!canClick}
          onChange={(e) => form.setValue(name, e.target.value)}
        >
          {current === undefined && <option value="" />}
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div className="mdv-statusbar" role="radiogroup" aria-label={fieldLabel(field)}>
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === current}
          className={`mdv-statusbar-item${v === current ? ' is-current' : ''}`}
          disabled={!canClick}
          onClick={() => form.setValue(name, v)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/**
 * The white sheet holding the record. A <ButtonBox> goes on top, and the rest
 * (including a <Ribbon>) below it, so the ribbon sits in the content's corner.
 */
export function Sheet({ children }: { children: React.ReactNode }) {
  const all = React.Children.toArray(children);
  const boxes = all.filter((c) => React.isValidElement(c) && c.type === ButtonBox);
  if (boxes.length === 0) return <div className="mdv-form-sheet">{children}</div>;
  const rest = all.filter((c) => !boxes.includes(c));
  return (
    <div className="mdv-form-sheet has-button-box">
      {boxes}
      <div className="mdv-form-sheet-body">{rest}</div>
    </div>
  );
}

export interface RibbonProps {
  /** Text on the band, e.g. "Archived". */
  title: React.ReactNode;
  /** Colour of the band. Default `danger` (red). */
  tone?: 'danger' | 'success' | 'warning' | 'info' | 'muted';
  invisible?: FormCondition;
  /** Hover text. */
  tooltip?: string;
}

/**
 * Odoo's `web_ribbon`: a diagonal band across the top-right corner of the
 * <Sheet> (below a <ButtonBox>), e.g. a red "Archived" on inactive records.
 */
export function Ribbon({ title, tone = 'danger', invisible, tooltip }: RibbonProps) {
  const { form } = useForm();
  if (evalCond(invisible, form.values)) return null;
  return (
    <div className={`mdv-ribbon mdv-ribbon-${tone}`} title={tooltip}>
      <span>{title}</span>
    </div>
  );
}

export interface ButtonBoxProps {
  children: React.ReactNode;
}

/**
 * Odoo's `oe_button_box`: smart buttons in the top-right of the <Sheet>, e.g.
 * "12 Qualifications". The <Sheet> puts it on top and a <Ribbon> below it,
 * whatever their order. Wraps on narrow screens.
 */
export function ButtonBox({ children }: ButtonBoxProps) {
  const items = React.Children.toArray(children).filter(Boolean);
  if (items.length === 0) return null;
  return <div className="mdv-button-box">{children}</div>;
}

export interface StatButtonProps {
  /** Small text under the value, e.g. "Qualifications". */
  label: React.ReactNode;
  /** The number (or short text) on top. Leave out for a plain link button. */
  value?: React.ReactNode;
  icon?: React.ReactNode;
  /** A real link: Ctrl/Cmd-click opens a new tab. */
  href?: string;
  target?: string;
  onClick?: (values: RecordValues) => void;
  invisible?: FormCondition;
  title?: string;
}

/** One smart button of a <ButtonBox>: icon, value and label, as a link or a button. */
export function StatButton({ label, value, icon, href, target, onClick, invisible, title }: StatButtonProps) {
  const { form } = useForm();
  if (evalCond(invisible, form.values)) return null;
  const body = (
    <>
      {icon && <span className="mdv-stat-icon">{icon}</span>}
      <span className="mdv-stat-info">
        {value !== undefined && value !== null && <span className="mdv-stat-value">{value}</span>}
        <span className="mdv-stat-text">{label}</span>
      </span>
    </>
  );
  if (href) {
    return (
      <a
        className="mdv-stat-button"
        href={href}
        target={target}
        rel={target === '_blank' ? 'noreferrer' : undefined}
        title={title}
        onClick={onClick ? () => onClick(form.values) : undefined}
      >
        {body}
      </a>
    );
  }
  return (
    <button type="button" className="mdv-stat-button" title={title} onClick={() => onClick?.(form.values)}>
      {body}
    </button>
  );
}

export interface TitleProps {
  /** Usually `name`. */
  field: string;
  placeholder?: string;
  /** Small label above the title. */
  label?: React.ReactNode;
}

/** Odoo's `oe_title`: the record name as a large input at the top of the sheet. */
export function Title({ field, placeholder, label }: TitleProps) {
  return (
    <div className="mdv-form-title">
      {label && <div className="mdv-form-title-label">{label}</div>}
      <Field name={field} nolabel placeholder={placeholder} className="mdv-form-title-field" />
    </div>
  );
}

export interface GroupProps {
  /** Shown as a separator heading above the group. */
  title?: React.ReactNode;
  invisible?: FormCondition;
  children: React.ReactNode;
}

/**
 * Odoo's `<group>`. A group of groups lays them out as columns (two on wide
 * screens, stacked on phones); a group of fields shows label / value rows.
 */
export function Group({ title, invisible, children }: GroupProps) {
  const { form } = useForm();
  if (evalCond(invisible, form.values)) return null;
  const outer = React.Children.toArray(children).some((c) => React.isValidElement(c) && c.type === Group);
  return (
    <div className={outer ? 'mdv-form-group-outer' : 'mdv-form-group'}>
      {title && <div className="mdv-form-separator">{title}</div>}
      {outer ? children : <InGroupContext.Provider value>{children}</InGroupContext.Provider>}
    </div>
  );
}

export interface FieldProps {
  name: string;
  /** Label text; defaults to the model's label. */
  label?: React.ReactNode;
  /** Hide the label (in a group the value then spans the row). */
  nolabel?: boolean;
  /** `email`, `phone` and `url` add a link; `radio` shows selection options as radio buttons. */
  widget?: FieldWidgetName;
  placeholder?: string;
  readonly?: FormCondition;
  required?: FormCondition;
  invisible?: FormCondition;
  className?: string;
  /** `image` fields: how to upload files and where to load them from. */
  image?: ImageAdapter;
}

/** One field, with an input that fits its type (read-only text if it isn't `editable`). */
export function Field({ name, label, nolabel, widget, placeholder, readonly, required, invisible, className, image }: FieldProps) {
  const { model, form, readonly: formReadonly } = useForm();
  const inGroup = useContext(InGroupContext);
  const field = getField(model, name);
  if (!field) throw new Error(`meteor-data-views: unknown field "${name}" in model ${model.name}`);
  const isRequired = !!field.required || evalCond(required, form.values);
  const hidden = evalCond(invisible, form.values);
  useEffect(() => {
    form.setRequired(name, !hidden && evalCond(required, form.values));
  });
  if (hidden) return null;

  const isReadonly = formReadonly || !field.editable || evalCond(readonly, form.values);
  const id = `mdv-field-${name}`;
  const widgetEl = (
    <FieldWidget
      id={id}
      field={field}
      value={form.values[name]}
      readonly={isReadonly}
      required={isRequired}
      invalid={form.invalid.has(name)}
      widget={widget}
      placeholder={placeholder}
      onChange={(v) => form.setValue(name, v)}
      onInputError={(bad) => form.setInputError(name, bad)}
      image={image}
    />
  );
  const cls = `mdv-form-field mdv-form-field-${field.type}${className ? ` ${className}` : ''}`;
  if (!inGroup) return <div className={cls}>{widgetEl}</div>;
  if (nolabel) return <div className={`mdv-form-row is-full ${cls}`}>{widgetEl}</div>;
  return (
    <div className={`mdv-form-row ${cls}`}>
      <label className={`mdv-form-label${isRequired && !isReadonly ? ' is-required' : ''}`} htmlFor={id}>
        {label ?? fieldLabel(field)}
      </label>
      <div className="mdv-form-value">{widgetEl}</div>
    </div>
  );
}

export interface PageProps {
  title: React.ReactNode;
  invisible?: FormCondition;
  children: React.ReactNode;
}

/** A tab of a <Notebook>. */
export function Page({ children }: PageProps) {
  return <>{children}</>;
}

/** Odoo's notebook: tabs of <Page>s under the main groups. */
export function Notebook({ children }: { children: React.ReactNode }) {
  const { form } = useForm();
  const pages = React.Children.toArray(children).filter(
    (c): c is React.ReactElement<PageProps> =>
      React.isValidElement(c) && c.type === Page && !evalCond((c.props as PageProps).invisible, form.values),
  );
  const [active, setActive] = useState(0);
  const current = Math.min(active, pages.length - 1);
  if (pages.length === 0) return null;
  return (
    <div className="mdv-notebook">
      <div className="mdv-notebook-tabs" role="tablist">
        {pages.map((p, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === current}
            className={`mdv-notebook-tab${i === current ? ' is-active' : ''}`}
            onClick={() => setActive(i)}
          >
            {p.props.title}
          </button>
        ))}
      </div>
      <div className="mdv-notebook-page" role="tabpanel">
        {pages[current]}
      </div>
    </div>
  );
}
