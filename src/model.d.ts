/* Types for the parts of model.js that the server uses. */
export interface Dropped {
  kind: string;
  row: unknown;
  errors: string[];
}
export function readAgency(
  d: unknown,
  now?: string,
): { data: Record<string, unknown>; dropped: Dropped[] };
export function newId(): string;
