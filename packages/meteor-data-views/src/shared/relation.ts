/**
 * Relations back `many2one` fields (and the suggestions of `tags` fields): a
 * collection to pick records from, registered on the server with
 * `defineRelation` and referred to by name from the model.
 */

/** One record of a relation, as the picker shows it. */
export interface RelationOption {
  id: string;
  label: string;
}

export interface RelationSearchParams {
  /** Text the user typed; empty lists the first records. */
  text?: string;
  limit?: number;
}

/** Relation names: letters, digits, `_`, `-` and `.`, up to 64 characters. */
export const RELATION_NAME = /^[A-Za-z0-9_.-]{1,64}$/;

/** Most ids one labels call may ask for. */
export const MAX_RELATION_IDS = 200;

export function relationSearchMethodName(relation: string) {
  return `mdv.rel.${relation}.search`;
}

export function relationLabelsMethodName(relation: string) {
  return `mdv.rel.${relation}.labels`;
}
