import type { Domain } from './query';

/** Built-in icon names for actions (rendered as inline SVG on the client). */
export type ActionIcon = 'trash' | 'download' | 'copy' | 'check' | 'archive' | 'edit' | 'user' | 'building';

/**
 * An action on selected records, declared on the model (like Odoo's server actions
 * bound to a model). The server supplies the handler under the same `name`.
 */
export interface ActionDef {
  /** Identifier, also the handler key on the server. Letters, digits, `_` and `-`. */
  name: string;
  label: string;
  icon?: ActionIcon;
  /**
   * `menu` (default): an item in the ⚙ Actions dropdown.
   * `button`: a button next to the selection, like Odoo's list header buttons.
   */
  display?: 'menu' | 'button';
  /** Menu items with the same group sit together, separated by a divider. */
  group?: string;
  /** Shown in red, e.g. Delete. */
  danger?: boolean;
  /** Ask before running. `{count}` is replaced by the number of records. */
  confirm?: string;
}

/** What an action runs on: explicit ids, or every record matching a search ("Select all"). */
export type ActionTarget = { ids: string[] } | { domain: Domain };

export interface ActionResult {
  /** Short text shown to the user after the action, e.g. "3 contacts updated". */
  message?: string;
  /** A file the browser should download, e.g. a CSV export. */
  download?: { filename: string; content: string; mimeType?: string };
  /** Set to false if the list doesn't need reloading. Default true. */
  reload?: boolean;
}

export const ACTION_NAME = /^[A-Za-z][\w-]{0,63}$/;

export function validateActionDefs(modelName: string, actions: ReadonlyArray<ActionDef> = []): void {
  const seen = new Set<string>();
  for (const a of actions) {
    if (!ACTION_NAME.test(a.name)) throw new Error(`meteor-data-views: invalid action name "${a.name}" in model ${modelName}`);
    if (seen.has(a.name)) throw new Error(`meteor-data-views: duplicate action "${a.name}" in model ${modelName}`);
    seen.add(a.name);
  }
}

/** Checks that declared actions and server handlers match one to one. */
export function checkActionHandlers(
  modelName: string,
  declared: ReadonlyArray<ActionDef> = [],
  handlers: Record<string, unknown> = {},
): void {
  const names = new Set(declared.map((a) => a.name));
  for (const name of names) {
    if (!handlers[name]) throw new Error(`meteor-data-views: action "${name}" of model ${modelName} has no server handler`);
  }
  for (const name of Object.keys(handlers)) {
    if (!names.has(name)) throw new Error(`meteor-data-views: handler "${name}" is not declared in model ${modelName}.actions`);
  }
}

export function confirmText(action: Pick<ActionDef, 'confirm'>, count: number): string {
  return (action.confirm ?? '').replace(/\{count\}/g, count.toLocaleString());
}

/** Splits menu actions into groups, keeping the declared order. */
export function groupActions<T extends Pick<ActionDef, 'group'>>(actions: T[]): T[][] {
  const groups: T[][] = [];
  const index = new Map<string, number>();
  for (const a of actions) {
    const key = a.group ?? '';
    if (!index.has(key)) {
      index.set(key, groups.length);
      groups.push([]);
    }
    groups[index.get(key)!].push(a);
  }
  return groups;
}

export function isActionTarget(value: unknown): value is ActionTarget {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if ('ids' in v) return Array.isArray(v.ids) && v.ids.every((id) => typeof id === 'string');
  if ('domain' in v) return Array.isArray(v.domain);
  return false;
}
