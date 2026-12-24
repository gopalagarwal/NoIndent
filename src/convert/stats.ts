/**
 * Lightweight document statistics computed from the CST-aware YAML AST.
 * Works for YAML, KYAML and JSON (JSON is valid YAML 1.2).
 */

import {
  isAlias,
  isMap,
  isPair,
  isScalar,
  isSeq,
  parseAllDocuments,
} from 'yaml';
import { YAML_PARSE_OPTIONS } from './diagnose';

export interface SourceStats {
  documents: number;
  lines: number;
  characters: number;
  keys: number;
  objects: number;
  arrays: number;
  strings: number;
  numbers: number;
  booleans: number;
  nulls: number;
  maxDepth: number;
  commentLines: number;
}

export function computeStats(source: string): SourceStats {
  const stats: SourceStats = {
    documents: 0,
    lines: 0,
    characters: source.length,
    keys: 0,
    objects: 0,
    arrays: 0,
    strings: 0,
    numbers: 0,
    booleans: 0,
    nulls: 0,
    maxDepth: 0,
    commentLines: 0,
  };

  const rawLines = source.split('\n');
  stats.lines =
    source.length === 0
      ? 0
      : rawLines.length - (source.endsWith('\n') ? 1 : 0);
  stats.commentLines = rawLines.filter((line) => line.trim().startsWith('#')).length;

  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  stats.documents = docs.length;

  const visit = (node: unknown, depth: number): void => {
    if (node === null || node === undefined) {
      return;
    }
    if (isAlias(node)) {
      return;
    }
    if (isScalar(node)) {
      const value: unknown = node.value;
      if (value === null || value === undefined) {
        stats.nulls++;
      } else if (typeof value === 'string' || value instanceof Date) {
        stats.strings++;
      } else if (typeof value === 'number' || typeof value === 'bigint') {
        stats.numbers++;
      } else if (typeof value === 'boolean') {
        stats.booleans++;
      } else {
        stats.strings++;
      }
      return;
    }
    if (isMap(node)) {
      stats.objects++;
      stats.maxDepth = Math.max(stats.maxDepth, depth);
      for (const pair of node.items) {
        stats.keys++;
        visit(pair.value, depth + 1);
      }
      return;
    }
    if (isSeq(node)) {
      stats.arrays++;
      stats.maxDepth = Math.max(stats.maxDepth, depth);
      for (const item of node.items) {
        if (isPair(item)) {
          stats.keys++;
          visit(item.value, depth + 1);
        } else {
          visit(item, depth + 1);
        }
      }
    }
  };

  for (const doc of docs) {
    if (doc.contents !== null && doc.contents !== undefined) {
      visit(doc.contents, 1);
    }
  }

  return stats;
}

/** Render stats as a small human-readable report. */
export function formatStats(stats: SourceStats): string {
  const rows: Array<[string, number]> = [
    ['Lines', stats.lines],
    ['Characters', stats.characters],
    ['Documents', stats.documents],
    ['Comment lines', stats.commentLines],
    ['Mapping keys', stats.keys],
    ['Objects', stats.objects],
    ['Arrays', stats.arrays],
    ['Strings', stats.strings],
    ['Numbers', stats.numbers],
    ['Booleans', stats.booleans],
    ['Nulls', stats.nulls],
    ['Max nesting depth', stats.maxDepth],
  ];
  return rows.map(([label, value]) => `${label}: ${value}`).join('\n');
}
