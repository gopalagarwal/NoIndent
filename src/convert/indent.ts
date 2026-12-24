/** Shared indentation normalisation for the output formatters. */

export const DEFAULT_INDENT = 2;

export function normalizeIndent(indent: number | undefined): number {
  if (typeof indent !== 'number' || !Number.isFinite(indent)) {
    return DEFAULT_INDENT;
  }
  return Math.max(1, Math.min(8, Math.floor(indent)));
}
