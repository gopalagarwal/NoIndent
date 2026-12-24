/**
 * Pure diagnostics engine: syntax errors for YAML/KYAML/JSON plus the KYAML
 * ambiguous-scalar lint warnings. Returns `DiagnosticInfo[]` with accurate
 * 0-based ranges so the VS Code layer only has to translate offsets.
 */

import { parseAllDocuments, type Document } from 'yaml';
import { collectAmbiguousScalars } from './kyaml';
import { LineIndex } from './position';
import type { DiagnosticInfo } from './types';

export const DIAG_CODES = {
  yamlParseError: 'noindent.yamlParseError',
  jsonParseError: 'noindent.jsonParseError',
  ambiguousScalar: 'noindent.ambiguousScalar',
} as const;

/** Options shared by every YAML parse in the extension. */
export const YAML_PARSE_OPTIONS = {
  prettyErrors: false,
  uniqueKeys: false,
} as const;

/** Extract parse errors from already-parsed documents. */
export function collectYamlErrors(
  docs: readonly Document.Parsed[],
  index: LineIndex,
): DiagnosticInfo[] {
  const diagnostics: DiagnosticInfo[] = [];
  for (const doc of docs) {
    for (const err of doc.errors) {
      const [start, end] = err.pos ?? [0, 0];
      const position = index.position(start);
      diagnostics.push({
        message: err.message,
        severity: 'error',
        startOffset: start,
        endOffset: Math.max(end, start + 1),
        line: position.line,
        character: position.character,
        code: DIAG_CODES.yamlParseError,
      });
    }
  }
  return diagnostics;
}

export interface DiagnoseYamlOptions {
  /** When false, the ambiguous-scalar lint warnings are omitted. */
  lintAmbiguous?: boolean;
}

/** Diagnose a YAML or KYAML source. */
export function diagnoseYaml(
  source: string,
  options: DiagnoseYamlOptions = {},
): DiagnosticInfo[] {
  const { lintAmbiguous = true } = options;
  const index = new LineIndex(source);
  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  const diagnostics = collectYamlErrors(docs, index);

  if (lintAmbiguous) {
    for (const scalar of collectAmbiguousScalars(source)) {
      const position = index.position(scalar.start);
      diagnostics.push({
        message: `Ambiguous scalar '${scalar.value}': YAML 1.1 readers interpret this as a boolean. Quote it to keep it a string.`,
        severity: 'warning',
        startOffset: scalar.start,
        endOffset: scalar.end,
        line: position.line,
        character: position.character,
        code: DIAG_CODES.ambiguousScalar,
      });
    }
  }

  diagnostics.sort((a, b) => a.startOffset - b.startOffset);
  return diagnostics;
}

/** Diagnose a JSON source using `JSON.parse` error messages. */
export function diagnoseJson(source: string): DiagnosticInfo[] {
  try {
    JSON.parse(source);
    return [];
  } catch (error) {
    const index = new LineIndex(source);
    const message = error instanceof Error ? error.message : String(error);
    // V8/Node: "Unexpected token x in JSON at position 42"
    const match = /position\s+(\d+)/i.exec(message);
    const offset = match ? parseInt(match[1], 10) : source.length;
    const position = index.position(offset);
    return [
      {
        message,
        severity: 'error',
        startOffset: offset,
        endOffset: Math.min(offset + 1, source.length),
        line: position.line,
        character: position.character,
        code: DIAG_CODES.jsonParseError,
      },
    ];
  }
}
